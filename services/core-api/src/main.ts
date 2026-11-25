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
import { loadCoreApiConfig } from './common/config.js';

export async function createCoreApiFastifyApp(
  options: CoreApiModuleOptions = {},
): Promise<NestFastifyApplication> {
  const adapter = new FastifyAdapter({
    logger: false,
    bodyLimit: 262_144, // 256 KB strict JSON control-plane limit
    genReqId: (req: IncomingMessage) => {
      const incoming = req.headers['x-request-id'];
      return typeof incoming === 'string' && incoming.length > 0 ? incoming : randomUUID();
    },
  });

  const app = await NestFactory.create<NestFastifyApplication>(
    CoreApiAppModule.register(options),
    adapter,
    { logger: false },
  );

  app.enableCors({
    origin: true,
    credentials: true,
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
export * from './store/core-store.interface.js';
export * from './store/in-memory-core.store.js';
export * from './store/postgres-core.store.js';
