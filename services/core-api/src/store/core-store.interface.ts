import type {
  AlibiPersonaCode,
  NuclearApprovalStatusCode,
  OrbitTierCode,
  StaffRoleCode,
} from '@flare/proto';
import type { FlarePlusTier, MerkleAuditRecord, SafeHavenVenueRecord } from '@flare/shared';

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

  // Phase 07: Concentric Orbits, Safe-Haven Partner Venues & Guardian Dead-Man's Switch
  nominateInnerOrbit(
    callerUserId: string,
    peerUserId: string,
    nowUnixMs: number,
  ): Promise<InnerOrbitNominationResult>;
  demoteOrRemoveOrbitConnection(
    callerUserId: string,
    peerUserId: string,
    mode: 'DEMOTE_TO_OUTER' | 'REMOVE',
    nowUnixMs: number,
  ): Promise<boolean>;

  upsertSafeHavenVenue(venue: SafeHavenVenueRecord): Promise<SafeHavenVenueRecord>;
  listSafeHavenVenues(metroCode?: string): Promise<readonly SafeHavenVenueRecord[]>;
  getSafeHavenVenueById(venueId: string): Promise<SafeHavenVenueRecord | null>;
  recordSafeHavenArrival(params: {
    meetupKey: string;
    callerUserId: string;
    peerUserId: string;
    venueId: string;
    nowUnixMs: number;
  }): Promise<SafeHavenArrivalResult>;

  createGuardianSession(session: GuardianCheckinSessionEntity): Promise<GuardianCheckinSessionEntity>;
  getGuardianSession(guardianSessionId: string): Promise<GuardianCheckinSessionEntity | null>;
  checkinGuardianSession(
    guardianSessionId: string,
    userId: string,
    nowUnixMs: number,
  ): Promise<GuardianCheckinSessionEntity>;
  disarmGuardianSession(
    guardianSessionId: string,
    userId: string,
    nowUnixMs: number,
  ): Promise<GuardianCheckinSessionEntity>;
  escalateExpiredGuardianSessions(
    nowUnixMs: number,
  ): Promise<readonly GuardianCheckinSessionEntity[]>;

  // Phase 08 Serendipity & Cultural Viral Engines
  recordCosmicGlitch(glitch: CosmicGlitchEntity): Promise<CosmicGlitchEntity>;
  getCosmicGlitchesForUser(userId: string): Promise<readonly CosmicGlitchEntity[]>;
  createCityShowdownSession(session: CityShowdownSessionEntity): Promise<CityShowdownSessionEntity>;
  getActiveCityShowdown(metroCode: string, nowUnixMs: number): Promise<CityShowdownSessionEntity | null>;
  castCityShowdownVote(input: CityShowdownVoteInput): Promise<{ showdown: CityShowdownSessionEntity; goldenBalanceScore: number }>;
  getCityShowdownHeatmap(showdownId: string): Promise<readonly DistrictShowdownSummary[]>;
  saveConstellationMemory(memory: ConstellationMemoryEntity): Promise<ConstellationMemoryEntity>;
  getConstellationMemoriesForUser(userId: string): Promise<readonly ConstellationMemoryEntity[]>;
  shredConstellationMemories(userId: string, nowUnixMs: number): Promise<number>;
  createEphemeralPodPass(pass: EphemeralPodPassEntity): Promise<EphemeralPodPassEntity>;
  redeemEphemeralPodPass(passTokenHash: string, redeemerUserId: string, nowUnixMs: number): Promise<{ pass: EphemeralPodPassEntity | null; success: boolean; reason?: string }>;
  getCampusWaitlistStatus(campusDomain: string): Promise<CampusWaitlistEntity>;
  incrementCampusWaitlist(campusDomain: string, unlockThreshold?: number): Promise<CampusWaitlistEntity>;

  // Phase 09: B2B Partner Venue Exchange, FLARE+ Subscriptions & FinOps
  createPartnerOrg(org: PartnerOrgEntity): Promise<PartnerOrgEntity>;
  getPartnerOrg(orgId: string): Promise<PartnerOrgEntity | null>;
  createPartnerVenue(venue: PartnerVenueEntity): Promise<PartnerVenueEntity>;
  getPartnerVenue(venueId: string): Promise<PartnerVenueEntity | null>;
  listPartnerVenuesByMetro(metroCode: string): Promise<readonly PartnerVenueEntity[]>;
  updateVenueCpaBid(venueId: string, bidCents: number): Promise<PartnerVenueEntity>;
  chargeVenueCpa(venueId: string, amountCents: number): Promise<PartnerVenueEntity>;

  recordVenueCheckin(checkin: VenueCheckinEntity): Promise<VenueCheckinEntity>;
  attestVenueCheckin(
    checkinId: string,
    params: {
      venueAttestedAtUnixMs: number;
      isDualAttested: boolean;
      cpaChargedCents: number;
      fraudFlags: readonly string[];
    },
  ): Promise<VenueCheckinEntity>;
  getVenueCheckin(checkinId: string): Promise<VenueCheckinEntity | null>;
  listVenueCheckins(venueId: string, limit?: number): Promise<readonly VenueCheckinEntity[]>;

  claimBillingWebhookEvent(eventId: string, eventType: string, nowUnixMs: number): Promise<boolean>;
  upsertSubscription(sub: FlarePlusSubscriptionEntity): Promise<FlarePlusSubscriptionEntity>;
  getSubscriptionByUser(userId: string): Promise<FlarePlusSubscriptionEntity | null>;
  cancelSubscription(userId: string, cancelledAtUnixMs: number): Promise<FlarePlusSubscriptionEntity>;

  createSponsoredShowdown(campaign: SponsoredShowdownEntity): Promise<SponsoredShowdownEntity>;
  getSponsoredShowdown(campaignId: string): Promise<SponsoredShowdownEntity | null>;
  chargeSponsoredShowdownVote(campaignId: string): Promise<SponsoredShowdownEntity>;

  upsertFinOpsPodSummary(summary: FinOpsPodSummaryEntity): Promise<FinOpsPodSummaryEntity>;
  getFinOpsPodSummary(podId: string): Promise<FinOpsPodSummaryEntity | null>;
  listFinOpsSnapshots(metroCode: string, limit?: number): Promise<readonly FinOpsPodSummaryEntity[]>;
}

export interface PartnerOrgEntity {
  readonly orgId: string;
  readonly ownerUserId: string;
  readonly orgName: string;
  readonly billingEmail: string;
  readonly stripeCustomerId: string | null;
  readonly isVerified: boolean;
  readonly createdAtUnixMs: number;
}

export interface PartnerVenueEntity {
  readonly venueId: string;
  readonly orgId: string;
  readonly venueName: string;
  readonly metroCode: string;
  readonly spatialCellId: string;
  readonly lat: number;
  readonly lng: number;
  readonly category: string;
  readonly cpaBidCents: number;
  readonly dailyBudgetCents: number;
  readonly dailySpentCents: number;
  readonly budgetResetDate: string;
  readonly isActive: boolean;
  readonly createdAtUnixMs: number;
}

export interface VenueCheckinEntity {
  readonly checkinId: string;
  readonly venueId: string;
  readonly userId: string;
  readonly podId: string | null;
  readonly checkinMethod: 'QR' | 'NFC';
  readonly userAttestedAtUnixMs: number;
  readonly venueAttestedAtUnixMs: number | null;
  readonly isDualAttested: boolean;
  readonly cpaChargedCents: number;
  readonly fraudFlags: readonly string[];
  readonly createdAtUnixMs: number;
}

export interface FlarePlusSubscriptionEntity {
  readonly subId: string;
  readonly userId: string;
  readonly tier: FlarePlusTier;
  readonly stripeSubId: string | null;
  readonly revcatEntitlementId: string | null;
  readonly startedAtUnixMs: number;
  readonly expiresAtUnixMs: number | null;
  readonly isActive: boolean;
  readonly cancelledAtUnixMs: number | null;
  readonly createdAtUnixMs: number;
}

export interface SponsoredShowdownEntity {
  readonly campaignId: string;
  readonly showdownId: string;
  readonly sponsorOrgId: string;
  readonly sponsorBranding: string;
  readonly cpaPerVoteCents: number;
  readonly totalBudgetCents: number;
  readonly spentCents: number;
  readonly isActive: boolean;
  readonly createdAtUnixMs: number;
}

export interface FinOpsPodSummaryEntity {
  readonly podId: string;
  readonly metroCode: string;
  readonly totalRevenueCents: number;
  readonly totalCostCents: number;
  readonly netMarginCents: number;
  readonly cpaCheckinRevenue: number;
  readonly flarePlusRevenue: number;
  readonly showdownRevenue: number;
  readonly computeCost: number;
  readonly livekitCost: number;
  readonly aiInferenceCost: number;
  readonly recordedAtUnixMs: number;
}

export interface CosmicGlitchEntity {
  readonly glitchId: string;
  readonly userAId: string;
  readonly userBId: string;
  readonly spatialCellId: string;
  readonly epochSlot: number;
  readonly timeDeltaMs: number;
  readonly revealedAtUnixMs?: number | null;
  readonly createdAtUnixMs: number;
}

export interface CityShowdownSessionEntity {
  readonly showdownId: string;
  readonly metroCode: string;
  readonly promptText: string;
  readonly choiceALabel: string;
  readonly choiceBLabel: string;
  readonly scheduledAtUnixMs: number;
  readonly closesAtUnixMs: number;
  readonly votesA: number;
  readonly votesB: number;
  readonly goldenSplitBalance: number;
  readonly isActive: boolean;
  readonly createdAtUnixMs: number;
}

export interface CityShowdownVoteInput {
  readonly voteId: string;
  readonly showdownId: string;
  readonly userId: string;
  readonly districtId: string;
  readonly selectedChoice: 'A' | 'B';
  readonly nowUnixMs: number;
}

export interface DistrictShowdownSummary {
  readonly districtId: string;
  readonly votesA: number;
  readonly votesB: number;
  readonly ratioA: number;
}

export interface ConstellationMemoryEntity {
  readonly memoryId: string;
  readonly userId: string;
  readonly peerUserId: string;
  readonly memoryKind: 'cosmic_glitch' | 'soundtrack_sync' | 'safe_haven_meetup' | 'pod_communion';
  readonly venueName?: string | null;
  readonly spatialCellId: string;
  readonly encryptedPayloadB64: string;
  readonly kmsKeyVersion: string;
  readonly ivHex: string;
  readonly authTagHex: string;
  readonly isCryptoShredded: boolean;
  readonly shreddedAtUnixMs?: number | null;
  readonly createdAtUnixMs: number;
}

export interface EphemeralPodPassEntity {
  readonly passId: string;
  readonly issuerUserId: string;
  readonly targetPodId: string;
  readonly passTokenHash: string;
  readonly redeemedByUserId?: string | null;
  readonly isRedeemed: boolean;
  readonly expiresAtUnixMs: number;
  readonly createdAtUnixMs: number;
}

export interface CampusWaitlistEntity {
  readonly campusDomain: string;
  readonly verifiedStudentCount: number;
  readonly unlockThreshold: number;
  readonly isUnlocked: boolean;
  readonly unlockedAtUnixMs?: number | null;
  readonly updatedAtUnixMs: number;
}

export type GuardianSessionStatus = 'ARMED' | 'DISARMED_SAFE' | 'ESCALATED_ALERT';

export interface GuardianCheckinSessionEntity {
  readonly guardianSessionId: string;
  readonly userId: string;
  readonly safeHavenVenueId: string;
  readonly safeHavenVenueName: string;
  readonly safeHavenCellId: string;
  readonly guardianUserIds: readonly string[];
  readonly status: GuardianSessionStatus;
  readonly checkinIntervalSec: number;
  readonly alibiPersona: AlibiPersonaCode;
  readonly nextDeadlineUnixMs: number;
  readonly createdAtUnixMs: number;
  readonly lastCheckedInUnixMs: number;
  readonly resolvedAtUnixMs: number | null;
}

export interface InnerOrbitNominationResult {
  readonly connectionId: string;
  readonly orbitTier: OrbitTierCode;
  readonly promotedToInnerOrbit: boolean;
  readonly awaitingMutualConsent: boolean;
}

export interface SafeHavenArrivalResult {
  readonly meetupKey: string;
  readonly bothArrived: boolean;
  readonly promotedToOuterOrbit: boolean;
  readonly updatedTrustAuraByUser: Readonly<Record<string, number>>;
}

export interface OrbitConnectionEntity {
  readonly connectionId: string;
  readonly userAId: string;
  readonly userBId: string;
  readonly orbitTier: OrbitTierCode;
  readonly originPodId: string;
  readonly mutualResonateCount: number;
  readonly innerNominatedByA?: boolean;
  readonly innerNominatedByB?: boolean;
  readonly verifiedIrlMeetups?: number;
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
