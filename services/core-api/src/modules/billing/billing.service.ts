import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  evaluateSubscriptionStatus,
  getFeatureGates,
  FLARE_PLUS_MONTHLY_PRICE_CENTS,
  type FlarePlusTier,
} from '@flare/shared';
import type { CoreApiConfig } from '../../common/config.js';
import { NatsEventBusService } from '../../common/nats-bus.service.js';
import { TelemetryService } from '../../common/telemetry.js';
import {
  CORE_CONTROL_STORE,
  type CoreControlStore,
  type FlarePlusSubscriptionEntity,
} from '../../store/core-store.interface.js';
import { CORE_API_CONFIG } from '../auth/auth.service.js';

@Injectable()
export class BillingService {
  constructor(
    @Inject(CORE_CONTROL_STORE) private readonly store: CoreControlStore,
    @Inject(CORE_API_CONFIG) private readonly config: CoreApiConfig,
    private readonly telemetry: TelemetryService,
    private readonly natsBus: NatsEventBusService,
  ) {}

  async createCheckoutSession(userId: string): Promise<{
    readonly checkoutUrl: string;
    readonly sessionId: string;
  }> {
    // In production, this would create a real Stripe checkout session.
    // For now, we return a deterministic test URL.
    const sessionId = `cs_${randomUUID()}`;
    this.telemetry.increment('billing_checkout_sessions_created_total');
    return {
      checkoutUrl: `https://checkout.stripe.com/pay/${sessionId}`,
      sessionId,
    };
  }

  async handleStripeWebhook(eventType: string, payload: Record<string, unknown>): Promise<void> {
    const nowMs = Date.now();

    if (eventType === 'checkout.session.completed') {
      const userId = String(payload['userId'] ?? '');
      const stripeSubId = String(payload['stripeSubscriptionId'] ?? '');
      if (!userId) throw new BadRequestException('MISSING_USER_ID_IN_WEBHOOK');

      const expiresMs = nowMs + 30 * 24 * 60 * 60 * 1000; // 30 days
      await this.store.upsertSubscription({
        subId: `sub_${randomUUID()}`,
        userId,
        tier: 'PLUS',
        stripeSubId,
        revcatEntitlementId: null,
        startedAtUnixMs: nowMs,
        expiresAtUnixMs: expiresMs,
        isActive: true,
        cancelledAtUnixMs: null,
        createdAtUnixMs: nowMs,
      });

      this.natsBus.publish('flare.billing.subscription.activated', randomUUID(), { userId, tier: 'PLUS' }, nowMs);
      this.telemetry.increment('billing_subscriptions_activated_total');
    } else if (eventType === 'customer.subscription.deleted') {
      const userId = String(payload['userId'] ?? '');
      if (!userId) throw new BadRequestException('MISSING_USER_ID_IN_WEBHOOK');
      await this.store.cancelSubscription(userId, nowMs);
      this.natsBus.publish('flare.billing.subscription.cancelled', randomUUID(), { userId }, nowMs);
      this.telemetry.increment('billing_subscriptions_cancelled_total');
    }
  }

  async getSubscriptionStatus(userId: string): Promise<{
    readonly tier: FlarePlusTier;
    readonly isActive: boolean;
    readonly expiresAtUnixMs: number | null;
    readonly features: ReturnType<typeof getFeatureGates>;
  }> {
    const sub = await this.store.getSubscriptionByUser(userId);
    if (!sub) {
      return evaluateSubscriptionStatus('FREE', false, null, Date.now());
    }
    return evaluateSubscriptionStatus(sub.tier, sub.isActive, sub.expiresAtUnixMs, Date.now());
  }

  async activateSubscriptionDirectly(
    userId: string,
    tier: FlarePlusTier,
    stripeSubId: string | null,
    durationDays: number,
  ): Promise<FlarePlusSubscriptionEntity> {
    const nowMs = Date.now();
    const sub: FlarePlusSubscriptionEntity = {
      subId: `sub_${randomUUID()}`,
      userId,
      tier,
      stripeSubId,
      revcatEntitlementId: null,
      startedAtUnixMs: nowMs,
      expiresAtUnixMs: nowMs + durationDays * 24 * 60 * 60 * 1000,
      isActive: true,
      cancelledAtUnixMs: null,
      createdAtUnixMs: nowMs,
    };
    await this.store.upsertSubscription(sub);
    this.natsBus.publish('flare.billing.subscription.activated', randomUUID(), { userId, tier }, nowMs);
    this.telemetry.increment('billing_subscriptions_activated_total');
    return sub;
  }
}
