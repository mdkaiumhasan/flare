import { Controller, Get, Post, Body, Headers, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import { AuthService } from '../auth/auth.service.js';
import { PartnersService } from './partners.service.js';

const CreateOrgSchema = z.object({
  orgName: z.string().min(1).max(200),
  billingEmail: z.string().email(),
});

const CreateVenueSchema = z.object({
  orgId: z.string().min(1),
  venueName: z.string().min(1).max(200),
  metroCode: z.string().min(1),
  spatialCellId: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  category: z.string().optional(),
  cpaBidCents: z.number().int().min(300).max(1000).optional(),
  dailyBudgetCents: z.number().int().min(100).optional(),
});

const UpdateCpaBidSchema = z.object({
  bidCents: z.number().int().min(300).max(1000),
});

const CheckinSchema = z.object({
  checkinMethod: z.enum(['QR', 'NFC']),
  podId: z.string().optional(),
});

const VenueAttestSchema = z.object({
  venueAttestedAtUnixMs: z.number().int().positive(),
});

const SponsorShowdownSchema = z.object({
  showdownId: z.string().min(1),
  sponsorOrgId: z.string().min(1),
  sponsorBranding: z.string().min(1),
  cpaPerVoteCents: z.number().int().min(0).max(50),
  totalBudgetCents: z.number().int().min(100),
});

const RecordFinOpsSchema = z.object({
  podId: z.string().min(1),
  metroCode: z.string().min(1),
  cpaCheckinRevenue: z.number().int().min(0).default(0),
  flarePlusRevenue: z.number().int().min(0).default(0),
  showdownRevenue: z.number().int().min(0).default(0),
  durationMinutes: z.number().min(1).max(60).default(45),
  memberCount: z.number().int().min(1).max(10).default(5),
});

@Controller('v1/partners')
export class PartnersController {
  constructor(
    private readonly partnersService: PartnersService,
    private readonly authService: AuthService,
  ) {}

  @Post('orgs')
  async createOrg(@Body() body: unknown) {
    const parsed = CreateOrgSchema.parse(body);
    return this.partnersService.createPartnerOrg(parsed);
  }

  @Post('venues')
  async createVenue(@Body() body: unknown) {
    const parsed = CreateVenueSchema.parse(body);
    return this.partnersService.createVenue(parsed);
  }

  @Get('venues')
  async listVenues(@Query('metroCode') metroCode: string) {
    if (!metroCode) return [];
    return this.partnersService.listVenuesByMetro(metroCode);
  }

  @Post('venues/:venueId/cpa-bid')
  async updateCpaBid(
    @Param('venueId') venueId: string,
    @Body() body: unknown,
  ) {
    const parsed = UpdateCpaBidSchema.parse(body);
    return this.partnersService.updateCpaBid(venueId, parsed.bidCents);
  }

  @Post('venues/:venueId/checkin')
  async initiateCheckin(
    @Headers('authorization') authHeader: string,
    @Param('venueId') venueId: string,
    @Body() body: unknown,
  ) {
    const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
    const parsed = CheckinSchema.parse(body);
    return this.partnersService.initiateCheckin({
      venueId,
      userId: claims.sub,
      podId: parsed.podId,
      checkinMethod: parsed.checkinMethod,
      userAttestedAtUnixMs: Date.now(),
    });
  }

  @Post('checkins/:checkinId/attest')
  async attestCheckin(
    @Param('checkinId') checkinId: string,
    @Body() body: unknown,
  ) {
    const parsed = VenueAttestSchema.parse(body);
    return this.partnersService.attestVenueCheckin(checkinId, parsed.venueAttestedAtUnixMs);
  }

  @Post('showdowns/sponsor')
  async sponsorShowdown(@Body() body: unknown) {
    const parsed = SponsorShowdownSchema.parse(body);
    return this.partnersService.createSponsoredShowdown(parsed);
  }

  @Post('finops/record')
  async recordFinOps(@Body() body: unknown) {
    const parsed = RecordFinOpsSchema.parse(body);
    return this.partnersService.recordPodFinOps(parsed);
  }

  @Get('finops/metro')
  async getMetroFinOps(@Query('metroCode') metroCode: string) {
    if (!metroCode) return { metroCode: '', podCount: 0, totalRevenueCents: 0, totalCostCents: 0, netMarginCents: 0, avgMarginPerPodCents: 0, marginPercentage: 0 };
    return this.partnersService.getMetroFinOpsSnapshot(metroCode);
  }
}
