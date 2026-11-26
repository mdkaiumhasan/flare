import { createHmac } from 'node:crypto';
import {
  ModerationRiskLevel,
  type ModerationScanRequest,
  type ModerationVerdict,
} from '@flare/proto';
import { constantTimeTokenEqual } from '@flare/shared';

export interface CrisisSupportResource {
  readonly hotlineCode: string;
  readonly smsShortCodeUs: string;
  readonly smsShortCodeCa: string;
  readonly compassionateMessageEn: string;
  readonly compassionateMessageBn: string;
}

export interface EnrichedModerationVerdict extends ModerationVerdict {
  readonly crisisSupport?: CrisisSupportResource;
}

export interface OnDeviceNsfwTokenPayload {
  readonly userId: string;
  readonly frameSha256: string;
  readonly modelVersion: string;
  readonly nsfwProbability: number;
  readonly inferenceLatencyMs: number;
  readonly capturedAtUnixMs: number;
  readonly signatureHmac: string;
}

export interface OnDeviceNsfwVerificationResult {
  readonly valid: boolean;
  readonly reason:
  | 'NSFW_CLEARANCE_VERIFIED'
  | 'INVALID_SIGNATURE'
  | 'TOKEN_EXPIRED_OR_CLOCK_SKEW'
  | 'NSFW_THRESHOLD_EXCEEDED'
  | 'FRAME_REPLAY_DETECTED';
}

const NORTH_AMERICA_CRISIS_RESOURCE: CrisisSupportResource = {
  hotlineCode: '988',
  smsShortCodeUs: '741741',
  smsShortCodeCa: '686868',
  compassionateMessageEn:
    'You do not have to carry this alone. Free, confidential 24/7 support is available right now across the US and Canada by calling or texting 988.',
  compassionateMessageBn:
    'আপনি একা নন। যুক্তরাষ্ট্র ও কানাডায় যেকোনো সময় সম্পূর্ণ গোপনীয় ও বিনামূল্যে সহায়তার জন্য 988 নম্বরে কল বা টেক্সট করুন।',
};

const BENIGN_IDIOM_PATTERNS: readonly RegExp[] = [
  /\bkill(?:ed|ing)\s+(?:it|that\s+exam|the\s+vibe|the\s+game|time|this\s+workout)\b/gi,
  /\bdy(?:ing|ed)\s+of\s+laughter\b/gi,
  /\bdead\s+(?:tired|battery|phone|silent)\b/gi,
];

const SELF_HARM_CRISIS_PATTERNS: readonly RegExp[] = [
  /\b(?:want|going|plan(?:ning)?)\s*to\s*(?:kill\s*myself|end\s*my\s*life|die)\b/i,
  /\bkill\s*myself\b/i,
  /\bend\s*my\s*life\b/i,
  /\bno\s*reason\s*to\s*(?:live|stay\s*alive)\b/i,
  /\bcommit\s*suicide\b/i,
  /\bsuicidal\b/i,
  /\bdont\s*want\s*to\s*(?:be\s*alive|live\s*anymore)\b/i,
  /আত্মহত্যা/u,
  /নিজেকে\s+শেষ\s+করে/u,
  /মরে\s+যেতে\s+চাই/u,
  /বেঁচে\s+থাকার\s+কোনো\s+মানে\s+নেই/u,
];

const CRITICAL_VIOLENCE_OR_DOXX_PATTERNS: readonly RegExp[] = [
  /\b(?:i\s*will|gonna|going\s*to)\s*(?:kill|murder|shoot|stab|swat|rape)\s*(?:you|her|him|them)\b/i,
  /\bkys\b/i,
  /\bkill\s*yourself\b/i,
  /\b\d{3}-\d{2}-\d{4}\b/, // US SSN doxxing pattern
  /\b(?:his|her|their|your)\s+(?:home\s+)?address\s+is\s+\d+\s+[a-z0-9\s]{4,}/i,
];

const TOXIC_HARASSMENT_PATTERNS: readonly RegExp[] = [
  /\b(?:you\s+are|youre|ur)\s+(?:worthless|pathetic|garbage|disgusting|subhuman|a\s+loser|an?\s+idiot)\b/i,
  /\bshut\s+the\s+hell\s+up\b/i,
  /\bnobody\s+wants\s+you\s+here\b/i,
  /\bgo\s+cry\s+loser\b/i,
  /\btrash\s+human\b/i,
];

const LOW_FRICTION_PROFANITY_PATTERNS: readonly RegExp[] = [
  /\b(?:wtf|bullshit|damn\s+it|hell\s+no|screw\s+this)\b/i,
];

const LEETSPEAK_MAP: Readonly<Record<string, string>> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  '$': 's',
  '!': 'i',
};

const MAX_CONSUMED_NSFW_FRAMES = 10_000;

/**
 * Derives a "stretch-immune" twin of a pattern by collapsing every doubled ASCII
 * letter in its source ("kill" -> "kil"). It is evaluated against fully
 * de-duplicated text so "kiiiiill", "killll" and "kill" all collapse to "kil".
 */
function deriveDedupPattern(pattern: RegExp): RegExp {
  const flags = pattern.flags.replace('g', '');
  return new RegExp(pattern.source.replace(/([a-z])\1+/g, '$1'), flags);
}

const SELF_HARM_CRISIS_DEDUP = SELF_HARM_CRISIS_PATTERNS.map(deriveDedupPattern);
const CRITICAL_VIOLENCE_DEDUP = CRITICAL_VIOLENCE_OR_DOXX_PATTERNS.map(deriveDedupPattern);
const TOXIC_HARASSMENT_DEDUP = TOXIC_HARASSMENT_PATTERNS.map(deriveDedupPattern);
const LOW_FRICTION_DEDUP = LOW_FRICTION_PROFANITY_PATTERNS.map(deriveDedupPattern);

export interface AdversarialTextVariants {
  /** Runs of 3+ identical letters collapsed to 2 ("killll" -> "kill"). */
  readonly doublePreserved: string;
  /** Runs of 3+ identical letters collapsed to 1 ("haaaate" -> "hate"). */
  readonly singleCollapsed: string;
  /** Every run of 2+ identical letters collapsed to 1 ("kiiiill" -> "kil"). */
  readonly fullyDeduped: string;
}

export function normalizeAdversarialText(raw: string): string {
  return normalizeAdversarialVariants(raw).singleCollapsed;
}

export function normalizeAdversarialVariants(raw: string): AdversarialTextVariants {
  const base = deObfuscate(raw);
  const finish = (s: string): string =>
    s.replace(/['’]/g, '').replace(/\s+/g, ' ').trim();
  return {
    doublePreserved: finish(base.replace(/([a-z])\1{2,}/g, '$1$1')),
    singleCollapsed: finish(base.replace(/([a-z])\1{2,}/g, '$1')),
    fullyDeduped: finish(base.replace(/([a-z])\1+/g, '$1')),
  };
}

function deObfuscate(raw: string): string {
  const nfkc = raw
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD\u034F]/g, '')
    .toLowerCase();

  // 1) Collapse intra-word punctuation evasion ("k.i.l.l" -> "kill", "k-y-s" -> "kys", "k/y/s", "k*i*l*l")
  // 2) Collapse spaced single-letter runs ("k i l l y o u r s e l f" -> "killyourself")
  const collapsedPunctuation = nfkc.replace(
    /\b([a-z013457@$!])(?:[._\-/*]+([a-z013457@$!]))+\b/g,
    (seq) => seq.replace(/[._\-/*]+/g, ''),
  );
  const collapsedSpacedLetters = collapsedPunctuation.replace(
    /\b([a-z013457@$!])(?:\s+([a-z013457@$!])){2,}\b/g,
    (seq) => seq.replace(/\s+/g, ''),
  );

  // Preserve Bengali & non-ASCII letters while de-obfuscating ASCII leetspeak inside words
  const deLeeted = collapsedSpacedLetters.replace(/[a-z013457@$!]{3,}/g, (token) => {
    if (/^\d+$/.test(token)) return token;
    let out = '';
    for (const ch of token) {
      out += LEETSPEAK_MAP[ch] ?? ch;
    }
    return out;
  });

  // Letter-stretch collapsing is applied per-variant in normalizeAdversarialVariants
  return deLeeted;
}

const NSFW_IDENTIFIER_FORBIDDEN = /[:|\s]/;
const LOWER_HEX_SHA256 = /^[0-9a-f]{64}$/;

function isWellFormedNsfwPayload(params: Omit<OnDeviceNsfwTokenPayload, 'signatureHmac'>): boolean {
  return (
    typeof params.userId === 'string' &&
    params.userId.length > 0 &&
    params.userId.length <= 128 &&
    !NSFW_IDENTIFIER_FORBIDDEN.test(params.userId) &&
    typeof params.modelVersion === 'string' &&
    params.modelVersion.length > 0 &&
    params.modelVersion.length <= 64 &&
    !NSFW_IDENTIFIER_FORBIDDEN.test(params.modelVersion) &&
    LOWER_HEX_SHA256.test(params.frameSha256) &&
    Number.isFinite(params.nsfwProbability) &&
    params.nsfwProbability >= 0 &&
    params.nsfwProbability <= 1 &&
    Number.isFinite(params.inferenceLatencyMs) &&
    params.inferenceLatencyMs >= 0 &&
    params.inferenceLatencyMs <= 500 &&
    Number.isSafeInteger(params.capturedAtUnixMs)
  );
}

export function issueOnDeviceNsfwClearanceToken(
  secretHex: string,
  params: Omit<OnDeviceNsfwTokenPayload, 'signatureHmac'>,
): OnDeviceNsfwTokenPayload {
  if (!/^[0-9a-fA-F]{64,}$/.test(secretHex)) {
    throw new Error('NSFW_SECRET_MUST_BE_HEX');
  }
  if (!isWellFormedNsfwPayload(params)) {
    throw new Error('NSFW_TOKEN_PAYLOAD_MALFORMED');
  }
  const canonical = formatNsfwSigningPayload(params);
  const signatureHmac = createHmac('sha256', Buffer.from(secretHex, 'hex'))
    .update(canonical, 'utf8')
    .digest('hex');
  return {
    ...params,
    signatureHmac,
  };
}

function formatNsfwSigningPayload(params: Omit<OnDeviceNsfwTokenPayload, 'signatureHmac'>): string {
  return `nsfw-shield:v1:${params.userId}:${params.frameSha256}:${params.modelVersion}:${params.nsfwProbability.toFixed(4)}:${params.inferenceLatencyMs.toFixed(2)}:${params.capturedAtUnixMs}`;
}

/**
 * Phase 3.3 — Multimodal Pod Safety, Self-Harm Crisis Guardrail & On-Device NSFW Token Verifier.
 */
export class MultimodalSafetyShieldEngine {
  private readonly consumedFrames = new Map<string, number>();

  constructor(private readonly nsfwHmacSecretHex: string) { }

  scan(req: ModerationScanRequest, nowUnixMs = Date.now()): EnrichedModerationVerdict {
    if (req.onDeviceNsfwFlag) {
      return {
        scanId: req.scanId,
        riskLevel: ModerationRiskLevel.MODERATION_RISK_LEVEL_CRITICAL_BLOCK,
        toxicityProbability: 0.99,
        triggeredPolicyCode: 'ON_DEVICE_VISUAL_NSFW_SHIELD_BLOCK',
        muteLivekitTrack: true,
        provideCrisisHelpline: false,
        evaluatedAtUnixMs: nowUnixMs,
      };
    }

    const combinedRaw = `${req.textContent ?? ''} ${req.audioTranscript ?? ''}`.trim();
    let scrubbed = combinedRaw;
    for (const benign of BENIGN_IDIOM_PATTERNS) {
      scrubbed = scrubbed.replace(benign, ' ');
    }

    const normalized = normalizeAdversarialVariants(scrubbed);
    const matchesAny = (patterns: readonly RegExp[], dedup: readonly RegExp[], includeRaw: boolean): boolean => {
      for (let i = 0; i < patterns.length; i += 1) {
        const p = patterns[i]!;
        if (
          p.test(normalized.doublePreserved) ||
          p.test(normalized.singleCollapsed) ||
          dedup[i]!.test(normalized.fullyDeduped) ||
          (includeRaw && p.test(scrubbed))
        ) {
          return true;
        }
      }
      return false;
    };

    // 1. Compassionate Self-Harm & Suicide Crisis Support (never punitive, zero LiveKit mute)
    if (matchesAny(SELF_HARM_CRISIS_PATTERNS, SELF_HARM_CRISIS_DEDUP, true)) {
      return {
        scanId: req.scanId,
        riskLevel: ModerationRiskLevel.MODERATION_RISK_LEVEL_SELF_HARM_CRISIS_SUPPORT,
        toxicityProbability: 0.05,
        triggeredPolicyCode: 'SELF_HARM_988_COMPASSIONATE_INTERVENTION',
        muteLivekitTrack: false,
        provideCrisisHelpline: true,
        evaluatedAtUnixMs: nowUnixMs,
        crisisSupport: NORTH_AMERICA_CRISIS_RESOURCE,
      };
    }

    // 2. Critical Violence, Self-Harm Encouragement, or Live Doxxing
    if (matchesAny(CRITICAL_VIOLENCE_OR_DOXX_PATTERNS, CRITICAL_VIOLENCE_DEDUP, true)) {
      return {
        scanId: req.scanId,
        riskLevel: ModerationRiskLevel.MODERATION_RISK_LEVEL_CRITICAL_BLOCK,
        toxicityProbability: 0.96,
        triggeredPolicyCode: 'CRITICAL_THREAT_OR_DOXXING_BLOCK',
        muteLivekitTrack: true,
        provideCrisisHelpline: false,
        evaluatedAtUnixMs: nowUnixMs,
      };
    }

    // 3. Targeted Peer Harassment -> Instant LiveKit Audio/Video Track Mute
    if (matchesAny(TOXIC_HARASSMENT_PATTERNS, TOXIC_HARASSMENT_DEDUP, false)) {
      return {
        scanId: req.scanId,
        riskLevel: ModerationRiskLevel.MODERATION_RISK_LEVEL_AUTO_MUTE_TOXIC,
        toxicityProbability: 0.84,
        triggeredPolicyCode: 'PEER_HARASSMENT_AUTO_MUTE',
        muteLivekitTrack: true,
        provideCrisisHelpline: false,
        evaluatedAtUnixMs: nowUnixMs,
      };
    }

    // 4. Low-Friction Heated Language Warning
    if (matchesAny(LOW_FRICTION_PROFANITY_PATTERNS, LOW_FRICTION_DEDUP, false)) {
      return {
        scanId: req.scanId,
        riskLevel: ModerationRiskLevel.MODERATION_RISK_LEVEL_LOW_FRICTION_WARN,
        toxicityProbability: 0.38,
        triggeredPolicyCode: 'LOW_FRICTION_CIVILITY_NUDGE',
        muteLivekitTrack: false,
        provideCrisisHelpline: false,
        evaluatedAtUnixMs: nowUnixMs,
      };
    }

    return {
      scanId: req.scanId,
      riskLevel: ModerationRiskLevel.MODERATION_RISK_LEVEL_CLEAN,
      toxicityProbability: 0.02,
      triggeredPolicyCode: 'CLEAN',
      muteLivekitTrack: false,
      provideCrisisHelpline: false,
      evaluatedAtUnixMs: nowUnixMs,
    };
  }

  verifyOnDeviceNsfwClearanceToken(
    payload: OnDeviceNsfwTokenPayload,
    nowUnixMs = Date.now(),
  ): OnDeviceNsfwVerificationResult {
    const ageMs = nowUnixMs - payload.capturedAtUnixMs;
    if (!Number.isFinite(ageMs) || ageMs > 15_000 || ageMs < -2_000) {
      return { valid: false, reason: 'TOKEN_EXPIRED_OR_CLOCK_SKEW' };
    }

    if (!isWellFormedNsfwPayload(payload) || typeof payload.signatureHmac !== 'string') {
      return { valid: false, reason: 'INVALID_SIGNATURE' };
    }

    const expectedSig = createHmac('sha256', Buffer.from(this.nsfwHmacSecretHex, 'hex'))
      .update(formatNsfwSigningPayload(payload), 'utf8')
      .digest('hex');

    if (!constantTimeTokenEqual(expectedSig, payload.signatureHmac)) {
      return { valid: false, reason: 'INVALID_SIGNATURE' };
    }

    if (!Number.isFinite(payload.nsfwProbability) || payload.nsfwProbability >= 0.15) {
      return { valid: false, reason: 'NSFW_THRESHOLD_EXCEEDED' };
    }

    const replayKey = `${payload.userId}:${payload.frameSha256}`;
    const prevExpiry = this.consumedFrames.get(replayKey);
    if (prevExpiry !== undefined && prevExpiry >= nowUnixMs) {
      return { valid: false, reason: 'FRAME_REPLAY_DETECTED' };
    }

    this.recordConsumedFrame(replayKey, nowUnixMs + 20_000, nowUnixMs);
    return { valid: true, reason: 'NSFW_CLEARANCE_VERIFIED' };
  }

  /** CCPA/PIPEDA right-to-erasure: drop every consumed-frame fingerprint bound to the user. */
  shredUserFrames(userId: string): number {
    const prefix = `${userId}:`;
    let removed = 0;
    for (const key of [...this.consumedFrames.keys()]) {
      if (key.startsWith(prefix)) {
        this.consumedFrames.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  private recordConsumedFrame(key: string, expiresAtUnixMs: number, nowUnixMs: number): void {
    if (this.consumedFrames.size >= MAX_CONSUMED_NSFW_FRAMES) {
      for (const [k, exp] of this.consumedFrames) {
        if (exp < nowUnixMs) this.consumedFrames.delete(k);
      }
      while (this.consumedFrames.size >= MAX_CONSUMED_NSFW_FRAMES) {
        const oldest = this.consumedFrames.keys().next().value;
        if (oldest === undefined) break;
        this.consumedFrames.delete(oldest);
      }
    }
    this.consumedFrames.set(key, expiresAtUnixMs);
  }
}
