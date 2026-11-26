export interface ShowdownSplitResult {
  readonly votesA: number;
  readonly votesB: number;
  readonly ratioA: number;
  readonly ratioB: number;
  readonly posteriorA: number;
  readonly goldenBalanceScore: number;
  readonly isGoldenSplit: boolean;
}

export interface DistrictVoteSummary {
  readonly districtId: string;
  readonly votesA: number;
  readonly votesB: number;
}

export interface ShowdownSchedule {
  readonly scheduledAtUnixMs: number;
  readonly durationMinutes: number;
  readonly closesAtUnixMs: number;
}

/**
 * Calculates next 9:09 PM (21:09) local showdown time for a given UTC offset in hours.
 */
export function calculateNextShowdownTime(
  utcOffsetHours: number,
  referenceTimeMs = Date.now(),
  showdownHour = 21,
  showdownMinute = 9,
  durationMinutes = 51, // Runs until 10:00 PM
): ShowdownSchedule {
  const offsetMs = Math.round(utcOffsetHours * 3600 * 1000);
  const localTime = new Date(referenceTimeMs + offsetMs);

  const candidate = new Date(localTime);
  candidate.setUTCHours(showdownHour, showdownMinute, 0, 0);

  // If local time is already past today's showdown close, schedule for tomorrow
  const closeTime = new Date(candidate.getTime() + durationMinutes * 60 * 1000);
  if (localTime.getTime() > closeTime.getTime()) {
    candidate.setUTCDate(candidate.getUTCDate() + 1);
  }

  const scheduledUtcMs = candidate.getTime() - offsetMs;
  return {
    scheduledAtUnixMs: scheduledUtcMs,
    durationMinutes,
    closesAtUnixMs: scheduledUtcMs + durationMinutes * 60 * 1000,
  };
}

/**
 * Empirical-Bayes Beta-Binomial Golden-Split Optimizer.
 * Regularizes raw vote counts toward an uninformative or balanced prior,
 * measuring closeness to the 50/50 cultural tension sweet spot (48%/52% zone).
 */
export function computeGoldenSplitBalance(
  votesA: number,
  votesB: number,
  priorAlpha = 10,
  priorBeta = 10,
): ShowdownSplitResult {
  const safeA = Math.max(0, Math.trunc(votesA));
  const safeB = Math.max(0, Math.trunc(votesB));
  const total = safeA + safeB;

  const rawRatioA = total > 0 ? safeA / total : 0.5;
  const rawRatioB = total > 0 ? safeB / total : 0.5;

  // Posterior expectation under Beta(priorAlpha, priorBeta) prior
  const posteriorA = (safeA + priorAlpha) / (total + priorAlpha + priorBeta);

  // Closeness to 0.5 (perfect balance). Deviation of 0.05 (45-55%) gives score >= 0.8
  const balanceDeviation = Math.abs(posteriorA - 0.5);
  const goldenBalanceScore = Math.max(0.0, Math.min(1.0, 1.0 - balanceDeviation * 4.0));

  // Golden split zone: 45% - 55% balance (e.g., 48%/52%)
  const isGoldenSplit = posteriorA >= 0.45 && posteriorA <= 0.55;

  return {
    votesA: safeA,
    votesB: safeB,
    ratioA: Math.round(rawRatioA * 1000) / 1000,
    ratioB: Math.round(rawRatioB * 1000) / 1000,
    posteriorA: Math.round(posteriorA * 1000) / 1000,
    goldenBalanceScore: Math.round(goldenBalanceScore * 1000) / 1000,
    isGoldenSplit,
  };
}

/**
 * Computes Jensen-Shannon Divergence (JSD) between two probability distributions.
 * Output bounded in [0, 1] (using log base 2).
 */
export function computeJensenShannonDivergence(
  distP: readonly number[],
  distQ: readonly number[],
): number {
  if (distP.length !== distQ.length || distP.length === 0) {
    throw new Error('Distributions must have identical non-zero dimensions');
  }

  // Normalize to valid distributions
  const sumP = distP.reduce((s, v) => s + Math.max(0, v), 0);
  const sumQ = distQ.reduce((s, v) => s + Math.max(0, v), 0);
  if (sumP <= 0 || sumQ <= 0) return 0;

  const p = distP.map((v) => Math.max(0, v) / sumP);
  const q = distQ.map((v) => Math.max(0, v) / sumQ);
  const m = p.map((pv, i) => 0.5 * (pv + (q[i] ?? 0)));

  const kl = (distA: readonly number[], distB: readonly number[]) => {
    let sum = 0;
    for (let i = 0; i < distA.length; i++) {
      const valA = distA[i] ?? 0;
      const valB = distB[i] ?? 0;
      if (valA > 1e-12 && valB > 1e-12) {
        sum += valA * Math.log2(valA / valB);
      }
    }
    return sum;
  };

  const jsd = 0.5 * kl(p, m) + 0.5 * kl(q, m);
  return Math.max(0.0, Math.min(1.0, Math.round(jsd * 10000) / 10000));
}
