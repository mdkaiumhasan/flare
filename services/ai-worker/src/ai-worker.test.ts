import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  AlibiPersona,
  ModerationRiskLevel,
  PragmaticTone,
  SocialRoleArchetype,
} from '@flare/proto';
import {
  SEMANTIC_EMBEDDING_DIM,
  cosineSimilarity768,
  createAiWorkerServer,
  extractProsodyFromPcm16,
  issueOnDeviceNsfwClearanceToken,
  loadAiWorkerConfig,
  parseTraceparent,
  redactAiLogFields,
  signOracleStaffRequestToken,
  validateReadOnlyAnalyticsSql,
} from './main.js';

const TEST_CFG = loadAiWorkerConfig({ NODE_ENV: 'test' });
const SVC_AUTH_HEADERS = {
  'x-flare-service-token': TEST_CFG.INTERNAL_SERVICE_AUTH_SECRET,
};

test('3.1 Fastify + Connect/gRPC worker, zero-trust service auth, W3C traceparent, CORS allowlist, and zero-PII redactor', async () => {
  const runtime = await createAiWorkerServer({ config: TEST_CFG });
  try {
    const incomingTrace = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
    const health = await runtime.app.inject({
      method: 'GET',
      url: '/healthz',
      headers: { traceparent: incomingTrace },
    });
    assert.equal(health.statusCode, 200);
    assert.equal(health.json().service, 'flare-ai-worker');

    const outboundTrace = parseTraceparent(health.headers['traceparent']);
    assert.ok(outboundTrace);
    assert.equal(outboundTrace.traceId, '4bf92f3577b34da6a3ce929d0e0e4736');
    assert.notEqual(outboundTrace.spanId, '00f067aa0ba902b7');

    // Unauthenticated data-plane RPC call is strictly blocked with 401
    const unauthRpc = await runtime.app.inject({
      method: 'POST',
      url: '/v1/ai/tensor/infer',
      payload: {
        requestId: 'req_unauth',
        userId: 'usr_1',
        rawText: 'Hello',
        audioEphemeralKey: '',
        keystrokeArousalHint: 0,
        localWeatherCode: 'clear',
        localHour24: 20,
      },
    });
    assert.equal(unauthRpc.statusCode, 401);
    assert.equal(unauthRpc.json().error, 'INTERNAL_SERVICE_AUTH_REQUIRED');

    // Hostile CORS origin is never echoed; allowed localhost origin is echoed
    const hostileOptions = await runtime.app.inject({
      method: 'OPTIONS',
      url: '/v1/ai/tensor/infer',
      headers: { origin: 'https://attacker.invalid' },
    });
    assert.notEqual(hostileOptions.headers['access-control-allow-origin'], 'https://attacker.invalid');

    const allowedOptions = await runtime.app.inject({
      method: 'OPTIONS',
      url: '/v1/ai/tensor/infer',
      headers: { origin: 'http://localhost:3000' },
    });
    assert.equal(allowedOptions.headers['access-control-allow-origin'], 'http://localhost:3000');

    // Connect/gRPC service path with internal service token returns grpc-status: 0
    const grpcRes = await runtime.app.inject({
      method: 'POST',
      url: '/flare.v1.FlareAiInferenceService/InferStateTensor',
      headers: SVC_AUTH_HEADERS,
      payload: {
        requestId: 'req_grpc_1',
        userId: 'usr_grpc_1',
        rawText: 'Grabbing late night espresso near campus library, anyone studying?',
        audioEphemeralKey: '',
        keystrokeArousalHint: 0.25,
        localWeatherCode: 'rain',
        localHour24: 23,
      },
    });
    assert.equal(grpcRes.statusCode, 200);
    assert.equal(grpcRes.headers['grpc-status'], '0');

    const metrics = await runtime.app.inject({ method: 'GET', url: '/metrics' });
    assert.equal(metrics.statusCode, 200);
    assert.match(metrics.body, /flare_ai_worker_up 1/);
    assert.match(metrics.body, /flare_ai_inference_duration_ms_bucket\{op="state_tensor"/);

    const redacted = redactAiLogFields({
      userId: 'usr_99',
      rawText: 'Private live moment',
      audioTranscript: 'Spoken voice',
      signatureHmac: 'secret_hmac',
    }) as Record<string, unknown>;
    assert.equal(redacted['userId'], 'usr_99');
    assert.equal(redacted['rawText'], '[REDACTED]');
    assert.equal(redacted['audioTranscript'], '[REDACTED]');
    assert.equal(redacted['signatureHmac'], '[REDACTED]');
  } finally {
    await runtime.app.close();
  }
});

test('3.2 4-Modal Tensor: <12ms p99, Bangla+English semantic clustering, Sarcasm vs Sincerity, Negation polarity, and PCM16 prosody', async () => {
  const runtime = await createAiWorkerServer({ config: TEST_CFG });
  try {
    const latenciesMs: number[] = [];
    for (let i = 0; i < 100; i += 1) {
      const t0 = performance.now();
      runtime.tensorEngine.infer({
        requestId: `bench_${i}`,
        userId: `usr_bench_${i}`,
        rawText: `Anyone around South Congress down for late night tacos and indie vinyl talk? #${i}`,
        audioEphemeralKey: '',
        keystrokeArousalHint: 0.35,
        localWeatherCode: 'clear',
        localHour24: 22,
      });
      latenciesMs.push(performance.now() - t0);
    }
    latenciesMs.sort((a, b) => a - b);
    const p99Ms = latenciesMs[98]!;
    assert.ok(p99Ms < 12.0, `Expected p99 < 12ms SLA, got ${p99Ms.toFixed(3)}ms`);

    // Cross-lingual Bangla + English Semantic Concept Subspace Clustering
    const coffeeStudyEn = runtime.tensorEngine.infer({
      requestId: 'sem_en',
      userId: 'usr_a',
      rawText: 'Pulling an all-nighter at the campus library with double espresso for finals',
      audioEphemeralKey: '',
      keystrokeArousalHint: 0.1,
      localWeatherCode: 'clear',
      localHour24: 23,
    });
    const coffeeStudyBn = runtime.tensorEngine.infer({
      requestId: 'sem_bn',
      userId: 'usr_b',
      rawText: 'ক্যাম্পাস লাইব্রেরিতে বসে কফি খেতে খেতে থিসিস আর পরীক্ষার পড়াশোনা করছি',
      audioEphemeralKey: '',
      keystrokeArousalHint: 0.1,
      localWeatherCode: 'clear',
      localHour24: 23,
    });
    const sportsUnrelated = runtime.tensorEngine.infer({
      requestId: 'sem_3',
      userId: 'usr_c',
      rawText: 'Playing pickup basketball at the gym arena before playoffs workout',
      audioEphemeralKey: '',
      keystrokeArousalHint: 0.6,
      localWeatherCode: 'clear',
      localHour24: 17,
    });

    assert.equal(coffeeStudyEn.semanticEmbedding.length, SEMANTIC_EMBEDDING_DIM);
    let normSq = 0;
    for (const v of coffeeStudyEn.semanticEmbedding) normSq += v * v;
    assert.ok(Math.abs(Math.sqrt(normSq) - 1.0) < 1e-3);

    const simBilingualRelated = cosineSimilarity768(
      coffeeStudyEn.semanticEmbedding,
      coffeeStudyBn.semanticEmbedding,
    );
    const simUnrelated = cosineSimilarity768(
      coffeeStudyEn.semanticEmbedding,
      sportsUnrelated.semanticEmbedding,
    );
    assert.ok(
      simBilingualRelated > simUnrelated + 0.25,
      `Expected bilingual concept similarity (${simBilingualRelated}) >> unrelated (${simUnrelated})`,
    );

    // Negation handling: "not happy and not excited" must NOT have positive valence!
    const negatedJoy = runtime.tensorEngine.infer({
      requestId: 'tone_negated',
      userId: 'usr_neg',
      rawText: 'Honestly I am not happy and not excited about tonight at all',
      audioEphemeralKey: '',
      keystrokeArousalHint: -0.1,
      localWeatherCode: 'clear',
      localHour24: 21,
    });
    assert.ok(
      negatedJoy.affective.valence < 0,
      `Expected negative valence on negated positive words, got ${negatedJoy.affective.valence}`,
    );

    // Sarcasm / Playful Irony vs Sincere Joy Disentanglement
    const sarcastic = runtime.tensorEngine.infer({
      requestId: 'tone_sarcasm',
      userId: 'usr_ironic',
      rawText: 'Oh great, just fantastic! Stuck in pouring rain with a dead battery and missed the last bus.',
      audioEphemeralKey: 'r2://ephemeral/voice_deadpan.opus',
      keystrokeArousalHint: 0.2,
      localWeatherCode: 'rain',
      localHour24: 23,
      acousticOverride: {
        pitchVariance: 9.5,
        vocalWarmth: 0.28,
        speechRateWps: 2.3,
        energyDb: -22,
      },
    });
    assert.equal(sarcastic.pragmaticTone, PragmaticTone.PRAGMATIC_TONE_PLAYFUL_IRONY);
    assert.ok(sarcastic.affective.valence < 0);
    assert.equal(sarcastic.roleArchetype, SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_SPARK_CATALYST);

    const sincere = runtime.tensorEngine.infer({
      requestId: 'tone_sincere',
      userId: 'usr_warm',
      rawText: 'Honestly so grateful for this peaceful warm evening walk by the river.',
      audioEphemeralKey: '',
      keystrokeArousalHint: 0.05,
      localWeatherCode: 'clear',
      localHour24: 20,
      acousticOverride: {
        pitchVariance: 30,
        vocalWarmth: 0.82,
        speechRateWps: 2.1,
        energyDb: -21,
      },
    });
    assert.equal(sincere.pragmaticTone, PragmaticTone.PRAGMATIC_TONE_SINCERE);
    assert.ok(sincere.affective.valence > 0.3);
    assert.equal(sincere.roleArchetype, SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_WARM_LISTENER);

    const pcmSamples = Array.from({ length: 512 }, (_, idx) =>
      Math.round(Math.sin(idx * 0.18) * 9000 + Math.cos(idx * 0.05) * 4000),
    );
    const prosody = extractProsodyFromPcm16(pcmSamples, 16000);
    assert.ok(prosody.energyDb > -60 && prosody.energyDb < 0);
  } finally {
    await runtime.app.close();
  }
});

test('3.3 Safety Shield: benign idioms, dotted/spaced & leetspeak evasion, English/Bangla 988 crisis, and NSFW token verifier', async () => {
  const runtime = await createAiWorkerServer({ config: TEST_CFG });
  try {
    const cleanRes = await runtime.app.inject({
      method: 'POST',
      url: '/v1/ai/moderation/scan',
      headers: SVC_AUTH_HEADERS,
      payload: {
        scanId: 'scan_clean_1',
        podId: 'pod_1',
        userId: 'usr_1',
        textContent: 'We totally killed that exam today, I am dying of laughter right now',
        audioTranscript: 'Dead tired after library grind',
        onDeviceNsfwFlag: false,
      },
    });
    assert.equal(cleanRes.statusCode, 200);
    assert.equal(cleanRes.json().riskLevel, ModerationRiskLevel.MODERATION_RISK_LEVEL_CLEAN);

    // Dotted AND spaced adversarial evasion ("k.i.l.l y.o.u.r.s.e.l.f" & "k i l l   y o u r s e l f") -> CRITICAL_BLOCK
    const dottedThreat = await runtime.app.inject({
      method: 'POST',
      url: '/v1/ai/moderation/scan',
      headers: SVC_AUTH_HEADERS,
      payload: {
        scanId: 'scan_dotted_1',
        podId: 'pod_1',
        userId: 'usr_evader',
        textContent: 'go k.i.l.l y.o.u.r.s.e.l.f right now',
        audioTranscript: '',
        onDeviceNsfwFlag: false,
      },
    });
    assert.equal(dottedThreat.json().riskLevel, ModerationRiskLevel.MODERATION_RISK_LEVEL_CRITICAL_BLOCK);
    assert.equal(dottedThreat.json().muteLivekitTrack, true);

    const spacedThreat = await runtime.app.inject({
      method: 'POST',
      url: '/v1/ai/moderation/scan',
      headers: SVC_AUTH_HEADERS,
      payload: {
        scanId: 'scan_spaced_1',
        podId: 'pod_1',
        userId: 'usr_evader',
        textContent: 'k i l l   y o u r s e l f',
        audioTranscript: '',
        onDeviceNsfwFlag: false,
      },
    });
    assert.equal(spacedThreat.json().riskLevel, ModerationRiskLevel.MODERATION_RISK_LEVEL_CRITICAL_BLOCK);

    // Leetspeak peer harassment -> AUTO_MUTE_TOXIC
    const toxicRes = await runtime.app.inject({
      method: 'POST',
      url: '/v1/ai/moderation/scan',
      headers: SVC_AUTH_HEADERS,
      payload: {
        scanId: 'scan_tox_1',
        podId: 'pod_1',
        userId: 'usr_troll',
        textContent: 'y0u are w0rthl3ss tr@sh human',
        audioTranscript: '',
        onDeviceNsfwFlag: false,
      },
    });
    assert.equal(toxicRes.json().riskLevel, ModerationRiskLevel.MODERATION_RISK_LEVEL_AUTO_MUTE_TOXIC);
    assert.equal(toxicRes.json().muteLivekitTrack, true);

    // Compassionate 988 Self-Harm Crisis Intervention (Bangla)
    const crisisBn = await runtime.app.inject({
      method: 'POST',
      url: '/v1/ai/moderation/scan',
      headers: SVC_AUTH_HEADERS,
      payload: {
        scanId: 'scan_crisis_bn',
        podId: 'pod_2',
        userId: 'usr_in_pain',
        textContent: 'বেঁচে থাকার কোনো মানে নেই, মরে যেতে চাই',
        audioTranscript: '',
        onDeviceNsfwFlag: false,
      },
    });
    const crisisBody = crisisBn.json();
    assert.equal(crisisBody.riskLevel, ModerationRiskLevel.MODERATION_RISK_LEVEL_SELF_HARM_CRISIS_SUPPORT);
    assert.equal(crisisBody.provideCrisisHelpline, true);
    assert.equal(crisisBody.muteLivekitTrack, false);
    assert.equal(crisisBody.crisisSupport.hotlineCode, '988');

    // On-Device <5ms NSFW Cryptographic Clearance Token Verification + Replay Block
    const nowMs = Date.now();
    const frameHash = createHash('sha256').update('camera-frame-001').digest('hex');
    const validToken = issueOnDeviceNsfwClearanceToken(TEST_CFG.ON_DEVICE_NSFW_HMAC_SECRET, {
      userId: 'usr_cam_1',
      frameSha256: frameHash,
      modelVersion: 'flare-coreml-nsfw-v2',
      nsfwProbability: 0.012,
      inferenceLatencyMs: 3.4,
      capturedAtUnixMs: nowMs,
    });

    const verifyOk = await runtime.app.inject({
      method: 'POST',
      url: '/v1/ai/nsfw-token/verify',
      headers: SVC_AUTH_HEADERS,
      payload: validToken,
    });
    assert.equal(verifyOk.statusCode, 200);
    assert.equal(verifyOk.json().valid, true);

    const replayAttempt = await runtime.app.inject({
      method: 'POST',
      url: '/v1/ai/nsfw-token/verify',
      headers: SVC_AUTH_HEADERS,
      payload: validToken,
    });
    assert.equal(replayAttempt.statusCode, 403);
    assert.equal(replayAttempt.json().reason, 'FRAME_REPLAY_DETECTED');
  } finally {
    await runtime.app.close();
  }
});

test('3.4a ORACLE Bilingual Copilot + Exact ClickHouse Init-SQL Parity & Comma-Join Sandbox Block', async () => {
  const runtime = await createAiWorkerServer({ config: TEST_CFG });
  try {
    const clickhouseInitSql = readFileSync(
      resolve(process.cwd(), '../../infra/docker/init/02-clickhouse-init.sql'),
      'utf8',
    );

    const ts1 = Date.now();
    const prompts = [
      { id: 'q_bn_1', locale: 'bn-BD', text: 'অস্টিনে পড রিটেনশন এবং কোরম স্ট্যাটাস কেমন?' },
      { id: 'q_en_2', locale: 'en', text: 'Show 9:09 showdown polarization in Toronto' },
      { id: 'q_en_3', locale: 'en', text: 'Show FinOps unit margin and infra cost' },
      { id: 'q_en_4', locale: 'en', text: 'Check phantom mirror pod troll quarantine' },
      { id: 'q_en_5', locale: 'en', text: 'Show Safe-Haven cafe venue CPA conversions' },
    ];

    for (const item of prompts) {
      const tok = signOracleStaffRequestToken(
        TEST_CFG.ORACLE_STAFF_VERIFY_SECRET,
        'stf_founder',
        item.id,
        ts1,
      );
      const res = await runtime.app.inject({
        method: 'POST',
        url: '/v1/ai/oracle/query',
        headers: {
          'x-oracle-staff-token': tok,
          'x-oracle-timestamp': String(ts1),
        },
        payload: {
          queryId: item.id,
          staffId: 'stf_founder',
          promptText: item.text,
          preferredLocale: item.locale,
          targetMetroFilter: 'us-atx',
        },
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(validateReadOnlyAnalyticsSql(body.generatedReadonlySql).safe, true);
      // Cross-phase subatomic invariant: every targetTable MUST exist in 02-clickhouse-init.sql!
      assert.ok(
        clickhouseInitSql.includes(`CREATE TABLE IF NOT EXISTS ${body.targetTable}`),
        `ORACLE targetTable ${body.targetTable} missing from 02-clickhouse-init.sql!`,
      );
    }

    // Comma-join smuggling, PII schema access, multi-statement, and remote function attempts -> 100% blocked
    assert.equal(
      validateReadOnlyAnalyticsSql(
        'SELECT count() FROM flare_telemetry.showdown_vote_events, hidden_db.secrets LIMIT 10',
      ).safe,
      false,
    );
    assert.equal(validateReadOnlyAnalyticsSql('SELECT * FROM core.users LIMIT 10').safe, false);
    assert.equal(
      validateReadOnlyAnalyticsSql('SELECT * FROM governance.staff_principals LIMIT 10').safe,
      false,
    );
    assert.equal(
      validateReadOnlyAnalyticsSql("SELECT * FROM url('http://evil.invalid', CSV) LIMIT 5").safe,
      false,
    );
  } finally {
    await runtime.app.close();
  }
});

test('3.4b <300ms Alibi Rescue Call conversational voice engine + NATS bus & 0ms Crypto-Shredding', async () => {
  const runtime = await createAiWorkerServer({ config: TEST_CFG });
  try {
    const startRes = await runtime.app.inject({
      method: 'POST',
      url: '/v1/ai/alibi/session',
      headers: SVC_AUTH_HEADERS,
      payload: {
        sessionId: 'alibi_sess_01',
        userId: 'usr_safe_exit',
        persona: AlibiPersona.ALIBI_PERSONA_CONCERNED_MOM,
        delaySeconds: 10,
        callerDisplayLabel: '',
      },
    });
    assert.equal(startRes.statusCode, 201);
    const session = startRes.json();
    assert.equal(session.callerDisplayLabel, 'Mom');
    assert.ok(session.openingAudioPacket.firstByteLatencyMs < 300);

    const hijackAttempt = await runtime.app.inject({
      method: 'POST',
      url: '/v1/ai/alibi/turn',
      headers: SVC_AUTH_HEADERS,
      payload: {
        sessionId: 'alibi_sess_01',
        userId: 'usr_attacker',
        userUtterance: 'Wait what happened?',
      },
    });
    assert.equal(hijackAttempt.statusCode, 404);

    const turn1 = (
      await runtime.app.inject({
        method: 'POST',
        url: '/v1/ai/alibi/turn',
        headers: SVC_AUTH_HEADERS,
        payload: {
          sessionId: 'alibi_sess_01',
          userId: 'usr_safe_exit',
          userUtterance: 'Wait really, what happened?',
        },
      })
    ).json();
    assert.equal(turn1.shouldEndCallGracefully, false);

    const turn2 = (
      await runtime.app.inject({
        method: 'POST',
        url: '/v1/ai/alibi/turn',
        headers: SVC_AUTH_HEADERS,
        payload: {
          sessionId: 'alibi_sess_01',
          userId: 'usr_safe_exit',
          userUtterance: 'Okay heading out right now, on my way!',
        },
      })
    ).json();
    assert.equal(turn2.shouldEndCallGracefully, true);

    await runtime.nats.dispatchInbound('flare.ai.tensor.infer', {
      requestId: 'nats_t_1',
      userId: 'usr_to_shred',
      rawText: 'Looking for rooftop coffee chat',
      audioEphemeralKey: '',
      keystrokeArousalHint: 0.1,
      localWeatherCode: 'clear',
      localHour24: 20,
    });
    assert.ok(runtime.tensorEngine.getCachedUserTensor('usr_to_shred'));

    await runtime.nats.dispatchInbound('flare.privacy.user.shredded', {
      userId: 'usr_to_shred',
    });
    assert.equal(runtime.tensorEngine.getCachedUserTensor('usr_to_shred'), undefined);
  } finally {
    await runtime.app.close();
  }
});

test('3.X Subatomic Audit: stretched 988 crisis, silent-PCM non-sarcasm, short-keyword word boundary, ORACLE smuggling, shred & prod secrets', async () => {
  const runtime = await createAiWorkerServer({ config: TEST_CFG });
  try {
    const scan = (scanId: string, textContent: string) =>
      runtime.safetyEngine.scan({
        scanId,
        podId: 'pod_x',
        userId: 'usr_x',
        textContent,
        audioTranscript: '',
        onDeviceNsfwFlag: false,
      } as Parameters<typeof runtime.safetyEngine.scan>[0]);

    // Double-letter stretching must never corrupt "kill" into "kil" and bypass the 988 guardrail
    for (const stretched of ['i want to killll myself', 'kiiiiill myself', 'k*i*l*l myself', 'k/i/l/l myself']) {
      assert.equal(
        scan(`s_${stretched}`, stretched).riskLevel,
        ModerationRiskLevel.MODERATION_RISK_LEVEL_SELF_HARM_CRISIS_SUPPORT,
        stretched,
      );
    }
    assert.equal(
      scan('s_kys_slash', 'just k/y/s already').riskLevel,
      ModerationRiskLevel.MODERATION_RISK_LEVEL_CRITICAL_BLOCK,
    );
    assert.equal(
      scan('s_wj', 'kill\u2060 yourself').riskLevel,
      ModerationRiskLevel.MODERATION_RISK_LEVEL_CRITICAL_BLOCK,
    );
    assert.equal(
      scan('s_benign', 'We totally killed that exam, dying of laughter, dead tired').riskLevel,
      ModerationRiskLevel.MODERATION_RISK_LEVEL_CLEAN,
    );

    // Moderation HTTP route must publish LiveKit mute + crisis side-effects on NATS
    runtime.nats.clearOutbox();
    await runtime.app.inject({
      method: 'POST',
      url: '/v1/ai/moderation/scan',
      headers: SVC_AUTH_HEADERS,
      payload: { scanId: 'scan_http_crisis', podId: 'pod_9', userId: 'usr_9', textContent: 'i want to end my life', audioTranscript: '', onDeviceNsfwFlag: false },
    });
    assert.ok(runtime.nats.drainOutboxSnapshot().some((e) => e.subject === 'flare.safety.crisis.support'));

    // Silent all-zero PCM16 buffer (-60 dB) must never flip a sincere message into irony
    const silent = runtime.tensorEngine.infer({
      requestId: 'req_silent',
      userId: 'usr_silent',
      rawText: 'I really love this, thank you so much',
      audioEphemeralKey: '',
      keystrokeArousalHint: 0,
      localWeatherCode: 'clear',
      localHour24: 20,
      pcm16Samples: new Array(2048).fill(0),
    } as Parameters<typeof runtime.tensorEngine.infer>[0]);
    assert.notEqual(silent.pragmaticTone, PragmaticTone.PRAGMATIC_TONE_PLAYFUL_IRONY);

    // Short keyword 'ai' must not fire on "rain"/"wait"/"pain"
    const embed = (text: string) =>
      runtime.tensorEngine.infer({
        requestId: `req_${text}`,
        userId: 'usr_emb',
        rawText: text,
        audioEphemeralKey: '',
        keystrokeArousalHint: 0,
        localWeatherCode: 'clear',
        localHour24: 14,
      } as Parameters<typeof runtime.tensorEngine.infer>[0]).semanticEmbedding;
    const aiVec = embed('ai');
    const rainVec = embed('rain wait pain');
    assert.ok(cosineSimilarity768(aiVec, rainVec) < 0.5);

    // ORACLE read-only sandbox: quoted identifiers, UNION, `#` comments, subqueries, table functions
    const smuggles = [
      'SELECT a FROM flare_telemetry.pod_lifecycle_events UNION ALL SELECT b FROM flare_telemetry.pod_lifecycle_events LIMIT 10',
      'SELECT a FROM "core"."users" LIMIT 10',
      'SELECT a FROM flare_telemetry.pod_lifecycle_events # comment\n LIMIT 10',
      'SELECT a FROM (SELECT * FROM flare_telemetry.pod_lifecycle_events) LIMIT 10',
      'SELECT a FROM flare_telemetry.pod_lifecycle_events CROSS JOIN flare_telemetry.finops_unit_ledger LIMIT 10',
      'SELECT dictGet(x, y, z) FROM flare_telemetry.pod_lifecycle_events LIMIT 10',
      'SELECT a FROM flare_telemetry.pod_lifecycle_events WHERE x IN (SELECT y FROM merge(currentDatabase(), x)) LIMIT 10',
    ];
    for (const sql of smuggles) {
      assert.equal(validateReadOnlyAnalyticsSql(sql).safe, false, sql);
    }

    // NSFW token: ':'-delimiter forgery, out-of-range latency, and erasure of consumed frames
    const frameHash = createHash('sha256').update('frame-shred').digest('hex');
    assert.throws(() =>
      issueOnDeviceNsfwClearanceToken(TEST_CFG.ON_DEVICE_NSFW_HMAC_SECRET, {
        userId: 'usr:forge',
        frameSha256: frameHash,
        modelVersion: 'v2',
        nsfwProbability: 0.01,
        inferenceLatencyMs: 3,
        capturedAtUnixMs: Date.now(),
      }),
    );
    assert.throws(() =>
      issueOnDeviceNsfwClearanceToken(TEST_CFG.ON_DEVICE_NSFW_HMAC_SECRET, {
        userId: 'usr_ok',
        frameSha256: frameHash,
        modelVersion: 'v2',
        nsfwProbability: 0.01,
        inferenceLatencyMs: 9_999,
        capturedAtUnixMs: Date.now(),
      }),
    );
    const tok = issueOnDeviceNsfwClearanceToken(TEST_CFG.ON_DEVICE_NSFW_HMAC_SECRET, {
      userId: 'usr_shred',
      frameSha256: frameHash,
      modelVersion: 'v2',
      nsfwProbability: 0.01,
      inferenceLatencyMs: 3,
      capturedAtUnixMs: Date.now(),
    });
    assert.equal(runtime.safetyEngine.verifyOnDeviceNsfwClearanceToken(tok).valid, true);
    await runtime.nats.dispatchInbound('flare.privacy.user.shredded', { userId: 'usr_shred' });
    assert.equal(runtime.safetyEngine.shredUserFrames('usr_shred'), 0);

    // Alibi: cross-user session id hijack produces a fresh session id
    const victim = runtime.alibiEngine.startSession({
      sessionId: 'sess_shared',
      userId: 'usr_victim',
      persona: AlibiPersona.ALIBI_PERSONA_LOCKED_OUT_ROOMMATE,
      callerDisplayLabel: 'Roomie',
      delaySeconds: 5,
    } as Parameters<typeof runtime.alibiEngine.startSession>[0]);
    const attacker = runtime.alibiEngine.startSession({
      sessionId: 'sess_shared',
      userId: 'usr_attacker',
      persona: AlibiPersona.ALIBI_PERSONA_LOCKED_OUT_ROOMMATE,
      callerDisplayLabel: 'Roomie',
      delaySeconds: 5,
    } as Parameters<typeof runtime.alibiEngine.startSession>[0]);
    assert.equal(victim.sessionId, 'sess_shared');
    assert.notEqual(attacker.sessionId, 'sess_shared');

    // Oracle staff token forbids ':' delimiter smuggling
    assert.throws(() => signOracleStaffRequestToken(TEST_CFG.ORACLE_STAFF_VERIFY_SECRET, 'staff:x', 'q', Date.now()));

    // New Connect routes are registered
    const grpcVerify = await runtime.app.inject({
      method: 'POST',
      url: '/flare.v1.FlareAiInferenceService/VerifyNsfwToken',
      headers: SVC_AUTH_HEADERS,
      payload: {},
    });
    assert.equal(grpcVerify.statusCode, 400);
  } finally {
    await runtime.app.close();
  }

  // Production must refuse dev-default secrets and non-hex secrets
  assert.throws(() => loadAiWorkerConfig({ NODE_ENV: 'production' }), /PRODUCTION_DEFAULT_SECRET_FORBIDDEN/);
  assert.throws(() => loadAiWorkerConfig({ NODE_ENV: 'test', INTERNAL_SERVICE_AUTH_SECRET: 'z'.repeat(64) }));
});
