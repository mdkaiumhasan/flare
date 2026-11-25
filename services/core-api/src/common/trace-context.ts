import { randomBytes } from 'node:crypto';

/**
 * W3C Trace Context (traceparent) propagation, wire-compatible with OpenTelemetry.
 * Format: 00-<32 hex trace-id>-<16 hex parent-id>-<2 hex flags>
 *
 * The full OpenTelemetry SDK + OTLP exporter is wired in Phase 12 (cloud observability).
 */

const TRACEPARENT_PATTERN = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/;
const ZERO_TRACE_ID = '0'.repeat(32);
const ZERO_SPAN_ID = '0'.repeat(16);

export interface ParsedTraceparent {
  readonly traceId: string;
  readonly spanId: string;
  readonly flags: string;
}

export function parseTraceparent(header: unknown): ParsedTraceparent | null {
  if (typeof header !== 'string') return null;
  const match = TRACEPARENT_PATTERN.exec(header.trim());
  if (!match) return null;
  const [, traceId, spanId, flags] = match;
  if (!traceId || !spanId || !flags) return null;
  if (traceId === ZERO_TRACE_ID || spanId === ZERO_SPAN_ID) return null;
  return { traceId, spanId, flags };
}

export function createTraceparent(traceId?: string, flags = '01'): string {
  const resolvedTraceId = traceId ?? randomBytes(16).toString('hex');
  let spanId = randomBytes(8).toString('hex');
  while (spanId === ZERO_SPAN_ID) spanId = randomBytes(8).toString('hex');
  return `00-${resolvedTraceId}-${spanId}-${flags}`;
}
