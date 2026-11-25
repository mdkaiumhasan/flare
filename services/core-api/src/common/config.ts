import { z } from 'zod';

const CoreApiEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CORE_API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().optional(),
  ATTESTATION_CHALLENGE_SECRET: z
    .string()
    .min(64)
    .default('fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210'),
  BLIND_HMAC_EPOCH_MASTER_KEY: z
    .string()
    .min(64)
    .default('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'),
  CONSTELLATION_KMS_MASTER_KEY: z
    .string()
    .length(64)
    .default('abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789'),
  JWT_ACCESS_SECRET: z
    .string()
    .min(64)
    .default('11223344556677889900aabbccddeeff11223344556677889900aabbccddeeff'),
  AGE_PROVIDER_SIGNING_SECRET: z
    .string()
    .min(64)
    .default('99887766554433221100ffeeddccbbaa99887766554433221100ffeeddccbbaa'),
  SOVEREIGN_BOOTSTRAP_SECRET: z
    .string()
    .min(64)
    .default('aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55'),
  INTERNAL_SERVICE_AUTH_SECRET: z
    .string()
    .min(64)
    .default('55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa'),
  WEBAUTHN_RP_ID: z.string().default('flare.app'),
  CORS_ALLOWED_ORIGINS: z.string().default('http://localhost:3000,http://localhost:3001'),
});

export function parseCorsAllowedOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

export type CoreApiConfig = z.infer<typeof CoreApiEnvSchema>;

export function loadCoreApiConfig(overrides: Partial<Record<string, string>> = {}): CoreApiConfig {
  return CoreApiEnvSchema.parse({
    ...process.env,
    ...overrides,
  });
}
