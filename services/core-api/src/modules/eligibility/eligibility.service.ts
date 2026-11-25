import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { constantTimeTokenEqual, validateNorthAmericanCampusEmail } from '@flare/shared';
import type { CoreApiConfig } from '../../common/config.js';
import { NatsEventBusService } from '../../common/nats-bus.service.js';
import { TelemetryService } from '../../common/telemetry.js';
import { CORE_CONTROL_STORE, type CoreControlStore } from '../../store/core-store.interface.js';
import { CORE_API_CONFIG } from '../auth/auth.service.js';

const FORBIDDEN_NORMALIZED_PII_KEYS = new Set([
  'ssn',
  'socialsecuritynumber',
  'passportnumber',
  'passport',
  'driverlicensenumber',
  'driverslicense',
  'nationalid',
  'rawidimagebase64',
  'idimage',
  'dateofbirth',
  'dob',
  'biometrictemplate',
  'faceembedding',
]);

function findForbiddenRawPiiKeyDeep(node: unknown, depth = 0): string | null {
  if (depth > 8 || node === null || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const hit = findForbiddenRawPiiKeyDeep(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    const normalizedKey = key.toLowerCase().replace(/[_\-\s]/g, '');
    if (FORBIDDEN_NORMALIZED_PII_KEYS.has(normalizedKey)) {
      return key;
    }
    const nestedHit = findForbiddenRawPiiKeyDeep(value, depth + 1);
    if (nestedHit) return nestedHit;
  }
  return null;
}

const MAX_CAMPUS_OTP_FAILED_ATTEMPTS = 5;
const MAX_TRACKED_CAMPUS_TICKETS = 10_000;

interface FailedOtpAttemptState {
  count: number;
  expiresAtUnixMs: number;
}

@Injectable()
export class EligibilityService {
  /**
   * Bounded online brute-force limiter for 6-digit Campus OTPs.
   * Keyed by SHA-256(challengeTicket) so raw tickets never sit in memory.
   */
  private readonly failedOtpAttempts = new Map<string, FailedOtpAttemptState>();

  constructor(
    @Inject(CORE_CONTROL_STORE) private readonly store: CoreControlStore,
    @Inject(CORE_API_CONFIG) private readonly config: CoreApiConfig,
    private readonly nats: NatsEventBusService,
    private readonly telemetry: TelemetryService,
  ) {}

  /**
   * Privacy-by-Design Zero-Knowledge 18+ Verification.
   * Rejects any payload containing raw government ID fields or biometric templates.
   */
  async verifyZeroKnowledgeAdultClaim(
    userId: string,
    rawBody: Record<string, unknown>,
    nowUnixMs = Date.now(),
  ) {
    const forbiddenHit = findForbiddenRawPiiKeyDeep(rawBody);
    if (forbiddenHit) {
      this.telemetry.increment('flare_raw_pii_submission_rejected_total');
      throw new BadRequestException(`RAW_PII_DOCUMENT_FORBIDDEN:${forbiddenHit}`);
    }

    const over18Claim = rawBody['over18Claim'];
    const livenessPassed = rawBody['livenessPassed'];
    const issuedAtUnixMs = Number(rawBody['issuedAtUnixMs']);
    const providerAttestationSig = String(rawBody['providerAttestationSig'] ?? '');

    if (over18Claim !== true || livenessPassed !== true) {
      throw new ForbiddenException('STRICT_18_PLUS_ELIGIBILITY_REQUIRED');
    }
    if (!Number.isFinite(issuedAtUnixMs) || Math.abs(nowUnixMs - issuedAtUnixMs) > 300_000) {
      throw new UnauthorizedException('AGE_ATTESTATION_EXPIRED');
    }

    const expectedSig = createHmac(
      'sha256',
      Buffer.from(this.config.AGE_PROVIDER_SIGNING_SECRET, 'hex'),
    )
      .update(`zk-age:v1:${userId}:over18=true:liveness=true:${issuedAtUnixMs}`, 'utf8')
      .digest('hex');

    if (!constantTimeTokenEqual(expectedSig, providerAttestationSig)) {
      throw new UnauthorizedException('AGE_ATTESTATION_SIGNATURE_INVALID');
    }

    const receiptHash = createHash('sha256')
      .update(`${userId}:${issuedAtUnixMs}:${providerAttestationSig}`, 'utf8')
      .digest('hex');

    const updated = await this.store.markUserVerifiedAdult(userId, receiptHash);
    this.telemetry.increment('flare_adult_verifications_total');

    return {
      userId: updated.userId,
      isVerifiedAdult: updated.isVerifiedAdult,
      ageAssuranceReceiptHash: updated.ageAssuranceReceiptHash,
    };
  }

  /**
   * Issues a stateless 10-minute 6-digit Magic OTP for accredited US (.edu) & Canadian (.ca) universities.
   * Plaintext student email is NEVER persisted to disk.
   */
  async issueCampusVerificationChallenge(
    userId: string,
    studentEmail: string,
    nowUnixMs = Date.now(),
  ) {
    const user = await this.store.getUserById(userId);
    if (!user || user.isCryptoShredded) {
      throw new UnauthorizedException('ACCOUNT_NOT_AVAILABLE');
    }
    if (!user.isVerifiedAdult) {
      throw new ForbiddenException('ADULT_VERIFICATION_REQUIRED_BEFORE_CAMPUS_RING');
    }

    const check = validateNorthAmericanCampusEmail(studentEmail);
    if (!check.eligible || !check.campusDomain) {
      throw new BadRequestException('UNACCREDITED_CAMPUS_EMAIL_DOMAIN');
    }

    const normalizedEmail = studentEmail.trim().toLowerCase();
    const blindedUniquenessHash = this.computeBlindedEmailHash(normalizedEmail);
    const existingClaim = await this.store.findCampusByEmailHash(blindedUniquenessHash);
    if (existingClaim && existingClaim.userId !== userId) {
      throw new ConflictException('CAMPUS_EMAIL_ALREADY_CLAIMED');
    }

    const expiresAtUnixMs = nowUnixMs + 600_000;
    const otpCode = this.deriveDeterministicOtp(userId, normalizedEmail, expiresAtUnixMs);
    const challengeTicket = this.signCampusTicket(
      userId,
      check.campusDomain,
      blindedUniquenessHash,
      otpCode,
      expiresAtUnixMs,
    );

    return {
      campusDomain: check.campusDomain,
      expiresAtUnixMs,
      challengeTicket,
      // Returned only in non-production environments for deterministic automated testing
      ...(this.config.NODE_ENV !== 'production' ? { devPreviewOtp: otpCode } : {}),
    };
  }

  async verifyCampusOtpAndUnlockRing(
    userId: string,
    params: { challengeTicket: string; otpCode: string },
    nowUnixMs = Date.now(),
  ) {
    const parts = params.challengeTicket.split(':');
    if (parts.length !== 5) {
      throw new BadRequestException('MALFORMED_CAMPUS_TICKET');
    }
    const [ticketUserId, campusDomain, blindedEmailHash, expRaw, ticketSig] = parts;
    if (!ticketUserId || !campusDomain || !blindedEmailHash || !expRaw || !ticketSig) {
      throw new BadRequestException('MALFORMED_CAMPUS_TICKET');
    }
    if (ticketUserId !== userId) {
      throw new ForbiddenException('CAMPUS_TICKET_USER_MISMATCH');
    }

    const expiresAtUnixMs = Number(expRaw);
    if (!Number.isFinite(expiresAtUnixMs) || nowUnixMs > expiresAtUnixMs) {
      throw new UnauthorizedException('CAMPUS_OTP_EXPIRED');
    }

    const ticketKey = createHash('sha256').update(params.challengeTicket, 'utf8').digest('hex');
    const attemptState = this.failedOtpAttempts.get(ticketKey);
    if (attemptState && attemptState.count >= MAX_CAMPUS_OTP_FAILED_ATTEMPTS) {
      this.telemetry.increment('flare_campus_otp_bruteforce_blocked_total');
      throw new HttpException('CAMPUS_OTP_ATTEMPTS_EXHAUSTED', 429);
    }

    const expectedSig = this.computeCampusTicketMac(
      userId,
      campusDomain,
      blindedEmailHash,
      params.otpCode.trim(),
      expiresAtUnixMs,
    );
    if (!constantTimeTokenEqual(expectedSig, ticketSig)) {
      this.recordFailedOtpAttempt(ticketKey, expiresAtUnixMs, nowUnixMs);
      throw new UnauthorizedException('CAMPUS_OTP_INVALID');
    }
    this.failedOtpAttempts.delete(ticketKey);

    const existingClaim = await this.store.findCampusByEmailHash(blindedEmailHash);
    if (existingClaim && existingClaim.userId !== userId) {
      throw new ConflictException('CAMPUS_EMAIL_ALREADY_CLAIMED');
    }

    const updated = await this.store.assignUserCampusDomain({
      userId,
      campusDomain,
      blindedEmailUniquenessHash: blindedEmailHash,
      verifiedAtUnixMs: nowUnixMs,
    });

    await this.nats.publish(
      'flare.campus.ring.unlocked',
      randomUUID(),
      { userId, campusDomain },
      nowUnixMs,
    );
    this.telemetry.increment('flare_campus_rings_unlocked_total');

    return {
      userId: updated.userId,
      campusDomain: updated.campusDomain,
      ringStatus: 'UNLOCKED',
    };
  }

  private recordFailedOtpAttempt(ticketKey: string, expiresAtUnixMs: number, nowUnixMs: number): void {
    const existing = this.failedOtpAttempts.get(ticketKey);
    if (existing) {
      existing.count += 1;
      return;
    }
    if (this.failedOtpAttempts.size >= MAX_TRACKED_CAMPUS_TICKETS) {
      for (const [key, state] of this.failedOtpAttempts) {
        if (state.expiresAtUnixMs < nowUnixMs) this.failedOtpAttempts.delete(key);
      }
      while (this.failedOtpAttempts.size >= MAX_TRACKED_CAMPUS_TICKETS) {
        const oldestKey = this.failedOtpAttempts.keys().next().value;
        if (oldestKey === undefined) break;
        this.failedOtpAttempts.delete(oldestKey);
      }
    }
    this.failedOtpAttempts.set(ticketKey, { count: 1, expiresAtUnixMs });
  }

  private computeBlindedEmailHash(normalizedEmail: string): string {
    return createHmac('sha256', Buffer.from(this.config.BLIND_HMAC_EPOCH_MASTER_KEY, 'hex'))
      .update(`campus-unique:v1:${normalizedEmail}`, 'utf8')
      .digest('hex');
  }

  private deriveDeterministicOtp(userId: string, email: string, expiresAtUnixMs: number): string {
    const digest = createHmac('sha256', Buffer.from(this.config.ATTESTATION_CHALLENGE_SECRET, 'hex'))
      .update(`campus-otp:v1:${userId}:${email}:${expiresAtUnixMs}`, 'utf8')
      .digest();
    const num = digest.readUInt32BE(0) % 1_000_000;
    return num.toString().padStart(6, '0');
  }

  private computeCampusTicketMac(
    userId: string,
    campusDomain: string,
    blindedEmailHash: string,
    otpCode: string,
    expiresAtUnixMs: number,
  ): string {
    return createHmac('sha256', Buffer.from(this.config.ATTESTATION_CHALLENGE_SECRET, 'hex'))
      .update(`campus-ticket:v1:${userId}:${campusDomain}:${blindedEmailHash}:${otpCode}:${expiresAtUnixMs}`, 'utf8')
      .digest('hex');
  }

  private signCampusTicket(
    userId: string,
    campusDomain: string,
    blindedEmailHash: string,
    otpCode: string,
    expiresAtUnixMs: number,
  ): string {
    const sig = this.computeCampusTicketMac(
      userId,
      campusDomain,
      blindedEmailHash,
      otpCode,
      expiresAtUnixMs,
    );
    return `${userId}:${campusDomain}:${blindedEmailHash}:${expiresAtUnixMs}:${sig}`;
  }
}
