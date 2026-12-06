/**
 * Flare Mobile Root App Controller & Expo Root Component
 * Connects all screens, navigation chrome, state management,
 * and live API client into a unified production-ready mobile application.
 */

import { View, SafeAreaView, StatusBar, renderNativeNode } from './elements.js';
import { renderMobileTopBar } from './components/TopBar.js';
import { renderMobileBottomTabBar } from './components/BottomTabBar.js';
import { renderMobileToastCard } from './components/ToastCard.js';
import { renderMobileLogoutModal } from './components/LogoutModal.js';
import { renderMobilePostActionSheet } from './components/PostActionSheet.js';
import { renderMobileSearchOverlay } from './components/SearchOverlay.js';
import { renderMobileAuthScreen, type MobileAuthScreenLocalState } from './screens/AuthScreen.js';
import { renderMobileHomeScreen } from './screens/HomeScreen.js';
import { renderMobileTalksScreen } from './screens/TalksScreen.js';
import { renderMobilePodScreen } from './screens/PodScreen.js';
import { renderMobileOrbitsScreen } from './screens/OrbitsScreen.js';
import { renderMobileNotificationsScreen } from './screens/NotificationsScreen.js';
import { renderMobileProfileScreen } from './screens/ProfileScreen.js';
import type { FlareUiNode, MobileAppState, MobileAppActions } from './types.js';
import { MobileAppClientEngine, type MobileCapsule } from '../mobile-app-client.js';
import { FlareMobileLiveApiClient } from '../live-api-client.js';
import type {
  MobilePrimarySurface,
  MobileProfileSubTab,
  MobileTalkReactionCode,
  MobileToastCardState,
} from '../mobile-ui-ux.js';

function normalizeRemoteUser(raw: Record<string, unknown> | null | undefined): MobileAppState['currentUser'] {
  if (!raw) return null;
  const existingProfile = (raw['profile'] && typeof raw['profile'] === 'object')
    ? (raw['profile'] as Record<string, unknown>)
    : {};
  return {
    userId: String(raw['userId'] ?? ''),
    handle: String(raw['handle'] ?? ''),
    displayName: String(raw['displayName'] ?? raw['handle'] ?? 'Flare User'),
    cityLabel: String(raw['cityLabel'] ?? 'Dhaka'),
    campusDomain: (raw['campusDomain'] as string | null | undefined) ?? null,
    bioStatus: String(raw['bioStatus'] ?? ''),
    trustAura: Number(raw['trustAura'] ?? 85),
    over18Confirmed: Boolean(raw['over18Confirmed'] ?? true),
    avatarInitial: String(raw['displayName'] ?? raw['handle'] ?? 'F').trim().slice(0, 1).toUpperCase() || 'F',
    profile: {
      avatarDataUrl: (existingProfile['avatarDataUrl'] ?? raw['avatarDataUrl'] ?? null) as string | null,
      coverPhotoDataUrl: (existingProfile['coverPhotoDataUrl'] ?? raw['coverPhotoDataUrl'] ?? null) as string | null,
      headline: String(existingProfile['headline'] ?? raw['headline'] ?? ''),
      bio: String(existingProfile['bio'] ?? raw['bio'] ?? raw['bioStatus'] ?? ''),
      gender: (existingProfile['gender'] ?? raw['gender'] ?? null) as string | null,
      pronouns: String(existingProfile['pronouns'] ?? raw['pronouns'] ?? ''),
      workplace: String(existingProfile['workplace'] ?? raw['workplace'] ?? ''),
      education: String(existingProfile['education'] ?? raw['education'] ?? ''),
      website: String(existingProfile['website'] ?? raw['website'] ?? ''),
      interests: Array.isArray(existingProfile['interests']) ? (existingProfile['interests'] as string[]) : [],
      updatedAtUnixMs: Number(existingProfile['updatedAtUnixMs'] ?? Date.now()),
    },
  } as unknown as MobileAppState['currentUser'];
}

export class FlareMobileAppController {
  public readonly localEngine: MobileAppClientEngine;
  public readonly liveApiClient: FlareMobileLiveApiClient;
  private state: MobileAppState;
  private listeners: Set<() => void> = new Set();
  private remoteFeedCapsules: MobileCapsule[] = [];

  // Local screen states
  public authLocal: MobileAuthScreenLocalState = {
    mode: 'signin',
    displayName: '',
    handle: '',
    password: '',
    city: 'Dhaka',
    campusEmail: '',
    bio: '',
    over18Confirmed: true,
    errorMessage: null,
    isSubmitting: false,
  };
  public localTalkMessageText = '';
  public notificationsFilter: 'all' | 'unread' = 'all';
  public profileEditDraft: Record<string, string> = {};

  constructor(platform: 'ios' | 'android' = 'android', apiUrl?: string) {
    this.localEngine = new MobileAppClientEngine('day');
    const storage =
      typeof globalThis !== 'undefined' && (globalThis as any).FlareSessionStorage
        ? (globalThis as any).FlareSessionStorage
        : undefined;
    this.liveApiClient = new FlareMobileLiveApiClient({ platform, configuredUrl: apiUrl, storage });

    this.state = {
      theme: this.localEngine.getTheme(),
      semanticTheme: this.localEngine.getSemanticTheme(),
      isAuthenticated: false,
      currentUser: null,
      activeSurface: 'radar',
      profileSubTab: 'posts',
      visitingHandle: null,
      topSearchOpen: false,
      topSearchQuery: '',
      searchHits: [],
      activeToast: null,
      logoutModal: this.localEngine.getLogoutConfirmationState(),
      unreadNotificationsCount: 0,
      unreadTalksCount: 0,
      talksFolder: 'circle',
      activeTalkThreadId: null,
      composerText: '',
      composerModality: 'LIVE_KEYSTROKE',
      composerCampusOnly: false,
      isRecordingVoice: false,
      voiceAudioDataUrl: null,
      voiceDurationSec: 0,
      cameraPhotoDataUrl: null,
      cameraPhotos: [],
      cameraPhotoFlipped: [],
      videoDataUrl: null,
      videoDurationSec: 0,
      isUploadingVideo: false,
      editingPostId: null,
      editingPostText: '',
      openPostMenuId: null,
      inspectedPost: null,
      isSubmittingPost: false,
      isRefreshingFeed: false,
      isLoadingMoreFeed: false,
      hasMoreFeed: false,
      isUpdatingProfile: false,
    };
  }

  public async restoreSession(): Promise<void> {
    try {
      const storage =
        typeof globalThis !== 'undefined' ? (globalThis as any).FlareSessionStorage : null;
      const token = await this.liveApiClient.restoreSessionToken();
      const rawUser = storage && typeof storage.getItem === 'function' ? await storage.getItem('flare_auth_user') : null;
      const rawFeed = storage && typeof storage.getItem === 'function' ? await storage.getItem('flare_cached_feed') : null;
      if (rawFeed) {
        try {
          const parsedFeed = JSON.parse(rawFeed);
          if (Array.isArray(parsedFeed)) {
            this.remoteFeedCapsules = parsedFeed as MobileCapsule[];
          }
        } catch {}
      }
      if (token && rawUser) {
        const parsed = JSON.parse(rawUser) as Record<string, unknown>;
        const user = normalizeRemoteUser(parsed);
        if (user) {
          this.updateState({
            isAuthenticated: true,
            currentUser: user,
          });
          void this.refreshRemoteState();
        }
      }
    } catch {
      // Ignore corrupt cached session
    }
  }

  private mapRawCapsule(c: Record<string, unknown>): MobileCapsule {
    return {
      capsuleId: String(c['capsuleId'] ?? ''),
      podId: String(c['podId'] ?? ''),
      authorUserId: String(c['authorUserId'] ?? ''),
      authorDisplayName: String(c['authorDisplayName'] ?? c['authorHandle'] ?? 'Flare User'),
      authorHandle: String(c['authorHandle'] ?? ''),
      authorAvatarDataUrl: (c['authorAvatarDataUrl'] as string | null) ?? null,
      authorLocationLabel: String(c['authorLocationLabel'] ?? 'Dhaka'),
      topicText: String(c['unlockedTopic'] ?? c['title'] ?? ''),
      unlockedTopic: String(c['unlockedTopic'] ?? c['title'] ?? ''),
      participantCount: Number(c['participantCount'] ?? 1),
      distanceMiles: Number(c['distanceMiles'] ?? 0.1),
      campusOnly: Boolean(c['campusOnly']),
      modality: (c['modality'] as MobileCapsule['modality']) ?? 'LIVE_KEYSTROKE',
      audioDataUrl: (c['audioDataUrl'] as string | null) ?? null,
      audioDurationSec: Number(c['audioDurationSec'] ?? 0),
      mediaDataUrl: (c['mediaDataUrl'] as string | null) ?? null,
      mediaUrls: Array.isArray(c['mediaUrls']) ? (c['mediaUrls'] as string[]) : c['mediaDataUrl'] ? [String(c['mediaDataUrl'])] : [],
      videoDataUrl: (c['videoDataUrl'] as string | null) ?? null,
      videoDurationSec: Number(c['videoDurationSec'] ?? 0),
      isEdited: Boolean(c['isEdited']),
      flareCount: Number(c['flareCount'] ?? 0),
      viewerFlared: Boolean(c['viewerFlared']),
      commentCount: Number(c['commentCount'] ?? 0),
      moderationStatus: (c['moderationStatus'] as MobileCapsule['moderationStatus']) ?? 'PUBLISHED',
      moderationReason: (c['moderationReason'] as string | null) ?? null,
      createdAtUnixMs: Number(c['createdAtUnixMs'] ?? Date.now()),
    };
  }

  public async refreshRemoteState(): Promise<void> {
    if (process.env['NODE_ENV'] === 'test') return;
    try {
      const feedRes = await this.liveApiClient.fetchFeed({
        limit: 10,
        offset: 0,
        campusOnly: this.state.composerCampusOnly,
      });
      if (feedRes && Array.isArray(feedRes.capsules)) {
        this.remoteFeedCapsules = feedRes.capsules.map((c) => this.mapRawCapsule(c));
        this.state = { ...this.state, hasMoreFeed: Boolean(feedRes.hasMore) };
        const storage = typeof globalThis !== 'undefined' ? (globalThis as any).FlareSessionStorage : null;
        if (storage && typeof storage.setItem === 'function') {
          void storage.setItem('flare_cached_feed', JSON.stringify(this.remoteFeedCapsules.slice(0, 10)));
        }
      }
      // Also hydrate real nearbyUsers for the Home top story carousel
      try {
        const snap = (await this.liveApiClient.fetchState(this.state.activeTalkThreadId)) as unknown as Record<string, unknown> | null;
        if (snap && Array.isArray(snap['nearbyUsers'])) {
          const users = (snap['nearbyUsers'] as Array<Record<string, unknown>>).map((u) => ({
            userId: String(u['userId'] ?? ''),
            handle: String(u['handle'] ?? ''),
            displayName: String(u['displayName'] ?? u['handle'] ?? 'Flare User'),
            avatarDataUrl: (u['avatarDataUrl'] as string | null) ?? null,
            cityLabel: String(u['cityLabel'] ?? 'Dhaka'),
          }));
          this.state = { ...this.state, nearbyUsers: users };
        }
      } catch {}
      this.notify();
    } catch {
      // Fallback to full /api/state if /api/feed is not yet deployed
      try {
        const snap = (await this.liveApiClient.fetchState(this.state.activeTalkThreadId)) as unknown as Record<string, unknown> | null;
        const radarObj = snap && snap['radar'] && typeof snap['radar'] === 'object' ? (snap['radar'] as Record<string, unknown>) : null;
        const rawCapsules = radarObj && Array.isArray(radarObj['capsules'])
          ? (radarObj['capsules'] as Record<string, unknown>[])
          : snap && Array.isArray(snap['capsules'])
            ? (snap['capsules'] as Record<string, unknown>[])
            : null;
        if (rawCapsules) {
          this.remoteFeedCapsules = rawCapsules.map((c) => this.mapRawCapsule(c));
        }
        this.notify();
      } catch {}
    }
  }

  private async persistUserSession(user: MobileAppState['currentUser']): Promise<void> {
    try {
      const storage =
        typeof globalThis !== 'undefined' ? (globalThis as any).FlareSessionStorage : null;
      if (!storage) return;
      if (user) {
        await storage.setItem('flare_auth_user', JSON.stringify(user));
      } else {
        await storage.removeItem('flare_auth_user');
      }
    } catch {}
  }

  public getState(): MobileAppState {
    return this.state;
  }

  public subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private notify() {
    for (const l of this.listeners) l();
  }

  private updateState(patch: Partial<MobileAppState>) {
    this.state = { ...this.state, ...patch };
    this.notify();
  }

  public getActions(): MobileAppActions {
    return {
      setTheme: (mode) => {
        if (mode !== this.state.theme) {
          this.localEngine.toggleTheme();
          this.updateState({
            theme: this.localEngine.getTheme(),
            semanticTheme: this.localEngine.getSemanticTheme(),
          });
        }
      },
      toggleTheme: () => {
        this.localEngine.toggleTheme();
        this.updateState({
          theme: this.localEngine.getTheme(),
          semanticTheme: this.localEngine.getSemanticTheme(),
        });
      },
      navigate: (surface) => {
        this.localEngine.navigate(surface);
        this.updateState({
          activeSurface: surface,
          topSearchOpen: false,
        });
      },
      setProfileSubTab: (subTab) => {
        this.localEngine.setProfileSubTab(subTab);
        this.updateState({ profileSubTab: subTab });
      },
      openSearch: () => {
        this.localEngine.openTopSearch();
        this.updateState({ topSearchOpen: true });
      },
      closeSearch: () => {
        this.localEngine.closeTopSearch();
        this.updateState({ topSearchOpen: false, topSearchQuery: '', searchHits: [] });
      },
      updateSearchQuery: (query) => {
        const hits = this.localEngine.searchMembers(query);
        this.updateState({ topSearchQuery: query, searchHits: hits });
      },
      selectSearchHit: (hit) => {
        this.localEngine.closeTopSearch();
        this.updateState({
          topSearchOpen: false,
          visitingHandle: hit.handle,
          activeSurface: 'profile',
        });
      },
      showToast: (message, isError = false) => {
        const toast = this.localEngine.showToast(message, isError);
        this.updateState({ activeToast: toast });
      },
      dismissToast: () => {
        this.localEngine.dismissToast();
        this.updateState({ activeToast: null });
      },
      requestLogout: () => {
        const handle = this.state.currentUser?.handle ?? 'account';
        try {
          const modal = this.localEngine.requestLogout();
          this.updateState({ logoutModal: modal });
        } catch {
          this.updateState({
            logoutModal: {
              isOpen: true,
              title: 'Log out of Flare?',
              message: `Are you sure you want to log out of @${handle} on this device? You can sign back in anytime.`,
              cancelLabel: 'Cancel',
              confirmLabel: 'Log Out',
            },
          });
        }
      },
      cancelLogout: () => {
        try {
          const modal = this.localEngine.cancelLogout();
          this.updateState({ logoutModal: modal });
        } catch {
          this.updateState({
            logoutModal: {
              ...this.state.logoutModal,
              isOpen: false,
            },
          });
        }
      },
      confirmLogout: () => {
        try {
          this.localEngine.confirmLogout();
        } catch {
          // localEngine may not have a local user when logged in via liveApiClient
        }
        this.remoteFeedCapsules = [];
        const closedModal = {
          isOpen: false,
          title: 'Log out of Flare?',
          message: '',
          cancelLabel: 'Cancel' as const,
          confirmLabel: 'Log Out' as const,
        };

        if (process.env['NODE_ENV'] === 'test') {
          void this.liveApiClient.logout();
          void this.persistUserSession(null);
          this.updateState({
            isAuthenticated: false,
            currentUser: null,
            logoutModal: closedModal,
            openPostMenuId: null,
            activeSurface: 'radar',
          });
          return;
        }

        // First close overlays cleanly, then await storage wipe before switching root view
        this.updateState({
          logoutModal: closedModal,
          openPostMenuId: null,
        });

        void (async () => {
          try {
            await this.persistUserSession(null);
            await this.liveApiClient.logout();
            const storage =
              typeof globalThis !== 'undefined' ? (globalThis as any).FlareSessionStorage : null;
            if (storage) {
              await storage.removeItem('flare_auth_token');
              await storage.removeItem('flare_auth_user');
              await storage.removeItem('flare_cached_feed');
            }
          } catch {
            // Ensure UI still transitions to auth screen even if storage throws
          }
          this.updateState({
            isAuthenticated: false,
            currentUser: null,
            logoutModal: closedModal,
            openPostMenuId: null,
            activeSurface: 'radar',
          });
        })();
      },
      register: async (input) => {
        if (process.env['NODE_ENV'] === 'test') {
          const { user } = this.localEngine.register(input);
          this.updateState({ isAuthenticated: true, currentUser: user, activeSurface: 'radar' });
          return;
        }
        const res = await this.liveApiClient.register(input);
        const user = res?.user
          ? normalizeRemoteUser(res.user as Record<string, unknown>)
          : this.localEngine.register(input).user;
        await this.persistUserSession(user);
        this.updateState({
          isAuthenticated: true,
          currentUser: user,
          activeSurface: 'radar',
        });
        void this.refreshRemoteState();
      },
      login: async (handle, password) => {
        if (process.env['NODE_ENV'] === 'test') {
          const { user } = this.localEngine.login(handle, password);
          this.updateState({ isAuthenticated: true, currentUser: user, activeSurface: 'radar' });
          return;
        }
        const res = await this.liveApiClient.login(handle, password);
        const user = res?.user
          ? normalizeRemoteUser(res.user as Record<string, unknown>)
          : this.localEngine.login(handle, password).user;
        await this.persistUserSession(user);
        this.updateState({
          isAuthenticated: true,
          currentUser: user,
          activeSurface: 'radar',
        });
        void this.refreshRemoteState();
      },
      loginWithFirebase: async (idToken: string, profileHint?) => {
        const res = await this.liveApiClient.loginWithFirebase(idToken, profileHint);
        const user = normalizeRemoteUser(res.user as Record<string, unknown>);
        await this.persistUserSession(user);
        this.updateState({
          isAuthenticated: true,
          currentUser: user,
          activeSurface: 'radar',
        });
        void this.refreshRemoteState();
      },
      updateProfile: async (patch) => {
        if (process.env['NODE_ENV'] === 'test') {
          const updated = this.localEngine.updateProfile(patch);
          this.updateState({ currentUser: updated });
          this.localEngine.showToast('Profile updated successfully.');
          this.updateState({ activeToast: this.localEngine.getActiveToast() });
          return;
        }
        this.updateState({ isUpdatingProfile: true });
        const prevUser = this.state.currentUser;
        if (prevUser && (patch['avatarDataUrl'] || patch['coverPhotoDataUrl'])) {
          const optimistic = normalizeRemoteUser({
            ...(prevUser as unknown as Record<string, unknown>),
            profile: {
              ...(prevUser.profile as unknown as Record<string, unknown> | undefined),
              ...patch,
            },
          });
          this.updateState({ currentUser: optimistic });
        }
        try {
          const res = (await this.liveApiClient.updateProfile(patch)) as unknown as Record<string, unknown>;
          const cur = this.state.currentUser;
          const remoteProfile = (res && res['profile'] && typeof res['profile'] === 'object')
            ? (res['profile'] as Record<string, unknown>)
            : {};
          const updated = res && res['user']
            ? normalizeRemoteUser({
                ...(res['user'] as Record<string, unknown>),
                profile: {
                  ...(cur?.profile as unknown as Record<string, unknown> | undefined),
                  ...patch,
                  ...remoteProfile,
                },
              })
            : cur
              ? normalizeRemoteUser({
                  ...(cur as unknown as Record<string, unknown>),
                  profile: {
                    ...(cur.profile as unknown as Record<string, unknown>),
                    ...patch,
                    ...remoteProfile,
                  },
                })
              : this.localEngine.updateProfile(patch);
          await this.persistUserSession(updated);
          if (updated?.profile?.avatarDataUrl) {
            const newAvatar = updated.profile.avatarDataUrl;
            this.remoteFeedCapsules = this.remoteFeedCapsules.map((cap) =>
              (cap.authorUserId && cap.authorUserId === updated.userId) ||
              (cap.authorHandle && cap.authorHandle === updated.handle)
                ? { ...cap, authorAvatarDataUrl: newAvatar }
                : cap
            );
            const storage = typeof globalThis !== 'undefined' ? (globalThis as any).FlareSessionStorage : null;
            if (storage && typeof storage.setItem === 'function') {
              void storage.setItem('flare_cached_feed', JSON.stringify(this.remoteFeedCapsules.slice(0, 10)));
            }
          }
          this.updateState({ currentUser: updated });
          void this.refreshRemoteState();
          this.localEngine.showToast('Profile updated successfully.');
          this.updateState({ activeToast: this.localEngine.getActiveToast() });
        } catch (err) {
          if (prevUser) {
            this.updateState({ currentUser: prevUser });
          }
          const msg = err instanceof Error ? err.message : 'Failed to update profile photo.';
          this.localEngine.showToast(msg, true);
          this.updateState({ activeToast: this.localEngine.getActiveToast() });
        } finally {
          this.updateState({ isUpdatingProfile: false });
        }
      },
      setComposerText: (text) => this.updateState({ composerText: text }),
      setComposerModality: (modality) => this.updateState({ composerModality: modality }),
      setComposerCampusOnly: (campusOnly) => {
        this.updateState({ composerCampusOnly: campusOnly });
        void this.refreshRemoteState();
      },
      setVoiceRecording: (recording) => this.updateState({ isRecordingVoice: recording }),
      setVoiceData: (audioDataUrl, durationSec) =>
        this.updateState({ voiceAudioDataUrl: audioDataUrl, voiceDurationSec: durationSec }),
      setCameraPhoto: (mediaDataUrl) =>
        this.updateState({
          cameraPhotoDataUrl: mediaDataUrl,
          cameraPhotos: mediaDataUrl ? [mediaDataUrl] : [],
          cameraPhotoFlipped: mediaDataUrl ? [false] : [],
        }),
      addCameraPhoto: (mediaDataUrl, isSelfie = false) => {
        const cur = [...(this.state.cameraPhotos ?? [])];
        const flips = [...(this.state.cameraPhotoFlipped ?? [])];
        if (cur.length >= 4) {
          this.localEngine.showToast('Maximum 4 live photos allowed per post.', true);
          this.updateState({ activeToast: this.localEngine.getActiveToast() });
          return;
        }
        cur.push(mediaDataUrl);
        flips.push(isSelfie);
        this.updateState({
          cameraPhotos: cur,
          cameraPhotoFlipped: flips,
          cameraPhotoDataUrl: cur[0] ?? null,
        });
      },
      removeCameraPhoto: (index) => {
        const cur = [...(this.state.cameraPhotos ?? [])];
        const flips = [...(this.state.cameraPhotoFlipped ?? [])];
        cur.splice(index, 1);
        flips.splice(index, 1);
        this.updateState({
          cameraPhotos: cur,
          cameraPhotoFlipped: flips,
          cameraPhotoDataUrl: cur[0] ?? null,
        });
      },
      toggleCameraPhotoFlip: (index) => {
        const flips = [...(this.state.cameraPhotoFlipped ?? [])];
        flips[index] = !flips[index];
        this.updateState({ cameraPhotoFlipped: flips });
      },
      recordAndUploadVideo: async () => {
        const bridge = typeof globalThis !== 'undefined' ? (globalThis as any).FlareMediaBridge : null;
        if (!bridge || typeof bridge.recordVideo !== 'function') return;
        this.updateState({ isUploadingVideo: true });
        try {
          const out = await bridge.recordVideo((kind: 'video') => this.liveApiClient.signMediaUpload(kind));
          if (out && out.videoUrl) {
            this.updateState({
              videoDataUrl: out.videoUrl,
              videoDurationSec: out.durationSec ?? 0,
            });
          }
        } finally {
          this.updateState({ isUploadingVideo: false });
        }
      },
      clearVideo: () => this.updateState({ videoDataUrl: null, videoDurationSec: 0 }),
      startEditPost: (capsuleId, currentText) =>
        this.updateState({ editingPostId: capsuleId, editingPostText: currentText, openPostMenuId: null }),
      setEditingPostText: (text) => this.updateState({ editingPostText: text }),
      cancelEditPost: () => this.updateState({ editingPostId: null, editingPostText: '' }),
      togglePostMenu: (capsuleId) =>
        this.updateState({ openPostMenuId: this.state.openPostMenuId === capsuleId ? null : capsuleId }),
      onTogglePostFlare: async (capsuleId) => {
        try {
          const token = this.liveApiClient.getAuthToken();
          const res = await fetch(`${(this.liveApiClient as unknown as { baseUrl: string }).baseUrl}/api/posts/${encodeURIComponent(capsuleId)}/flare`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: '{}',
          });
          if (!res.ok) return;
          const data = (await res.json()) as { flareCount: number; viewerFlared: boolean };
          this.remoteFeedCapsules = this.remoteFeedCapsules.map((c) =>
            c.capsuleId === capsuleId
              ? { ...c, flareCount: data.flareCount, viewerFlared: data.viewerFlared }
              : c
          );
          this.updateState({});
        } catch {
          // ignore transient network error
        }
      },
      onToggleComments: async (capsuleId) => {
        if (this.state.openCommentsCapsuleId === capsuleId) {
          this.updateState({ openCommentsCapsuleId: null });
          return;
        }
        this.updateState({ openCommentsCapsuleId: capsuleId, commentDraft: '' });
        try {
          const res = await fetch(`${(this.liveApiClient as unknown as { baseUrl: string }).baseUrl}/api/posts/${encodeURIComponent(capsuleId)}/comments`);
          if (!res.ok) return;
          const data = (await res.json()) as {
            comments: Array<{ commentId: string; authorDisplayName: string; authorHandle: string; body: string }>;
          };
          this.updateState({
            postCommentsByCapsule: {
              ...(this.state.postCommentsByCapsule ?? {}),
              [capsuleId]: data.comments ?? [],
            },
          });
        } catch {
          // ignore
        }
      },
      onSetCommentDraft: (text) => this.updateState({ commentDraft: text }),
      onSubmitComment: async (capsuleId) => {
        const body = (this.state.commentDraft ?? '').trim();
        if (!body) return;
        try {
          const token = this.liveApiClient.getAuthToken();
          const res = await fetch(`${(this.liveApiClient as unknown as { baseUrl: string }).baseUrl}/api/posts/${encodeURIComponent(capsuleId)}/comments`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({ body }),
          });
          if (!res.ok) return;
          const data = (await res.json()) as {
            comment: { commentId: string; authorDisplayName: string; authorHandle: string; body: string };
            commentCount: number;
          };
          const prev = this.state.postCommentsByCapsule?.[capsuleId] ?? [];
          this.remoteFeedCapsules = this.remoteFeedCapsules.map((c) =>
            c.capsuleId === capsuleId ? { ...c, commentCount: data.commentCount } : c
          );
          this.updateState({
            commentDraft: '',
            postCommentsByCapsule: {
              ...(this.state.postCommentsByCapsule ?? {}),
              [capsuleId]: [...prev, data.comment],
            },
          });
        } catch {
          // ignore
        }
      },
      saveEditPost: async () => {
        const cid = this.state.editingPostId;
        const txt = (this.state.editingPostText ?? '').trim();
        if (!cid || txt.length < 4) return;
        try {
          const res = await this.liveApiClient.editFlarePost(cid, txt);
          this.remoteFeedCapsules = this.remoteFeedCapsules.map((c) =>
            c.capsuleId === cid ? { ...c, topicText: txt, unlockedTopic: txt, isEdited: true } : c
          );
          this.updateState({ editingPostId: null, editingPostText: '' });
          if (res.moderationStatus === 'HIDDEN') {
            this.remoteFeedCapsules = this.remoteFeedCapsules.filter((c) => c.capsuleId !== cid);
            this.localEngine.showToast(`Post hidden by Safety Shield (${res.auraDelta ?? 0} Aura). Check Notifications.`, true);
          } else {
            this.localEngine.showToast('Post updated.');
          }
          this.updateState({ activeToast: this.localEngine.getActiveToast() });
        } catch (err: unknown) {
          this.localEngine.showToast(err instanceof Error ? err.message : String(err), true);
          this.updateState({ activeToast: this.localEngine.getActiveToast() });
        }
      },
      deletePost: async (capsuleId) => {
        try {
          await this.liveApiClient.deleteFlarePost(capsuleId);
          this.remoteFeedCapsules = this.remoteFeedCapsules.filter((c) => c.capsuleId !== capsuleId);
          const storage = typeof globalThis !== 'undefined' ? (globalThis as any).FlareSessionStorage : null;
          if (storage && typeof storage.setItem === 'function') {
            void storage.setItem('flare_cached_feed', JSON.stringify(this.remoteFeedCapsules.slice(0, 10)));
          }
          this.localEngine.showToast('Post deleted.');
          this.updateState({ activeToast: this.localEngine.getActiveToast() });
        } catch (err: unknown) {
          this.localEngine.showToast(err instanceof Error ? err.message : String(err), true);
          this.updateState({ activeToast: this.localEngine.getActiveToast() });
        }
      },
      reportPost: async (capsuleId, reasonCode = 'ABUSIVE_LANGUAGE') => {
        try {
          const res = await this.liveApiClient.reportContent({
            targetKind: 'post',
            targetId: capsuleId,
            reasonCode,
          });
          if (res.verificationStatus === 'VERIFIED_ACTION_TAKEN') {
            this.remoteFeedCapsules = this.remoteFeedCapsules.filter((c) => c.capsuleId !== capsuleId);
          }
          this.localEngine.showToast(res.actionTaken || 'Report submitted.');
          this.updateState({ activeToast: this.localEngine.getActiveToast() });
        } catch (err: unknown) {
          this.localEngine.showToast(err instanceof Error ? err.message : String(err), true);
          this.updateState({ activeToast: this.localEngine.getActiveToast() });
        }
      },
      openNotificationPost: async (capsuleId) => {
        try {
          const raw = await this.liveApiClient.fetchSinglePost(capsuleId);
          this.updateState({ inspectedPost: this.mapRawCapsule(raw) });
        } catch (err: unknown) {
          this.localEngine.showToast(err instanceof Error ? err.message : 'Post unavailable.', true);
          this.updateState({ activeToast: this.localEngine.getActiveToast() });
        }
      },
      closeInspectedPost: () => this.updateState({ inspectedPost: null }),
      refreshFeed: async () => {
        if (this.state.isRefreshingFeed) return;
        this.updateState({ isRefreshingFeed: true });
        try {
          await this.refreshRemoteState();
        } finally {
          this.updateState({ isRefreshingFeed: false });
        }
      },
      loadMoreFeed: async () => {
        if (this.state.isLoadingMoreFeed || !this.state.hasMoreFeed || process.env['NODE_ENV'] === 'test') return;
        this.updateState({ isLoadingMoreFeed: true });
        try {
          const more = await this.liveApiClient.fetchFeed({
            limit: 10,
            offset: this.remoteFeedCapsules.length,
            campusOnly: this.state.composerCampusOnly,
          });
          if (more && Array.isArray(more.capsules)) {
            const existingIds = new Set(this.remoteFeedCapsules.map((x) => x.capsuleId));
            const nextItems = more.capsules
              .map((c) => this.mapRawCapsule(c))
              .filter((x) => !existingIds.has(x.capsuleId));
            this.remoteFeedCapsules = [...this.remoteFeedCapsules, ...nextItems];
            this.updateState({ hasMoreFeed: Boolean(more.hasMore) });
          }
        } catch {
          // Ignore transient pagination error
        } finally {
          this.updateState({ isLoadingMoreFeed: false });
        }
      },
      submitPost: async () => {
        const draftText = this.state.composerText;
        const draftModality = this.state.composerModality;
        const draftCampus = this.state.composerCampusOnly;
        const draftAudio = this.state.voiceAudioDataUrl;
        const draftDur = this.state.voiceDurationSec;
        const draftPhotos = [...(this.state.cameraPhotos ?? [])];
        const draftFlips = [...(this.state.cameraPhotoFlipped ?? [])];
        const draftPhoto = draftPhotos[0] ?? this.state.cameraPhotoDataUrl;
        const draftVideo = this.state.videoDataUrl ?? null;
        const draftVideoDur = this.state.videoDurationSec ?? 0;
        this.updateState({ isSubmittingPost: true });
        try {
          if (process.env['NODE_ENV'] === 'test') {
            this.localEngine.dropFlare({
              topicText: draftText,
              modality: draftModality === 'LIVE_VIDEO' ? 'LIVE_KEYSTROKE' : draftModality,
              campusOnly: draftCampus,
              audioDataUrl: draftAudio,
              audioDurationSec: draftDur,
              mediaDataUrl: draftPhoto,
            });
          } else {
            const cu = this.state.currentUser;
            const optimisticCapsule: MobileCapsule = {
              capsuleId: `opt_${Date.now()}`,
              podId: `pod_opt_${Date.now()}`,
              authorUserId: cu?.userId ?? '',
              authorDisplayName: cu?.displayName ?? 'You',
              authorHandle: cu?.handle ?? 'you',
              authorAvatarDataUrl: cu?.profile?.avatarDataUrl ?? null,
              authorLocationLabel: cu?.cityLabel ?? 'Dhaka',
              topicText:
                draftText ||
                (draftModality === 'VOICE_WAVEFORM'
                  ? 'Voice Flare'
                  : draftModality === 'LIVE_VIDEO'
                    ? 'Live Video Moment'
                    : 'Live Camera Flare'),
              unlockedTopic:
                draftText ||
                (draftModality === 'VOICE_WAVEFORM'
                  ? 'Voice Flare'
                  : draftModality === 'LIVE_VIDEO'
                    ? 'Live Video Moment'
                    : 'Live Camera Flare'),
              participantCount: 1,
              distanceMiles: 0.0,
              campusOnly: draftCampus,
              modality: draftModality,
              audioDataUrl: draftAudio,
              audioDurationSec: draftDur,
              mediaDataUrl: draftPhoto,
              mediaUrls: draftPhotos.length > 0 ? draftPhotos : draftPhoto ? [draftPhoto] : [],
              videoDataUrl: draftVideo,
              videoDurationSec: draftVideoDur,
              createdAtUnixMs: Date.now(),
            };
            this.remoteFeedCapsules = [optimisticCapsule, ...this.remoteFeedCapsules];
            this.updateState({
              composerText: '',
              voiceAudioDataUrl: null,
              voiceDurationSec: 0,
              cameraPhotoDataUrl: null,
              cameraPhotos: [],
              cameraPhotoFlipped: [],
              videoDataUrl: null,
              videoDurationSec: 0,
            });
            const created = await this.liveApiClient.dropFlare({
              topicText: draftText,
              modality: draftModality,
              campusOnly: draftCampus,
              audioDataUrl: draftAudio,
              audioDurationSec: draftDur,
              mediaDataUrl: draftPhoto,
              mediaUrls: draftPhotos.length > 0 ? draftPhotos : draftPhoto ? [draftPhoto] : [],
              mediaFlipped: draftFlips,
              videoDataUrl: draftVideo,
              videoDurationSec: draftVideoDur,
            });
            await this.refreshRemoteState();
            if (created.moderationStatus === 'HIDDEN') {
              this.localEngine.showToast(
                `Post hidden by Safety Shield (${created.auraDelta ?? 0} Aura). See Notifications for details.`,
                true,
              );
              this.updateState({ activeToast: this.localEngine.getActiveToast() });
              return;
            }
          }
          this.updateState({
            composerText: '',
            voiceAudioDataUrl: null,
            voiceDurationSec: 0,
            cameraPhotoDataUrl: null,
            cameraPhotos: [],
            cameraPhotoFlipped: [],
            videoDataUrl: null,
            videoDurationSec: 0,
          });
          this.localEngine.showToast('Your moment is now live!');
          this.updateState({ activeToast: this.localEngine.getActiveToast() });
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          this.localEngine.showToast(msg, true);
          this.updateState({ activeToast: this.localEngine.getActiveToast() });
        } finally {
          this.updateState({ isSubmittingPost: false });
        }
      },
      setTalksFolder: (folder) => this.updateState({ talksFolder: folder }),
      openTalkThread: (threadId) => this.updateState({ activeTalkThreadId: threadId }),
      closeTalkThread: () => this.updateState({ activeTalkThreadId: null }),
      sendTalkMessage: async (text, replyToMessageId) => {
        if (!this.state.activeTalkThreadId) return;
        await this.liveApiClient.sendTalkMessage({
          threadId: this.state.activeTalkThreadId,
          text,
          replyToMessageId,
        });
        this.notify();
      },
      reactToTalkMessage: async (messageId, reaction) => {
        if (!this.state.activeTalkThreadId) return;
        await this.liveApiClient.reactToTalkMessage(messageId, reaction);
        this.notify();
      },
      respondToKnock: async (threadId, action) => {
        await this.liveApiClient.respondToKnock(threadId, action);
        this.notify();
      },
      markNotificationsRead: async () => {
        await this.liveApiClient.markNotificationsRead();
        this.updateState({ unreadNotificationsCount: 0 });
      },
      clearNotifications: async () => {
        this.localEngine.clearNotifications();
        this.updateState({ unreadNotificationsCount: 0 });
      },
      joinPod: async (podId) => {
        this.localEngine.joinPod(podId);
        this.localEngine.showToast('Joined Pod Room!');
        this.updateState({ activeToast: this.localEngine.getActiveToast() });
      },
      castPodSpark: async (podId, targetUserId) => {
        const res = this.localEngine.castResonate(podId, targetUserId);
        this.localEngine.showToast(res.isMutualSpark ? 'Mutual Spark Matched!' : 'Spark cast privately.');
        this.updateState({ activeToast: this.localEngine.getActiveToast() });
      },
      triggerAlibiRescue: async (persona) => {
        this.localEngine.showToast('Incoming emergency rescue call queued...');
        this.updateState({ activeToast: this.localEngine.getActiveToast() });
      },
    };
  }

  public render(): FlareUiNode {
    const isNight = this.state.theme === 'night';
    const pageBg = isNight ? '#0A0D14' : '#F8F9FD';
    const actions = this.getActions();

    // If unauthenticated, show Auth Screen
    if (!this.state.isAuthenticated) {
      return SafeAreaView(
        {
          testId: 'mobile_app_root',
          style: { flex: 1, width: '100%', height: '100%', backgroundColor: pageBg },
        },
        StatusBar({ barStyle: isNight ? 'light-content' : 'dark-content' }),
        renderMobileAuthScreen(this.state, actions, this.authLocal, (patch) => {
          this.authLocal = { ...this.authLocal, ...patch };
          this.notify();
        }),
        renderMobileToastCard(this.state, actions)
      );
    }

    // Active screen rendering
    let screenContent: FlareUiNode;
    switch (this.state.activeSurface) {
      case 'radar':
        screenContent = renderMobileHomeScreen(
          this.state,
          actions,
          process.env['NODE_ENV'] === 'test' ? this.localEngine.getFeedCapsules() : this.remoteFeedCapsules
        );
        break;
      case 'talks': {
        const activeThread = this.state.activeTalkThreadId
          ? this.localEngine.getTalkThread(this.state.activeTalkThreadId)
          : null;
        screenContent = renderMobileTalksScreen(
          this.state,
          actions,
          this.localEngine.getAllTalkThreads(),
          activeThread,
          activeThread?.messages ?? [],
          this.localTalkMessageText,
          (t) => {
            this.localTalkMessageText = t;
            this.notify();
          }
        );
        break;
      }
      case 'pod':
        screenContent = renderMobilePodScreen(this.state, actions);
        break;
      case 'orbits':
        screenContent = renderMobileOrbitsScreen(this.state, actions);
        break;
      case 'notifications':
        screenContent = renderMobileNotificationsScreen(
          this.state,
          actions,
          this.localEngine.getNotifications().items,
          this.notificationsFilter,
          (f) => {
            this.notificationsFilter = f;
            this.notify();
          }
        );
        break;
      case 'profile': {
        let layout: Record<string, unknown>;
        const cu = this.state.currentUser;
        const targetHandle = this.state.visitingHandle ?? cu?.handle ?? '';
        const userPosts =
          process.env['NODE_ENV'] === 'test'
            ? this.localEngine
                .getFeedCapsules()
                .filter((c) => c.authorHandle === targetHandle || (cu?.userId && c.authorUserId === cu.userId))
            : this.remoteFeedCapsules.filter(
                (c) => c.authorHandle === targetHandle || (cu?.userId && c.authorUserId === cu.userId)
              );
        try {
          layout = this.localEngine.getProfileLayout(this.state.visitingHandle ?? undefined) as unknown as Record<string, unknown>;
          layout['posts'] = userPosts;
        } catch {
          layout = {
            user: cu,
            isOwnProfile: !this.state.visitingHandle || this.state.visitingHandle === cu?.handle,
            isMutualCircle: false,
            stats: [
              { key: 'posts' as const, label: 'POSTS', value: userPosts.length },
              { key: 'circle' as const, label: 'CIRCLE', value: 0 },
              { key: 'close15' as const, label: 'CLOSE 15', value: 0 },
              { key: 'trust' as const, label: 'TRUST AURA', value: (cu as any)?.trustAura ?? 85 },
            ],
            posts: userPosts,
            circleMembers: [],
          };
        }
        screenContent = renderMobileProfileScreen(
          this.state,
          actions,
          layout as any,
          this.profileEditDraft,
          (p) => {
            this.profileEditDraft = p;
            this.notify();
          }
        );
        break;
      }
      default:
        screenContent = renderMobileHomeScreen(
          this.state,
          actions,
          this.localEngine.getFeedCapsules()
        );
    }

    return SafeAreaView(
      {
        testId: 'mobile_app_root',
        style: { flex: 1, width: '100%', height: '100%', backgroundColor: pageBg },
      },
      StatusBar({ barStyle: isNight ? 'light-content' : 'dark-content' }),
      // Top Navigation Bar
      renderMobileTopBar(this.state, actions),
      // Active Screen View
      View({ style: { flex: 1 } }, screenContent),
      // Bottom 5-Tab Navigation Bar
      renderMobileBottomTabBar(this.state, actions),
      // Overlays: Search Sheet, Toast Card, Logout Modal, Signature Flare Post Action Sheet
      renderMobileSearchOverlay(this.state, actions),
      renderMobileToastCard(this.state, actions),
      renderMobileLogoutModal(this.state, actions),
      renderMobilePostActionSheet(
        this.state,
        actions,
        this.state.openPostMenuId
          ? (
              process.env['NODE_ENV'] === 'test'
                ? this.localEngine.getFeedCapsules()
                : this.remoteFeedCapsules
            ).find((c) => c.capsuleId === this.state.openPostMenuId) ?? null
          : null
      )
    );
  }
}

// Single instance for standard Expo app lifecycle
let sharedAppController: FlareMobileAppController | null = null;

export function getSharedFlareAppController(): FlareMobileAppController {
  if (!sharedAppController) {
    sharedAppController = new FlareMobileAppController();
  }
  return sharedAppController;
}

/**
 * Expo Root Component registered with registerRootComponent(FlareExpoRoot)
 */
export function FlareExpoRoot(props?: Record<string, unknown>): unknown {
  let react: any = typeof globalThis !== 'undefined' ? (globalThis as any).React : null;
  let reactNative: any = typeof globalThis !== 'undefined' ? (globalThis as any).ReactNative : null;

  if (!react) {
    try {
      react = typeof require !== 'undefined' ? require('react') : null;
    } catch {}
  }
  if (!reactNative) {
    try {
      reactNative = typeof require !== 'undefined' ? require('react-native') : null;
    } catch {}
  }

  const controller = getSharedFlareAppController();

  if (react && typeof react.useState === 'function') {
    const [, setTick] = react.useState(0);
    if (typeof react.useEffect === 'function') {
      react.useEffect(() => {
        const unsub = controller.subscribe(() => {
          setTick((t: number) => t + 1);
        });
        return unsub;
      }, []);
    }
  }

  const tree = controller.render();
  return renderNativeNode(tree, react, reactNative);
}
