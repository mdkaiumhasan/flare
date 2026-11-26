import {
  BadRequestException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  evaluateSubscriptionStatus,
  getFeatureGates,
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

export function signStripeWebhookHeader(
  webhookSecret: string,
  timestampSec: number,
  eventId: string,
  eventType: string,
): string {
  const sig = createHmac('sha256', webhookSecret)
    .update(`${timestampSec}.${eventId}.${eventType}`, 'utf8')
    .digest('hex');
  return `t=${timestampSec},v1=${sig}`;
}

@Injectable()
export class BillingService {
  constructor(
    @Inject(CORE_CONTROL_STORE) private readonly store: CoreControlStore,
    @Inject(CORE_API_CONFIG) private readonly config: CoreApiConfig,
    private readonly telemetry: TelemetryService,
    private readonly natsBus: NatsEventBusService,
  ) {}

  verifyInternalServiceToken(tokenHeader: string | undefined): void {
    if (!tokenHeader) {
      throw new UnauthorizedException('UNAUTHORIZED_INTERNAL_SERVICE');
    }
    const a = Buffer.from(tokenHeader, 'utf8');
    const b = Buffer.from(this.config.INTERNAL_SERVICE_AUTH_SECRET, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('UNAUTHORIZED_INTERNAL_SERVICE');
    }
  }

  verifyStripeWebhookSignature(
    signatureHeader: string | undefined,
    eventId: string,
    eventType: string,
  ): void {
    if (!signatureHeader) {
      throw new UnauthorizedException('MISSING_STRIPE_WEBHOOK_SIGNATURE');
    }
    const parts = new Map<string, string>();
    for (const seg of signatureHeader.split(',')) {
      const idx = seg.indexOf('=');
      if (idx > 0) {
        parts.set(seg.slice(0, idx).trim(), seg.slice(idx + 1).trim());
      }
    }
    const tsRaw = parts.get('t');
    const v1Raw = parts.get('v1');
    const timestampSec = tsRaw ? Number(tsRaw) : NaN;
    if (!Number.isInteger(timestampSec) || !v1Raw || !/^[0-9a-fA-F]{64}$/.test(v1Raw)) {
      throw new UnauthorizedException('INVALID_STRIPE_WEBHOOK_SIGNATURE');
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSec - timestampSec) > 300) {
      throw new UnauthorizedException('EXPIRED_STRIPE_WEBHOOK_SIGNATURE');
    }
    const expectedHex = createHmac('sha256', this.config.STRIPE_WEBHOOK_SECRET)
      .update(`${timestampSec}.${eventId}.${eventType}`, 'utf8')
      .digest('hex');
    const providedBuf = Buffer.from(v1Raw.toLowerCase(), 'hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
      throw new UnauthorizedException('INVALID_STRIPE_WEBHOOK_SIGNATURE');
    }
  }

  async createCheckoutSession(userId: string): Promise<{
    readonly checkoutUrl: string;
    readonly sessionId: string;
  }> {
    const sessionId = `cs_${randomUUID()}`;
    this.telemetry.increment('billing_checkout_sessions_created_total');
    return {
      checkoutUrl: `https://checkout.stripe.com/pay/${sessionId}`,
      sessionId,
    };
  }

  async handleStripeWebhook(
    eventId: string,
    eventType: string,
    payload: Record<string, unknown>,
  ): Promise<{ readonly received: true; readonly alreadyProcessed: boolean }> {
    const nowMs = Date.now();
    const claimed = await this.store.claimBillingWebhookEvent(eventId, eventType, nowMs);
    if (!claimed) {
      this.telemetry.increment('billing_webhook_duplicates_ignored_total');
      return { received: true, alreadyProcessed: true };
    }

    if (eventType === 'checkout.session.completed') {
      const userId = String(payload['userId'] ?? '');
      const stripeSubId = String(payload['stripeSubscriptionId'] ?? '');
      if (!userId) throw new BadRequestException('MISSING_USER_ID_IN_WEBHOOK');

      const expiresMs = nowMs + 30 * 24 * 60 * 60 * 1000;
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

    return { received: true, alreadyProcessed: false };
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
