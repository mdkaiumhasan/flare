/**
 * Flare Production Mobile Live Network & Sync Client (Android + iPhone)
 * - Connects React Native (iOS / Android) directly to the live Flare Backend (:3000 / https://api.flare.app)
 * - Smart Platform URL Mapping: Auto-maps localhost -> 10.0.2.2 on Android Emulator, preserves LAN IP & HTTPS
 * - Cryptographic Device Headers, Bearer Token Session Persistence, 10s Timeout & Idempotent Retry
 * - Human-Readable Network Error Firewall (Zero raw TypeError / fetch stack traces shown to mobile users)
 */

import { generateRandomHex } from './crypto-bridge.js';
import type { ThemeMode } from '@flare/ui-tokens';
import type { MobilePrimarySurface, MobileTalkReactionCode } from './mobile-ui-ux.js';

export type MobileOsPlatform = 'ios' | 'android';

export interface MobileTokenStorageAdapter {
  getItem(key: string): Promise<string | null> | string | null;
  setItem(key: string, value: string): Promise<void> | void;
  removeItem(key: string): Promise<void> | void;
}

export class InMemoryMobileTokenStorage implements MobileTokenStorageAdapter {
  private readonly store = new Map<string, string>();
  public getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  public setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  public removeItem(key: string): void {
    this.store.delete(key);
  }
}

export function resolvePlatformApiBaseUrl(options: {
  readonly platform: MobileOsPlatform;
  readonly configuredUrl?: string | null;
  readonly isEmulator?: boolean;
}): string {
  const raw = (
    options.configuredUrl?.trim() ||
    process.env['EXPO_PUBLIC_FLARE_API_URL']?.trim() ||
    'https://kaium2005-aveline-backend.hf.space'
  ).replace(/\/+$/, '');

  // Android Emulator routes host loopback 127.0.0.1 / localhost via 10.0.2.2
  if (options.platform === 'android' && (options.isEmulator ?? true)) {
    try {
      const parsed = new URL(raw);
      if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
        parsed.hostname = '10.0.2.2';
        return parsed.toString().replace(/\/+$/, '');
      }
    } catch {
      return 'http://10.0.2.2:3000';
    }
  }
  return raw;
}

export function toMobileHumanNetworkError(err: unknown): string {
  if (!err) return 'Something went wrong. Please try again.';
  const msg = err instanceof Error ? err.message.trim() : String(err).trim();
  if (!msg) return 'Something went wrong. Please try again.';
  if (
    /abort|timed out|timeout|network request failed|fetch failed|econnrefused|enotfound|ehostunreach|socket hang up|failed to fetch/i.test(
      msg,
    )
  ) {
    return 'Could not connect. Check your internet connection and try again.';
  }
  if (/^[A-Z][A-Z0-9_]{2,}$/.test(msg)) {
    return 'Could not complete that action right now. Please try again.';
  }
  return msg;
}

export interface MobileLiveRemoteStateSnapshot {
  readonly authenticated: boolean;
  readonly theme: ThemeMode;
  readonly activeSurface: string;
  readonly session: {
    readonly userId: string;
    readonly handle: string;
    readonly displayName: string;
    readonly avatarDataUrl?: string | null;
    readonly cityLabel: string;
    readonly campusDomain: string | null;
    readonly bioStatus: string;
    readonly trustAura?: number;
  } | null;
  readonly profile: Record<string, unknown> | null;
  readonly notifications: {
    readonly unreadCount: number;
    readonly items: readonly Record<string, unknown>[];
  };
  readonly talks?: {
    readonly totalCircleUnread: number;
    readonly totalKnocksUnread: number;
    readonly activeThreadId: string | null;
    readonly threads: readonly Record<string, unknown>[];
    readonly activeMessages: readonly Record<string, unknown>[];
  };
  readonly nearbyUsers: readonly Record<string, unknown>[];
  readonly openPods: readonly Record<string, unknown>[];
  readonly radar: {
    readonly isCuriosityUnlocked: boolean;
    readonly campusRingActive: boolean;
    readonly capsules: readonly Record<string, unknown>[];
  };
  readonly pod: Record<string, unknown>;
  readonly musicSync: Record<string, unknown>;
  readonly showdown: Record<string, unknown>;
  readonly vault: Record<string, unknown>;
  readonly orbits: Record<string, unknown>;
  readonly partnerPortal: Record<string, unknown>;
}

const TOKEN_STORAGE_KEY = 'flare_mobile_auth_token_v1';

export class FlareMobileLiveApiClient {
  private baseUrl: string;
  private readonly platform: MobileOsPlatform;
  private readonly storage: MobileTokenStorageAdapter;
  private readonly timeoutMs: number;
  private authToken: string | null = null;
  private readonly deviceInstallId = `dev_${generateRandomHex(8)}`;

  constructor(options: {
    readonly platform: MobileOsPlatform;
    readonly configuredUrl?: string | null;
    readonly isEmulator?: boolean;
    readonly storage?: MobileTokenStorageAdapter;
    readonly timeoutMs?: number;
  }) {
    this.platform = options.platform;
    this.baseUrl = resolvePlatformApiBaseUrl({
      platform: options.platform,
      configuredUrl: options.configuredUrl,
      isEmulator: options.isEmulator ?? false,
    });
    this.storage = options.storage ?? new InMemoryMobileTokenStorage();
    this.timeoutMs = options.timeoutMs ?? 10_000;
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  public setBaseUrl(nextUrl: string, isEmulator = false): string {
    this.baseUrl = resolvePlatformApiBaseUrl({
      platform: this.platform,
      configuredUrl: nextUrl,
      isEmulator,
    });
    return this.baseUrl;
  }

  public getPlatform(): MobileOsPlatform {
    return this.platform;
  }

  public async restoreSessionToken(): Promise<string | null> {
    const saved = await this.storage.getItem(TOKEN_STORAGE_KEY);
    this.authToken = saved && saved.trim() ? saved.trim() : null;
    return this.authToken;
  }

  public getAuthToken(): string | null {
    return this.authToken;
  }

  public async setAuthToken(token: string | null): Promise<void> {
    this.authToken = token && token.trim() ? token.trim() : null;
    if (this.authToken) {
      await this.storage.setItem(TOKEN_STORAGE_KEY, this.authToken);
    } else {
      await this.storage.removeItem(TOKEN_STORAGE_KEY);
    }
  }

  public async request<T = Record<string, unknown>>(
    method: 'GET' | 'POST',
    path: string,
    body?: Record<string, unknown>,
    idempotentRetry = method === 'GET',
  ): Promise<T> {
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const url = `${this.baseUrl}${cleanPath}`;
    const maxAttempts = idempotentRetry ? 2 : 1;

    let lastErr: unknown = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
      try {
        const headers: Record<string, string> = {
          accept: 'application/json',
          'x-flare-client': 'flare-mobile-native/1.0.0',
          'x-flare-platform': this.platform,
          'x-flare-device-id': this.deviceInstallId,
        };
        if (this.authToken) {
          headers['authorization'] = `Bearer ${this.authToken}`;
        }
        if (body !== undefined) {
          headers['content-type'] = 'application/json';
        }

        const res = await fetch(url, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined,
          signal: ctrl.signal,
        });
        clearTimeout(timer);

        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!res.ok) {
          const serverErr =
            typeof data['error'] === 'string' && data['error'].trim()
              ? data['error'].trim()
              : 'Could not complete your request right now.';
          throw new Error(serverErr);
        }
        return data as T;
      } catch (err) {
        clearTimeout(timer);
        lastErr = err;
        const isServerRejection =
          err instanceof Error &&
          !/abort|timed out|timeout|network request failed|fetch failed|econnrefused/i.test(
            err.message,
          );
        if (isServerRejection || attempt >= maxAttempts) {
          throw new Error(toMobileHumanNetworkError(err));
        }
      }
    }
    throw new Error(toMobileHumanNetworkError(lastErr));
  }

  // ── AUTHENTICATION ──

  public async register(input: {
    displayName: string;
    handle: string;
    password: string;
    cityLabel?: string;
    campusEmail?: string;
    bioStatus?: string;
    over18Confirmed: boolean;
  }): Promise<{ token: string; user: Record<string, unknown> }> {
    const out = await this.request<{ token: string; user: Record<string, unknown> }>(
      'POST',
      '/api/auth/register',
      input,
    );
    await this.setAuthToken(out.token);
    return out;
  }

  public async login(
    handle: string,
    password: string,
  ): Promise<{ token: string; user: Record<string, unknown> }> {
    const out = await this.request<{ token: string; user: Record<string, unknown> }>(
      'POST',
      '/api/auth/login',
      { handle, password },
    );
    await this.setAuthToken(out.token);
    return out;
  }

  public async loginWithFirebase(
    idToken: string,
    profileHint?: { displayName?: string; handle?: string; city?: string; bio?: string }
  ): Promise<{ token: string; user: Record<string, unknown> }> {
    const out = await this.request<{ token: string; user: Record<string, unknown> }>(
      'POST',
      '/api/auth/firebase',
      { idToken, ...(profileHint ?? {}) },
      false
    );
    await this.setAuthToken(out.token);
    return out;
  }

  public async logout(): Promise<void> {
    const tokenToRevoke = this.authToken;
    await this.setAuthToken(null);
    if (tokenToRevoke) {
      try {
        await fetch(`${this.baseUrl}/api/auth/logout`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${tokenToRevoke}`,
          },
          body: '{}',
        });
      } catch {
        // Ignore network errors during logout; local session is already cleared
      }
    }
  }

  // ── FULL STATE SNAPSHOT & NAVIGATION ──

  public async fetchState(activeThreadId?: string | null): Promise<MobileLiveRemoteStateSnapshot> {
    const qs = activeThreadId ? `?threadId=${encodeURIComponent(activeThreadId)}` : '';
    return this.request<MobileLiveRemoteStateSnapshot>('GET', `/api/state${qs}`, undefined, true);
  }

  public async fetchFeed(opts: { limit?: number; offset?: number; campusOnly?: boolean } = {}): Promise<{
    capsules: Record<string, unknown>[];
    hasMore: boolean;
    nextOffset: number;
  }> {
    const limit = opts.limit ?? 10;
    const offset = opts.offset ?? 0;
    const campus = opts.campusOnly ? '1' : '0';
    return this.request<{ capsules: Record<string, unknown>[]; hasMore: boolean; nextOffset: number }>(
      'GET',
      `/api/feed?limit=${limit}&offset=${offset}&campusOnly=${campus}`,
      undefined,
      true,
    );
  }

  public async setTheme(mode: ThemeMode): Promise<void> {
    await this.request('POST', '/api/theme', { mode });
  }

  public async setSurface(surface: MobilePrimarySurface | string): Promise<void> {
    const mapped =
      surface === 'pod'
        ? 'pod-room'
        : surface === 'sync'
          ? 'soundtrack-sync'
          : surface === 'vault'
            ? 'constellation'
            : surface === 'cafes'
              ? 'partner-portal'
              : surface;
    await this.request('POST', '/api/surface', { surface: mapped });
  }

  // ── RADAR & LIVE MULTIMODAL POSTS ──

  public async signMediaUpload(
    kind: 'avatar' | 'cover' | 'post_image' | 'voice_audio' | 'video',
    flipHorizontal = false,
  ): Promise<{
    uploadUrl: string;
    apiKey: string;
    cloudName: string;
    timestamp: string;
    folder: string;
    transformation: string;
    signature: string;
  }> {
    return this.request('POST', '/api/media/sign', { kind, flipHorizontal });
  }

  public async dropFlare(input: {
    topicText: string;
    modality: 'LIVE_KEYSTROKE' | 'VOICE_WAVEFORM' | 'DUAL_LIVE_LENS' | 'LIVE_VIDEO';
    campusOnly?: boolean;
    pasteDetected?: boolean;
    audioDataUrl?: string | null;
    audioDurationSec?: number;
    mediaDataUrl?: string | null;
    mediaUrls?: readonly string[];
    mediaFlipped?: readonly boolean[];
    videoDataUrl?: string | null;
    videoDurationSec?: number;
  }): Promise<{
    capsuleId: string;
    podId: string;
    moderationStatus?: 'PUBLISHED' | 'HIDDEN' | 'PENDING_REVIEW';
    moderationReason?: string | null;
    auraDelta?: number;
  }> {
    return this.request('POST', '/api/radar/drop-flare', input);
  }

  public async editFlarePost(capsuleId: string, topicText: string): Promise<{
    capsuleId: string;
    topicText: string;
    isEdited: boolean;
    moderationStatus?: string;
    auraDelta?: number;
  }> {
    return this.request('POST', '/api/flare/edit', { capsuleId, topicText });
  }

  public async deleteFlarePost(capsuleId: string): Promise<{ deleted: true; capsuleId: string }> {
    return this.request('POST', '/api/flare/delete', { capsuleId });
  }

  public async fetchSinglePost(capsuleId: string): Promise<Record<string, unknown>> {
    return this.request('GET', `/api/flare/post?capsuleId=${encodeURIComponent(capsuleId)}`, undefined, true);
  }

  public async reportContent(input: {
    targetKind: 'post' | 'pod_message' | 'voice_abuse';
    targetId: string;
    reasonCode: string;
    audioEvidenceUrl?: string | null;
    reportedText?: string | null;
  }): Promise<{
    reportId: string;
    verificationStatus: string;
    actionTaken: string;
    auraDeducted: number;
  }> {
    return this.request('POST', '/api/report', input);
  }

  // ── ENTERPRISE TALKS (CIRCLE & KNOCKS) ──

  public async fetchTalks(activeThreadId?: string | null) {
    const qs = activeThreadId ? `?threadId=${encodeURIComponent(activeThreadId)}` : '';
    return this.request<NonNullable<MobileLiveRemoteStateSnapshot['talks']>>(
      'GET',
      `/api/talks${qs}`,
      undefined,
      true,
    );
  }

  public async openTalkThread(peerHandleOrUserId: string, navigate = true) {
    return this.request<{ threadId: string; status: string }>('POST', '/api/talks/open', {
      peerHandleOrUserId,
      navigate,
    });
  }

  public async sendTalkMessage(input: {
    threadId?: string;
    peerHandleOrUserId?: string;
    recipientHandle?: string;
    clientMsgId?: string;
    kind?: 'TEXT' | 'VOICE' | 'PHOTO';
    text?: string;
    replyToMessageId?: string | null;
    audioDataUrl?: string | null;
    audioDurationSec?: number;
    mediaDataUrl?: string | null;
  }) {
    const clientMsgId = input.clientMsgId ?? `mob_${generateRandomHex(8)}`;
    const peerHandleOrUserId = input.peerHandleOrUserId ?? input.recipientHandle;
    return this.request<{
      threadId: string;
      peerUserId: string;
      messageId: string;
      seq: number;
    }>(
      'POST',
      '/api/talks/send',
      {
        ...input,
        ...(peerHandleOrUserId ? { peerHandleOrUserId } : {}),
        clientMsgId,
      },
      true,
    );
  }

  public async markTalkDelivered(threadId?: string) {
    return this.request('POST', '/api/talks/delivered', threadId ? { threadId } : {});
  }

  public async markTalkRead(threadId: string) {
    return this.request('POST', '/api/talks/read', { threadId });
  }

  public async respondToKnock(threadId: string, action: 'ACCEPT' | 'DECLINE' | 'BLOCK') {
    return this.request<{ threadId: string; status: string }>('POST', '/api/talks/knock', {
      threadId,
      action,
    });
  }

  public async unblockTalkThread(threadId: string) {
    return this.request<{ threadId: string; status: string }>('POST', '/api/talks/unblock', {
      threadId,
    });
  }

  public async reactToTalkMessage(messageId: string, reactionCode: MobileTalkReactionCode) {
    return this.request('POST', '/api/talks/react', { messageId, reactionCode });
  }

  public async editTalkMessage(messageId: string, text: string) {
    return this.request('POST', '/api/talks/edit', { messageId, text });
  }

  public async unsendTalkMessage(messageId: string) {
    return this.request('POST', '/api/talks/unsend', { messageId });
  }

  public async pinTalkThread(threadId: string) {
    return this.request<{ isPinned: boolean }>('POST', '/api/talks/pin', { threadId });
  }

  public async setTalkTyping(threadId: string, isTyping: boolean) {
    return this.request('POST', '/api/talks/typing', { threadId, isTyping });
  }

  // ── PROFILE, SEARCH & NOTIFICATIONS ──

  public async searchMembers(query: string) {
    return this.request<{ results: readonly Record<string, unknown>[] }>(
      'GET',
      `/api/profile/search?q=${encodeURIComponent(query)}`,
      undefined,
      true,
    );
  }

  public async fetchProfile(handle: string) {
    return this.request<Record<string, unknown>>(
      'GET',
      `/api/profile/u/${encodeURIComponent(handle.replace(/^@+/, ''))}`,
      undefined,
      true,
    );
  }

  public async updateProfile(patch: Record<string, unknown>) {
    return this.request<{ profile: Record<string, unknown>; user: Record<string, unknown> }>(
      'POST',
      '/api/profile/update',
      patch,
    );
  }

  public async markNotificationsRead(notificationId?: string) {
    return this.request(
      'POST',
      '/api/notifications/read',
      notificationId ? { notificationId } : {},
    );
  }

  public async clearNotifications(all = false) {
    return this.request('POST', '/api/notifications/clear', { all });
  }

  // ── LIVE PODS, ORBITS, SYNC, SHOWDOWN & VAULT ──

  public async joinPod(podId: string) {
    return this.request('POST', '/api/pod/join', { podId });
  }

  public async sendPodMessage(podId: string, text: string) {
    return this.request('POST', '/api/pod/message', { podId, text });
  }

  public async castSpark(podId: string, targetUserId: string) {
    return this.request<{ isMutualSpark: boolean }>('POST', '/api/pod/resonate', {
      podId,
      targetUserId,
    });
  }

  public async holdHeartbeatQuorum(podId: string) {
    return this.request('POST', '/api/pod/heartbeat', { podId, holding: true });
  }

  public async broadcastOpenDoor(activityNote: string) {
    return this.request('POST', '/api/orbits/open-door', { activityNote });
  }
}
