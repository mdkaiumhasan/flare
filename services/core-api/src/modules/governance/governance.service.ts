import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  createHash,
  createHmac,
  createPublicKey,
  randomUUID,
  verify as cryptoVerify,
} from 'node:crypto';
import {
  NuclearApprovalStatus,
  StaffRole,
  type StaffRoleCode,
} from '@flare/proto';
import { constantTimeTokenEqual, verifyMerkleAuditChain } from '@flare/shared';
import type { CoreApiConfig } from '../../common/config.js';
import { NatsEventBusService } from '../../common/nats-bus.service.js';
import { TelemetryService } from '../../common/telemetry.js';
import { CORE_CONTROL_STORE, type CoreControlStore } from '../../store/core-store.interface.js';
import { CORE_API_CONFIG } from '../auth/auth.service.js';

const MAX_CONSUMED_STAFF_NONCES = 10_000;
const STAFF_SIG_MAX_SKEW_MS = 60_000;

const ROLE_NAME_BY_CODE: Readonly<Record<number, string>> = {
  [StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN]: 'FOUNDER_SOVEREIGN',
  [StaffRole.STAFF_ROLE_ALGO_SCIENTIST]: 'ALGO_SCIENTIST',
  [StaffRole.STAFF_ROLE_CITY_COMMANDER]: 'CITY_COMMANDER',
  [StaffRole.STAFF_ROLE_TRUST_SAFETY]: 'TRUST_SAFETY',
  [StaffRole.STAFF_ROLE_B2B_FINOPS]: 'B2B_FINOPS',
  [StaffRole.STAFF_ROLE_SRE_OPS]: 'SRE_OPS',
};

const ACTION_ALLOWED_ROLES: Readonly<Record<string, ReadonlySet<StaffRoleCode>>> = {
  UPDATE_HSGE_WEIGHTS: new Set([
    StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN,
    StaffRole.STAFF_ROLE_ALGO_SCIENTIST,
  ]),
  UNLOCK_METRO: new Set([
    StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN,
    StaffRole.STAFF_ROLE_CITY_COMMANDER,
  ]),
  ACTIVATE_KILL_SWITCH: new Set([
    StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN,
    StaffRole.STAFF_ROLE_SRE_OPS,
  ]),
  DRAIN_REGION_TRAFFIC: new Set([
    StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN,
    StaffRole.STAFF_ROLE_SRE_OPS,
  ]),
  GLOBAL_PUSH_IGNITION: new Set([
    StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN,
    StaffRole.STAFF_ROLE_CITY_COMMANDER,
  ]),
  BAN_HARDWARE_ENCLAVE: new Set([
    StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN,
    StaffRole.STAFF_ROLE_TRUST_SAFETY,
  ]),
};

/**
 * Recursively sorts object keys at every nesting depth for deterministic SHA-256 hashing.
 */
export function canonicalJsonStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const sortedKeys = Object.keys(obj).sort();
  const pairs = sortedKeys.map(
    (k) => `${JSON.stringify(k)}:${canonicalJsonStringify(obj[k])}`,
  );
  return `{${pairs.join(',')}}`;
}

@Injectable()
export class GovernanceService {
  private readonly consumedStaffNonces = new Map<string, number>();

  constructor(
    @Inject(CORE_CONTROL_STORE) private readonly store: CoreControlStore,
    @Inject(CORE_API_CONFIG) private readonly config: CoreApiConfig,
    private readonly nats: NatsEventBusService,
    private readonly telemetry: TelemetryService,
  ) {}

  /**
   * Supports both Ed25519 and Apple Secure Enclave / YubiKey ES256 (ECDSA P-256) staff hardware keys.
   */
  private verifyStaffSignature(
    publicKeyPem: string,
    canonicalMessage: string,
    signatureBase64Url: string,
  ): boolean {
    try {
      const pubKey = createPublicKey(publicKeyPem);
      const keyType = pubKey.asymmetricKeyType;
      const data = Buffer.from(canonicalMessage, 'utf8');
      const sig = Buffer.from(signatureBase64Url, 'base64url');
      if (keyType === 'ed25519') {
        return cryptoVerify(null, data, pubKey, sig);
      }
      if (keyType === 'ec' && pubKey.asymmetricKeyDetails?.namedCurve === 'prime256v1') {
        return cryptoVerify('sha256', data, pubKey, sig);
      }
      return false;
    } catch {
      return false;
    }
  }

  private assertFreshStaffNonce(
    staffId: string,
    nonce: string,
    signedAtUnixMs: number,
    nowUnixMs: number,
  ): void {
    if (Math.abs(nowUnixMs - signedAtUnixMs) > STAFF_SIG_MAX_SKEW_MS) {
      throw new UnauthorizedException('STAFF_SIGNATURE_TIMESTAMP_EXPIRED');
    }
    if (this.consumedStaffNonces.size >= MAX_CONSUMED_STAFF_NONCES) {
      for (const [k, exp] of this.consumedStaffNonces.entries()) {
        if (nowUnixMs > exp) this.consumedStaffNonces.delete(k);
      }
      while (this.consumedStaffNonces.size >= MAX_CONSUMED_STAFF_NONCES) {
        const first = this.consumedStaffNonces.keys().next().value;
        if (first === undefined) break;
        this.consumedStaffNonces.delete(first);
      }
    }
    const compositeKey = `${staffId}:${nonce}`;
    if (this.consumedStaffNonces.has(compositeKey)) {
      this.telemetry.increment('flare_staff_replay_attacks_blocked_total');
      throw new ConflictException('STAFF_SIGNATURE_REPLAY_DETECTED');
    }
    this.consumedStaffNonces.set(compositeKey, nowUnixMs + STAFF_SIG_MAX_SKEW_MS * 2);
  }

  private canonicalPayloadHash(payload: Record<string, unknown>): string {
    return createHash('sha256').update(canonicalJsonStringify(payload), 'utf8').digest('hex');
  }

  /**
   * Zero-Trust Staff Registration:
   * - Genesis principal (when count === 0) MUST present valid SOVEREIGN_BOOTSTRAP_SECRET HMAC and role === FOUNDER_SOVEREIGN.
   * - All subsequent staff principals MUST be cryptographically signed by an existing active FOUNDER_SOVEREIGN.
   */
  async registerStaffPrincipal(
    params: {
      staffId: string;
      handle: string;
      role: StaffRoleCode;
      passkeyPublicKeyPem: string;
      bootstrapTokenHmac?: string;
      authorizerStaffId?: string;
      nonce?: string;
      signedAtUnixMs?: number;
      authorizerPasskeySig?: string;
    },
    nowUnixMs = Date.now(),
  ) {
    if (!ROLE_NAME_BY_CODE[params.role]) {
      throw new BadRequestException('INVALID_STAFF_ROLE');
    }
    try {
      const parsedStaffKey = createPublicKey(params.passkeyPublicKeyPem);
      const validEd = parsedStaffKey.asymmetricKeyType === 'ed25519';
      const validP256 =
        parsedStaffKey.asymmetricKeyType === 'ec' &&
        parsedStaffKey.asymmetricKeyDetails?.namedCurve === 'prime256v1';
      if (!validEd && !validP256) {
        throw new BadRequestException('UNSUPPORTED_STAFF_PASSKEY_CURVE');
      }
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException('INVALID_STAFF_PASSKEY_PUBLIC_KEY_PEM');
    }

    const pubKeyHash = createHash('sha256')
      .update(params.passkeyPublicKeyPem.trim(), 'utf8')
      .digest('hex');
    const existingCount = await this.store.countStaffPrincipals();

    let auditActorId: string;
    if (existingCount === 0) {
      if (params.role !== StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN) {
        throw new ForbiddenException('GENESIS_PRINCIPAL_MUST_BE_FOUNDER_SOVEREIGN');
      }
      if (!params.bootstrapTokenHmac) {
        throw new UnauthorizedException('GENESIS_BOOTSTRAP_TOKEN_REQUIRED');
      }
      const expectedBootstrap = createHmac(
        'sha256',
        Buffer.from(this.config.SOVEREIGN_BOOTSTRAP_SECRET, 'hex'),
      )
        .update(`bootstrap-genesis:v1:${params.staffId}:${params.handle}:${pubKeyHash}`, 'utf8')
        .digest('hex');
      if (!constantTimeTokenEqual(expectedBootstrap, params.bootstrapTokenHmac)) {
        throw new UnauthorizedException('INVALID_GENESIS_BOOTSTRAP_TOKEN');
      }
      auditActorId = params.staffId;
    } else {
      if (
        !params.authorizerStaffId ||
        !params.nonce ||
        params.signedAtUnixMs === undefined ||
        !params.authorizerPasskeySig
      ) {
        throw new UnauthorizedException('FOUNDER_SOVEREIGN_AUTHORIZATION_REQUIRED');
      }
      const authorizer = await this.store.getStaffPrincipal(params.authorizerStaffId);
      if (!authorizer || !authorizer.isActive) {
        throw new UnauthorizedException('AUTHORIZER_STAFF_NOT_ACTIVE');
      }
      if (authorizer.role !== StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN) {
        throw new ForbiddenException('ONLY_FOUNDER_SOVEREIGN_MAY_APPOINT_STAFF');
      }

      const canonicalAuthMsg = `staff-appoint:v1:${params.staffId}:${params.handle}:${params.role}:${pubKeyHash}:${params.nonce}:${params.signedAtUnixMs}`;
      if (
        !this.verifyStaffSignature(
          authorizer.passkeyPublicKeyPem,
          canonicalAuthMsg,
          params.authorizerPasskeySig,
        )
      ) {
        throw new UnauthorizedException('AUTHORIZER_PASSKEY_SIGNATURE_INVALID');
      }
      this.assertFreshStaffNonce(authorizer.staffId, params.nonce, params.signedAtUnixMs, nowUnixMs);
      auditActorId = authorizer.staffId;
    }

    const created = await this.store.upsertStaffPrincipal({
      staffId: params.staffId,
      handle: params.handle,
      role: params.role,
      passkeyPublicKeyPem: params.passkeyPublicKeyPem,
      isActive: true,
      createdAtUnixMs: nowUnixMs,
    });

    await this.store.appendMerkleAuditRecord({
      timestampUnixMs: nowUnixMs,
      actorStaffId: auditActorId,
      staffRole: 'FOUNDER_SOVEREIGN',
      actionCode: 'REGISTER_STAFF_PRINCIPAL',
      targetScope: `staff:${params.staffId}:${ROLE_NAME_BY_CODE[params.role]}`,
      cosignerStaffId: '',
      payloadSha256: pubKeyHash,
    });

    return created;
  }

  async proposeNuclearDirective(
    params: {
      actionCode: string;
      targetScope: string;
      payload: Record<string, unknown>;
      initiatorStaffId: string;
      nonce: string;
      signedAtUnixMs: number;
      initiatorPasskeySig: string;
    },
    nowUnixMs = Date.now(),
  ) {
    const allowedRoles = ACTION_ALLOWED_ROLES[params.actionCode];
    if (!allowedRoles) {
      throw new BadRequestException(`UNKNOWN_NUCLEAR_ACTION:${params.actionCode}`);
    }

    const staff = await this.store.getStaffPrincipal(params.initiatorStaffId);
    if (!staff || !staff.isActive) {
      throw new UnauthorizedException('STAFF_PRINCIPAL_NOT_ACTIVE');
    }
    if (!allowedRoles.has(staff.role)) {
      throw new ForbiddenException('STAFF_ROLE_NOT_AUTHORIZED_FOR_ACTION');
    }

    const payloadSha256 = this.canonicalPayloadHash(params.payload);
    const canonicalMsg = `nuclear-propose:v1:${params.actionCode}:${params.targetScope}:${payloadSha256}:${params.nonce}:${params.signedAtUnixMs}`;
    if (!this.verifyStaffSignature(staff.passkeyPublicKeyPem, canonicalMsg, params.initiatorPasskeySig)) {
      throw new UnauthorizedException('INITIATOR_PASSKEY_SIGNATURE_INVALID');
    }
    this.assertFreshStaffNonce(staff.staffId, params.nonce, params.signedAtUnixMs, nowUnixMs);

    const directiveId = randomUUID();
    const expiresAtUnixMs = nowUnixMs + 300_000;

    const directive = await this.store.createNuclearDirective({
      directiveId,
      actionCode: params.actionCode,
      targetScope: params.targetScope,
      payloadJson: params.payload,
      payloadSha256,
      initiatorStaffId: staff.staffId,
      initiatorRole: staff.role,
      initiatorSig: params.initiatorPasskeySig,
      cosignerStaffId: null,
      cosignerRole: null,
      cosignerSig: null,
      status: NuclearApprovalStatus.NUCLEAR_APPROVAL_STATUS_PENDING_SECOND_KEY,
      expiresAtUnixMs,
      createdAtUnixMs: nowUnixMs,
      resolvedAtUnixMs: null,
    });

    await this.store.appendMerkleAuditRecord({
      timestampUnixMs: nowUnixMs,
      actorStaffId: staff.staffId,
      staffRole: ROLE_NAME_BY_CODE[staff.role] ?? 'UNKNOWN',
      actionCode: `PROPOSE_${params.actionCode}`,
      targetScope: params.targetScope,
      cosignerStaffId: '',
      payloadSha256,
    });

    this.telemetry.increment('flare_nuclear_proposals_total');
    return directive;
  }

  async cosignNuclearDirective(
    params: {
      directiveId: string;
      cosignerStaffId: string;
      nonce: string;
      signedAtUnixMs: number;
      cosignerPasskeySig: string;
    },
    nowUnixMs = Date.now(),
  ) {
    const directive = await this.store.getNuclearDirective(params.directiveId);
    if (!directive) {
      throw new NotFoundException('NUCLEAR_DIRECTIVE_NOT_FOUND');
    }
    if (directive.status !== NuclearApprovalStatus.NUCLEAR_APPROVAL_STATUS_PENDING_SECOND_KEY) {
      throw new ConflictException('NUCLEAR_DIRECTIVE_ALREADY_RESOLVED');
    }

    if (nowUnixMs > directive.expiresAtUnixMs) {
      await this.store.finalizeNuclearDirective({
        directiveId: directive.directiveId,
        status: NuclearApprovalStatus.NUCLEAR_APPROVAL_STATUS_EXPIRED,
        resolvedAtUnixMs: nowUnixMs,
      });
      throw new GoneException('NUCLEAR_DIRECTIVE_WINDOW_EXPIRED');
    }

    if (params.cosignerStaffId === directive.initiatorStaffId) {
      this.telemetry.increment('flare_self_cosign_violations_total');
      throw new ForbiddenException('TWO_KEY_VIOLATION_SELF_COSIGN_FORBIDDEN');
    }

    const cosigner = await this.store.getStaffPrincipal(params.cosignerStaffId);
    if (!cosigner || !cosigner.isActive) {
      throw new UnauthorizedException('COSIGNER_STAFF_NOT_ACTIVE');
    }

    const allowedRoles = ACTION_ALLOWED_ROLES[directive.actionCode];
    if (!allowedRoles?.has(cosigner.role)) {
      throw new ForbiddenException('COSIGNER_ROLE_NOT_AUTHORIZED_FOR_ACTION');
    }

    const canonicalCosignMsg = `nuclear-cosign:v1:${directive.directiveId}:${directive.actionCode}:${directive.targetScope}:${directive.payloadSha256}:${params.nonce}:${params.signedAtUnixMs}`;
    if (!this.verifyStaffSignature(cosigner.passkeyPublicKeyPem, canonicalCosignMsg, params.cosignerPasskeySig)) {
      throw new UnauthorizedException('COSIGNER_PASSKEY_SIGNATURE_INVALID');
    }
    this.assertFreshStaffNonce(cosigner.staffId, params.nonce, params.signedAtUnixMs, nowUnixMs);

    const executed = await this.store.finalizeNuclearDirective({
      directiveId: directive.directiveId,
      status: NuclearApprovalStatus.NUCLEAR_APPROVAL_STATUS_EXECUTED,
      cosignerStaffId: cosigner.staffId,
      cosignerRole: cosigner.role,
      cosignerSig: params.cosignerPasskeySig,
      resolvedAtUnixMs: nowUnixMs,
    });

    const auditRecord = await this.store.appendMerkleAuditRecord({
      timestampUnixMs: nowUnixMs,
      actorStaffId: directive.initiatorStaffId,
      staffRole: ROLE_NAME_BY_CODE[directive.initiatorRole] ?? 'UNKNOWN',
      actionCode: `EXECUTE_${directive.actionCode}`,
      targetScope: directive.targetScope,
      cosignerStaffId: cosigner.staffId,
      payloadSha256: directive.payloadSha256,
    });

    await this.nats.publish(
      'flare.governance.nuclear.executed',
      directive.directiveId,
      {
        directiveId: directive.directiveId,
        actionCode: directive.actionCode,
        targetScope: directive.targetScope,
        payload: directive.payloadJson,
        merkleSequence: auditRecord.sequence,
        merkleEntryHash: auditRecord.entryHash,
      },
      nowUnixMs,
    );

    this.telemetry.increment('flare_nuclear_executions_total');
    return {
      directive: executed,
      auditRecord,
    };
  }

  async rejectNuclearDirective(
    params: {
      directiveId: string;
      reviewerStaffId: string;
      reason: string;
      nonce: string;
      signedAtUnixMs: number;
      reviewerPasskeySig: string;
    },
    nowUnixMs = Date.now(),
  ) {
    const directive = await this.store.getNuclearDirective(params.directiveId);
    if (!directive) {
      throw new NotFoundException('NUCLEAR_DIRECTIVE_NOT_FOUND');
    }
    if (directive.status !== NuclearApprovalStatus.NUCLEAR_APPROVAL_STATUS_PENDING_SECOND_KEY) {
      throw new ConflictException('NUCLEAR_DIRECTIVE_ALREADY_RESOLVED');
    }
    if (nowUnixMs > directive.expiresAtUnixMs) {
      await this.store.finalizeNuclearDirective({
        directiveId: directive.directiveId,
        status: NuclearApprovalStatus.NUCLEAR_APPROVAL_STATUS_EXPIRED,
        resolvedAtUnixMs: nowUnixMs,
      });
      throw new GoneException('NUCLEAR_DIRECTIVE_WINDOW_EXPIRED');
    }

    const reviewer = await this.store.getStaffPrincipal(params.reviewerStaffId);
    if (!reviewer || !reviewer.isActive) {
      throw new UnauthorizedException('REVIEWER_STAFF_NOT_ACTIVE');
    }
    const allowedRoles = ACTION_ALLOWED_ROLES[directive.actionCode];
    if (!allowedRoles?.has(reviewer.role)) {
      throw new ForbiddenException('REVIEWER_ROLE_NOT_AUTHORIZED_FOR_ACTION');
    }

    const canonicalRejectMsg = `nuclear-reject:v1:${directive.directiveId}:${params.reason}:${params.nonce}:${params.signedAtUnixMs}`;
    if (!this.verifyStaffSignature(reviewer.passkeyPublicKeyPem, canonicalRejectMsg, params.reviewerPasskeySig)) {
      throw new UnauthorizedException('REVIEWER_PASSKEY_SIGNATURE_INVALID');
    }
    this.assertFreshStaffNonce(reviewer.staffId, params.nonce, params.signedAtUnixMs, nowUnixMs);

    const isDistinctReviewer = reviewer.staffId !== directive.initiatorStaffId;
    const rejected = await this.store.finalizeNuclearDirective({
      directiveId: directive.directiveId,
      status: NuclearApprovalStatus.NUCLEAR_APPROVAL_STATUS_REJECTED,
      cosignerStaffId: isDistinctReviewer ? reviewer.staffId : undefined,
      cosignerRole: isDistinctReviewer ? reviewer.role : undefined,
      cosignerSig: isDistinctReviewer ? params.reviewerPasskeySig : undefined,
      resolvedAtUnixMs: nowUnixMs,
    });

    const auditRecord = await this.store.appendMerkleAuditRecord({
      timestampUnixMs: nowUnixMs,
      actorStaffId: reviewer.staffId,
      staffRole: ROLE_NAME_BY_CODE[reviewer.role] ?? 'UNKNOWN',
      actionCode: `REJECT_${directive.actionCode}`,
      targetScope: directive.targetScope,
      cosignerStaffId: '',
      payloadSha256: createHash('sha256').update(canonicalRejectMsg, 'utf8').digest('hex'),
    });

    return {
      directive: rejected,
      auditRecord,
    };
  }

  async banHardwareEnclave(
    params: {
      actorStaffId: string;
      deviceEnclaveId: string;
      reason: string;
      nonce: string;
      signedAtUnixMs: number;
      staffPasskeySig: string;
    },
    nowUnixMs = Date.now(),
  ) {
    const staff = await this.store.getStaffPrincipal(params.actorStaffId);
    if (!staff || !staff.isActive) {
      throw new UnauthorizedException('STAFF_PRINCIPAL_NOT_ACTIVE');
    }
    const allowed = ACTION_ALLOWED_ROLES['BAN_HARDWARE_ENCLAVE'];
    if (!allowed?.has(staff.role)) {
      throw new ForbiddenException('ROLE_NOT_AUTHORIZED_FOR_ENCLAVE_BAN');
    }

    const canonicalMsg = `enclave-ban:v1:${params.deviceEnclaveId}:${params.reason}:${params.nonce}:${params.signedAtUnixMs}`;
    if (!this.verifyStaffSignature(staff.passkeyPublicKeyPem, canonicalMsg, params.staffPasskeySig)) {
      throw new UnauthorizedException('STAFF_PASSKEY_SIGNATURE_INVALID');
    }
    this.assertFreshStaffNonce(staff.staffId, params.nonce, params.signedAtUnixMs, nowUnixMs);

    await this.store.banHardwareEnclave(params.deviceEnclaveId, params.reason);
    const payloadHash = createHash('sha256').update(canonicalMsg, 'utf8').digest('hex');

    const auditRecord = await this.store.appendMerkleAuditRecord({
      timestampUnixMs: nowUnixMs,
      actorStaffId: staff.staffId,
      staffRole: ROLE_NAME_BY_CODE[staff.role] ?? 'UNKNOWN',
      actionCode: 'BAN_HARDWARE_ENCLAVE',
      targetScope: `enclave:${params.deviceEnclaveId}`,
      cosignerStaffId: '',
      payloadSha256: payloadHash,
    });

    await this.nats.publish(
      'flare.safety.enclave.banned',
      randomUUID(),
      { deviceEnclaveId: params.deviceEnclaveId, reason: params.reason },
      nowUnixMs,
    );

    return {
      deviceEnclaveId: params.deviceEnclaveId,
      banned: true,
      auditEntryHash: auditRecord.entryHash,
    };
  }

  /**
   * Public Zero-Leak Cryptographic Integrity Proof (exposes zero internal staff IDs or scopes).
   */
  async verifyPublicAuditIntegritySummary() {
    const chain = await this.store.getMerkleAuditChain();
    const verification = verifyMerkleAuditChain(chain);
    const headHash = chain.length > 0 ? chain[chain.length - 1]?.entryHash ?? null : null;
    return {
      valid: verification.valid,
      tamperedIndex: verification.tamperedIndex,
      entryCount: chain.length,
      headHash,
    };
  }

  /**
   * Authenticated Staff-Only Full Merkle Audit Explorer.
   */
  async getAuthenticatedAuditRecords(
    params: {
      staffId: string;
      nonce: string;
      signedAtUnixMs: number;
      staffPasskeySig: string;
    },
    nowUnixMs = Date.now(),
  ) {
    const staff = await this.store.getStaffPrincipal(params.staffId);
    if (!staff || !staff.isActive) {
      throw new UnauthorizedException('STAFF_PRINCIPAL_NOT_ACTIVE');
    }
    const msg = `audit-read:v1:${params.staffId}:${params.nonce}:${params.signedAtUnixMs}`;
    if (!this.verifyStaffSignature(staff.passkeyPublicKeyPem, msg, params.staffPasskeySig)) {
      throw new UnauthorizedException('STAFF_PASSKEY_SIGNATURE_INVALID');
    }
    this.assertFreshStaffNonce(staff.staffId, params.nonce, params.signedAtUnixMs, nowUnixMs);

    const chain = await this.store.getMerkleAuditChain();
    const verification = verifyMerkleAuditChain(chain);
    return {
      valid: verification.valid,
      tamperedIndex: verification.tamperedIndex,
      entryCount: chain.length,
      records: chain,
    };
  }
}
