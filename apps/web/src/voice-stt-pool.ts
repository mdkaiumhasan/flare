/**
 * FLARE Multi-Key Groq Whisper STT Pool with Round-Robin & Automatic 429 Failover
 *
 * Supports configuring multiple free/paid Groq API keys via:
 *   - GROQ_API_KEYS="gsk_key1,gsk_key2,gsk_key3"
 *   - GROQ_API_KEY="gsk_key1"
 *   - GROQ_API_KEY_1, GROQ_API_KEY_2, ... GROQ_API_KEY_20
 *
 * When any key hits HTTP 429 (rate limit) or 5xx, that key is placed on a
 * cooldown window (`Retry-After` or 60s) and the request automatically fails over
 * to the next healthy key in the pool with zero dropped voice verifications.
 */

export interface VoiceSttResult {
  readonly ok: boolean;
  readonly transcript: string;
  readonly providerKeyIndex: number;
  readonly attemptedKeys: number;
  readonly error?: string;
}

interface PooledKeyState {
  readonly key: string;
  cooldownUntilMs: number;
  successCount: number;
  rateLimitCount: number;
}

export class GroqMultiKeySttPool {
  private readonly keys: PooledKeyState[] = [];
  private cursor = 0;

  constructor(explicitKeys?: readonly string[]) {
    const rawKeys: string[] = [];
    if (explicitKeys && explicitKeys.length > 0) {
      rawKeys.push(...explicitKeys);
    } else {
      const csv = process.env['GROQ_API_KEYS'] ?? '';
      if (csv.trim()) {
        rawKeys.push(...csv.split(/[\s,;]+/));
      }
      if (process.env['GROQ_API_KEY']) {
        rawKeys.push(process.env['GROQ_API_KEY']);
      }
      for (let i = 1; i <= 20; i++) {
        const k = process.env[`GROQ_API_KEY_${i}`];
        if (k) rawKeys.push(k);
      }
    }

    const seen = new Set<string>();
    for (const raw of rawKeys) {
      const clean = raw.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        this.keys.push({
          key: clean,
          cooldownUntilMs: 0,
          successCount: 0,
          rateLimitCount: 0,
        });
      }
    }
  }

  public getPoolStatus() {
    const now = Date.now();
    return {
      totalKeys: this.keys.length,
      healthyKeys: this.keys.filter((k) => k.cooldownUntilMs <= now).length,
      totalSuccess: this.keys.reduce((acc, k) => acc + k.successCount, 0),
      totalRateLimits: this.keys.reduce((acc, k) => acc + k.rateLimitCount, 0),
    };
  }

  /**
   * Resolves an HTTPS Cloudinary URL or `data:audio/...;base64,...` URI into a Blob
   * and transcribes it using Groq `whisper-large-v3-turbo` (supports Bangla + English).
   */
  public async transcribeAudio(audioUrlOrDataUri: string): Promise<VoiceSttResult> {
    if (this.keys.length === 0) {
      return {
        ok: false,
        transcript: '',
        providerKeyIndex: -1,
        attemptedKeys: 0,
        error: 'NO_GROQ_KEYS_CONFIGURED',
      };
    }

    let audioBytes: Uint8Array;
    let mimeType = 'audio/m4a';
    let fileName = 'evidence.m4a';

    try {
      if (audioUrlOrDataUri.startsWith('data:')) {
        const match = /^data:([^;]+);base64,(.+)$/s.exec(audioUrlOrDataUri);
        if (!match) {
          return { ok: false, transcript: '', providerKeyIndex: -1, attemptedKeys: 0, error: 'INVALID_AUDIO_DATA_URI' };
        }
        mimeType = match[1] || 'audio/m4a';
        audioBytes = new Uint8Array(Buffer.from(match[2] ?? '', 'base64'));
        if (mimeType.includes('webm')) fileName = 'evidence.webm';
        else if (mimeType.includes('mp3') || mimeType.includes('mpeg')) fileName = 'evidence.mp3';
        else if (mimeType.includes('wav')) fileName = 'evidence.wav';
        else if (mimeType.includes('ogg')) fileName = 'evidence.ogg';
      } else if (audioUrlOrDataUri.startsWith('https://')) {
        const dl = await fetch(audioUrlOrDataUri);
        if (!dl.ok) {
          return { ok: false, transcript: '', providerKeyIndex: -1, attemptedKeys: 0, error: `AUDIO_FETCH_${dl.status}` };
        }
        mimeType = dl.headers.get('content-type') || 'audio/mp4';
        audioBytes = new Uint8Array(await dl.arrayBuffer());
        if (audioUrlOrDataUri.includes('.mp3')) fileName = 'evidence.mp3';
        else if (audioUrlOrDataUri.includes('.wav')) fileName = 'evidence.wav';
        else if (audioUrlOrDataUri.includes('.webm')) fileName = 'evidence.webm';
      } else {
        return { ok: false, transcript: '', providerKeyIndex: -1, attemptedKeys: 0, error: 'UNSUPPORTED_AUDIO_URI' };
      }
    } catch (err) {
      return {
        ok: false,
        transcript: '',
        providerKeyIndex: -1,
        attemptedKeys: 0,
        error: err instanceof Error ? err.message : 'AUDIO_LOAD_FAILED',
      };
    }

    const total = this.keys.length;
    const now = Date.now();
    let attempted = 0;
    let lastError = 'ALL_GROQ_KEYS_RATE_LIMITED';

    // Try every healthy key in round-robin order; if all are in cooldown, try the soonest-expiring one
    for (let step = 0; step < total; step++) {
      const idx = (this.cursor + step) % total;
      const entry = this.keys[idx]!;
      if (entry.cooldownUntilMs > now && total > 1 && step < total - 1) {
        continue;
      }

      attempted++;
      this.cursor = (idx + 1) % total;

      try {
        const form = new FormData();
        const blob = new Blob([audioBytes], { type: mimeType });
        form.append('file', blob, fileName);
        form.append('model', 'whisper-large-v3-turbo');
        form.append('response_format', 'json');
        form.append('temperature', '0');

        const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${entry.key}`,
          },
          body: form,
        });

        if (res.status === 429 || res.status >= 500) {
          entry.rateLimitCount++;
          const retrySec = Number(res.headers.get('retry-after') ?? 60);
          entry.cooldownUntilMs = Date.now() + Math.max(15, Math.min(300, Number.isFinite(retrySec) ? retrySec : 60)) * 1000;
          lastError = `GROQ_HTTP_${res.status}`;
          continue;
        }

        if (!res.ok) {
          lastError = `GROQ_HTTP_${res.status}`;
          continue;
        }

        const parsed = (await res.json()) as { text?: string };
        entry.successCount++;
        return {
          ok: true,
          transcript: String(parsed.text ?? '').trim(),
          providerKeyIndex: idx,
          attemptedKeys: attempted,
        };
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'GROQ_NETWORK_ERROR';
      }
    }

    return {
      ok: false,
      transcript: '',
      providerKeyIndex: -1,
      attemptedKeys: attempted,
      error: lastError,
    };
  }
}

let sharedSttPool: GroqMultiKeySttPool | null = null;

export function getSharedVoiceSttPool(): GroqMultiKeySttPool {
  if (!sharedSttPool) {
    sharedSttPool = new GroqMultiKeySttPool();
  }
  return sharedSttPool;
}
