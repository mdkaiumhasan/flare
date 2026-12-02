import { z } from 'zod';
import { DEFAULT_FLARE_VALKEY_URL } from '@flare/shared/valkey';

const HexSecret64 = z.string().regex(/^[0-9a-fA-F]{64,}$/, 'Expected >=32-byte hex secret');
const HexSecretExact64 = z.string().regex(/^[0-9a-fA-F]{64}$/, 'Expected exact 32-byte hex secret');

const DEV_DEFAULTS = {
  ATTESTATION_CHALLENGE_SECRET: 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
  BLIND_HMAC_EPOCH_MASTER_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  CONSTELLATION_KMS_MASTER_KEY: 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789',
  JWT_ACCESS_SECRET: '11223344556677889900aabbccddeeff11223344556677889900aabbccddeeff',
  OIDC_PROVIDER_ATTESTATION_SECRET: '223344556677889900aabbccddeeff11223344556677889900aabbccddeeff11',
  AGE_PROVIDER_SIGNING_SECRET: '99887766554433221100ffeeddccbbaa99887766554433221100ffeeddccbbaa',
  SOVEREIGN_BOOTSTRAP_SECRET: 'aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55',
  INTERNAL_SERVICE_AUTH_SECRET: '55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa',
  ALIBI_CALLKIT_SIGNING_SECRET: 'bbccddeeff00112233445566778899aabbccddeeff00112233445566778899aa',
  STRIPE_SECRET_KEY: 'sk_test_0000000000000000000000000000000000000000000000000000000000000000',
  STRIPE_WEBHOOK_SECRET: 'whsec_000000000000000000000000000000000000000000000000000000000000',
  REVCAT_API_KEY: 'rcapi_000000000000000000000000000000000000000000000000000000000000',
} as const;

const CoreApiEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CORE_API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().optional(),
  VALKEY_URL: z.string().default(DEFAULT_FLARE_VALKEY_URL),
  ATTESTATION_CHALLENGE_SECRET: HexSecret64.default(DEV_DEFAULTS.ATTESTATION_CHALLENGE_SECRET),
  BLIND_HMAC_EPOCH_MASTER_KEY: HexSecret64.default(DEV_DEFAULTS.BLIND_HMAC_EPOCH_MASTER_KEY),
  CONSTELLATION_KMS_MASTER_KEY: HexSecretExact64.default(DEV_DEFAULTS.CONSTELLATION_KMS_MASTER_KEY),
  JWT_ACCESS_SECRET: HexSecret64.default(DEV_DEFAULTS.JWT_ACCESS_SECRET),
  OIDC_PROVIDER_ATTESTATION_SECRET: HexSecret64.default(DEV_DEFAULTS.OIDC_PROVIDER_ATTESTATION_SECRET),
  AGE_PROVIDER_SIGNING_SECRET: HexSecret64.default(DEV_DEFAULTS.AGE_PROVIDER_SIGNING_SECRET),
  SOVEREIGN_BOOTSTRAP_SECRET: HexSecret64.default(DEV_DEFAULTS.SOVEREIGN_BOOTSTRAP_SECRET),
  INTERNAL_SERVICE_AUTH_SECRET: HexSecret64.default(DEV_DEFAULTS.INTERNAL_SERVICE_AUTH_SECRET),
  ALIBI_CALLKIT_SIGNING_SECRET: HexSecret64.default(DEV_DEFAULTS.ALIBI_CALLKIT_SIGNING_SECRET),
  STRIPE_SECRET_KEY: z.string().min(10).default(DEV_DEFAULTS.STRIPE_SECRET_KEY),
  STRIPE_WEBHOOK_SECRET: z.string().min(10).default(DEV_DEFAULTS.STRIPE_WEBHOOK_SECRET),
  REVCAT_API_KEY: z.string().min(10).default(DEV_DEFAULTS.REVCAT_API_KEY),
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
  const parsed = CoreApiEnvSchema.parse({
    ...process.env,
    ...overrides,
  });
  if (parsed.NODE_ENV === 'production') {
    for (const [key, devVal] of Object.entries(DEV_DEFAULTS)) {
      if ((parsed as Record<string, unknown>)[key]?.toString().toLowerCase() === devVal) {
        throw new Error(`FATAL_PRODUCTION_CONFIG: ${key} must not use development default secret`);
      }
    }
  }
  return parsed;
}
