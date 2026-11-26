import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { OrbitTier } from '@flare/proto';
import {
  GENESIS_AUDIT_HASH,
  computeMerkleAuditHash,
  computeUpdatedTrustAura,
  type MerkleAuditRecord,
} from '@flare/shared';
import type {
  AuthSessionEntity,
  CampusMembershipEntity,
  CoreControlStore,
  CryptoShreddingReceiptEntity,
  DeviceAttestationEntity,
  NuclearDirectiveEntity,
  OidcIdentityEntity,
  OrbitConnectionEntity,
  PasskeyCredentialEntity,
  PodEndgameCommitInput,
  PodEndgameCommitResult,
  PrivacyConsentEntity,
  StaffPrincipalEntity,
  UserEntity,
} from './core-store.interface.js';

@Injectable()
export class InMemoryCoreStore implements CoreControlStore {
  private readonly users = new Map<string, UserEntity>();
  private readonly oidcBySubjectHash = new Map<string, OidcIdentityEntity>();
  private readonly passkeys = new Map<string, PasskeyCredentialEntity>();
  private readonly devices = new Map<string, DeviceAttestationEntity>();
  private readonly sessionsByHash = new Map<string, AuthSessionEntity>();
  private readonly sessionsById = new Map<string, AuthSessionEntity>();
  private readonly campusByUser = new Map<string, CampusMembershipEntity>();
  private readonly campusByEmailHash = new Map<string, CampusMembershipEntity>();
  private readonly consentsByUser = new Map<string, PrivacyConsentEntity[]>();
  private readonly shredReceipts = new Map<string, CryptoShreddingReceiptEntity>();
  private readonly staff = new Map<string, StaffPrincipalEntity>();
  private readonly directives = new Map<string, NuclearDirectiveEntity>();
  private readonly merkleChain: MerkleAuditRecord[] = [];
  private readonly orbitConnections = new Map<string, OrbitConnectionEntity>();
  private readonly committedPods = new Set<string>();

  async createUser(user: UserEntity): Promise<UserEntity> {
    if (this.users.has(user.userId)) {
      throw new Error(`DUPLICATE_USER:${user.userId}`);
    }
    const frozen = Object.freeze({ ...user });
    this.users.set(user.userId, frozen);
    return frozen;
  }

  async getUserById(userId: string): Promise<UserEntity | null> {
    return this.users.get(userId) ?? null;
  }

  async markUserVerifiedAdult(userId: string, receiptHash: string): Promise<UserEntity> {
    const existing = this.users.get(userId);
    if (!existing || existing.isCryptoShredded) {
      throw new Error('USER_NOT_FOUND_OR_SHREDDED');
    }
    const updated: UserEntity = Object.freeze({
      ...existing,
      isVerifiedAdult: true,
      ageAssuranceReceiptHash: receiptHash,
    });
    this.users.set(userId, updated);
    return updated;
  }

  async assignUserCampusDomain(membership: CampusMembershipEntity): Promise<UserEntity> {
    const existingOwner = this.campusByEmailHash.get(membership.blindedEmailUniquenessHash);
    if (existingOwner && existingOwner.userId !== membership.userId) {
      throw new Error('CAMPUS_EMAIL_ALREADY_CLAIMED');
    }
    const user = this.users.get(membership.userId);
    if (!user || user.isCryptoShredded) {
      throw new Error('USER_NOT_FOUND_OR_SHREDDED');
    }
    const frozenMem = Object.freeze({ ...membership });
    this.campusByUser.set(membership.userId, frozenMem);
    this.campusByEmailHash.set(membership.blindedEmailUniquenessHash, frozenMem);

    const updatedUser: UserEntity = Object.freeze({
      ...user,
      campusDomain: membership.campusDomain,
    });
    this.users.set(user.userId, updatedUser);
    return updatedUser;
  }

  async findCampusByEmailHash(blindedHash: string): Promise<CampusMembershipEntity | null> {
    return this.campusByEmailHash.get(blindedHash) ?? null;
  }

  async findOidcIdentity(providerSubjectHash: string): Promise<OidcIdentityEntity | null> {
    return this.oidcBySubjectHash.get(providerSubjectHash) ?? null;
  }

  async linkOidcIdentity(identity: OidcIdentityEntity): Promise<void> {
    this.oidcBySubjectHash.set(identity.providerSubjectHash, Object.freeze({ ...identity }));
  }

  async savePasskey(cred: PasskeyCredentialEntity): Promise<void> {
    if (this.passkeys.has(cred.credentialId)) {
      throw new Error('CREDENTIAL_ALREADY_REGISTERED');
    }
    this.passkeys.set(cred.credentialId, Object.freeze({ ...cred }));
  }

  async getPasskeyById(credentialId: string): Promise<PasskeyCredentialEntity | null> {
    return this.passkeys.get(credentialId) ?? null;
  }

  async updatePasskeySignCount(
    credentialId: string,
    nextSignCount: number,
    usedAtUnixMs: number,
  ): Promise<boolean> {
    const existing = this.passkeys.get(credentialId);
    if (!existing) throw new Error('PASSKEY_NOT_FOUND');
    if (nextSignCount <= existing.signCount) {
      return false;
    }
    this.passkeys.set(
      credentialId,
      Object.freeze({
        ...existing,
        signCount: nextSignCount,
        lastUsedAtUnixMs: usedAtUnixMs,
      }),
    );
    return true;
  }

  async revokeAllUserPasskeys(userId: string): Promise<void> {
    for (const [id, cred] of this.passkeys.entries()) {
      if (cred.userId === userId && !cred.isRevoked) {
        this.passkeys.set(id, Object.freeze({ ...cred, isRevoked: true }));
      }
    }
  }

  async upsertDeviceAttestation(att: DeviceAttestationEntity): Promise<void> {
    const existing = this.devices.get(att.deviceEnclaveId);
    if (existing?.isHardwareBanned) {
      throw new Error('HARDWARE_ENCLAVE_BANNED');
    }
    if (existing?.userId && att.userId && existing.userId !== att.userId) {
      throw new Error('DEVICE_ENCLAVE_ALREADY_BOUND');
    }
    this.devices.set(att.deviceEnclaveId, Object.freeze({ ...att }));
  }

  async getDeviceAttestation(deviceEnclaveId: string): Promise<DeviceAttestationEntity | null> {
    return this.devices.get(deviceEnclaveId) ?? null;
  }

  async banHardwareEnclave(deviceEnclaveId: string, reason: string): Promise<void> {
    const existing = this.devices.get(deviceEnclaveId);
    if (!existing) {
      this.devices.set(
        deviceEnclaveId,
        Object.freeze({
          deviceEnclaveId,
          userId: null,
          platform: 'ios_app_attest',
          enclavePublicKeyPem: '',
          assertionCounter: 0,
          isHardwareBanned: true,
          banReason: reason,
          verifiedAtUnixMs: Date.now(),
        }),
      );
    } else {
      this.devices.set(
        deviceEnclaveId,
        Object.freeze({
          ...existing,
          isHardwareBanned: true,
          banReason: reason,
        }),
      );
      if (existing.userId) {
        await this.revokeAllUserSessions(existing.userId);
      }
    }

    for (const [id, sess] of this.sessionsById.entries()) {
      if (sess.deviceEnclaveId === deviceEnclaveId && !sess.isRevoked) {
        const updated = Object.freeze({ ...sess, isRevoked: true });
        this.sessionsById.set(id, updated);
        this.sessionsByHash.set(sess.refreshTokenSha256, updated);
      }
    }
  }

  async createSession(session: AuthSessionEntity): Promise<void> {
    const frozen = Object.freeze({ ...session });
    this.sessionsById.set(session.sessionId, frozen);
    this.sessionsByHash.set(session.refreshTokenSha256, frozen);
  }

  async getSessionById(sessionId: string): Promise<AuthSessionEntity | null> {
    return this.sessionsById.get(sessionId) ?? null;
  }

  async getSessionByRefreshHash(refreshTokenSha256: string): Promise<AuthSessionEntity | null> {
    return this.sessionsByHash.get(refreshTokenSha256) ?? null;
  }

  async markSessionRotated(sessionId: string): Promise<boolean> {
    const existing = this.sessionsById.get(sessionId);
    if (!existing || existing.isRotated || existing.isRevoked) return false;
    const updated = Object.freeze({ ...existing, isRotated: true });
    this.sessionsById.set(sessionId, updated);
    this.sessionsByHash.set(existing.refreshTokenSha256, updated);
    return true;
  }

  async revokeSessionFamily(familyId: string): Promise<readonly string[]> {
    const revokedIds: string[] = [];
    for (const [id, sess] of this.sessionsById.entries()) {
      if (sess.familyId === familyId) {
        if (!sess.isRevoked) revokedIds.push(id);
        const updated = Object.freeze({ ...sess, isRevoked: true });
        this.sessionsById.set(id, updated);
        this.sessionsByHash.set(sess.refreshTokenSha256, updated);
      }
    }
    return revokedIds;
  }

  async revokeAllUserSessions(userId: string): Promise<readonly string[]> {
    const revokedIds: string[] = [];
    for (const [id, sess] of this.sessionsById.entries()) {
      if (sess.userId === userId) {
        if (!sess.isRevoked) revokedIds.push(id);
        const updated = Object.freeze({ ...sess, isRevoked: true });
        this.sessionsById.set(id, updated);
        this.sessionsByHash.set(sess.refreshTokenSha256, updated);
      }
    }
    return revokedIds;
  }

  async recordPrivacyConsent(consent: PrivacyConsentEntity): Promise<PrivacyConsentEntity> {
    const frozen = Object.freeze({ ...consent });
    const list = this.consentsByUser.get(consent.userId) ?? [];
    list.push(frozen);
    this.consentsByUser.set(consent.userId, list);
    return frozen;
  }

  async listPrivacyConsents(userId: string): Promise<readonly PrivacyConsentEntity[]> {
    return [...(this.consentsByUser.get(userId) ?? [])];
  }

  async executeCryptoShred(
    receipt: CryptoShreddingReceiptEntity,
  ): Promise<CryptoShreddingReceiptEntity> {
    const user = this.users.get(receipt.userId);
    if (!user) throw new Error('USER_NOT_FOUND');

    const tombstoned: UserEntity = Object.freeze({
      ...user,
      displayName: '[SHREDDED]',
      campusDomain: null,
      ageAssuranceReceiptHash: null,
      wrappedUserMasterDek: 'SHREDDED_ZEROED_KEY_00000000000000000000000000000000',
      isCryptoShredded: true,
      shreddedAtUnixMs: receipt.executedAtUnixMs,
    });
    this.users.set(user.userId, tombstoned);

    for (const [hash, oidc] of this.oidcBySubjectHash.entries()) {
      if (oidc.userId === user.userId) {
        this.oidcBySubjectHash.delete(hash);
      }
    }

    const campus = this.campusByUser.get(user.userId);
    if (campus) {
      this.campusByEmailHash.delete(campus.blindedEmailUniquenessHash);
      this.campusByUser.delete(user.userId);
    }
    this.consentsByUser.delete(user.userId);
    for (const [pairKey, conn] of this.orbitConnections.entries()) {
      if (conn.userAId === user.userId || conn.userBId === user.userId) {
        this.orbitConnections.delete(pairKey);
      }
    }
    await this.revokeAllUserPasskeys(user.userId);
    await this.revokeAllUserSessions(user.userId);

    const frozenReceipt = Object.freeze({ ...receipt });
    this.shredReceipts.set(user.userId, frozenReceipt);
    return frozenReceipt;
  }

  async getCryptoShredReceipt(userId: string): Promise<CryptoShreddingReceiptEntity | null> {
    return this.shredReceipts.get(userId) ?? null;
  }

  async countStaffPrincipals(): Promise<number> {
    return this.staff.size;
  }

  async upsertStaffPrincipal(staff: StaffPrincipalEntity): Promise<StaffPrincipalEntity> {
    const frozen = Object.freeze({ ...staff });
    this.staff.set(staff.staffId, frozen);
    return frozen;
  }

  async getStaffPrincipal(staffId: string): Promise<StaffPrincipalEntity | null> {
    return this.staff.get(staffId) ?? null;
  }

  async createNuclearDirective(directive: NuclearDirectiveEntity): Promise<NuclearDirectiveEntity> {
    const frozen = Object.freeze({ ...directive });
    this.directives.set(directive.directiveId, frozen);
    return frozen;
  }

  async getNuclearDirective(directiveId: string): Promise<NuclearDirectiveEntity | null> {
    return this.directives.get(directiveId) ?? null;
  }

  async finalizeNuclearDirective(params: {
    directiveId: string;
    status: NuclearDirectiveEntity['status'];
    cosignerStaffId?: string;
    cosignerRole?: NuclearDirectiveEntity['initiatorRole'];
    cosignerSig?: string;
    resolvedAtUnixMs: number;
  }): Promise<NuclearDirectiveEntity> {
    const cur = this.directives.get(params.directiveId);
    if (!cur) throw new Error('DIRECTIVE_NOT_FOUND');
    if (cur.status !== 1) throw new Error('DIRECTIVE_ALREADY_RESOLVED');
    if (params.cosignerStaffId && params.cosignerStaffId === cur.initiatorStaffId) {
      throw new Error('SELF_COSIGN_FORBIDDEN');
    }
    const updated: NuclearDirectiveEntity = Object.freeze({
      ...cur,
      status: params.status,
      cosignerStaffId: params.cosignerStaffId ?? cur.cosignerStaffId,
      cosignerRole: params.cosignerRole ?? cur.cosignerRole,
      cosignerSig: params.cosignerSig ?? cur.cosignerSig,
      resolvedAtUnixMs: params.resolvedAtUnixMs,
    });
    this.directives.set(params.directiveId, updated);
    return updated;
  }

  async appendMerkleAuditRecord(
    record: Omit<MerkleAuditRecord, 'sequence' | 'prevHash' | 'entryHash'>,
  ): Promise<MerkleAuditRecord> {
    const sequence = this.merkleChain.length + 1;
    const prevHash =
      this.merkleChain.length === 0
        ? GENESIS_AUDIT_HASH
        : (this.merkleChain[this.merkleChain.length - 1]?.entryHash ?? GENESIS_AUDIT_HASH);

    const base = {
      ...record,
      sequence,
      prevHash,
    };
    const entryHash = computeMerkleAuditHash(base);
    const finalized: MerkleAuditRecord = Object.freeze({
      ...base,
      entryHash,
    });
    this.merkleChain.push(finalized);
    return finalized;
  }

  async getMerkleAuditChain(): Promise<readonly MerkleAuditRecord[]> {
    return [...this.merkleChain];
  }

  async commitPodEndgame(input: PodEndgameCommitInput): Promise<PodEndgameCommitResult> {
    if (this.committedPods.has(input.podId)) {
      return {
        podId: input.podId,
        alreadyCommitted: true,
        createdOrUpdatedSparks: [],
        updatedUsers: [],
      };
    }
    this.committedPods.add(input.podId);

    const updatedUsers: {
      readonly userId: string;
      readonly nextTrustAura: number;
      readonly routeToMirrorQuarantine: boolean;
    }[] = [];

    const seenParticipantIds = new Set<string>();
    const sortedDeltas = [...input.participantDeltas]
      .filter((d) => {
        if (!d.userId || seenParticipantIds.has(d.userId)) return false;
        seenParticipantIds.add(d.userId);
        return true;
      })
      .sort((a, b) => a.userId.localeCompare(b.userId));

    for (const delta of sortedDeltas) {
      const existing = this.users.get(delta.userId);
      if (!existing || existing.isCryptoShredded) continue;

      const auraRes = computeUpdatedTrustAura({
        currentAura: existing.trustAura,
        mutualResonatesEarned: input.isPhantomMirrorPod ? 0 : delta.mutualResonatesCount,
        participatedInQuorumLock: input.isPhantomMirrorPod ? false : delta.participatedQuorum,
        verifiedIrlShowUp: false,
        toxicityFlagsTriggered: delta.toxicityFlagsCount,
        irlNoShowFlake: false,
      });

      const nextUser: UserEntity = Object.freeze({
        ...existing,
        trustAura: auraRes.nextAura,
        resonatePodsSeen: existing.resonatePodsSeen + Math.max(0, delta.podsParticipatedInc),
        resonateCastCount: existing.resonateCastCount + Math.max(0, delta.resonatesCastCount),
      });
      this.users.set(existing.userId, nextUser);
      updatedUsers.push({
        userId: existing.userId,
        nextTrustAura: auraRes.nextAura,
        routeToMirrorQuarantine: auraRes.routeToMirrorQuarantine,
      });
    }

    const createdOrUpdatedSparks: OrbitConnectionEntity[] = [];
    if (!input.isPhantomMirrorPod) {
      for (const pair of input.mutualSparkPairs) {
        if (!pair.userAId || !pair.userBId || pair.userAId === pair.userBId) continue;
        const [uA, uB] =
          pair.userAId < pair.userBId ? [pair.userAId, pair.userBId] : [pair.userBId, pair.userAId];
        const uAEntity = this.users.get(uA);
        const uBEntity = this.users.get(uB);
        if (!uAEntity || uAEntity.isCryptoShredded || !uBEntity || uBEntity.isCryptoShredded) {
          continue;
        }
        const pairKey = `${uA}:${uB}`;
        const prev = this.orbitConnections.get(pairKey);
        if (prev) {
          const nextCount = prev.mutualResonateCount + 1;
          const promotedTier =
            prev.orbitTier === OrbitTier.ORBIT_TIER_SPARK_PENDING && nextCount >= 2
              ? OrbitTier.ORBIT_TIER_OUTER_ORBIT
              : prev.orbitTier;
          const updatedConn: OrbitConnectionEntity = Object.freeze({
            ...prev,
            orbitTier: promotedTier,
            mutualResonateCount: nextCount,
            updatedAtUnixMs: input.committedAtUnixMs,
          });
          this.orbitConnections.set(pairKey, updatedConn);
          createdOrUpdatedSparks.push(updatedConn);
        } else {
          const createdConn: OrbitConnectionEntity = Object.freeze({
            connectionId: randomUUID(),
            userAId: uA,
            userBId: uB,
            orbitTier: OrbitTier.ORBIT_TIER_SPARK_PENDING,
            originPodId: input.podId,
            mutualResonateCount: 1,
            createdAtUnixMs: input.committedAtUnixMs,
            updatedAtUnixMs: input.committedAtUnixMs,
          });
          this.orbitConnections.set(pairKey, createdConn);
          createdOrUpdatedSparks.push(createdConn);
        }
      }
    }

    return {
      podId: input.podId,
      alreadyCommitted: false,
      createdOrUpdatedSparks,
      updatedUsers,
    };
  }

  async listUserOrbitConnections(userId: string): Promise<readonly OrbitConnectionEntity[]> {
    const out: OrbitConnectionEntity[] = [];
    for (const conn of this.orbitConnections.values()) {
      if (conn.userAId === userId || conn.userBId === userId) {
        out.push(conn);
      }
    }
    return out;
  }
}
