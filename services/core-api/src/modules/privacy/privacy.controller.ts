import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
} from '@nestjs/common';
import { z } from 'zod';
import { AuthService } from '../auth/auth.service.js';
import { PrivacyService } from './privacy.service.js';

const RecordConsentSchema = z.object({
  jurisdiction: z.enum(['US_CCPA', 'CA_PIPEDA', 'GLOBAL_GDPR']),
  policyVersion: z.string().min(2).max(24),
  spatialFuzzingAcknowledged: z.literal(true),
});

const ShredRequestSchema = z.object({
  jurisdiction: z.enum(['US_CCPA', 'CA_PIPEDA', 'GLOBAL_GDPR']),
  confirmIrreversibleErasure: z.literal(true),
});

@Controller('v1/privacy')
export class PrivacyController {
  constructor(
    private readonly auth: AuthService,
    private readonly privacy: PrivacyService,
  ) {}

  @Post('consents')
  async grantConsent(
    @Headers('authorization') authHeader: string | undefined,
    @Body() body: unknown,
  ) {
    const claims = await this.auth.verifyActiveSessionPrincipal(authHeader);
    const parsed = RecordConsentSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('INVALID_PRIVACY_CONSENT_PAYLOAD');
    }
    return this.privacy.recordConsent(claims.sub, parsed.data);
  }

  @Get('export')
  async exportMyData(@Headers('authorization') authHeader: string | undefined) {
    const claims = await this.auth.verifyActiveSessionPrincipal(authHeader);
    return this.privacy.exportTransparencyDossier(claims.sub);
  }

  @Post('crypto-shred')
  @HttpCode(200)
  async shredMyAccount(
    @Headers('authorization') authHeader: string | undefined,
    @Body() body: unknown,
  ) {
    const claims = await this.auth.verifyActiveSessionPrincipal(authHeader);
    const parsed = ShredRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('IRREVERSIBLE_SHRED_CONFIRMATION_REQUIRED');
    }
    return this.privacy.executeRightToErasure(claims.sub, parsed.data.jurisdiction);
  }
}
