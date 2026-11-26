import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { OrbitTier } from '@flare/proto';
import {
  DEFAULT_NORTH_AMERICA_SAFE_HAVENS,
  DUNBAR_INNER_ORBIT_MAX,
  DUNBAR_OUTER_ORBIT_MAX,
  GENESIS_AUDIT_HASH,
  computeMerkleAuditHash,
  computeUpdatedTrustAura,
  type MerkleAuditRecord,
  type SafeHavenVenueRecord,
} from '@flare/shared';
import type {
  AuthSessionEntity,
  CampusMembershipEntity,
  CoreControlStore,
  CryptoShreddingReceiptEntity,
  DeviceAttestationEntity,
  GuardianCheckinSessionEntity,
  InnerOrbitNominationResult,
  NuclearDirectiveEntity,
  OidcIdentityEntity,
  OrbitConnectionEntity,
  PasskeyCredentialEntity,
  PodEndgameCommitInput,
  PodEndgameCommitResult,
  PrivacyConsentEntity,
  SafeHavenArrivalResult,
  StaffPrincipalEntity,
  UserEntity,
} from './core-store.interface.js';

interface InMemoryArrivalState {
  readonly meetupKey: string;
  readonly userAId: string;
  readonly userBId: string;
  readonly venueId: string;
  userAAttestedUnixMs: number | null;
  userBAttestedUnixMs: number | null;
  completedUnixMs: number | null;
}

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
  private readonly safeHavenVenues = new Map<string, SafeHavenVenueRecord>();
  private readonly guardianSessions = new Map<string, GuardianCheckinSessionEntity>();
  private readonly safeHavenArrivals = new Map<string, InMemoryArrivalState>();

  constructor() {
    for (const seed of DEFAULT_NORTH_AMERICA_SAFE_HAVENS) {
      this.safeHavenVenues.set(seed.venueId, Object.freeze({ ...seed }));
    }
  }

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
    for (const [gid, gs] of this.guardianSessions.entries()) {
      if (gs.userId === user.userId) {
        this.guardianSessions.delete(gid);
      } else if (gs.guardianUserIds.includes(user.userId)) {
        const filtered = gs.guardianUserIds.filter((id) => id !== user.userId);
        this.guardianSessions.set(gid, Object.freeze({ ...gs, guardianUserIds: filtered }));
      }
    }
    for (const [mKey, arr] of this.safeHavenArrivals.entries()) {
      if (arr.userAId === user.userId || arr.userBId === user.userId) {
        this.safeHavenArrivals.delete(mKey);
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

  private countUserTier(userId: string, tier: OrbitConnectionEntity['orbitTier']): number {
    let cnt = 0;
    for (const conn of this.orbitConnections.values()) {
      if ((conn.userAId === userId || conn.userBId === userId) && conn.orbitTier === tier) {
        cnt += 1;
      }
    }
    return cnt;
  }

  async nominateInnerOrbit(
    callerUserId: string,
    peerUserId: string,
    nowUnixMs: number,
  ): Promise<InnerOrbitNominationResult> {
    if (!callerUserId || !peerUserId || callerUserId === peerUserId) {
      throw new Error('ORBIT_SELF_CONNECTION_FORBIDDEN');
    }
    const [uA, uB] = callerUserId < peerUserId ? [callerUserId, peerUserId] : [peerUserId, callerUserId];
    const pairKey = `${uA}:${uB}`;
    let conn = this.orbitConnections.get(pairKey);
    if (!conn) {
      if (this.countUserTier(callerUserId, OrbitTier.ORBIT_TIER_OUTER_ORBIT) >= DUNBAR_OUTER_ORBIT_MAX) {
        throw new Error('DUNBAR_OUTER_ORBIT_CAP_REACHED');
      }
      conn = Object.freeze({
        connectionId: randomUUID(),
        userAId: uA,
        userBId: uB,
        orbitTier: OrbitTier.ORBIT_TIER_OUTER_ORBIT,
        originPodId: 'orbit_init',
        mutualResonateCount: 1,
        createdAtUnixMs: nowUnixMs,
        updatedAtUnixMs: nowUnixMs,
        innerNominatedByA: false,
        innerNominatedByB: false,
        verifiedIrlMeetups: 0,
        lastIrlMeetupAtUnixMs: null,
      });
      this.orbitConnections.set(pairKey, conn);
    }
    const callerIsA = callerUserId === uA;

    if (conn.orbitTier === OrbitTier.ORBIT_TIER_INNER_ORBIT) {
      return {
        connectionId: conn.connectionId,
        orbitTier: conn.orbitTier,
        promotedToInnerOrbit: true,
        awaitingMutualConsent: false,
      };
    }

    if (this.countUserTier(callerUserId, OrbitTier.ORBIT_TIER_INNER_ORBIT) >= DUNBAR_INNER_ORBIT_MAX) {
      throw new Error('DUNBAR_INNER_ORBIT_CAP_REACHED');
    }

    const nextNomA = callerIsA ? true : Boolean(conn.innerNominatedByA);
    const nextNomB = callerIsA ? Boolean(conn.innerNominatedByB) : true;
    const bothNominated = nextNomA && nextNomB;
    const peerHasRoom =
      this.countUserTier(peerUserId, OrbitTier.ORBIT_TIER_INNER_ORBIT) < DUNBAR_INNER_ORBIT_MAX;

    if (bothNominated && peerHasRoom) {
      const promoted: OrbitConnectionEntity = Object.freeze({
        ...conn,
        orbitTier: OrbitTier.ORBIT_TIER_INNER_ORBIT,
        innerNominatedByA: true,
        innerNominatedByB: true,
        updatedAtUnixMs: nowUnixMs,
      });
      this.orbitConnections.set(pairKey, promoted);
      return {
        connectionId: promoted.connectionId,
        orbitTier: promoted.orbitTier,
        promotedToInnerOrbit: true,
        awaitingMutualConsent: false,
      };
    }

    // Store caller's private nomination WITHOUT revealing whether peer has nominated or hit cap!
    const updated: OrbitConnectionEntity = Object.freeze({
      ...conn,
      innerNominatedByA: nextNomA,
      innerNominatedByB: nextNomB,
      updatedAtUnixMs: nowUnixMs,
    });
    this.orbitConnections.set(pairKey, updated);
    return {
      connectionId: updated.connectionId,
      orbitTier: updated.orbitTier,
      promotedToInnerOrbit: false,
      awaitingMutualConsent: true,
    };
  }

  async demoteOrRemoveOrbitConnection(
    callerUserId: string,
    peerUserId: string,
    mode: 'DEMOTE_TO_OUTER' | 'REMOVE',
    nowUnixMs: number,
  ): Promise<boolean> {
    if (!callerUserId || !peerUserId || callerUserId === peerUserId) return false;
    const [uA, uB] = callerUserId < peerUserId ? [callerUserId, peerUserId] : [peerUserId, callerUserId];
    const pairKey = `${uA}:${uB}`;
    const conn = this.orbitConnections.get(pairKey);
    if (!conn) return false;

    if (mode === 'REMOVE') {
      this.orbitConnections.delete(pairKey);
      return true;
    }

    const outerRoom = this.countUserTier(callerUserId, OrbitTier.ORBIT_TIER_OUTER_ORBIT) < DUNBAR_OUTER_ORBIT_MAX;
    const nextTier = outerRoom ? OrbitTier.ORBIT_TIER_OUTER_ORBIT : OrbitTier.ORBIT_TIER_SPARK_PENDING;
    this.orbitConnections.set(
      pairKey,
      Object.freeze({
        ...conn,
        orbitTier: nextTier,
        innerNominatedByA: false,
        innerNominatedByB: false,
        updatedAtUnixMs: nowUnixMs,
      }),
    );
    return true;
  }

  async upsertSafeHavenVenue(venue: SafeHavenVenueRecord): Promise<SafeHavenVenueRecord> {
    const frozen = Object.freeze({ ...venue });
    this.safeHavenVenues.set(venue.venueId, frozen);
    return frozen;
  }

  async listSafeHavenVenues(metroCode?: string): Promise<readonly SafeHavenVenueRecord[]> {
    const clean = metroCode?.trim().toLowerCase();
    const out: SafeHavenVenueRecord[] = [];
    for (const v of this.safeHavenVenues.values()) {
      if (!v.staffVerifiedSafe) continue;
      if (!clean || v.metroCode === clean) {
        out.push(v);
      }
    }
    return out;
  }

  async getSafeHavenVenueById(venueId: string): Promise<SafeHavenVenueRecord | null> {
    return this.safeHavenVenues.get(venueId) ?? null;
  }

  async recordSafeHavenArrival(params: {
    meetupKey: string;
    callerUserId: string;
    peerUserId: string;
    venueId: string;
    nowUnixMs: number;
  }): Promise<SafeHavenArrivalResult> {
    const [uA, uB] =
      params.callerUserId < params.peerUserId
        ? [params.callerUserId, params.peerUserId]
        : [params.peerUserId, params.callerUserId];
    const pairKey = `${uA}:${uB}`;
    let conn = this.orbitConnections.get(pairKey);
    if (!conn) {
      if (this.countUserTier(params.callerUserId, OrbitTier.ORBIT_TIER_OUTER_ORBIT) >= DUNBAR_OUTER_ORBIT_MAX) {
        throw new Error('DUNBAR_OUTER_ORBIT_CAP_REACHED');
      }
      conn = Object.freeze({
        connectionId: randomUUID(),
        userAId: uA,
        userBId: uB,
        orbitTier: OrbitTier.ORBIT_TIER_OUTER_ORBIT,
        originPodId: 'orbit_init',
        mutualResonateCount: 1,
        createdAtUnixMs: params.nowUnixMs,
        updatedAtUnixMs: params.nowUnixMs,
        innerNominatedByA: false,
        innerNominatedByB: false,
        verifiedIrlMeetups: 0,
        lastIrlMeetupAtUnixMs: null,
      });
      this.orbitConnections.set(pairKey, conn);
    }

    let state = this.safeHavenArrivals.get(params.meetupKey);
    if (!state) {
      state = {
        meetupKey: params.meetupKey,
        userAId: uA,
        userBId: uB,
        venueId: params.venueId,
        userAAttestedUnixMs: null,
        userBAttestedUnixMs: null,
        completedUnixMs: null,
      };
      this.safeHavenArrivals.set(params.meetupKey, state);
    } else if (state.userAId !== uA || state.userBId !== uB || state.venueId !== params.venueId) {
      throw new Error('MEETUP_KEY_CONFLICT');
    }

    if (params.callerUserId === uA) {
      state.userAAttestedUnixMs = state.userAAttestedUnixMs ?? params.nowUnixMs;
    } else {
      state.userBAttestedUnixMs = state.userBAttestedUnixMs ?? params.nowUnixMs;
    }

    const updatedAura: Record<string, number> = {};
    let promoted = false;
    if (state.userAAttestedUnixMs !== null && state.userBAttestedUnixMs !== null && state.completedUnixMs === null) {
      state.completedUnixMs = params.nowUnixMs;
      const nextTier =
        conn.orbitTier === OrbitTier.ORBIT_TIER_SPARK_PENDING
          ? OrbitTier.ORBIT_TIER_OUTER_ORBIT
          : conn.orbitTier;
      promoted = nextTier !== conn.orbitTier;
      this.orbitConnections.set(
        pairKey,
        Object.freeze({
          ...conn,
          orbitTier: nextTier,
          verifiedIrlMeetups: (conn.verifiedIrlMeetups ?? 0) + 1,
          updatedAtUnixMs: params.nowUnixMs,
        }),
      );

      for (const uid of [uA, uB]) {
        const usr = this.users.get(uid);
        if (usr && !usr.isCryptoShredded) {
          const auraRes = computeUpdatedTrustAura({
            currentAura: usr.trustAura,
            mutualResonatesEarned: 0,
            participatedInQuorumLock: false,
            verifiedIrlShowUp: true,
            toxicityFlagsTriggered: 0,
            irlNoShowFlake: false,
          });
          this.users.set(uid, Object.freeze({ ...usr, trustAura: auraRes.nextAura }));
          updatedAura[uid] = auraRes.nextAura;
        }
      }
    }

    return {
      meetupKey: params.meetupKey,
      bothArrived: state.completedUnixMs !== null,
      promotedToOuterOrbit: promoted,
      updatedTrustAuraByUser: updatedAura,
    };
  }

  async createGuardianSession(
    session: GuardianCheckinSessionEntity,
  ): Promise<GuardianCheckinSessionEntity> {
    const frozen = Object.freeze({
      ...session,
      guardianUserIds: Object.freeze([...session.guardianUserIds]),
    });
    this.guardianSessions.set(session.guardianSessionId, frozen);
    return frozen;
  }

  async getGuardianSession(guardianSessionId: string): Promise<GuardianCheckinSessionEntity | null> {
    return this.guardianSessions.get(guardianSessionId) ?? null;
  }

  async checkinGuardianSession(
    guardianSessionId: string,
    userId: string,
    nowUnixMs: number,
  ): Promise<GuardianCheckinSessionEntity> {
    const cur = this.guardianSessions.get(guardianSessionId);
    if (!cur || cur.userId !== userId) {
      throw new Error('GUARDIAN_SESSION_NOT_FOUND');
    }
    if (cur.status !== 'ARMED') {
      throw new Error('GUARDIAN_SESSION_NOT_ARMED');
    }
    const updated: GuardianCheckinSessionEntity = Object.freeze({
      ...cur,
      lastCheckedInUnixMs: nowUnixMs,
      nextDeadlineUnixMs: nowUnixMs + cur.checkinIntervalSec * 1000,
    });
    this.guardianSessions.set(guardianSessionId, updated);
    return updated;
  }

  async disarmGuardianSession(
    guardianSessionId: string,
    userId: string,
    nowUnixMs: number,
  ): Promise<GuardianCheckinSessionEntity> {
    const cur = this.guardianSessions.get(guardianSessionId);
    if (!cur || cur.userId !== userId) {
      throw new Error('GUARDIAN_SESSION_NOT_FOUND');
    }
    const updated: GuardianCheckinSessionEntity = Object.freeze({
      ...cur,
      status: 'DISARMED_SAFE',
      resolvedAtUnixMs: nowUnixMs,
    });
    this.guardianSessions.set(guardianSessionId, updated);
    return updated;
  }

  async escalateExpiredGuardianSessions(
    nowUnixMs: number,
  ): Promise<readonly GuardianCheckinSessionEntity[]> {
    const escalated: GuardianCheckinSessionEntity[] = [];
    for (const [id, s] of this.guardianSessions.entries()) {
      if (s.status === 'ARMED' && s.nextDeadlineUnixMs <= nowUnixMs) {
        const next: GuardianCheckinSessionEntity = Object.freeze({
          ...s,
          status: 'ESCALATED_ALERT',
          resolvedAtUnixMs: nowUnixMs,
        });
        this.guardianSessions.set(id, next);
        escalated.push(next);
      }
    }
    return escalated;
  }
}
