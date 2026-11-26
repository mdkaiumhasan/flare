import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { fileURLToPath } from 'node:url';
import { CoreApiAppModule, type CoreApiModuleOptions } from './app.module.js';
import { loadCoreApiConfig, parseCorsAllowedOrigins } from './common/config.js';
import { TelemetryService } from './common/telemetry.js';
import { createTraceparent, parseTraceparent } from './common/trace-context.js';

export async function createCoreApiFastifyApp(
  options: CoreApiModuleOptions = {},
): Promise<NestFastifyApplication> {
  const resolvedConfig = options.config ?? loadCoreApiConfig();
  const adapter = new FastifyAdapter({
    logger: false,
    bodyLimit: 262_144, // 256 KB strict JSON control-plane limit
    genReqId: (req: IncomingMessage) => {
      const incoming = req.headers['x-request-id'];
      return typeof incoming === 'string' && /^[a-zA-Z0-9._-]{1,64}$/.test(incoming)
        ? incoming
        : randomUUID();
    },
  });

  const app = await NestFactory.create<NestFastifyApplication>(
    CoreApiAppModule.register(options),
    adapter,
    { logger: false },
  );

  app.enableCors({
    origin: parseCorsAllowedOrigins(resolvedConfig.CORS_ALLOWED_ORIGINS),
    credentials: true,
  });

  // W3C Trace Context propagation + Phase 12 OTLP span recorder
  const telemetry = app.get(TelemetryService);
  const fastify = app.getHttpAdapter().getInstance();
  fastify.addHook('onRequest', async (request, reply) => {
    const incoming = parseTraceparent(request.headers['traceparent']);
    const outbound = createTraceparent(incoming?.traceId, incoming?.flags ?? '01');
    (request as unknown as Record<string, unknown>)['__flareTraceStartMs'] = performance.now();
    (request as unknown as Record<string, unknown>)['__flareInboundParentSpan'] = incoming?.spanId ?? null;
    (request as unknown as Record<string, unknown>)['__flareOutboundTrace'] = outbound;
    reply.header('traceparent', outbound);
  });

  fastify.addHook('onResponse', async (request, reply) => {
    const meta = request as unknown as Record<string, unknown>;
    const startMs = typeof meta['__flareTraceStartMs'] === 'number' ? meta['__flareTraceStartMs'] : performance.now();
    const outbound = typeof meta['__flareOutboundTrace'] === 'string' ? parseTraceparent(meta['__flareOutboundTrace']) : null;
    if (outbound) {
      telemetry.recordOtlpSpan({
        traceId: outbound.traceId,
        spanId: outbound.spanId,
        parentSpanId: typeof meta['__flareInboundParentSpan'] === 'string' ? meta['__flareInboundParentSpan'] : null,
        operationName: `${request.method} ${request.url.split('?')[0]}`,
        statusCode: reply.statusCode,
        durationMs: Math.round((performance.now() - startMs) * 1000) / 1000,
        startedAtUnixMs: Date.now(),
      });
    }
  });

  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

const isDirectMain =
  process.argv[1] &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();

if (isDirectMain) {
  const cfg = loadCoreApiConfig();
  createCoreApiFastifyApp({ config: cfg })
    .then(async (app) => {
      await app.listen(cfg.CORE_API_PORT, '0.0.0.0');
      console.log(`[FLARE-CORE-API] NestJS + Fastify Control Plane listening on :${cfg.CORE_API_PORT}`);
    })
    .catch((err) => {
      console.error('[FLARE-CORE-API] Fatal startup error:', err);
      process.exit(1);
    });
}

export * from './app.module.js';
export * from './common/config.js';
export * from './common/nats-bus.service.js';
export * from './common/telemetry.js';
export * from './common/trace-context.js';
export * from './modules/billing/billing.service.js';
export * from './modules/governance/governance.service.js';
export * from './modules/orbits/orbits.service.js';
export * from './modules/partners/partners.service.js';
export * from './modules/pods/pods.service.js';
export * from './store/core-store.interface.js';
export * from './store/in-memory-core.store.js';
export * from './store/postgres-core.store.js';
