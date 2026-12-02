/**
 * Flare Mobile Universal UI Architecture & Component Types
 * Defines the complete view model, node structure, and screen contracts
 * for production iOS & Android apps with 100% web UI/UX parity.
 */

import type { ThemeMode, FlareSemanticTheme } from '@flare/ui-tokens';
import type {
  MobilePrimarySurface,
  MobileProfileSubTab,
  MobileTalkReactionCode,
  MobileToastCardState,
  MobileLogoutConfirmationState,
  MobileTopBarSpec,
  MobileBottomTabBarSpec,
  MobileComposerLayoutSpec,
  MobileProfileLayoutSpec,
} from '../mobile-ui-ux.js';
import type {
  MobileUserAccount,
  MobileCapsule,
  MobileNotificationItem,
  MobileTalkThread,
  MobileTalkMessage,
  MobileMemberSearchHit,
} from '../mobile-app-client.js';

export interface FlareUiNode {
  readonly type: string;
  readonly props: Readonly<Record<string, unknown>>;
  readonly children: readonly FlareUiNode[];
  readonly key?: string;
  readonly testId?: string;
}

export interface MobileAppState {
  readonly theme: ThemeMode;
  readonly semanticTheme: FlareSemanticTheme;
  readonly isAuthenticated: boolean;
  readonly currentUser: MobileUserAccount | null;
  readonly activeSurface: MobilePrimarySurface;
  readonly profileSubTab: MobileProfileSubTab;
  readonly visitingHandle: string | null;
  readonly topSearchOpen: boolean;
  readonly topSearchQuery: string;
  readonly searchHits: readonly MobileMemberSearchHit[];
  readonly activeToast: MobileToastCardState | null;
  readonly logoutModal: MobileLogoutConfirmationState;
  readonly unreadNotificationsCount: number;
  readonly unreadTalksCount: number;
  readonly talksFolder: 'circle' | 'knocks';
  readonly activeTalkThreadId: string | null;
  readonly composerText: string;
  readonly composerModality: 'LIVE_KEYSTROKE' | 'VOICE_WAVEFORM' | 'DUAL_LIVE_LENS';
  readonly composerCampusOnly: boolean;
  readonly isRecordingVoice: boolean;
  readonly voiceAudioDataUrl: string | null;
  readonly voiceDurationSec: number;
  readonly cameraPhotoDataUrl: string | null;
  readonly isSubmittingPost: boolean;
  readonly isRefreshingFeed?: boolean;
  readonly isLoadingMoreFeed?: boolean;
  readonly hasMoreFeed?: boolean;
  readonly isUpdatingProfile?: boolean;
}

export interface MobileAppActions {
  setTheme(mode: ThemeMode): void;
  toggleTheme(): void;
  navigate(surface: MobilePrimarySurface): void;
  setProfileSubTab(subTab: MobileProfileSubTab): void;
  openSearch(): void;
  closeSearch(): void;
  updateSearchQuery(query: string): void;
  selectSearchHit(hit: MobileMemberSearchHit): void;
  showToast(message: string, isError?: boolean): void;
  dismissToast(): void;
  requestLogout(): void;
  cancelLogout(): void;
  confirmLogout(): void;
  register(input: {
    displayName: string;
    handle: string;
    password: string;
    city?: string;
    campusEmail?: string;
    bio?: string;
    over18Confirmed: boolean;
  }): Promise<void>;
  login(handle: string, password: string): Promise<void>;
  updateProfile(patch: Record<string, unknown>): Promise<void>;
  setComposerText(text: string): void;
  setComposerModality(modality: 'LIVE_KEYSTROKE' | 'VOICE_WAVEFORM' | 'DUAL_LIVE_LENS'): void;
  setComposerCampusOnly(campusOnly: boolean): void;
  setVoiceRecording?(recording: boolean): void;
  setVoiceData(audioDataUrl: string | null, durationSec: number): void;
  setCameraPhoto(mediaDataUrl: string | null): void;
  submitPost(): Promise<void>;
  refreshFeed?(): Promise<void>;
  loadMoreFeed?(): Promise<void>;
  setTalksFolder(folder: 'circle' | 'knocks'): void;
  openTalkThread(threadId: string): void;
  closeTalkThread(): void;
  sendTalkMessage(text: string, replyToMessageId?: string | null): Promise<void>;
  reactToTalkMessage(messageId: string, reaction: MobileTalkReactionCode): Promise<void>;
  respondToKnock(threadId: string, action: 'ACCEPT' | 'DECLINE' | 'BLOCK'): Promise<void>;
  markNotificationsRead(): Promise<void>;
  clearNotifications(): Promise<void>;
  joinPod(podId: string): Promise<void>;
  castPodSpark(podId: string, targetUserId: string): Promise<void>;
  triggerAlibiRescue(persona: number): Promise<void>;
}
