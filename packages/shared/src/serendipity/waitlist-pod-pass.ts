import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const DEFAULT_POD_PASS_TTL_MS = 60 * 1000; // 60 seconds self-destructing pass
export const DEFAULT_CAMPUS_UNLOCK_THRESHOLD = 500; // Verified students needed

export interface EphemeralPodPassData {
  readonly passId: string;
  readonly issuerUserId: string;
  readonly targetPodId: string;
  readonly passToken: string;
  readonly passTokenHash: string;
  readonly expiresAtUnixMs: number;
}

export interface CampusUnlockStatus {
  readonly campusDomain: string;
  readonly verifiedStudentCount: number;
  readonly unlockThreshold: number;
  readonly unlockRatio: number;
  readonly isUnlocked: boolean;
}

/**
 * Computes unlock progress for a campus domain based on student density.
 */
export function computeCampusUnlockStatus(
  campusDomain: string,
  verifiedStudentCount: number,
  unlockThreshold = DEFAULT_CAMPUS_UNLOCK_THRESHOLD,
): CampusUnlockStatus {
  const count = Math.max(0, Math.trunc(verifiedStudentCount));
  const threshold = Math.max(1, Math.trunc(unlockThreshold));
  const ratio = Math.min(1.0, count / threshold);

  return {
    campusDomain: campusDomain.trim().toLowerCase(),
    verifiedStudentCount: count,
    unlockThreshold: threshold,
    unlockRatio: Math.round(ratio * 1000) / 1000,
    isUnlocked: count >= threshold,
  };
}

/**
 * Creates a 60-second self-destructing ephemeral single-use Pod Pass.
 */
export function createEphemeralPodPass(
  issuerUserId: string,
  targetPodId: string,
  ttlMs = DEFAULT_POD_PASS_TTL_MS,
  nowMs = Date.now(),
): EphemeralPodPassData {
  const passId = `pass:${randomBytes(8).toString('hex')}`;
  const rawSecret = randomBytes(16).toString('hex');
  const passToken = `flare_pass_${rawSecret}`;
  const passTokenHash = createHash('sha256').update(passToken, 'utf8').digest('hex');

  return {
    passId,
    issuerUserId,
    targetPodId,
    passToken,
    passTokenHash,
    expiresAtUnixMs: nowMs + Math.max(1000, ttlMs),
  };
}

/**
 * Verifies and redeems an ephemeral single-use Pod Pass.
 */
export function verifyPodPassRedemption(
  submittedPassToken: string,
  storedTokenHash: string,
  expiresAtUnixMs: number,
  isAlreadyRedeemed: boolean,
  nowMs = Date.now(),
): { isValid: boolean; reason?: string } {
  if (isAlreadyRedeemed) {
    return { isValid: false, reason: 'Pass has already been redeemed' };
  }

  if (nowMs > expiresAtUnixMs) {
    return { isValid: false, reason: 'Pass has expired (60-second window lapsed)' };
  }

  const computedHash = createHash('sha256').update(submittedPassToken.trim(), 'utf8').digest('hex');
  const bufA = Buffer.from(computedHash, 'utf8');
  const bufB = Buffer.from(storedTokenHash.trim(), 'utf8');

  if (bufA.byteLength !== bufB.byteLength || !timingSafeEqual(bufA, bufB)) {
    return { isValid: false, reason: 'Invalid pass token' };
  }

  return { isValid: true };
}
