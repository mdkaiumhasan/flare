/**
 * Per-Pod Unit Economics FinOps Ledger
 *
 * Calculates real-time net margin per pod by aggregating:
 * - Revenue: CPA check-in conversions + FLARE+ pro-rata + Sponsored Showdown
 * - Costs: Compute (ECS/EKS) + LiveKit SFU + AI inference
 */

export interface PodRevenueBreakdown {
  readonly cpaCheckinRevenueCents: number;
  readonly flarePlusProRataCents: number;
  readonly sponsoredShowdownCents: number;
}

export interface PodCostBreakdown {
  readonly computeCostCents: number;
  readonly livekitSfuCostCents: number;
  readonly aiInferenceCostCents: number;
}

export interface PodUnitEconomics {
  readonly podId: string;
  readonly metroCode: string;
  readonly revenue: PodRevenueBreakdown;
  readonly costs: PodCostBreakdown;
  readonly totalRevenueCents: number;
  readonly totalCostCents: number;
  readonly netMarginCents: number;
  readonly marginPercentage: number;
  readonly isMarginPositive: boolean;
}

/**
 * Calculate per-pod unit economics.
 *
 * Revenue Sources:
 * - CPA check-in: Actual CPA charged per dual-attested check-in at partner venues
 * - FLARE+ pro-rata: Monthly sub ($9.99) / 30 days / avg pods per day (~4)
 * - Sponsored showdown: CPA per vote in sponsored 9:09 PM showdowns
 *
 * Cost Sources (estimated per pod):
 * - Compute: ~$0.004 per pod-minute (EKS Graviton3 amortized)
 * - LiveKit SFU: ~$0.002 per participant-minute
 * - AI inference: ~$0.001 per moderation + tensor call
 */
export function calculatePodUnitEconomics(
  podId: string,
  metroCode: string,
  revenue: PodRevenueBreakdown,
  costs: PodCostBreakdown,
): PodUnitEconomics {
  const totalRevenueCents =
    revenue.cpaCheckinRevenueCents +
    revenue.flarePlusProRataCents +
    revenue.sponsoredShowdownCents;

  const totalCostCents =
    costs.computeCostCents +
    costs.livekitSfuCostCents +
    costs.aiInferenceCostCents;

  const netMarginCents = totalRevenueCents - totalCostCents;
  const marginPercentage = totalRevenueCents > 0
    ? Math.round((netMarginCents / totalRevenueCents) * 10000) / 100
    : 0;

  return {
    podId,
    metroCode,
    revenue,
    costs,
    totalRevenueCents,
    totalCostCents,
    netMarginCents,
    marginPercentage,
    isMarginPositive: netMarginCents > 0,
  };
}

/** Estimate FLARE+ pro-rata revenue contribution per pod */
export function estimateFlarePlusProRata(
  plusMembersInPod: number,
  avgPodsPerUserPerDay: number,
): number {
  if (plusMembersInPod <= 0 || avgPodsPerUserPerDay <= 0) return 0;
  // $9.99/mo = 999 cents / 30 days = 33.3 cents/day per member
  // Per pod = daily / avg pods per day
  const dailyCentsPerMember = Math.round(999 / 30);
  return Math.round((dailyCentsPerMember * plusMembersInPod) / avgPodsPerUserPerDay);
}

/** Standard compute cost estimation per pod based on duration and member count */
export function estimatePodComputeCost(
  durationMinutes: number,
  memberCount: number,
): PodCostBreakdown {
  // Per-minute cost estimates in cents (1 cent = $0.01)
  const computeCentsPerMinute = 0.4;      // ~$0.004/min
  const livekitCentsPerParticipantMin = 0.2; // ~$0.002/participant-min
  const aiCentsPerCall = 0.1;              // ~$0.001/call, estimated 1 call per member per minute

  const computeCostCents = Math.round(durationMinutes * computeCentsPerMinute * 100) / 100;
  const livekitSfuCostCents = Math.round(durationMinutes * memberCount * livekitCentsPerParticipantMin * 100) / 100;
  const aiInferenceCostCents = Math.round(durationMinutes * memberCount * aiCentsPerCall * 100) / 100;

  return {
    computeCostCents: Math.ceil(computeCostCents),
    livekitSfuCostCents: Math.ceil(livekitSfuCostCents),
    aiInferenceCostCents: Math.ceil(aiInferenceCostCents),
  };
}

export interface MetroFinOpsSnapshot {
  readonly metroCode: string;
  readonly podCount: number;
  readonly totalRevenueCents: number;
  readonly totalCostCents: number;
  readonly netMarginCents: number;
  readonly avgMarginPerPodCents: number;
  readonly marginPercentage: number;
}

/** Aggregate pod-level economics into a metro-level FinOps snapshot */
export function aggregateMetroFinOps(
  metroCode: string,
  podEconomics: readonly PodUnitEconomics[],
): MetroFinOpsSnapshot {
  const podCount = podEconomics.length;
  const totalRevenueCents = podEconomics.reduce((s, p) => s + p.totalRevenueCents, 0);
  const totalCostCents = podEconomics.reduce((s, p) => s + p.totalCostCents, 0);
  const netMarginCents = totalRevenueCents - totalCostCents;
  const avgMarginPerPodCents = podCount > 0 ? Math.round(netMarginCents / podCount) : 0;
  const marginPercentage = totalRevenueCents > 0
    ? Math.round((netMarginCents / totalRevenueCents) * 10000) / 100
    : 0;

  return {
    metroCode,
    podCount,
    totalRevenueCents,
    totalCostCents,
    netMarginCents,
    avgMarginPerPodCents,
    marginPercentage,
  };
}
