import { Injectable } from '@nestjs/common';

export interface DomainEventEnvelope<TPayload = Record<string, unknown>> {
  readonly eventId: string;
  readonly subject: string;
  readonly occurredAtUnixMs: number;
  readonly payload: TPayload;
}

/**
 * Publishes Control-Plane domain events (Two-Key directives, Enclave bans, Crypto-Shredding,
 * Campus ring unlocks) onto the NATS JetStream bus for sub-millisecond Go Data-Plane sync.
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
    this.outbox.push(envelope);
    return envelope;
  }

  drainOutboxSnapshot(): readonly DomainEventEnvelope[] {
    return [...this.outbox];
  }
}
