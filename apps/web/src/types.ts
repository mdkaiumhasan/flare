/**
 * FLARE Web Consumer App & B2B Partner Portal Comprehensive Types
 * Pure Production Edition — Zero Mock Data
 */

import type { FlareIconName, ResolvedIconRenderPlan } from '@flare/ui-tokens';
import type {
  ConstellationMemoryPayload,
  SealedConstellationMemory,
} from '@flare/shared';

export type ConsumerSurfaceId =
  | 'radar'              // Surface 1: Spatial Radar, Live Feed & Mutual Curiosity Gate
  | 'notifications'      // Surface 2: Real-Time Privacy-Safe Notification Center & Unread Alerts
  | 'pod-room'           // Surface 3: 45m Ephemeral Campfire Pod, Binary Quorum Orb & Double-Blind Resonate
  | 'soundtrack-sync'    // Surface 4: +-5s Soundtrack Synchronicity & Music Twin Pods
  | 'showdown'           // Surface 5: 9:09 PM Cultural Showdown, Golden-Split & 60s App Clip Pass
  | 'constellation'      // Surface 6: AES-256-GCM Constellation Memory Vault & 1-Click Crypto-Shred
  | 'orbits'             // Surface 7: Concentric Orbits (15/150), Blind Open Door, Safe-Haven Midpoint & Alibi Call
  | 'partner-portal'     // Surface 8: B2B Third-Place Partner Venue Exchange & Dual-Attestation Terminal
  | 'profile';           // Surface 9: Sovereign Rich User Profile, Bio, Cover/Avatar, Work, Education & Public Directory

export type NotificationKind =
  | 'mutual_spark'
  | 'pod_join'
  | 'pod_quorum'
  | 'pod_message'
  | 'open_door'
  | 'inner_circle'
  | 'music_sync'
  | 'showdown_live';

export interface UserNotificationItem {
  readonly notificationId: string;
  readonly kind: NotificationKind;
  readonly title: string;
  readonly body: string;
  readonly actorHandle?: string | null;
  readonly actorDisplayName?: string | null;
  readonly actorAvatarDataUrl?: string | null;
  readonly targetSurface: ConsumerSurfaceId;
  readonly targetPodId?: string | null;
  readonly isRead: boolean;
  readonly createdAtUnixMs: number;
  readonly createdLabel: string;
}

export type ProfileGender =
  | 'male'
  | 'female'
  | 'non-binary'
  | 'other'
  | 'prefer-not-to-say'
  | null;

export type ProfileRelationshipStatus =
  | 'single'
  | 'in-a-relationship'
  | 'engaged'
  | 'married'
  | 'complicated'
  | 'prefer-not-to-say'
  | null;

export type ProfileVisibility = 'public' | 'connections-only';

export interface UserProfileDetails {
  readonly avatarDataUrl: string | null;
  readonly coverPhotoDataUrl: string | null;
  readonly headline: string;
  readonly bio: string;
  readonly gender: ProfileGender;
  readonly pronouns: string;
  readonly birthday: string | null;
  readonly relationshipStatus: ProfileRelationshipStatus;
  readonly workplace: string;
  readonly jobTitle: string;
  readonly education: string;
  readonly highSchool: string;
  readonly hometown: string;
  readonly website: string;
  readonly phone: string;
  readonly languages: string;
  readonly interests: string;
  readonly profileVisibility: ProfileVisibility;
  readonly showContactInfo: boolean;
}

export interface UserProfileView extends UserProfileDetails {
  readonly userId: string;
  readonly handle: string;
  readonly displayName: string;
  readonly bioStatus: string;
  readonly cityLabel: string;
  readonly isVerifiedAdult: boolean;
  readonly campusDomain: string | null;
  readonly trustAura: number;
  readonly tier: 'FREE' | 'PLUS';
  readonly joinedAtLabel: string;
  readonly postCount: number;
  readonly connectionCount: number;
  readonly innerCircleCount: number;
  readonly isOwnProfile: boolean;
  readonly viewerConnectionTier: 'SELF' | 'INNER' | 'OUTER' | 'NONE';
  readonly isRestrictedByPrivacy: boolean;
  readonly recentPosts: readonly RadarCapsuleNode[];
}

export interface ProfileUpdateInput {
  readonly displayName?: string;
  readonly bioStatus?: string;
  readonly cityLabel?: string;
  readonly avatarDataUrl?: string | null;
  readonly coverPhotoDataUrl?: string | null;
  readonly headline?: string;
  readonly bio?: string;
  readonly gender?: ProfileGender;
  readonly pronouns?: string;
  readonly birthday?: string | null;
  readonly relationshipStatus?: ProfileRelationshipStatus;
  readonly workplace?: string;
  readonly jobTitle?: string;
  readonly education?: string;
  readonly highSchool?: string;
  readonly hometown?: string;
  readonly website?: string;
  readonly phone?: string;
  readonly languages?: string;
  readonly interests?: string;
  readonly profileVisibility?: ProfileVisibility;
  readonly showContactInfo?: boolean;
}

export interface WebSessionState {
  readonly userId: string;
  readonly handle?: string;
  readonly displayName: string;
  readonly avatarDataUrl?: string | null;
  readonly bioStatus?: string;
  readonly cityLabel?: string;
  readonly lat?: number;
  readonly lng?: number;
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
  readonly podId?: string;
  readonly cellId: string;
  readonly kind: 'pod' | 'vortex' | 'music' | 'campus';
  readonly title: string;
  readonly authorUserId?: string;
  readonly authorDisplayName?: string;
  readonly authorHandle?: string;
  readonly authorAvatarDataUrl?: string | null;
  readonly authorLocationLabel?: string;
  readonly maskedPreview: string;
  readonly unlockedTopic: string;
  readonly isUnlockedForViewer?: boolean;
  readonly participantCount: number;
  readonly distanceMiles: number;
  readonly campusOnly: boolean;
  readonly modality: 'VOICE_WAVEFORM' | 'DUAL_LIVE_LENS' | 'LIVE_KEYSTROKE';
  readonly audioDataUrl?: string | null;
  readonly audioDurationSec?: number;
  readonly mediaDataUrl?: string | null;
  readonly createdAtUnixMs: number;
}

export interface PodParticipantView {
  readonly userId: string;
  readonly handle?: string;
  readonly displayName: string;
  readonly archetype: 'Spark Catalyst' | 'Warm Listener' | 'Storyteller' | 'Host' | 'Member';
  readonly trustAura: number;
  readonly azimuthDeg: number;
  readonly stereoPan: number;
  readonly isSpeaking: boolean;
  readonly myResonateCast: boolean;
  readonly isMutualSpark: boolean;
}

export interface PodChatMessageView {
  readonly messageId: string;
  readonly senderUserId?: string;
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
  readonly handle?: string;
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
  readonly addressLine?: string;
  readonly perkSummary?: string;
  readonly spatialCellId: string;
  readonly cpaBidCents: number;
  readonly dailyBudgetCents: number;
  readonly dailySpentCents: number;
  readonly totalCheckins: number;
  readonly fraudBlockedCount: number;
}
