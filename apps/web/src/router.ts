/**
 * FLARE Web Consumer App Router & All 7 Interactive Surface Engines
 *
 * Implements:
 * - Full Day/Night WCAG AA/AAA parity with @flare/ui-tokens (Obsidian Carbon Night & Alabaster Precision Day)
 * - Strict 1.5px Lucide/Phosphor SVG icon resolution (0 emojis across all surfaces)
 * - Surface 1: H3 Hex Radar, .edu Campus Ring filter, Zero-Slop Flare Drop & 3s Mutual Curiosity Gate
 * - Surface 2: 45m Campfire Pod, 360-deg Spatial Audio Seating, Binary FH Quorum Heartbeat & Double-Blind Resonate
 * - Surface 3: +-5s Soundtrack Synchronicity & Music Twin Cluster Matcher
 * - Surface 4: 9:09 PM City Showdown, Empirical-Bayes Golden Split, District JSD & 60s Single-Use App Clip Pass
 * - Surface 5: AES-256-GCM Private Constellation Memory Vault, Live Decryption & 1-Click Crypto-Shredding
 * - Surface 6: Concentric Orbits (15/150 Dunbar Cap), Blind Open Door HMAC, Isochrone Safe-Haven Midpoint & CallKit Alibi
 * - Surface 7: Tenant-Isolated B2B Partner Cafe Portal ($3-$10 CPA Bidding, Budget Pacing & Dual-Attestation Anti-Fraud)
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
} from './types.js';

const WEB_DEMO_KMS_KEY = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
const WEB_DEMO_BLIND_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

export class FlareWebRouter {
  private activeSurface: ConsumerSurfaceId = 'radar';
  private currentTheme: ThemeMode = 'night';
  private session: WebSessionState | null = null;
  private partnerVenues: Map<string, PartnerPortalVenueView> = new Map();
  private podResonateBallots: Map<string, Set<string>> = new Map();

  // Interactive live state across all 7 surfaces
  private campusRingActive = false;
  private curiosityGateUnlocked = false;
  private radarCapsules: RadarCapsuleNode[] = [];
  private podQuorumLocked = false;
  private podRemainingSeconds = 2652; // 44m 12s
  private lastBinaryHeartbeatHex = '46 48 01 01 1f 40 00 4a';
  private podMessages: PodChatMessageView[] = [];
  private showdownVotesA = 9180;
  private showdownVotesB = 9540;
  private myShowdownChoice: 'A' | 'B' | null = null;
  private activePodPass: EphemeralPodPassData | null = null;
  private activePodPassRedeemed = false;
  private userMasterSalt = 'dek_salt_patron_vance_live_01';
  private isVaultCryptoShredded = false;
  private vaultCapsules: VaultCapsuleRecord[] = [];
  private orbitPeers: OrbitPeerView[] = [];
  private activeOpenDoorBeacon: {
    readonly peerName: string;
    readonly intent: string;
    readonly epochSlot: number;
    readonly blindTokenHex: string;
    readonly midpointVenueName: string;
    readonly midpointAddress: string;
    readonly midpointPerk: string;
    readonly myTravelMinutes: number;
    readonly cateScore: number;
  } | null = null;
  private activeAlibiCall: {
    readonly callId: string;
    readonly callerLabel: string;
    readonly persona: string;
    readonly openingLine: string;
    readonly triggeredAtLabel: string;
  } | null = null;

  constructor(initialTheme: ThemeMode = 'night') {
    this.currentTheme = initialTheme;
    this.seedPartnerVenues();
    this.seedInteractiveSurfaces();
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
      { id: 'radar', path: '/radar', shortCode: '01', label: 'Spatial Radar', iconName: 'radar-hex' },
      { id: 'pod-room', path: '/pod', shortCode: '02', label: '45m Campfire Pod', iconName: 'pod-campfire' },
      { id: 'soundtrack-sync', path: '/sync', shortCode: '03', label: 'Soundtrack Sync', iconName: 'music-twin' },
      { id: 'showdown', path: '/showdown', shortCode: '04', label: '9:09 Showdown', iconName: 'showdown-pulse' },
      { id: 'constellation', path: '/vault', shortCode: '05', label: 'Constellation Vault', iconName: 'constellation-vault' },
      { id: 'orbits', path: '/orbits', shortCode: '06', label: 'Concentric Orbits', iconName: 'orbit-concentric' },
      { id: 'partner-portal', path: '/partner', shortCode: '07', label: 'B2B Partner Portal', iconName: 'safe-haven-pin' },
    ];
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
  }): RadarCapsuleNode {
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
    if (cleanText.length < 4) {
      throw new Error('ZERO_SLOP_REJECTED: Live thought must be at least 4 characters');
    }
    const cell = latLngToHexCell(30.2672, -97.7431, 9);
    const created: RadarCapsuleNode = {
      capsuleId: `cap_${randomBytes(4).toString('hex')}`,
      cellId: cell.cellId,
      kind: input.campusOnly ? 'campus' : 'pod',
      title: input.campusOnly ? 'UT Austin .edu Live Pulse' : 'Downtown Austin Live Pod',
      maskedPreview: 'Encrypted Nearby Pulse • Hold 3s Mutual Curiosity Gate to reveal',
      unlockedTopic: cleanText,
      participantCount: 4,
      distanceMiles: 0.2,
      campusOnly: Boolean(input.campusOnly),
      modality: input.modality,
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

  public triggerQuorumResonanceLock(podId = 'pod_atx_rainey_01'): {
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
    const clean = text.trim();
    if (!clean) throw new Error('EMPTY_POD_MESSAGE');
    const msg: PodChatMessageView = {
      messageId: `msg_${randomBytes(4).toString('hex')}`,
      senderName: this.session?.displayName ?? 'You',
      senderRole: 'Host',
      text: clean,
      sentAtLabel: 'Just now',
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

  public getPodParticipantsView(podId = 'pod_atx_rainey_01'): readonly PodParticipantView[] {
    const myId = this.session?.userId ?? 'usr_patron_01';
    const roster: Array<{ id: string; name: string; role: PodParticipantView['archetype']; aura: number; speaking: boolean }> = [
      { id: 'usr_maya_01', name: 'Maya Lin', role: 'Spark Catalyst', aura: 96, speaking: true },
      { id: 'usr_leo_02', name: 'Leo Patel', role: 'Warm Listener', aura: 91, speaking: false },
      { id: 'usr_sara_03', name: 'Sara Vance', role: 'Storyteller', aura: 89, speaking: false },
      { id: myId, name: 'You (Host)', role: 'Host', aura: 92, speaking: false },
    ];
    const myBallot = this.podResonateBallots.get(`${podId}:${myId}`) ?? new Set<string>();
    return roster.map((r, idx) => {
      const seat = computeCampfireSeatPosition(idx, roster.length);
      const peerBallot = this.podResonateBallots.get(`${podId}:${r.id}`) ?? new Set<string>();
      const myCast = myBallot.has(r.id);
      const isMutual = myCast && peerBallot.has(myId);
      return {
        userId: r.id,
        displayName: r.name,
        archetype: r.role,
        trustAura: r.aura,
        azimuthDeg: seat.azimuthDeg,
        stereoPan: seat.stereoPan,
        isSpeaking: r.speaking,
        myResonateCast: myCast,
        isMutualSpark: isMutual,
      };
    });
  }

  // ── Surface 3: +-5s Soundtrack Synchronicity ──

  public checkSoundtrackTwin(myIsrc: string, myOffsetSec: number, peerIsrc: string, peerOffsetSec: number) {
    const match = evaluateSoundtrackSync(
      { isrc: myIsrc, offsetSec: myOffsetSec },
      { isrc: peerIsrc, offsetSec: peerOffsetSec },
    );
    const now = Date.now();
    const clusters = findSoundtrackClusters([
      { userId: this.session?.userId ?? 'usr_patron_01', isrc: myIsrc, offsetSec: myOffsetSec, reportedAtUnixMs: now },
      { userId: 'usr_maya_01', isrc: peerIsrc, offsetSec: peerOffsetSec, reportedAtUnixMs: now },
      { userId: 'usr_aria_04', isrc: myIsrc, offsetSec: myOffsetSec + 2, reportedAtUnixMs: now },
    ]);
    return { ...match, activeClusterCount: clusters.length, clusters };
  }

  // ── Surface 4: 9:09 PM Cultural Showdown Arena & 60s Ephemeral Pod Pass ──

  public computeShowdownView(utcOffsetHours: number, votesA: number, votesB: number, nowUnixMs = Date.now()) {
    const schedule = calculateNextShowdownTime(utcOffsetHours, nowUnixMs);
    const split = computeGoldenSplitBalance(votesA, votesB);
    const districtJsd = computeJensenShannonDivergence([44, 63, 51, 47], [56, 37, 49, 53]);
    return { schedule, split, districtJsd };
  }

  public submitShowdownVote(choice: 'A' | 'B'): {
    readonly choice: 'A' | 'B';
    readonly votesA: number;
    readonly votesB: number;
    readonly split: ReturnType<typeof computeGoldenSplitBalance>;
    readonly districtJsd: number;
  } {
    if (choice === 'A') {
      this.showdownVotesA += 1;
    } else {
      this.showdownVotesB += 1;
    }
    this.myShowdownChoice = choice;
    const split = computeGoldenSplitBalance(this.showdownVotesA, this.showdownVotesB);
    const districtJsd = computeJensenShannonDivergence(
      [44 + (choice === 'A' ? 1 : 0), 63, 51, 47],
      [56, 37 + (choice === 'B' ? 1 : 0), 49, 53],
    );
    return {
      choice,
      votesA: this.showdownVotesA,
      votesB: this.showdownVotesB,
      split,
      districtJsd,
    };
  }

  public mintEphemeralShowdownPass(): EphemeralPodPassData {
    const issuer = this.session?.userId ?? 'usr_patron_01';
    this.activePodPass = createEphemeralPodPass(issuer, 'pod_909_afterparty_atx', 60_000, Date.now());
    this.activePodPassRedeemed = false;
    return this.activePodPass;
  }

  public redeemActiveShowdownPass(tokenToRedeem?: string): { readonly isValid: boolean; readonly reason?: string } {
    if (!this.activePodPass) {
      return { isValid: false, reason: 'No active Pod Pass minted yet' };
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
    venueName: string;
    memoryKind: ConstellationMemoryPayload['memoryKind'];
    reflectionsText: string;
  }): VaultCapsuleRecord {
    if (this.isVaultCryptoShredded) {
      throw new Error('VAULT_CRYPTO_SHREDDED: Cannot seal new memories after irreversible erasure');
    }
    const memoryId = `mem_${randomBytes(4).toString('hex')}`;
    const cell = latLngToHexCell(30.2669, -97.7456, 9);
    const payload: ConstellationMemoryPayload = {
      memoryId,
      userAId: this.session?.userId ?? 'usr_patron_01',
      userBId: 'usr_maya_01',
      memoryKind: input.memoryKind,
      venueName: input.venueName,
      spatialCellId: cell.cellId,
      reflectionsText: input.reflectionsText,
      recordedAtUnixMs: Date.now(),
    };
    const sealed = sealConstellationMemory(WEB_DEMO_KMS_KEY, this.userMasterSalt, payload);
    const rec: VaultCapsuleRecord = {
      memoryId,
      createdLabel: 'Just now • Austin Metro',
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
    const opened = openConstellationMemory(WEB_DEMO_KMS_KEY, this.userMasterSalt, item.sealed);
    return {
      memoryId,
      decryptedText: opened.reflectionsText ?? 'Verified IRL Synchronicity Capsule',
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

  public nominateOrbitPeerForInner(peerId: string): OrbitPeerView {
    const idx = this.orbitPeers.findIndex((p) => p.peerId === peerId);
    if (idx < 0) throw new Error('ORBIT_PEER_NOT_FOUND');
    const peer = this.orbitPeers[idx]!;
    const nextTier = peer.peerNominatedYou ? 'INNER' : peer.tier;
    const updated: OrbitPeerView = {
      ...peer,
      nominatedForInner: true,
      tier: nextTier,
    };
    this.orbitPeers[idx] = updated;
    return updated;
  }

  public armInteractiveOpenDoorWithMidpoint(peerId: string, intent: string) {
    const peer = this.orbitPeers.find((p) => p.peerId === peerId) ?? this.orbitPeers[0]!;
    const myId = this.session?.userId ?? 'usr_patron_01';
    const innerCount = this.orbitPeers.filter((p) => p.tier === 'INNER').length;
    const outerCount = this.orbitPeers.filter((p) => p.tier === 'OUTER').length;
    const beacon = this.emitOpenDoorBlindBeacon(
      WEB_DEMO_BLIND_KEY,
      myId,
      peer.peerId,
      'fh3:r8:-2096:718',
      innerCount,
      outerCount,
    );
    const midpoint = selectIsochroneSafeHavenMidpoint({
      userALat: 30.2672,
      userALng: -97.7431,
      userBLat: 30.2895,
      userBLng: -97.7398,
      orbitTier: OrbitTier.ORBIT_TIER_INNER_ORBIT,
      mutualResonates: peer.verifiedCollisions,
      minTrustAura: 90,
      localHour24: 21,
    });
    this.activeOpenDoorBeacon = {
      peerName: peer.displayName,
      intent,
      epochSlot: beacon.epochSlot,
      blindTokenHex: beacon.blindBeaconToken,
      midpointVenueName: midpoint?.venue.venueName ?? 'Caffe Medici (Guadalupe Campus Edge)',
      midpointAddress: midpoint?.venue.addressLine ?? '2222 Guadalupe St, Austin, TX',
      midpointPerk: midpoint?.venue.perkSummary ?? '15% off pour-over & cortado pair',
      myTravelMinutes: midpoint?.offerForUserA.estimatedTravelMinutes ?? 6,
      cateScore: midpoint?.causalIrlUpliftCate ?? 0.84,
    };
    return this.activeOpenDoorBeacon;
  }

  public triggerInteractiveAlibiCall(persona: 'MOM' | 'ROOMMATE' | 'TEAM_LEAD') {
    const map = {
      MOM: {
        callerLabel: 'Mom (Mobile)',
        openingLine: 'Hey honey, sorry to interrupt—your dad locked himself out of the garage and we need your spare code right now.',
      },
      ROOMMATE: {
        callerLabel: 'Alex (Roommate)',
        openingLine: 'Yo, the building superintendent is outside our apartment door checking a water leak—can you head back in 5?',
      },
      TEAM_LEAD: {
        callerLabel: 'Sarah (On-Call Lead)',
        openingLine: 'Hey, sorry for the late ping—we have a P1 production latency alert on us-east-1 and need you on the bridge.',
      },
    } as const;
    const picked = map[persona] ?? map.ROOMMATE;
    this.activeAlibiCall = {
      callId: `alibi_${randomBytes(4).toString('hex')}`,
      callerLabel: picked.callerLabel,
      persona,
      openingLine: picked.openingLine,
      triggeredAtLabel: 'Incoming CallKit Audio • <280ms Latency',
    };
    return this.activeAlibiCall;
  }

  // ── Surface 7: B2B Partner Portal Actions (CPA Bidding, Pacing & Dual-Attestation Anti-Fraud) ──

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
      userId: this.session?.userId ?? 'usr_patron_01',
      userAttestedAtUnixMs: now,
      venueAttestedAtUnixMs: now + timeDeltaMs,
      checkinMethod: 'QR',
      secretHex: WEB_DEMO_BLIND_KEY,
    });

    if (!attest.isDualAttested) {
      this.partnerVenues.set(venueId, {
        ...venue,
        fraudBlockedCount: venue.fraudBlockedCount + 1,
      });
      return {
        isDualAttested: false,
        fraudFlags: attest.fraudFlags,
        cpaChargedCents: 0,
        venue: this.partnerVenues.get(venueId)!,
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

    const costs = estimatePodComputeCost(45, 5);
    const unitEcon = calculatePodUnitEconomics(
      'pod_atx_rainey_01',
      venue.metroCode,
      { cpaCheckinRevenueCents: charged, flarePlusProRataCents: 110, sponsoredShowdownCents: 45 },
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

  public getFullInteractiveSnapshot() {
    const myId = this.session?.userId ?? 'usr_patron_01';
    const radar = this.computeRadarNeighborhood(30.2672, -97.7431, this.curiosityGateUnlocked ? 3500 : 1200);
    const showdown = this.computeShowdownView(-6, this.showdownVotesA, this.showdownVotesB);
    return {
      theme: this.currentTheme,
      semanticTheme: this.getThemeTokens(),
      accessibility: this.verifyThemeAccessibility(),
      activeSurface: this.activeSurface,
      session: this.session,
      navigation: this.getResolvedNavigation(),
      radar,
      pod: {
        podId: 'pod_atx_rainey_01',
        quorumLocked: this.podQuorumLocked,
        remainingSeconds: this.podRemainingSeconds,
        lastBinaryHeartbeatHex: this.lastBinaryHeartbeatHex,
        participants: this.getPodParticipantsView('pod_atx_rainey_01'),
        messages: this.podMessages,
      },
      showdown: {
        ...showdown,
        votesA: this.showdownVotesA,
        votesB: this.showdownVotesB,
        myChoice: this.myShowdownChoice,
        activePodPass: this.activePodPass,
        activePodPassRedeemed: this.activePodPassRedeemed,
      },
      vault: {
        isCryptoShredded: this.isVaultCryptoShredded,
        saltFingerprint: this.userMasterSalt.slice(0, 22),
        capsules: this.vaultCapsules,
      },
      orbits: {
        innerMax: DUNBAR_INNER_ORBIT_MAX,
        outerMax: DUNBAR_OUTER_ORBIT_MAX,
        peers: this.orbitPeers,
        activeOpenDoorBeacon: this.activeOpenDoorBeacon,
        activeAlibiCall: this.activeAlibiCall,
      },
      partnerPortal: {
        currentOwnerId: myId,
        venues: this.listPartnerVenues().map((v) => ({
          ...v,
          pacing: this.getVenueBudgetPacing(v.venueId, 20),
        })),
      },
    };
  }

  private seedPartnerVenues(): void {
    this.partnerVenues.set('venue_alibi_atx', {
      venueId: 'venue_alibi_atx',
      orgId: 'org_rainey_atx',
      ownerUserId: 'usr_patron_01',
      venueName: 'Halcyon Coffee & Lounge (4th St)',
      metroCode: 'ATX',
      category: 'LATE_NIGHT_CAFE',
      spatialCellId: 'fh3:r9:-4191:1437',
      cpaBidCents: 650,
      dailyBudgetCents: 15000,
      dailySpentCents: 4550,
      totalCheckins: 7,
      fraudBlockedCount: 1,
    });
    this.partnerVenues.set('venue_medici_atx', {
      venueId: 'venue_medici_atx',
      orgId: 'org_rainey_atx',
      ownerUserId: 'usr_patron_01',
      venueName: 'Caffe Medici (Guadalupe Campus Edge)',
      metroCode: 'ATX',
      category: 'CAMPUS_COMMONS',
      spatialCellId: 'fh3:r9:-4192:1438',
      cpaBidCents: 550,
      dailyBudgetCents: 12000,
      dailySpentCents: 3300,
      totalCheckins: 6,
      fraudBlockedCount: 0,
    });
    this.partnerVenues.set('venue_roast_to', {
      venueId: 'venue_roast_to',
      orgId: 'org_queen_tor',
      ownerUserId: 'usr_partner_tor_02',
      venueName: "Balzac's Coffee Roasters (Toronto)",
      metroCode: 'TOR',
      category: 'LATE_NIGHT_CAFE',
      spatialCellId: 'fh3:r9:-1820:2910',
      cpaBidCents: 500,
      dailyBudgetCents: 10000,
      dailySpentCents: 2500,
      totalCheckins: 5,
      fraudBlockedCount: 0,
    });
  }

  private seedInteractiveSurfaces(): void {
    this.radarCapsules = [
      {
        capsuleId: 'cap_atx_01',
        cellId: 'fh3:r9:-4191:1437',
        kind: 'pod',
        title: '4th St Espresso & Product Architecture Pod',
        maskedPreview: 'Content masked by Mutual Reality Gate. Verify live presence (3s) to reveal nearby pod.',
        unlockedTopic: 'Anyone else rethinking their whole software architecture at 11 PM over decaf espresso at Halcyon?',
        participantCount: 4,
        distanceMiles: 0.3,
        campusOnly: false,
        modality: 'VOICE_WAVEFORM',
        createdAtUnixMs: Date.now() - 180_000,
      },
      {
        capsuleId: 'cap_atx_vortex_02',
        cellId: 'fh3:r9:-4190:1437',
        kind: 'vortex',
        title: 'Reality Vortex • 7 Attested Dual-Lens Cameras',
        maskedPreview: '5+ Secure-Enclave attested live cameras active in this H3 cell.',
        unlockedTopic: 'Surprise brass band playing outside South Congress courtyard right now — 7 live cameras synced.',
        participantCount: 7,
        distanceMiles: 0.6,
        campusOnly: false,
        modality: 'DUAL_LIVE_LENS',
        createdAtUnixMs: Date.now() - 95_000,
      },
      {
        capsuleId: 'cap_ut_edu_03',
        cellId: 'fh3:r9:-4192:1438',
        kind: 'campus',
        title: 'UT Austin .EDU Ring • PCL Late-Night Study Break',
        maskedPreview: 'Verified .edu Campus Ring capsule. Hold 3s Curiosity Gate to unlock.',
        unlockedTopic: 'Wrapping distributed systems lab at Medici Guadalupe — 4 seats open for late coffee.',
        participantCount: 5,
        distanceMiles: 0.4,
        campusOnly: true,
        modality: 'LIVE_KEYSTROKE',
        createdAtUnixMs: Date.now() - 120_000,
      },
    ];

    // Pre-cast Maya's vote toward usr_patron_01 so when the user clicks Resonate on Maya, it's an instant Mutual Spark!
    this.podResonateBallots.set('pod_atx_rainey_01:usr_maya_01', new Set(['usr_patron_01']));

    this.podMessages = [
      {
        messageId: 'msg_seed_1',
        senderName: 'Maya Lin',
        senderRole: 'Spark Catalyst',
        text: 'That Cosmic Glitch proximity alert gave me chills — I was at Caffe Medici at 9:14 AM!',
        sentAtLabel: '2m ago',
        kinematicsVerified: true,
      },
      {
        messageId: 'msg_seed_2',
        senderName: 'Leo Patel',
        senderRole: 'Warm Listener',
        text: 'Same block! Down to walk over to Halcyon on 4th St if we lock Quorum Resonance.',
        sentAtLabel: '1m ago',
        kinematicsVerified: true,
      },
    ];

    const seedMem1 = sealConstellationMemory(WEB_DEMO_KMS_KEY, this.userMasterSalt, {
      memoryId: 'mem_seed_atx_01',
      userAId: 'usr_patron_01',
      userBId: 'usr_maya_01',
      memoryKind: 'pod_communion',
      venueName: 'Halcyon Coffee & Lounge (4th St)',
      spatialCellId: 'fh3:r9:-4191:1437',
      reflectionsText: 'Rain 54F • 45-minute campfire pod extended by +15m Quorum Heartbeat Lock.',
      recordedAtUnixMs: Date.now() - 86_400_000,
    });
    const seedMem2 = sealConstellationMemory(WEB_DEMO_KMS_KEY, this.userMasterSalt, {
      memoryId: 'mem_seed_atx_02',
      userAId: 'usr_patron_01',
      userBId: 'usr_leo_02',
      memoryKind: 'safe_haven_meetup',
      venueName: 'Caffe Medici (Guadalupe Campus Edge)',
      spatialCellId: 'fh3:r9:-4192:1438',
      reflectionsText: 'Double-Blind Open Door match -> Isochrone Fair Midpoint espresso meetup.',
      recordedAtUnixMs: Date.now() - 172_800_000,
    });

    this.vaultCapsules = [
      {
        memoryId: 'mem_seed_atx_01',
        createdLabel: 'Nov 25 • 23:42 CST',
        peerDisplayName: 'Maya Lin',
        memoryKind: 'pod_communion',
        venueName: 'Halcyon Coffee & Lounge (4th St)',
        spatialCellId: 'fh3:r9:-4191:1437',
        sealed: seedMem1,
        isShredded: false,
      },
      {
        memoryId: 'mem_seed_atx_02',
        createdLabel: 'Nov 23 • 19:15 CST',
        peerDisplayName: 'Leo Patel',
        memoryKind: 'safe_haven_meetup',
        venueName: 'Caffe Medici (Guadalupe Campus Edge)',
        spatialCellId: 'fh3:r9:-4192:1438',
        sealed: seedMem2,
        isShredded: false,
      },
    ];

    this.orbitPeers = [
      {
        peerId: 'usr_maya_01',
        displayName: 'Maya Lin',
        tier: 'INNER',
        verifiedCollisions: 4,
        statusBeacon: 'Late-night architecture sprint @ 4th St',
        nominatedForInner: true,
        peerNominatedYou: true,
      },
      {
        peerId: 'usr_leo_02',
        displayName: 'Leo Patel',
        tier: 'OUTER',
        verifiedCollisions: 2,
        statusBeacon: 'Free for cortado or tacos near Guadalupe',
        nominatedForInner: false,
        peerNominatedYou: true, // When user nominates Leo, double-blind match promotes Leo to INNER!
      },
      {
        peerId: 'usr_sara_03',
        displayName: 'Sara Vance',
        tier: 'OUTER',
        verifiedCollisions: 1,
        statusBeacon: 'Listening to Khruangbin • East Austin',
        nominatedForInner: false,
        peerNominatedYou: false, // Unilateral nomination stays zero-leak pending!
      },
    ];
  }
}
