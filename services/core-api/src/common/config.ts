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
  WEBAUTHN_RP_ID: z.string().default('flare.app'),
});

export type CoreApiConfig = z.infer<typeof CoreApiEnvSchema>;

export function loadCoreApiConfig(overrides: Partial<Record<string, string>> = {}): CoreApiConfig {
  return CoreApiEnvSchema.parse({
    ...process.env,
    ...overrides,
  });
}
