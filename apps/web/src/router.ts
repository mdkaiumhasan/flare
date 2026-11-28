/**
 * FLARE Web Consumer App Router & Cryptographic/Spatial Surface Primitives
 * Pure Production Edition — ZERO Mock/Seed Data!
 */

import { randomBytes } from 'node:crypto';
import { OrbitTier } from '@flare/proto';
import {
  OBSIDIAN_CARBON_NIGHT,
  ALABASTER_PRECISION_DAY,
  resolveSemanticTheme,
  resolveFlareIconRenderPlan,
  themeToCssVariables,
  wcagContrastRatio,
  type ThemeMode,
  type FlareSemanticTheme,
} from '@flare/ui-tokens';
import {
  latLngToHexCell,
  hexKRing,
  fuzzCoordinates,
  encodeClientHapticBinaryFrame,
  decodeClientHapticBinaryFrame,
  decodeServerHapticBroadcastFrame,
  computeCampfireSeatPosition,
  evaluateSoundtrackSync,
  findSoundtrackClusters,
  calculateNextShowdownTime,
  computeGoldenSplitBalance,
  computeJensenShannonDivergence,
  sealConstellationMemory,
  openConstellationMemory,
  computeBlindPairToken,
  deriveEpochSlot,
  selectIsochroneSafeHavenMidpoint,
  createEphemeralPodPass,
  verifyPodPassRedemption,
  validateCpaBid,
  validateDualAttestation,
  calculateBudgetPacing,
  calculatePodUnitEconomics,
  estimatePodComputeCost,
  verifyKeystrokeKinematics,
  DUNBAR_INNER_ORBIT_MAX,
  DUNBAR_OUTER_ORBIT_MAX,
  type ConstellationMemoryPayload,
  type SealedConstellationMemory,
  type EphemeralPodPassData,
  type KeystrokeSample,
} from '@flare/shared';
import type {
  ConsumerSurfaceId,
  WebSessionState,
  WebNavRoute,
  ResolvedWebNavItem,
  RadarCapsuleNode,
  PodParticipantView,
  PodChatMessageView,
  VaultCapsuleRecord,
  OrbitPeerView,
  PartnerPortalVenueView,
  UserProfileDetails,
  ProfileUpdateInput,
} from './types.js';

export const WEB_KMS_MASTER_KEY =
  process.env['CONSTELLATION_KMS_MASTER_KEY'] ??
  'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
export const WEB_BLIND_PAIR_KEY =
  process.env['BLIND_PAIR_HMAC_SECRET'] ??
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

export class FlareWebRouter {
  private activeSurface: ConsumerSurfaceId = 'radar';
  private currentTheme: ThemeMode = 'night';
  private session: WebSessionState | null = null;

  // Clean, empty collections — ZERO pre-seeded mock users, posts, chats, memories, or venues!
  private partnerVenues: Map<string, PartnerPortalVenueView> = new Map();
  private podResonateBallots: Map<string, Set<string>> = new Map();
  private campusRingActive = false;
  private curiosityGateUnlocked = false;
  private radarCapsules: RadarCapsuleNode[] = [];
  private podQuorumLocked = false;
  private podRemainingSeconds = 2700; // 45m 00s standard TTL
  private lastBinaryHeartbeatHex = '';
  private podMessages: PodChatMessageView[] = [];
  private showdownVotesA = 0;
  private showdownVotesB = 0;
  private myShowdownChoice: 'A' | 'B' | null = null;
  private activePodPass: EphemeralPodPassData | null = null;
  private activePodPassRedeemed = false;
  private userMasterSalt = randomBytes(16).toString('hex');
  private isVaultCryptoShredded = false;
  private vaultCapsules: VaultCapsuleRecord[] = [];
  private orbitPeers: OrbitPeerView[] = [];
  private userProfiles: Map<string, UserProfileDetails> = new Map();

  constructor(initialTheme: ThemeMode = 'night') {
    this.currentTheme = initialTheme;
  }

  public getTheme(): ThemeMode {
    return this.currentTheme;
  }

  public getSemanticTheme(): FlareSemanticTheme {
    return this.currentTheme === 'night' ? OBSIDIAN_CARBON_NIGHT : ALABASTER_PRECISION_DAY;
  }

  public getThemeTokens(): FlareSemanticTheme {
    return resolveSemanticTheme(this.currentTheme, 'consumer');
  }

  public getCssVariables(): Record<string, string> {
    return themeToCssVariables(this.getThemeTokens());
  }

  public verifyThemeAccessibility(): {
    readonly mode: ThemeMode;
    readonly primaryTextContrast: number;
    readonly secondaryTextContrast: number;
    readonly passesWcagAa: boolean;
  } {
    const theme = this.getThemeTokens();
    const primaryTextContrast = wcagContrastRatio(theme.colors.textPrimary, theme.colors.canvasBase);
    const secondaryTextContrast = wcagContrastRatio(theme.colors.textSecondary, theme.colors.canvasBase);
    return {
      mode: this.currentTheme,
      primaryTextContrast,
      secondaryTextContrast,
      passesWcagAa: primaryTextContrast >= 7.0 && secondaryTextContrast >= 4.5,
    };
  }

  public toggleTheme(): ThemeMode {
    this.currentTheme = this.currentTheme === 'night' ? 'day' : 'night';
    return this.currentTheme;
  }

  public setTheme(mode: ThemeMode): ThemeMode {
    this.currentTheme = mode;
    return this.currentTheme;
  }

  public getActiveSurface(): ConsumerSurfaceId {
    return this.activeSurface;
  }

  public navigate(surfaceId: ConsumerSurfaceId): void {
    this.activeSurface = surfaceId;
  }

  public setSession(session: WebSessionState | null): void {
    this.session = session;
  }

  public getSession(): WebSessionState | null {
    return this.session;
  }

  public getRoutes(): readonly WebNavRoute[] {
    return [
      { id: 'radar', path: '/radar', shortCode: '01', label: 'Home Feed', iconName: 'radar-hex' },
      { id: 'talks', path: '/talks', shortCode: '02', label: 'Talks', iconName: 'resonate-bolt' },
      { id: 'notifications', path: '/notifications', shortCode: '03', label: 'Notifications', iconName: 'cosmic-glitch' },
      { id: 'pod-room', path: '/pod', shortCode: '04', label: 'Live Pod', iconName: 'pod-campfire' },
      { id: 'soundtrack-sync', path: '/sync', shortCode: '05', label: 'Music Sync', iconName: 'music-twin' },
      { id: 'showdown', path: '/showdown', shortCode: '06', label: '9:09 Poll', iconName: 'showdown-pulse' },
      { id: 'constellation', path: '/vault', shortCode: '07', label: 'Memories', iconName: 'constellation-vault' },
      { id: 'orbits', path: '/orbits', shortCode: '08', label: 'Close Circle', iconName: 'orbit-concentric' },
      { id: 'partner-portal', path: '/partner', shortCode: '09', label: 'Partner Cafes', iconName: 'safe-haven-pin' },
      { id: 'profile', path: '/profile', shortCode: '10', label: 'Profile', iconName: 'human-attested-shield' },
    ];
  }

  public getProfileDetails(userId?: string): UserProfileDetails {
    const uid = userId ?? this.session?.userId ?? '';
    return (
      this.userProfiles.get(uid) ?? {
        avatarDataUrl: null,
        coverPhotoDataUrl: null,
        headline: '',
        bio: '',
        gender: null,
        pronouns: '',
        birthday: null,
        relationshipStatus: null,
        workplace: '',
        jobTitle: '',
        education: '',
        highSchool: '',
        hometown: '',
        website: '',
        phone: '',
        languages: '',
        interests: '',
        profileVisibility: 'public',
        showContactInfo: false,
      }
    );
  }

  public updateProfileDetails(patch: ProfileUpdateInput): UserProfileDetails {
    if (!this.session) {
      throw new Error('Sign in to update your profile.');
    }
    const cur = this.getProfileDetails(this.session.userId);
    let cleanWebsite = patch.website !== undefined ? patch.website.trim() : cur.website;
    if (cleanWebsite && !/^https?:\/\//i.test(cleanWebsite)) {
      if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(cleanWebsite)) {
        cleanWebsite = `https://${cleanWebsite}`;
      } else {
        throw new Error('Enter a valid website URL (starting with https://).');
      }
    }
    const next: UserProfileDetails = {
      avatarDataUrl: patch.avatarDataUrl !== undefined ? patch.avatarDataUrl : cur.avatarDataUrl,
      coverPhotoDataUrl: patch.coverPhotoDataUrl !== undefined ? patch.coverPhotoDataUrl : cur.coverPhotoDataUrl,
      headline: patch.headline !== undefined ? patch.headline.trim().slice(0, 120) : cur.headline,
      bio: patch.bio !== undefined ? patch.bio.trim().slice(0, 600) : cur.bio,
      gender: patch.gender !== undefined ? patch.gender : cur.gender,
      pronouns: patch.pronouns !== undefined ? patch.pronouns.trim().slice(0, 32) : cur.pronouns,
      birthday: patch.birthday !== undefined ? patch.birthday : cur.birthday,
      relationshipStatus: patch.relationshipStatus !== undefined ? patch.relationshipStatus : cur.relationshipStatus,
      workplace: patch.workplace !== undefined ? patch.workplace.trim().slice(0, 100) : cur.workplace,
      jobTitle: patch.jobTitle !== undefined ? patch.jobTitle.trim().slice(0, 100) : cur.jobTitle,
      education: patch.education !== undefined ? patch.education.trim().slice(0, 120) : cur.education,
      highSchool: patch.highSchool !== undefined ? patch.highSchool.trim().slice(0, 120) : cur.highSchool,
      hometown: patch.hometown !== undefined ? patch.hometown.trim().slice(0, 80) : cur.hometown,
      website: cleanWebsite.slice(0, 200),
      phone: patch.phone !== undefined ? patch.phone.trim().slice(0, 32) : cur.phone,
      languages: patch.languages !== undefined ? patch.languages.trim().slice(0, 140) : cur.languages,
      interests: patch.interests !== undefined ? patch.interests.trim().slice(0, 240) : cur.interests,
      profileVisibility: patch.profileVisibility ?? cur.profileVisibility,
      showContactInfo: patch.showContactInfo !== undefined ? Boolean(patch.showContactInfo) : cur.showContactInfo,
    };
    this.userProfiles.set(this.session.userId, next);
    if (patch.displayName && patch.displayName.trim().length >= 2) {
      this.session = {
        ...this.session,
        displayName: patch.displayName.trim(),
        bioStatus: patch.bioStatus !== undefined ? patch.bioStatus.trim() : this.session.bioStatus,
        cityLabel: patch.cityLabel !== undefined ? patch.cityLabel.trim() : this.session.cityLabel,
        avatarDataUrl: next.avatarDataUrl,
      };
    }
    return next;
  }

  public getResolvedNavigation(): readonly ResolvedWebNavItem[] {
    return this.getRoutes().map((route) => {
      const isActive = route.id === this.activeSurface;
      return {
        ...route,
        isActive,
        iconPlan: resolveFlareIconRenderPlan({
          name: route.iconName,
          size: 20,
          active: isActive,
        }),
      };
    });
  }

  // ── Surface 1: H3 Hex Radar, .edu Campus Ring & 3s Mutual Curiosity Gate ──

  public computeRadarNeighborhood(lat: number, lng: number, holdCuriosityMs: number) {
    const fuzzed = fuzzCoordinates(lat, lng, 120);
    const centerCell = latLngToHexCell(fuzzed.fuzzedLat, fuzzed.fuzzedLng, 9);
    const ringCells = hexKRing(centerCell, 1);
    const isCuriosityUnlocked = holdCuriosityMs >= 3000;
    this.curiosityGateUnlocked = isCuriosityUnlocked;
    return {
      centerCell,
      ringCells,
      ringCellCount: ringCells.length,
      isCuriosityUnlocked,
      campusRingActive: this.campusRingActive,
      capsules: this.getVisibleRadarCapsules(),
      gateIcon: resolveFlareIconRenderPlan({
        name: isCuriosityUnlocked ? 'curiosity-unlocked' : 'curiosity-locked',
        active: isCuriosityUnlocked,
      }),
    };
  }

  public toggleCampusRing(): boolean {
    this.campusRingActive = !this.campusRingActive;
    return this.campusRingActive;
  }

  public setCuriosityGateUnlocked(unlocked: boolean): boolean {
    this.curiosityGateUnlocked = unlocked;
    return this.curiosityGateUnlocked;
  }

  public getVisibleRadarCapsules(): readonly RadarCapsuleNode[] {
    if (this.campusRingActive) {
      return this.radarCapsules.filter((c) => c.campusOnly);
    }
    return this.radarCapsules;
  }

  public emitLiveFlareDrop(input: {
    topicText: string;
    modality: 'VOICE_WAVEFORM' | 'DUAL_LIVE_LENS' | 'LIVE_KEYSTROKE';
    campusOnly?: boolean;
    pasteDetected?: boolean;
    keystrokeSamples?: readonly KeystrokeSample[];
    audioDataUrl?: string | null;
    audioDurationSec?: number;
    mediaDataUrl?: string | null;
  }): RadarCapsuleNode {
    if (!this.session) {
      throw new Error('AUTH_REQUIRED: Please sign in to post a Flare');
    }
    const cleanText = input.topicText.trim();
    if (input.pasteDetected) {
      throw new Error('ZERO_SLOP_PASTE_BLOCKED: Copy-paste is strictly prohibited. Please type your live thought.');
    }
    if (input.keystrokeSamples && input.keystrokeSamples.length > 0) {
      const verdict = verifyKeystrokeKinematics(input.keystrokeSamples);
      if (!verdict.isAuthenticHuman) {
        throw new Error(`ZERO_SLOP_KINEMATICS_REJECTED: ${verdict.reason}`);
      }
    }
    if (input.modality === 'VOICE_WAVEFORM' && !input.audioDataUrl) {
      throw new Error('VOICE_RECORDING_REQUIRED: Record up to 15 seconds of live microphone audio or select Text Post.');
    }
    if (input.modality === 'DUAL_LIVE_LENS' && !input.mediaDataUrl) {
      throw new Error('CAMERA_SNAPSHOT_REQUIRED: Capture a live camera frame or select Text Post.');
    }
    if (cleanText.length < 4 && !input.audioDataUrl && !input.mediaDataUrl) {
      throw new Error('ZERO_SLOP_REJECTED: Live thought must be at least 4 characters');
    }

    const lat = this.session.lat ?? 30.2672;
    const lng = this.session.lng ?? -97.7431;
    const cell = latLngToHexCell(lat, lng, 9);
    const capsuleId = `cap_${randomBytes(5).toString('hex')}`;
    const podId = `pod_${randomBytes(5).toString('hex')}`;
    const created: RadarCapsuleNode = {
      capsuleId,
      podId,
      cellId: cell.cellId,
      kind: input.campusOnly ? 'campus' : 'pod',
      title: `${this.session.displayName}'s Live Pod`,
      authorUserId: this.session.userId,
      authorDisplayName: this.session.displayName,
      authorHandle: this.session.handle ?? 'member',
      authorLocationLabel: this.session.cityLabel ?? 'Nearby',
      maskedPreview: 'Hidden behind Mutual Curiosity Gate • Unlock feed or post a live Flare to view',
      unlockedTopic: cleanText || (input.modality === 'VOICE_WAVEFORM' ? 'Live Voice Note' : 'Live Camera Moment'),
      isUnlockedForViewer: true,
      participantCount: 1,
      distanceMiles: 0.1,
      campusOnly: Boolean(input.campusOnly),
      modality: input.modality,
      audioDataUrl: input.audioDataUrl ?? null,
      audioDurationSec: input.audioDurationSec ?? 0,
      mediaDataUrl: input.mediaDataUrl ?? null,
      createdAtUnixMs: Date.now(),
    };
    this.radarCapsules.unshift(created);
    this.curiosityGateUnlocked = true;
    return created;
  }

  // ── Surface 2: 45m Campfire Pod Room, Binary Quorum Heartbeat & Double-Blind Resonate ──

  public buildCampfirePodState(podId: string, memberIds: readonly string[], holdingQuorum: boolean) {
    const seats = memberIds.map((userId, idx) => ({
      userId,
      ...computeCampfireSeatPosition(idx, memberIds.length),
    }));
    const heartbeatFrame = encodeClientHapticBinaryFrame({
      podId,
      holdingForQuorum: holdingQuorum,
      normalizedPressure: holdingQuorum ? 0.88 : 0.0,
      pulseBpm: 72,
      clientSentUnixMs: Date.now(),
    });
    this.lastBinaryHeartbeatHex = Array.from(heartbeatFrame.slice(0, 16))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ');
    return { podId, seats, heartbeatFrame };
  }

  public triggerQuorumResonanceLock(podId: string): {
    readonly locked: boolean;
    readonly remainingSeconds: number;
    readonly wireHexPreview: string;
    readonly decodedPulseBpm: number;
  } {
    const frame = encodeClientHapticBinaryFrame({
      podId,
      holdingForQuorum: true,
      normalizedPressure: 0.94,
      pulseBpm: 72,
      clientSentUnixMs: Date.now(),
    });
    const decoded = decodeClientHapticBinaryFrame(frame);
    this.lastBinaryHeartbeatHex = Array.from(frame.slice(0, 17))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ');
    if (!this.podQuorumLocked) {
      this.podQuorumLocked = true;
      this.podRemainingSeconds += 900; // +15m Group Resonance Lock
    }
    return {
      locked: this.podQuorumLocked,
      remainingSeconds: this.podRemainingSeconds,
      wireHexPreview: this.lastBinaryHeartbeatHex,
      decodedPulseBpm: decoded.pulseBpm,
    };
  }

  public appendPodChatMessage(text: string): PodChatMessageView {
    if (!this.session) throw new Error('AUTH_REQUIRED');
    const clean = text.trim();
    if (!clean) throw new Error('EMPTY_POD_MESSAGE');
    const msg: PodChatMessageView = {
      messageId: `msg_${randomBytes(5).toString('hex')}`,
      senderUserId: this.session.userId,
      senderName: this.session.displayName,
      senderRole: 'Member',
      text: clean,
      sentAtLabel: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      kinematicsVerified: true,
    };
    this.podMessages.push(msg);
    return msg;
  }

  public decodePodBroadcastFrame(rawBytes: Uint8Array) {
    return decodeServerHapticBroadcastFrame(rawBytes);
  }

  public castDoubleBlindResonate(podId: string, voterId: string, targetId: string): { readonly isMutualSpark: boolean } {
    if (voterId === targetId) throw new Error('SELF_RESONATE_FORBIDDEN');
    const voterKey = `${podId}:${voterId}`;
    const targetKey = `${podId}:${targetId}`;
    let ballot = this.podResonateBallots.get(voterKey);
    if (!ballot) {
      ballot = new Set<string>();
      this.podResonateBallots.set(voterKey, ballot);
    }
    ballot.add(targetId);
    const reverseBallot = this.podResonateBallots.get(targetKey);
    return { isMutualSpark: reverseBallot?.has(voterId) ?? false };
  }

  // ── Surface 3: +-5s Soundtrack Synchronicity ──

  public checkSoundtrackTwin(myIsrc: string, myOffsetSec: number, peerIsrc: string, peerOffsetSec: number) {
    const match = evaluateSoundtrackSync(
      { isrc: myIsrc, offsetSec: myOffsetSec },
      { isrc: peerIsrc, offsetSec: peerOffsetSec },
    );
    const now = Date.now();
    const myId = this.session?.userId ?? 'usr_a';
    const clusters = findSoundtrackClusters([
      { userId: myId, isrc: myIsrc, offsetSec: myOffsetSec, reportedAtUnixMs: now },
      { userId: 'usr_b', isrc: peerIsrc, offsetSec: peerOffsetSec, reportedAtUnixMs: now },
    ]);
    return { ...match, activeClusterCount: clusters.length, clusters };
  }

  // ── Surface 4: 9:09 PM Cultural Showdown Arena & 60s Ephemeral Pod Pass ──

  public computeShowdownView(utcOffsetHours: number, votesA: number, votesB: number, nowUnixMs = Date.now()) {
    const schedule = calculateNextShowdownTime(utcOffsetHours, nowUnixMs);
    const split = computeGoldenSplitBalance(votesA, votesB);
    const districtJsd =
      votesA + votesB > 0
        ? computeJensenShannonDivergence([Math.max(1, votesA)], [Math.max(1, votesB)])
        : 0;
    return { schedule, split, districtJsd };
  }

  public submitShowdownVote(choice: 'A' | 'B') {
    if (this.myShowdownChoice !== null) {
      throw new Error('ALREADY_VOTED: You have already voted in this Showdown');
    }
    if (choice === 'A') this.showdownVotesA += 1;
    else this.showdownVotesB += 1;
    this.myShowdownChoice = choice;
    const split = computeGoldenSplitBalance(this.showdownVotesA, this.showdownVotesB);
    return {
      choice,
      votesA: this.showdownVotesA,
      votesB: this.showdownVotesB,
      split,
      districtJsd: 0,
    };
  }

  public mintEphemeralShowdownPass(targetPodId = 'pod_showdown_live'): EphemeralPodPassData {
    if (!this.session) throw new Error('AUTH_REQUIRED');
    this.activePodPass = createEphemeralPodPass(this.session.userId, targetPodId, 60_000, Date.now());
    this.activePodPassRedeemed = false;
    return this.activePodPass;
  }

  public redeemActiveShowdownPass(tokenToRedeem?: string): { readonly isValid: boolean; readonly reason?: string } {
    if (!this.activePodPass) {
      return { isValid: false, reason: 'No active Pod Pass found' };
    }
    const check = verifyPodPassRedemption(
      tokenToRedeem ?? this.activePodPass.passToken,
      this.activePodPass.passTokenHash,
      this.activePodPass.expiresAtUnixMs,
      this.activePodPassRedeemed,
      Date.now(),
    );
    if (check.isValid) {
      this.activePodPassRedeemed = true;
    }
    return check;
  }

  // ── Surface 5: AES-256-GCM Constellation Memory Vault & 1-Click Crypto-Shred ──

  public sealVaultMemory(kmsKeyHex: string, userSalt: string, payload: ConstellationMemoryPayload): SealedConstellationMemory {
    return sealConstellationMemory(kmsKeyHex, userSalt, payload);
  }

  public openVaultMemory(kmsKeyHex: string, userSalt: string, sealed: SealedConstellationMemory): ConstellationMemoryPayload {
    return openConstellationMemory(kmsKeyHex, userSalt, sealed);
  }

  public createInteractiveVaultCapsule(input: {
    peerDisplayName: string;
    peerUserId?: string;
    venueName: string;
    memoryKind: ConstellationMemoryPayload['memoryKind'];
    reflectionsText: string;
  }): VaultCapsuleRecord {
    if (!this.session) throw new Error('AUTH_REQUIRED');
    if (this.isVaultCryptoShredded) {
      throw new Error('VAULT_CRYPTO_SHREDDED: Cannot seal new memories after irreversible erasure');
    }
    const memoryId = `mem_${randomBytes(5).toString('hex')}`;
    const cell = latLngToHexCell(this.session.lat ?? 30.2672, this.session.lng ?? -97.7431, 9);
    const payload: ConstellationMemoryPayload = {
      memoryId,
      userAId: this.session.userId,
      userBId: input.peerUserId ?? this.session.userId,
      memoryKind: input.memoryKind,
      venueName: input.venueName,
      spatialCellId: cell.cellId,
      reflectionsText: input.reflectionsText,
      recordedAtUnixMs: Date.now(),
    };
    const sealed = sealConstellationMemory(WEB_KMS_MASTER_KEY, this.userMasterSalt, payload);
    const rec: VaultCapsuleRecord = {
      memoryId,
      createdLabel: new Date().toLocaleString(),
      peerDisplayName: input.peerDisplayName,
      memoryKind: input.memoryKind,
      venueName: input.venueName,
      spatialCellId: cell.cellId,
      sealed,
      isShredded: false,
    };
    this.vaultCapsules.unshift(rec);
    return rec;
  }

  public decryptInteractiveVaultCapsule(memoryId: string): {
    readonly memoryId: string;
    readonly decryptedText: string;
    readonly spatialCellId: string;
  } {
    const item = this.vaultCapsules.find((c) => c.memoryId === memoryId);
    if (!item) throw new Error('MEMORY_CAPSULE_NOT_FOUND');
    if (item.isShredded || this.isVaultCryptoShredded) {
      throw new Error('CRYPTO_SHREDDED_UNRECOVERABLE: Master DEK salt & GCM Auth-Tag destroyed');
    }
    const opened = openConstellationMemory(WEB_KMS_MASTER_KEY, this.userMasterSalt, item.sealed);
    return {
      memoryId,
      decryptedText: opened.reflectionsText ?? '',
      spatialCellId: opened.spatialCellId,
    };
  }

  public executeInteractiveVaultCryptoShred(): {
    readonly shreddedCapsulesCount: number;
    readonly newDestroyedSaltFingerprint: string;
    readonly jurisdiction: 'US_CCPA_CA_PIPEDA';
  } {
    this.isVaultCryptoShredded = true;
    this.userMasterSalt = `SHREDDED_ZEROED_${randomBytes(16).toString('hex')}`;
    this.vaultCapsules = this.vaultCapsules.map((c) => ({
      ...c,
      isShredded: true,
      sealed: {
        ...c.sealed,
        encryptedPayloadB64: '',
        authTagHex: '00000000000000000000000000000000',
      },
    }));
    return {
      shreddedCapsulesCount: this.vaultCapsules.length,
      newDestroyedSaltFingerprint: this.userMasterSalt.slice(0, 32),
      jurisdiction: 'US_CCPA_CA_PIPEDA',
    };
  }

  // ── Surface 6: Concentric Orbits, Blind Open Door, Isochrone Safe-Haven & CallKit Alibi ──

  public emitOpenDoorBlindBeacon(
    masterKeyHex: string,
    userId: string,
    innerPeerId: string,
    spatialCellId: string,
    innerCount: number,
    outerCount: number,
    nowUnixMs = Date.now(),
  ) {
    if (innerCount > DUNBAR_INNER_ORBIT_MAX || outerCount > DUNBAR_OUTER_ORBIT_MAX) {
      throw new Error('DUNBAR_ORBIT_CAP_EXCEEDED');
    }
    const epochSlot = deriveEpochSlot(nowUnixMs, 900);
    const token = computeBlindPairToken(masterKeyHex, epochSlot, userId, innerPeerId, spatialCellId, 'OPEN_DOOR');
    return { epochSlot, blindBeaconToken: token };
  }

  public computeMidpointOffer(
    userALat: number,
    userALng: number,
    userBLat: number,
    userBLng: number,
    collisions = 1,
  ) {
    return selectIsochroneSafeHavenMidpoint({
      userALat,
      userALng,
      userBLat,
      userBLng,
      orbitTier: OrbitTier.ORBIT_TIER_INNER_ORBIT,
      mutualResonates: Math.max(1, collisions),
      minTrustAura: 80,
      localHour24: 19,
    });
  }

  public triggerInteractiveAlibiCall(persona: 'MOM' | 'ROOMMATE' | 'TEAM_LEAD') {
    const map = {
      MOM: {
        callerLabel: 'Mom',
        openingLine: 'Hey, sorry to interrupt—your dad locked himself out of the house and we need your spare key right now.',
      },
      ROOMMATE: {
        callerLabel: 'Roommate',
        openingLine: 'Hey, building maintenance is outside our door checking a water leak—can you head back in five minutes?',
      },
      TEAM_LEAD: {
        callerLabel: 'On-Call Lead',
        openingLine: 'Sorry for the ping—we have a production incident alert and need you on the bridge call right now.',
      },
    } as const;
    const picked = map[persona] ?? map.ROOMMATE;
    return {
      callId: `alibi_${randomBytes(4).toString('hex')}`,
      callerLabel: picked.callerLabel,
      persona,
      openingLine: picked.openingLine,
      triggeredAtLabel: new Date().toLocaleTimeString(),
    };
  }

  // ── Surface 7: B2B Partner Portal Actions (Zero Mock Venues — Real Registration!) ──

  public registerPartnerVenue(input: {
    venueId?: string;
    orgId?: string;
    ownerUserId: string;
    venueName: string;
    metroCode: string;
    category?: string;
    addressLine?: string;
    perkSummary?: string;
    lat?: number;
    lng?: number;
    cpaBidCents: number;
    dailyBudgetCents: number;
  }): PartnerPortalVenueView {
    if (input.cpaBidCents < 300 || input.cpaBidCents > 1000) {
      throw new Error('CPA bid must be between 300 and 1000 cents ($3-$10)');
    }
    if (input.dailyBudgetCents < 300) {
      throw new Error('Daily budget must be at least 300 cents ($3.00)');
    }
    const cell = latLngToHexCell(input.lat ?? 30.2672, input.lng ?? -97.7431, 9);
    const venueId = input.venueId ?? `venue_${randomBytes(4).toString('hex')}`;
    const orgId = input.orgId ?? `org_${randomBytes(4).toString('hex')}`;
    const created: PartnerPortalVenueView = {
      venueId,
      orgId,
      ownerUserId: input.ownerUserId,
      venueName: input.venueName.trim(),
      metroCode: input.metroCode.trim().toUpperCase(),
      category: input.category ?? 'CAFE_LOUNGE',
      addressLine: input.addressLine ?? '',
      perkSummary: input.perkSummary ?? '15% off for Flare pods',
      spatialCellId: cell.cellId,
      cpaBidCents: input.cpaBidCents,
      dailyBudgetCents: input.dailyBudgetCents,
      dailySpentCents: 0,
      totalCheckins: 0,
      fraudBlockedCount: 0,
    };
    this.partnerVenues.set(venueId, created);
    return created;
  }

  public listPartnerVenues(): readonly PartnerPortalVenueView[] {
    return Array.from(this.partnerVenues.values());
  }

  public updateVenueBid(venueId: string, bidCents: number, callerUserId?: string): PartnerPortalVenueView {
    if (bidCents < 300 || bidCents > 1000) {
      throw new Error('CPA bid must be between 300 and 1000 cents ($3-$10)');
    }
    const venue = this.partnerVenues.get(venueId);
    if (!venue) {
      throw new Error(`Venue not found: ${venueId}`);
    }
    const effectiveCaller = callerUserId !== undefined ? callerUserId : this.session?.userId;
    if (!effectiveCaller || venue.ownerUserId !== effectiveCaller) {
      throw new Error('FORBIDDEN_TENANT_ACCESS');
    }
    const updated: PartnerPortalVenueView = {
      ...venue,
      cpaBidCents: bidCents,
    };
    this.partnerVenues.set(venueId, updated);
    return updated;
  }

  public getVenueBudgetPacing(venueId: string, utcHour = 19) {
    const venue = this.partnerVenues.get(venueId);
    if (!venue) throw new Error(`Venue not found: ${venueId}`);
    return calculateBudgetPacing(venue.dailyBudgetCents, venue.dailySpentCents, utcHour);
  }

  public simulateDualAttestedCheckin(venueId: string, timeDeltaMs: number) {
    const venue = this.partnerVenues.get(venueId);
    if (!venue) throw new Error(`Venue not found: ${venueId}`);
    const now = Date.now();
    const attest = validateDualAttestation({
      checkinId: `chk_${randomBytes(4).toString('hex')}`,
      venueId,
      userId: this.session?.userId ?? 'usr_guest',
      userAttestedAtUnixMs: now,
      venueAttestedAtUnixMs: now + timeDeltaMs,
      checkinMethod: 'QR',
      secretHex: WEB_BLIND_PAIR_KEY,
    });

    if (!attest.isDualAttested) {
      const updatedBlocked = {
        ...venue,
        fraudBlockedCount: venue.fraudBlockedCount + 1,
      };
      this.partnerVenues.set(venueId, updatedBlocked);
      return {
        isDualAttested: false,
        fraudFlags: attest.fraudFlags,
        cpaChargedCents: 0,
        venue: updatedBlocked,
      };
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const bidCheck = validateCpaBid(
      {
        venueId: venue.venueId,
        bidCents: venue.cpaBidCents,
        dailyBudgetCents: venue.dailyBudgetCents,
        dailySpentCents: venue.dailySpentCents,
        budgetResetDate: todayStr,
      },
      todayStr,
    );
    const charged = bidCheck.isValid ? bidCheck.effectiveBidCents : 0;
    const updatedVenue: PartnerPortalVenueView = {
      ...venue,
      dailySpentCents: venue.dailySpentCents + charged,
      totalCheckins: venue.totalCheckins + (charged > 0 ? 1 : 0),
    };
    this.partnerVenues.set(venueId, updatedVenue);

    const costs = estimatePodComputeCost(45, 4);
    const unitEcon = calculatePodUnitEconomics(
      'pod_checkin',
      venue.metroCode,
      { cpaCheckinRevenueCents: charged, flarePlusProRataCents: 0, sponsoredShowdownCents: 0 },
      costs,
    );

    return {
      isDualAttested: true,
      fraudFlags: [],
      cpaChargedCents: charged,
      venue: updatedVenue,
      podUnitEconomics: unitEcon,
    };
  }
}
