import { z } from 'zod';

const HEX_SECRET = z
  .string()
  .min(64)
  .regex(/^[0-9a-fA-F]{64,}$/, 'Secret must be a hex string of at least 64 characters');

const DEV_DEFAULT_SECRETS = {
  INTERNAL_SERVICE_AUTH_SECRET: '55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa',
  ON_DEVICE_NSFW_HMAC_SECRET: '445566778899aabbccddeeff00112233445566778899aabbccddeeff00112233',
  ORACLE_STAFF_VERIFY_SECRET: '778899aabbccddeeff00112233445566778899aabbccddeeff00112233445566',
  ALIBI_CALLKIT_SIGNING_SECRET: 'bbccddeeff00112233445566778899aabbccddeeff00112233445566778899aa',
} as const;

const AiWorkerEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  AI_WORKER_PORT: z.coerce.number().int().min(1).max(65535).default(4200),
  NATS_URL: z.string().default('nats://localhost:4222'),
  INFERENCE_SLA_MS: z.coerce.number().positive().default(12),
  ALIBI_VOICE_SLA_MS: z.coerce.number().positive().default(300),
  CORS_ALLOWED_ORIGINS: z.string().default('http://localhost:3000,http://localhost:3001'),
  INTERNAL_SERVICE_AUTH_SECRET: HEX_SECRET.default(DEV_DEFAULT_SECRETS.INTERNAL_SERVICE_AUTH_SECRET),
  ON_DEVICE_NSFW_HMAC_SECRET: HEX_SECRET.default(DEV_DEFAULT_SECRETS.ON_DEVICE_NSFW_HMAC_SECRET),
  ORACLE_STAFF_VERIFY_SECRET: HEX_SECRET.default(DEV_DEFAULT_SECRETS.ORACLE_STAFF_VERIFY_SECRET),
  ALIBI_CALLKIT_SIGNING_SECRET: HEX_SECRET.default(DEV_DEFAULT_SECRETS.ALIBI_CALLKIT_SIGNING_SECRET),
});

export type AiWorkerConfig = z.infer<typeof AiWorkerEnvSchema>;

export function loadAiWorkerConfig(
  overrides: Partial<Record<string, string>> = {},
): AiWorkerConfig {
  const cfg = AiWorkerEnvSchema.parse({
    ...process.env,
    ...overrides,
  });
  if (cfg.NODE_ENV === 'production') {
    for (const [key, devValue] of Object.entries(DEV_DEFAULT_SECRETS)) {
      const live = cfg[key as keyof typeof DEV_DEFAULT_SECRETS];
      if (live.toLowerCase() === devValue.toLowerCase()) {
        throw new Error(`PRODUCTION_DEFAULT_SECRET_FORBIDDEN:${key}`);
      }
    }
  }
  return cfg;
}

export function parseAiCorsAllowedOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}
