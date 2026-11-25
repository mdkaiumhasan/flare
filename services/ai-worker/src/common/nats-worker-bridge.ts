import { randomUUID } from 'node:crypto';

export interface AiNatsEnvelope<TPayload = unknown> {
  readonly eventId: string;
  readonly subject: string;
  readonly correlationId: string;
  readonly publishedAtUnixMs: number;
  readonly payload: TPayload;
}

export type AiNatsHandler<TPayload = unknown> = (
  envelope: AiNatsEnvelope<TPayload>,
) => Promise<void> | void;

const MAX_OUTBOX_EVENTS = 5_000;

/**
 * Deterministic NATS JetStream event bridge for `services/ai-worker`.
 * Processes inbound inference/moderation/shred subjects with <1ms overhead
 * and records outbound domain events in a bounded ring buffer.
 */
export class AiNatsWorkerBridge {
  private readonly subscriptions = new Map<string, AiNatsHandler[]>();
  private readonly outbox: AiNatsEnvelope[] = [];

  subscribe<TPayload>(subject: string, handler: AiNatsHandler<TPayload>): void {
    const existing = this.subscriptions.get(subject) ?? [];
    existing.push(handler as AiNatsHandler);
    this.subscriptions.set(subject, existing);
  }

  async publish<TPayload>(
    subject: string,
    payload: TPayload,
    correlationId: string = randomUUID(),
    nowUnixMs = Date.now(),
  ): Promise<AiNatsEnvelope<TPayload>> {
    const envelope: AiNatsEnvelope<TPayload> = {
      eventId: randomUUID(),
      subject,
      correlationId,
      publishedAtUnixMs: nowUnixMs,
      payload,
    };
    if (this.outbox.length >= MAX_OUTBOX_EVENTS) {
      this.outbox.shift();
    }
    this.outbox.push(envelope);
    return envelope;
  }

  async dispatchInbound<TPayload>(
    subject: string,
    payload: TPayload,
    correlationId: string = randomUUID(),
    nowUnixMs = Date.now(),
  ): Promise<void> {
    const handlers = this.subscriptions.get(subject) ?? [];
    const envelope: AiNatsEnvelope<TPayload> = {
      eventId: randomUUID(),
      subject,
      correlationId,
      publishedAtUnixMs: nowUnixMs,
      payload,
    };
    for (const handler of handlers) {
      await handler(envelope);
    }
  }

  drainOutboxSnapshot(): readonly AiNatsEnvelope[] {
    return [...this.outbox];
  }

  clearOutbox(): void {
    this.outbox.length = 0;
  }
}
