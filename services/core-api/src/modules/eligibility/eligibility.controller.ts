import { BadRequestException, Body, Controller, Headers, HttpCode, Post } from '@nestjs/common';
import { z } from 'zod';
import { AuthService } from '../auth/auth.service.js';
import { EligibilityService } from './eligibility.service.js';

const CampusChallengeSchema = z.object({
  studentEmail: z.string().email().max(160),
});

const CampusVerifySchema = z.object({
  challengeTicket: z.string().min(32),
  otpCode: z.string().regex(/^\d{6}$/),
});

@Controller('v1/eligibility')
export class EligibilityController {
  constructor(
    private readonly auth: AuthService,
    private readonly eligibility: EligibilityService,
  ) {}

  @Post('age-assurance')
  @HttpCode(200)
  async verifyAge(
    @Headers('authorization') authHeader: string | undefined,
    @Body() body: unknown,
  ) {
    const claims = await this.auth.verifyActiveSessionPrincipal(authHeader);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('INVALID_AGE_ASSURANCE_BODY');
    }
    return this.eligibility.verifyZeroKnowledgeAdultClaim(
      claims.sub,
      body as Record<string, unknown>,
    );
  }

  @Post('campus/challenge')
  @HttpCode(200)
  async requestCampusChallenge(
    @Headers('authorization') authHeader: string | undefined,
    @Body() body: unknown,
  ) {
    const claims = await this.auth.verifyActiveSessionPrincipal(authHeader);
    const parsed = CampusChallengeSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('INVALID_STUDENT_EMAIL');
    }
    return this.eligibility.issueCampusVerificationChallenge(claims.sub, parsed.data.studentEmail);
  }

  @Post('campus/verify')
  @HttpCode(200)
  async verifyCampusOtp(
    @Headers('authorization') authHeader: string | undefined,
    @Body() body: unknown,
  ) {
    const claims = await this.auth.verifyActiveSessionPrincipal(authHeader);
    const parsed = CampusVerifySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('INVALID_CAMPUS_OTP_PAYLOAD');
    }
    return this.eligibility.verifyCampusOtpAndUnlockRing(claims.sub, parsed.data);
  }
}
