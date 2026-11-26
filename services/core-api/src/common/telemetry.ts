import { Injectable } from '@nestjs/common';

const EXACT_OR_CAMEL_SENSITIVE_KEY =
  /(?:^|(?:[_-]|(?=[A-Z])))(?:password|secret|token|sig|signature|email|lat|lng|latitude|longitude|dek|privatekey|authorization|cookie|otp|otpcode|nonce)(?:$|(?:[_-]|(?=[A-Z])))/i;

function isSensitiveKeyName(key: string): boolean {
  const lower = key.toLowerCase();
  if (
    lower.includes('password') ||
    lower.includes('secret') ||
    lower.includes('token') ||
    lower.includes('signature') ||
    lower.includes('email') ||
    lower.includes('dek') ||
    lower.includes('authorization') ||
    lower.includes('cookie') ||
    lower === 'lat' ||
    lower === 'lng' ||
    lower.endsWith('lat') ||
    lower.endsWith('lng') ||
    lower.endsWith('sig') ||
    lower.includes('otp')
  ) {
    return true;
  }
  return EXACT_OR_CAMEL_SENSITIVE_KEY.test(key);
}

/**
 * Cycle-safe PII, cryptographic secret, and location redactor for structured JSON logging.
 * Avoids false-positive substring matches on words like `platform` or `matchLatencyMs`.
 */
export function redactSensitiveFields(input: unknown, seen = new WeakSet<object>()): unknown {
  if (input === null || input === undefined) return input;
  if (input instanceof Date) return input.toISOString();
  if (input instanceof Error) {
    return { name: input.name, message: input.message };
  }
  if (Buffer.isBuffer(input)) {
    return `[Buffer:${input.byteLength}B]`;
  }
  if (Array.isArray(input)) {
    if (seen.has(input)) return '[CIRCULAR]';
    seen.add(input);
    return input.map((item) => redactSensitiveFields(item, seen));
  }
  if (typeof input === 'object') {
    if (seen.has(input)) return '[CIRCULAR]';
    seen.add(input);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (isSensitiveKeyName(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitiveFields(v, seen);
      }
    }
    return out;
  }
  return input;
}

export interface W3cTraceContext {
  readonly version: '00';
  readonly traceId: string;
  readonly parentSpanId: string;
  readonly traceFlags: string;
}

export interface OtlpRecordedSpan {
  readonly traceId: string;
  readonly spanId: string;
  readonly parentSpanId: string | null;
  readonly operationName: string;
  readonly statusCode: number;
  readonly durationMs: number;
  readonly startedAtUnixMs: number;
}

const W3C_TRACEPARENT_REGEX = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/i;

export function parseW3cTraceparent(header: string | undefined): W3cTraceContext | null {
  if (!header) return null;
  const match = W3C_TRACEPARENT_REGEX.exec(header.trim());
  if (!match) return null;
  const traceId = (match[1] ?? '').toLowerCase();
  const parentSpanId = (match[2] ?? '').toLowerCase();
  const traceFlags = (match[3] ?? '01').toLowerCase();
  if (/^0+$/.test(traceId) || /^0+$/.test(parentSpanId)) return null;
  return { version: '00', traceId, parentSpanId, traceFlags };
}

@Injectable()
export class TelemetryService {
  private readonly counters = new Map<string, number>();
  private readonly otlpSpanBuffer: OtlpRecordedSpan[] = [];
  private static readonly MAX_SPAN_BUFFER = 2_048;

  increment(metricName: string, delta = 1): void {
    const current = this.counters.get(metricName) ?? 0;
    this.counters.set(metricName, current + delta);
  }

  getCounter(metricName: string): number {
    return this.counters.get(metricName) ?? 0;
  }

  recordOtlpSpan(span: OtlpRecordedSpan): void {
    if (this.otlpSpanBuffer.length >= TelemetryService.MAX_SPAN_BUFFER) {
      this.otlpSpanBuffer.shift();
    }
    this.otlpSpanBuffer.push(span);
    this.increment('otlp_spans_recorded_total');
  }

  drainOtlpSpanBatch(maxBatchSize = 256): readonly OtlpRecordedSpan[] {
    return this.otlpSpanBuffer.splice(0, maxBatchSize);
  }

  renderPrometheusMetrics(): string {
    const lines: string[] = [
      '# HELP flare_core_api_up Whether the FLARE NestJS Fastify Control Plane is healthy.',
      '# TYPE flare_core_api_up gauge',
      'flare_core_api_up 1',
      '# TYPE flare_core_api_otlp_spans_buffered gauge',
      `flare_core_api_otlp_spans_buffered ${this.otlpSpanBuffer.length}`,
    ];
    for (const [name, value] of [...this.counters.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      lines.push(`# TYPE ${name} counter`);
      lines.push(`${name} ${value}`);
    }
    return `${lines.join('\n')}\n`;
  }
}
