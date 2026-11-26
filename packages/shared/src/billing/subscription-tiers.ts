/**
 * FLARE+ Subscription Tier Definitions & Feature Gates
 *
 * Tiers: FREE (default) | PLUS ($9.99/mo)
 * PLUS features: Global Teleport, 24h Rewind, Custom Accents
 */

export type FlarePlusTier = 'FREE' | 'PLUS';

export const FLARE_PLUS_MONTHLY_PRICE_CENTS = 999;
export const FLARE_PLUS_ANNUAL_PRICE_CENTS = 7999; // ~$79.99/yr (save 33%)

export interface FlarePlusFeatureGate {
  /** Teleport to any metro worldwide (bypasses elastic liquidity ring locality) */
  readonly globalTeleport: boolean;
  /** Rewind and revisit pods from last 24h (normally ephemeral, gone in 45m) */
  readonly rewind24h: boolean;
  /** Custom pod accent/theme overlay (cosmetic personalization) */
  readonly customAccents: boolean;
  /** Priority matching in elastic ring (sorted before free users at same wait) */
  readonly priorityMatching: boolean;
  /** Extended constellation vault (100 memories vs 25 for free) */
  readonly extendedVault: boolean;
}

const FREE_GATES: FlarePlusFeatureGate = {
  globalTeleport: false,
  rewind24h: false,
  customAccents: false,
  priorityMatching: false,
  extendedVault: false,
};

const PLUS_GATES: FlarePlusFeatureGate = {
  globalTeleport: true,
  rewind24h: true,
  customAccents: true,
  priorityMatching: true,
  extendedVault: true,
};

export function getFeatureGates(tier: FlarePlusTier): FlarePlusFeatureGate {
  return tier === 'PLUS' ? PLUS_GATES : FREE_GATES;
}

export function isFeatureUnlocked(
  tier: FlarePlusTier,
  feature: keyof FlarePlusFeatureGate,
): boolean {
  return getFeatureGates(tier)[feature];
}

export interface SubscriptionCheckResult {
  readonly tier: FlarePlusTier;
  readonly isActive: boolean;
  readonly expiresAtUnixMs: number | null;
  readonly features: FlarePlusFeatureGate;
}

export function evaluateSubscriptionStatus(
  tier: FlarePlusTier,
  isActive: boolean,
  expiresAtUnixMs: number | null,
  nowUnixMs: number,
): SubscriptionCheckResult {
  const effectiveTier: FlarePlusTier =
    tier === 'PLUS' && isActive && (expiresAtUnixMs === null || expiresAtUnixMs > nowUnixMs)
      ? 'PLUS'
      : 'FREE';

  return {
    tier: effectiveTier,
    isActive: effectiveTier === 'PLUS',
    expiresAtUnixMs,
    features: getFeatureGates(effectiveTier),
  };
}

/** Vault memory limit per tier */
export const VAULT_LIMIT_FREE = 25;
export const VAULT_LIMIT_PLUS = 100;

export function getVaultLimit(tier: FlarePlusTier): number {
  return tier === 'PLUS' ? VAULT_LIMIT_PLUS : VAULT_LIMIT_FREE;
}
