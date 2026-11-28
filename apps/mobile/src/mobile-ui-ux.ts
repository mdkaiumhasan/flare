/**
 * Flare Mobile Native UI/UX Shell, Layout Contracts & Encryption Primitives
 * Ensures 100% Design & Interaction Parity between Native Mobile (iOS/Android) and Mobile Web:
 * - Non-duplicated TopBar ([Search, Notifications]) & 5-Tab Bottom Bar ([Home, Talks, Live, Close, Profile])
 * - Dynamic alpha-mask tinting for custom Talks PNG icon (assets/chat-icon.png)
 * - 1x4 Horizontal Profile Stats, Clean [Timeline | About] Segmented Tabs, Dedicated Settings Screen
 * - 2-Step Logout Confirmation Modal & Structured Non-Oval Toast Notification Cards (14dp radius, 62dp offset)
 * - Compact 42dp Single-Row Multimodal Composer
 * - AES-256-GCM Authenticated Envelope Encryption & SHA-256 MAC for Talks
 */

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
} from 'node:crypto';
import {
  resolveSemanticTheme,
  resolveTalksCustomIconTint,
  type FlareIconName,
  type TalksCustomIconTintPlan,
  type ThemeMode,
} from '@flare/ui-tokens';

export type MobilePrimarySurface =
  | 'radar'
  | 'talks'
  | 'notifications'
  | 'pod'
  | 'sync'
  | 'showdown'
  | 'vault'
  | 'orbits'
  | 'cafes'
  | 'profile';

export type MobileProfileSubTab = 'posts' | 'about' | 'edit' | 'settings';
export type MobileTalkReactionCode = 'spark' | 'heart' | 'fire' | 'agree';

export const MOBILE_KNOCK_MAX_INTRO_MESSAGES = 3;
export const MOBILE_ALLOWED_REACTIONS = new Set<MobileTalkReactionCode>([
  'spark',
  'heart',
  'fire',
  'agree',
]);

export interface MobileTopBarSpec {
  readonly brandTitle: 'Flare';
  readonly brandLogoAsset: string;
  readonly safeAreaTopInset: true;
  readonly searchOpen: boolean;
  readonly searchQuery: string;
  readonly rightActions: readonly [
    {
      readonly id: 'search';
      readonly label: 'Search people';
      readonly isActive: boolean;
    },
    {
      readonly id: 'notifications';
      readonly label: 'Notifications';
      readonly isActive: boolean;
      readonly unreadCount: number;
      readonly badgeLabel: string;
    },
  ];
}

export interface MobileBottomTabItem {
  readonly id: 'radar' | 'talks' | 'pod' | 'orbits' | 'profile';
  readonly label: 'Home' | 'Talks' | 'Live' | 'Close' | 'Profile';
  readonly isActive: boolean;
  readonly unreadCount: number;
  readonly badgeLabel: string;
  readonly standardIcon: FlareIconName;
  readonly customMaskedAsset: TalksCustomIconTintPlan | null;
}

export interface MobileBottomTabBarSpec {
  readonly safeAreaBottomInset: true;
  readonly tabCount: 5;
  readonly tabs: readonly [
    MobileBottomTabItem,
    MobileBottomTabItem,
    MobileBottomTabItem,
    MobileBottomTabItem,
    MobileBottomTabItem,
  ];
}

export interface MobileToastCardState {
  readonly id: string;
  readonly shape: 'rounded-card';
  readonly borderRadiusDp: 14;
  readonly minWidthDp: 300;
  readonly maxWidthDp: 420;
  readonly topOffsetDp: 62;
  readonly accentBorderLeftDp: 3.5;
  readonly variant: 'success' | 'error';
  readonly accentColor: string;
  readonly badgeBgColor: string;
  readonly title: 'Notice' | 'Action needed';
  readonly message: string;
  readonly dismissible: true;
  readonly createdAtUnixMs: number;
}

export interface MobileLogoutConfirmationState {
  readonly isOpen: boolean;
  readonly title: string;
  readonly message: string;
  readonly cancelLabel: 'Cancel';
  readonly confirmLabel: 'Log Out';
}

export interface MobileComposerLayoutSpec {
  readonly inputHeightDp: 42;
  readonly inputBorderRadiusDp: 10;
  readonly actionRowWrap: 'nowrap';
  readonly modeButtons: readonly ['Text', 'Voice', 'Camera'];
  readonly submitLabel: 'Post';
}

export interface MobileProfileLayoutSpec {
  readonly isOwnProfile: boolean;
  readonly activeSubTab: MobileProfileSubTab;
  readonly statsGridColumns: 4;
  readonly stats: readonly [
    { readonly key: 'posts'; readonly label: 'POSTS'; readonly value: number },
    { readonly key: 'circle'; readonly label: 'CIRCLE'; readonly value: number },
    { readonly key: 'close15'; readonly label: 'CLOSE 15'; readonly value: number },
    { readonly key: 'trustAura'; readonly label: 'TRUST AURA'; readonly value: number },
  ];
  readonly headerButtons: readonly (
    | { readonly id: 'edit-profile'; readonly label: 'Edit Profile'; readonly customIcon: null }
    | { readonly id: 'settings'; readonly label: 'Settings'; readonly customIcon: null }
    | {
        readonly id: 'open-talk' | 'send-knock';
        readonly label: 'Open Talk' | 'Send Knock';
        readonly customIcon: TalksCustomIconTintPlan;
      }
  )[];
  readonly contentSegmentTabs: readonly [
    { readonly id: 'posts'; readonly label: 'Timeline'; readonly isActive: boolean },
    { readonly id: 'about'; readonly label: 'About'; readonly isActive: boolean },
  ];
  readonly settingsSection: {
    readonly visible: boolean;
    readonly themeToggleLabel: 'Light Mode' | 'Dark Mode';
    readonly logoutRequiresConfirmation: true;
  };
}

export function formatMobileBadge(count: number): string {
  if (count <= 0) return '';
  return count > 99 ? '99+' : String(count);
}

export function resolveMobileShellChrome(params: {
  readonly theme: ThemeMode;
  readonly activeSurface: MobilePrimarySurface;
  readonly searchOpen: boolean;
  readonly searchQuery: string;
  readonly unreadNotifications: number;
  readonly unreadTalks: number;
}): {
  readonly topBar: MobileTopBarSpec;
  readonly bottomTabBar: MobileBottomTabBarSpec;
  readonly composer: MobileComposerLayoutSpec;
} {
  const talksActive = params.activeSurface === 'talks';
  const talksTint = resolveTalksCustomIconTint({
    theme: params.theme,
    active: talksActive,
    size: 18,
  });

  return {
    topBar: {
      brandTitle: 'Flare',
      brandLogoAsset: 'assets/logo.png',
      safeAreaTopInset: true,
      searchOpen: params.searchOpen,
      searchQuery: params.searchQuery,
      rightActions: [
        {
          id: 'search',
          label: 'Search people',
          isActive: params.searchOpen,
        },
        {
          id: 'notifications',
          label: 'Notifications',
          isActive: params.activeSurface === 'notifications',
          unreadCount: params.unreadNotifications,
          badgeLabel: formatMobileBadge(params.unreadNotifications),
        },
      ],
    },
    bottomTabBar: {
      safeAreaBottomInset: true,
      tabCount: 5,
      tabs: [
        {
          id: 'radar',
          label: 'Home',
          isActive: params.activeSurface === 'radar',
          unreadCount: 0,
          badgeLabel: '',
          standardIcon: 'radar-hex',
          customMaskedAsset: null,
        },
        {
          id: 'talks',
          label: 'Talks',
          isActive: talksActive,
          unreadCount: params.unreadTalks,
          badgeLabel: formatMobileBadge(params.unreadTalks),
          standardIcon: 'talks-chat',
          customMaskedAsset: talksTint,
        },
        {
          id: 'pod',
          label: 'Live',
          isActive: params.activeSurface === 'pod',
          unreadCount: 0,
          badgeLabel: '',
          standardIcon: 'pod-campfire',
          customMaskedAsset: null,
        },
        {
          id: 'orbits',
          label: 'Close',
          isActive: params.activeSurface === 'orbits',
          unreadCount: 0,
          badgeLabel: '',
          standardIcon: 'orbit-concentric',
          customMaskedAsset: null,
        },
        {
          id: 'profile',
          label: 'Profile',
          isActive: params.activeSurface === 'profile',
          unreadCount: 0,
          badgeLabel: '',
          standardIcon: 'human-attested-shield',
          customMaskedAsset: null,
        },
      ],
    },
    composer: {
      inputHeightDp: 42,
      inputBorderRadiusDp: 10,
      actionRowWrap: 'nowrap',
      modeButtons: ['Text', 'Voice', 'Camera'],
      submitLabel: 'Post',
    },
  };
}

export function buildMobileToastCard(
  message: string,
  isError: boolean,
  theme: ThemeMode,
  nowMs = Date.now(),
): MobileToastCardState {
  const semantic = resolveSemanticTheme(theme, 'consumer');
  return {
    id: `toast_${randomBytes(4).toString('hex')}`,
    shape: 'rounded-card',
    borderRadiusDp: 14,
    minWidthDp: 300,
    maxWidthDp: 420,
    topOffsetDp: 62,
    accentBorderLeftDp: 3.5,
    variant: isError ? 'error' : 'success',
    accentColor: isError ? semantic.colors.statusDanger : semantic.colors.statusSafe,
    badgeBgColor: isError
      ? theme === 'night'
        ? 'rgba(244, 63, 94, 0.14)'
        : '#FFF1F2'
      : theme === 'night'
        ? 'rgba(16, 185, 129, 0.14)'
        : '#ECFDF5',
    title: isError ? 'Action needed' : 'Notice',
    message: message.trim() || (isError ? 'Something went wrong.' : 'Done.'),
    dismissible: true,
    createdAtUnixMs: nowMs,
  };
}

export function resolveMobileProfileLayout(params: {
  readonly theme: ThemeMode;
  readonly isOwnProfile: boolean;
  readonly isMutualCircle: boolean;
  readonly activeSubTab: MobileProfileSubTab;
  readonly postsCount: number;
  readonly circleCount: number;
  readonly close15Count: number;
  readonly trustAura: number;
}): MobileProfileLayoutSpec {
  const effectiveSubTab: MobileProfileSubTab = params.isOwnProfile
    ? params.activeSubTab
    : params.activeSubTab === 'about'
      ? 'about'
      : 'posts';

  const headerButtons: MobileProfileLayoutSpec['headerButtons'] = params.isOwnProfile
    ? [
        { id: 'edit-profile', label: 'Edit Profile', customIcon: null },
        { id: 'settings', label: 'Settings', customIcon: null },
      ]
    : [
        {
          id: params.isMutualCircle ? 'open-talk' : 'send-knock',
          label: params.isMutualCircle ? 'Open Talk' : 'Send Knock',
          customIcon: resolveTalksCustomIconTint({
            theme: params.theme,
            onPrimaryButton: true,
            size: 16,
          }),
        },
      ];

  return {
    isOwnProfile: params.isOwnProfile,
    activeSubTab: effectiveSubTab,
    statsGridColumns: 4,
    stats: [
      { key: 'posts', label: 'POSTS', value: params.postsCount },
      { key: 'circle', label: 'CIRCLE', value: params.circleCount },
      { key: 'close15', label: 'CLOSE 15', value: params.close15Count },
      { key: 'trustAura', label: 'TRUST AURA', value: params.trustAura },
    ],
    headerButtons,
    contentSegmentTabs: [
      { id: 'posts', label: 'Timeline', isActive: effectiveSubTab === 'posts' },
      { id: 'about', label: 'About', isActive: effectiveSubTab === 'about' },
    ],
    settingsSection: {
      visible: params.isOwnProfile && effectiveSubTab === 'settings',
      themeToggleLabel: params.theme === 'day' ? 'Light Mode' : 'Dark Mode',
      logoutRequiresConfirmation: true,
    },
  };
}

export function sealMobileTalkEnvelope(
  masterKeyHex: string,
  threadId: string,
  seq: number,
  plaintext: string,
): {
  readonly cipherPayloadB64: string;
  readonly cipherIvHex: string;
  readonly cipherTagHex: string;
} {
  const key = createHmac('sha256', Buffer.from(masterKeyHex, 'utf8'))
    .update(`flare:talks:v1:${threadId}`, 'utf8')
    .digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`${threadId}:${seq}`, 'utf8'));
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return {
    cipherPayloadB64: enc.toString('base64'),
    cipherIvHex: iv.toString('hex'),
    cipherTagHex: cipher.getAuthTag().toString('hex'),
  };
}

export function openMobileTalkEnvelope(
  masterKeyHex: string,
  threadId: string,
  seq: number,
  cipherPayloadB64: string | null,
  cipherIvHex: string | null,
  cipherTagHex: string | null,
  fallback = '',
): { readonly text: string; readonly verified: boolean } {
  if (!cipherPayloadB64 || !cipherIvHex || !cipherTagHex) {
    return { text: fallback, verified: true };
  }
  try {
    const key = createHmac('sha256', Buffer.from(masterKeyHex, 'utf8'))
      .update(`flare:talks:v1:${threadId}`, 'utf8')
      .digest();
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(cipherIvHex, 'hex'));
    decipher.setAAD(Buffer.from(`${threadId}:${seq}`, 'utf8'));
    decipher.setAuthTag(Buffer.from(cipherTagHex, 'hex'));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(cipherPayloadB64, 'base64')),
      decipher.final(),
    ]);
    return { text: dec.toString('utf8'), verified: true };
  } catch {
    return { text: fallback, verified: false };
  }
}

export function computeMobileMessageMac(
  threadId: string,
  seq: number,
  senderUserId: string,
  kind: 'TEXT' | 'VOICE' | 'PHOTO',
  bodyText: string,
  hasAudio: boolean,
  hasMedia: boolean,
): string {
  return createHash('sha256')
    .update(
      `${threadId}|${seq}|${senderUserId}|${kind}|${bodyText}|${hasAudio ? 1 : 0}|${hasMedia ? 1 : 0}`,
      'utf8',
    )
    .digest('hex');
}
