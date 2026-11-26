import { Controller, Get, Post, Body, Headers } from '@nestjs/common';
import { z } from 'zod';
import { AuthService } from '../auth/auth.service.js';
import { BillingService } from './billing.service.js';

const CheckoutSchema = z.object({});

const WebhookSchema = z.object({
  eventType: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
});

const DirectActivateSchema = z.object({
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
  async handleWebhook(@Body() body: unknown) {
    const parsed = WebhookSchema.parse(body);
    await this.billingService.handleStripeWebhook(parsed.eventType, parsed.payload);
    return { received: true };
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
    @Headers('authorization') authHeader: string,
    @Body() body: unknown,
  ) {
    const claims = await this.authService.verifyActiveSessionPrincipal(authHeader);
    const parsed = DirectActivateSchema.parse(body);
    return this.billingService.activateSubscriptionDirectly(
      claims.sub,
      parsed.tier,
      parsed.stripeSubId ?? null,
      parsed.durationDays,
    );
  }
}
