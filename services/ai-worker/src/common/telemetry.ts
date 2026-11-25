const SENSITIVE_AI_FIELD_PATTERNS =
  /rawtext|textcontent|audiotranscript|callerdisplaylabel|utterance|secret|token|sig|signature|email|lat|lng|key/i;

const LATENCY_BUCKETS_MS = [0.5, 1, 2, 5, 10, 12, 15, 25, 50, 100, 300] as const;

interface LatencyHistogramState {
  readonly bucketCounts: number[];
  sumMs: number;
  count: number;
}

/**
 * Redacts ephemeral user utterances, transcripts, and cryptographic tokens before structured logging.
 * Enforces FLARE's Zero Ephemeral Disk Bloat & Zero-PII Logging mandate.
 */
export function redactAiLogFields(input: unknown): unknown {
  if (input === null || input === undefined) return input;
  if (Array.isArray(input)) {
    return input.map((item) => redactAiLogFields(item));
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_AI_FIELD_PATTERNS.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactAiLogFields(v);
      }
    }
    return out;
  }
  return input;
}

export class AiTelemetryRegistry {
  private readonly counters = new Map<string, number>();
  private readonly histograms = new Map<string, LatencyHistogramState>();

  increment(metricName: string, delta = 1): void {
    const current = this.counters.get(metricName) ?? 0;
    this.counters.set(metricName, current + delta);
  }

  getCounter(metricName: string): number {
    return this.counters.get(metricName) ?? 0;
  }

  observeLatencyMs(operation: string, durationMs: number): void {
    const safeDuration = Math.max(0, durationMs);
    let state = this.histograms.get(operation);
    if (!state) {
      state = {
        bucketCounts: new Array<number>(LATENCY_BUCKETS_MS.length).fill(0),
        sumMs: 0,
        count: 0,
      };
      this.histograms.set(operation, state);
    }
    for (let i = 0; i < LATENCY_BUCKETS_MS.length; i += 1) {
      const bound = LATENCY_BUCKETS_MS[i];
      if (bound !== undefined && safeDuration <= bound) {
        state.bucketCounts[i] = (state.bucketCounts[i] ?? 0) + 1;
      }
    }
    state.sumMs += safeDuration;
    state.count += 1;
  }

  renderPrometheusMetrics(): string {
    const lines: string[] = [
      '# HELP flare_ai_worker_up Whether the FLARE Invisible AI Worker is healthy.',
      '# TYPE flare_ai_worker_up gauge',
      'flare_ai_worker_up 1',
    ];

    for (const [name, value] of [...this.counters.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      lines.push(`# TYPE ${name} counter`);
      lines.push(`${name} ${value}`);
    }

    if (this.histograms.size > 0) {
      lines.push('# TYPE flare_ai_inference_duration_ms histogram');
      for (const [op, state] of [...this.histograms.entries()].sort(([a], [b]) => a.localeCompare(b))) {
        for (let i = 0; i < LATENCY_BUCKETS_MS.length; i += 1) {
          lines.push(
            `flare_ai_inference_duration_ms_bucket{op="${op}",le="${LATENCY_BUCKETS_MS[i]}"} ${state.bucketCounts[i] ?? 0}`,
          );
        }
        lines.push(`flare_ai_inference_duration_ms_bucket{op="${op}",le="+Inf"} ${state.count}`);
        lines.push(`flare_ai_inference_duration_ms_sum{op="${op}"} ${state.sumMs.toFixed(4)}`);
        lines.push(`flare_ai_inference_duration_ms_count{op="${op}"} ${state.count}`);
      }
    }

    return `${lines.join('\n')}\n`;
  }
}
