/**
 * FLARE Web Consumer App & B2B Partner Portal Comprehensive Types
 */

import type { FlareIconName, ResolvedIconRenderPlan } from '@flare/ui-tokens';
import type {
  ConstellationMemoryPayload,
  SealedConstellationMemory,
} from '@flare/shared';

export type ConsumerSurfaceId =
  | 'radar'              // Surface 1: 3D Spatial Radar, Hex Grid & Mutual Curiosity Gate
  | 'pod-room'           // Surface 2: 45m Ephemeral Campfire Pod, Binary Quorum Orb & Double-Blind Resonate
  | 'soundtrack-sync'    // Surface 3: +-5s Soundtrack Synchronicity & Music Twin Pods
  | 'showdown'           // Surface 4: 9:09 PM Cultural Showdown, Golden-Split & 60s App Clip Pass
  | 'constellation'      // Surface 5: AES-256-GCM Constellation Memory Vault & 1-Click Crypto-Shred
  | 'orbits'             // Surface 6: Concentric Orbits (15/150), Blind Open Door, Safe-Haven Midpoint & Alibi Call
  | 'partner-portal';    // Surface 7: B2B Third-Place Partner Venue Exchange & Dual-Attestation Terminal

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
  readonly shortCode: string;
  readonly iconName: FlareIconName;
}

export interface ResolvedWebNavItem extends WebNavRoute {
  readonly isActive: boolean;
  readonly iconPlan: ResolvedIconRenderPlan;
}

export interface RadarCapsuleNode {
  readonly capsuleId: string;
  readonly cellId: string;
  readonly kind: 'pod' | 'vortex' | 'music' | 'campus';
  readonly title: string;
  readonly maskedPreview: string;
  readonly unlockedTopic: string;
  readonly participantCount: number;
  readonly distanceMiles: number;
  readonly campusOnly: boolean;
  readonly modality: 'VOICE_WAVEFORM' | 'DUAL_LIVE_LENS' | 'LIVE_KEYSTROKE';
  readonly createdAtUnixMs: number;
}

export interface PodParticipantView {
  readonly userId: string;
  readonly displayName: string;
  readonly archetype: 'Spark Catalyst' | 'Warm Listener' | 'Storyteller' | 'Host';
  readonly trustAura: number;
  readonly azimuthDeg: number;
  readonly stereoPan: number;
  readonly isSpeaking: boolean;
  readonly myResonateCast: boolean;
  readonly isMutualSpark: boolean;
}

export interface PodChatMessageView {
  readonly messageId: string;
  readonly senderName: string;
  readonly senderRole: string;
  readonly text: string;
  readonly sentAtLabel: string;
  readonly kinematicsVerified: boolean;
}

export interface VaultCapsuleRecord {
  readonly memoryId: string;
  readonly createdLabel: string;
  readonly peerDisplayName: string;
  readonly memoryKind: ConstellationMemoryPayload['memoryKind'];
  readonly venueName: string;
  readonly spatialCellId: string;
  readonly sealed: SealedConstellationMemory;
  readonly isShredded: boolean;
  readonly decryptedPreview?: string;
}

export interface OrbitPeerView {
  readonly peerId: string;
  readonly displayName: string;
  readonly tier: 'INNER' | 'OUTER' | 'SPARK';
  readonly verifiedCollisions: number;
  readonly statusBeacon: string;
  readonly nominatedForInner: boolean;
  readonly peerNominatedYou: boolean;
}

export interface PartnerPortalVenueView {
  readonly venueId: string;
  readonly orgId: string;
  readonly ownerUserId: string;
  readonly venueName: string;
  readonly metroCode: string;
  readonly category: string;
  readonly spatialCellId: string;
  readonly cpaBidCents: number;
  readonly dailyBudgetCents: number;
  readonly dailySpentCents: number;
  readonly totalCheckins: number;
  readonly fraudBlockedCount: number;
}
