import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { AuthService } from '../auth/auth.service.js';
import { SerendipityService } from './serendipity.service.js';

const ReportGlitchSchema = z
  .object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    challengeNonce: z.string().min(16).max(256),
    capturedAtUnixMs: z.number().int().positive(),
  })
  .strict();

const CastVoteSchema = z
  .object({
    showdownId: z.string().min(3).max(64),
    districtId: z.string().min(1).max(48),
    selectedChoice: z.enum(['A', 'B']),
  })
  .strict();

const SealMemorySchema = z
  .object({
    peerUserId: z.string().min(1).max(64),
    memoryKind: z.enum(['cosmic_glitch', 'soundtrack_sync', 'safe_haven_meetup', 'pod_communion']),
    venueName: z.string().max(160).optional(),
    spatialCellId: z.string().min(3).max(48),
    reflectionsText: z.string().max(500).optional(),
  })
  .strict();

const CreatePodPassSchema = z
  .object({
    targetPodId: z.string().min(3).max(64),
  })
  .strict();

const RedeemPodPassSchema = z
  .object({
    passToken: z.string().min(10).max(128),
  })
  .strict();

const WaitlistQuerySchema = z
  .object({
    campusDomain: z.string().min(3).max(96),
  })
  .strict();

@Controller('v1/serendipity')
export class SerendipityController {
  constructor(
    private readonly serendipityService: SerendipityService,
    private readonly authService: AuthService,
  ) {}

  @Post('glitches/report')
  @HttpCode(200)
  async reportGlitch(
    @Headers('authorization') authHeader: string | undefined,
    @Body() body: unknown,
  ) {
    const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
    const parsed = ReportGlitchSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    return this.serendipityService.reportGlitchBeacon({
      userId: claims.sub,
      lat: parsed.data.lat,
      lng: parsed.data.lng,
      challengeNonce: parsed.data.challengeNonce,
      capturedAtUnixMs: parsed.data.capturedAtUnixMs,
    });
  }

  @Get('glitches')
  async getGlitches(@Headers('authorization') authHeader: string | undefined) {
    const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
    return {
      glitches: await this.serendipityService.getGlitchesForUser(claims.sub),
    };
  }

  @Get('showdown/active')
  async getActiveShowdown(@Query('metro') metro: string | undefined) {
    const cleanMetro = metro?.trim() || 'us-atx';
    return this.serendipityService.getOrScheduleShowdown(cleanMetro);
  }

  @Post('showdown/vote')
  @HttpCode(200)
  async castVote(
    @Headers('authorization') authHeader: string | undefined,
    @Body() body: unknown,
  ) {
    const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
    const parsed = CastVoteSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    return this.serendipityService.castShowdownVote(
      claims.sub,
      parsed.data.showdownId,
      parsed.data.districtId,
      parsed.data.selectedChoice,
    );
  }

  @Get('showdown/:showdownId/heatmap')
  async getHeatmap(@Param('showdownId') showdownId: string) {
    return {
      showdownId,
      districts: await this.serendipityService.getShowdownHeatmap(showdownId),
    };
  }

  @Post('memories/seal')
  @HttpCode(201)
  async sealMemory(
    @Headers('authorization') authHeader: string | undefined,
    @Body() body: unknown,
  ) {
    const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
    const parsed = SealMemorySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    return this.serendipityService.sealMemory(
      claims.sub,
      parsed.data.peerUserId,
      parsed.data.memoryKind,
      parsed.data.venueName,
      parsed.data.spatialCellId,
      parsed.data.reflectionsText,
    );
  }

  @Get('memories')
  async getMemories(@Headers('authorization') authHeader: string | undefined) {
    const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
    return {
      memories: await this.serendipityService.getMemoriesForUser(claims.sub),
    };
  }

  @Post('memories/shred')
  @HttpCode(200)
  async shredMemories(@Headers('authorization') authHeader: string | undefined) {
    const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
    return this.serendipityService.shredMemories(claims.sub);
  }

  @Post('pod-pass/create')
  @HttpCode(201)
  async createPodPass(
    @Headers('authorization') authHeader: string | undefined,
    @Body() body: unknown,
  ) {
    const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
    const parsed = CreatePodPassSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    return this.serendipityService.createPodPass(claims.sub, parsed.data.targetPodId);
  }

  @Post('pod-pass/redeem')
  @HttpCode(200)
  async redeemPodPass(
    @Headers('authorization') authHeader: string | undefined,
    @Body() body: unknown,
  ) {
    const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
    const parsed = RedeemPodPassSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    return this.serendipityService.redeemPodPass(claims.sub, parsed.data.passToken);
  }

  @Get('waitlist/status')
  async getWaitlistStatus(@Query('campusDomain') domain: string | undefined) {
    const clean = domain?.trim() || 'utexas.edu';
    return this.serendipityService.getCampusWaitlistStatus(clean);
  }

  @Post('waitlist/increment')
  @HttpCode(200)
  async incrementWaitlist(@Body() body: unknown) {
    const parsed = WaitlistQuerySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    return this.serendipityService.incrementCampusWaitlist(parsed.data.campusDomain);
  }
}
