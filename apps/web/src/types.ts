/**
 * Flare Web Consumer & Partner Portal Types
 */

import type { FlareIconName, ResolvedIconRenderPlan } from '@flare/ui-tokens';

export type ConsumerSurfaceId =
  | 'radar'              // Surface 1: 3D Spatial Radar & Hex Grid
  | 'pod-room'           // Surface 2: 45m Ephemeral Pod Room & Quorum Orb
  | 'soundtrack-sync'    // Surface 3: +-5s Soundtrack Synchronicity
  | 'showdown'           // Surface 4: 9:09 PM Cultural Showdown
  | 'constellation'      // Surface 5: Encrypted Private Constellation Memory Vault
  | 'orbits'             // Surface 6: Concentric Orbit Dunbar Graph & Open Door
  | 'partner-portal';    // Surface 7: B2B Partner Venue Portal

export interface WebSessionState {
  readonly userId: string;
  readonly displayName: string;
  readonly isVerifiedAdult: boolean;
  readonly campusDomain: string | null;
  readonly trustAura: number;
  readonly token: string;
  readonly tier: 'FREE' | 'PLUS';
}

export interface WebNavRoute {
  readonly id: ConsumerSurfaceId;
  readonly path: string;
  readonly label: string;
  readonly iconName: FlareIconName;
}

export interface ResolvedWebNavItem extends WebNavRoute {
  readonly isActive: boolean;
  readonly iconPlan: ResolvedIconRenderPlan;
}

export interface PartnerPortalVenueView {
  readonly venueId: string;
  readonly orgId: string;
  readonly ownerUserId: string;
  readonly venueName: string;
  readonly metroCode: string;
  readonly cpaBidCents: number;
  readonly dailyBudgetCents: number;
  readonly dailySpentCents: number;
  readonly totalCheckins: number;
}
