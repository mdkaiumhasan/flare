/**
 * Mirrors Go corecrypto.ComputeScarcityResonateWeight identically.
 * Prevents indiscriminate right-swiping inflation (Tinder failure mode).
 */
export function computeScarcityResonateWeight(
  podsParticipated: number,
  resonatesCast: number,
): number {
  const baselineSelectivity = 0.35;
  const penaltyKappa = 28.0;

  const safePods = Math.max(0, Math.trunc(podsParticipated));
  let safeResonates = Math.max(0, Math.trunc(resonatesCast));
  if (safePods > 0 && safeResonates > safePods) {
    safeResonates = safePods;
  }

  const smoothedRate = (safeResonates + 1) / (safePods + 3);
  if (smoothedRate <= baselineSelectivity) {
    return 1.0;
  }
  const excess = smoothedRate - baselineSelectivity;
  const weight = 1.0 / (1.0 + penaltyKappa * excess * excess);
  return Math.max(0.05, Math.round(weight * 10000) / 10000);
}

export interface TrustAuraDeltaInput {
  readonly currentAura: number;
  readonly mutualResonatesEarned: number;
  readonly participatedInQuorumLock: boolean;
  readonly verifiedIrlShowUp: boolean;
  readonly toxicityFlagsTriggered: number;
  readonly irlNoShowFlake: boolean;
}

/**
 * Updates invisible Trust & Vibe Aura score in [0, 100].
 * Users dropping below 25 are silently routed to HSGE-OMEGA Phantom Mirror-Pods.
 */
export function computeUpdatedTrustAura(input: TrustAuraDeltaInput): {
  readonly nextAura: number;
  readonly routeToMirrorQuarantine: boolean;
} {
  let score = input.currentAura;
  score += Math.min(3, input.mutualResonatesEarned) * 1.4;
  if (input.participatedInQuorumLock) score += 2.0;
  if (input.verifiedIrlShowUp) score += 4.5;
  if (input.irlNoShowFlake) score -= 8.0;
  score -= input.toxicityFlagsTriggered * 18.0;

  const clamped = Math.max(0, Math.min(100, Math.round(score * 100) / 100));
  return {
    nextAura: clamped,
    routeToMirrorQuarantine: clamped < 25.0,
  };
}
