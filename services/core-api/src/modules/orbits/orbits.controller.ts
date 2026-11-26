import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import type { AlibiPersonaCode } from '@flare/proto';
import { z } from 'zod';
import { AuthService } from '../auth/auth.service.js';
import { OrbitsService } from './orbits.service.js';

const ManageOrbitSchema = z
  .object({
    mode: z.enum(['DEMOTE_TO_OUTER', 'REMOVE']),
  })
  .strict();

const InternalMidpointSchema = z
  .object({
    userAId: z.string().min(1).max(64),
    userALat: z.number().min(-90).max(90),
    userALng: z.number().min(-180).max(180),
    userBId: z.string().min(1).max(64),
    userBLat: z.number().min(-90).max(90),
    userBLng: z.number().min(-180).max(180),
    adverseWeatherSeverity: z.number().min(0).max(1).optional(),
    localHour24: z.number().int().min(0).max(23),
  })
  .strict();

const SafeHavenArrivalSchema = z
  .object({
    meetupKey: z.string().min(6).max(120).regex(/^[a-zA-Z0-9._:-]+$/),
    peerUserId: z.string().min(1).max(64),
    venueId: z.string().min(3).max(64),
    attestedLat: z.number().min(-90).max(90),
    attestedLng: z.number().min(-180).max(180),
    challengeNonce: z.string().min(16).max(256),
    capturedAtUnixMs: z.number().int().positive(),
  })
  .strict();

const AlibiTriggerSchema = z
  .object({
    persona: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    delaySeconds: z.number().int().min(0).max(120).optional(),
    callerDisplayLabel: z.string().min(1).max(64).optional(),
  })
  .strict();

const ArmGuardianSchema = z
  .object({
    safeHavenVenueId: z.string().min(3).max(64),
    guardianUserIds: z.array(z.string().min(1).max(64)).min(1).max(3),
    checkinIntervalMinutes: z.number().int().min(5).max(120),
    alibiPersona: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  })
  .strict();

const EvaluateGuardianEscalationSchema = z
  .object({
    overrideNowUnixMs: z.number().int().positive().optional(),
  })
  .strict();

@Controller('v1/orbits')
export class OrbitsController {
  constructor(
    private readonly auth: AuthService,
    private readonly orbits: OrbitsService,
  ) {}

  @Get('graph')
  async getMyConcentricOrbits(@Headers('authorization') authHeader: string | undefined) {
    const claims = await this.auth.verifyActiveSessionPrincipal(authHeader);
    if (!claims.adult) {
      throw new ForbiddenException('STRICT_18_PLUS_VERIFICATION_REQUIRED');
    }
    return this.orbits.getConcentricOrbitGraph(claims.sub);
  }

  @Post('connections/:peerUserId/nominate-inner')
  @HttpCode(200)
  async nominateInnerOrbit(
    @Headers('authorization') authHeader: string | undefined,
    @Param('peerUserId') peerUserId: string,
  ) {
    const claims = await this.auth.verifyActiveSessionPrincipal(authHeader);
    if (!claims.adult) {
      throw new ForbiddenException('STRICT_18_PLUS_VERIFICATION_REQUIRED');
    }
    return this.orbits.nominatePeerForInnerOrbit(claims.sub, peerUserId.trim());
  }

  @Post('connections/:peerUserId/manage')
  @HttpCode(200)
  async manageOrbitConnection(
    @Headers('authorization') authHeader: string | undefined,
    @Param('peerUserId') peerUserId: string,
    @Body() body: unknown,
  ) {
    const claims = await this.auth.verifyActiveSessionPrincipal(authHeader);
    const parsed = ManageOrbitSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('INVALID_ORBIT_MANAGE_REQUEST');
    }
    return this.orbits.manageOrbitConnection(claims.sub, peerUserId.trim(), parsed.data.mode);
  }

  @Get('safe-haven/venues')
  async listSafeHavens(
    @Headers('authorization') authHeader: string | undefined,
    @Query('metro') metro?: string,
  ) {
    const claims = await this.auth.verifyActiveSessionPrincipal(authHeader);
    if (!claims.adult) {
      throw new ForbiddenException('STRICT_18_PLUS_VERIFICATION_REQUIRED');
    }
    return this.orbits.listVerifiedSafeHavens(metro);
  }

  @Post('safe-haven/midpoint')
  @HttpCode(200)
  async computeInternalMidpoint(
    @Headers('x-flare-service-token') serviceToken: string | undefined,
    @Body() body: unknown,
  ) {
    this.orbits.verifyInternalServiceToken(serviceToken);
    const parsed = InternalMidpointSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('INVALID_SAFE_HAVEN_MIDPOINT_REQUEST');
    }
    return this.orbits.computePersonalizedSafeHavenMidpoint(parsed.data);
  }

  @Post('safe-haven/arrive')
  @HttpCode(200)
  async arriveAtSafeHaven(
    @Headers('authorization') authHeader: string | undefined,
    @Body() body: unknown,
  ) {
    const claims = await this.auth.verifyActiveSessionPrincipal(authHeader);
    if (!claims.adult) {
      throw new ForbiddenException('STRICT_18_PLUS_VERIFICATION_REQUIRED');
    }
    const parsed = SafeHavenArrivalSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('INVALID_SAFE_HAVEN_ARRIVAL_PAYLOAD');
    }
    return this.orbits.verifyDualSafeHavenArrival(claims.sub, parsed.data);
  }

  @Post('safety/alibi/trigger')
  @HttpCode(201)
  async triggerAlibiCall(
    @Headers('authorization') authHeader: string | undefined,
    @Body() body: unknown,
  ) {
    const claims = await this.auth.verifyActiveSessionPrincipal(authHeader);
    const parsed = AlibiTriggerSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new BadRequestException('INVALID_ALIBI_TRIGGER_PAYLOAD');
    }
    return this.orbits.triggerAlibiRescueCall(claims.sub, {
      persona: parsed.data.persona as AlibiPersonaCode | undefined,
      delaySeconds: parsed.data.delaySeconds,
      callerDisplayLabel: parsed.data.callerDisplayLabel,
    });
  }

  @Post('safety/guardian/arm')
  @HttpCode(201)
  async armGuardian(
    @Headers('authorization') authHeader: string | undefined,
    @Body() body: unknown,
  ) {
    const claims = await this.auth.verifyActiveSessionPrincipal(authHeader);
    if (!claims.adult) {
      throw new ForbiddenException('STRICT_18_PLUS_VERIFICATION_REQUIRED');
    }
    const parsed = ArmGuardianSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('INVALID_GUARDIAN_ARM_PAYLOAD');
    }
    return this.orbits.armGuardianCheckin(claims.sub, {
      safeHavenVenueId: parsed.data.safeHavenVenueId,
      guardianUserIds: parsed.data.guardianUserIds,
      checkinIntervalMinutes: parsed.data.checkinIntervalMinutes,
      alibiPersona: parsed.data.alibiPersona as AlibiPersonaCode | undefined,
    });
  }

  @Post('safety/guardian/:sessionId/checkin')
  @HttpCode(200)
  async checkinGuardian(
    @Headers('authorization') authHeader: string | undefined,
    @Param('sessionId') sessionId: string,
  ) {
    const claims = await this.auth.verifyActiveSessionPrincipal(authHeader);
    return this.orbits.checkinGuardian(claims.sub, sessionId.trim());
  }

  @Post('safety/guardian/:sessionId/disarm')
  @HttpCode(200)
  async disarmGuardian(
    @Headers('authorization') authHeader: string | undefined,
    @Param('sessionId') sessionId: string,
  ) {
    const claims = await this.auth.verifyActiveSessionPrincipal(authHeader);
    return this.orbits.disarmGuardian(claims.sub, sessionId.trim());
  }

  @Post('safety/guardian/evaluate-escalations')
  @HttpCode(200)
  async evaluateGuardianEscalations(
    @Headers('x-flare-service-token') serviceToken: string | undefined,
    @Body() body: unknown,
  ) {
    this.orbits.verifyInternalServiceToken(serviceToken);
    const parsed = EvaluateGuardianEscalationSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new BadRequestException('INVALID_ESCALATION_SWEEP_PAYLOAD');
    }
    return this.orbits.evaluateGuardianEscalations(parsed.data.overrideNowUnixMs ?? Date.now());
  }
}
