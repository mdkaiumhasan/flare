import { Injectable } from '@nestjs/common';

export interface DomainEventEnvelope<TPayload = Record<string, unknown>> {
  readonly eventId: string;
  readonly subject: string;
  readonly occurredAtUnixMs: number;
  readonly payload: TPayload;
}

const MAX_OUTBOX_EVENTS = 4096;

/**
 * Publishes Control-Plane domain events (Two-Key directives, Enclave bans, Crypto-Shredding,
 * Campus ring unlocks) onto a bounded ring buffer / NATS JetStream bridge.
 */
@Injectable()
export class NatsEventBusService {
  private readonly outbox: DomainEventEnvelope[] = [];

  async publish<TPayload extends Record<string, unknown>>(
    subject: string,
    eventId: string,
    payload: TPayload,
    nowUnixMs = Date.now(),
  ): Promise<DomainEventEnvelope<TPayload>> {
    const envelope: DomainEventEnvelope<TPayload> = {
      eventId,
      subject,
      occurredAtUnixMs: nowUnixMs,
      payload,
    };
    if (this.outbox.length >= MAX_OUTBOX_EVENTS) {
      this.outbox.shift();
    }
    this.outbox.push(envelope);
    return envelope;
  }

  drainOutboxSnapshot(clear = false): readonly DomainEventEnvelope[] {
    const snapshot = [...this.outbox];
    if (clear) {
      this.outbox.length = 0;
    }
    return snapshot;
  }
}
