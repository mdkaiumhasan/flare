import { createHmac, randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AlibiPersona, type ModerationScanRequest } from '@flare/proto';
import { constantTimeTokenEqual } from '@flare/shared';
import {
  type AiWorkerConfig,
  loadAiWorkerConfig,
  parseAiCorsAllowedOrigins,
} from './common/config.js';
import { AiNatsWorkerBridge } from './common/nats-worker-bridge.js';
import { AiTelemetryRegistry } from './common/telemetry.js';
import { createTraceparent, parseTraceparent } from './common/trace-context.js';
import { AlibiConversationalVoiceEngine } from './engines/alibi-voice.engine.js';
import {
  OracleExecutiveCopilotEngine,
  OracleSecurityViolationError,
} from './engines/oracle-copilot.engine.js';
import { MultimodalSafetyShieldEngine } from './engines/safety-shield.engine.js';
import {
  type ExtendedStateTensorRequest,
  HumanStateTensorEngine,
} from './engines/state-tensor.engine.js';

const StateTensorInputSchema = z.object({
  requestId: z.string().min(1).max(128),
  userId: z.string().min(1).max(128),
  rawText: z.string().max(2000).default(''),
  audioEphemeralKey: z.string().max(256).default(''),
  keystrokeArousalHint: z.number().min(-1).max(1).default(0),
  localWeatherCode: z.string().max(64).default('clear'),
  localHour24: z.number().int().min(0).max(23).default(21),
  activeTrackIsrc: z.string().max(32).optional(),
  activeTrackOffsetSec: z.number().min(0).max(86400).optional(),
  pcm16Samples: z.array(z.number().min(-32768).max(32767)).max(32000).optional(),
  acousticOverride: z
    .object({
      pitchVariance: z.number().min(0).max(200).optional(),
      speechRateWps: z.number().min(0).max(10).optional(),
      vocalWarmth: z.number().min(0).max(1).optional(),
      energyDb: z.number().min(-100).max(0).optional(),
    })
    .optional(),
});

const ModerationInputSchema = z.object({
  scanId: z.string().min(1).max(128),
  podId: z.string().min(1).max(128),
  userId: z.string().min(1).max(128),
  textContent: z.string().max(2000).default(''),
  audioTranscript: z.string().max(2000).default(''),
  onDeviceNsfwFlag: z.boolean().default(false),
});

const NsfwTokenVerifySchema = z.object({
  userId: z.string().min(1).max(128),
  frameSha256: z.string().length(64),
  modelVersion: z.string().min(1).max(64),
  nsfwProbability: z.number().min(0).max(1),
  inferenceLatencyMs: z.number().min(0).max(500),
  capturedAtUnixMs: z.number().int().positive(),
  signatureHmac: z.string().length(64),
});

const OracleQueryInputSchema = z.object({
  queryId: z.string().min(1).max(128),
  staffId: z.string().min(1).max(128),
  promptText: z.string().min(1).max(1000),
  preferredLocale: z.string().max(16).default('en'),
  targetMetroFilter: z.string().max(32).default(''),
});

const AlibiStartInputSchema = z.object({
  sessionId: z.string().max(128).default(''),
  userId: z.string().min(1).max(128),
  persona: z
    .number()
    .int()
    .min(AlibiPersona.ALIBI_PERSONA_UNSPECIFIED)
    .max(AlibiPersona.ALIBI_PERSONA_URGENT_TEAM_LEAD)
    .default(AlibiPersona.ALIBI_PERSONA_LOCKED_OUT_ROOMMATE),
  delaySeconds: z.number().int().min(0).max(120).default(10),
  callerDisplayLabel: z.string().max(64).default(''),
});

const AlibiTurnInputSchema = z.object({
  sessionId: z.string().min(1).max(128),
  userId: z.string().min(1).max(128),
  userUtterance: z.string().max(1000).default(''),
});

export interface AiWorkerRuntime {
  readonly app: FastifyInstance;
  readonly config: AiWorkerConfig;
  readonly telemetry: AiTelemetryRegistry;
  readonly nats: AiNatsWorkerBridge;
  readonly tensorEngine: HumanStateTensorEngine;
  readonly safetyEngine: MultimodalSafetyShieldEngine;
  readonly oracleEngine: OracleExecutiveCopilotEngine;
  readonly alibiEngine: AlibiConversationalVoiceEngine;
}

export interface CreateAiWorkerOptions {
  readonly config?: AiWorkerConfig;
  readonly nats?: AiNatsWorkerBridge;
}

const MAX_CONSUMED_ORACLE_TOKENS = 10_000;

export function signOracleStaffRequestToken(
  secretHex: string,
  staffId: string,
  queryId: string,
  timestampUnixMs: number,
): string {
  if (/[:|]/.test(staffId) || /[:|]/.test(queryId) || !Number.isSafeInteger(timestampUnixMs)) {
    throw new Error('ORACLE_TOKEN_FIELD_MALFORMED');
  }
  return createHmac('sha256', Buffer.from(secretHex, 'hex'))
    .update(`oracle-auth:v1:${staffId}:${queryId}:${timestampUnixMs}`, 'utf8')
    .digest('hex');
}

export async function createAiWorkerServer(
  options: CreateAiWorkerOptions = {},
): Promise<AiWorkerRuntime> {
  const config = options.config ?? loadAiWorkerConfig();
  const allowedOrigins = new Set(parseAiCorsAllowedOrigins(config.CORS_ALLOWED_ORIGINS));
  const telemetry = new AiTelemetryRegistry();
  const nats = options.nats ?? new AiNatsWorkerBridge();

  const tensorEngine = new HumanStateTensorEngine();
  const safetyEngine = new MultimodalSafetyShieldEngine(config.ON_DEVICE_NSFW_HMAC_SECRET);
  const oracleEngine = new OracleExecutiveCopilotEngine();
  const alibiEngine = new AlibiConversationalVoiceEngine(config.ALIBI_CALLKIT_SIGNING_SECRET);

  const consumedOracleQueries = new Map<string, number>();

  const publishVerdictSideEffects = async (
    parsed: { podId?: string; userId?: string; scanId: string },
    verdict: ReturnType<MultimodalSafetyShieldEngine['scan']>,
    correlationId?: string,
  ): Promise<void> => {
    if (verdict.muteLivekitTrack) {
      telemetry.increment('flare_ai_livekit_auto_mutes_total');
      await nats.publish(
        'flare.livekit.track.mute',
        {
          podId: parsed.podId,
          userId: parsed.userId,
          scanId: parsed.scanId,
          policyCode: verdict.triggeredPolicyCode,
        },
        correlationId,
      );
    }
    if (verdict.provideCrisisHelpline) {
      telemetry.increment('flare_ai_crisis_interventions_total');
      await nats.publish(
        'flare.safety.crisis.support',
        {
          podId: parsed.podId,
          userId: parsed.userId,
          scanId: parsed.scanId,
          crisisSupport: verdict.crisisSupport,
        },
        correlationId,
      );
    }
  };

  // Wire asynchronous NATS JetStream worker consumers
  nats.subscribe<ExtendedStateTensorRequest>('flare.ai.tensor.infer', async (env) => {
    const t0 = performance.now();
    const parsed = StateTensorInputSchema.parse(env.payload);
    const tensor = tensorEngine.infer(parsed);
    telemetry.observeLatencyMs('state_tensor', performance.now() - t0);
    telemetry.increment('flare_ai_state_tensors_computed_total');
    await nats.publish('flare.ai.tensor.computed', tensor, env.correlationId);
  });

  nats.subscribe<ModerationScanRequest>('flare.ai.moderation.scan', async (env) => {
    const t0 = performance.now();
    const parsed = ModerationInputSchema.parse(env.payload);
    const verdict = safetyEngine.scan(parsed);
    telemetry.observeLatencyMs('moderation', performance.now() - t0);
    telemetry.increment('flare_ai_moderation_scans_total');
    await nats.publish('flare.ai.moderation.verdict', verdict, env.correlationId);
    await publishVerdictSideEffects(parsed, verdict, env.correlationId);
  });

  nats.subscribe<{ userId: string }>('flare.privacy.user.shredded', async (env) => {
    const userId = env.payload?.userId;
    if (typeof userId === 'string' && userId.length > 0) {
      tensorEngine.shredUserState(userId);
      alibiEngine.shredUserSessions(userId);
      safetyEngine.shredUserFrames(userId);
      telemetry.increment('flare_ai_user_shred_purges_total');
    }
  });

  const app = Fastify({
    logger: false,
    bodyLimit: 131_072, // 128 KB strict JSON inference payload bound
    genReqId: (req) => {
      const incoming = req.headers['x-request-id'];
      return typeof incoming === 'string' && incoming.length > 0 ? incoming : randomUUID();
    },
  });

  // Strict CORS allowlist + W3C OpenTelemetry Trace Context propagation
  app.addHook('onRequest', async (request, reply) => {
    const incomingTrace = parseTraceparent(request.headers['traceparent']);
    reply.header(
      'traceparent',
      createTraceparent(incomingTrace?.traceId, incomingTrace?.flags ?? '01'),
    );
    reply.header('x-request-id', request.id);

    const origin = request.headers['origin'];
    if (typeof origin === 'string' && allowedOrigins.has(origin)) {
      reply.header('access-control-allow-origin', origin);
      reply.header('access-control-allow-credentials', 'true');
      reply.header('vary', 'Origin');
    }

    if (request.method === 'OPTIONS') {
      if (typeof origin === 'string' && allowedOrigins.has(origin)) {
        reply.header('access-control-allow-methods', 'GET,POST,OPTIONS');
        reply.header(
          'access-control-allow-headers',
          'content-type,authorization,traceparent,x-request-id,x-flare-service-token,x-oracle-staff-token,x-oracle-timestamp',
        );
      }
      return reply.code(204).send();
    }

    // Zero-Trust Internal Service Authentication for all data-plane RPC routes
    const urlPath = request.url.split('?')[0] ?? '';
    const isPublicProbe = urlPath === '/healthz' || urlPath === '/metrics';
    const isOracleStaffRoute =
      urlPath === '/v1/ai/oracle/query' ||
      urlPath === '/flare.v1.FlareAiInferenceService/QueryOracle';

    if (!isPublicProbe && !isOracleStaffRoute) {
      const providedServiceToken = String(request.headers['x-flare-service-token'] ?? '');
      if (
        !providedServiceToken ||
        !constantTimeTokenEqual(config.INTERNAL_SERVICE_AUTH_SECRET, providedServiceToken)
      ) {
        telemetry.increment('flare_ai_unauthorized_service_calls_total');
        return reply.code(401).send({ error: 'INTERNAL_SERVICE_AUTH_REQUIRED' });
      }
    }
  });

  app.get('/healthz', async () => ({
    status: 'ok',
    service: 'flare-ai-worker',
    slaTargetsMs: {
      stateTensorMs: config.INFERENCE_SLA_MS,
      alibiVoiceFirstByteMs: config.ALIBI_VOICE_SLA_MS,
    },
  }));

  app.get('/metrics', async (_req, reply) => {
    reply.header('content-type', 'text/plain; version=0.0.4; charset=utf-8');
    return telemetry.renderPrometheusMetrics();
  });

  const handleInferTensor = async (request: FastifyRequest, reply: FastifyReply, isGrpc = false) => {
    const parsed = StateTensorInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'INVALID_STATE_TENSOR_REQUEST', issues: parsed.error.issues });
    }
    const t0 = performance.now();
    const tensor = tensorEngine.infer(parsed.data);
    const elapsedMs = performance.now() - t0;
    telemetry.observeLatencyMs('state_tensor', elapsedMs);
    telemetry.increment('flare_ai_state_tensors_computed_total');
    if (isGrpc) reply.header('grpc-status', '0');
    return reply.code(200).send(tensor);
  };

  const handleScanModeration = async (
    request: FastifyRequest,
    reply: FastifyReply,
    isGrpc = false,
  ) => {
    const parsed = ModerationInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'INVALID_MODERATION_REQUEST', issues: parsed.error.issues });
    }
    const t0 = performance.now();
    const verdict = safetyEngine.scan(parsed.data);
    telemetry.observeLatencyMs('moderation', performance.now() - t0);
    telemetry.increment('flare_ai_moderation_scans_total');
    await publishVerdictSideEffects(parsed.data, verdict, request.id);
    if (isGrpc) reply.header('grpc-status', '0');
    return reply.code(200).send(verdict);
  };

  const handleQueryOracle = async (request: FastifyRequest, reply: FastifyReply, isGrpc = false) => {
    const parsed = OracleQueryInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'INVALID_ORACLE_QUERY_REQUEST', issues: parsed.error.issues });
    }

    // Overwatch Staff HMAC + Replay Verification
    const staffToken = String(request.headers['x-oracle-staff-token'] ?? '');
    const tsRaw = Number(request.headers['x-oracle-timestamp']);
    const nowUnixMs = Date.now();
    if (!staffToken || !Number.isFinite(tsRaw) || Math.abs(nowUnixMs - tsRaw) > 60_000) {
      return reply.code(401).send({ error: 'ORACLE_STAFF_AUTH_REQUIRED_OR_EXPIRED' });
    }
    const expectedToken = signOracleStaffRequestToken(
      config.ORACLE_STAFF_VERIFY_SECRET,
      parsed.data.staffId,
      parsed.data.queryId,
      tsRaw,
    );
    if (!constantTimeTokenEqual(expectedToken, staffToken)) {
      return reply.code(401).send({ error: 'ORACLE_STAFF_SIGNATURE_INVALID' });
    }

    const replayKey = `${parsed.data.staffId}:${parsed.data.queryId}`;
    const existingExpiry = consumedOracleQueries.get(replayKey);
    if (existingExpiry !== undefined && existingExpiry >= nowUnixMs) {
      return reply.code(409).send({ error: 'ORACLE_QUERY_REPLAY_DETECTED' });
    }
    if (consumedOracleQueries.size >= MAX_CONSUMED_ORACLE_TOKENS) {
      for (const [k, exp] of consumedOracleQueries) {
        if (exp < nowUnixMs) consumedOracleQueries.delete(k);
      }
      while (consumedOracleQueries.size >= MAX_CONSUMED_ORACLE_TOKENS) {
        const oldest = consumedOracleQueries.keys().next().value;
        if (oldest === undefined) break;
        consumedOracleQueries.delete(oldest);
      }
    }
    consumedOracleQueries.set(replayKey, nowUnixMs + 120_000);

    const t0 = performance.now();
    try {
      const response = oracleEngine.planAndSummarize(parsed.data);
      telemetry.observeLatencyMs('oracle', performance.now() - t0);
      telemetry.increment('flare_ai_oracle_queries_total');
      if (isGrpc) reply.header('grpc-status', '0');
      return reply.code(200).send(response);
    } catch (err) {
      if (err instanceof OracleSecurityViolationError) {
        telemetry.increment('flare_ai_oracle_security_blocks_total');
        return reply.code(403).send({ error: err.code, reason: err.message });
      }
      throw err;
    }
  };

  const handleStartAlibi = async (request: FastifyRequest, reply: FastifyReply, isGrpc = false) => {
    const parsed = AlibiStartInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'INVALID_ALIBI_SESSION_REQUEST', issues: parsed.error.issues });
    }
    const t0 = performance.now();
    const session = alibiEngine.startSession(
      parsed.data as Parameters<AlibiConversationalVoiceEngine['startSession']>[0],
    );
    telemetry.observeLatencyMs('alibi_start', performance.now() - t0);
    telemetry.increment('flare_ai_alibi_sessions_started_total');
    if (isGrpc) reply.header('grpc-status', '0');
    return reply.code(201).send(session);
  };

  const handleVerifyNsfw = async (request: FastifyRequest, reply: FastifyReply, isGrpc = false) => {
    const parsed = NsfwTokenVerifySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'INVALID_NSFW_TOKEN_PAYLOAD', issues: parsed.error.issues });
    }
    const res = safetyEngine.verifyOnDeviceNsfwClearanceToken(parsed.data);
    if (!res.valid) {
      telemetry.increment('flare_ai_nsfw_token_rejections_total');
      return reply.code(403).send(res);
    }
    telemetry.increment('flare_ai_nsfw_tokens_verified_total');
    if (isGrpc) reply.header('grpc-status', '0');
    return reply.code(200).send(res);
  };

  const handleAlibiTurn = async (request: FastifyRequest, reply: FastifyReply, isGrpc = false) => {
    const parsed = AlibiTurnInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'INVALID_ALIBI_TURN_REQUEST', issues: parsed.error.issues });
    }
    const t0 = performance.now();
    const turn = alibiEngine.generateTurn(parsed.data);
    if (!turn) {
      return reply.code(404).send({ error: 'ALIBI_SESSION_NOT_FOUND_OR_EXPIRED' });
    }
    telemetry.observeLatencyMs('alibi_turn', performance.now() - t0);
    telemetry.increment('flare_ai_alibi_turns_generated_total');
    if (isGrpc) reply.header('grpc-status', '0');
    return reply.code(200).send(turn);
  };

  // HTTP/JSON Control & Data Routes
  app.post('/v1/ai/tensor/infer', (req, reply) => handleInferTensor(req, reply, false));
  app.post('/v1/ai/moderation/scan', (req, reply) => handleScanModeration(req, reply, false));
  app.post('/v1/ai/nsfw-token/verify', (req, reply) => handleVerifyNsfw(req, reply, false));
  app.post('/v1/ai/oracle/query', (req, reply) => handleQueryOracle(req, reply, false));
  app.post('/v1/ai/alibi/session', (req, reply) => handleStartAlibi(req, reply, false));
  app.post('/v1/ai/alibi/turn', (req, reply) => handleAlibiTurn(req, reply, false));

  // Connect / gRPC JSON-Envelope Service Routes for `services/realtime-go` & `services/core-api`
  app.post('/flare.v1.FlareAiInferenceService/InferStateTensor', (req, reply) =>
    handleInferTensor(req, reply, true),
  );
  app.post('/flare.v1.FlareAiInferenceService/ScanModeration', (req, reply) =>
    handleScanModeration(req, reply, true),
  );
  app.post('/flare.v1.FlareAiInferenceService/QueryOracle', (req, reply) =>
    handleQueryOracle(req, reply, true),
  );
  app.post('/flare.v1.FlareAiInferenceService/StartAlibiSession', (req, reply) =>
    handleStartAlibi(req, reply, true),
  );
  app.post('/flare.v1.FlareAiInferenceService/VerifyNsfwToken', (req, reply) =>
    handleVerifyNsfw(req, reply, true),
  );
  app.post('/flare.v1.FlareAiInferenceService/GenerateAlibiTurn', (req, reply) =>
    handleAlibiTurn(req, reply, true),
  );

  await app.ready();
  return {
    app,
    config,
    telemetry,
    nats,
    tensorEngine,
    safetyEngine,
    oracleEngine,
    alibiEngine,
  };
}

const isDirectMain =
  process.argv[1] &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();

if (isDirectMain) {
  const cfg = loadAiWorkerConfig();
  createAiWorkerServer({ config: cfg })
    .then(async ({ app }) => {
      await app.listen({ port: cfg.AI_WORKER_PORT, host: '0.0.0.0' });
      console.log(`[FLARE-AI-WORKER] Invisible AI Worker listening on :${cfg.AI_WORKER_PORT}`);
    })
    .catch((err) => {
      console.error('[FLARE-AI-WORKER] Fatal startup error:', err);
      process.exit(1);
    });
}

export * from './common/config.js';
export * from './common/nats-worker-bridge.js';
export * from './common/telemetry.js';
export * from './common/trace-context.js';
export * from './engines/alibi-voice.engine.js';
export * from './engines/oracle-copilot.engine.js';
export * from './engines/safety-shield.engine.js';
export * from './engines/state-tensor.engine.js';
