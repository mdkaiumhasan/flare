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
  | 'talks'              // Surface 2: Enterprise Sovereign Direct Messaging ("Talks": Circle & Knocks)
  | 'notifications'      // Surface 3: Real-Time Privacy-Safe Notification Center & Unread Alerts
  | 'pod-room'           // Surface 4: 45m Ephemeral Campfire Pod, Binary Quorum Orb & Double-Blind Resonate
  | 'soundtrack-sync'    // Surface 5: +-5s Soundtrack Synchronicity & Music Twin Pods
  | 'showdown'           // Surface 6: 9:09 PM Cultural Showdown, Golden-Split & 60s App Clip Pass
  | 'constellation'      // Surface 7: AES-256-GCM Constellation Memory Vault & 1-Click Crypto-Shred
  | 'orbits'             // Surface 8: Concentric Orbits (15/150), Blind Open Door, Safe-Haven Midpoint & Alibi Call
  | 'partner-portal'     // Surface 9: B2B Third-Place Partner Venue Exchange & Dual-Attestation Terminal
  | 'profile';           // Surface 10: Sovereign Rich User Profile, Bio, Cover/Avatar, Work, Education & Public Directory

export type NotificationKind =
  | 'mutual_spark'
  | 'pod_join'
  | 'pod_quorum'
  | 'pod_message'
  | 'open_door'
  | 'inner_circle'
  | 'music_sync'
  | 'showdown_live'
  | 'dm_knock'
  | 'dm_accepted'
  | 'moderation_aura';

export type DmThreadStatus = 'CIRCLE_ACTIVE' | 'KNOCK_PENDING' | 'DECLINED' | 'BLOCKED';
export type DmInboxFolder = 'CIRCLE' | 'KNOCKS' | 'ARCHIVED';
export type DmMessageKind = 'TEXT' | 'VOICE' | 'PHOTO' | 'SYSTEM';
export type DmDeliveryState = 'SENDING' | 'SENT' | 'DELIVERED' | 'READ';
export type DmReactionCode = 'spark' | 'heart' | 'fire' | 'agree';

export interface DmMessageReactionSummary {
  readonly code: DmReactionCode;
  readonly count: number;
  readonly reactedByMe: boolean;
}

export interface DmMessageView {
  readonly messageId: string;
  readonly threadId: string;
  readonly seq: number;
  readonly clientMsgId: string;
  readonly senderUserId: string;
  readonly isMine: boolean;
  readonly kind: DmMessageKind;
  readonly text: string;
  readonly audioDataUrl: string | null;
  readonly audioDurationSec: number;
  readonly mediaDataUrl: string | null;
  readonly replyToMessageId: string | null;
  readonly replyPreviewText: string | null;
  readonly replySenderName: string | null;
  readonly deliveryState: DmDeliveryState;
  readonly createdAtUnixMs: number;
  readonly timeLabel: string;
  readonly deliveredAtUnixMs: number | null;
  readonly readAtUnixMs: number | null;
  readonly isEdited: boolean;
  readonly isUnsent: boolean;
  readonly integrityVerified: boolean;
  readonly reactions: readonly DmMessageReactionSummary[];
}

export interface DmThreadSummaryView {
  readonly threadId: string;
  readonly folder: DmInboxFolder;
  readonly status: DmThreadStatus;
  readonly isInitiator: boolean;
  readonly isBlockedByMe: boolean;
  readonly knockRemainingCount: number;
  readonly peerUserId: string;
  readonly peerHandle: string;
  readonly peerDisplayName: string;
  readonly peerAvatarDataUrl: string | null;
  readonly peerCityLabel: string;
  readonly peerHeadline: string;
  readonly peerConnectionTier: 'INNER' | 'OUTER' | 'NONE';
  readonly isPeerTyping: boolean;
  readonly isPinned: boolean;
  readonly isMuted: boolean;
  readonly unreadCount: number;
  readonly lastSeq: number;
  readonly peerLastDeliveredSeq: number;
  readonly peerLastReadSeq: number;
  readonly lastMessagePreview: string;
  readonly lastMessageKind: DmMessageKind | null;
  readonly lastMessageIsMine: boolean;
  readonly lastMessageDeliveryState: DmDeliveryState | null;
  readonly lastMessageAtUnixMs: number;
  readonly lastMessageTimeLabel: string;
}

export interface TalksOverviewState {
  readonly totalUnreadCount: number;
  readonly circleUnreadCount: number;
  readonly knocksUnreadCount: number;
  readonly activeThreadId: string | null;
  readonly threads: readonly DmThreadSummaryView[];
  readonly activeMessages: readonly DmMessageView[];
}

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
  readonly targetCapsuleId?: string | null;
  readonly postStatus?: 'PUBLISHED' | 'HIDDEN' | 'PENDING_REVIEW' | null;
  readonly auraDelta?: number | null;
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
  readonly modality: 'VOICE_WAVEFORM' | 'DUAL_LIVE_LENS' | 'LIVE_KEYSTROKE' | 'LIVE_VIDEO';
  readonly audioDataUrl?: string | null;
  readonly audioDurationSec?: number;
  readonly mediaDataUrl?: string | null;
  readonly mediaUrls?: readonly string[];
  readonly videoDataUrl?: string | null;
  readonly videoDurationSec?: number;
  readonly moderationStatus?: 'PUBLISHED' | 'HIDDEN' | 'PENDING_REVIEW';
  readonly moderationReason?: string | null;
  readonly isEdited?: boolean;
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
