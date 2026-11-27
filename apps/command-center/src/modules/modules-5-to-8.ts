/**
 * Module 5: City Ignition & Elastic Liquidity Ring Sizing
 * Module 6: Phantom Mirror-Pod Safety & Troll Quarantine
 * Module 7: B2B Demand-Gap Radar
 * Module 8: Live FinOps Ticker
 * Pure Production Edition — Zero Pre-Seeded Mock Data
 */

import type { SpatialRingCode } from '@flare/proto';
import {
  selectElasticLiquidityPool,
  partitionSpectralRaidCluster,
  type HsgeCandidate,
} from '@flare/shared';

// ── MODULE 5: City Ignition & Ring Sizing ──

export interface CityIgnitionState {
  readonly metroCode: string;
  readonly activeUsersCount: number;
  readonly optimalStartingRing: SpatialRingCode;
  readonly targetPodFillRate: number;
  readonly ignitionThreshold: number;
  readonly isIgnited: boolean;
}

export class CityIgnitionController {
  private state: CityIgnitionState;

  constructor(metroCode: string = 'ATX', initialUsers: number = 0) {
    const isIgnited = initialUsers >= 250;
    const dummyAnchor = createDummyCandidate('anchor', 1);
    const poolRes = selectElasticLiquidityPool(dummyAnchor, [], Date.now());
    this.state = {
      metroCode,
      activeUsersCount: initialUsers,
      optimalStartingRing: poolRes.matchedRing,
      targetPodFillRate: 0.98,
      ignitionThreshold: 250,
      isIgnited,
    };
  }

  public getState(): CityIgnitionState {
    return { ...this.state };
  }

  public setLiveActiveUsersCount(count: number): void {
    const clean = Math.max(0, count);
    this.state = {
      ...this.state,
      activeUsersCount: clean,
      isIgnited: clean >= this.state.ignitionThreshold,
    };
  }

  public registerArrivals(userCount: number): void {
    const updatedCount = this.state.activeUsersCount + userCount;
    const dummyAnchor = createDummyCandidate('anchor', 1, Date.now() - 1500);
    const poolRes = selectElasticLiquidityPool(dummyAnchor, [], Date.now());
    this.state = {
      ...this.state,
      activeUsersCount: updatedCount,
      optimalStartingRing: poolRes.matchedRing,
      isIgnited: updatedCount >= this.state.ignitionThreshold,
    };
  }
}

function createDummyCandidate(id: string, ring: SpatialRingCode, enqueuedAt = Date.now()): HsgeCandidate {
  return {
    userId: id,
    cellIdR8: 'fh3:r8:1:1',
    q: 1,
    r: 1,
    metroCellR5: 'fh3:r5:1:1',
    regionalCellR4: 'fh3:r4:1:1',
    timezoneBelt: 'America/Chicago',
    requestedRing: ring,
    campusDomain: '',
    enqueuedAtUnixMs: enqueuedAt,
    trustAura: 85,
    recentAirtimeShare: 0.1,
    semanticEmbedding: Array(768).fill(0.1),
    valence: 0.5,
    arousal: 0.5,
    vulnerabilityDepth: 0.5,
    pragmaticTone: 1,
    roleArchetype: 1,
  };
}

// ── MODULE 6: Phantom Mirror-Pod Safety & Troll Quarantine ──

export interface MirrorSafetyState {
  readonly totalQuarantinedActors: number;
  readonly activeMirrorPods: number;
  readonly spectralRaidDetections: number;
  readonly isolatedCloneRate: number;
}

export class MirrorSafetyController {
  private state: MirrorSafetyState = {
    totalQuarantinedActors: 0,
    activeMirrorPods: 0,
    spectralRaidDetections: 0,
    isolatedCloneRate: 1.0,
  };

  public getState(): MirrorSafetyState {
    return { ...this.state };
  }

  public analyzeCluster(candidates: readonly HsgeCandidate[]) {
    const cluster = partitionSpectralRaidCluster(candidates);
    if (cluster.mirrorQuarantined.length > 0) {
      this.state = {
        ...this.state,
        totalQuarantinedActors: this.state.totalQuarantinedActors + cluster.mirrorQuarantined.length,
        activeMirrorPods: this.state.activeMirrorPods + 1,
        spectralRaidDetections: this.state.spectralRaidDetections + 1,
      };
    }
    return cluster;
  }

  public runInteractiveRaidSweep(botCount = 4, authenticCount = 4) {
    const now = Date.now();
    const candidates: HsgeCandidate[] = [];
    for (let i = 0; i < botCount; i++) {
      candidates.push({
        userId: `usr_raid_bot_${i + 1}`,
        cellIdR8: 'fh3:r8:-2096:718',
        q: -2096,
        r: 718,
        metroCellR5: 'fh3:r5:1:1',
        regionalCellR4: 'fh3:r4:1:1',
        timezoneBelt: 'America/Chicago',
        requestedRing: 1,
        campusDomain: '',
        enqueuedAtUnixMs: now,
        trustAura: 18,
        recentAirtimeShare: 0.25,
        semanticEmbedding: Array(768).fill(0.98),
        valence: 0.1,
        arousal: 0.95,
        vulnerabilityDepth: 0.05,
        pragmaticTone: 1,
        roleArchetype: 1,
      });
    }
    for (let j = 0; j < authenticCount; j++) {
      const emb = Array(768).fill(0.01);
      emb[j * 10] = 0.95;
      emb[j * 10 + 1] = 0.85;
      candidates.push({
        userId: `usr_authentic_${j + 1}`,
        cellIdR8: `fh3:r8:${-2090 + j}:${710 + j}`,
        q: -2090 + j,
        r: 710 + j,
        metroCellR5: 'fh3:r5:1:1',
        regionalCellR4: 'fh3:r4:1:1',
        timezoneBelt: 'America/Chicago',
        requestedRing: 1,
        campusDomain: 'utexas.edu',
        enqueuedAtUnixMs: now,
        trustAura: 92,
        recentAirtimeShare: 0.2,
        semanticEmbedding: emb,
        valence: 0.72,
        arousal: 0.55,
        vulnerabilityDepth: 0.65,
        pragmaticTone: 2,
        roleArchetype: 2,
      });
    }
    const result = this.analyzeCluster(candidates);
    return {
      authenticIds: result.authentic.map((c) => c.userId),
      quarantinedIds: result.mirrorQuarantined.map((c) => c.userId),
      updatedState: this.getState(),
    };
  }
}

// ── MODULE 7: B2B Demand-Gap Radar ──

export interface DemandGapPoint {
  readonly spatialCellId: string;
  readonly centroidLat: number;
  readonly centroidLng: number;
  readonly activePodsCount: number;
  readonly nearbyPartnerVenues: number;
  readonly unmonetizedImpressions: number;
  readonly suggestedCpaBidCents: number;
}

export class DemandGapRadarController {
  private demandPoints: Map<string, DemandGapPoint> = new Map();

  public getDemandGaps(_metroCode: string): readonly DemandGapPoint[] {
    return Array.from(this.demandPoints.values());
  }

  public setDemandPoints(points: readonly DemandGapPoint[]): void {
    this.demandPoints.clear();
    for (const p of points) {
      this.demandPoints.set(p.spatialCellId, p);
    }
  }

  public recordDemandPoint(point: DemandGapPoint): void {
    this.demandPoints.set(point.spatialCellId, point);
  }
}

// ── MODULE 8: Live FinOps Ticker ──

export interface FinOpsLiveMetrics {
  readonly metroCode: string;
  readonly hourlyRevenueCents: number;
  readonly hourlyComputeCostCents: number;
  readonly hourlyLivekitCostCents: number;
  readonly hourlyAiCostCents: number;
  readonly hourlyNetMarginCents: number;
  readonly netMarginPercentage: number;
  readonly isProfitable: boolean;
}

export class FinOpsTickerController {
  private currentMetrics: FinOpsLiveMetrics;

  constructor(metroCode: string = 'ATX') {
    this.currentMetrics = {
      metroCode,
      hourlyRevenueCents: 0,
      hourlyComputeCostCents: 0,
      hourlyLivekitCostCents: 0,
      hourlyAiCostCents: 0,
      hourlyNetMarginCents: 0,
      netMarginPercentage: 0,
      isProfitable: true,
    };
  }

  public getMetrics(): FinOpsLiveMetrics {
    return { ...this.currentMetrics };
  }

  public setMetricsFromDb(input: {
    metroCode: string;
    hourlyRevenueCents: number;
    hourlyComputeCostCents: number;
    hourlyLivekitCostCents: number;
    hourlyAiCostCents: number;
  }): void {
    const cost = input.hourlyComputeCostCents + input.hourlyLivekitCostCents + input.hourlyAiCostCents;
    const margin = input.hourlyRevenueCents - cost;
    this.currentMetrics = {
      metroCode: input.metroCode,
      hourlyRevenueCents: input.hourlyRevenueCents,
      hourlyComputeCostCents: input.hourlyComputeCostCents,
      hourlyLivekitCostCents: input.hourlyLivekitCostCents,
      hourlyAiCostCents: input.hourlyAiCostCents,
      hourlyNetMarginCents: margin,
      netMarginPercentage:
        input.hourlyRevenueCents > 0 ? Math.round((margin / input.hourlyRevenueCents) * 10000) / 100 : 0,
      isProfitable: margin >= 0,
    };
  }

  public recordPodCompletion(revenueCents: number, durationMinutes: number, memberCount: number): void {
    const compute = Math.ceil(durationMinutes * 0.4);
    const livekit = Math.ceil(durationMinutes * memberCount * 0.2);
    const ai = Math.ceil(durationMinutes * memberCount * 0.1);
    const newRev = this.currentMetrics.hourlyRevenueCents + revenueCents;
    const newCompute = this.currentMetrics.hourlyComputeCostCents + compute;
    const newLivekit = this.currentMetrics.hourlyLivekitCostCents + livekit;
    const newAi = this.currentMetrics.hourlyAiCostCents + ai;
    const totalCost = newCompute + newLivekit + newAi;
    const margin = newRev - totalCost;

    this.currentMetrics = {
      ...this.currentMetrics,
      hourlyRevenueCents: newRev,
      hourlyComputeCostCents: newCompute,
      hourlyLivekitCostCents: newLivekit,
      hourlyAiCostCents: newAi,
      hourlyNetMarginCents: margin,
      netMarginPercentage: newRev > 0 ? Math.round((margin / newRev) * 10000) / 100 : 0,
      isProfitable: margin >= 0,
    };
  }
}
