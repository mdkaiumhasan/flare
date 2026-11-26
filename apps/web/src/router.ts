/**
 * Flare Web Consumer App Router & All 6 Consumer Surface Controllers + B2B Partner Portal
 * Implements full Day/Night WCAG AA/AAA parity with @flare/ui-tokens, strict 1.5px Lucide/Phosphor
 * SVG icon resolution (zero emojis), H3 Hex Radar + Curiosity Gate, 45m Campfire Pod + Binary Quorum
 * Heartbeat + Double-Blind Resonate, Soundtrack Sync, 9:09 Showdown, AES-256-GCM Constellation Vault,
 * Concentric Orbits & Blind Open Door, and Tenant-Isolated B2B Partner Cafe Portal.
 */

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
  decodeServerHapticBroadcastFrame,
  computeCampfireSeatPosition,
  evaluateSoundtrackSync,
  calculateNextShowdownTime,
  computeGoldenSplitBalance,
  sealConstellationMemory,
  openConstellationMemory,
  computeBlindPairToken,
  deriveEpochSlot,
  calculateBudgetPacing,
  DUNBAR_INNER_ORBIT_MAX,
  DUNBAR_OUTER_ORBIT_MAX,
  type ConstellationMemoryPayload,
  type SealedConstellationMemory,
} from '@flare/shared';
import type {
  ConsumerSurfaceId,
  WebSessionState,
  WebNavRoute,
  ResolvedWebNavItem,
  PartnerPortalVenueView,
} from './types.js';

export class FlareWebRouter {
  private activeSurface: ConsumerSurfaceId = 'radar';
  private currentTheme: ThemeMode = 'night';
  private session: WebSessionState | null = null;
  private partnerVenues: Map<string, PartnerPortalVenueView> = new Map();
  private podResonateBallots: Map<string, Set<string>> = new Map();

  constructor(initialTheme: ThemeMode = 'night') {
    this.currentTheme = initialTheme;
    this.seedPartnerVenues();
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
      { id: 'radar', path: '/radar', label: 'Spatial Radar', iconName: 'radar-hex' },
      { id: 'pod-room', path: '/pod', label: 'Collision Pod', iconName: 'pod-campfire' },
      { id: 'soundtrack-sync', path: '/sync', label: 'Soundtrack Sync', iconName: 'music-twin' },
      { id: 'showdown', path: '/showdown', label: '9:09 Showdown', iconName: 'showdown-pulse' },
      { id: 'constellation', path: '/vault', label: 'Constellation Vault', iconName: 'constellation-vault' },
      { id: 'orbits', path: '/orbits', label: 'Concentric Orbits', iconName: 'orbit-concentric' },
      { id: 'partner-portal', path: '/partner', label: 'Partner Portal', iconName: 'safe-haven-pin' },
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

  // Surface 1: H3 Hex Radar & Mutual Curiosity Gate
  public computeRadarNeighborhood(lat: number, lng: number, holdCuriosityMs: number) {
    const fuzzed = fuzzCoordinates(lat, lng, 120);
    const centerCell = latLngToHexCell(fuzzed.fuzzedLat, fuzzed.fuzzedLng, 9);
    const ringCells = hexKRing(centerCell, 1);
    const isCuriosityUnlocked = holdCuriosityMs >= 3000;
    return {
      centerCell,
      ringCellCount: ringCells.length,
      isCuriosityUnlocked,
      gateIcon: resolveFlareIconRenderPlan({
        name: isCuriosityUnlocked ? 'curiosity-unlocked' : 'curiosity-locked',
        active: isCuriosityUnlocked,
      }),
    };
  }

  // Surface 2: 45m Campfire Pod Room, Binary Quorum Heartbeat & Double-Blind Resonate
  public buildCampfirePodState(podId: string, memberIds: readonly string[], holdingQuorum: boolean) {
    const seats = memberIds.map((userId, idx) => ({
      userId,
      ...computeCampfireSeatPosition(idx, memberIds.length),
    }));
    const heartbeatFrame = encodeClientHapticBinaryFrame({
      podId,
      holdingForQuorum: holdingQuorum,
      normalizedPressure: holdingQuorum ? 0.85 : 0.0,
      pulseBpm: 74,
      clientSentUnixMs: Date.now(),
    });
    return { podId, seats, heartbeatFrame };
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
    ballot.add(targetId); // Monotonic append-only ballot (anti-probe-and-retract)
    const reverseBallot = this.podResonateBallots.get(targetKey);
    return { isMutualSpark: reverseBallot?.has(voterId) ?? false };
  }

  // Surface 3: +-5s Soundtrack Synchronicity
  public checkSoundtrackTwin(myIsrc: string, myOffsetSec: number, peerIsrc: string, peerOffsetSec: number) {
    return evaluateSoundtrackSync(
      { isrc: myIsrc, offsetSec: myOffsetSec },
      { isrc: peerIsrc, offsetSec: peerOffsetSec },
    );
  }

  // Surface 4: 9:09 PM Cultural Showdown Arena
  public computeShowdownView(utcOffsetHours: number, votesA: number, votesB: number, nowUnixMs = Date.now()) {
    const schedule = calculateNextShowdownTime(utcOffsetHours, nowUnixMs);
    const split = computeGoldenSplitBalance(votesA, votesB);
    return { schedule, split };
  }

  // Surface 5: AES-256-GCM Constellation Memory Vault
  public sealVaultMemory(kmsKeyHex: string, userSalt: string, payload: ConstellationMemoryPayload): SealedConstellationMemory {
    return sealConstellationMemory(kmsKeyHex, userSalt, payload);
  }

  public openVaultMemory(kmsKeyHex: string, userSalt: string, sealed: SealedConstellationMemory): ConstellationMemoryPayload {
    return openConstellationMemory(kmsKeyHex, userSalt, sealed);
  }

  // Surface 6: Concentric Orbits & Double-Blind Open Door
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

  // Surface 7: B2B Partner Portal Actions (with CPA bounds, budget pacing & tenant check)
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
    return calculateBudgetPacing(
      venue.dailyBudgetCents,
      venue.dailySpentCents,
      utcHour,
    );
  }

  private seedPartnerVenues(): void {
    this.partnerVenues.set('venue_alibi_atx', {
      venueId: 'venue_alibi_atx',
      orgId: 'org_rainey_atx',
      ownerUserId: 'usr_patron_01',
      venueName: 'The Alibi Lounge',
      metroCode: 'ATX',
      cpaBidCents: 650,
      dailyBudgetCents: 15000,
      dailySpentCents: 4550,
      totalCheckins: 7,
    });
    this.partnerVenues.set('venue_roast_to', {
      venueId: 'venue_roast_to',
      orgId: 'org_queen_tor',
      ownerUserId: 'usr_partner_tor_02',
      venueName: 'Queen West Coffee Bar',
      metroCode: 'TOR',
      cpaBidCents: 500,
      dailyBudgetCents: 10000,
      dailySpentCents: 2500,
      totalCheckins: 5,
    });
  }
}
