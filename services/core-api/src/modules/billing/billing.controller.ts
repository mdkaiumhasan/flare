import { BadRequestException, Controller, Get, Post, Body, Headers } from '@nestjs/common';
import { z } from 'zod';
import { AuthService } from '../auth/auth.service.js';
import { BillingService } from './billing.service.js';

const WebhookSchema = z.object({
  eventId: z.string().min(4).max(128),
  eventType: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
});

const DirectActivateSchema = z.object({
  userId: z.string().min(1).optional(),
  tier: z.enum(['FREE', 'PLUS']),
  stripeSubId: z.string().nullable().optional(),
  durationDays: z.number().int().min(1).max(365).default(30),
});

@Controller('v1/billing')
export class BillingController {
  constructor(
    private readonly billingService: BillingService,
    private readonly authService: AuthService,
  ) {}

  @Post('checkout')
  async createCheckout(
    @Headers('authorization') authHeader: string,
  ) {
    const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
    return this.billingService.createCheckoutSession(claims.sub);
  }

  @Post('webhook')
  async handleWebhook(
    @Headers('stripe-signature') stripeSigHeader: string | undefined,
    @Body() body: unknown,
  ) {
    const parsed = WebhookSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    this.billingService.verifyStripeWebhookSignature(
      stripeSigHeader,
      parsed.data.eventId,
      parsed.data.eventType,
    );
    return this.billingService.handleStripeWebhook(
      parsed.data.eventId,
      parsed.data.eventType,
      parsed.data.payload,
    );
  }

  @Get('subscription')
  async getSubscription(
    @Headers('authorization') authHeader: string,
  ) {
    const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
    return this.billingService.getSubscriptionStatus(claims.sub);
  }

  @Post('activate')
  async activateDirect(
    @Headers('authorization') authHeader: string | undefined,
    @Headers('x-flare-service-token') serviceToken: string | undefined,
    @Body() body: unknown,
  ) {
    this.billingService.verifyInternalServiceToken(serviceToken);
    const parsed = DirectActivateSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    let targetUserId = parsed.data.userId;
    if (!targetUserId && authHeader) {
      const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
      targetUserId = claims.sub;
    }
    if (!targetUserId) {
      throw new BadRequestException('MISSING_TARGET_USER_ID');
    }
    return this.billingService.activateSubscriptionDirectly(
      targetUserId,
      parsed.data.tier,
      parsed.data.stripeSubId ?? null,
      parsed.data.durationDays,
    );
  }
}
