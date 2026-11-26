import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  validateCpaBid,
  validateDualAttestation,
  calculateBudgetPacing,
  calculatePodUnitEconomics,
  estimatePodComputeCost,
  estimateFlarePlusProRata,
  aggregateMetroFinOps,
  type PodRevenueBreakdown,
  type PodUnitEconomics,
} from '@flare/shared';
import type { CoreApiConfig } from '../../common/config.js';
import { NatsEventBusService } from '../../common/nats-bus.service.js';
import { TelemetryService } from '../../common/telemetry.js';
import {
  CORE_CONTROL_STORE,
  type CoreControlStore,
  type PartnerOrgEntity,
  type PartnerVenueEntity,
  type VenueCheckinEntity,
  type SponsoredShowdownEntity,
  type FinOpsPodSummaryEntity,
} from '../../store/core-store.interface.js';
import { CORE_API_CONFIG } from '../auth/auth.service.js';

@Injectable()
export class PartnersService {
  constructor(
    @Inject(CORE_CONTROL_STORE) private readonly store: CoreControlStore,
    @Inject(CORE_API_CONFIG) private readonly config: CoreApiConfig,
    private readonly telemetry: TelemetryService,
    private readonly natsBus: NatsEventBusService,
  ) {}

  async createPartnerOrg(input: {
    orgName: string;
    billingEmail: string;
  }): Promise<PartnerOrgEntity> {
    const org: PartnerOrgEntity = {
      orgId: `org_${randomUUID()}`,
      orgName: input.orgName,
      billingEmail: input.billingEmail,
      stripeCustomerId: null,
      isVerified: false,
      createdAtUnixMs: Date.now(),
    };
    const created = await this.store.createPartnerOrg(org);
    this.telemetry.increment('partners_orgs_created_total');
    return created;
  }

  async createVenue(input: {
    orgId: string;
    venueName: string;
    metroCode: string;
    spatialCellId: string;
    lat: number;
    lng: number;
    category?: string;
    cpaBidCents?: number;
    dailyBudgetCents?: number;
  }): Promise<PartnerVenueEntity> {
    const org = await this.store.getPartnerOrg(input.orgId);
    if (!org) throw new NotFoundException('PARTNER_ORG_NOT_FOUND');

    const bidCents = input.cpaBidCents ?? 500;
    if (bidCents < 300 || bidCents > 1000) throw new BadRequestException('CPA_BID_OUT_OF_RANGE');

    const venue: PartnerVenueEntity = {
      venueId: `venue_${randomUUID()}`,
      orgId: input.orgId,
      venueName: input.venueName,
      metroCode: input.metroCode,
      spatialCellId: input.spatialCellId,
      lat: input.lat,
      lng: input.lng,
      category: input.category ?? 'bar_lounge',
      cpaBidCents: bidCents,
      dailyBudgetCents: input.dailyBudgetCents ?? 10000,
      dailySpentCents: 0,
      budgetResetDate: new Date().toISOString().slice(0, 10),
      isActive: true,
      createdAtUnixMs: Date.now(),
    };
    const created = await this.store.createPartnerVenue(venue);
    this.telemetry.increment('partners_venues_created_total');
    return created;
  }

  async listVenuesByMetro(metroCode: string): Promise<readonly PartnerVenueEntity[]> {
    return this.store.listPartnerVenuesByMetro(metroCode);
  }

  async updateCpaBid(venueId: string, bidCents: number): Promise<PartnerVenueEntity> {
    if (bidCents < 300 || bidCents > 1000) throw new BadRequestException('CPA_BID_OUT_OF_RANGE');
    return this.store.updateVenueCpaBid(venueId, bidCents);
  }

  async initiateCheckin(input: {
    venueId: string;
    userId: string;
    podId?: string;
    checkinMethod: 'QR' | 'NFC';
    userAttestedAtUnixMs: number;
  }): Promise<VenueCheckinEntity> {
    const venue = await this.store.getPartnerVenue(input.venueId);
    if (!venue) throw new NotFoundException('VENUE_NOT_FOUND');
    if (!venue.isActive) throw new ForbiddenException('VENUE_INACTIVE');

    const nowMs = Date.now();
    const checkin: VenueCheckinEntity = {
      checkinId: `chk_${randomUUID()}`,
      venueId: input.venueId,
      userId: input.userId,
      podId: input.podId ?? null,
      checkinMethod: input.checkinMethod,
      userAttestedAtUnixMs: input.userAttestedAtUnixMs,
      venueAttestedAtUnixMs: null,
      isDualAttested: false,
      cpaChargedCents: 0,
      fraudFlags: [],
      createdAtUnixMs: nowMs,
    };
    const created = await this.store.recordVenueCheckin(checkin);
    this.telemetry.increment('partners_checkins_initiated_total');
    return created;
  }

  async attestVenueCheckin(checkinId: string, venueAttestedAtUnixMs: number): Promise<VenueCheckinEntity> {
    const checkin = await this.store.getVenueCheckin(checkinId);
    if (!checkin) throw new NotFoundException('CHECKIN_NOT_FOUND');
    if (checkin.isDualAttested) throw new BadRequestException('ALREADY_DUAL_ATTESTED');

    const venue = await this.store.getPartnerVenue(checkin.venueId);
    if (!venue) throw new NotFoundException('VENUE_NOT_FOUND');

    // Validate dual attestation anti-fraud
    const attestResult = validateDualAttestation({
      checkinId,
      venueId: checkin.venueId,
      userId: checkin.userId,
      userAttestedAtUnixMs: checkin.userAttestedAtUnixMs,
      venueAttestedAtUnixMs,
      checkinMethod: checkin.checkinMethod,
      secretHex: this.config.ATTESTATION_CHALLENGE_SECRET,
    });

    if (!attestResult.isDualAttested) {
      // Record fraud flags but still save the attestation
      const updated = await this.store.attestVenueCheckin(checkinId, venueAttestedAtUnixMs);
      this.telemetry.increment('partners_checkin_fraud_flags_total');
      return { ...updated, fraudFlags: attestResult.fraudFlags, isDualAttested: false };
    }

    // Validate CPA budget
    const todayStr = new Date().toISOString().slice(0, 10);
    const bidResult = validateCpaBid({
      venueId: venue.venueId,
      bidCents: venue.cpaBidCents,
      dailyBudgetCents: venue.dailyBudgetCents,
      dailySpentCents: venue.dailySpentCents,
      budgetResetDate: venue.budgetResetDate,
    }, todayStr);

    let cpaCharged = 0;
    if (bidResult.isValid) {
      cpaCharged = bidResult.effectiveBidCents;
      await this.store.chargeVenueCpa(venue.venueId, cpaCharged);
    }

    const updated = await this.store.attestVenueCheckin(checkinId, venueAttestedAtUnixMs);
    const nowMs = Date.now();
    this.natsBus.publish('flare.partners.checkin.dual_attested', randomUUID(), {
      checkinId,
      venueId: checkin.venueId,
      userId: checkin.userId,
      cpaChargedCents: cpaCharged,
    }, nowMs);
    this.telemetry.increment('partners_checkins_dual_attested_total');

    return { ...updated, cpaChargedCents: cpaCharged };
  }

  async createSponsoredShowdown(input: {
    showdownId: string;
    sponsorOrgId: string;
    sponsorBranding: string;
    cpaPerVoteCents: number;
    totalBudgetCents: number;
  }): Promise<SponsoredShowdownEntity> {
    const org = await this.store.getPartnerOrg(input.sponsorOrgId);
    if (!org) throw new NotFoundException('PARTNER_ORG_NOT_FOUND');
    if (input.cpaPerVoteCents < 0 || input.cpaPerVoteCents > 50) {
      throw new BadRequestException('CPA_PER_VOTE_OUT_OF_RANGE');
    }

    const campaign: SponsoredShowdownEntity = {
      campaignId: `camp_${randomUUID()}`,
      showdownId: input.showdownId,
      sponsorOrgId: input.sponsorOrgId,
      sponsorBranding: input.sponsorBranding,
      cpaPerVoteCents: input.cpaPerVoteCents,
      totalBudgetCents: input.totalBudgetCents,
      spentCents: 0,
      isActive: true,
      createdAtUnixMs: Date.now(),
    };
    const created = await this.store.createSponsoredShowdown(campaign);
    this.telemetry.increment('partners_sponsored_showdowns_created_total');
    return created;
  }

  async recordPodFinOps(input: {
    podId: string;
    metroCode: string;
    cpaCheckinRevenue: number;
    flarePlusRevenue: number;
    showdownRevenue: number;
    durationMinutes: number;
    memberCount: number;
  }): Promise<FinOpsPodSummaryEntity> {
    const costs = estimatePodComputeCost(input.durationMinutes, input.memberCount);
    const economics = calculatePodUnitEconomics(
      input.podId,
      input.metroCode,
      { cpaCheckinRevenueCents: input.cpaCheckinRevenue, flarePlusProRataCents: input.flarePlusRevenue, sponsoredShowdownCents: input.showdownRevenue },
      costs,
    );

    const summary: FinOpsPodSummaryEntity = {
      podId: input.podId,
      metroCode: input.metroCode,
      totalRevenueCents: economics.totalRevenueCents,
      totalCostCents: economics.totalCostCents,
      netMarginCents: economics.netMarginCents,
      cpaCheckinRevenue: input.cpaCheckinRevenue,
      flarePlusRevenue: input.flarePlusRevenue,
      showdownRevenue: input.showdownRevenue,
      computeCost: costs.computeCostCents,
      livekitCost: costs.livekitSfuCostCents,
      aiInferenceCost: costs.aiInferenceCostCents,
      recordedAtUnixMs: Date.now(),
    };

    await this.store.upsertFinOpsPodSummary(summary);
    this.telemetry.increment('finops_pod_summaries_recorded_total');
    return summary;
  }

  async getMetroFinOpsSnapshot(metroCode: string): Promise<ReturnType<typeof aggregateMetroFinOps>> {
    const snapshots = await this.store.listFinOpsSnapshots(metroCode);
    const podEconomics: PodUnitEconomics[] = snapshots.map(s => ({
      podId: s.podId,
      metroCode: s.metroCode,
      revenue: { cpaCheckinRevenueCents: s.cpaCheckinRevenue, flarePlusProRataCents: s.flarePlusRevenue, sponsoredShowdownCents: s.showdownRevenue },
      costs: { computeCostCents: s.computeCost, livekitSfuCostCents: s.livekitCost, aiInferenceCostCents: s.aiInferenceCost },
      totalRevenueCents: s.totalRevenueCents,
      totalCostCents: s.totalCostCents,
      netMarginCents: s.netMarginCents,
      marginPercentage: s.totalRevenueCents > 0 ? Math.round((s.netMarginCents / s.totalRevenueCents) * 10000) / 100 : 0,
      isMarginPositive: s.netMarginCents > 0,
    }));
    return aggregateMetroFinOps(metroCode, podEconomics);
  }
}
