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
import { createHash, createPublicKey, randomUUID, verify as cryptoVerify } from 'node:crypto';
import {
  NuclearApprovalStatus,
  StaffRole,
  type StaffRoleCode,
} from '@flare/proto';
import { verifyMerkleAuditChain } from '@flare/shared';
import { NatsEventBusService } from '../../common/nats-bus.service.js';
import { TelemetryService } from '../../common/telemetry.js';
import { CORE_CONTROL_STORE, type CoreControlStore } from '../../store/core-store.interface.js';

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

@Injectable()
export class GovernanceService {
  constructor(
    @Inject(CORE_CONTROL_STORE) private readonly store: CoreControlStore,
    private readonly nats: NatsEventBusService,
    private readonly telemetry: TelemetryService,
  ) {}

  async registerStaffPrincipal(
    params: {
      staffId: string;
      handle: string;
      role: StaffRoleCode;
      passkeyPublicKeyPem: string;
    },
    nowUnixMs = Date.now(),
  ) {
    if (!ROLE_NAME_BY_CODE[params.role]) {
      throw new BadRequestException('INVALID_STAFF_ROLE');
    }
    return this.store.upsertStaffPrincipal({
      staffId: params.staffId,
      handle: params.handle,
      role: params.role,
      passkeyPublicKeyPem: params.passkeyPublicKeyPem,
      isActive: true,
      createdAtUnixMs: nowUnixMs,
    });
  }

  private verifyStaffSignature(
    publicKeyPem: string,
    canonicalMessage: string,
    signatureBase64Url: string,
  ): boolean {
    try {
      const pubKey = createPublicKey(publicKeyPem);
      return cryptoVerify(
        null,
        Buffer.from(canonicalMessage, 'utf8'),
        pubKey,
        Buffer.from(signatureBase64Url, 'base64url'),
      );
    } catch {
      return false;
    }
  }

  private canonicalPayloadHash(payload: Record<string, unknown>): string {
    const sortedKeys = Object.keys(payload).sort();
    const normalized: Record<string, unknown> = {};
    for (const k of sortedKeys) {
      normalized[k] = payload[k];
    }
    return createHash('sha256').update(JSON.stringify(normalized), 'utf8').digest('hex');
  }

  /**
   * Step 1 of Two-Key Nuclear Protocol:
   * Initiator signs proposal with hardware Passkey. Action NEVER executes with 1 key;
   * enters PENDING_SECOND_KEY for a strict 5-minute window.
   */
  async proposeNuclearDirective(
    params: {
      actionCode: string;
      targetScope: string;
      payload: Record<string, unknown>;
      initiatorStaffId: string;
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
    const canonicalMsg = `nuclear-propose:v1:${params.actionCode}:${params.targetScope}:${payloadSha256}`;
    if (!this.verifyStaffSignature(staff.passkeyPublicKeyPem, canonicalMsg, params.initiatorPasskeySig)) {
      throw new UnauthorizedException('INITIATOR_PASSKEY_SIGNATURE_INVALID');
    }

    const directiveId = randomUUID();
    const expiresAtUnixMs = nowUnixMs + 300_000; // Strict 5-minute window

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

  /**
   * Step 2 of Two-Key Nuclear Protocol:
   * Distinct second authorized senior staff member cosigns with their hardware Passkey.
   */
  async cosignNuclearDirective(
    params: {
      directiveId: string;
      cosignerStaffId: string;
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

    const canonicalCosignMsg = `nuclear-cosign:v1:${directive.directiveId}:${directive.actionCode}:${directive.targetScope}:${directive.payloadSha256}`;
    if (!this.verifyStaffSignature(cosigner.passkeyPublicKeyPem, canonicalCosignMsg, params.cosignerPasskeySig)) {
      throw new UnauthorizedException('COSIGNER_PASSKEY_SIGNATURE_INVALID');
    }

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

    const reviewer = await this.store.getStaffPrincipal(params.reviewerStaffId);
    if (!reviewer || !reviewer.isActive) {
      throw new UnauthorizedException('REVIEWER_STAFF_NOT_ACTIVE');
    }
    const allowedRoles = ACTION_ALLOWED_ROLES[directive.actionCode];
    if (!allowedRoles?.has(reviewer.role)) {
      throw new ForbiddenException('REVIEWER_ROLE_NOT_AUTHORIZED_FOR_ACTION');
    }

    const canonicalRejectMsg = `nuclear-reject:v1:${directive.directiveId}:${params.reason}`;
    if (!this.verifyStaffSignature(reviewer.passkeyPublicKeyPem, canonicalRejectMsg, params.reviewerPasskeySig)) {
      throw new UnauthorizedException('REVIEWER_PASSKEY_SIGNATURE_INVALID');
    }

    const rejected = await this.store.finalizeNuclearDirective({
      directiveId: directive.directiveId,
      status: NuclearApprovalStatus.NUCLEAR_APPROVAL_STATUS_REJECTED,
      cosignerStaffId: reviewer.staffId !== directive.initiatorStaffId ? reviewer.staffId : undefined,
      cosignerRole: reviewer.role,
      cosignerSig: params.reviewerPasskeySig,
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

  /**
   * Tactical Trust & Safety Enclave Ban Hammer:
   * Cryptographically signed by TRUST_SAFETY or FOUNDER_SOVEREIGN; revokes sessions & blocks device hardware ID.
   */
  async banHardwareEnclave(
    params: {
      actorStaffId: string;
      deviceEnclaveId: string;
      reason: string;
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

    const canonicalMsg = `enclave-ban:v1:${params.deviceEnclaveId}:${params.reason}`;
    if (!this.verifyStaffSignature(staff.passkeyPublicKeyPem, canonicalMsg, params.staffPasskeySig)) {
      throw new UnauthorizedException('STAFF_PASSKEY_SIGNATURE_INVALID');
    }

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

  async verifyFullAuditLedger() {
    const chain = await this.store.getMerkleAuditChain();
    const verification = verifyMerkleAuditChain(chain);
    const headHash = chain.length > 0 ? chain[chain.length - 1]?.entryHash ?? null : null;
    return {
      valid: verification.valid,
      tamperedIndex: verification.tamperedIndex,
      entryCount: chain.length,
      headHash,
      records: chain,
    };
  }
}
