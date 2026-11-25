import { Injectable } from '@nestjs/common';

const SENSITIVE_FIELD_PATTERNS = /password|secret|token|sig|signature|email|lat|lng|dek|key/i;

/**
 * Redacts PII, cryptographic secrets, and location fields before structured JSON logging.
 */
export function redactSensitiveFields(input: unknown): unknown {
  if (input === null || input === undefined) return input;
  if (Array.isArray(input)) {
    return input.map((item) => redactSensitiveFields(item));
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_FIELD_PATTERNS.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitiveFields(v);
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
