import type { NuclearApprovalStatusCode, OrbitTierCode, StaffRoleCode } from '@flare/proto';
import type { MerkleAuditRecord } from '@flare/shared';

export const CORE_CONTROL_STORE = Symbol('CORE_CONTROL_STORE');

export type PasskeyAlgorithm = 'Ed25519' | 'ES256';
export type AttestationPlatform = 'ios_app_attest' | 'android_play_integrity' | 'web_attested';
export type PrivacyJurisdiction = 'US_CCPA' | 'CA_PIPEDA' | 'GLOBAL_GDPR';

export interface UserEntity {
  readonly userId: string;
  readonly displayName: string;
  readonly homeMetroCellR5: string;
  readonly isVerifiedAdult: boolean;
  readonly ageAssuranceReceiptHash: string | null;
  readonly campusDomain: string | null;
  readonly trustAura: number;
  readonly resonatePodsSeen: number;
  readonly resonateCastCount: number;
  readonly wrappedUserMasterDek: string;
  readonly isCryptoShredded: boolean;
  readonly createdAtUnixMs: number;
  readonly shreddedAtUnixMs: number | null;
}

export interface OidcIdentityEntity {
  readonly providerSubjectHash: string;
  readonly provider: 'apple' | 'google';
  readonly userId: string;
  readonly linkedAtUnixMs: number;
}

export interface PasskeyCredentialEntity {
  readonly credentialId: string;
  readonly userId: string;
  readonly publicKeyPem: string;
  readonly algorithm: PasskeyAlgorithm;
  readonly signCount: number;
  readonly deviceLabel: string;
  readonly isRevoked: boolean;
  readonly createdAtUnixMs: number;
  readonly lastUsedAtUnixMs: number | null;
}

export interface DeviceAttestationEntity {
  readonly deviceEnclaveId: string;
  readonly userId: string | null;
  readonly platform: AttestationPlatform;
  readonly enclavePublicKeyPem: string;
  readonly assertionCounter: number;
  readonly isHardwareBanned: boolean;
  readonly banReason: string | null;
  readonly verifiedAtUnixMs: number;
}

export interface AuthSessionEntity {
  readonly sessionId: string;
  readonly familyId: string;
  readonly userId: string;
  readonly deviceEnclaveId: string;
  readonly refreshTokenSha256: string;
  readonly isRotated: boolean;
  readonly isRevoked: boolean;
  readonly expiresAtUnixMs: number;
  readonly createdAtUnixMs: number;
}

export interface CampusMembershipEntity {
  readonly userId: string;
  readonly campusDomain: string;
  readonly blindedEmailUniquenessHash: string;
  readonly verifiedAtUnixMs: number;
}

export interface PrivacyConsentEntity {
  readonly consentId: string;
  readonly userId: string;
  readonly jurisdiction: PrivacyJurisdiction;
  readonly policyVersion: string;
  readonly spatialFuzzingAcknowledged: boolean;
  readonly grantedAtUnixMs: number;
}

export interface CryptoShreddingReceiptEntity {
  readonly receiptId: string;
  readonly userId: string;
  readonly jurisdiction: PrivacyJurisdiction;
  readonly shreddedKeyFingerprint: string;
  readonly receiptSignature: string;
  readonly executedAtUnixMs: number;
}

export interface StaffPrincipalEntity {
  readonly staffId: string;
  readonly handle: string;
  readonly role: StaffRoleCode;
  readonly passkeyPublicKeyPem: string;
  readonly isActive: boolean;
  readonly createdAtUnixMs: number;
}

export interface NuclearDirectiveEntity {
  readonly directiveId: string;
  readonly actionCode: string;
  readonly targetScope: string;
  readonly payloadJson: Record<string, unknown>;
  readonly payloadSha256: string;
  readonly initiatorStaffId: string;
  readonly initiatorRole: StaffRoleCode;
  readonly initiatorSig: string;
  readonly cosignerStaffId: string | null;
  readonly cosignerRole: StaffRoleCode | null;
  readonly cosignerSig: string | null;
  readonly status: NuclearApprovalStatusCode;
  readonly expiresAtUnixMs: number;
  readonly createdAtUnixMs: number;
  readonly resolvedAtUnixMs: number | null;
}

export interface CoreControlStore {
  createUser(user: UserEntity): Promise<UserEntity>;
  getUserById(userId: string): Promise<UserEntity | null>;
  markUserVerifiedAdult(userId: string, receiptHash: string): Promise<UserEntity>;
  assignUserCampusDomain(membership: CampusMembershipEntity): Promise<UserEntity>;
  findCampusByEmailHash(blindedHash: string): Promise<CampusMembershipEntity | null>;

  findOidcIdentity(providerSubjectHash: string): Promise<OidcIdentityEntity | null>;
  linkOidcIdentity(identity: OidcIdentityEntity): Promise<void>;

  savePasskey(cred: PasskeyCredentialEntity): Promise<void>;
  getPasskeyById(credentialId: string): Promise<PasskeyCredentialEntity | null>;
  updatePasskeySignCount(credentialId: string, nextSignCount: number, usedAtUnixMs: number): Promise<boolean>;
  revokeAllUserPasskeys(userId: string): Promise<void>;

  upsertDeviceAttestation(att: DeviceAttestationEntity): Promise<void>;
  getDeviceAttestation(deviceEnclaveId: string): Promise<DeviceAttestationEntity | null>;
  banHardwareEnclave(deviceEnclaveId: string, reason: string): Promise<void>;

  createSession(session: AuthSessionEntity): Promise<void>;
  getSessionById(sessionId: string): Promise<AuthSessionEntity | null>;
  getSessionByRefreshHash(refreshTokenSha256: string): Promise<AuthSessionEntity | null>;
  markSessionRotated(sessionId: string): Promise<boolean>;
  revokeSessionFamily(familyId: string): Promise<readonly string[]>;
  revokeAllUserSessions(userId: string): Promise<readonly string[]>;

  recordPrivacyConsent(consent: PrivacyConsentEntity): Promise<PrivacyConsentEntity>;
  listPrivacyConsents(userId: string): Promise<readonly PrivacyConsentEntity[]>;
  executeCryptoShred(receipt: CryptoShreddingReceiptEntity): Promise<CryptoShreddingReceiptEntity>;
  getCryptoShredReceipt(userId: string): Promise<CryptoShreddingReceiptEntity | null>;

  countStaffPrincipals(): Promise<number>;
  upsertStaffPrincipal(staff: StaffPrincipalEntity): Promise<StaffPrincipalEntity>;
  getStaffPrincipal(staffId: string): Promise<StaffPrincipalEntity | null>;

  createNuclearDirective(directive: NuclearDirectiveEntity): Promise<NuclearDirectiveEntity>;
  getNuclearDirective(directiveId: string): Promise<NuclearDirectiveEntity | null>;
  finalizeNuclearDirective(params: {
    directiveId: string;
    status: NuclearApprovalStatusCode;
    cosignerStaffId?: string;
    cosignerRole?: StaffRoleCode;
    cosignerSig?: string;
    resolvedAtUnixMs: number;
  }): Promise<NuclearDirectiveEntity>;

  appendMerkleAuditRecord(record: Omit<MerkleAuditRecord, 'sequence' | 'prevHash' | 'entryHash'>): Promise<MerkleAuditRecord>;
  getMerkleAuditChain(): Promise<readonly MerkleAuditRecord[]>;

  commitPodEndgame(input: PodEndgameCommitInput): Promise<PodEndgameCommitResult>;
  listUserOrbitConnections(userId: string): Promise<readonly OrbitConnectionEntity[]>;
}

export interface OrbitConnectionEntity {
  readonly connectionId: string;
  readonly userAId: string;
  readonly userBId: string;
  readonly orbitTier: OrbitTierCode;
  readonly originPodId: string;
  readonly mutualResonateCount: number;
  readonly createdAtUnixMs: number;
  readonly updatedAtUnixMs: number;
}

export interface PodEndgameParticipantInput {
  readonly userId: string;
  readonly podsParticipatedInc: number;
  readonly resonatesCastCount: number;
  readonly mutualResonatesCount: number;
  readonly participatedQuorum: boolean;
  readonly toxicityFlagsCount: number;
}

export interface PodEndgameCommitInput {
  readonly podId: string;
  readonly isPhantomMirrorPod: boolean;
  readonly quorumExtended: boolean;
  readonly mutualSparkPairs: readonly { readonly userAId: string; readonly userBId: string }[];
  readonly participantDeltas: readonly PodEndgameParticipantInput[];
  readonly committedAtUnixMs: number;
}

export interface PodEndgameCommitResult {
  readonly podId: string;
  readonly alreadyCommitted: boolean;
  readonly createdOrUpdatedSparks: readonly OrbitConnectionEntity[];
  readonly updatedUsers: readonly {
    readonly userId: string;
    readonly nextTrustAura: number;
    readonly routeToMirrorQuarantine: boolean;
  }[];
}
