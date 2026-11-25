import { createHmac, randomBytes } from 'node:crypto';
import { constantTimeTokenEqual } from './blind-hmac.js';

export interface KeystrokeSample {
  readonly deltaMs: number;
  readonly charsInserted: number;
}

export interface KinematicsVerdict {
  readonly isAuthenticHuman: boolean;
  readonly reason:
    | 'ATTESTED_HUMAN_CADENCE'
    | 'INSUFFICIENT_CADENCE_SAMPLES'
    | 'CLIPBOARD_PASTE_DETECTED'
    | 'INVALID_NEGATIVE_DELTA'
    | 'SUPERHUMAN_BOT_VELOCITY'
    | 'SYNTHETIC_UNIFORM_CADENCE';
  readonly stdDevMs: number;
  readonly arousalScore: number;
}

/**
 * Mirrors Go corecrypto.VerifyKeystrokeKinematics identically.
 */
export function verifyKeystrokeKinematics(
  samples: readonly KeystrokeSample[],
): KinematicsVerdict {
  if (samples.length < 4) {
    return {
      isAuthenticHuman: false,
      reason: 'INSUFFICIENT_CADENCE_SAMPLES',
      stdDevMs: 0,
      arousalScore: 0,
    };
  }

  let sum = 0;
  for (const s of samples) {
    if (s.charsInserted > 2) {
      return {
        isAuthenticHuman: false,
        reason: 'CLIPBOARD_PASTE_DETECTED',
        stdDevMs: 0,
        arousalScore: 0,
      };
    }
    if (s.deltaMs < 0) {
      return {
        isAuthenticHuman: false,
        reason: 'INVALID_NEGATIVE_DELTA',
        stdDevMs: 0,
        arousalScore: 0,
      };
    }
    sum += s.deltaMs;
  }

  const mean = sum / samples.length;
  if (mean < 18.0) {
    return {
      isAuthenticHuman: false,
      reason: 'SUPERHUMAN_BOT_VELOCITY',
      stdDevMs: 0,
      arousalScore: 0,
    };
  }

  let sqDiff = 0;
  for (const s of samples) {
    const d = s.deltaMs - mean;
    sqDiff += d * d;
  }
  const stdDev = Math.sqrt(sqDiff / samples.length);
  if (stdDev < 6.0) {
    return {
      isAuthenticHuman: false,
      reason: 'SYNTHETIC_UNIFORM_CADENCE',
      stdDevMs: Number(stdDev.toFixed(2)),
      arousalScore: 0,
    };
  }

  const arousal = Math.max(-1.0, Math.min(1.0, (180.0 - mean) / 140.0));
  return {
    isAuthenticHuman: true,
    reason: 'ATTESTED_HUMAN_CADENCE',
    stdDevMs: Number(stdDev.toFixed(2)),
    arousalScore: Number(arousal.toFixed(3)),
  };
}

/**
 * Issues a short-lived (15s) signed challenge nonce bound to a specific user & device.
 */
export function issueAttestationChallenge(
  secretHex: string,
  userId: string,
  nowUnixMs = Date.now(),
): string {
  const nonce = randomBytes(12).toString('hex');
  const payload = `${userId}:${nowUnixMs}:${nonce}`;
  const sig = createHmac('sha256', Buffer.from(secretHex, 'hex'))
    .update(payload, 'utf8')
    .digest('hex');
  return `${payload}:${sig}`;
}

export function verifyAttestationChallenge(
  secretHex: string,
  token: string,
  expectedUserId: string,
  maxAgeMs = 15000,
  nowUnixMs = Date.now(),
): boolean {
  const parts = token.split(':');
  if (parts.length !== 4) return false;
  const [userId, tsRaw, nonce, providedSig] = parts;
  if (!userId || !tsRaw || !nonce || !providedSig) return false;
  if (userId !== expectedUserId) return false;

  const issuedAt = Number(tsRaw);
  if (!Number.isFinite(issuedAt)) return false;
  if (nowUnixMs - issuedAt > maxAgeMs || issuedAt - nowUnixMs > 2000) return false;

  const expectedSig = createHmac('sha256', Buffer.from(secretHex, 'hex'))
    .update(`${userId}:${tsRaw}:${nonce}`, 'utf8')
    .digest('hex');

  return constantTimeTokenEqual(expectedSig, providedSig);
}
