import { z } from 'zod';

const AiWorkerEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  AI_WORKER_PORT: z.coerce.number().int().min(1).max(65535).default(4200),
  NATS_URL: z.string().default('nats://localhost:4222'),
  INFERENCE_SLA_MS: z.coerce.number().positive().default(12),
  ALIBI_VOICE_SLA_MS: z.coerce.number().positive().default(300),
  CORS_ALLOWED_ORIGINS: z.string().default('http://localhost:3000,http://localhost:3001'),
  INTERNAL_SERVICE_AUTH_SECRET: z
    .string()
    .min(64)
    .default('55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa'),
  ON_DEVICE_NSFW_HMAC_SECRET: z
    .string()
    .min(64)
    .default('445566778899aabbccddeeff00112233445566778899aabbccddeeff00112233'),
  ORACLE_STAFF_VERIFY_SECRET: z
    .string()
    .min(64)
    .default('778899aabbccddeeff00112233445566778899aabbccddeeff00112233445566'),
  ALIBI_CALLKIT_SIGNING_SECRET: z
    .string()
    .min(64)
    .default('bbccddeeff00112233445566778899aabbccddeeff00112233445566778899aa'),
});

export type AiWorkerConfig = z.infer<typeof AiWorkerEnvSchema>;

export function loadAiWorkerConfig(
  overrides: Partial<Record<string, string>> = {},
): AiWorkerConfig {
  return AiWorkerEnvSchema.parse({
    ...process.env,
    ...overrides,
  });
}

export function parseAiCorsAllowedOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}
