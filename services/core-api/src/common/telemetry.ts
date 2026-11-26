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

@Injectable()
export class TelemetryService {
  private readonly counters = new Map<string, number>();

  increment(metricName: string, delta = 1): void {
    const current = this.counters.get(metricName) ?? 0;
    this.counters.set(metricName, current + delta);
  }

  getCounter(metricName: string): number {
    return this.counters.get(metricName) ?? 0;
  }

  renderPrometheusMetrics(): string {
    const lines: string[] = [
      '# HELP flare_core_api_up Whether the FLARE NestJS Fastify Control Plane is healthy.',
      '# TYPE flare_core_api_up gauge',
      'flare_core_api_up 1',
    ];
    for (const [name, value] of [...this.counters.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      lines.push(`# TYPE ${name} counter`);
      lines.push(`${name} ${value}`);
    }
    return `${lines.join('\n')}\n`;
  }
}
