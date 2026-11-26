import { BadRequestException, Controller, Get, Post, Body, Headers, Param, Query } from '@nestjs/common';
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
  dailyBudgetCents: z.number().int().min(300).optional(),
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

function parseOrBadRequest<T>(schema: z.ZodType<T>, body: unknown): T {
  const res = schema.safeParse(body);
  if (!res.success) {
    throw new BadRequestException(res.error.flatten());
  }
  return res.data;
}

@Controller('v1/partners')
export class PartnersController {
  constructor(
    private readonly partnersService: PartnersService,
    private readonly authService: AuthService,
  ) {}

  @Post('orgs')
  async createOrg(
    @Headers('authorization') authHeader: string,
    @Body() body: unknown,
  ) {
    const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
    const parsed = parseOrBadRequest(CreateOrgSchema, body);
    return this.partnersService.createPartnerOrg({
      ownerUserId: claims.sub,
      ...parsed,
    });
  }

  @Post('venues')
  async createVenue(
    @Headers('authorization') authHeader: string,
    @Body() body: unknown,
  ) {
    const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
    const parsed = parseOrBadRequest(CreateVenueSchema, body);
    return this.partnersService.createVenue({
      callerUserId: claims.sub,
      ...parsed,
    });
  }

  @Get('venues')
  async listVenues(@Query('metroCode') metroCode: string) {
    if (!metroCode) return [];
    return this.partnersService.listVenuesByMetro(metroCode);
  }

  @Get('venues/:venueId/pacing')
  async getVenuePacing(
    @Headers('authorization') authHeader: string,
    @Param('venueId') venueId: string,
  ) {
    const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
    return this.partnersService.getVenuePacing(venueId, claims.sub);
  }

  @Post('venues/:venueId/cpa-bid')
  async updateCpaBid(
    @Headers('authorization') authHeader: string,
    @Param('venueId') venueId: string,
    @Body() body: unknown,
  ) {
    const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
    const parsed = parseOrBadRequest(UpdateCpaBidSchema, body);
    return this.partnersService.updateCpaBid(venueId, parsed.bidCents, claims.sub);
  }

  @Post('venues/:venueId/checkin')
  async initiateCheckin(
    @Headers('authorization') authHeader: string,
    @Param('venueId') venueId: string,
    @Body() body: unknown,
  ) {
    const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
    const parsed = parseOrBadRequest(CheckinSchema, body);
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
    @Headers('authorization') authHeader: string | undefined,
    @Headers('x-flare-venue-sig') venueTerminalSig: string | undefined,
    @Param('checkinId') checkinId: string,
    @Body() body: unknown,
  ) {
    let callerUserId: string | undefined;
    if (authHeader) {
      const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
      callerUserId = claims.sub;
    }
    const parsed = parseOrBadRequest(VenueAttestSchema, body);
    return this.partnersService.attestVenueCheckin({
      checkinId,
      venueAttestedAtUnixMs: parsed.venueAttestedAtUnixMs,
      callerUserId,
      venueTerminalSig,
    });
  }

  @Post('showdowns/sponsor')
  async sponsorShowdown(
    @Headers('authorization') authHeader: string,
    @Body() body: unknown,
  ) {
    const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
    const parsed = parseOrBadRequest(SponsorShowdownSchema, body);
    return this.partnersService.createSponsoredShowdown({
      callerUserId: claims.sub,
      ...parsed,
    });
  }

  @Post('finops/record')
  async recordFinOps(
    @Headers('x-flare-service-token') serviceToken: string | undefined,
    @Body() body: unknown,
  ) {
    this.partnersService.verifyInternalServiceToken(serviceToken);
    const parsed = parseOrBadRequest(RecordFinOpsSchema, body);
    return this.partnersService.recordPodFinOps(parsed);
  }

  @Get('finops/metro')
  async getMetroFinOps(
    @Headers('x-flare-service-token') serviceToken: string | undefined,
    @Query('metroCode') metroCode: string,
  ) {
    this.partnersService.verifyInternalServiceToken(serviceToken);
    if (!metroCode) {
      return {
        metroCode: '',
        podCount: 0,
        totalRevenueCents: 0,
        totalCostCents: 0,
        netMarginCents: 0,
        avgMarginPerPodCents: 0,
        marginPercentage: 0,
      };
    }
    return this.partnersService.getMetroFinOpsSnapshot(metroCode);
  }
}
