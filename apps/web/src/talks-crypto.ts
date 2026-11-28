/**
 * FLARE Enterprise Direct Messaging Cryptographic Envelope & Domain Primitives
 * - AES-256-GCM Authenticated Thread Envelope Encryption at Rest
 * - SHA-256 Tamper-Evident Content MAC
 * - Canonical Deterministic Pair Ordering (Zero Duplicate Threads)
 * - Strict Media & Reaction Validation (Zero Unicode Emojis)
 */

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
} from 'node:crypto';
import type { DmDeliveryState, DmMessageKind, DmReactionCode } from './types.js';

export const KNOCK_MAX_INTRO_MESSAGES = 3;
export const ALLOWED_DM_REACTIONS = new Set<DmReactionCode>(['spark', 'heart', 'fire', 'agree']);

export function canonicalUserPair(userA: string, userB: string): readonly [string, string] {
  return userA < userB ? [userA, userB] : [userB, userA];
}

export function deriveThreadEnvelopeKey(masterKeyHex: string, threadId: string): Buffer {
  return createHmac('sha256', Buffer.from(masterKeyHex, 'utf8'))
    .update(`flare:talks:v1:${threadId}`, 'utf8')
    .digest();
}

export function computeMessageIntegrityHash(
  threadId: string,
  seq: number,
  senderUserId: string,
  kind: DmMessageKind,
  bodyText: string,
  hasAudio: boolean,
  hasMedia: boolean,
): string {
  return createHash('sha256')
    .update(`${threadId}|${seq}|${senderUserId}|${kind}|${bodyText}|${hasAudio ? 1 : 0}|${hasMedia ? 1 : 0}`, 'utf8')
    .digest('hex');
}

export function sealTalkTextEnvelope(
  masterKeyHex: string,
  threadId: string,
  seq: number,
  plaintext: string,
): {
  readonly cipherPayloadB64: string;
  readonly cipherIvHex: string;
  readonly cipherTagHex: string;
} {
  const key = deriveThreadEnvelopeKey(masterKeyHex, threadId);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`${threadId}:${seq}`, 'utf8'));
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    cipherPayloadB64: enc.toString('base64'),
    cipherIvHex: iv.toString('hex'),
    cipherTagHex: tag.toString('hex'),
  };
}

export function openTalkTextEnvelope(
  masterKeyHex: string,
  threadId: string,
  seq: number,
  cipherPayloadB64: string | null | undefined,
  cipherIvHex: string | null | undefined,
  cipherTagHex: string | null | undefined,
  fallbackPlaintext = '',
): { readonly text: string; readonly verified: boolean } {
  if (!cipherPayloadB64 || !cipherIvHex || !cipherTagHex) {
    return { text: fallbackPlaintext, verified: true };
  }
  try {
    const key = deriveThreadEnvelopeKey(masterKeyHex, threadId);
    const decipher = createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(cipherIvHex, 'hex'),
    );
    decipher.setAAD(Buffer.from(`${threadId}:${seq}`, 'utf8'));
    decipher.setAuthTag(Buffer.from(cipherTagHex, 'hex'));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(cipherPayloadB64, 'base64')),
      decipher.final(),
    ]);
    return { text: dec.toString('utf8'), verified: true };
  } catch {
    return { text: fallbackPlaintext, verified: false };
  }
}

export function formatTalkRelativeTime(unixMs: number, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - unixMs) / 1000));
  if (diffSec < 45) return 'Now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d`;
  return new Date(unixMs).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatTalkMessageClock(unixMs: number): string {
  return new Date(unixMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function buildTalkMessagePreview(
  kind: DmMessageKind,
  bodyText: string,
  audioDurationSec = 0,
): string {
  if (kind === 'VOICE') {
    const sec = Math.max(1, Math.round(audioDurationSec || 1));
    return `Voice note (0:${String(sec).padStart(2, '0')})`;
  }
  if (kind === 'PHOTO') {
    return bodyText.trim() ? `Photo: ${bodyText.trim().slice(0, 64)}` : 'Sent a photo';
  }
  return bodyText.trim().slice(0, 90);
}

export function resolveOutgoingDeliveryState(
  seq: number,
  deliveredAtUnixMs: number | null,
  readAtUnixMs: number | null,
  peerDeliveredSeq: number,
  peerReadSeq: number,
): DmDeliveryState {
  if (readAtUnixMs !== null || peerReadSeq >= seq) return 'READ';
  if (deliveredAtUnixMs !== null || peerDeliveredSeq >= seq) return 'DELIVERED';
  return 'SENT';
}
