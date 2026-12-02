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

export type ToxicitySeverityLevel = 'MILD_PROFANITY' | 'ABUSIVE_HARASSMENT' | 'CRITICAL_SEVERE';

/**
 * Graduated Trust Aura penalty scale (max -10 per incident, lower when intercepted pre-exposure):
 * - Mild Profanity:    -3 (pre-exposure) | -6 (verified post-exposure)
 * - Abusive/Harass:    -6 (pre-exposure) | -8 (verified post-exposure)
 * - Critical Severe:   -8 (pre-exposure) | -10 (verified post-exposure)
 */
export function computeGraduatedTrustAuraPenalty(
  severity: ToxicitySeverityLevel,
  caughtPreExposure: boolean,
): number {
  switch (severity) {
    case 'MILD_PROFANITY':
      return caughtPreExposure ? 3.0 : 6.0;
    case 'ABUSIVE_HARASSMENT':
      return caughtPreExposure ? 6.0 : 8.0;
    case 'CRITICAL_SEVERE':
      return caughtPreExposure ? 8.0 : 10.0;
  }
}

export interface TrustAuraDeltaInput {
  readonly currentAura: number;
  readonly mutualResonatesEarned: number;
  readonly participatedInQuorumLock: boolean;
  readonly verifiedIrlShowUp: boolean;
  readonly toxicityFlagsTriggered: number;
  readonly customToxicityPenalty?: number;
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
  if (typeof input.customToxicityPenalty === 'number' && input.customToxicityPenalty > 0) {
    score -= Math.min(10.0, input.customToxicityPenalty);
  } else {
    score -= input.toxicityFlagsTriggered * 10.0;
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score * 100) / 100));
  return {
    nextAura: clamped,
    routeToMirrorQuarantine: clamped < 25.0,
  };
}
