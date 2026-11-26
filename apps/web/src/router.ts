/**
 * Flare Web Consumer App Router & Surface Engine
 * Implements full Day/Night parity with @flare/ui-tokens, zero emojis, all 6 consumer surfaces + B2B Partner Portal.
 */

import {
  OBSIDIAN_CARBON_NIGHT,
  ALABASTER_PRECISION_DAY,
  resolveSemanticTheme,
  type ThemeMode,
  type FlareSemanticTheme,
} from '@flare/ui-tokens';
import type {
  ConsumerSurfaceId,
  WebSessionState,
  WebNavRoute,
  PartnerPortalVenueView,
} from './types.js';

export class FlareWebRouter {
  private activeSurface: ConsumerSurfaceId = 'radar';
  private currentTheme: ThemeMode = 'night';
  private session: WebSessionState | null = null;
  private partnerVenues: Map<string, PartnerPortalVenueView> = new Map();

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
      { id: 'radar', path: '/radar', label: 'Spatial Radar', iconName: 'radar' },
      { id: 'pod-room', path: '/pod', label: 'Collision Pod', iconName: 'flame' },
      { id: 'soundtrack-sync', path: '/sync', label: 'Soundtrack Sync', iconName: 'music' },
      { id: 'showdown', path: '/showdown', label: '9:09 Showdown', iconName: 'lightning' },
      { id: 'constellation', path: '/vault', label: 'Constellation Vault', iconName: 'sparkle' },
      { id: 'orbits', path: '/orbits', label: 'Concentric Orbits', iconName: 'users' },
      { id: 'partner-portal', path: '/partner', label: 'Partner Portal', iconName: 'store' },
    ];
  }

  // B2B Partner Portal Actions
  public listPartnerVenues(): readonly PartnerPortalVenueView[] {
    return Array.from(this.partnerVenues.values());
  }

  public updateVenueBid(venueId: string, bidCents: number): PartnerPortalVenueView {
    if (bidCents < 300 || bidCents > 1000) {
      throw new Error('CPA bid must be between 300 and 1000 cents ($3-$10)');
    }
    const venue = this.partnerVenues.get(venueId);
    if (!venue) {
      throw new Error(`Venue not found: ${venueId}`);
    }
    const updated: PartnerPortalVenueView = {
      ...venue,
      cpaBidCents: bidCents,
    };
    this.partnerVenues.set(venueId, updated);
    return updated;
  }

  private seedPartnerVenues(): void {
    this.partnerVenues.set('venue_alibi_atx', {
      venueId: 'venue_alibi_atx',
      venueName: 'The Alibi Lounge',
      metroCode: 'ATX',
      cpaBidCents: 650,
      dailyBudgetCents: 15000,
      dailySpentCents: 4550,
      totalCheckins: 7,
    });
    this.partnerVenues.set('venue_roast_to', {
      venueId: 'venue_roast_to',
      venueName: 'Queen West Coffee Bar',
      metroCode: 'TOR',
      cpaBidCents: 500,
      dailyBudgetCents: 10000,
      dailySpentCents: 2500,
      totalCheckins: 5,
    });
  }
}
