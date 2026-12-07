/**
 * FLARE Consumer Web & Partner Portal (:3000)
 * Minimal Light-First Standard UI — Concise Production Architecture (Zero Mock Data, Zero Emojis)
 */

import { createHash, createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateSignedCloudinaryUpload, uploadMediaSmartCompressed, type FlareMediaKind } from './cloudinary-media.js';
import { getSharedVoiceSttPool } from './voice-stt-pool.js';
import {
  latLngToHexCell,
  hexKRing,
  fuzzCoordinates,
  computeCampfireSeatPosition,
  computeGoldenSplitBalance,
  sealConstellationMemory,
  openConstellationMemory,
  computeBlindPairToken,
  deriveEpochSlot,
  createEphemeralPodPass,
  verifyPodPassRedemption,
  validateCpaBid,
  validateDualAttestation,
  verifyKeystrokeKinematics,
  DUNBAR_INNER_ORBIT_MAX,
  DUNBAR_OUTER_ORBIT_MAX,
  type ConstellationMemoryPayload,
  type KeystrokeSample,
} from '@flare/shared';
import {
  resolveFlareIconRenderPlan,
  type FlareIconName,
  type OpticalIconSize,
  type ThemeMode,
} from '@flare/ui-tokens';
import {
  WebPostgresPersistence,
  sanitizeWebsiteUrl,
  validateProfileImageDataUrl,
} from './db-sync.js';
import { FlareWebRouter, WEB_BLIND_PAIR_KEY, WEB_KMS_MASTER_KEY } from './router.js';
import {
  ALLOWED_DM_REACTIONS,
  KNOCK_MAX_INTRO_MESSAGES,
  buildTalkMessagePreview,
  canonicalUserPair,
  computeMessageIntegrityHash,
  formatTalkMessageClock,
  formatTalkRelativeTime,
  openTalkTextEnvelope,
  resolveOutgoingDeliveryState,
  sealTalkTextEnvelope,
} from './talks-crypto.js';
import type {
  ConsumerSurfaceId,
  DmInboxFolder,
  DmMessageKind,
  DmMessageReactionSummary,
  DmMessageView,
  DmReactionCode,
  DmThreadStatus,
  DmThreadSummaryView,
  NotificationKind,
  ProfileGender,
  ProfileRelationshipStatus,
  ProfileUpdateInput,
  ProfileVisibility,
  RadarCapsuleNode,
  TalksOverviewState,
  UserNotificationItem,
  UserProfileDetails,
  UserProfileView,
  WebSessionState,
} from './types.js';

const escapeHtml = (t: string): string =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

let OFFICIAL_LOGO_BUFFER: Buffer | null = null;
const candidateLogoPaths = [
  resolve(process.cwd(), 'apps/web/public/logo.png'),
  resolve(process.cwd(), 'public/logo.png'),
  resolve(process.cwd(), 'packages/ui-tokens/assets/logo.png'),
  'D:/Gradient Flame F Logo Emblem.png',
];
for (const p of candidateLogoPaths) {
  try {
    if (existsSync(p)) {
      OFFICIAL_LOGO_BUFFER = readFileSync(p);
      break;
    }
  } catch (_e) { }
}

let OFFICIAL_CHAT_ICON_BUFFER: Buffer | null = null;
const candidateChatIconPaths = [
  resolve(process.cwd(), 'apps/web/public/chat-icon.png'),
  resolve(process.cwd(), 'public/chat-icon.png'),
  resolve(process.cwd(), 'packages/ui-tokens/assets/chat-icon.png'),
  'D:/massage_icon.png',
  'D:/Minimal Gray Chat Bubble Icon.png',
];
for (const p of candidateChatIconPaths) {
  try {
    if (existsSync(p)) {
      OFFICIAL_CHAT_ICON_BUFFER = readFileSync(p);
      break;
    }
  } catch (_e) { }
}

function renderSvgIcon(name: FlareIconName, active = false, size: OpticalIconSize = 18): string {
  const p = resolveFlareIconRenderPlan({ name, active, size });
  return `<svg width="${p.size}" height="${p.size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${p.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-label="${escapeHtml(p.ariaLabel)}"><circle cx="12" cy="12" r="9"></circle><circle cx="12" cy="12" r="3"></circle></svg>`;
}

export function renderWebDashboardHtml(
  router: FlareWebRouter = new FlareWebRouter('day'),
  initialStateOverride?: Record<string, unknown>,
): string {
  const theme = router.getSemanticTheme();
  const a11y = router.verifyThemeAccessibility();
  const navItems = router.getResolvedNavigation();

  const initialSnapshot = initialStateOverride ?? {
    authenticated: false,
    theme: router.getTheme(),
    activeSurface: router.getActiveSurface(),
    session: null,
    profile: null,
    notifications: { unreadCount: 0, items: [] },
    nearbyUsers: [],
    openPods: [],
    radar: {
      centerCell: { cellId: 'fh3:r9:0:0', resolution: 9, q: 0, r: 0 },
      ringCellCount: 7,
      isCuriosityUnlocked: false,
      campusRingActive: false,
      capsules: [],
    },
    pod: { podId: null, title: '', quorumLocked: false, remainingSeconds: 0, lastBinaryHeartbeatHex: '', participants: [], messages: [] },
    musicSync: { activeTrack: null, matchedListeners: [] },
    showdown: { hasActiveShowdown: false, showdownId: null, metroCode: 'DAC', promptText: '', choiceALabel: '', choiceBLabel: '', votesA: 0, votesB: 0, myChoice: null },
    vault: { capsules: [] },
    orbits: { innerMax: DUNBAR_INNER_ORBIT_MAX, outerMax: DUNBAR_OUTER_ORBIT_MAX, peers: [], activeOpenDoorBeacon: null },
    partnerPortal: { venues: [] },
  };

  const initialJson = JSON.stringify(initialSnapshot).replace(/</g, '\\u003c');
  const navSsr = navItems
    .map((i) => `<button type="button" class="nav-item ${i.isActive ? 'active' : ''}" data-surface="${i.id}">${renderSvgIcon(i.iconName, i.isActive, 18)}<span>${escapeHtml(i.label)}</span></button>`)
    .join('');

  return `<!DOCTYPE html>
<html lang="en" data-theme="${theme.mode}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
  <title>Flare</title>
  <meta name="description" content="FLARE CONSUMER WEB &amp; B2B EXCHANGE" />
  <link rel="icon" type="image/png" href="/logo.png" />
  <link rel="apple-touch-icon" href="/logo.png" />
  <link rel="manifest" href="/manifest.webmanifest" />
  <meta name="theme-color" content="#F8F9FD" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="default" />
  <meta name="apple-mobile-web-app-title" content="Flare" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet" />
  <style>
    :root {
      --font-sans: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      --font-display: 'Plus Jakarta Sans', 'Inter', sans-serif;
      --flare-gradient: linear-gradient(92deg, #FF512F 0%, #F02E7A 54%, #DC2498 100%);
      --flare-soft: linear-gradient(92deg, rgba(255, 81, 47, 0.09) 0%, rgba(220, 36, 152, 0.09) 100%);
      --pink: #EC297B;
      --safe: #059669;
      --safe-bg: #ECFDF5;
      --danger: #E11D48;
      --danger-bg: #FFF1F2;
      --info: #4F46E5;
      --info-bg: #EEF2FF;
      --contrast: "${a11y.primaryTextContrast}";
    }
    html[data-theme="day"] {
      --bg-page: #F8F9FD;
      --bg-card: #FFFFFF;
      --bg-input: #FFFFFF;
      --bg-soft: #F4F5FA;
      --txt-main: #0F172A;
      --txt-sub: #64748B;
      --txt-label: #334155;
      --txt-muted: #94A3B8;
      --bdr-card: rgba(15, 23, 42, 0.05);
      --bdr-input: #E4E8F0;
      --bdr-strong: #CBD5E1;
      --shadow: 0 16px 40px rgba(15, 23, 42, 0.05), 0 2px 10px rgba(15, 23, 42, 0.025);
      --blob-tl: rgba(255, 214, 226, 0.52);
      --blob-br: rgba(215, 223, 255, 0.62);
    }
    html[data-theme="night"] {
      --bg-page: #0A0D14;
      --bg-card: #121621;
      --bg-input: #171C2A;
      --bg-soft: #1B2132;
      --txt-main: #F8FAFC;
      --txt-sub: #94A3B8;
      --txt-label: #CBD5E1;
      --txt-muted: #64748B;
      --bdr-card: rgba(255, 255, 255, 0.07);
      --bdr-input: rgba(255, 255, 255, 0.11);
      --bdr-strong: rgba(255, 255, 255, 0.18);
      --shadow: 0 18px 44px rgba(0, 0, 0, 0.44);
      --blob-tl: rgba(240, 46, 122, 0.10);
      --blob-br: rgba(99, 102, 241, 0.11);
      --safe: #10B981;
      --safe-bg: rgba(16, 185, 129, 0.14);
      --danger: #FB7185;
      --danger-bg: rgba(244, 63, 94, 0.14);
      --info: #818CF8;
      --info-bg: rgba(99, 102, 241, 0.15);
    }
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    button, .btn, .mob-tab, .nav-item, .seg-btn, .prof-link, .talks-thread-item, .talks-icon-btn { touch-action: manipulation; }
    body { margin: 0; background: var(--bg-page); color: var(--txt-main); font-family: var(--font-sans); line-height: 1.45; -webkit-font-smoothing: antialiased; min-height: 100vh; min-height: 100dvh; overflow-x: clip; overscroll-behavior-y: contain; }
    .ambient-bg { position: fixed; inset: 0; pointer-events: none; z-index: 0; overflow: hidden; }
    .blob-tl { position: absolute; top: -150px; left: -130px; width: 440px; height: 400px; border-radius: 50%; background: var(--blob-tl); }
    .blob-br { position: absolute; bottom: -160px; right: -130px; width: 500px; height: 460px; border-radius: 50%; background: var(--blob-br); }
    #shellMount { position: relative; z-index: 1; }

    .brand { display: inline-flex; align-items: center; gap: 10px; color: var(--txt-main); text-decoration: none; }
    .chat-bubble-ico { width: 18px; height: 18px; display: inline-block; vertical-align: middle; flex-shrink: 0; background-color: currentColor; -webkit-mask-image: url('/chat-icon.png?v=2'); mask-image: url('/chat-icon.png?v=2'); -webkit-mask-size: contain; mask-size: contain; -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat; -webkit-mask-position: center; mask-position: center; transition: background-color 150ms ease, transform 200ms ease; }
    .btn-sm .chat-bubble-ico { width: 15px; height: 15px; }
    .brand-logo { width: 36px; height: 36px; border-radius: 10px; background: transparent; display: inline-flex; align-items: center; justify-content: center; filter: drop-shadow(0 4px 14px rgba(240, 46, 122, 0.28)); }
    .brand-logo-img { width: 100%; height: 100%; object-fit: contain; }
    .brand-title { font-family: var(--font-display); font-size: 21px; font-weight: 800; letter-spacing: -0.03em; }

    /* Compact Minimal Auth Screen */
    .auth-page { min-height: 100vh; display: flex; flex-direction: column; padding: 18px 24px 28px; }
    .auth-topbar { width: 100%; max-width: 940px; margin: 0 auto 12px; display: flex; align-items: center; justify-content: space-between; }
    .auth-center { flex: 1; display: flex; align-items: center; justify-content: center; }
    .auth-card { width: 100%; max-width: 404px; background: var(--bg-card); border: 1px solid var(--bdr-card); border-radius: 24px; padding: 26px 26px 20px; box-shadow: var(--shadow); }

    .seg-track { display: flex; background: var(--bg-soft); border: 1px solid var(--bdr-input); border-radius: 999px; padding: 3px; gap: 3px; }
    .seg-btn { flex: 1; border: none; background: transparent; color: var(--txt-label); height: 35px; padding: 0 14px; border-radius: 999px; font-family: var(--font-sans); font-size: 13px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; transition: all 150ms ease; white-space: nowrap; }
    .seg-btn.active { background: var(--flare-gradient); color: #FFF; font-weight: 700; box-shadow: 0 4px 14px rgba(240, 46, 122, 0.24); }

    .field-wrap { position: relative; display: flex; align-items: center; width: 100%; }
    .field-icon-l { position: absolute; left: 13px; color: var(--txt-sub); display: inline-flex; pointer-events: none; }
    .field-icon-r { position: absolute; right: 10px; background: transparent; border: none; color: var(--txt-sub); cursor: pointer; padding: 5px; display: inline-flex; border-radius: 8px; }
    .field-icon-r:hover { color: var(--txt-main); }

    .input, .select, .textarea { width: 100%; background: var(--bg-input); border: 1px solid var(--bdr-input); color: var(--txt-main); height: 41px; padding: 0 13px; border-radius: 12px; font-family: var(--font-sans); font-size: 13.5px; outline: none; transition: border-color 140ms ease, box-shadow 140ms ease; }
    .input:-webkit-autofill, .input:-webkit-autofill:hover, .input:-webkit-autofill:focus { -webkit-box-shadow: 0 0 0 1000px var(--bg-input) inset !important; -webkit-text-fill-color: var(--txt-main) !important; caret-color: var(--txt-main); transition: background-color 9999s ease-out 0s; }
    .input::placeholder, .textarea::placeholder { color: var(--txt-muted); }
    .input.has-l, .select.has-l { padding-left: 39px; }
    .input.has-r { padding-right: 38px; }
    .select { appearance: none; padding-right: 34px; cursor: pointer; font-weight: 500; }
    .input:focus, .select:focus, .textarea:focus { border-color: var(--pink); box-shadow: 0 0 0 3px rgba(236, 41, 123, 0.10); }
    .textarea { height: auto; min-height: 64px; padding: 11px 13px; resize: none; line-height: 1.5; }
    .form-alert { display: none; align-items: flex-start; gap: 8px; padding: 9px 12px; border-radius: 11px; background: var(--danger-bg); border: 1px solid rgba(225, 29, 72, 0.22); color: var(--danger); font-size: 12.5px; font-weight: 500; line-height: 1.4; }
    .form-alert.visible { display: flex; }

    .check-row { display: inline-flex; align-items: center; gap: 9px; cursor: pointer; font-size: 13px; font-weight: 500; color: var(--txt-label); user-select: none; margin: 2px 0; }
    .check-row input { position: absolute; opacity: 0; width: 0; height: 0; }
    .check-box { width: 18px; height: 18px; border-radius: 5px; border: 1.5px solid var(--bdr-strong); background: var(--bg-input); display: inline-flex; align-items: center; justify-content: center; color: transparent; transition: all 140ms ease; flex-shrink: 0; }
    .check-row input:checked + .check-box { background: var(--pink); border-color: var(--pink); color: #FFF; }

    .btn { border: 1px solid var(--bdr-input); background: var(--bg-input); color: var(--txt-label); height: 38px; padding: 0 14px; border-radius: 12px; font-family: var(--font-sans); font-size: 13px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; transition: all 140ms ease; white-space: nowrap; }
    .btn:hover { border-color: var(--bdr-strong); background: var(--bg-soft); }
    .btn-pill { border-radius: 999px; }
    .btn-primary { background: var(--flare-gradient); border: none; color: #FFF; font-weight: 700; border-radius: 999px; box-shadow: 0 8px 20px rgba(240, 46, 122, 0.24); }
    .btn-primary:hover { background: var(--flare-gradient); opacity: 0.95; transform: translateY(-1px); }
    .btn-safe { background: var(--safe-bg); border-color: rgba(5, 150, 105, 0.22); color: var(--safe); font-weight: 700; border-radius: 999px; }
    .btn-danger { background: var(--danger-bg); border-color: rgba(225, 29, 72, 0.2); color: var(--danger); font-weight: 600; border-radius: 999px; }
    .btn-sm { height: 33px; padding: 0 12px; font-size: 12.5px; }

    .composer-card { padding: 14px 16px; }
    .composer-body { display: flex; gap: 11px; align-items: flex-start; }
    .composer-input { min-height: 52px; padding: 10px 12px; font-size: 13.5px; resize: none; line-height: 1.45; }
    .composer-actions { display: flex; justify-content: space-between; align-items: center; margin-top: 9px; gap: 6px; flex-wrap: nowrap; }
    .composer-modes { display: flex; gap: 5px; align-items: center; flex-wrap: nowrap; min-width: 0; }
    .composer-btn { height: 32px; padding: 0 11px; font-size: 12.5px; gap: 4px; flex-shrink: 0; }
    .composer-post-btn { height: 32px; padding: 0 16px; font-size: 13px; flex-shrink: 0; gap: 5px; }
    .composer-aud-select { width: auto; height: 32px; padding: 0 24px 0 10px; border-radius: 999px; font-size: 11.5px; flex-shrink: 0; }

    /* 3-Column Flexbox Shell + Silky 60fps Spring Motion Collapsible Rail (Zero Overlap) */
    .app-layout { width: 100%; max-width: 1220px; margin: 0 auto; display: flex; align-items: flex-start; gap: 20px; padding: 18px 20px 88px; }
    .app-layout > main { flex: 1 1 0%; width: 100%; min-width: 0; }
    .form-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .left-sidebar { position: sticky; top: 18px; align-self: flex-start; flex: 0 0 auto; width: 236px; background: var(--bg-card); border: 1px solid var(--bdr-card); border-radius: 22px; padding: 14px; box-shadow: var(--shadow); display: flex; flex-direction: column; justify-content: space-between; height: calc(100vh - 36px); max-height: calc(100vh - 36px); z-index: 45; overflow-y: auto; overflow-x: hidden; scrollbar-width: none; transition: width 320ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 260ms ease, background-color 200ms ease; will-change: width; }
    .left-sidebar::-webkit-scrollbar { display: none; }
    .left-sidebar.collapsed { width: 74px; }

    .sb-top-row { display: flex; flex-direction: row; align-items: center; justify-content: space-between; width: 100%; padding: 2px 4px; gap: 8px; }
    .left-sidebar.collapsed .sb-top-row { flex-direction: column; justify-content: center; align-items: center; padding: 2px 0; gap: 10px; }
    .sb-top-row .brand { display: inline-flex; align-items: center; gap: 10px; min-width: 0; transition: gap 280ms cubic-bezier(0.22, 1, 0.36, 1); }
    .left-sidebar.collapsed .sb-top-row .brand { gap: 0; }
    .sb-brand-txt { display: inline-block; max-width: 110px; opacity: 1; transform: translateX(0); overflow: hidden; white-space: nowrap; transition: max-width 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease, transform 300ms cubic-bezier(0.22, 1, 0.36, 1); }
    .left-sidebar.collapsed .sb-brand-txt { max-width: 0; opacity: 0; transform: translateX(-8px); pointer-events: none; }
    .sb-exp-btn { width: 36px; height: 36px; border-radius: 10px; border: 1px solid var(--bdr-input); background: var(--bg-soft); color: var(--txt-label); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; transition: background 160ms ease, color 160ms ease, border-color 160ms ease, transform 200ms ease; flex-shrink: 0; padding: 0; }
    .sb-exp-btn:hover { background: var(--txt-main); color: var(--bg-card); border-color: var(--txt-main); }
    .sb-exp-btn svg rect:nth-child(2) { transition: width 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease; }
    .left-sidebar.collapsed .sb-exp-btn svg rect:nth-child(2) { width: 3.5px; opacity: 0.72; }

    .nav-list { display: flex; flex-direction: column; gap: 4px; margin-top: 14px; width: 100%; }
    .nav-item { width: 100%; border: none; background: transparent; color: var(--txt-label); height: 42px; padding: 0 13px; border-radius: 999px; display: flex; align-items: center; gap: 0; font-family: var(--font-sans); font-size: 13.5px; font-weight: 600; cursor: pointer; transition: background 160ms ease, color 160ms ease, box-shadow 220ms ease, border-radius 300ms cubic-bezier(0.22, 1, 0.36, 1); text-align: left; position: relative; }
    .left-sidebar.collapsed .nav-item { border-radius: 14px; }
    .nav-badge { margin-left: auto; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: var(--pink); color: #FFF; font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; line-height: 1; }
    .nav-item.active .nav-badge { background: #FFF; color: var(--pink); }
    .left-sidebar.collapsed .nav-badge { position: absolute; top: 3px; right: 3px; margin-left: 0; min-width: 17px; height: 17px; padding: 0 4px; font-size: 10px; border: 2px solid var(--bg-card); background: var(--pink); color: #FFF; }
    .notif-card { background: var(--bg-card); border: 1px solid var(--bdr-card); border-radius: 18px; padding: 14px 16px; margin-bottom: 10px; box-shadow: var(--shadow); display: flex; gap: 12px; align-items: flex-start; transition: border-color 140ms ease, background 140ms ease; }
    .notif-card.unread { border-left: 3.5px solid var(--pink); background: linear-gradient(90deg, rgba(236, 41, 123, 0.05) 0%, transparent 48%), var(--bg-card); }
    .notif-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--pink); display: inline-block; flex-shrink: 0; }
    .notif-ico-wrap { width: 38px; height: 38px; border-radius: 50%; background: var(--flare-soft); color: var(--pink); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .nav-ico { width: 20px; height: 20px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1); }
    .nav-item:hover .nav-ico { transform: scale(1.08); }
    .nav-lbl { display: inline-block; max-width: 150px; margin-left: 10px; opacity: 1; transform: translateX(0); overflow: hidden; white-space: nowrap; transition: max-width 320ms cubic-bezier(0.22, 1, 0.36, 1), margin-left 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 210ms ease, transform 300ms cubic-bezier(0.22, 1, 0.36, 1); transition-delay: calc(var(--i, 0) * 12ms); }
    .left-sidebar.collapsed .nav-lbl { max-width: 0; margin-left: 0; opacity: 0; transform: translateX(-8px); pointer-events: none; transition-delay: 0ms; }
    .nav-item:hover { background: var(--bg-soft); color: var(--txt-main); }
    .nav-item.active { background: var(--flare-gradient); color: #FFF; font-weight: 700; box-shadow: 0 6px 16px rgba(240, 46, 122, 0.22); }

    .profile-footer { border-top: 1px solid var(--bdr-input); padding-top: 12px; margin-top: 12px; display: flex; flex-direction: column; gap: 10px; width: 100%; }
    .sb-user-row { display: flex; align-items: center; padding: 0 4px; width: 100%; }
    .sb-user-meta { min-width: 0; max-width: 152px; margin-left: 9px; opacity: 1; transform: translateX(0); overflow: hidden; white-space: nowrap; transition: max-width 320ms cubic-bezier(0.22, 1, 0.36, 1), margin-left 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease, transform 300ms cubic-bezier(0.22, 1, 0.36, 1); }
    .left-sidebar.collapsed .sb-user-meta { max-width: 0; margin-left: 0; opacity: 0; transform: translateX(-8px); pointer-events: none; }
    .sb-foot-actions { display: flex; flex-direction: row; align-items: center; gap: 6px; width: 100%; }
    .left-sidebar.collapsed .sb-foot-actions { flex-direction: column; gap: 8px; }
    .sb-theme-btn, .sb-exit-btn { height: 36px; border-radius: 999px; border: 1px solid var(--bdr-input); background: var(--bg-input); color: var(--txt-label); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; font-family: var(--font-sans); font-size: 12.5px; font-weight: 600; transition: background 150ms ease, border-color 150ms ease, border-radius 240ms ease; }
    .sb-theme-btn:hover, .sb-exit-btn:hover { background: var(--bg-soft); border-color: var(--bdr-strong); color: var(--txt-main); }
    .sb-theme-btn { flex: 1; padding: 0 12px; }
    .sb-exit-btn { flex: 1; padding: 0 13px; }
    .left-sidebar.collapsed .sb-theme-btn, .left-sidebar.collapsed .sb-exit-btn { flex: none; width: 42px; height: 38px; padding: 0; border-radius: 12px; }
    .sb-act-lbl { display: inline-block; max-width: 64px; margin-left: 6px; opacity: 1; overflow: hidden; white-space: nowrap; transition: max-width 300ms cubic-bezier(0.22, 1, 0.36, 1), margin-left 300ms cubic-bezier(0.22, 1, 0.36, 1), opacity 190ms ease; }
    .left-sidebar.collapsed .sb-act-lbl { max-width: 0; margin-left: 0; opacity: 0; pointer-events: none; }

    /* Hover Tooltip for Collapsed Icon Rail */
    .has-tip { position: relative; }
    .left-sidebar.collapsed .has-tip::after {
      content: attr(data-tip);
      position: absolute;
      left: calc(100% + 12px);
      top: 50%;
      transform: translateY(-50%) translateX(-4px);
      background: #0F172A;
      color: #FFFFFF;
      font-family: var(--font-sans);
      font-size: 12px;
      font-weight: 600;
      padding: 6px 11px;
      border-radius: 9px;
      white-space: nowrap;
      pointer-events: none;
      opacity: 0;
      visibility: hidden;
      transition: opacity 130ms ease, transform 130ms ease;
      box-shadow: 0 8px 22px rgba(15, 23, 42, 0.22);
      z-index: 150;
    }
    html[data-theme="night"] .left-sidebar.collapsed .has-tip::after {
      background: #F8FAFC;
      color: #0F172A;
      box-shadow: 0 8px 22px rgba(0, 0, 0, 0.5);
    }
    .left-sidebar.collapsed .has-tip:hover::after {
      opacity: 1;
      visibility: visible;
      transform: translateY(-50%) translateX(0);
    }

    .page-header { display: flex; align-items: center; justify-content: flex-end; margin-bottom: 10px; gap: 10px; }
    .page-header:not(:has(> :not(.page-title))) { display: none; }
    .page-title { display: none !important; }
    .right-sidebar { position: sticky; top: 18px; flex: 0 0 292px; width: 292px; display: flex; flex-direction: column; gap: 14px; }

    .card { background: var(--bg-card); border: 1px solid var(--bdr-card); border-radius: 20px; padding: 18px 20px; margin-bottom: 14px; box-shadow: var(--shadow); }
    .soft-box { background: var(--bg-soft); border: 1px solid var(--bdr-input); border-radius: 14px; padding: 12px 14px; }

    .stories-card { background: var(--bg-card); border: 1px solid var(--bdr-card); border-radius: 18px; padding: 12px 14px; margin-bottom: 14px; box-shadow: var(--shadow); display: flex; gap: 14px; overflow-x: auto; scrollbar-width: none; }
    .stories-card::-webkit-scrollbar { display: none; }
    .story-item { display: flex; flex-direction: column; align-items: center; gap: 5px; min-width: 58px; flex-shrink: 0; }
    .story-ring { width: 52px; height: 52px; border-radius: 50%; padding: 2px; background: var(--flare-gradient); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .story-ring-in { width: 100%; height: 100%; border-radius: 50%; background: var(--bg-card); padding: 2.5px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
    .story-ring-in .avatar { width: 100%; height: 100%; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
    .story-ring-in .avatar svg, .story-ring-in .avatar img.avatar-img { width: 100%; height: 100%; display: block; border-radius: 50%; object-fit: cover; }
    .story-name { font-size: 11.5px; font-weight: 600; color: var(--txt-label); max-width: 62px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; }

    .avatar { width: 38px; height: 38px; border-radius: 50%; overflow: hidden; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; vertical-align: middle; }
    .avatar.sm { width: 32px; height: 32px; }
    .avatar svg, .avatar img.avatar-img { width: 100%; height: 100%; display: block; border-radius: 50%; object-fit: cover; }

    /* Sovereign Rich User Profile Styles */
    .prof-hero { background: var(--bg-card); border: 1px solid var(--bdr-card); border-radius: 22px; overflow: hidden; margin-bottom: 14px; box-shadow: var(--shadow); }
    .prof-cover { position: relative; height: 194px; background: linear-gradient(125deg, #FF512F 0%, #F02E7A 52%, #6366F1 100%); background-size: cover; background-position: center; }
    .prof-cover-actions { position: absolute; right: 14px; bottom: 12px; display: flex; gap: 6px; z-index: 3; }
    .prof-cover-btn { border: 1px solid rgba(255,255,255,0.28); background: rgba(15, 23, 42, 0.68); backdrop-filter: blur(8px); color: #FFF; height: 32px; padding: 0 12px; border-radius: 999px; font-family: var(--font-sans); font-size: 12px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
    .prof-cover-btn:hover { background: rgba(15, 23, 42, 0.85); }
    .prof-head-body { padding: 0 22px 18px; position: relative; }
    .prof-top-row { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; margin-top: -48px; margin-bottom: 12px; flex-wrap: wrap; }
    .prof-avatar-wrap { position: relative; width: 104px; height: 104px; border-radius: 50%; background: var(--bg-card); padding: 4px; box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14); flex-shrink: 0; }
    .prof-avatar-wrap .avatar { width: 100%; height: 100%; }
    .prof-cam-btn { position: absolute; right: 2px; bottom: 2px; width: 32px; height: 32px; border-radius: 50%; border: 2px solid var(--bg-card); background: var(--bg-soft); color: var(--txt-main); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; box-shadow: 0 2px 8px rgba(0,0,0,0.16); }
    .prof-cam-btn:hover { background: var(--pink); color: #FFF; }
    .prof-stats-bar { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; padding: 12px 0; border-top: 1px solid var(--bdr-input); border-bottom: 1px solid var(--bdr-input); margin: 14px 0 12px; text-align: center; }
    .prof-stat-val { font-family: var(--font-display); font-size: 16.5px; font-weight: 800; color: var(--txt-main); }
    .prof-stat-lbl { font-size: 11px; font-weight: 600; color: var(--txt-sub); text-transform: uppercase; letter-spacing: 0.03em; }
    .prof-detail-list { display: flex; flex-direction: column; gap: 10px; }
    .prof-detail-row { display: flex; align-items: flex-start; gap: 11px; font-size: 13.5px; color: var(--txt-label); line-height: 1.45; }
    .prof-detail-ico { width: 32px; height: 32px; border-radius: 10px; background: var(--bg-soft); color: var(--pink); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .prof-chip { display: inline-flex; align-items: center; padding: 5px 11px; border-radius: 999px; background: var(--bg-soft); border: 1px solid var(--bdr-input); font-size: 12px; font-weight: 600; color: var(--txt-label); }
    .prof-link { cursor: pointer; transition: opacity 130ms ease, color 130ms ease; }
    .prof-link:hover { color: var(--pink); }
    .form-label { display: block; font-size: 12px; font-weight: 600; color: var(--txt-label); margin-bottom: 5px; }
    .prof-split-card { background: var(--bg-card); border: 1px solid var(--bdr-card); border-radius: 20px; box-shadow: var(--shadow); display: grid; grid-template-columns: 164px minmax(0, 1fr); overflow: hidden; margin-bottom: 14px; }
    .prof-sub-nav { background: var(--bg-soft); border-right: 1px solid var(--bdr-input); padding: 14px 10px; display: flex; flex-direction: column; gap: 4px; }
    .prof-sub-btn { width: 100%; border: 1px solid transparent; background: transparent; color: var(--txt-label); height: 38px; padding: 0 11px; border-radius: 11px; font-family: var(--font-sans); font-size: 13px; font-weight: 600; cursor: pointer; display: flex; align-items: center; gap: 8px; text-align: left; transition: all 130ms ease; white-space: nowrap; }
    .prof-sub-btn:hover { background: var(--bg-card); color: var(--txt-main); }
    .prof-sub-btn.active { background: var(--bg-card); border-color: var(--bdr-input); color: var(--pink); font-weight: 700; box-shadow: 0 2px 8px rgba(15, 23, 42, 0.05); }
    .prof-sub-pane { padding: 18px 20px; min-width: 0; animation: paneFadeSlide 220ms cubic-bezier(0.22, 1, 0.36, 1); }
    @keyframes paneFadeSlide { from { opacity: 0.45; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }

    .badge { display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 600; background: var(--bg-soft); color: var(--txt-label); }
    .badge.live { background: var(--safe-bg); color: var(--safe); }
    .badge.accent { background: var(--flare-soft); color: var(--pink); }
    .badge.edu { background: var(--info-bg); color: var(--info); }

    .voice-player { display: flex; align-items: center; gap: 10px; background: var(--bg-soft); border: 1px solid var(--bdr-input); padding: 8px 12px; border-radius: 14px; margin: 8px 0; }
    .play-circle { width: 34px; height: 34px; border-radius: 50%; border: none; background: var(--flare-gradient); color: #FFF; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; }
    .wave-bars { display: flex; align-items: center; gap: 3px; height: 20px; flex: 1; }
    .wave-bar { width: 3px; border-radius: 99px; background: var(--pink); opacity: 0.4; }
    .voice-player.playing .wave-bar { opacity: 0.95; animation: wavePulse 0.7s ease-in-out infinite alternate; }
    @keyframes wavePulse { from { transform: scaleY(0.5); } to { transform: scaleY(1.25); } }
    .rec-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--danger); display: inline-block; animation: recBlink 0.9s infinite; }
    @keyframes recBlink { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }

    .post-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
    .post-author { display: flex; align-items: center; gap: 10px; }
    .post-name { font-weight: 700; font-size: 14px; }
    .post-meta { font-size: 12px; color: var(--txt-sub); }
    .post-body { font-size: 14.5px; line-height: 1.55; margin: 8px 0 12px; white-space: pre-wrap; word-break: break-word; }
    .post-actions { display: flex; align-items: center; justify-content: space-between; padding-top: 10px; border-top: 1px solid var(--bdr-input); gap: 8px; }

    .poll-btn { width: 100%; border: 1px solid var(--bdr-input); background: var(--bg-input); border-radius: 14px; padding: 12px 15px; margin-bottom: 8px; cursor: pointer; position: relative; overflow: hidden; text-align: left; color: var(--txt-main); }
    .poll-btn:hover, .poll-btn.selected { border-color: var(--pink); }
    .poll-fill { position: absolute; inset: 0 auto 0 0; background: var(--flare-soft); pointer-events: none; transition: width 280ms ease; }
    .poll-row { position: relative; display: flex; justify-content: space-between; font-weight: 600; font-size: 13.5px; }

    .side-heading { display: flex; align-items: center; gap: 7px; font-family: var(--font-display); font-size: 13px; font-weight: 700; margin: 0 0 10px; }
    @keyframes toastSlideIn { from { opacity: 0; transform: translate(-50%, -10px) scale(0.98); } to { opacity: 1; transform: translate(-50%, 0) scale(1); } }
    .toast { position: fixed; top: 16px; left: 50%; transform: translateX(-50%); z-index: 310; width: max-content; min-width: min(300px, calc(100vw - 24px)); max-width: min(420px, calc(100vw - 24px)); background: var(--bg-card); color: var(--txt-main); border: 1px solid var(--bdr-input); border-left: 3.5px solid var(--safe); padding: 11px 12px 11px 13px; border-radius: 14px; font-size: 13px; line-height: 1.42; font-weight: 500; box-shadow: 0 14px 36px rgba(15, 23, 42, 0.14), 0 3px 10px rgba(15, 23, 42, 0.06); display: none; align-items: center; gap: 11px; }
    .toast.visible { display: flex; animation: toastSlideIn 200ms cubic-bezier(0.22, 1, 0.36, 1); }
    .toast.error { border-left-color: var(--danger); }
    .toast-badge { width: 30px; height: 30px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; background: var(--safe-bg); color: var(--safe); }
    .toast.error .toast-badge { background: var(--danger-bg); color: var(--danger); }
    .toast-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
    .toast-title { font-family: var(--font-display); font-size: 12.5px; font-weight: 700; color: var(--txt-main); line-height: 1.25; }
    .toast-msg { font-size: 12.5px; color: var(--txt-label); line-height: 1.38; word-break: break-word; }
    .toast-close { width: 26px; height: 26px; border-radius: 8px; border: none; background: transparent; color: var(--txt-muted); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; padding: 0; transition: background 130ms ease, color 130ms ease; }
    .toast-close:hover { background: var(--bg-soft); color: var(--txt-main); }

    .modal-backdrop { position: fixed; inset: 0; z-index: 320; background: rgba(15, 23, 42, 0.48); backdrop-filter: blur(5px); -webkit-backdrop-filter: blur(5px); display: flex; align-items: center; justify-content: center; padding: 18px; }
    .modal-card { width: 100%; max-width: 380px; background: var(--bg-card); border: 1px solid var(--bdr-card); border-radius: 22px; padding: 22px 22px 18px; box-shadow: 0 24px 56px rgba(15, 23, 42, 0.28); text-align: center; }

    .mobile-topbar { display: none; position: sticky; top: 0; z-index: 90; background: var(--bg-card); border-bottom: 1px solid var(--bdr-input); padding: calc(10px + env(safe-area-inset-top)) 14px 10px; align-items: center; justify-content: space-between; backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); }
    .mobile-bottom-nav { display: none; position: fixed; bottom: 0; left: 0; right: 0; z-index: 95; background: var(--bg-card); border-top: 1px solid var(--bdr-input); padding: 4px 6px calc(5px + env(safe-area-inset-bottom)); min-height: calc(56px + env(safe-area-inset-bottom)); align-items: center; justify-content: space-around; backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); }
    .mob-tab { flex: 1; min-height: 44px; border: none; background: transparent; color: var(--txt-sub); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; font-size: 10.5px; font-weight: 600; padding: 4px 4px; cursor: pointer; transition: color 140ms ease, transform 120ms ease; }
    .mob-tab:active { transform: scale(0.94); }
    .mob-tab.active { color: var(--pink); font-weight: 700; }

    @media (max-width: 1100px) {
      .app-layout { max-width: 100%; }
      .left-sidebar { width: 224px; }
      .left-sidebar.collapsed { width: 74px; }
      .right-sidebar { display: none; }
    }
    @media (max-width: 760px) {
      .mobile-topbar, .mobile-bottom-nav { display: flex; }
      .toast { top: calc(62px + env(safe-area-inset-top)); }
      .left-sidebar { display: none; }
      .app-layout { padding: 12px 12px calc(82px + env(safe-area-inset-bottom)); }
      .auth-page { padding: calc(14px + env(safe-area-inset-top)) 12px calc(24px + env(safe-area-inset-bottom)); }
      .auth-card { padding: 22px 18px 18px; }
      .input, .select:not(.composer-aud-select), .textarea { font-size: 16px; }
    }
    @media (max-width: 620px) {
      .prof-split-card { grid-template-columns: 1fr; }
      .prof-sub-nav { flex-direction: row; overflow-x: auto; border-right: none; border-bottom: 1px solid var(--bdr-input); padding: 10px; }
      .prof-sub-btn { width: auto; flex-shrink: 0; }
      .form-grid-2 { grid-template-columns: 1fr; }
      .prof-head-body { padding: 0 14px 16px; }
      .prof-stats-bar { grid-template-columns: repeat(4, 1fr); gap: 4px; }
      .prof-stat-val { font-size: 15.5px; }
      .prof-stat-lbl { font-size: 10px; letter-spacing: 0.01em; white-space: nowrap; }
      .composer-card { padding: 10px 12px; }
      .composer-body { gap: 8px; }
      .composer-body > .avatar { width: 34px; height: 34px; }
      .composer-input { min-height: 42px; height: 42px; padding: 7px 11px; font-size: 13px; border-radius: 10px; line-height: 1.4; }
      .composer-actions { display: flex; justify-content: space-between; align-items: center; flex-wrap: nowrap; gap: 3px; margin-top: 7px; width: 100%; }
      .composer-modes { display: flex; gap: 3px; align-items: center; flex-wrap: nowrap; min-width: 0; }
      .composer-btn { height: 28px; padding: 0 7px; font-size: 11px; gap: 3px; flex-shrink: 0; }
      .composer-btn span { font-size: 11px; }
      .composer-btn svg { width: 12.5px; height: 12.5px; }
      .composer-post-btn { height: 28px; padding: 0 10px; font-size: 11.5px; gap: 3px; flex-shrink: 0; }
      .composer-post-btn svg { width: 12.5px; height: 12.5px; }
      .composer-aud-select { height: 28px; padding: 0 18px 0 7px; font-size: 10.5px; }
    }
    @media (max-width: 375px) {
      .composer-btn { padding: 0 5px; font-size: 10px; }
      .composer-btn span { font-size: 10px; }
      .composer-post-btn { padding: 0 7px; font-size: 10.5px; }
    }

    /* Enterprise Sovereign Direct Messaging ("Talks": Circle & Knocks) */
    .talks-shell { display: grid; grid-template-columns: 330px minmax(0, 1fr); background: var(--bg-card); border: 1px solid var(--bdr-card); border-radius: 22px; box-shadow: var(--shadow); height: calc(100vh - 38px); min-height: 540px; max-height: 820px; overflow: hidden; }
    .talks-list-pane { border-right: 1px solid var(--bdr-input); display: flex; flex-direction: column; min-width: 0; height: 100%; background: var(--bg-card); }
    .talks-list-head { padding: 14px 14px 10px; border-bottom: 1px solid var(--bdr-input); display: flex; flex-direction: column; gap: 10px; flex-shrink: 0; }
    .talks-thread-list { flex: 1; overflow-y: auto; padding: 8px; display: flex; flex-direction: column; gap: 3px; }
    .talks-thread-item { width: 100%; border: 1px solid transparent; background: transparent; border-radius: 14px; padding: 10px 11px; display: flex; align-items: center; gap: 10px; cursor: pointer; text-align: left; font-family: var(--font-sans); color: var(--txt-main); transition: background 140ms ease, border-color 140ms ease; }
    .talks-thread-item:hover { background: var(--bg-soft); }
    .talks-thread-item.active { background: var(--flare-soft); border-color: rgba(236, 41, 123, 0.24); }
    .talks-thread-item.unread .talks-prev-txt { color: var(--txt-main); font-weight: 600; }
    .talks-prev-txt { font-size: 12.5px; color: var(--txt-sub); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; min-width: 0; }

    .talks-chat-pane { display: flex; flex-direction: column; min-width: 0; height: 100%; background: var(--bg-base); }
    .talks-chat-head { padding: 11px 16px; background: var(--bg-card); border-bottom: 1px solid var(--bdr-input); display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-shrink: 0; }
    .talks-knock-banner { padding: 10px 16px; background: var(--flare-soft); border-bottom: 1px solid rgba(236, 41, 123, 0.2); display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; font-size: 12.5px; flex-shrink: 0; }
    .talks-msg-stream { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 10px; }
    .talks-msg-row { display: flex; flex-direction: column; max-width: 76%; gap: 3px; position: relative; }
    .talks-msg-row.mine { align-self: flex-end; align-items: flex-end; }
    .talks-msg-row.theirs { align-self: flex-start; align-items: flex-start; }
    .talks-bubble { padding: 9px 13px; border-radius: 18px; font-size: 13.8px; line-height: 1.46; word-break: break-word; white-space: pre-wrap; position: relative; box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04); }
    .talks-msg-row.mine .talks-bubble { background: var(--flare-gradient); color: #FFFFFF; border-bottom-right-radius: 5px; }
    .talks-msg-row.theirs .talks-bubble { background: var(--bg-card); color: var(--txt-main); border: 1px solid var(--bdr-card); border-bottom-left-radius: 5px; }
    .talks-bubble.unsent { background: var(--bg-soft) !important; color: var(--txt-muted) !important; border: 1px dashed var(--bdr-strong) !important; font-style: italic; box-shadow: none; }
    .talks-reply-quote { font-size: 11.5px; padding: 5px 9px; border-radius: 9px; margin-bottom: 6px; border-left: 3px solid rgba(255,255,255,0.85); background: rgba(0,0,0,0.14); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
    .talks-msg-row.theirs .talks-reply-quote { border-left-color: var(--pink); background: var(--bg-soft); color: var(--txt-label); }
    .talks-meta-row { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: var(--txt-muted); padding: 0 3px; }
    .talks-tick { display: inline-flex; align-items: center; color: var(--txt-muted); }
    .talks-tick.delivered { color: var(--txt-sub); }
    .talks-tick.seen { color: var(--pink); font-weight: 700; }
    .talks-msg-tools { display: flex; align-items: center; gap: 3px; opacity: 0; transition: opacity 130ms ease; }
    .talks-msg-row:hover .talks-msg-tools, .talks-msg-row:focus-within .talks-msg-tools { opacity: 1; }
    .talks-tool-btn { border: 1px solid var(--bdr-input); background: var(--bg-card); color: var(--txt-sub); width: 24px; height: 24px; border-radius: 999px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; transition: all 120ms ease; }
    .talks-tool-btn:hover { color: var(--pink); border-color: var(--pink); transform: scale(1.08); }
    .talks-react-bar { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 2px; }
    .talks-react-chip { height: 22px; padding: 0 7px; border-radius: 999px; border: 1px solid var(--bdr-input); background: var(--bg-card); color: var(--txt-label); font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; gap: 3px; cursor: pointer; }
    .talks-react-chip.mine { border-color: var(--pink); background: var(--flare-soft); color: var(--pink); }

    .talks-composer-wrap { background: var(--bg-card); border-top: 1px solid var(--bdr-input); padding: 10px 14px; display: flex; flex-direction: column; gap: 8px; flex-shrink: 0; }
    .talks-composer-bar { display: flex; align-items: center; gap: 7px; }
    .talks-icon-btn { width: 36px; height: 36px; border-radius: 999px; border: 1px solid var(--bdr-input); background: var(--bg-soft); color: var(--txt-label); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; padding: 0; transition: all 130ms ease; }
    .talks-icon-btn:hover, .talks-icon-btn.active { border-color: var(--pink); color: var(--pink); background: var(--flare-soft); }
    .talks-back-btn { display: none; }

    @keyframes flareTypingPulse { 0%, 80%, 100% { opacity: 0.3; transform: translateY(0); } 40% { opacity: 1; transform: translateY(-2px); } }
    .typing-dots { display: inline-flex; align-items: center; gap: 3px; margin-left: 4px; }
    .typing-dots span { width: 5px; height: 5px; border-radius: 50%; background: var(--pink); display: inline-block; animation: flareTypingPulse 1.2s infinite ease-in-out; }
    .typing-dots span:nth-child(2) { animation-delay: 0.16s; }
    .typing-dots span:nth-child(3) { animation-delay: 0.32s; }

    @media (max-width: 920px) {
      .talks-shell { grid-template-columns: 270px minmax(0, 1fr); }
    }
    @media (max-width: 760px) {
      .talks-shell { grid-template-columns: 1fr; height: calc(100vh - 142px); height: calc(var(--vvh, 100dvh) - 138px - env(safe-area-inset-top) - env(safe-area-inset-bottom)); min-height: 260px; border-radius: 18px; }
      .talks-shell.mobile-chat-open .talks-list-pane { display: none; }
      .talks-shell:not(.mobile-chat-open) .talks-chat-pane { display: none; }
      .talks-back-btn { display: inline-flex; }
      .talks-msg-row { max-width: 86%; }
      .talks-msg-row .talks-msg-tools { opacity: 1; }
      .talks-composer-wrap { padding: 8px 10px; }
      .talks-composer-bar { gap: 5px; }
      .talks-icon-btn { width: 35px; height: 35px; }
    }
    @media (max-width: 440px) {
    .composer-modes .btn span { display: none; }
    .composer-modes .btn { padding: 0 10px; min-width: 36px; }
  }
</style>
</head>
<body>
  <div class="ambient-bg" aria-hidden="true"><div class="blob-tl"></div><div class="blob-br"></div></div>
  <div id="appRoot">
    <div id="shellMount"></div>
    <div style="display:none;" aria-hidden="true">${navSsr}</div>
  </div>
  <div id="flareToast" class="toast" role="status" aria-live="polite">
    <span id="flareToastIcon" class="toast-badge"></span>
    <div class="toast-body">
      <div id="flareToastTitle" class="toast-title"></div>
      <div id="flareToastMsg" class="toast-msg"></div>
    </div>
    <button type="button" class="toast-close" aria-label="Dismiss notification" onclick="window.flareApp && window.flareApp.dismissToast()">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    </button>
  </div>

  <script>
    window.__FLARE_INITIAL_STATE__ = ${initialJson};

    (function() {
      'use strict';
      // ── FLARE SOVEREIGN DEFENSE ENGINE (Anti-Reverse-Engineering, Anti-Tamper) ──
      if (window.top !== window.self) {
        try { window.top.location = window.self.location; } catch (_e) {}
      }
      try {
        Object.freeze(Object.prototype);
        Object.freeze(Array.prototype);
        Object.freeze(Function.prototype);
      } catch (_e) {}
      let tamperDetected = false;
      const verifyIntegrity = function() {
        const t0 = performance.now();
        if (performance.now() - t0 > 100) tamperDetected = true;
      };
      setInterval(verifyIntegrity, 5000);

      let state = window.__FLARE_INITIAL_STATE__;
      let authTab = 'login', regStep = 1, regFbToken = '', regEmailVerified = false, regVerifying = false, regSending = false, regInfoMsg = '', showPw = false, authToken = '';
      const FB_KEY = 'AIzaSyB6_5i6xneGZ-tTOHIdYV1WThrkvm_TAI4';
      const FB_BASE = 'https://identitytoolkit.googleapis.com/v1';
      const BAD_DOMAINS = new Set(['10minutemail.com','10minutemail.net','dispostable.com','fakeinbox.com','getnada.com','guerrillamail.com','maildrop.cc','mailinator.com','mintemail.com','mohmal.com','sharklasers.com','temp-mail.org','tempail.com','tempmail.com','tempmail.net','throwawaymail.com','trashmail.com','yopmail.com']);
      function isBadEmail(e) { const p = String(e||'').trim().toLowerCase().split('@'); return p.length !== 2 || !p[1].includes('.') || BAD_DOMAINS.has(p[1]); }
      try {
        const savedTheme = localStorage.getItem('flare_theme');
        if (savedTheme === 'day' || savedTheme === 'night') {
          state.theme = savedTheme;
          document.documentElement.setAttribute('data-theme', savedTheme);
        }
        authToken = sessionStorage.getItem('flare_auth_token') || '';
        if (authToken) {
          const cachedRaw = sessionStorage.getItem('flare_cached_state');
          if (cachedRaw) {
            const parsed = JSON.parse(cachedRaw);
            if (parsed && parsed.authenticated && parsed.session) {
              state = parsed;
              document.documentElement.setAttribute('data-theme', state.theme || 'day');
            }
          }
        }
      } catch (_e) {}

      let composerMode = 'LIVE_KEYSTROKE', composerAudience = 'everyone', composerDraft = '', pasteFlag = false, keystrokes = [], lastKeyMs = 0;
      let mediaRecorder = null, micStream = null, isRec = false, recSec = 0, recTimer = null, recAudioUrl = null, recAudioDur = 0;
      let camStream = null, camOpen = false, camImgUrl = null;
      let activeAudio = null, playingId = null, mintedPass = null, decrypted = {}, lastAlibi = null, geo = null, toastT = null;
      let viewedProfile = state.profile || null, profTab = 'timeline', profEditing = false, profEditSec = 'basic', profAboutSec = 'overview', profEditDraft = null, dirQuery = '', dirResults = null, editAvatarDraft = undefined, editCoverDraft = undefined;
      let notifFilter = 'all', logoutConfirmOpen = false;
      let topSearchOpen = false, topSearchQuery = '', topSearchResults = null;
      let talkTab = 'CIRCLE', talkThreadId = null, talkFilterQuery = '', talkReplyTo = null, talkEditingMsg = null;
      let talkDraft = '', talkVoiceOpen = false, talkIsRec = false, talkRecSec = 0, talkRecTimer = null, talkRecUrl = null, talkRecDur = 0;
      let talkSse = null, talkTypingTimer = null, talkLastTypingSentMs = 0, talkNewSearchResults = null;
      let sidebarExpanded = false;
      try { sidebarExpanded = localStorage.getItem('flare_sb_exp') === '1'; } catch (_e) {}

      const $ = (id) => document.getElementById(id);
      const val = (id, fb = '') => ($(id) ? $(id).value : fb);
      const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const fmtTime = (sec) => { const s = Math.max(0, Math.floor(Number(sec || 0))); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

      const svg = (body, w = 16, sw = 1.9) => '<svg width="' + w + '" height="' + w + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + sw + '" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
      const IC = {
        mark: '<img src="/logo.png" alt="Flare" class="brand-logo-img" />',
        flame: svg('<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>', 15),
        comment: svg('<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>', 15),
        share: svg('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>', 15),
        mic: svg('<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>', 16),
        micOff: svg('<line x1="1" y1="1" x2="23" y2="23"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6"/><path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>', 16),
        vol: svg('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>', 16),
        volOff: svg('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>', 16),
        hand: svg('<path d="M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2"/><path d="M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2"/><path d="M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>', 15),
        phoneOff: svg('<path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-3.33-2.67m-2.67-3.34a19.79 19.79 0 0 1-3.07-8.63A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91"/><line x1="23" y1="1" x2="1" y2="23"/>', 15),
        sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>', 15),
        moon: svg('<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>', 15),
        user: svg('<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'),
        userFill: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="7.5" r="4"/><path d="M4.5 20.2c0-3.6 3.3-6.2 7.5-6.2s7.5 2.6 7.5 6.2H4.5z"/></svg>',
        handle: svg('<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>'),
        userPlus: svg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/>', 16, 2.1),
        login: svg('<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/>', 15),
        logout: svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>', 15),
        lock: svg('<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'),
        eye: svg('<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>'),
        eyeOff: svg('<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>'),
        globe: svg('<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>'),
        chev: svg('<polyline points="6 9 12 15 18 9"/>', 15),
        pin: svg('<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>', 15),
        mail: svg('<rect x="2" y="4" width="20" height="16" rx="2.5"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>'),
        pulse: svg('<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>'),
        check: svg('<polyline points="20 6 9 17 4 12"/>', 12, 3.2),
        arrow: svg('<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>', 16, 2.1),
        shield: svg('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>', 15),
        home: svg('<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>', 17),
        pod: svg('<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>', 17),
        music: svg('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>', 17),
        poll: svg('<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>', 17),
        vault: svg('<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>', 17),
        orbit: svg('<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="9"/>', 17),
        cafe: svg('<path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/>', 17),
        mic: svg('<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/>', 15),
        cam: svg('<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>', 15),
        pen: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>', 15),
        spark: svg('<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>', 14, 2.1),
        phone: svg('<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/>', 15),
        alert: svg('<circle cx="12" cy="12" r="9"/><line x1="12" y1="8" x2="12" y2="12.5"/><line x1="12" y1="16" x2="12.01" y2="16"/>', 15, 2.1),
        briefcase: svg('<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>', 15),
        grad: svg('<path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>', 15),
        heart: svg('<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>', 15),
        calendar: svg('<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>', 15),
        link: svg('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>', 15),
        search: svg('<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>', 15),
        trash: svg('<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>', 14),
        bell: svg('<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>', 17),
        chat: '<span class="chat-bubble-ico" aria-hidden="true"></span>',
        tick1: svg('<polyline points="20 6 9 17 4 12"/>', 13, 2.4),
        tick2: svg('<path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/>', 14, 2.3),
        clock: svg('<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>', 12, 2.1),
        reply: svg('<polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>', 13, 2.1),
        pinChat: svg('<line x1="12" y1="17" x2="12" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"/>', 13, 2),
        image: svg('<rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>', 16, 1.9),
        send: svg('<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>', 15, 2),
        flame: svg('<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>', 12, 2.1),
        back: svg('<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>', 16, 2.1),
        ban: svg('<circle cx="12" cy="12" r="9"/><line x1="5.7" y1="5.7" x2="18.3" y2="18.3"/>', 14, 2),
        settings: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>', 15, 1.9),
        sidebar: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3.2"/><rect x="5.5" y="5.5" width="5" height="13" rx="1" fill="currentColor" stroke="none"/></svg>',
      };

      function initProfEditDraft(p) {
        profEditDraft = {
          displayName: p.displayName || '',
          pronouns: p.pronouns || '',
          headline: p.headline || '',
          bioStatus: p.bioStatus || '',
          bio: p.bio || '',
          jobTitle: p.jobTitle || '',
          workplace: p.workplace || '',
          education: p.education || '',
          highSchool: p.highSchool || '',
          cityLabel: p.cityLabel || 'Dhaka',
          hometown: p.hometown || '',
          gender: p.gender || '',
          relationshipStatus: p.relationshipStatus || '',
          birthday: p.birthday || '',
          languages: p.languages || '',
          interests: p.interests || '',
          website: p.website || '',
          phone: p.phone || '',
          profileVisibility: p.profileVisibility || 'public',
          showContactInfo: Boolean(p.showContactInfo),
        };
      }

      function syncProfEditDraft() {
        if (!profEditDraft) return;
        const map = [
          ['epDisplayName', 'displayName'], ['epPronouns', 'pronouns'], ['epHeadline', 'headline'],
          ['epBioStatus', 'bioStatus'], ['epBio', 'bio'], ['epJobTitle', 'jobTitle'],
          ['epWorkplace', 'workplace'], ['epEducation', 'education'], ['epHighSchool', 'highSchool'],
          ['epCity', 'cityLabel'], ['epHometown', 'hometown'], ['epGender', 'gender'],
          ['epRelationship', 'relationshipStatus'], ['epBirthday', 'birthday'],
          ['epLanguages', 'languages'], ['epInterests', 'interests'],
          ['epWebsite', 'website'], ['epPhone', 'phone'], ['epVisibility', 'profileVisibility'],
        ];
        for (let i = 0; i < map.length; i++) {
          const el = $(map[i][0]);
          if (el) profEditDraft[map[i][1]] = el.value;
        }
        const chk = $('epShowContact');
        if (chk) profEditDraft.showContactInfo = Boolean(chk.checked);
      }

      const authDraft = {
        displayName: '', handle: '', password: '', city: 'Dhaka', campusEmail: '', bio: '', over18: true,
        loginHandle: '', loginPassword: '',
      };

      function collectAuthDraft() {
        if ($('regDisplayName')) authDraft.displayName = val('regDisplayName');
        if ($('regHandle')) authDraft.handle = val('regHandle');
        if ($('regPassword')) authDraft.password = val('regPassword');
        if ($('regCity')) authDraft.city = val('regCity', 'Dhaka');
        if ($('regCampusEmail')) authDraft.campusEmail = val('regCampusEmail');
        if ($('regBio')) authDraft.bio = val('regBio');
        if ($('regAgeCheck')) authDraft.over18 = Boolean($('regAgeCheck').checked);
        if ($('loginHandle')) authDraft.loginHandle = val('loginHandle');
        if ($('loginPassword')) authDraft.loginPassword = val('loginPassword');
      }

      const field = (icon, id, ph, attrs = '', draftVal = '') =>
        '<div class="field-wrap"><span class="field-icon-l">' + icon + '</span><input id="' + id + '" value="' + esc(draftVal) + '" class="input has-l" placeholder="' + ph + '" ' + attrs + ' /></div>';

      const pwField = (id, draftVal = '') =>
        '<div class="field-wrap"><span class="field-icon-l">' + IC.lock + '</span>' +
        '<input id="' + id + '" type="' + (showPw ? 'text' : 'password') + '" value="' + esc(draftVal) + '" class="input has-l has-r" placeholder="Password" oninput="window.flareApp.clearAuthErr()" required />' +
        '<button type="button" class="field-icon-r" onclick="window.flareApp.togglePw()" aria-label="Show password">' + (showPw ? IC.eyeOff : IC.eye) + '</button></div>';

      function avatar(seed, sm, customUrl) {
        const s = String(seed || 'u');
        let resolvedImg = customUrl || null;
        if (!resolvedImg && state && state.session && (s === state.session.handle || s === state.session.displayName) && state.session.avatarDataUrl) {
          resolvedImg = state.session.avatarDataUrl;
        }
        if (resolvedImg && String(resolvedImg).startsWith('data:image/')) {
          return '<span class="avatar' + (sm ? ' sm' : '') + '"><img src="' + esc(resolvedImg) + '" alt="' + esc(s) + '" class="avatar-img" /></span>';
        }
        let h = 0;
        for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
        const cols = [['#FF512F', '#EC297B'], ['#6366F1', '#A855F7'], ['#0EA5E9', '#38BDF8'], ['#10B981', '#34D399'], ['#F59E0B', '#FB7185']][h % 5];
        const ini = s.replace(/^@/, '').trim().slice(0, 2).toUpperCase() || 'FL';
        return '<span class="avatar' + (sm ? ' sm' : '') + '"><svg viewBox="0 0 40 40" width="100%" height="100%"><defs><linearGradient id="g_' + (h % 997) + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="' + cols[0] + '"/><stop offset="100%" stop-color="' + cols[1] + '"/></linearGradient></defs><circle cx="20" cy="20" r="20" fill="url(#g_' + (h % 997) + ')"/><text x="20" y="20" text-anchor="middle" dominant-baseline="central" fill="#FFF" font-family="Plus Jakarta Sans, sans-serif" font-weight="700" font-size="13.5">' + esc(ini) + '</text></svg></span>';
      }

      const GENDER_LABELS = { 'male': 'Male', 'female': 'Female', 'non-binary': 'Non-binary', 'other': 'Custom', 'prefer-not-to-say': 'Prefer not to say' };
      const REL_LABELS = { 'single': 'Single', 'in-a-relationship': 'In a relationship', 'engaged': 'Engaged', 'married': 'Married', 'complicated': 'It is complicated', 'prefer-not-to-say': 'Prefer not to say' };

      function resizeImageFile(file, maxW, maxH, quality) {
        return new Promise((resolve, reject) => {
          if (!file || !file.type || !file.type.startsWith('image/')) {
            return reject(new Error('Choose a JPG, PNG, or WebP image file.'));
          }
          const reader = new FileReader();
          reader.onerror = () => reject(new Error('Could not read the selected image.'));
          reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('Invalid image file.'));
            img.onload = () => {
              let w = img.width || maxW, h = img.height || maxH;
              const ratio = Math.min(maxW / w, maxH / h, 1);
              w = Math.max(1, Math.round(w * ratio));
              h = Math.max(1, Math.round(h * ratio));
              const canvas = document.createElement('canvas');
              canvas.width = w;
              canvas.height = h;
              const ctx = canvas.getContext('2d');
              ctx.drawImage(img, 0, 0, w, h);
              resolve(canvas.toDataURL('image/jpeg', quality || 0.84));
            };
            img.src = String(reader.result || '');
          };
          reader.readAsDataURL(file);
        });
      }

      function humanize(raw) {
        const m = String(raw || '').replace(/^[A-Z][A-Z0-9_]{2,}:\s*/, '').trim();
        if (!m || /^[A-Z][A-Z0-9_]{2,}$/.test(m)) return 'Something went wrong. Please try again.';
        if (/failed to fetch|networkerror|load failed/i.test(m)) return 'Could not connect. Check your internet connection and try again.';
        if (/notallowederror|permission denied/i.test(m)) return 'Allow microphone or camera access in your browser settings.';
        if (/notfounderror|requested device not found/i.test(m)) return 'No microphone or camera was found on this device.';
        if (/notreadableerror|could not start video|could not start audio/i.test(m)) return 'Your camera or microphone is currently in use by another app.';
        if (/quotaexceeded/i.test(m)) return 'Browser storage is full. Clear some space and try again.';
        if (/\b(relation|column|constraint|syntax error|violates|operator does not exist|null value in column|typeerror|referenceerror|rangeerror|cannot read propert|is not a function|unexpected token|at position \d+|econnrefused|etimedout|database_unavailable)\b/i.test(m)) {
          return 'Could not save your changes right now. Please try again.';
        }
        return m;
      }

      function setAuthErr(msg) {
        const box = $('authAlert'), txt = $('authAlertMsg');
        if (!box || !txt) { if (msg) toast(msg, true); return; }
        if (!msg) { box.className = 'form-alert'; txt.textContent = ''; return; }
        txt.textContent = humanize(msg);
        box.className = 'form-alert visible';
      }

      function toast(msg, err) {
        const el = $('flareToast'), ttl = $('flareToastTitle'), txt = $('flareToastMsg'), ico = $('flareToastIcon');
        if (!el || !txt) return;
        const clean = humanize(msg);
        if (ttl) ttl.textContent = err ? 'Action needed' : 'Updated';
        txt.textContent = clean;
        if (ico) ico.innerHTML = err ? IC.alert : IC.check;
        el.className = 'toast visible' + (err ? ' error' : '');
        if (toastT) clearTimeout(toastT);
        toastT = setTimeout(() => { el.className = 'toast'; }, 4000);
      }

      async function api(method, path, body) {
        const headers = {
          'content-type': 'application/json',
          'x-flare-nonce': Math.random().toString(36).slice(2) + Date.now().toString(36),
          'x-flare-ts': String(Date.now()),
        };
        if (authToken) headers['authorization'] = 'Bearer ' + authToken;
        const res = await fetch(path, { method, headers, body: method === 'POST' ? JSON.stringify(body || {}) : undefined });
        let data = {};
        try { data = await res.json(); } catch (_e) { data = {}; }
        if (!res.ok) throw new Error(humanize(data.error || 'Something went wrong. Please try again.'));
        return data;
      }

      function persistCachedState(snap) {
        try {
          if (snap && snap.theme) localStorage.setItem('flare_theme', snap.theme);
          if (!snap || !snap.authenticated || !snap.session) {
            sessionStorage.removeItem('flare_cached_state');
            return;
          }
          try {
            sessionStorage.setItem('flare_cached_state', JSON.stringify(snap));
          } catch (_quotaErr) {
            const slim = {
              authenticated: true,
              theme: snap.theme,
              activeSurface: snap.activeSurface,
              session: snap.session,
              profile: snap.profile ? { ...snap.profile, recentPosts: [] } : null,
              notifications: snap.notifications || { unreadCount: 0, items: [] },
              talks: snap.talks ? { ...snap.talks, activeMessages: [] } : { totalUnreadCount: 0, circleUnreadCount: 0, knocksUnreadCount: 0, activeThreadId: null, threads: [], activeMessages: [] },
              nearbyUsers: snap.nearbyUsers || [],
              openPods: snap.openPods || [],
              radar: snap.radar ? { ...snap.radar, capsules: [] } : { capsules: [] },
              pod: snap.pod || { podId: null, participants: [], messages: [] },
              musicSync: snap.musicSync || { activeTrack: null, matchedListeners: [] },
              showdown: snap.showdown || { hasActiveShowdown: false, votesA: 0, votesB: 0 },
              vault: snap.vault || { capsules: [] },
              orbits: snap.orbits || { innerMax: 15, outerMax: 150, peers: [] },
              partnerPortal: snap.partnerPortal || { venues: [] },
            };
            sessionStorage.setItem('flare_cached_state', JSON.stringify(slim));
          }
        } catch (_e) {}
      }

      function closeTalkSse() {
        if (talkSse) {
          try { talkSse.close(); } catch (_e) {}
          talkSse = null;
        }
      }

      function ensureTalkSse() {
        if (!authToken || !state || !state.authenticated || typeof EventSource === 'undefined') return;
        if (talkSse && talkSse.readyState !== 2) return;
        closeTalkSse();
        try {
          talkSse = new EventSource('/api/talks/stream?token=' + encodeURIComponent(authToken));
          talkSse.onmessage = (ev) => {
            try {
              const payload = JSON.parse(ev.data || '{}');
              if (payload.type === 'ping') return;
              if (payload.type === 'message' && payload.threadId) {
                if (state.activeSurface === 'talks' && talkThreadId === payload.threadId) {
                  api('POST', '/api/talks/read', { threadId: payload.threadId }).then(() => sync(null, true)).catch(() => {});
                } else {
                  api('POST', '/api/talks/delivered', { threadId: payload.threadId }).then(() => sync(null, true)).catch(() => {});
                }
                return;
              }
              sync(null, true).catch(() => {});
            } catch (_e) {}
          };
          talkSse.onerror = () => { closeTalkSse(); };
        } catch (_e) {}
      }

      async function sync(msg, redraw = true) {
        const snap = await api('GET', '/api/state' + (talkThreadId ? '?threadId=' + encodeURIComponent(talkThreadId) : ''));
        if (!snap || !snap.authenticated) {
          closeTalkSse();
          authToken = '';
          try {
            sessionStorage.removeItem('flare_auth_token');
            sessionStorage.removeItem('flare_cached_state');
          } catch (_e) {}
        }
        if (window.__desiredSurface && snap && snap.authenticated) {
          snap.activeSurface = window.__desiredSurface;
        }
        state = snap;
        persistCachedState(snap);
        if (state.profile && (!viewedProfile || viewedProfile.isOwnProfile)) {
          viewedProfile = state.profile;
        }
        document.documentElement.setAttribute('data-theme', state.theme || 'day');
        if (state.authenticated) ensureTalkSse();
        if (redraw) render();
        if (msg) toast(msg, false);
      }

      const act = (fn) => async (...args) => { try { await fn(...args); } catch (e) { toast(e.message, true); } };

      function stopStreams() {
        if (recTimer) { clearInterval(recTimer); recTimer = null; }
        if (talkRecTimer) { clearInterval(talkRecTimer); talkRecTimer = null; }
        if (mediaRecorder && mediaRecorder.state !== 'inactive') { try { mediaRecorder.stop(); } catch (_e) {} }
        if (micStream) { micStream.getTracks().forEach((t) => t.stop()); micStream = null; }
        if (camStream) { camStream.getTracks().forEach((t) => t.stop()); camStream = null; }
        isRec = false; talkIsRec = false; camOpen = false;
      }

      function ringAlibi(line) {
        try {
          const Ctx = window.AudioContext || window.webkitAudioContext;
          if (Ctx) {
            const ctx = new Ctx(), t0 = ctx.currentTime;
            [0, 0.34].forEach((off) => {
              const o = ctx.createOscillator(), g = ctx.createGain();
              o.frequency.setValueAtTime(440, t0 + off);
              o.frequency.setValueAtTime(480, t0 + off + 0.12);
              g.gain.setValueAtTime(0.14, t0 + off);
              g.gain.exponentialRampToValueAtTime(0.001, t0 + off + 0.26);
              o.connect(g); g.connect(ctx.destination);
              o.start(t0 + off); o.stop(t0 + off + 0.28);
            });
          }
          if ('speechSynthesis' in window) {
            setTimeout(() => { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(line)); }, 700);
          }
        } catch (_e) {}
      }

      function renderAuth() {
        const isDay = state.theme !== 'night';
        const cities = ['Dhaka', 'Chittagong', 'Sylhet', 'Rajshahi', 'Austin', 'New York', 'Toronto', 'London']
          .map((c) => '<option value="' + c + '"' + (c === authDraft.city ? ' selected' : '') + '>' + c + '</option>').join('');

        // Dedicated Full-Screen Forgot Password View (Exact Parity with Mobile)
        if (authTab === 'forgot') {
          return '<div class="auth-page">' +
            '<header class="auth-topbar">' +
              '<button type="button" class="btn btn-pill btn-sm" onclick="window.flareApp.setTab(\\'login\\')">Back</button>' +
              '<button type="button" class="btn btn-pill btn-sm theme-toggle-btn" onclick="window.flareApp.toggleTheme()">' +
                (isDay ? IC.sun + '<span>Light</span>' : IC.moon + '<span>Dark</span>') +
              '</button>' +
            '</header>' +
            '<div class="auth-center">' +
              '<div class="auth-card">' +
                '<h1 style="margin:0 0 6px;font-family:var(--font-display);font-size:22px;font-weight:800;">Reset password</h1>' +
                '<p style="margin:0 0 18px;font-size:13.5px;color:var(--txt-sub);line-height:1.5;">Enter your registered email address and we will send you a password reset link.</p>' +
                '<div id="authAlert" class="form-alert" role="alert" style="border-left:4px solid #E11D48;border-radius:12px;margin-bottom:12px;"><span style="display:inline-flex;margin-top:1px;">' + IC.alert + '</span><span id="authAlertMsg"></span></div>' +
                (regInfoMsg ? '<div style="background:rgba(16,185,129,0.12);border:1px solid rgba(16,185,129,0.3);color:#047857;border-radius:12px;padding:10px 14px;font-size:12.5px;font-weight:600;margin-bottom:14px;">' + esc(regInfoMsg) + '</div>' : '') +
                '<form onsubmit="event.preventDefault();window.flareApp.sendPasswordReset();" style="display:flex;flex-direction:column;gap:12px;">' +
                  field(IC.mail, 'forgotEmail', 'Email', 'type="email" required oninput="window.flareApp.clearAuthErr()"', authDraft.campusEmail) +
                  '<button type="submit" class="btn btn-primary" style="width:100%;height:44px;border-radius:14px;font-size:14.5px;justify-content:center;">' + (regSending ? 'Sending...' : 'Send Reset Link') + '</button>' +
                '</form>' +
              '</div>' +
            '</div>' +
          '</div>';
        }

        // Dedicated Full-Screen Email Verification View (Exact Parity with Mobile)
        if (authTab === 'register' && regStep === 3) {
          const badgeInner = regEmailVerified
            ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
            : '<span style="display:inline-flex;gap:3px;align-items:center;"><span class="wdot"></span><span class="wdot" style="animation-delay:.15s"></span><span class="wdot" style="animation-delay:.3s"></span></span>';
          return '<style>@keyframes wdot{0%,80%,100%{transform:translateY(0)}40%{transform:translateY(-4px)}}.wdot{width:5px;height:5px;border-radius:50%;background:#fff;display:inline-block;animation:wdot 1.1s infinite ease-in-out;}</style>' +
            '<div class="auth-page">' +
              '<header class="auth-topbar">' +
                '<button type="button" class="btn btn-pill btn-sm" onclick="window.flareApp.regBack()">Back</button>' +
                '<button type="button" class="btn btn-pill btn-sm theme-toggle-btn" onclick="window.flareApp.toggleTheme()">' +
                  (isDay ? IC.sun + '<span>Light</span>' : IC.moon + '<span>Dark</span>') +
                '</button>' +
              '</header>' +
              '<div class="auth-center">' +
                '<div style="width:100%;max-width:404px;text-align:center;padding:12px;">' +
                  '<div style="width:112px;height:112px;border-radius:56px;margin:0 auto 22px;background:rgba(236,41,123,0.1);border:1px solid rgba(236,41,123,0.22);display:flex;align-items:center;justify-content:center;position:relative;">' +
                    '<div style="width:72px;height:54px;border-radius:14px;background:var(--bg-card);border:1.5px solid rgba(236,41,123,0.35);display:flex;align-items:center;justify-content:center;color:#EC297B;box-shadow:0 8px 24px rgba(236,41,123,0.16);">' +
                      '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#EC297B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="m22 7-10 7L2 7"/></svg>' +
                    '</div>' +
                    '<div style="position:absolute;right:10px;bottom:12px;width:34px;height:34px;border-radius:17px;background:' + (regEmailVerified ? '#10B981' : '#EC297B') + ';border:3px solid var(--bg-page);display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(0,0,0,0.2);">' + badgeInner + '</div>' +
                  '</div>' +
                  '<h1 style="margin:0 0 6px;font-family:var(--font-display);font-size:26px;font-weight:800;letter-spacing:-0.025em;">' + (regEmailVerified ? 'Email verified' : 'Verify your email') + '</h1>' +
                  '<p style="margin:0 0 22px;font-size:14px;color:var(--txt-sub);">' + (regEmailVerified ? 'Your email is confirmed. You are ready to join Flare.' : 'One quick step before you get started.') + '</p>' +
                  '<div id="authAlert" class="form-alert" role="alert" style="border-left:4px solid #E11D48;border-radius:12px;margin-bottom:14px;text-align:left;"><span style="display:inline-flex;margin-top:1px;">' + IC.alert + '</span><span id="authAlertMsg"></span></div>' +
                  (regInfoMsg ? '<div style="background:rgba(16,185,129,0.12);border:1px solid rgba(16,185,129,0.3);color:#047857;border-radius:12px;padding:10px 14px;font-size:12.5px;font-weight:600;margin-bottom:14px;">' + esc(regInfoMsg) + '</div>' : '') +
                  '<div style="display:flex;align-items:center;gap:14px;background:var(--bg-card);border:1px solid ' + (regEmailVerified ? 'rgba(16,185,129,0.45)' : 'var(--bdr-input)') + ';border-radius:16px;padding:14px 16px;margin-bottom:18px;text-align:left;">' +
                    '<span style="color:' + (regEmailVerified ? '#10B981' : '#EC297B') + ';display:inline-flex;">' + IC.mail + '</span>' +
                    '<div style="width:1px;height:28px;background:var(--bdr-input);"></div>' +
                    '<div style="flex:1;min-width:0;"><div style="font-size:10.5px;font-weight:700;color:var(--txt-sub);letter-spacing:0.6px;">' + (regEmailVerified ? 'VERIFIED EMAIL ADDRESS' : 'VERIFICATION EMAIL SENT TO') + '</div><div style="font-size:14.5px;font-weight:700;margin-top:2px;overflow:hidden;text-overflow:ellipsis;">' + esc(authDraft.campusEmail) + '</div></div>' +
                  '</div>' +
                  (!regEmailVerified
                    ? '<p style="font-size:13px;color:var(--txt-sub);line-height:1.55;margin:0 0 22px;">We&#39;ve sent you a verification link. Please check your inbox and click the link to verify your account.</p>' +
                      '<button type="button" class="btn btn-primary" style="width:100%;height:48px;border-radius:16px;font-size:15px;" onclick="window.flareApp.verifyEmailStep()">' + (regVerifying ? 'Verifying...' : IC.check + '<span>I&#39;ve verified my email</span>') + '</button>' +
                      '<div style="margin-top:20px;"><button type="button" style="background:none;border:none;color:#EC297B;font-size:13.5px;font-weight:700;cursor:pointer;" onclick="window.flareApp.resendVerifyEmail()">Resend verification email</button><div style="font-size:12px;color:var(--txt-sub);margin-top:6px;">Didn&#39;t receive the email? Check your spam folder.</div></div>'
                    : '<label class="check-row" style="background:var(--bg-card);border:1px solid var(--bdr-input);border-radius:14px;padding:12px 14px;margin-bottom:18px;text-align:left;"><input id="regAgeCheck" type="checkbox" ' + (authDraft.over18 ? 'checked' : '') + ' onchange="authDraft.over18=this.checked;window.flareApp.clearAuthErr()" /><span class="check-box">' + IC.check + '</span><span>I confirm I am 18 years or older</span></label>' +
                      '<button type="button" class="btn btn-primary" style="width:100%;height:48px;border-radius:16px;font-size:15px;" onclick="window.flareApp.completeFirebaseRegister()">Create Account</button>'
                  ) +
                '</div>' +
              '</div>' +
            '</div>';
        }

        const stepTitle = regStep === 1 ? 'Your Identity' : 'Account Security';
        return '<div class="auth-page">' +
          '<header class="auth-topbar">' +
            '<div class="brand"><div class="brand-logo">' + IC.mark + '</div><span class="brand-title">Flare</span></div>' +
            '<button type="button" class="btn btn-pill btn-sm theme-toggle-btn" onclick="window.flareApp.toggleTheme()">' +
              (isDay ? IC.sun + '<span>Light</span>' : IC.moon + '<span>Dark</span>') +
            '</button>' +
          '</header>' +
          '<div class="auth-center">' +
            '<div class="auth-card">' +
              '<div style="text-align:center;margin-bottom:16px;">' +
                '<h1 style="margin:0 0 4px;font-family:var(--font-display);font-size:22px;font-weight:800;letter-spacing:-0.025em;">Meet real people nearby</h1>' +
                '<p style="margin:0;font-size:13px;color:var(--txt-sub);">Live voice, real pods, zero bots.</p>' +
              '</div>' +
              '<div class="seg-track" style="margin-bottom:16px;">' +
                '<button type="button" class="seg-btn ' + (authTab === 'login' ? 'active' : '') + '" onclick="window.flareApp.setTab(\\'login\\')">' + IC.login + '<span>Sign In</span></button>' +
                '<button type="button" class="seg-btn ' + (authTab === 'register' ? 'active' : '') + '" onclick="window.flareApp.setTab(\\'register\\')">' + IC.userFill + '<span>Create Account</span></button>' +
              '</div>' +
              (authTab === 'register'
                ? '<div style="margin-bottom:14px;">' +
                    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;"><strong style="font-size:14.5px;">' + stepTitle + '</strong><span style="font-size:12px;font-weight:700;color:#EC297B;">Step ' + regStep + ' of 3</span></div>' +
                    '<div style="display:flex;gap:6px;"><div style="flex:1;height:4px;border-radius:99px;background:#EC297B;"></div><div style="flex:1;height:4px;border-radius:99px;background:' + (regStep >= 2 ? '#EC297B' : 'var(--bdr-input)') + ';"></div><div style="flex:1;height:4px;border-radius:99px;background:var(--bdr-input);"></div></div>' +
                  '</div>' +
                  '<form onsubmit="event.preventDefault();window.flareApp.regNext();" style="display:flex;flex-direction:column;gap:10px;">' +
                    (regStep === 1
                      ? field(IC.user, 'regDisplayName', 'Full name', 'required oninput="window.flareApp.clearAuthErr()"', authDraft.displayName) +
                        field(IC.handle, 'regHandle', 'Username', 'required oninput="window.flareApp.guardHandle(this)"', authDraft.handle) +
                        '<div style="display:flex;gap:8px;"><div class="field-wrap" style="flex:1;"><span class="field-icon-l">' + IC.globe + '</span><select id="regCity" class="select has-l">' + cities + '</select><span class="field-icon-r" style="pointer-events:none;">' + IC.chev + '</span></div>' +
                        '<button type="button" class="btn" style="height:41px;" onclick="window.flareApp.detectGps()">' + IC.pin + '<span id="gpsBtnText">' + (geo ? 'GPS Set' : 'Use GPS') + '</span></button></div>'
                      : pwField('regPassword', authDraft.password) +
                        field(IC.mail, 'regCampusEmail', 'Email', 'type="email" required oninput="window.flareApp.clearAuthErr()"', authDraft.campusEmail) +
                        field(IC.pulse, 'regBio', 'Short bio', 'oninput="window.flareApp.clearAuthErr()"', authDraft.bio)
                    ) +
                    '<div id="authAlert" class="form-alert" role="alert" style="border-left:4px solid #E11D48;border-radius:12px;"><span style="display:inline-flex;margin-top:1px;">' + IC.alert + '</span><span id="authAlertMsg"></span></div>' +
                    '<div style="display:flex;gap:10px;margin-top:4px;">' +
                      (regStep === 2 ? '<button type="button" class="btn" style="flex:1;height:43px;border-radius:999px;justify-content:center;" onclick="window.flareApp.regBack()">Back</button>' : '') +
                      '<button type="submit" class="btn btn-primary" style="flex:2;height:43px;border-radius:999px;font-size:14px;justify-content:center;">' + (regSending ? 'Sending link...' : 'Next') + '</button>' +
                    '</div>' +
                  '</form>'
                : '<form onsubmit="event.preventDefault();window.flareApp.login();" style="display:flex;flex-direction:column;gap:10px;">' +
                    field(IC.handle, 'loginHandle', '@username or Email', 'required oninput="window.flareApp.clearAuthErr()"', authDraft.loginHandle) +
                    pwField('loginPassword', authDraft.loginPassword) +
                    '<div style="display:flex;justify-content:flex-end;margin-top:-4px;"><button type="button" style="background:none;border:none;color:#EC297B;font-size:12.5px;font-weight:700;cursor:pointer;padding:2px 0;" onclick="window.flareApp.openForgot()">Forgot password?</button></div>' +
                    '<div id="authAlert" class="form-alert" role="alert" style="border-left:4px solid #E11D48;border-radius:12px;"><span style="display:inline-flex;margin-top:1px;">' + IC.alert + '</span><span id="authAlertMsg"></span></div>' +
                    '<button type="submit" class="btn btn-primary" style="width:100%;height:43px;font-size:14px;margin-top:3px;">' + IC.login + '<span>Sign In</span>' + IC.arrow + '</button>' +
                  '</form>'
              ) +
              '<div style="display:flex;align-items:center;gap:10px;margin:16px 0 12px;font-size:12px;color:var(--txt-sub);"><div style="flex:1;height:1px;background:var(--bdr-input);"></div><span>or continue with</span><div style="flex:1;height:1px;background:var(--bdr-input);"></div></div>' +
              '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">' +
                '<a href="/auth/google-mobile" class="btn" style="height:42px;border-radius:12px;justify-content:center;gap:6px;text-decoration:none;"><svg width="16" height="16" viewBox="0 0 24 24"><path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"/></svg><span>Google</span></a>' +
                '<button type="button" class="btn" style="height:42px;border-radius:12px;justify-content:center;gap:6px;" onclick="window.flareApp.showAuthInfo(\\'Apple Sign-In is coming soon. Please continue with Google or Email.\\')"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z"/></svg><span>Apple</span></button>' +
                '<button type="button" class="btn" style="height:42px;border-radius:12px;justify-content:center;gap:6px;" onclick="window.flareApp.showAuthInfo(\\'Facebook Login is coming soon. Please continue with Google or Email.\\')"><svg width="16" height="16" viewBox="0 0 24 24" fill="#1877F2"><path d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.41c0-3.025 1.792-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.97h-1.513c-1.491 0-1.956.93-1.956 1.886v2.268h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z"/></svg><span>Facebook</span></button>' +
              '</div>' +
              '<div style="border-top:1px solid var(--bdr-input);margin-top:16px;padding-top:12px;display:flex;align-items:center;justify-content:center;gap:6px;font-size:12px;color:var(--txt-sub);">' +
                IC.shield + '<span>Private by design. Never shared.</span>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>';
      }

      function renderComposer() {
        const s = state.session;
        let media = '';
        if (composerMode === 'VOICE_WAVEFORM') {
          media = '<div class="soft-box" style="margin-top:10px;">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
              '<div>' + (isRec ? '<span class="rec-dot"></span> <strong style="font-size:13px;color:var(--danger);">Recording ' + fmtTime(recSec) + ' / 0:30</strong>' : recAudioUrl ? '<span class="badge live">Voice ready (' + fmtTime(recAudioDur) + ')</span>' : '<span style="font-size:12.5px;color:var(--txt-sub);">30s microphone note</span>') + '</div>' +
              '<div style="display:flex;gap:6px;">' +
                (!isRec ? '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.startVoice()">' + IC.mic + '<span>' + (recAudioUrl ? 'Redo' : 'Record') + '</span></button>' : '<button type="button" class="btn btn-danger btn-sm" onclick="window.flareApp.stopVoice()">Stop</button>') +
                (recAudioUrl && !isRec ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.clearVoice()">Clear</button>' : '') +
              '</div>' +
            '</div>' +
            (recAudioUrl && !isRec ? '<audio controls src="' + recAudioUrl + '" style="width:100%;height:34px;margin-top:8px;"></audio>' : '') +
          '</div>';
        } else if (composerMode === 'DUAL_LIVE_LENS') {
          media = '<div class="soft-box" style="margin-top:10px;">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">' +
              '<span style="font-size:12.5px;color:var(--txt-sub);">Live camera moment</span>' +
              '<div style="display:flex;gap:6px;">' +
                (!camOpen && !camImgUrl ? '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.openCam()">' + IC.cam + '<span>Open Camera</span></button>' : '') +
                (camOpen ? '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.snapCam()">Capture</button><button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.closeCam()">Cancel</button>' : '') +
                (camImgUrl ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.retakeCam()">Retake</button>' : '') +
              '</div>' +
            '</div>' +
            (camOpen ? '<video id="liveCamPreview" autoplay playsinline muted style="width:100%;max-height:240px;border-radius:12px;background:#000;object-fit:cover;"></video>' : '') +
            (camImgUrl ? '<img src="' + camImgUrl + '" alt="Live capture" style="width:100%;max-height:240px;border-radius:12px;object-fit:cover;" />' : '') +
          '</div>';
        }

        return '<div class="card composer-card">' +
          '<div class="composer-body">' +
            avatar(s.handle || s.displayName, false, s.avatarDataUrl) +
            '<div style="flex:1;min-width:0;">' +
              '<textarea id="flareTopicInput" class="textarea composer-input" placeholder="What\\'s happening nearby?"></textarea>' +
              media +
              '<div class="composer-actions">' +
                '<div class="composer-modes">' +
                  '<button type="button" class="btn btn-sm btn-pill composer-btn ' + (composerMode === 'LIVE_KEYSTROKE' ? 'btn-primary' : '') + '" onclick="window.flareApp.setMode(\\'LIVE_KEYSTROKE\\')">' + IC.pen + '<span>Text</span></button>' +
                  '<button type="button" class="btn btn-sm btn-pill composer-btn ' + (composerMode === 'VOICE_WAVEFORM' ? 'btn-primary' : '') + '" onclick="window.flareApp.setMode(\\'VOICE_WAVEFORM\\')">' + IC.mic + '<span>Voice</span></button>' +
                  '<button type="button" class="btn btn-sm btn-pill composer-btn ' + (composerMode === 'DUAL_LIVE_LENS' ? 'btn-primary' : '') + '" onclick="window.flareApp.setMode(\\'DUAL_LIVE_LENS\\')">' + IC.cam + '<span>Camera</span></button>' +
                  (s.campusDomain ? '<select class="select composer-aud-select" onchange="window.flareApp.setAud(this.value)"><option value="everyone" ' + (composerAudience === 'everyone' ? 'selected' : '') + '>Everyone</option><option value="campus" ' + (composerAudience === 'campus' ? 'selected' : '') + '>' + esc(s.campusDomain) + '</option></select>' : '') +
                '</div>' +
                '<button type="button" class="btn btn-primary btn-sm composer-post-btn" onclick="window.flareApp.dropFlare()"><span>Post</span>' + IC.arrow + '</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>';
      }

      function renderVoiceBar(c) {
        if (c.modality !== 'VOICE_WAVEFORM' || !c.audioDataUrl) return '';
        const on = playingId === c.capsuleId;
        const bars = [35, 68, 92, 50, 84, 100, 58, 42, 88, 70, 52, 90, 62, 46, 78, 54].map((h) => '<span class="wave-bar" style="height:' + Math.round(h * 0.2) + 'px;"></span>').join('');
        return '<div class="voice-player ' + (on ? 'playing' : '') + '">' +
          '<button type="button" class="play-circle" onclick="window.flareApp.playVoice(\\'' + esc(c.capsuleId) + '\\')">' +
            (on ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg>' : '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>') +
          '</button>' +
          '<div class="wave-bars">' + bars + '</div>' +
          '<span style="font-size:11.5px;font-weight:700;color:var(--txt-label);">' + fmtTime(c.audioDurationSec || 1) + '</span>' +
        '</div>';
      }

      function bindAntiPaste() {
        const el = $('flareTopicInput');
        if (!el) return;
        el.value = composerDraft;
        el.addEventListener('paste', (ev) => { ev.preventDefault(); pasteFlag = true; toast('Copy-paste is disabled. Type your live thought.', true); });
        el.addEventListener('input', (ev) => {
          if (ev.inputType === 'insertFromPaste' || ev.inputType === 'insertFromDrop') {
            el.value = composerDraft; pasteFlag = true; toast('Copy-paste is disabled.', true); return;
          }
          const prev = composerDraft.length;
          composerDraft = el.value;
          const ins = Math.max(0, composerDraft.length - prev);
          pasteFlag = false;
          const now = performance.now();
          if (ins > 0) {
            keystrokes.push({ deltaMs: lastKeyMs > 0 ? Math.max(20, Math.round(now - lastKeyMs)) : 95, charsInserted: ins });
            if (keystrokes.length > 60) keystrokes.shift();
            lastKeyMs = now;
          }
        });
      }

      function renderSurface() {
        const surf = state.activeSurface, s = state.session, isDay = state.theme !== 'night';

        if (surf === 'radar') {
          const r = state.radar, near = state.nearbyUsers || [];
          const stories = '<div class="stories-card">' +
            '<div class="story-item prof-link" onclick="window.flareApp.openMyProfile()"><div class="story-ring"><div class="story-ring-in">' + avatar(s.handle || s.displayName, false, s.avatarDataUrl) + '</div></div><span class="story-name">You</span></div>' +
            near.map((u) => '<div class="story-item prof-link" onclick="window.flareApp.openProfile(\\'' + esc(u.handle) + '\\')"><div class="story-ring"><div class="story-ring-in">' + avatar(u.handle, false, u.avatarDataUrl) + '</div></div><span class="story-name">' + esc(u.displayName) + '</span></div>').join('') +
          '</div>';

          const focusedId = window.__focusedCapsuleId || null;
          const visibleCapsules = focusedId ? r.capsules.filter((c) => c.capsuleId === focusedId) : r.capsules;
          const feed = visibleCapsules.length === 0
            ? '<div class="card" style="text-align:center;padding:30px 20px;">' +
                '<div style="font-family:var(--font-display);font-size:16px;font-weight:700;margin-bottom:4px;">' + (focusedId ? 'Post not found' : 'No live posts nearby') + '</div>' +
                '<p style="margin:0;font-size:13.5px;color:var(--txt-sub);">' + (focusedId ? 'This post may have expired or been removed.' : 'Share a moment above to open the first pod in ' + esc(s.cityLabel || 'your area') + '.') + '</p>' +
              '</div>'
            : visibleCapsules.map((c) => {
                const mine = c.authorUserId === s.userId, open = Boolean(c.isUnlockedForViewer);
                return '<article class="card">' +
                  '<div class="post-header"><div class="post-author prof-link" onclick="window.flareApp.openProfile(\\'' + esc(c.authorHandle) + '\\')">' + avatar(c.authorHandle || c.authorDisplayName, false, c.authorAvatarDataUrl) +
                    '<div><div class="post-name">' + esc(c.authorDisplayName) + ' <span style="font-weight:500;color:var(--txt-sub);font-size:12.5px;">@' + esc(c.authorHandle) + '</span>' + (mine ? ' <span class="badge accent">You</span>' : '') + '</div>' +
                    '<div class="post-meta">' + esc(c.authorLocationLabel || 'Nearby') + ' • ' + c.distanceMiles + ' mi</div></div></div>' +
                    '<span class="badge live">' + c.participantCount + ' in pod</span></div>' +
                  (open
                    ? (c.unlockedTopic ? '<div class="post-body">' + esc(c.unlockedTopic) + '</div>' : '') + renderVoiceBar(c) +
                      (c.modality === 'DUAL_LIVE_LENS' && c.mediaDataUrl ? '<img src="' + c.mediaDataUrl + '" alt="Moment" style="width:100%;max-height:300px;border-radius:14px;object-fit:cover;margin:6px 0;" />' : '')
                    : '<div class="soft-box" style="margin:10px 0;"><div style="font-weight:600;font-size:13.5px;margin-bottom:8px;">Post a Flare or unlock to view nearby activity.</div><button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.unlock(true)">' + IC.lock + '<span>Unlock Feed</span></button></div>'
                  ) +
                  '<style>.post-actions-row{display:flex;align-items:center;gap:6px;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;}.post-actions-row::-webkit-scrollbar{display:none;}@media(max-width:520px){.post-actions-row .act-lbl{display:none;}.post-actions-row .btn-pill{padding:0 10px;}}</style>' +
                  '<div class="post-actions"><div class="post-actions-row">' +
                    '<button type="button" class="btn btn-sm btn-pill ' + (c.viewerFlared ? 'btn-primary' : '') + '" onclick="window.flareApp.togglePostFlare(\\'' + esc(c.capsuleId) + '\\')">' + IC.flame + '<span class="act-lbl">Flare</span>' + (c.flareCount ? '<span>' + c.flareCount + '</span>' : '') + '</button>' +
                    '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.toggleComments(\\'' + esc(c.capsuleId) + '\\')">' + IC.comment + '<span class="act-lbl">Comment</span>' + (c.commentCount ? '<span>' + c.commentCount + '</span>' : '') + '</button>' +
                    '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.sharePost(\\'' + esc(c.capsuleId) + '\\')">' + IC.share + '<span class="act-lbl">Share</span></button>' +
                    '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.nav(\\'soundtrack-sync\\')">' + IC.music + '<span class="act-lbl">Sync</span></button>' +
                    '<button type="button" class="btn btn-primary btn-sm" style="flex-shrink:0;" onclick="window.flareApp.joinPod(\\'' + esc(c.podId) + '\\')"><span>Join Pod</span>' + IC.arrow + '</button>' +
                  '</div></div>' +
                  (window.__openCommentsId === c.capsuleId
                    ? '<div class="soft-box" style="margin-top:10px;padding:10px 12px;">' +
                        '<div style="display:flex;flex-direction:column;gap:8px;margin-bottom:10px;">' +
                          ((window.__commentsCache && window.__commentsCache[c.capsuleId] && window.__commentsCache[c.capsuleId].length)
                            ? window.__commentsCache[c.capsuleId].map((cm) => '<div style="font-size:13px;line-height:1.4;"><strong>' + esc(cm.authorDisplayName) + '</strong> <span style="color:var(--txt-sub);font-size:11.5px;">@' + esc(cm.authorHandle) + '</span><div>' + esc(cm.body) + '</div></div>').join('')
                            : '<div style="font-size:12.5px;color:var(--txt-sub);">No comments yet. Be the first to reply.</div>') +
                        '</div>' +
                        '<form onsubmit="event.preventDefault();window.flareApp.submitComment(\\'' + esc(c.capsuleId) + '\\',this.elements.cmt.value,this)" style="display:flex;gap:6px;">' +
                          '<input name="cmt" type="text" maxlength="500" placeholder="Write a comment..." style="flex:1;height:34px;border-radius:999px;border:1px solid var(--border);background:var(--surface-1);color:var(--txt-main);padding:0 12px;font-size:13px;" />' +
                          '<button type="submit" class="btn btn-primary btn-sm">Send</button>' +
                        '</form>' +
                      '</div>'
                    : '') +
                  '</article>';
              }).join('');

          if (focusedId) {
            return '<div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;"><button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.clearFocusedPost()">' + '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg><span>Back</span></button></div>' + feed;
          }
          return '<div class="page-header"><h1 class="page-title">Home</h1>' +
            '<div class="seg-track"><button type="button" class="seg-btn ' + (!r.campusRingActive ? 'active' : '') + '" style="height:31px;font-size:12px;padding:0 12px;" onclick="if(' + r.campusRingActive + ')window.flareApp.toggleCampus()">Everyone</button><button type="button" class="seg-btn ' + (r.campusRingActive ? 'active' : '') + '" style="height:31px;font-size:12px;padding:0 12px;" onclick="if(!' + r.campusRingActive + ')window.flareApp.toggleCampus()">Campus</button></div></div>' +
            stories + renderComposer() + feed;
        }

        if (surf === 'talks') {
          const tk = state.talks || { totalUnreadCount: 0, circleUnreadCount: 0, knocksUnreadCount: 0, activeThreadId: null, threads: [], activeMessages: [] };
          const allThreads = tk.threads || [];
          const qLower = (talkFilterQuery || '').trim().toLowerCase().replace(/^@+/, '');
          const filteredThreads = allThreads.filter((t) => {
            const matchFolder = talkTab === 'KNOCKS' ? t.folder === 'KNOCKS' : t.folder === 'CIRCLE';
            if (!matchFolder) return false;
            if (!qLower) return true;
            return (t.peerDisplayName || '').toLowerCase().includes(qLower) || (t.peerHandle || '').toLowerCase().includes(qLower) || (t.lastMessagePreview || '').toLowerCase().includes(qLower);
          });
          const activeThread = talkThreadId ? allThreads.find((t) => t.threadId === talkThreadId) || null : null;
          const msgs = activeThread && tk.activeThreadId === activeThread.threadId ? (tk.activeMessages || []) : [];

          const renderReceiptTick = (dState, showWord) => {
            if (!dState) return '';
            if (dState === 'SENDING') return '<span class="talks-tick" title="Sending">' + IC.clock + (showWord ? '<span style="margin-left:3px;">Sending</span>' : '') + '</span>';
            if (dState === 'READ') return '<span class="talks-tick seen" title="Seen">' + IC.tick2 + (showWord ? '<span style="margin-left:3px;">Seen</span>' : '') + '</span>';
            if (dState === 'DELIVERED') return '<span class="talks-tick delivered" title="Delivered">' + IC.tick2 + (showWord ? '<span style="margin-left:3px;">Delivered</span>' : '') + '</span>';
            return '<span class="talks-tick" title="Sent">' + IC.tick1 + (showWord ? '<span style="margin-left:3px;">Sent</span>' : '') + '</span>';
          };

          const reactIcon = (code) => {
            if (code === 'heart') return IC.heart;
            if (code === 'fire') return IC.flame;
            if (code === 'agree') return IC.check;
            return IC.spark;
          };

          const newSearchHtml = talkNewSearchResults !== null
            ? '<div style="border-bottom:1px solid var(--bdr-input);padding:8px 10px;max-height:190px;overflow-y:auto;background:var(--bg-soft);display:flex;flex-direction:column;gap:5px;">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;font-weight:700;color:var(--txt-sub);text-transform:uppercase;letter-spacing:0.03em;"><span>Start Talk / Knock</span><button type="button" style="border:none;background:none;color:var(--pink);font-weight:700;cursor:pointer;font-size:11.5px;" onclick="window.flareApp.clearTalkMemberSearch()">Close</button></div>' +
                (talkNewSearchResults.length === 0
                  ? '<div style="font-size:12.5px;color:var(--txt-sub);padding:6px 2px;">No members found.</div>'
                  : talkNewSearchResults.map((u) =>
                      '<div class="soft-box prof-link" onclick="window.flareApp.startTalkWith(\\'' + esc(u.handle) + '\\')" style="padding:7px 10px;background:var(--bg-card);display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
                        '<div style="display:flex;align-items:center;gap:8px;min-width:0;">' + avatar(u.handle, true, u.avatarDataUrl) +
                          '<div style="min-width:0;"><div style="font-weight:700;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(u.displayName) + '</div><div style="font-size:11.5px;color:var(--txt-sub);">@' + esc(u.handle) + '</div></div>' +
                        '</div>' +
                        '<span class="badge accent">Talk</span>' +
                      '</div>'
                    ).join('')
                ) +
              '</div>'
            : '';

          const listPane = '<div class="talks-list-pane">' +
            '<div class="talks-list-head">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
                '<div style="display:flex;align-items:center;gap:8px;"><h1 class="page-title" style="font-size:20px;">Talks</h1>' + (tk.totalUnreadCount > 0 ? '<span class="badge accent">' + tk.totalUnreadCount + '</span>' : '') + '</div>' +
                '<span class="badge" title="AES-256-GCM Envelope Protected">' + IC.lock + '<span>Secured</span></span>' +
              '</div>' +
              '<div class="field-wrap" style="margin:0;">' +
                '<span class="field-icon-l">' + IC.search + '</span>' +
                '<input id="talkSearchBox" class="input has-l" style="height:36px;font-size:13px;" placeholder="Search Circle or @username..." value="' + esc(talkFilterQuery) + '" oninput="window.flareApp.onTalkFilter(this.value)" />' +
              '</div>' +
              '<div class="seg-track" style="width:100%;display:grid;grid-template-columns:1fr 1fr;">' +
                '<button type="button" class="seg-btn ' + (talkTab === 'CIRCLE' ? 'active' : '') + '" style="justify-content:center;height:32px;font-size:12.5px;" onclick="window.flareApp.setTalkTab(\\'CIRCLE\\')"><span>Circle</span>' + (tk.circleUnreadCount > 0 ? '<span class="nav-badge" style="margin-left:6px;min-width:18px;height:18px;font-size:10px;">' + tk.circleUnreadCount + '</span>' : '') + '</button>' +
                '<button type="button" class="seg-btn ' + (talkTab === 'KNOCKS' ? 'active' : '') + '" style="justify-content:center;height:32px;font-size:12.5px;" onclick="window.flareApp.setTalkTab(\\'KNOCKS\\')"><span>Knocks</span>' + (tk.knocksUnreadCount > 0 ? '<span class="nav-badge" style="margin-left:6px;min-width:18px;height:18px;font-size:10px;">' + tk.knocksUnreadCount + '</span>' : '') + '</button>' +
              '</div>' +
            '</div>' +
            newSearchHtml +
            '<div class="talks-thread-list">' +
              (filteredThreads.length === 0
                ? '<div style="text-align:center;padding:34px 16px;color:var(--txt-sub);">' +
                    '<div style="display:inline-flex;width:42px;height:42px;border-radius:50%;background:var(--bg-soft);color:var(--pink);align-items:center;justify-content:center;margin-bottom:8px;">' + IC.chat + '</div>' +
                    '<div style="font-weight:700;font-size:14.5px;color:var(--txt-main);margin-bottom:4px;">' + (talkTab === 'KNOCKS' ? 'No pending Knocks' : 'No active Talks yet') + '</div>' +
                    '<div style="font-size:12.5px;line-height:1.45;">' + (talkTab === 'KNOCKS' ? 'Intro messages from people outside your Circle stay safely filtered here until you accept.' : 'Search a member above or tap Open Talk on any profile in your Close Circle.') + '</div>' +
                  '</div>'
                : filteredThreads.map((t) => {
                    const isSel = activeThread && activeThread.threadId === t.threadId;
                    return '<button type="button" class="talks-thread-item ' + (isSel ? 'active ' : '') + (t.unreadCount > 0 ? 'unread' : '') + '" onclick="window.flareApp.selectTalkThread(\\'' + esc(t.threadId) + '\\')">' +
                      avatar(t.peerHandle, false, t.peerAvatarDataUrl) +
                      '<div style="flex:1;min-width:0;">' +
                        '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">' +
                          '<div style="display:flex;align-items:center;gap:5px;min-width:0;">' +
                            '<span style="font-weight:700;font-size:13.8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(t.peerDisplayName) + '</span>' +
                            (t.isPinned ? '<span style="color:var(--pink);display:inline-flex;" title="Pinned">' + IC.pinChat + '</span>' : '') +
                            (t.peerConnectionTier === 'INNER' ? '<span class="badge accent" style="padding:1px 6px;font-size:9.5px;">15</span>' : '') +
                          '</div>' +
                          '<span style="font-size:11px;color:' + (t.unreadCount > 0 ? 'var(--pink);font-weight:700' : 'var(--txt-muted)') + ';flex-shrink:0;">' + esc(t.lastMessageTimeLabel) + '</span>' +
                        '</div>' +
                        '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:2px;">' +
                          (t.isPeerTyping
                            ? '<span style="font-size:12.5px;color:var(--pink);font-weight:600;display:inline-flex;align-items:center;">typing<span class="typing-dots"><span></span><span></span><span></span></span></span>'
                            : '<div style="display:flex;align-items:center;gap:4px;min-width:0;flex:1;">' +
                                (t.lastMessageIsMine ? renderReceiptTick(t.lastMessageDeliveryState, false) : '') +
                                '<span class="talks-prev-txt">' + esc(t.lastMessagePreview || ('@' + t.peerHandle)) + '</span>' +
                              '</div>'
                          ) +
                          (t.unreadCount > 0 ? '<span class="nav-badge" style="margin-left:4px;min-width:19px;height:19px;font-size:10.5px;">' + t.unreadCount + '</span>' : '') +
                        '</div>' +
                      '</div>' +
                    '</button>';
                  }).join('')
              ) +
            '</div>' +
          '</div>';

          let chatPane = '';
          if (!activeThread) {
            const suggestions = (state.orbits && state.orbits.peers && state.orbits.peers.length > 0)
              ? state.orbits.peers.slice(0, 4).map((p) => '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.startTalkWith(\\'' + esc(p.handle) + '\\')">' + avatar(p.handle, true) + '<span>' + esc(p.displayName) + '</span></button>').join('')
              : (state.nearbyUsers || []).slice(0, 4).map((u) => '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.startTalkWith(\\'' + esc(u.handle) + '\\')">' + avatar(u.handle, true, u.avatarDataUrl) + '<span>' + esc(u.displayName) + '</span></button>').join('');
            chatPane = '<div class="talks-chat-pane" style="align-items:center;justify-content:center;padding:28px;text-align:center;">' +
              '<div style="width:56px;height:56px;border-radius:50%;background:var(--flare-soft);color:var(--pink);display:inline-flex;align-items:center;justify-content:center;margin-bottom:12px;">' + IC.chat + '</div>' +
              '<div style="font-family:var(--font-display);font-size:19px;font-weight:800;margin-bottom:6px;">Your Private Talks</div>' +
              '<p style="margin:0 0 16px;max-width:360px;font-size:13.5px;color:var(--txt-sub);line-height:1.5;">Direct conversations with your Close Circle and spam-shielded Knocks—sealed with AES-256-GCM encryption and real-time read receipts.</p>' +
              (suggestions ? '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">' + suggestions + '</div>' : '') +
            '</div>';
          } else {
            const lastMyMsgId = [...msgs].reverse().find((m) => m.isMine)?.messageId || '';
            const knockBanner = activeThread.status === 'KNOCK_PENDING'
              ? (!activeThread.isInitiator
                  ? '<div class="talks-knock-banner">' +
                      '<div><strong>@' + esc(activeThread.peerHandle) + '</strong> sent you a Knock. Accept to move to your <strong>Circle</strong> and talk freely.</div>' +
                      '<div style="display:flex;gap:6px;">' +
                        '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.respondKnock(\\'' + esc(activeThread.threadId) + '\\',\\'ACCEPT\\')">' + IC.check + '<span>Accept</span></button>' +
                        '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.respondKnock(\\'' + esc(activeThread.threadId) + '\\',\\'DECLINE\\')">Decline</button>' +
                        '<button type="button" class="btn btn-danger btn-sm" onclick="window.flareApp.respondKnock(\\'' + esc(activeThread.threadId) + '\\',\\'BLOCK\\')">Block</button>' +
                      '</div>' +
                    '</div>'
                  : '<div class="talks-knock-banner">' +
                      '<span>Knock pending — <strong>' + activeThread.knockRemainingCount + '</strong> intro message(s) left until @' + esc(activeThread.peerHandle) + ' accepts.</span>' +
                      '<span class="badge">Spam Shield</span>' +
                    '</div>'
                )
              : activeThread.status === 'BLOCKED'
                ? '<div class="talks-knock-banner" style="background:var(--danger-bg);color:var(--danger);">' +
                    '<span>This conversation is blocked.</span>' +
                    (activeThread.isBlockedByMe ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.unblockTalk(\\'' + esc(activeThread.threadId) + '\\')">Unblock</button>' : '') +
                  '</div>'
                : '';

            const canCompose = activeThread.status !== 'BLOCKED' && !(activeThread.status === 'KNOCK_PENDING' && activeThread.isInitiator && activeThread.knockRemainingCount <= 0);

            chatPane = '<div class="talks-chat-pane">' +
              '<div class="talks-chat-head">' +
                '<div style="display:flex;align-items:center;gap:9px;min-width:0;">' +
                  '<button type="button" class="talks-icon-btn talks-back-btn" title="Back to Talks" onclick="window.flareApp.closeTalkThread()">' + IC.back + '</button>' +
                  '<div class="prof-link" onclick="window.flareApp.openProfile(\\'' + esc(activeThread.peerHandle) + '\\')" style="display:flex;align-items:center;gap:9px;min-width:0;">' +
                    avatar(activeThread.peerHandle, false, activeThread.peerAvatarDataUrl) +
                    '<div style="min-width:0;">' +
                      '<div style="display:flex;align-items:center;gap:6px;">' +
                        '<span style="font-weight:800;font-size:14.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(activeThread.peerDisplayName) + '</span>' +
                        (activeThread.peerConnectionTier === 'INNER' ? '<span class="badge accent">Close 15</span>' : activeThread.peerConnectionTier === 'OUTER' ? '<span class="badge live">Circle</span>' : '<span class="badge">Knock</span>') +
                      '</div>' +
                      '<div style="font-size:12px;color:var(--txt-sub);display:flex;align-items:center;gap:4px;">' +
                        (activeThread.isPeerTyping
                          ? '<span style="color:var(--pink);font-weight:600;">typing<span class="typing-dots"><span></span><span></span><span></span></span></span>'
                          : '<span>@' + esc(activeThread.peerHandle) + ' • ' + esc(activeThread.peerCityLabel || 'Nearby') + '</span>'
                        ) +
                      '</div>' +
                    '</div>' +
                  '</div>' +
                '</div>' +
                '<div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">' +
                  '<button type="button" class="talks-icon-btn ' + (activeThread.isPinned ? 'active' : '') + '" title="' + (activeThread.isPinned ? 'Unpin Talk' : 'Pin Talk') + '" onclick="window.flareApp.pinTalk(\\'' + esc(activeThread.threadId) + '\\')">' + IC.pinChat + '</button>' +
                  (activeThread.status !== 'BLOCKED'
                    ? '<button type="button" class="talks-icon-btn" title="Block user" onclick="window.flareApp.respondKnock(\\'' + esc(activeThread.threadId) + '\\',\\'BLOCK\\')">' + IC.ban + '</button>'
                    : '') +
                '</div>' +
              '</div>' +
              knockBanner +
              '<div id="talkMsgStream" class="talks-msg-stream">' +
                (msgs.length === 0
                  ? '<div style="margin:auto;text-align:center;color:var(--txt-sub);max-width:300px;">' +
                      '<div style="font-weight:700;font-size:14.5px;color:var(--txt-main);margin-bottom:4px;">Start talking with ' + esc(activeThread.peerDisplayName) + '</div>' +
                      '<div style="font-size:12.5px;">' + (activeThread.peerConnectionTier !== 'NONE' ? 'You are connected in Close Circle. Send a text, voice note, or photo.' : 'Send a polite Knock to introduce yourself.') + '</div>' +
                    '</div>'
                  : msgs.map((m) => {
                      const voiceWave = m.kind === 'VOICE' && m.audioDataUrl && !m.isUnsent
                        ? '<div class="voice-player ' + (playingId === m.messageId ? 'playing' : '') + '" style="margin:2px 0;min-width:190px;background:' + (m.isMine ? 'rgba(255,255,255,0.18)' : 'var(--bg-soft)') + ';border-color:transparent;">' +
                            '<button type="button" class="play-circle" onclick="window.flareApp.playTalkVoice(\\'' + esc(m.messageId) + '\\')">' +
                              (playingId === m.messageId ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg>' : '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>') +
                            '</button>' +
                            '<div class="wave-bars">' + [40, 75, 95, 55, 85, 100, 62, 48, 88, 68, 52, 82].map((h) => '<span class="wave-bar" style="height:' + Math.round(h * 0.18) + 'px;background:' + (m.isMine ? '#FFF' : 'var(--pink)') + ';"></span>').join('') + '</div>' +
                            '<span style="font-size:11px;font-weight:700;color:' + (m.isMine ? '#FFF' : 'var(--txt-label)') + ';">' + fmtTime(m.audioDurationSec || 1) + '</span>' +
                          '</div>'
                        : '';
                      const photoImg = m.kind === 'PHOTO' && m.mediaDataUrl && !m.isUnsent
                        ? '<img src="' + esc(m.mediaDataUrl) + '" alt="Shared photo" style="max-width:250px;width:100%;max-height:240px;border-radius:12px;object-fit:cover;display:block;margin-bottom:' + (m.text ? '6px' : '0') + ';" />'
                        : '';
                      const quoteHtml = m.replyPreviewText && !m.isUnsent
                        ? '<div class="talks-reply-quote"><strong>' + esc(m.replySenderName || 'Reply') + ':</strong> ' + esc(m.replyPreviewText) + '</div>'
                        : '';

                      const toolsHtml = !m.isUnsent
                        ? '<div class="talks-msg-tools">' +
                            '<button type="button" class="talks-tool-btn" title="Spark" onclick="window.flareApp.reactTalk(\\'' + esc(m.messageId) + '\\',\\'spark\\')">' + IC.spark + '</button>' +
                            '<button type="button" class="talks-tool-btn" title="Love" onclick="window.flareApp.reactTalk(\\'' + esc(m.messageId) + '\\',\\'heart\\')">' + IC.heart + '</button>' +
                            '<button type="button" class="talks-tool-btn" title="Fire" onclick="window.flareApp.reactTalk(\\'' + esc(m.messageId) + '\\',\\'fire\\')">' + IC.flame + '</button>' +
                            '<button type="button" class="talks-tool-btn" title="Reply" onclick="window.flareApp.setTalkReply(\\'' + esc(m.messageId) + '\\')">' + IC.reply + '</button>' +
                            (m.isMine && m.kind === 'TEXT' ? '<button type="button" class="talks-tool-btn" title="Edit" onclick="window.flareApp.startTalkEdit(\\'' + esc(m.messageId) + '\\')">' + IC.pen + '</button>' : '') +
                            (m.isMine ? '<button type="button" class="talks-tool-btn" title="Unsend" onclick="window.flareApp.unsendTalk(\\'' + esc(m.messageId) + '\\')">' + IC.trash + '</button>' : '') +
                          '</div>'
                        : '';

                      const reactsHtml = m.reactions && m.reactions.length > 0
                        ? '<div class="talks-react-bar">' + m.reactions.map((rc) => '<button type="button" class="talks-react-chip ' + (rc.reactedByMe ? 'mine' : '') + '" onclick="window.flareApp.reactTalk(\\'' + esc(m.messageId) + '\\',\\'' + esc(rc.code) + '\\')">' + reactIcon(rc.code) + '<span>' + rc.count + '</span></button>').join('') + '</div>'
                        : '';

                      return '<div class="talks-msg-row ' + (m.isMine ? 'mine' : 'theirs') + '">' +
                        '<div style="display:flex;align-items:center;gap:6px;' + (m.isMine ? 'flex-direction:row;' : 'flex-direction:row-reverse;') + '">' +
                          toolsHtml +
                          '<div class="talks-bubble ' + (m.isUnsent ? 'unsent' : '') + '">' +
                            quoteHtml +
                            photoImg +
                            voiceWave +
                            (m.text ? '<div>' + esc(m.text) + '</div>' : '') +
                          '</div>' +
                        '</div>' +
                        reactsHtml +
                        '<div class="talks-meta-row">' +
                          '<span>' + esc(m.timeLabel) + '</span>' +
                          (m.isEdited ? '<span>• edited</span>' : '') +
                          (m.isMine ? renderReceiptTick(m.deliveryState, m.messageId === lastMyMsgId) : '') +
                        '</div>' +
                      '</div>';
                    }).join('')
                ) +
              '</div>' +
              '<div class="talks-composer-wrap">' +
                (talkReplyTo
                  ? '<div class="soft-box" style="padding:7px 11px;display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;">' +
                      '<div style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + IC.reply + ' <strong>Replying:</strong> ' + esc(talkReplyTo.preview) + '</div>' +
                      '<button type="button" class="btn btn-sm btn-pill" style="height:24px;padding:0 9px;font-size:11px;" onclick="window.flareApp.cancelTalkMeta()">Cancel</button>' +
                    '</div>'
                  : '') +
                (talkEditingMsg
                  ? '<div class="soft-box" style="padding:7px 11px;display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;">' +
                      '<div>' + IC.pen + ' <strong>Editing message</strong></div>' +
                      '<button type="button" class="btn btn-sm btn-pill" style="height:24px;padding:0 9px;font-size:11px;" onclick="window.flareApp.cancelTalkMeta()">Cancel</button>' +
                    '</div>'
                  : '') +
                (talkVoiceOpen
                  ? '<div class="soft-box" style="padding:8px 11px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
                      '<div>' + (talkIsRec ? '<span class="rec-dot"></span> <strong style="font-size:12.5px;color:var(--danger);">Recording ' + fmtTime(talkRecSec) + ' / 0:30</strong>' : talkRecUrl ? '<span class="badge live">Voice ready (' + fmtTime(talkRecDur) + ')</span>' : '<span style="font-size:12.5px;color:var(--txt-sub);">Record up to 30s voice note</span>') + '</div>' +
                      '<div style="display:flex;gap:5px;">' +
                        (!talkIsRec ? '<button type="button" class="btn btn-primary btn-sm" style="height:29px;" onclick="window.flareApp.startTalkVoice()">' + IC.mic + '<span>' + (talkRecUrl ? 'Redo' : 'Record') + '</span></button>' : '<button type="button" class="btn btn-danger btn-sm" style="height:29px;" onclick="window.flareApp.stopTalkVoice()">Stop</button>') +
                        (talkRecUrl && !talkIsRec ? '<button type="button" class="btn btn-primary btn-sm" style="height:29px;" onclick="window.flareApp.sendTalkVoice()">' + IC.send + '<span>Send Voice</span></button>' : '') +
                        '<button type="button" class="btn btn-sm btn-pill" style="height:29px;" onclick="window.flareApp.closeTalkVoice()">Close</button>' +
                      '</div>' +
                    '</div>'
                  : '') +
                (canCompose
                  ? '<form onsubmit="event.preventDefault();window.flareApp.sendTalkText();" class="talks-composer-bar">' +
                      '<input id="talkPhotoInput" type="file" accept="image/*" style="display:none;" onchange="window.flareApp.pickTalkPhoto(this)" />' +
                      '<button type="button" class="talks-icon-btn" title="Send Photo" onclick="document.getElementById(\\'talkPhotoInput\\').click()">' + IC.image + '</button>' +
                      '<button type="button" class="talks-icon-btn ' + (talkVoiceOpen ? 'active' : '') + '" title="Voice Note" onclick="window.flareApp.toggleTalkVoice()">' + IC.mic + '</button>' +
                      '<input id="talkMsgInput" class="input" style="height:37px;border-radius:999px;font-size:13.5px;flex:1;min-width:0;" placeholder="' + (talkEditingMsg ? 'Update your message...' : activeThread.status === 'KNOCK_PENDING' && activeThread.isInitiator ? 'Write a friendly Knock...' : 'Message ' + esc(activeThread.peerDisplayName) + '...') + '" value="' + esc(talkDraft) + '" oninput="window.flareApp.onTalkTyping(this.value)" autocomplete="off" />' +
                      '<button type="submit" class="btn btn-primary btn-sm" style="height:37px;padding:0 15px;flex-shrink:0;">' + IC.send + '<span>' + (talkEditingMsg ? 'Save' : 'Send') + '</span></button>' +
                    '</form>'
                  : '<div style="font-size:12.5px;color:var(--txt-sub);text-align:center;padding:6px 0;">' + (activeThread.status === 'BLOCKED' ? 'Unblock this conversation to send messages.' : 'Wait for @' + esc(activeThread.peerHandle) + ' to accept your Knock before sending more messages.') + '</div>'
                ) +
              '</div>' +
            '</div>';
          }

          return '<div class="talks-shell ' + (activeThread ? 'mobile-chat-open' : '') + '">' + listPane + chatPane + '</div>';
        }

        if (surf === 'notifications') {
          const nf = state.notifications || { unreadCount: 0, items: [] };
          const allItems = nf.items || [];
          const unreadCnt = Number(nf.unreadCount || 0);
          const list = notifFilter === 'unread' ? allItems.filter((x) => !x.isRead) : allItems;
          const hasRead = allItems.some((x) => x.isRead);
          const kindIcon = (k) => {
            if (k === 'mutual_spark') return IC.spark;
            if (k === 'dm_knock' || k === 'dm_accepted') return IC.chat;
            if (k === 'inner_circle' || k === 'open_door') return IC.orbit;
            if (k === 'music_sync') return IC.music;
            if (k === 'showdown_live') return IC.poll;
            return IC.pod;
          };

          return '<style>' +
            '.nf-list{display:flex;flex-direction:column;background:var(--bg-card);border:1px solid var(--bdr-input);border-radius:14px;overflow:hidden;}' +
            '.nf-row{display:flex;align-items:flex-start;gap:11px;padding:12px 14px;border-bottom:1px solid var(--bdr-input);cursor:pointer;transition:background .14s;}' +
            '.nf-row:last-child{border-bottom:0;}' +
            '.nf-row:hover{background:var(--bg-soft);}' +
            '.nf-row.unread{background:rgba(238,61,108,0.045);}' +
            '.nf-row.unread:hover{background:rgba(238,61,108,0.08);}' +
            '</style>' +
            '<div style="display:flex;justify-content:flex-end;margin-bottom:10px;">' +
              '<div class="seg-track">' +
                '<button type="button" class="seg-btn ' + (notifFilter === 'all' ? 'active' : '') + '" style="height:30px;font-size:12px;padding:0 13px;" onclick="window.flareApp.setNotifFilter(\\'all\\')">All</button>' +
                '<button type="button" class="seg-btn ' + (notifFilter === 'unread' ? 'active' : '') + '" style="height:30px;font-size:12px;padding:0 13px;" onclick="window.flareApp.setNotifFilter(\\'unread\\')">Unread' + (unreadCnt ? ' (' + unreadCnt + ')' : '') + '</button>' +
              '</div>' +
            '</div>' +
            (list.length === 0
              ? '<div style="min-height:calc(100vh - 200px);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:var(--txt-sub);font-size:14px;font-weight:500;">' +
                  (notifFilter === 'unread' ? 'All caught up' : 'No notifications yet') +
                '</div>'
              : '<div class="nf-list">' + list.map((n) => {
                  const actionKind = n.targetCapsuleId ? 'post' : (n.targetPodId ? 'pod' : (n.targetSurface && n.targetSurface !== 'notifications' ? 'surface' : (n.actorHandle ? 'profile' : 'surface')));
                  const targetVal = n.targetCapsuleId ? n.targetCapsuleId : (n.targetPodId ? n.targetPodId : (actionKind === 'profile' ? n.actorHandle : (n.targetSurface || 'radar')));
                  return '<div class="nf-row ' + (n.isRead ? '' : 'unread') + '" onclick="window.flareApp.openNotif(\\'' + esc(n.notificationId) + '\\',\\'' + actionKind + '\\',\\'' + esc(targetVal) + '\\')">' +
                    (n.actorHandle ? avatar(n.actorHandle, false, n.actorAvatarDataUrl) : '<div class="notif-ico-wrap">' + kindIcon(n.kind) + '</div>') +
                    '<div style="flex:1;min-width:0;">' +
                      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
                        '<div style="font-weight:600;font-size:13.5px;color:var(--txt-main);">' + esc(n.title) + '</div>' +
                        '<div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">' +
                          '<span style="font-size:11.5px;color:var(--txt-muted);">' + esc(n.createdLabel || 'Now') + '</span>' +
                          (!n.isRead ? '<span class="notif-dot"></span>' : '') +
                        '</div>' +
                      '</div>' +
                      '<div style="font-size:13px;color:var(--txt-sub);margin-top:2px;line-height:1.4;">' + esc(n.body) + '</div>' +
                    '</div>' +
                  '</div>';
                }).join('') + '</div>'
            );
        }

        if (surf === 'pod-room') {
          const p = state.pod, pods = state.openPods || [];
          const vs = window.__flareVoice || { connected: false, connecting: false, micOn: false, deafened: false, handRaised: false, speakingIds: {}, localLevel: 0, showLeaveConfirm: false };
          const bar = pods.length > 1 ? '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">' + pods.map((op) => '<button type="button" class="btn btn-sm btn-pill ' + (op.podId === p.podId ? 'btn-primary' : '') + '" onclick="window.flareApp.joinPod(\\'' + esc(op.podId) + '\\')">' + esc(op.title) + ' (' + op.memberCount + '/6)</button>').join('') + '</div>' : '';
          if (!p.podId) return bar + '<div style="min-height:calc(100vh - 180px);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:10px;"><div style="font-weight:600;font-size:15px;color:var(--txt-sub);">No active pod</div><button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.nav(\\'radar\\')"><span>Home</span>' + IC.arrow + '</button></div>';

          const seatColors = ['#6b5bd6', '#475467', '#ec297b', '#0ea5e9', '#10b981', '#f59e0b'];
          const emptySlots = Math.max(0, 6 - p.participants.length);
          const pctLeft = Math.max(4, Math.min(100, Math.round((Number(p.remainingSeconds || 0) / 2700) * 100)));
          const seatHtml = p.participants.map((m, idx) => {
            const me = m.userId === s.userId;
            const isSpeaking = Boolean((me && vs.micOn && vs.localLevel > 14) || (vs.speakingIds && vs.speakingIds[m.userId]));
            const isLiveMic = me ? vs.micOn : Boolean(vs.connected);
            const avBg = seatColors[idx % seatColors.length];
            const initials = String(m.displayName || m.handle || 'U').trim().slice(0, 2).toUpperCase();
            const roleLbl = me ? 'You' : idx === 0 ? 'Host' : (m.isMutualSpark ? 'Matched' : m.myResonateCast ? 'Sparked' : '@' + m.handle);
            const lvl = isSpeaking ? 4 : isLiveMic ? 2 : 0;
            const bars = [0, 1, 2, 3, 4].map((bi) => '<i class="' + (bi < lvl ? 'on' : '') + '" style="height:' + (bi < lvl ? (3 + bi) : 3) + 'px"></i>').join('');
            return '<div class="fp-seat" onclick="' + (!me ? 'window.flareApp.resonate(\\'' + esc(p.podId) + '\\',\\'' + esc(m.userId) + '\\')' : 'window.flareApp.openProfile(\\'' + esc(m.handle) + '\\')') + '" title="' + (!me ? 'Tap to Spark ' + esc(m.displayName) : esc(m.displayName)) + '">' +
              '<div class="fp-av" style="background:' + avBg + ';">' + esc(initials) + (!isLiveMic ? '<span class="fp-mk">' + IC.micOff + '</span>' : '') + '</div>' +
              '<div class="fp-tx"><div class="fp-nm">' + esc(m.displayName.split(' ')[0]) + '</div><div class="fp-role">' + esc(roleLbl) + '</div><div class="fp-lv">' + bars + '</div></div>' +
            '</div>';
          }).join('') + Array.from({ length: emptySlots }).map(() =>
            '<button type="button" class="fp-seat empty" aria-label="Open seat" onclick="window.flareApp.sharePost(\\'' + esc(p.podId) + '\\')"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>'
          ).join('');

          return '<style>' +
            '.fp-room{position:relative;display:flex;flex-direction:column;background:var(--bg-card);border:1px solid var(--bdr-input);border-radius:16px;overflow:hidden;min-height:calc(100vh - 150px);max-height:740px;}' +
            '.fp-hdr{position:relative;display:flex;align-items:center;gap:6px;padding:10px 12px;background:var(--bg-card);border-bottom:1px solid var(--bdr-input);}' +
            '.fp-ib{flex-shrink:0;width:36px;height:36px;border-radius:10px;border:0;background:transparent;display:grid;place-items:center;color:var(--txt-main);cursor:pointer;transition:background .15s;}' +
            '.fp-ib:hover{background:var(--bg-soft);}' +
            '.fp-ib svg{width:19px;height:19px;}' +
            '.fp-ib.on{background:rgba(238,61,108,0.14);color:#ee3d6c;}' +
            '.fp-ib.mic{background:var(--txt-main);color:var(--bg-card);}' +
            '.fp-ib.mic.muted{background:linear-gradient(135deg,#ff5a3c,#e6308a);color:#fff;}' +
            '.fp-ib.leave{background:rgba(239,68,68,0.12);color:#ef4444;}' +
            '.fp-ib.hand{width:38px;height:38px;border:1px solid var(--bdr-input);}' +
            '.fp-ttl{flex:1;min-width:0;}' +
            '.fp-ttl h1{margin:0;font-size:15.5px;font-weight:600;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--txt-main);}' +
            '.fp-live{display:flex;align-items:center;gap:6px;color:var(--txt-sub);font-size:12px;white-space:nowrap;margin-top:1px;}' +
            '.fp-live b{font-weight:600;color:var(--txt-main);font-variant-numeric:tabular-nums;}' +
            '.fp-dot{width:7px;height:7px;border-radius:50%;background:#12a150;}' +
            '.fp-ext{height:20px;padding:0 8px;border:0;border-radius:10px;font-weight:600;font-size:11px;color:#ee3d6c;background:rgba(238,61,108,0.12);cursor:pointer;}' +
            '.fp-bar{position:absolute;left:0;right:0;bottom:-1px;height:2px;overflow:hidden;}' +
            '.fp-bar i{display:block;height:100%;background:linear-gradient(135deg,#ff5a3c,#e6308a);transition:width .6s;}' +
            '.fp-seats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;padding:10px 12px 4px;background:var(--bg-soft);}' +
            '.fp-seat{background:var(--bg-card);border:1px solid var(--bdr-input);border-radius:10px;padding:8px;display:flex;align-items:center;gap:8px;min-height:52px;min-width:0;cursor:pointer;text-align:left;}' +
            '.fp-seat.empty{border-style:dashed;background:transparent;color:var(--txt-muted);justify-content:center;}' +
            '.fp-seat.empty:hover{background:var(--bg-card);color:var(--txt-sub);}' +
            '.fp-seat.empty svg{width:17px;height:17px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;}' +
            '.fp-av{width:34px;height:34px;flex-shrink:0;border-radius:50%;display:grid;place-items:center;font-weight:600;font-size:12px;color:#fff;position:relative;}' +
            '.fp-mk{position:absolute;right:-4px;bottom:-4px;width:15px;height:15px;border-radius:50%;background:var(--bg-card);border:1px solid var(--bdr-input);display:grid;place-items:center;color:var(--txt-sub);}' +
            '.fp-mk svg{width:9px;height:9px;}' +
            '.fp-tx{min-width:0;flex:1;}' +
            '.fp-nm{font-weight:600;font-size:12.5px;line-height:1.2;color:var(--txt-main);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
            '.fp-role{font-size:11px;line-height:1.2;color:var(--txt-sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
            '.fp-lv{display:flex;gap:2px;align-items:flex-end;height:7px;margin-top:3px;}' +
            '.fp-lv i{width:3px;border-radius:1px;background:var(--bdr-input);transition:height .12s,background .12s;}' +
            '.fp-lv i.on{background:#12a150;}' +
            '.fp-chat{flex:1;min-height:220px;display:flex;flex-direction:column;margin:8px 12px 12px;background:var(--bg-card);border:1px solid var(--bdr-input);border-radius:12px;overflow:hidden;}' +
            '.fp-chead{padding:9px 12px;border-bottom:1px solid var(--bdr-input);font-weight:600;font-size:12px;color:var(--txt-sub);}' +
            '.fp-msgs{flex:1;overflow-y:auto;padding:10px 12px;display:flex;flex-direction:column;gap:10px;}' +
            '.fp-m{display:grid;grid-template-columns:1fr auto;gap:0 8px;}' +
            '.fp-m b{font-weight:600;font-size:12px;color:var(--txt-main);}' +
            '.fp-m.me b{color:#ee3d6c;}' +
            '.fp-m time{font-size:11px;color:var(--txt-muted);font-variant-numeric:tabular-nums;}' +
            '.fp-m p{grid-column:1/-1;margin:2px 0 0;font-size:13.5px;color:var(--txt-main);overflow-wrap:anywhere;}' +
            '.fp-cmp{display:flex;gap:8px;padding:8px;border-top:1px solid var(--bdr-input);align-items:center;}' +
            '.fp-cmp input{flex:1;min-width:0;height:38px;padding:0 12px;border:1px solid var(--bdr-input);border-radius:8px;background:var(--bg-soft);color:var(--txt-main);font-size:13.5px;}' +
            '.fp-send{height:38px;padding:0 16px;border:0;border-radius:8px;background:linear-gradient(135deg,#ff5a3c,#e6308a);color:#fff;font-weight:600;cursor:pointer;flex-shrink:0;}' +
            '.fp-scrim{position:absolute;inset:0;background:rgba(16,24,40,.5);display:flex;align-items:flex-end;z-index:10;}' +
            '.fp-sheet{width:100%;background:var(--bg-card);border-radius:16px 16px 0 0;padding:18px 16px 16px;}' +
            '.fp-sheet h2{margin:0;font-size:16px;font-weight:600;color:var(--txt-main);}' +
            '.fp-sheet p{margin:4px 0 14px;font-size:13px;color:var(--txt-sub);}' +
            '.fp-srow{display:flex;gap:8px;}' +
            '.fp-srow button{flex:1;height:42px;border-radius:10px;font-weight:600;border:1px solid var(--bdr-input);background:var(--bg-card);color:var(--txt-main);cursor:pointer;}' +
            '.fp-srow .del{background:#b42318;color:#fff;border-color:#b42318;}' +
            '</style>' +
            bar +
            '<div class="fp-room">' +
              '<header class="fp-hdr">' +
                '<button type="button" class="fp-ib" aria-label="Back" onclick="window.flareApp.promptLeavePod()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg></button>' +
                '<div class="fp-ttl"><h1>' + esc(p.title) + '</h1><div class="fp-live"><span class="fp-dot" title="Live"></span><b>' + fmtTime(p.remainingSeconds) + '</b><span>' + p.participants.length + '/6</span><button type="button" class="fp-ext" onclick="window.flareApp.quorum(\\'' + esc(p.podId) + '\\')">' + (p.quorumLocked ? '+15m On' : '+15m') + '</button></div></div>' +
                '<button type="button" class="fp-ib mic ' + (vs.micOn ? '' : 'muted') + '" aria-label="' + (vs.micOn ? 'Mute' : 'Unmute') + '" title="' + (vs.micOn ? 'Mute' : 'Unmute') + '" onclick="window.flareApp.toggleVoiceMic(\\'' + esc(p.podId) + '\\')">' + (vs.micOn ? IC.mic : IC.micOff) + '</button>' +
                '<button type="button" class="fp-ib ' + (vs.deafened ? 'on' : '') + '" aria-label="Speaker" title="Speaker" onclick="window.flareApp.toggleVoiceDeafen()">' + (vs.deafened ? IC.volOff : IC.vol) + '</button>' +
                '<button type="button" class="fp-ib leave" aria-label="Leave room" title="Leave" onclick="window.flareApp.promptLeavePod()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/></svg></button>' +
                '<div class="fp-bar"><i style="width:' + pctLeft + '%;"></i></div>' +
              '</header>' +
              '<div class="fp-seats">' + seatHtml + '</div>' +
              '<section class="fp-chat" aria-label="Room chat">' +
                '<div class="fp-chead">Room chat</div>' +
                '<div class="fp-msgs">' +
                  (p.messages.length === 0 ? '<div style="font-size:12.5px;color:var(--txt-muted);">No messages yet.</div>' : p.messages.map((m) => '<div class="fp-m' + (m.senderName === s.displayName ? ' me' : '') + '"><b>' + esc(m.senderName) + '</b><time>' + esc(m.sentAtLabel) + '</time><p>' + esc(m.text) + '</p></div>').join('')) +
                '</div>' +
                '<form class="fp-cmp" onsubmit="event.preventDefault();window.flareApp.sendMsg(\\'' + esc(p.podId) + '\\');">' +
                  '<button type="button" class="fp-ib hand ' + (vs.handRaised ? 'on' : '') + '" aria-label="Raise hand" title="Raise hand" onclick="window.flareApp.toggleRaiseHand()">' + IC.hand + '</button>' +
                  '<input id="podMsgInput" placeholder="Message the room" autocomplete="off" />' +
                  '<button type="submit" class="fp-send">Send</button>' +
                '</form>' +
              '</section>' +
              (vs.showLeaveConfirm
                ? '<div class="fp-scrim" onclick="if(event.target===this)window.flareApp.cancelLeavePod()"><div class="fp-sheet" role="dialog" aria-modal="true"><h2>Leave this room?</h2><p>You can rejoin while the room is live and seats are open.</p><div class="fp-srow"><button type="button" onclick="window.flareApp.cancelLeavePod()">Stay</button><button type="button" class="del" onclick="window.flareApp.leavePod()">Leave room</button></div></div></div>'
                : '') +
            '</div>';
        }

        if (surf === 'soundtrack-sync') {
          const ms = state.musicSync;
          return '<div class="page-header"><h1 class="page-title">Music Sync</h1><span class="badge accent">5s Window</span></div>' +
            '<div class="card"><p style="margin:0 0 12px;font-size:13.5px;color:var(--txt-sub);">Match with anyone playing the same track within 5 seconds.</p>' +
              '<form onsubmit="event.preventDefault();window.flareApp.syncMusic();" style="display:flex;flex-direction:column;gap:9px;">' +
                field(IC.music, 'syncTrackTitle', 'Song title', 'value="' + esc(ms.activeTrack ? ms.activeTrack.trackTitle : '') + '" required') +
                '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
                  '<input id="syncIsrcInput" class="input" placeholder="ISRC (optional)" value="' + esc(ms.activeTrack ? ms.activeTrack.isrc : '') + '" />' +
                  '<input id="syncOffsetInput" type="number" step="0.5" min="0" class="input" placeholder="Seconds" value="' + (ms.activeTrack ? ms.activeTrack.offsetSec : 42) + '" required />' +
                '</div>' +
                '<button type="submit" class="btn btn-primary" style="align-self:flex-start;">' + IC.pulse + '<span>Find Match</span></button>' +
              '</form>' +
              (ms.activeTrack ? '<div class="soft-box" style="margin-top:12px;"><div style="font-weight:600;font-size:13.5px;">Playing: ' + esc(ms.activeTrack.trackTitle) + ' (' + ms.activeTrack.offsetSec + 's)</div>' +
                (ms.matchedListeners.length ? ms.matchedListeners.map((m) => '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;"><span><strong>' + esc(m.displayName) + '</strong></span><button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.joinPod(\\'pod_music_' + esc(ms.activeTrack.isrc.toLowerCase().slice(0, 12)) + '\\')">Join Pod</button></div>').join('') : '<div style="font-size:12.5px;color:var(--txt-sub);margin-top:4px;">Listening for nearby matches...</div>') + '</div>' : '') +
            '</div>';
        }

        if (surf === 'showdown') {
          const sh = state.showdown, tot = sh.votesA + sh.votesB, pA = tot ? Math.round((sh.votesA / tot) * 100) : 50, pB = tot ? 100 - pA : 50;
          return '<div class="page-header"><h1 class="page-title">9:09 Poll</h1></div>' +
            (sh.hasActiveShowdown ? '<div class="card"><span class="badge live" style="margin-bottom:8px;">' + esc(sh.metroCode) + ' • ' + tot + ' votes</span><h2 style="margin:0 0 12px;font-size:18px;">' + esc(sh.promptText) + '</h2>' +
              '<button type="button" class="poll-btn ' + (sh.myChoice === 'A' ? 'selected' : '') + '" onclick="window.flareApp.vote(\\'' + esc(sh.showdownId) + '\\',\\'A\\')"><div class="poll-fill" style="width:' + (tot ? pA : 0) + '%;"></div><div class="poll-row"><span>' + esc(sh.choiceALabel) + '</span><span>' + sh.votesA + ' (' + pA + '%)</span></div></button>' +
              '<button type="button" class="poll-btn ' + (sh.myChoice === 'B' ? 'selected' : '') + '" onclick="window.flareApp.vote(\\'' + esc(sh.showdownId) + '\\',\\'B\\')"><div class="poll-fill" style="width:' + (tot ? pB : 0) + '%;"></div><div class="poll-row"><span>' + esc(sh.choiceBLabel) + '</span><span>' + sh.votesB + ' (' + pB + '%)</span></div></button>' +
              (sh.myChoice ? '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;"><span style="font-size:12.5px;color:var(--safe);font-weight:600;">Voted ' + esc(sh.myChoice) + '</span><button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.joinPod(\\'pod_' + esc(sh.showdownId) + '\\')">Debate Pod</button></div>' : '') + '</div>' : '') +
            '<div class="card"><div style="font-weight:700;font-size:15px;margin-bottom:10px;">New City Poll</div>' +
              '<form onsubmit="event.preventDefault();window.flareApp.createPoll();" style="display:flex;flex-direction:column;gap:9px;"><input id="newShPrompt" class="input" placeholder="Question" required /><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;"><input id="newShOptA" class="input" placeholder="Option A" required /><input id="newShOptB" class="input" placeholder="Option B" required /></div><button type="submit" class="btn btn-primary" style="align-self:flex-start;">Publish</button></form></div>' +
            '<div class="card"><div style="font-weight:700;font-size:15px;margin-bottom:4px;">Instant Invite</div><p style="margin:0 0 10px;font-size:13px;color:var(--txt-sub);">Share a single-use 60-second code to invite a friend.</p>' +
              '<button type="button" class="btn btn-primary btn-sm" style="margin-bottom:10px;" onclick="window.flareApp.mintPass()">New 60s Code</button>' +
              (mintedPass ? '<div class="soft-box" style="margin-bottom:10px;"><code style="font-size:13px;font-weight:700;color:var(--pink);word-break:break-all;">' + esc(mintedPass.passToken) + '</code></div>' : '') +
              '<form onsubmit="event.preventDefault();window.flareApp.redeemPass();" style="display:flex;gap:8px;"><input id="redeemTokenInput" class="input" placeholder="Invite code" required /><button type="submit" class="btn" style="height:41px;">Join</button></form></div>';
        }

        if (surf === 'constellation') {
          const v = state.vault;
          return '<div class="page-header"><h1 class="page-title">Memories</h1>' + (v.capsules.length ? '<button type="button" class="btn btn-danger btn-sm" onclick="window.flareApp.shred()">Delete All</button>' : '<span class="badge accent">Encrypted</span>') + '</div>' +
            '<div class="card"><div style="font-weight:700;font-size:15px;margin-bottom:10px;">Save Memory</div>' +
              '<form onsubmit="event.preventDefault();window.flareApp.seal();" style="display:flex;flex-direction:column;gap:9px;"><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' + field(IC.user, 'vaultPeerInput', 'Friend', 'required') + field(IC.pin, 'vaultVenueInput', 'Place', 'required') + '</div><input id="vaultNoteInput" class="input" placeholder="Private note" required /><button type="submit" class="btn btn-primary" style="align-self:flex-start;">' + IC.lock + '<span>Save</span></button></form></div>' +
            (v.capsules.length === 0 ? '<div class="card" style="text-align:center;color:var(--txt-sub);font-size:13.5px;">No saved memories.</div>' : v.capsules.map((c) => '<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;"><div><div style="font-weight:700;font-size:14.5px;">' + esc(c.peerDisplayName) + ' • ' + esc(c.venueName) + '</div><div style="font-size:12px;color:var(--txt-sub);">' + esc(c.createdLabel) + '</div></div>' + (c.isShredded ? '<span class="badge" style="color:var(--danger);">Deleted</span>' : '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.openMem(\\'' + esc(c.memoryId) + '\\')">Unlock</button>') + '</div>' + (decrypted[c.memoryId] ? '<div class="soft-box" style="margin-top:10px;font-size:13.5px;">' + esc(decrypted[c.memoryId]) + '</div>' : '') + '</div>').join(''));
        }

        if (surf === 'orbits') {
          const o = state.orbits;
          return '<div class="page-header"><h1 class="page-title">Close Circle</h1><span class="badge accent">' + o.peers.length + ' / 150</span></div>' +
            (o.peers.length === 0 ? '<div class="card" style="text-align:center;padding:28px 20px;"><div style="font-weight:700;font-size:15.5px;margin-bottom:4px;">No connections yet</div><p style="margin:0;font-size:13.5px;color:var(--txt-sub);">Spark mutually inside a Live Pod to connect.</p></div>'
              : '<div class="card">' + o.peers.map((p, i) => '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:' + (i ? '12px 0 0' : '0') + ';border-top:' + (i ? '1px solid var(--bdr-input)' : 'none') + ';"><div class="prof-link" onclick="window.flareApp.openProfile(\\'' + esc(p.handle) + '\\')" style="display:flex;align-items:center;gap:10px;">' + avatar(p.handle) + '<div><div style="font-weight:700;font-size:14px;">' + esc(p.displayName) + ' <span class="badge ' + (p.tier === 'INNER' ? 'accent' : '') + '">' + (p.tier === 'INNER' ? 'Close 15' : 'Circle') + '</span></div><div style="font-size:12px;color:var(--txt-sub);">@' + esc(p.handle) + '</div></div></div><div style="display:flex;gap:6px;flex-wrap:wrap;">' + '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.startTalkWith(\\'' + esc(p.handle) + '\\')">' + IC.chat + '<span>Open Talk</span></button>' + (p.tier !== 'INNER' ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.nominate(\\'' + esc(p.peerId) + '\\')">' + (p.nominatedForInner ? 'Sent' : 'Close 15') + '</button>' : '') + '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.openDoor(\\'' + esc(p.peerId) + '\\')">Meet Halfway</button></div></div>').join('') + '</div>') +
            (o.activeOpenDoorBeacon ? '<div class="card"><span class="badge live" style="margin-bottom:6px;">Midpoint with ' + esc(o.activeOpenDoorBeacon.peerName) + '</span><div style="font-weight:700;font-size:15px;">' + esc(o.activeOpenDoorBeacon.midpointVenueName) + '</div><div style="font-size:13px;color:var(--txt-sub);">' + esc(o.activeOpenDoorBeacon.midpointAddress) + ' • ~' + o.activeOpenDoorBeacon.myTravelMinutes + 'm walk</div></div>' : '') +
            '<div class="card"><div style="font-weight:700;font-size:15px;margin-bottom:4px;">Safety Call</div><p style="margin:0 0 10px;font-size:13px;color:var(--txt-sub);">Trigger an instant incoming excuse call.</p><div style="display:flex;gap:6px;flex-wrap:wrap;"><button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.alibi(\\'MOM\\')">' + IC.phone + '<span>Mom</span></button><button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.alibi(\\'ROOMMATE\\')">' + IC.phone + '<span>Roommate</span></button><button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.alibi(\\'TEAM_LEAD\\')">' + IC.phone + '<span>Work Lead</span></button></div>' +
            (lastAlibi ? '<div class="soft-box" style="margin-top:10px;font-size:13px;"><strong>' + esc(lastAlibi.callerLabel) + ':</strong> "' + esc(lastAlibi.openingLine) + '"</div>' : '') + '</div>';
        }

        if (surf === 'profile') {
          const p = viewedProfile || state.profile || {
            userId: s.userId, handle: s.handle || 'member', displayName: s.displayName, bioStatus: s.bioStatus || '',
            cityLabel: s.cityLabel || 'Dhaka', isVerifiedAdult: true, campusDomain: s.campusDomain, trustAura: s.trustAura || 85,
            tier: s.tier || 'FREE', joinedAtLabel: 'Member', postCount: 0, connectionCount: 0, innerCircleCount: 0,
            isOwnProfile: true, viewerConnectionTier: 'SELF', isRestrictedByPrivacy: false,
            avatarDataUrl: s.avatarDataUrl || null, coverPhotoDataUrl: null, headline: '', bio: '', gender: null, pronouns: '',
            birthday: null, relationshipStatus: null, workplace: '', jobTitle: '', education: '', highSchool: '',
            hometown: '', website: '', phone: '', languages: '', interests: '', profileVisibility: 'public', showContactInfo: false, recentPosts: [],
          };
          const isMe = Boolean(p.isOwnProfile);
          const previewAvatar = isMe && editAvatarDraft !== undefined ? editAvatarDraft : p.avatarDataUrl;
          const previewCover = isMe && editCoverDraft !== undefined ? editCoverDraft : p.coverPhotoDataUrl;
          const coverStyle = previewCover ? 'background-image:url(' + esc(previewCover) + ');' : '';

          const searchBar = '<div class="card" style="padding:12px 14px;margin-bottom:14px;">' +
            '<form onsubmit="event.preventDefault();window.flareApp.searchPeople();" style="display:flex;gap:8px;align-items:center;">' +
              '<div class="field-wrap" style="flex:1;"><span class="field-icon-l">' + IC.search + '</span><input id="profDirInput" class="input has-l" style="height:38px;" placeholder="Find people by @username, name, work, university, or city..." value="' + esc(dirQuery) + '" /></div>' +
              '<button type="submit" class="btn btn-primary btn-sm" style="height:38px;padding:0 15px;">Search</button>' +
              (dirResults !== null ? '<button type="button" class="btn btn-sm btn-pill" style="height:38px;" onclick="window.flareApp.clearSearch()">Close</button>' : '') +
            '</form>' +
            (dirResults !== null
              ? '<div style="margin-top:10px;border-top:1px solid var(--bdr-input);padding-top:10px;display:flex;flex-direction:column;gap:8px;">' +
                  (dirResults.length === 0
                    ? '<div style="font-size:13px;color:var(--txt-sub);text-align:center;padding:6px 0;">No matching members found.</div>'
                    : dirResults.map((u) =>
                        '<div class="soft-box prof-link" onclick="window.flareApp.openProfile(\\'' + esc(u.handle) + '\\')" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 12px;">' +
                          '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' +
                            avatar(u.handle, false, u.avatarDataUrl) +
                            '<div style="min-width:0;">' +
                              '<div style="font-weight:700;font-size:13.5px;">' + esc(u.displayName) + ' <span style="font-weight:500;color:var(--txt-sub);font-size:12px;">@' + esc(u.handle) + '</span>' + (u.campusDomain ? ' <span class="badge edu">' + esc(u.campusDomain) + '</span>' : '') + '</div>' +
                              '<div style="font-size:12px;color:var(--txt-sub);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(u.headline || (u.jobTitle && u.workplace ? u.jobTitle + ' at ' + u.workplace : u.workplace || u.education || u.cityLabel)) + '</div>' +
                            '</div>' +
                          '</div>' +
                          '<span class="btn btn-sm btn-pill">View</span>' +
                        '</div>'
                      ).join('')
                  ) +
                '</div>'
              : '') +
          '</div>';

          const introRows = [];
          if (p.jobTitle || p.workplace) {
            introRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.briefcase + '</span><div>' + (p.jobTitle && p.workplace ? '<strong>' + esc(p.jobTitle) + '</strong> at <strong>' + esc(p.workplace) + '</strong>' : p.jobTitle ? 'Works as <strong>' + esc(p.jobTitle) + '</strong>' : 'Works at <strong>' + esc(p.workplace) + '</strong>') + '</div></div>');
          }
          if (p.education) {
            introRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.grad + '</span><div>Studied at <strong>' + esc(p.education) + '</strong></div></div>');
          }
          if (p.highSchool) {
            introRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.grad + '</span><div>Went to <strong>' + esc(p.highSchool) + '</strong></div></div>');
          }
          if (p.cityLabel) {
            introRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.pin + '</span><div>Lives in <strong>' + esc(p.cityLabel) + '</strong></div></div>');
          }
          if (p.hometown) {
            introRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.globe + '</span><div>From <strong>' + esc(p.hometown) + '</strong></div></div>');
          }
          if (p.relationshipStatus && REL_LABELS[p.relationshipStatus]) {
            introRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.heart + '</span><div><strong>' + esc(REL_LABELS[p.relationshipStatus]) + '</strong></div></div>');
          }
          if (p.gender && GENDER_LABELS[p.gender]) {
            introRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.user + '</span><div>Gender: <strong>' + esc(GENDER_LABELS[p.gender]) + '</strong>' + (p.pronouns ? ' (' + esc(p.pronouns) + ')' : '') + '</div></div>');
          }
          if (p.birthday) {
            introRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.calendar + '</span><div>Born on <strong>' + esc(p.birthday) + '</strong></div></div>');
          }
          if (p.languages) {
            introRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.globe + '</span><div>Speaks <strong>' + esc(p.languages) + '</strong></div></div>');
          }
          if (p.website) {
            introRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.link + '</span><div><a href="' + esc(p.website) + '" target="_blank" rel="noopener noreferrer" style="color:var(--pink);font-weight:600;text-decoration:none;word-break:break-all;">' + esc(p.website.replace('https://', '').replace('http://', '')) + '</a></div></div>');
          }
          if (p.phone) {
            introRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.phone + '</span><div>Contact: <strong>' + esc(p.phone) + '</strong></div></div>');
          }

          const interestTags = (p.interests || '').split(',').map((t) => t.trim()).filter(Boolean);

          const heroCard = '<div class="prof-hero">' +
            '<div class="prof-cover" style="' + coverStyle + '">' +
              (isMe
                ? '<input id="coverFileInput" type="file" accept="image/*" style="display:none;" onchange="window.flareApp.pickProfileImg(\\'cover\\', this)" />' +
                  '<input id="avatarFileInput" type="file" accept="image/*" style="display:none;" onchange="window.flareApp.pickProfileImg(\\'avatar\\', this)" />' +
                  '<div class="prof-cover-actions">' +
                    (previewCover ? '<button type="button" class="prof-cover-btn" onclick="window.flareApp.removeProfileImg(\\'cover\\')">' + IC.trash + '<span>Remove</span></button>' : '') +
                    '<button type="button" class="prof-cover-btn" onclick="document.getElementById(\\'coverFileInput\\').click()">' + IC.cam + '<span>' + (previewCover ? 'Change Cover' : 'Add Cover Photo') + '</span></button>' +
                  '</div>'
                : '') +
            '</div>' +
            '<div class="prof-head-body">' +
              '<div class="prof-top-row">' +
                '<div class="prof-avatar-wrap">' +
                  avatar(p.handle || p.displayName, false, previewAvatar) +
                  (isMe ? '<button type="button" class="prof-cam-btn" title="Change profile photo" onclick="document.getElementById(\\'avatarFileInput\\').click()">' + IC.cam + '</button>' : '') +
                '</div>' +
                '<div class="prof-action-btns" style="display:flex;gap:7px;flex-wrap:wrap;padding-top:8px;align-items:center;">' +
                  (isMe
                    ? '<button type="button" class="btn ' + (!profEditing && profTab !== 'settings' ? 'btn-primary' : '') + ' btn-sm btn-pill" onclick="window.flareApp.toggleEditProfile()">' + IC.pen + '<span>' + (profEditing ? 'Cancel Editing' : 'Edit Profile') + '</span></button>' +
                      '<button type="button" class="btn ' + (!profEditing && profTab === 'settings' ? 'btn-primary' : '') + ' btn-sm btn-pill" onclick="window.flareApp.setProfTab(' + (!profEditing && profTab === 'settings' ? '\\'timeline\\'' : '\\'settings\\'') + ')">' + IC.settings + '<span>Settings</span></button>'
                    : '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.startTalkWith(\\'' + esc(p.handle) + '\\')">' + IC.chat + '<span>' + (p.viewerConnectionTier === 'INNER' || p.viewerConnectionTier === 'OUTER' ? 'Open Talk' : 'Send Knock') + '</span></button>' +
                      (p.viewerConnectionTier === 'INNER' || p.viewerConnectionTier === 'OUTER'
                        ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.openDoor(\\'' + esc(p.userId) + '\\')">Meet Halfway</button>' +
                          (p.viewerConnectionTier === 'OUTER' ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.nominate(\\'' + esc(p.userId) + '\\')">Close 15</button>' : '')
                        : '') +
                      '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.openMyProfile()">My Profile</button>'
                  ) +
                '</div>' +
              '</div>' +
              '<div>' +
                '<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">' +
                  '<h2 style="margin:0;font-family:var(--font-display);font-size:22px;font-weight:800;letter-spacing:-0.02em;">' + esc(p.displayName) + '</h2>' +
                  (p.pronouns ? '<span style="font-size:12.5px;color:var(--txt-sub);font-weight:500;">(' + esc(p.pronouns) + ')</span>' : '') +
                  (p.isVerifiedAdult ? '<span class="badge live">' + IC.shield + '<span>Verified</span></span>' : '') +
                  (p.campusDomain ? '<span class="badge edu">' + esc(p.campusDomain) + '</span>' : '') +
                  (!isMe && p.viewerConnectionTier === 'INNER' ? '<span class="badge accent">Close 15</span>' : !isMe && p.viewerConnectionTier === 'OUTER' ? '<span class="badge">In Your Circle</span>' : '') +
                  '<span class="badge">' + (p.profileVisibility === 'connections-only' ? 'Circle Only' : 'Public') + '</span>' +
                '</div>' +
                '<div style="font-size:13.5px;color:var(--txt-sub);margin-top:2px;">@' + esc(p.handle) + ' • ' + esc(p.cityLabel || 'Nearby') + ' •Joined ' + esc(p.joinedAtLabel || 'Recently') + '</div>' +
                (p.headline ? '<div style="font-size:14px;font-weight:600;color:var(--txt-main);margin-top:8px;">' + esc(p.headline) + '</div>' : '') +
                (p.bio ? '<p style="margin:6px 0 0;font-size:13.5px;color:var(--txt-label);white-space:pre-wrap;line-height:1.5;">' + esc(p.bio) + '</p>' : p.bioStatus ? '<p style="margin:6px 0 0;font-size:13.5px;color:var(--txt-label);">' + esc(p.bioStatus) + '</p>' : '') +
              '</div>' +
              '<div class="prof-stats-bar">' +
                '<div><div class="prof-stat-val">' + Number(p.postCount || 0) + '</div><div class="prof-stat-lbl">Posts</div></div>' +
                '<div><div class="prof-stat-val">' + Number(p.connectionCount || 0) + '</div><div class="prof-stat-lbl">Circle</div></div>' +
                '<div><div class="prof-stat-val">' + Number(p.innerCircleCount || 0) + '</div><div class="prof-stat-lbl">Close 15</div></div>' +
                '<div><div class="prof-stat-val">' + Math.round(Number(p.trustAura || 85)) + '</div><div class="prof-stat-lbl">Trust Aura</div></div>' +
              '</div>' +
              '<div class="seg-track">' +
                '<button type="button" class="seg-btn ' + (!profEditing && profTab === 'timeline' ? 'active' : '') + '" onclick="window.flareApp.setProfTab(\\'timeline\\')">Timeline</button>' +
                '<button type="button" class="seg-btn ' + (!profEditing && profTab === 'about' ? 'active' : '') + '" onclick="window.flareApp.setProfTab(\\'about\\')">About</button>' +
              '</div>' +
            '</div>' +
          '</div>';

          if (isMe && !profEditing && profTab === 'settings') {
            const settingsCard = '<div class="card">' +
              '<div style="display:flex;align-items:center;gap:8px;margin-bottom:14px;">' +
                '<span style="color:var(--pink);display:inline-flex;">' + IC.settings + '</span>' +
                '<h3 style="margin:0;font-family:var(--font-display);font-size:17px;font-weight:800;">Settings &amp; Preferences</h3>' +
              '</div>' +
              '<div class="soft-box" style="margin-bottom:12px;">' +
                '<div style="font-weight:700;font-size:14px;margin-bottom:4px;">Appearance &amp; Theme</div>' +
                '<p style="margin:0 0 12px;font-size:13px;color:var(--txt-sub);">Choose your preferred display theme across Flare.</p>' +
                '<div class="form-grid-2">' +
                  '<button type="button" class="btn ' + (isDay ? 'btn-primary' : '') + '" style="height:44px;justify-content:space-between;border-radius:14px;padding:0 14px;" onclick="window.flareApp.setThemeMode(\\'day\\')">' +
                    '<span style="display:inline-flex;align-items:center;gap:8px;">' + IC.sun + '<span>Light Mode</span></span>' +
                    (isDay ? IC.check : '') +
                  '</button>' +
                  '<button type="button" class="btn ' + (!isDay ? 'btn-primary' : '') + '" style="height:44px;justify-content:space-between;border-radius:14px;padding:0 14px;" onclick="window.flareApp.setThemeMode(\\'night\\')">' +
                    '<span style="display:inline-flex;align-items:center;gap:8px;">' + IC.moon + '<span>Dark Mode</span></span>' +
                    (!isDay ? IC.check : '') +
                  '</button>' +
                '</div>' +
              '</div>' +
              '<div class="soft-box" style="margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">' +
                '<div>' +
                  '<div style="font-weight:700;font-size:14px;">Profile Privacy</div>' +
                  '<div style="font-size:12.5px;color:var(--txt-sub);margin-top:2px;">Currently set to <strong>' + (p.profileVisibility === 'connections-only' ? 'Close Circle Only' : 'Public') + '</strong> • Contact info ' + (p.showContactInfo ? 'visible' : 'hidden') + '</div>' +
                '</div>' +
                '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.openEditSec(\\'privacy\\')">' + IC.shield + '<span>Manage Privacy</span></button>' +
              '</div>' +
              '<div class="soft-box" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">' +
                '<div>' +
                  '<div style="font-weight:700;font-size:14px;">Account Session</div>' +
                  '<div style="font-size:12.5px;color:var(--txt-sub);margin-top:2px;">Signed in as <strong>@' + esc(p.handle) + '</strong> • ' + esc(p.cityLabel || 'Dhaka') + '</div>' +
                '</div>' +
                '<button type="button" class="btn btn-danger btn-sm" onclick="window.flareApp.logout()">' + IC.logout + '<span>Log Out</span></button>' +
              '</div>' +
            '</div>';
            return searchBar + heroCard + settingsCard;
          }

          if (isMe && profEditing) {
            if (!profEditDraft) initProfEditDraft(p);
            const d = profEditDraft;
            const gOpts = [['', 'Select gender'], ['male', 'Male'], ['female', 'Female'], ['non-binary', 'Non-binary'], ['other', 'Custom'], ['prefer-not-to-say', 'Prefer not to say']]
              .map(([v, l]) => '<option value="' + v + '"' + ((d.gender || '') === v ? ' selected' : '') + '>' + l + '</option>').join('');
            const rOpts = [['', 'Select status'], ['single', 'Single'], ['in-a-relationship', 'In a relationship'], ['engaged', 'Engaged'], ['married', 'Married'], ['complicated', 'It is complicated'], ['prefer-not-to-say', 'Prefer not to say']]
              .map(([v, l]) => '<option value="' + v + '"' + ((d.relationshipStatus || '') === v ? ' selected' : '') + '>' + l + '</option>').join('');

            const editNavItems = [
              { id: 'basic', label: 'Profile', icon: IC.user },
              { id: 'work', label: 'Work & Edu', icon: IC.briefcase },
              { id: 'personal', label: 'Personal', icon: IC.heart },
              { id: 'privacy', label: 'Privacy', icon: IC.shield },
            ];

            let paneTitle = 'Basic Profile';
            let paneFields = '';

            if (profEditSec === 'basic') {
              paneTitle = 'Basic Profile';
              paneFields =
                '<div class="form-grid-2">' +
                  '<div><label class="form-label">Full Name</label><input id="epDisplayName" class="input" value="' + esc(d.displayName) + '" required maxlength="48" /></div>' +
                  '<div><label class="form-label">Pronouns</label><input id="epPronouns" class="input" placeholder="he/him, she/her" value="' + esc(d.pronouns) + '" maxlength="32" /></div>' +
                '</div>' +
                '<div><label class="form-label">Headline</label><input id="epHeadline" class="input" placeholder="Headline" value="' + esc(d.headline) + '" maxlength="120" /></div>' +
                '<div><label class="form-label">Vibe Status</label><input id="epBioStatus" class="input" placeholder="Short status on nearby radar" value="' + esc(d.bioStatus) + '" maxlength="100" /></div>' +
                '<div><label class="form-label">Bio</label><textarea id="epBio" class="textarea" placeholder="Write a short bio about yourself..." maxlength="600">' + esc(d.bio) + '</textarea></div>';
            } else if (profEditSec === 'work') {
              paneTitle = 'Work & Education';
              paneFields =
                '<div class="form-grid-2">' +
                  '<div><label class="form-label">Job Title</label><input id="epJobTitle" class="input" placeholder="Job title" value="' + esc(d.jobTitle) + '" maxlength="100" /></div>' +
                  '<div><label class="form-label">Workplace</label><input id="epWorkplace" class="input" placeholder="Workplace" value="' + esc(d.workplace) + '" maxlength="100" /></div>' +
                '</div>' +
                '<div class="form-grid-2">' +
                  '<div><label class="form-label">University / College</label><input id="epEducation" class="input" placeholder="University or college" value="' + esc(d.education) + '" maxlength="120" /></div>' +
                  '<div><label class="form-label">High School</label><input id="epHighSchool" class="input" placeholder="High school" value="' + esc(d.highSchool) + '" maxlength="120" /></div>' +
                '</div>';
            } else if (profEditSec === 'personal') {
              paneTitle = 'Personal Info';
              paneFields =
                '<div class="form-grid-2">' +
                  '<div><label class="form-label">Current City</label><input id="epCity" class="input" placeholder="Current city" value="' + esc(d.cityLabel) + '" maxlength="64" /></div>' +
                  '<div><label class="form-label">Hometown</label><input id="epHometown" class="input" placeholder="Hometown" value="' + esc(d.hometown) + '" maxlength="80" /></div>' +
                '</div>' +
                '<div class="form-grid-2">' +
                  '<div><label class="form-label">Gender</label><select id="epGender" class="select">' + gOpts + '</select></div>' +
                  '<div><label class="form-label">Relationship</label><select id="epRelationship" class="select">' + rOpts + '</select></div>' +
                '</div>' +
                '<div class="form-grid-2">' +
                  '<div><label class="form-label">Birthday</label><input id="epBirthday" type="date" class="input" value="' + esc(d.birthday) + '" /></div>' +
                  '<div><label class="form-label">Languages</label><input id="epLanguages" class="input" placeholder="Languages" value="' + esc(d.languages) + '" maxlength="140" /></div>' +
                '</div>' +
                '<div><label class="form-label">Hobbies &amp; Interests</label><input id="epInterests" class="input" placeholder="Systems, Coffee, Music, Photography" value="' + esc(d.interests) + '" maxlength="240" /></div>';
            } else if (profEditSec === 'settings') {
              paneTitle = 'Theme & Account Settings';
              paneFields =
                '<div class="soft-box" style="margin-bottom:12px;">' +
                  '<div style="font-weight:700;font-size:14px;margin-bottom:6px;">Display Theme</div>' +
                  '<p style="font-size:13px;color:var(--txt-sub);margin:0 0 10px;">Switch between high-contrast Day mode and OLED Night mode.</p>' +
                  '<button type="button" class="btn btn-sm btn-pill theme-toggle-btn" onclick="window.flareApp.toggleTheme()">' +
                    (isDay ? IC.moon + '<span>Switch to Dark Mode</span>' : IC.sun + '<span>Switch to Light Mode</span>') +
                  '</button>' +
                '</div>' +
                '<div class="soft-box">' +
                  '<div style="font-weight:700;font-size:14px;margin-bottom:6px;">Account Session</div>' +
                  '<p style="font-size:13px;color:var(--txt-sub);margin:0 0 10px;">Signed in as @' + esc(p.handle) + ' on this device.</p>' +
                  '<button type="button" class="btn btn-sm btn-pill" style="color:var(--danger);border-color:var(--danger);" onclick="window.flareApp.logout()">' +
                    IC.logout + '<span>Log Out from Flare</span>' +
                  '</button>' +
                '</div>';
            } else {
              paneTitle = 'Privacy & Links';
              paneFields =
                '<div class="form-grid-2">' +
                  '<div><label class="form-label">Website</label><input id="epWebsite" class="input" placeholder="https://yourwebsite.com" value="' + esc(d.website) + '" maxlength="200" /></div>' +
                  '<div><label class="form-label">Phone</label><input id="epPhone" class="input" placeholder="+880..." value="' + esc(d.phone) + '" maxlength="32" /></div>' +
                '</div>' +
                '<div><label class="form-label">Profile Visibility</label><select id="epVisibility" class="select"><option value="public"' + (d.profileVisibility !== 'connections-only' ? ' selected' : '') + '>Public (Anyone on Flare)</option><option value="connections-only"' + (d.profileVisibility === 'connections-only' ? ' selected' : '') + '>Close Circle Only (Connections)</option></select></div>' +
                '<label class="check-row" style="margin-top:4px;"><input id="epShowContact" type="checkbox" ' + (d.showContactInfo ? 'checked' : '') + ' /><span class="check-box">' + IC.check + '</span><span>Show birthday &amp; phone on profile</span></label>';
            }

            const editSplitCard = '<div class="prof-split-card">' +
              '<div class="prof-sub-nav">' +
                editNavItems.map((it) => '<button type="button" class="prof-sub-btn ' + (profEditSec === it.id ? 'active' : '') + '" onclick="window.flareApp.setEditSec(\\'' + it.id + '\\')">' + it.icon + '<span>' + it.label + '</span></button>').join('') +
              '</div>' +
              '<div class="prof-sub-pane">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">' +
                  '<h3 style="margin:0;font-family:var(--font-display);font-size:16px;font-weight:800;">' + esc(paneTitle) + '</h3>' +
                  (profEditSec === 'basic' && previewAvatar ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.removeProfileImg(\\'avatar\\')">' + IC.trash + '<span>Reset Photo</span></button>' : '') +
                '</div>' +
                '<form onsubmit="event.preventDefault();window.flareApp.saveProfile();" style="display:flex;flex-direction:column;gap:10px;">' +
                  paneFields +
                  '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px;padding-top:12px;border-top:1px solid var(--bdr-input);">' +
                    '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.toggleEditProfile()">Cancel</button>' +
                    '<button type="submit" class="btn btn-primary btn-sm" style="padding:0 18px;">' + IC.check + '<span>Save</span></button>' +
                  '</div>' +
                '</form>' +
              '</div>' +
            '</div>';
            return searchBar + heroCard + editSplitCard;
          }

          if (p.isRestrictedByPrivacy) {
            return searchBar + heroCard +
              '<div class="card" style="text-align:center;padding:28px 20px;">' +
                '<div style="display:inline-flex;color:var(--pink);margin-bottom:6px;">' + IC.lock + '</div>' +
                '<div style="font-family:var(--font-display);font-size:16px;font-weight:700;margin-bottom:4px;">Close Circle Profile</div>' +
                '<p style="margin:0;font-size:13.5px;color:var(--txt-sub);">@' + esc(p.handle) + ' shares full profile details and posts only with mutual connections in their Close Circle.</p>' +
              '</div>';
          }

          if (profTab === 'about') {
            const aboutTabs = [
              { id: 'overview', label: 'Overview', icon: IC.user },
              { id: 'work', label: 'Work & Edu', icon: IC.briefcase },
              { id: 'personal', label: 'Personal', icon: IC.heart },
              { id: 'privacy', label: 'Links & Info', icon: IC.link },
            ];
            let abRows = [];
            let abTitle = 'Overview';
            if (profAboutSec === 'overview') {
              abRows = introRows.slice(0, 6);
            } else if (profAboutSec === 'work') {
              abTitle = 'Work & Education';
              if (p.jobTitle || p.workplace) abRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.briefcase + '</span><div>' + (p.jobTitle && p.workplace ? '<strong>' + esc(p.jobTitle) + '</strong> at <strong>' + esc(p.workplace) + '</strong>' : p.jobTitle ? 'Works as <strong>' + esc(p.jobTitle) + '</strong>' : 'Works at <strong>' + esc(p.workplace) + '</strong>') + '</div></div>');
              if (p.education) abRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.grad + '</span><div>Studied at <strong>' + esc(p.education) + '</strong></div></div>');
              if (p.highSchool) abRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.grad + '</span><div>Went to <strong>' + esc(p.highSchool) + '</strong></div></div>');
            } else if (profAboutSec === 'personal') {
              abTitle = 'Personal Info';
              if (p.cityLabel) abRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.pin + '</span><div>Lives in <strong>' + esc(p.cityLabel) + '</strong></div></div>');
              if (p.hometown) abRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.globe + '</span><div>From <strong>' + esc(p.hometown) + '</strong></div></div>');
              if (p.relationshipStatus && REL_LABELS[p.relationshipStatus]) abRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.heart + '</span><div><strong>' + esc(REL_LABELS[p.relationshipStatus]) + '</strong></div></div>');
              if (p.gender && GENDER_LABELS[p.gender]) abRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.user + '</span><div>Gender: <strong>' + esc(GENDER_LABELS[p.gender]) + '</strong>' + (p.pronouns ? ' (' + esc(p.pronouns) + ')' : '') + '</div></div>');
              if (p.birthday) abRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.calendar + '</span><div>Born on <strong>' + esc(p.birthday) + '</strong></div></div>');
              if (p.languages) abRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.globe + '</span><div>Speaks <strong>' + esc(p.languages) + '</strong></div></div>');
            } else if (profAboutSec === 'settings') {
              abTitle = 'Account & Preferences';
              abRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + (isDay ? IC.sun : IC.moon) + '</span><div style="display:flex;justify-content:space-between;align-items:center;width:100%;flex-wrap:wrap;gap:8px;"><div>Display Theme: <strong>' + (isDay ? 'Light Mode' : 'Dark Mode') + '</strong></div><button type="button" class="btn btn-sm btn-pill theme-toggle-btn" onclick="window.flareApp.toggleTheme()">' + (isDay ? IC.moon + '<span>Switch to Dark</span>' : IC.sun + '<span>Switch to Light</span>') + '</button></div></div>');
              abRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.shield + '</span><div>Session: <strong>@' + esc(p.handle) + '</strong> (Active Device)</div></div>');
              abRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.logout + '</span><div style="display:flex;justify-content:space-between;align-items:center;width:100%;flex-wrap:wrap;gap:8px;"><div>Sign out of this session</div><button type="button" class="btn btn-sm btn-pill" style="color:var(--danger);border-color:var(--danger);" onclick="window.flareApp.logout()">' + IC.logout + '<span>Log Out</span></button></div></div>');
            } else {
              abTitle = 'Links & Contact';
              if (p.website) abRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.link + '</span><div><a href="' + esc(p.website) + '" target="_blank" rel="noopener noreferrer" style="color:var(--pink);font-weight:600;text-decoration:none;word-break:break-all;">' + esc(p.website.replace('https://', '').replace('http://', '')) + '</a></div></div>');
              if (p.phone) abRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.phone + '</span><div>Contact: <strong>' + esc(p.phone) + '</strong></div></div>');
              if (p.campusDomain) abRows.push('<div class="prof-detail-row"><span class="prof-detail-ico">' + IC.shield + '</span><div>Campus verified: <strong>' + esc(p.campusDomain) + '</strong></div></div>');
            }

            const aboutSplitCard = '<div class="prof-split-card">' +
              '<div class="prof-sub-nav">' +
                aboutTabs.map((it) => '<button type="button" class="prof-sub-btn ' + (profAboutSec === it.id ? 'active' : '') + '" onclick="window.flareApp.setAboutSec(\\'' + it.id + '\\')">' + it.icon + '<span>' + it.label + '</span></button>').join('') +
              '</div>' +
              '<div class="prof-sub-pane">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">' +
                  '<div style="font-family:var(--font-display);font-size:16px;font-weight:800;">' + esc(abTitle) + '</div>' +
                  (isMe ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.openEditSec(\\'' + (profAboutSec === 'overview' ? 'basic' : profAboutSec) + '\\')">' + IC.pen + '<span>Edit</span></button>' : '') +
                '</div>' +
                (abRows.length === 0
                  ? '<div style="font-size:13.5px;color:var(--txt-sub);">No details added in this section yet.</div>'
                  : '<div class="prof-detail-list">' + abRows.join('') + '</div>') +
                ((profAboutSec === 'overview' || profAboutSec === 'personal') && interestTags.length
                  ? '<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--bdr-input);"><div style="font-size:12px;font-weight:700;color:var(--txt-sub);margin-bottom:8px;text-transform:uppercase;letter-spacing:0.03em;">Hobbies</div><div style="display:flex;gap:6px;flex-wrap:wrap;">' + interestTags.map((t) => '<span class="prof-chip">' + esc(t) + '</span>').join('') + '</div></div>'
                  : '') +
              '</div>' +
            '</div>';
            return searchBar + heroCard + aboutSplitCard;
          }

          const introCard = '<div class="card">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">' +
              '<div style="font-family:var(--font-display);font-size:16px;font-weight:800;">Intro</div>' +
              (isMe ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.toggleEditProfile()">' + IC.pen + '<span>Edit</span></button>' : '') +
            '</div>' +
            (introRows.length === 0
              ? '<div style="font-size:13.5px;color:var(--txt-sub);">' + (isMe ? 'Add your work, study, city, and hobbies so people can get to know you.' : 'No intro details shared yet.') + '</div>'
              : '<div class="prof-detail-list">' + introRows.slice(0, 5).join('') + '</div>') +
            (interestTags.length
              ? '<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--bdr-input);"><div style="display:flex;gap:6px;flex-wrap:wrap;">' + interestTags.map((t) => '<span class="prof-chip">' + esc(t) + '</span>').join('') + '</div></div>'
              : '') +
          '</div>';

          const posts = p.recentPosts || [];
          const postsHtml = posts.length === 0
            ? '<div class="card" style="text-align:center;padding:28px 20px;"><div style="font-weight:700;font-size:15.5px;margin-bottom:4px;">No posts yet</div><p style="margin:0;font-size:13.5px;color:var(--txt-sub);">' + (isMe ? 'Share a live voice note, photo, or thought on Home to build your timeline.' : '@' + esc(p.handle) + ' has not posted any live Flares yet.') + '</p></div>'
            : posts.map((c) => {
                const open = Boolean(c.isUnlockedForViewer);
                return '<article class="card">' +
                  '<div class="post-header"><div class="post-author">' + avatar(c.authorHandle || c.authorDisplayName, false, c.authorAvatarDataUrl || p.avatarDataUrl) +
                    '<div><div class="post-name">' + esc(c.authorDisplayName) + ' <span style="font-weight:500;color:var(--txt-sub);font-size:12.5px;">@' + esc(c.authorHandle) + '</span></div>' +
                    '<div class="post-meta">' + esc(c.authorLocationLabel || p.cityLabel || 'Nearby') + '</div></div></div>' +
                    '<span class="badge live">' + c.participantCount + ' in pod</span></div>' +
                  (open
                    ? (c.unlockedTopic ? '<div class="post-body">' + esc(c.unlockedTopic) + '</div>' : '') + renderVoiceBar(c) +
                      (c.modality === 'DUAL_LIVE_LENS' && c.mediaDataUrl ? '<img src="' + c.mediaDataUrl + '" alt="Moment" style="width:100%;max-height:300px;border-radius:14px;object-fit:cover;margin:6px 0;" />' : '')
                    : '<div class="soft-box" style="margin:10px 0;"><div style="font-weight:600;font-size:13.5px;margin-bottom:8px;">Unlock the nearby Curiosity Gate to view this live moment.</div><button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.unlock(true)">' + IC.lock + '<span>Unlock Feed</span></button></div>'
                  ) +
                  '<div class="post-actions"><button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.joinPod(\\'' + esc(c.podId) + '\\')"><span>Join Pod</span>' + IC.arrow + '</button>' +
                  (c.campusOnly ? '<span class="badge edu">Campus</span>' : '<span style="font-size:11.5px;color:var(--txt-muted);">Live Pod</span>') + '</div></article>';
              }).join('');

          return searchBar + heroCard + introCard + postsHtml;
        }

        const venues = state.partnerPortal.venues || [];
        return '<div class="page-header"><h1 class="page-title">Partner Cafes</h1></div>' +
          '<div class="card"><div style="font-weight:700;font-size:15px;margin-bottom:10px;">Add Partner Venue</div>' +
            '<form onsubmit="event.preventDefault();window.flareApp.regCafe();" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:9px;">' +
              '<input id="cafeName" class="input" placeholder="Venue name" required />' +
              '<input id="cafeMetro" class="input" placeholder="City code" value="DAC" required />' +
              '<input id="cafeAddress" class="input" placeholder="Street address" required />' +
              '<input id="cafePerk" class="input" placeholder="Member perk" value="15% off for Flare pods" required />' +
              '<input id="cafeBid" type="number" min="300" max="1000" step="50" class="input" placeholder="CPA bid (cents)" value="500" required />' +
              '<input id="cafeBudget" type="number" min="500" step="500" class="input" placeholder="Daily budget (cents)" value="10000" required />' +
              '<button type="submit" class="btn btn-primary" style="height:41px;">Add Venue</button>' +
            '</form></div>' +
          (venues.length === 0 ? '<div class="card" style="text-align:center;color:var(--txt-sub);font-size:13.5px;">No partner venues yet.</div>' : venues.map((v) => '<div class="card"><div style="display:flex;justify-content:space-between;align-items:flex-start;"><div><div style="font-weight:700;font-size:15px;">' + esc(v.venueName) + ' <span class="badge">' + esc(v.metroCode) + '</span></div><div style="font-size:13px;color:var(--txt-sub);">' + esc(v.addressLine || '') + ' • ' + esc(v.perkSummary || '') + '</div><div style="font-size:12px;color:var(--txt-muted);margin-top:2px;">Bid: $' + (v.cpaBidCents / 100).toFixed(2) + ' • Visits: ' + v.totalCheckins + '</div></div>' + (v.ownerUserId === s.userId ? '<span class="badge accent">Owner</span>' : '') + '</div><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px;"><button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.checkin(\\'' + esc(v.venueId) + '\\',1800)">QR Check-In</button><button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.checkin(\\'' + esc(v.venueId) + '\\',120)">Bot Guard</button>' + (v.ownerUserId === s.userId ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.bumpBid(\\'' + esc(v.venueId) + '\\',' + Math.min(1000, v.cpaBidCents + 100) + ')">+$1 Bid</button>' : '') + '</div></div>').join(''));
      }

      function renderRight() {
        const pods = state.openPods || [], near = state.nearbyUsers || [], venues = (state.partnerPortal && state.partnerPortal.venues) || [], top = pods[0];
        return '<aside class="right-sidebar">' +
          '<div class="card" style="margin:0;"><div class="side-heading"><span style="color:var(--pink);display:inline-flex;">' + IC.pod + '</span><span>Live Now</span></div>' +
            (top ? '<div style="font-weight:700;font-size:14.5px;margin-bottom:3px;">' + esc(top.title) + '</div><div style="font-size:12.5px;color:var(--txt-sub);margin-bottom:10px;">' + top.memberCount + ' active • ' + fmtTime(top.remainingSeconds) + '</div><button type="button" class="btn btn-primary btn-sm" style="width:100%;" onclick="window.flareApp.joinPod(\\'' + esc(top.podId) + '\\')">Join Pod</button>' : '<div style="font-size:13px;color:var(--txt-sub);">No active pods right now.</div>') +
          '</div>' +
          '<div class="card" style="margin:0;"><div class="side-heading"><span style="color:var(--pink);display:inline-flex;">' + IC.user + '</span><span>Nearby (' + near.length + ')</span></div>' +
            (near.length === 0 ? '<div style="font-size:13px;color:var(--txt-sub);">No one else online nearby yet.</div>' : near.slice(0, 5).map((u) => '<div class="prof-link" onclick="window.flareApp.openProfile(\\'' + esc(u.handle) + '\\')" style="display:flex;align-items:center;gap:9px;padding:5px 0;">' + avatar(u.handle, true, u.avatarDataUrl) + '<div style="min-width:0;"><div style="font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(u.displayName) + '</div><div style="font-size:11.5px;color:var(--txt-sub);">@' + esc(u.handle) + ' • ' + u.distanceMiles + ' mi</div></div></div>').join('')) +
          '</div>' +
          '<div class="card" style="margin:0;overflow:hidden;"><div class="side-heading"><span style="color:var(--pink);display:inline-flex;">' + IC.cafe + '</span><span>Partner Cafes</span></div>' +
            (venues.length === 0 ? '<div style="font-size:13px;color:var(--txt-sub);">No partner cafes yet.</div>' : venues.slice(0, 4).map((v) => '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 0;"><span style="font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1;">' + esc(v.venueName) + '</span><span class="badge" style="flex-shrink:0;">' + v.totalCheckins + '</span></div>').join('')) +
          '</div>' +
        '</aside>';
      }

      function render() {
        const mount = $('shellMount');
        if (!mount) return;
        const prevActiveId = document.activeElement ? document.activeElement.id : '';
        let prevSelStart = null, prevSelEnd = null;
        if (prevActiveId === 'talkMsgInput' || prevActiveId === 'talkSearchBox') {
          const prevEl = $(prevActiveId);
          if (prevEl && typeof prevEl.selectionStart === 'number') {
            prevSelStart = prevEl.selectionStart;
            prevSelEnd = prevEl.selectionEnd;
          }
        }
        collectAuthDraft();
        if (!state.authenticated || !state.session) { mount.innerHTML = renderAuth(); return; }
        const s = state.session, surf = state.activeSurface, isDay = state.theme !== 'night';
        const unreadCnt = Number((state.notifications && state.notifications.unreadCount) || 0);
        const badgeLabel = unreadCnt > 99 ? '99+' : String(unreadCnt);
        const talksUnreadCnt = Number((state.talks && state.talks.totalUnreadCount) || 0);
        const talksBadgeLabel = talksUnreadCnt > 99 ? '99+' : String(talksUnreadCnt);
        const navs = [
          { id: 'radar', label: 'Home', icon: IC.home, badge: 0, badgeTxt: '' },
          { id: 'talks', label: 'Talks', icon: IC.chat, badge: talksUnreadCnt, badgeTxt: talksBadgeLabel },
          { id: 'notifications', label: 'Notifications', icon: IC.bell, badge: unreadCnt, badgeTxt: badgeLabel },
          { id: 'pod-room', label: 'Live Pod', icon: IC.pod, badge: 0, badgeTxt: '' },
          { id: 'soundtrack-sync', label: 'Music Sync', icon: IC.music, badge: 0, badgeTxt: '' },
          { id: 'showdown', label: '9:09 Poll', icon: IC.poll, badge: 0, badgeTxt: '' },
          { id: 'constellation', label: 'Memories', icon: IC.vault, badge: 0, badgeTxt: '' },
          { id: 'orbits', label: 'Close Circle', icon: IC.orbit, badge: 0, badgeTxt: '' },
          { id: 'partner-portal', label: 'Partner Cafes', icon: IC.cafe, badge: 0, badgeTxt: '' },
          { id: 'profile', label: 'Profile', icon: IC.user, badge: 0, badgeTxt: '' },
        ];
        const mobNavs = [navs[0], navs[1], navs[3], navs[7], navs[9]];
        const sbFooter =
          '<div class="profile-footer">' +
            '<div class="sb-user-row prof-link has-tip" data-tip="' + esc(s.displayName) + ' (@' + esc(s.handle) + ')" onclick="window.flareApp.openMyProfile()">' +
              avatar(s.handle, false, s.avatarDataUrl) +
              '<div class="sb-user-meta"><div style="font-weight:700;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(s.displayName) + '</div><div style="font-size:11.5px;color:var(--txt-sub);">@' + esc(s.handle) + '</div></div>' +
            '</div>' +
          '</div>';
        const logoutModalHtml = logoutConfirmOpen
          ? '<div class="modal-backdrop" onclick="if(event.target===this)window.flareApp.cancelLogout()">' +
              '<div class="modal-card" role="dialog" aria-modal="true">' +
                '<div style="width:46px;height:46px;border-radius:50%;background:var(--danger-bg);color:var(--danger);display:inline-flex;align-items:center;justify-content:center;margin-bottom:12px;">' + IC.logout + '</div>' +
                '<h3 style="margin:0 0 6px;font-family:var(--font-display);font-size:18px;font-weight:800;">Log out of Flare?</h3>' +
                '<p style="margin:0 0 18px;font-size:13.5px;color:var(--txt-sub);line-height:1.45;">Are you sure you want to log out of <strong>@' + esc(s.handle) + '</strong> on this device? You can sign back in anytime.</p>' +
                '<div style="display:grid;grid-template-columns:1fr 1fr;gap:9px;">' +
                  '<button type="button" class="btn btn-pill" style="height:40px;" onclick="window.flareApp.cancelLogout()">Cancel</button>' +
                  '<button type="button" class="btn btn-danger btn-pill" style="height:40px;" onclick="window.flareApp.confirmLogout()">' + IC.logout + '<span>Log Out</span></button>' +
                '</div>' +
              '</div>' +
            '</div>'
          : '';
        const topbarHtml = topSearchOpen
          ? '<header class="mobile-topbar" style="gap:8px;">' +
              '<form onsubmit="event.preventDefault();window.flareApp.executeTopSearch();" style="display:flex;align-items:center;gap:6px;flex:1;min-width:0;">' +
                '<div class="field-wrap" style="flex:1;margin:0;"><span class="field-icon-l">' + IC.search + '</span><input id="topSearchInput" class="input has-l" style="height:36px;font-size:13.5px;" placeholder="Search people (@handle, name, city...)" value="' + esc(topSearchQuery) + '" oninput="window.flareApp.onTopSearchInput(this.value)" autofocus /></div>' +
                '<button type="submit" class="btn btn-primary btn-sm" style="height:36px;padding:0 12px;">Search</button>' +
              '</form>' +
              '<button type="button" class="btn btn-sm btn-pill" style="height:36px;" onclick="window.flareApp.closeTopSearch()">Cancel</button>' +
            '</header>' +
            (topSearchResults !== null
              ? '<div id="topSearchDrop" style="position:fixed;top:54px;left:0;right:0;max-height:calc(100vh - 60px);overflow-y:auto;background:var(--bg-card);border-bottom:1px solid var(--bdr-input);box-shadow:var(--shadow-card);z-index:95;padding:12px 14px;display:flex;flex-direction:column;gap:8px;">' +
                  (topSearchResults.length === 0
                    ? '<div style="font-size:13px;color:var(--txt-sub);text-align:center;padding:12px 0;">No matching members found.</div>'
                    : topSearchResults.map((u) =>
                        '<div class="soft-box prof-link" onclick="window.flareApp.selectTopSearchResult(\\'' + esc(u.handle) + '\\')" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 12px;">' +
                          '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' +
                            avatar(u.handle, false, u.avatarDataUrl) +
                            '<div style="min-width:0;">' +
                              '<div style="font-weight:700;font-size:13.5px;">' + esc(u.displayName) + ' <span style="font-weight:500;color:var(--txt-sub);font-size:12px;">@' + esc(u.handle) + '</span>' + (u.campusDomain ? ' <span class="badge edu">' + esc(u.campusDomain) + '</span>' : '') + '</div>' +
                              '<div style="font-size:12px;color:var(--txt-sub);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(u.headline || (u.jobTitle && u.workplace ? u.jobTitle + ' at ' + u.workplace : u.workplace || u.education || u.cityLabel)) + '</div>' +
                            '</div>' +
                          '</div>' +
                          '<span class="btn btn-sm btn-pill">View</span>' +
                        '</div>'
                      ).join('')
                  ) +
                '</div>'
              : '')
          : '<header class="mobile-topbar"><div class="brand prof-link" onclick="window.flareApp.nav(\\'radar\\')"><div class="brand-logo" style="width:32px;height:32px;">' + IC.mark + '</div><span class="brand-title" style="font-size:19px;">Flare</span></div><div style="display:flex;gap:6px;align-items:center;"><button type="button" class="btn btn-sm btn-pill" title="Search people" onclick="window.flareApp.openTopSearch()">' + IC.search + '</button><button type="button" class="btn btn-sm btn-pill ' + (surf === 'notifications' ? 'btn-primary' : '') + '" style="position:relative;" title="Notifications" onclick="window.flareApp.nav(\\'notifications\\')">' + IC.bell + (unreadCnt > 0 ? '<span class="nav-badge" style="position:absolute;top:-4px;right:-4px;min-width:17px;height:17px;font-size:10px;padding:0 4px;">' + badgeLabel + '</span>' : '') + '</button></div></header>';
        mount.innerHTML =
          topbarHtml +
          '<div id="flareAppLayout" class="app-layout ' + (sidebarExpanded ? '' : 'rail') + '">' +
            '<aside id="flareLeftSidebar" class="left-sidebar ' + (sidebarExpanded ? '' : 'collapsed') + '">' +
              '<div style="width:100%;">' +
                '<div class="sb-top-row">' +
                  '<div id="flareSbBrand" class="brand prof-link has-tip" data-tip="Flare" onclick="window.flareApp.nav(\\'radar\\')"><div class="brand-logo">' + IC.mark + '</div><span class="brand-title sb-brand-txt">Flare</span></div>' +
                  '<button id="flareSbExpBtn" type="button" class="sb-exp-btn has-tip" data-tip="' + (sidebarExpanded ? 'Collapse' : 'Expand menu') + '" title="' + (sidebarExpanded ? 'Collapse sidebar' : 'Expand sidebar') + '" onclick="window.flareApp.toggleSidebar()">' + IC.sidebar + '</button>' +
                '</div>' +
                '<nav class="nav-list">' + navs.map((n, idx) => '<button type="button" style="--i:' + idx + ';" class="nav-item has-tip ' + (surf === n.id ? 'active' : '') + '" data-tip="' + esc(n.label + (n.badge > 0 ? ' (' + n.badgeTxt + ')' : '')) + '" onclick="' + (n.id === 'profile' ? 'window.flareApp.openMyProfile()' : 'window.flareApp.nav(\\'' + n.id + '\\')') + '"><span class="nav-ico">' + n.icon + '</span><span class="nav-lbl">' + n.label + '</span>' + (n.badge > 0 ? '<span class="nav-badge">' + n.badgeTxt + '</span>' : '') + '</button>').join('') + '</nav>' +
              '</div>' +
              sbFooter +
            '</aside>' +
            '<main>' + renderSurface() + '</main>' +
            (surf === 'talks' ? '' : renderRight()) +
          '</div>' +
          '<nav class="mobile-bottom-nav">' + mobNavs.map((n) => '<button type="button" style="position:relative;" class="mob-tab ' + (surf === n.id ? 'active' : '') + '" onclick="' + (n.id === 'profile' ? 'window.flareApp.openMyProfile()' : 'window.flareApp.nav(\\'' + n.id + '\\')') + '">' + n.icon + (n.badge > 0 ? '<span class="nav-badge" style="position:absolute;top:0;right:4px;min-width:15px;height:15px;font-size:9px;padding:0 3px;">' + n.badgeTxt + '</span>' : '') + '<span>' + (n.id === 'notifications' ? 'Alerts' : n.label.split(' ')[0]) + '</span></button>').join('') + '</nav>' +
          logoutModalHtml;

        if (surf === 'talks') {
          const msgStreamEl = $('talkMsgStream');
          if (msgStreamEl) msgStreamEl.scrollTop = msgStreamEl.scrollHeight;
          if (prevActiveId === 'talkMsgInput' || prevActiveId === 'talkSearchBox') {
            const nextEl = $(prevActiveId);
            if (nextEl) {
              nextEl.focus();
              if (prevSelStart !== null && typeof nextEl.setSelectionRange === 'function') {
                try { nextEl.setSelectionRange(prevSelStart, prevSelEnd); } catch (_e) {}
              }
            }
          }
        }

        if (surf === 'radar') {
          bindAntiPaste();
          if (camOpen && camStream && $('liveCamPreview')) $('liveCamPreview').srcObject = camStream;
        }
      }

      window.flareApp = {
        dismissToast: () => {
          const el = $('flareToast');
          if (el) el.className = 'toast';
          if (toastT) { clearTimeout(toastT); toastT = null; }
        },
        setTab: (t) => { collectAuthDraft(); authTab = t; regStep = 1; regInfoMsg = ''; render(); },
        openForgot: () => {
          collectAuthDraft();
          const cur = (authDraft.loginHandle || '').trim();
          if (cur.includes('@') && !cur.startsWith('@')) authDraft.campusEmail = cur;
          authTab = 'forgot'; regInfoMsg = ''; render();
        },
        sendPasswordReset: async () => {
          const em = val('forgotEmail').trim().toLowerCase();
          authDraft.campusEmail = em;
          setAuthErr(''); regInfoMsg = '';
          if (!em || !em.includes('@') || isBadEmail(em)) return setAuthErr('Please enter a valid email address.');
          regSending = true; render();
          try {
            const res = await fetch(FB_BASE + '/accounts:sendOobCode?key=' + FB_KEY, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ requestType: 'PASSWORD_RESET', email: em }) });
            if (!res.ok) {
              const d = await res.json().catch(() => ({}));
              const code = d && d.error && d.error.message ? d.error.message : '';
              throw new Error(code === 'EMAIL_NOT_FOUND' ? 'No account found with this email address.' : 'Could not send password reset email right now.');
            }
            regInfoMsg = 'Password reset link sent to ' + em + '. Check your inbox and spam folder, set a new password, then sign in.';
          } catch (e) { regSending = false; render(); setAuthErr(e.message || String(e)); return; }
          regSending = false; render();
        },
        regBack: () => { collectAuthDraft(); regStep = Math.max(1, regStep - 1); regInfoMsg = ''; render(); },
        regNext: async () => {
          collectAuthDraft();
          setAuthErr('');
          if (regStep === 1) {
            if (!authDraft.displayName.trim()) return setAuthErr('Please enter your full name.');
            const h = authDraft.handle.trim();
            if (!h || h.includes('@')) return setAuthErr('Enter a valid username without @.');
            regStep = 2; render(); return;
          }
          if (regStep === 2) {
            if (authDraft.password.length < 6) return setAuthErr('Password must be at least 6 characters.');
            const em = authDraft.campusEmail.trim().toLowerCase();
            if (!em || !em.includes('@') || isBadEmail(em)) return setAuthErr('Please enter a real email address. Temporary emails are not allowed.');
            regSending = true; render();
            try {
              const sRes = await fetch(FB_BASE + '/accounts:signUp?key=' + FB_KEY, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ email: em, password: authDraft.password, returnSecureToken: true }) });
              const sData = await sRes.json();
              if (sRes.ok && sData.idToken) {
                regFbToken = sData.idToken;
                await fetch(FB_BASE + '/accounts:sendOobCode?key=' + FB_KEY, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ requestType: 'VERIFY_EMAIL', idToken: regFbToken }) });
                regEmailVerified = false; regStep = 3;
              } else if (sData && sData.error && sData.error.message === 'EMAIL_EXISTS') {
                const lRes = await fetch(FB_BASE + '/accounts:signInWithPassword?key=' + FB_KEY, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ email: em, password: authDraft.password, returnSecureToken: true }) });
                const lData = await lRes.json();
                if (!lRes.ok || !lData.idToken) throw new Error('An account with this email already exists. Please sign in.');
                regFbToken = lData.idToken;
                const lk = await (await fetch(FB_BASE + '/accounts:lookup?key=' + FB_KEY, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ idToken: regFbToken }) })).json();
                regEmailVerified = Boolean(lk.users && lk.users[0] && lk.users[0].emailVerified);
                if (!regEmailVerified) await fetch(FB_BASE + '/accounts:sendOobCode?key=' + FB_KEY, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ requestType: 'VERIFY_EMAIL', idToken: regFbToken }) }).catch(() => {});
                regStep = 3;
              } else {
                throw new Error((sData && sData.error && sData.error.message) ? sData.error.message.replace(/_/g, ' ') : 'Could not send verification email.');
              }
            } catch (e) { regSending = false; render(); setAuthErr(e.message || String(e)); return; }
            regSending = false; render();
          }
        },
        verifyEmailStep: async () => {
          if (regVerifying || !regFbToken) return;
          regVerifying = true; regInfoMsg = ''; render();
          try {
            const lk = await (await fetch(FB_BASE + '/accounts:lookup?key=' + FB_KEY, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ idToken: regFbToken }) })).json();
            if (lk.users && lk.users[0] && lk.users[0].emailVerified) {
              regEmailVerified = true;
            } else {
              regVerifying = false; render();
              setAuthErr('Not verified yet. Open the verification email in your inbox and click the link, then try again.');
              return;
            }
          } catch (e) { regVerifying = false; render(); setAuthErr(e.message || String(e)); return; }
          regVerifying = false; render();
        },
        resendVerifyEmail: async () => {
          if (!regFbToken) return;
          try {
            await fetch(FB_BASE + '/accounts:sendOobCode?key=' + FB_KEY, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ requestType: 'VERIFY_EMAIL', idToken: regFbToken }) });
            regInfoMsg = 'Verification email resent! Please check your inbox.'; render();
          } catch (e) { setAuthErr('Could not resend verification email right now.'); }
        },
        completeFirebaseRegister: async () => {
          if (!authDraft.over18) return setAuthErr('Please confirm you are 18 years or older.');
          try {
            const r = await api('POST', '/api/auth/firebase', { idToken: regFbToken, displayName: authDraft.displayName, handle: authDraft.handle, city: authDraft.city, bio: authDraft.bio });
            authToken = r.token;
            try { sessionStorage.setItem('flare_auth_token', authToken); } catch (_e) {}
            await sync('Welcome, ' + r.user.displayName + '!');
          } catch (e) { setAuthErr(e.message || String(e)); }
        },
        togglePw: () => {
          showPw = !showPw;
          ['regPassword', 'loginPassword'].forEach((id) => {
            const el = $(id);
            if (el) el.type = showPw ? 'text' : 'password';
          });
          document.querySelectorAll('.field-icon-r').forEach((btn) => {
            if (btn.getAttribute('aria-label') === 'Show password') {
              btn.innerHTML = showPw ? IC.eyeOff : IC.eye;
            }
          });
        },
        clearAuthErr: () => setAuthErr(''),
        showAuthInfo: (msg) => setAuthErr(msg),
        guardHandle: (el) => {
          if (el.value.includes('@')) {
            el.value = el.value.replace(/@+/g, '');
            setAuthErr('Enter your username without @.');
          } else {
            setAuthErr('');
          }
        },
        detectGps: () => {
          if (!navigator.geolocation) return toast('Location isn\\'t supported on this browser.', true);
          navigator.geolocation.getCurrentPosition(
            (p) => {
              geo = { lat: p.coords.latitude, lng: p.coords.longitude };
              toast('Location updated', false);
              const txt = $('gpsBtnText');
              if (txt) txt.textContent = 'GPS Set';
            },
            () => toast('Allow location access in your browser to use GPS.', true)
          );
        },
        register: async () => {
          try {
            setAuthErr('');
            const handleRaw = val('regHandle').trim();
            if (handleRaw.includes('@')) return setAuthErr('Enter your username without @.');
            const r = await api('POST', '/api/auth/register', {
              displayName: val('regDisplayName'),
              handle: handleRaw,
              password: val('regPassword'),
              cityLabel: val('regCity', 'Dhaka'),
              campusEmail: val('regCampusEmail'),
              bioStatus: val('regBio'),
              over18Confirmed: Boolean(($('regAgeCheck') || {}).checked),
              lat: geo ? geo.lat : undefined,
              lng: geo ? geo.lng : undefined,
            });
            authToken = r.token;
            try { sessionStorage.setItem('flare_auth_token', authToken); } catch (_e) {}
            await sync('Welcome, ' + r.user.displayName + '!');
          } catch (e) { setAuthErr(e.message); }
        },
        login: async () => {
          try {
            setAuthErr('');
            const handleRaw = val('loginHandle').trim();
            const pw = val('loginPassword');
            const isEmail = handleRaw.includes('@') && !handleRaw.startsWith('@');
            if (isEmail) {
              const lRes = await fetch(FB_BASE + '/accounts:signInWithPassword?key=' + FB_KEY, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ email: handleRaw.toLowerCase(), password: pw, returnSecureToken: true }) });
              const lData = await lRes.json();
              if (!lRes.ok || !lData.idToken) throw new Error('Incorrect email or password.');
              const r = await api('POST', '/api/auth/firebase', { idToken: lData.idToken });
              authToken = r.token;
              try { sessionStorage.setItem('flare_auth_token', authToken); } catch (_e) {}
              await sync('Signed in as @' + r.user.handle);
              return;
            }
            const cleanHandle = handleRaw.startsWith('@') ? handleRaw.slice(1) : handleRaw;
            const r = await api('POST', '/api/auth/login', { handle: cleanHandle, password: pw });
            authToken = r.token;
            try { sessionStorage.setItem('flare_auth_token', authToken); } catch (_e) {}
            await sync('Signed in as @' + r.user.handle);
          } catch (e) { setAuthErr(e.message); }
        },
        logout: () => {
          logoutConfirmOpen = true;
          render();
        },
        cancelLogout: () => {
          logoutConfirmOpen = false;
          render();
        },
        confirmLogout: async () => {
          logoutConfirmOpen = false;
          stopStreams();
          closeTalkSse();
          try { await api('POST', '/api/auth/logout', {}); } catch (_e) {}
          authToken = '';
          try {
            sessionStorage.removeItem('flare_auth_token');
            sessionStorage.removeItem('flare_cached_state');
          } catch (_e) {}
          state = { authenticated: false, theme: state.theme || 'day', session: null, profile: null, notifications: { unreadCount: 0, items: [] }, talks: { totalUnreadCount: 0, circleUnreadCount: 0, knocksUnreadCount: 0, activeThreadId: null, threads: [], activeMessages: [] } };
          viewedProfile = null; profEditing = false; profEditDraft = null; dirQuery = ''; dirResults = null; editAvatarDraft = undefined; editCoverDraft = undefined;
          topSearchOpen = false; topSearchQuery = ''; topSearchResults = null;
          talkTab = 'CIRCLE'; talkThreadId = null; talkFilterQuery = ''; talkReplyTo = null; talkEditingMsg = null; talkDraft = ''; talkVoiceOpen = false; talkRecUrl = null; talkRecDur = 0; talkNewSearchResults = null;
          authDraft.displayName = ''; authDraft.handle = ''; authDraft.password = ''; authDraft.campusEmail = ''; authDraft.bio = ''; authDraft.loginHandle = ''; authDraft.loginPassword = '';
          render();
        },
        toggleTheme: act(async () => {
          collectAuthDraft();
          const r = await api('POST', '/api/theme/toggle', {});
          state.theme = r.theme;
          document.documentElement.setAttribute('data-theme', state.theme);
          persistCachedState(state);
          render();
        }),
        setThemeMode: act(async (mode) => {
          collectAuthDraft();
          const r = await api('POST', '/api/theme/set', { mode: mode === 'night' ? 'night' : 'day' });
          state.theme = r.theme;
          document.documentElement.setAttribute('data-theme', state.theme);
          persistCachedState(state);
          render();
        }),
        nav: (surfaceId) => {
          stopStreams();
          window.__focusedCapsuleId = null;
          window.__desiredSurface = surfaceId;
          if (state) {
            state.activeSurface = surfaceId;
            render();
          }
          api('POST', '/api/navigate', { surfaceId }).catch(() => {});
        },
        clearFocusedPost: () => {
          window.__focusedCapsuleId = null;
          render();
        },
        setMode: (m) => { stopStreams(); composerMode = m; render(); },
        setAud: (v) => { composerAudience = v; },
        startVoice: act(async () => {
          stopStreams();
          micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          const chunks = [], mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
          mediaRecorder = mime ? new MediaRecorder(micStream, { mimeType: mime }) : new MediaRecorder(micStream);
          recSec = 0; recAudioUrl = null; isRec = true;
          mediaRecorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
          mediaRecorder.onstop = () => {
            const dur = Math.max(1, Math.min(15, recSec || 1));
            const fr = new FileReader();
            fr.onloadend = () => {
              recAudioUrl = String(fr.result || ''); recAudioDur = dur; isRec = false;
              if (micStream) { micStream.getTracks().forEach((t) => t.stop()); micStream = null; }
              render();
            };
            fr.readAsDataURL(new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' }));
          };
          mediaRecorder.start(250); render();
          recTimer = setInterval(() => { recSec += 1; if (recSec >= 30) window.flareApp.stopVoice(); else render(); }, 1000);
        }),
        stopVoice: () => { if (recTimer) { clearInterval(recTimer); recTimer = null; } if (mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop(); },
        clearVoice: () => { recAudioUrl = null; recAudioDur = 0; render(); },
        openCam: act(async () => {
          stopStreams(); camImgUrl = null;
          camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
          camOpen = true; render();
        }),
        snapCam: () => {
          const v = $('liveCamPreview'); if (!v) return;
          const c = document.createElement('canvas'); c.width = v.videoWidth || 640; c.height = v.videoHeight || 480;
          c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
          camImgUrl = c.toDataURL('image/jpeg', 0.82); stopStreams(); render();
        },
        closeCam: () => { stopStreams(); render(); },
        retakeCam: () => { camImgUrl = null; window.flareApp.openCam(); },
        playVoice: (id) => {
          if (playingId === id && activeAudio) { activeAudio.pause(); activeAudio = null; playingId = null; render(); return; }
          if (activeAudio) activeAudio.pause();
          const t = ((state.radar && state.radar.capsules) || []).find((c) => c.capsuleId === id);
          if (!t || !t.audioDataUrl) return toast('Audio unavailable', true);
          activeAudio = new Audio(t.audioDataUrl); playingId = id; render();
          activeAudio.onended = () => { playingId = null; activeAudio = null; render(); };
          activeAudio.play().catch((e) => { playingId = null; activeAudio = null; toast(e.message, true); render(); });
        },
        toggleCampus: act(async () => { const r = await api('POST', '/api/radar/campus-ring', {}); await sync(r.campusRingActive ? 'Campus filter active' : 'Showing everyone'); }),
        unlock: act(async (unlocked) => { await api('POST', '/api/radar/curiosity-gate', { unlocked }); await sync('Feed unlocked'); }),
        dropFlare: act(async () => {
          await api('POST', '/api/radar/drop-flare', {
            topicText: composerDraft,
            modality: composerMode,
            campusOnly: composerAudience === 'campus',
            pasteDetected: pasteFlag,
            keystrokeSamples: keystrokes,
            audioDataUrl: composerMode === 'VOICE_WAVEFORM' ? recAudioUrl : null,
            audioDurationSec: composerMode === 'VOICE_WAVEFORM' ? recAudioDur : 0,
            mediaDataUrl: composerMode === 'DUAL_LIVE_LENS' ? camImgUrl : null,
          });
          composerDraft = ''; pasteFlag = false; keystrokes = []; recAudioUrl = null; recAudioDur = 0; camImgUrl = null; composerMode = 'LIVE_KEYSTROKE';
          await sync('Flare posted');
        }),
        joinPod: act(async (podId) => {
          stopStreams();
          window.__desiredSurface = 'pod-room';
          if (state) {
            state.activeSurface = 'pod-room';
            render();
          }
          await api('POST', '/api/pod/join', { podId });
          await sync('Joined Live Voice Pod');
        }),
        togglePostFlare: act(async (capsuleId) => {
          const res = await api('POST', '/api/posts/' + encodeURIComponent(capsuleId) + '/flare', {});
          const caps = (state && state.radar && state.radar.capsules) || [];
          for (const c of caps) {
            if (c.capsuleId === capsuleId) {
              c.flareCount = res.flareCount;
              c.viewerFlared = res.viewerFlared;
            }
          }
          render();
        }),
        sharePost: act(async (capsuleId) => {
          const shareUrl = location.origin + '/?post=' + encodeURIComponent(capsuleId);
          if (navigator.share) {
            try { await navigator.share({ title: 'Flare', url: shareUrl }); return; } catch {}
          }
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(shareUrl);
          }
          toast('Post link copied', 'ok');
        }),
        toggleComments: act(async (capsuleId) => {
          if (window.__openCommentsId === capsuleId) {
            window.__openCommentsId = null;
            render();
            return;
          }
          window.__openCommentsId = capsuleId;
          window.__commentsCache = window.__commentsCache || {};
          const res = await api('GET', '/api/posts/' + encodeURIComponent(capsuleId) + '/comments');
          window.__commentsCache[capsuleId] = res.comments || [];
          render();
        }),
        submitComment: act(async (capsuleId, text, formEl) => {
          const body = String(text || '').trim();
          if (!body) return;
          const res = await api('POST', '/api/posts/' + encodeURIComponent(capsuleId) + '/comments', { body });
          window.__commentsCache = window.__commentsCache || {};
          window.__commentsCache[capsuleId] = (window.__commentsCache[capsuleId] || []).concat([res.comment]);
          const caps = (state && state.radar && state.radar.capsules) || [];
          for (const c of caps) {
            if (c.capsuleId === capsuleId) c.commentCount = res.commentCount;
          }
          if (formEl && formEl.reset) formEl.reset();
          render();
        }),
        quorum: act(async (podId) => { await api('POST', '/api/pod/quorum-hold', { podId }); await sync('Extended +15m'); }),
        sendMsg: act(async (podId) => { const text = val('podMsgInput').trim(); if (!text) return; await api('POST', '/api/pod/message', { podId, text }); await sync(); }),
        resonate: act(async (podId, targetUserId) => { const r = await api('POST', '/api/pod/resonate', { podId, targetUserId }); await sync(r.isMutualSpark ? 'Matched! Added to Close Circle.' : 'Spark sent privately'); }),
        toggleVoiceMic: act(async (podId) => {
          const vs = window.__flareVoice || (window.__flareVoice = { connected: false, connecting: false, micOn: false, deafened: false, handRaised: false, speakingIds: {}, localLevel: 0, statusText: 'Tap Unmute to join live voice', room: null, stream: null, meterTimer: null, audioCtx: null, podId: null });
          if (vs.micOn) {
            vs.micOn = false;
            vs.localLevel = 0;
            vs.statusText = vs.connected ? 'Connected • Mic muted' : 'Mic muted';
            try { if (vs.room) await vs.room.localParticipant.setMicrophoneEnabled(false); } catch {}
            try { if (vs.stream) vs.stream.getAudioTracks().forEach((t) => { t.enabled = false; }); } catch {}
            render();
            return;
          }
          vs.connecting = true;
          vs.statusText = 'Connecting microphone...';
          render();
          try {
            if (!vs.stream) {
              vs.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
            } else {
              vs.stream.getAudioTracks().forEach((t) => { t.enabled = true; });
            }
            if (!vs.audioCtx) {
              const AC = window.AudioContext || window.webkitAudioContext;
              if (AC) {
                vs.audioCtx = new AC();
                const src = vs.audioCtx.createMediaStreamSource(vs.stream);
                const analyser = vs.audioCtx.createAnalyser();
                analyser.fftSize = 256;
                src.connect(analyser);
                const dataArr = new Uint8Array(analyser.frequencyBinCount);
                if (vs.meterTimer) clearInterval(vs.meterTimer);
                vs.meterTimer = setInterval(() => {
                  if (!vs.micOn) return;
                  analyser.getByteFrequencyData(dataArr);
                  let sum = 0;
                  for (let i = 0; i < dataArr.length; i++) sum += dataArr[i];
                  const avg = sum / dataArr.length;
                  const wasSpeaking = vs.localLevel > 14;
                  const nowSpeaking = avg > 14;
                  vs.localLevel = avg;
                  if (wasSpeaking !== nowSpeaking && state && state.activeSurface === 'pod-room') render();
                }, 180);
              }
            }
            const vt = await api('POST', '/api/pod/voice-token', { podId });
            if (vt && vt.configured && vt.url && vt.token) {
              if (!window.LivekitClient) {
                await new Promise((resolve, reject) => {
                  const sc = document.createElement('script');
                  sc.src = '/auth/lk-client.js';
                  sc.onload = resolve;
                  sc.onerror = reject;
                  document.head.appendChild(sc);
                });
              }
              if (window.LivekitClient) {
                if (vs.room && vs.podId !== podId) {
                  try { await vs.room.disconnect(); } catch {}
                  vs.room = null;
                }
                if (!vs.room) {
                  const room = new window.LivekitClient.Room({ adaptiveStream: true, dynacast: true });
                  room.on(window.LivekitClient.RoomEvent.TrackSubscribed, (track) => {
                    if (track.kind === 'audio') {
                      const el = track.attach();
                      el.muted = Boolean(vs.deafened);
                      el.setAttribute('data-flare-voice', '1');
                      document.body.appendChild(el);
                    }
                  });
                  room.on(window.LivekitClient.RoomEvent.ActiveSpeakersChanged, (speakers) => {
                    const map = {};
                    (speakers || []).forEach((sp) => { if (sp && sp.identity) map[sp.identity] = true; });
                    vs.speakingIds = map;
                    if (state && state.activeSurface === 'pod-room') render();
                  });
                  await room.connect(vt.url, vt.token);
                  vs.room = room;
                  vs.podId = podId;
                  vs.connected = true;
                }
                await vs.room.localParticipant.setMicrophoneEnabled(true);
              }
            }
            vs.micOn = true;
            vs.connecting = false;
            vs.statusText = vs.connected ? 'Live Audio Connected' : 'Mic Live';
            toast('Microphone is live', 'ok');
          } catch (err) {
            vs.connecting = false;
            vs.micOn = false;
            vs.statusText = 'Microphone permission required';
            toast('Allow microphone access to speak in Live Pod', 'err');
          }
          render();
        }),
        toggleVoiceDeafen: () => {
          const vs = window.__flareVoice || (window.__flareVoice = { connected: false, connecting: false, micOn: false, deafened: false, handRaised: false, speakingIds: {}, localLevel: 0, statusText: 'Tap Unmute to join live voice' });
          vs.deafened = !vs.deafened;
          document.querySelectorAll('audio[data-flare-voice="1"]').forEach((el) => { el.muted = vs.deafened; });
          render();
        },
        toggleRaiseHand: () => {
          const vs = window.__flareVoice || (window.__flareVoice = { connected: false, connecting: false, micOn: false, deafened: false, handRaised: false, speakingIds: {}, localLevel: 0, statusText: 'Tap Unmute to join live voice' });
          vs.handRaised = !vs.handRaised;
          render();
        },
        promptLeavePod: () => {
          const vs = window.__flareVoice || (window.__flareVoice = { connected: false, connecting: false, micOn: false, deafened: false, handRaised: false, speakingIds: {}, localLevel: 0, showLeaveConfirm: false });
          vs.showLeaveConfirm = true;
          render();
        },
        cancelLeavePod: () => {
          if (window.__flareVoice) window.__flareVoice.showLeaveConfirm = false;
          render();
        },
        leavePod: async () => {
          const vs = window.__flareVoice;
          if (vs) {
            try { if (vs.room) await vs.room.disconnect(); } catch {}
            try { if (vs.stream) vs.stream.getTracks().forEach((t) => t.stop()); } catch {}
            try { if (vs.meterTimer) clearInterval(vs.meterTimer); } catch {}
            try { if (vs.audioCtx) await vs.audioCtx.close(); } catch {}
            document.querySelectorAll('audio[data-flare-voice="1"]').forEach((el) => el.remove());
            window.__flareVoice = null;
          }
          window.flareApp.nav('radar');
        },
        syncMusic: act(async () => {
          const trackTitle = val('syncTrackTitle'), myIsrc = val('syncIsrcInput') || trackTitle, myOffsetSec = Number(val('syncOffsetInput', 0));
          const r = await api('POST', '/api/sync/evaluate', { trackTitle, myIsrc, myOffsetSec });
          await sync(r.isSynced ? 'Matched with ' + r.matchedListeners.length + ' listener(s)!' : 'Broadcast active');
        }),
        createPoll: act(async () => {
          await api('POST', '/api/showdown/create', {
            metroCode: state.session && state.session.cityLabel ? state.session.cityLabel.slice(0, 3).toUpperCase() : 'DAC',
            promptText: val('newShPrompt'),
            choiceALabel: val('newShOptA'),
            choiceBLabel: val('newShOptB'),
          });
          await sync('Poll published');
        }),
        vote: act(async (showdownId, choice) => { await api('POST', '/api/showdown/vote', { showdownId, choice }); await sync('Vote recorded'); }),
        mintPass: act(async () => { mintedPass = await api('POST', '/api/showdown/pod-pass/mint', {}); render(); toast('60s code ready', false); }),
        redeemPass: act(async () => {
          const r = await api('POST', '/api/showdown/pod-pass/redeem', { passToken: val('redeemTokenInput') });
          if (!r.isValid) return toast(r.reason || 'Invalid code', true);
          await sync('Joined pod');
        }),
        seal: act(async () => { await api('POST', '/api/vault/seal', { peerDisplayName: val('vaultPeerInput'), venueName: val('vaultVenueInput'), memoryKind: 'pod_communion', reflectionsText: val('vaultNoteInput') }); await sync('Memory saved'); }),
        openMem: act(async (memoryId) => { const r = await api('POST', '/api/vault/open', { memoryId }); decrypted[memoryId] = r.decryptedText; render(); }),
        shred: act(async () => { decrypted = {}; await api('POST', '/api/vault/shred', {}); await sync('Memories deleted'); }),
        nominate: act(async (peerId) => { const r = await api('POST', '/api/orbits/nominate', { peerId }); await sync(r.tier === 'INNER' ? 'Promoted to Close 15!' : 'Nomination sent'); }),
        openDoor: act(async (peerId) => { const r = await api('POST', '/api/orbits/open-door', { peerId, intent: 'Coffee' }); await sync('Midpoint: ' + r.midpointVenueName); }),
        alibi: act(async (persona) => { lastAlibi = await api('POST', '/api/orbits/alibi', { persona }); render(); ringAlibi(lastAlibi.openingLine); }),
        regCafe: act(async () => {
          const venueName = val('cafeName');
          await api('POST', '/api/partner/register', { orgName: venueName + ' Group', billingEmail: 'partner@flare.local', venueName, metroCode: val('cafeMetro', 'DAC'), addressLine: val('cafeAddress'), perkSummary: val('cafePerk'), cpaBidCents: Number(val('cafeBid', 500)), dailyBudgetCents: Number(val('cafeBudget', 10000)) });
          await sync('Venue added');
        }),
        bumpBid: act(async (venueId, bidCents) => { await api('POST', '/api/partner/bid', { venueId, bidCents }); await sync('Bid updated'); }),
        checkin: act(async (venueId, timeDeltaMs) => { const r = await api('POST', '/api/partner/checkin', { venueId, timeDeltaMs }); await sync(r.isDualAttested ? 'Checked in ($' + (r.cpaChargedCents / 100).toFixed(2) + ')' : 'Bot attempt blocked'); }),
        openMyProfile: act(async () => {
          stopStreams();
          profEditing = false; profEditDraft = null; editAvatarDraft = undefined; editCoverDraft = undefined;
          window.__desiredSurface = 'profile';
          if (state) {
            if (state.profile) viewedProfile = state.profile;
            state.activeSurface = 'profile';
            render();
          }
          api('POST', '/api/navigate', { surfaceId: 'profile' }).catch(() => {});
          viewedProfile = await api('GET', '/api/profile/me');
          if (state) state.activeSurface = 'profile';
          render();
        }),
        openProfile: act(async (handle) => {
          stopStreams();
          const clean = String(handle || '').trim().replace(/^@+/, '');
          if (!clean) return;
          profEditing = false; profEditDraft = null; profTab = 'timeline'; editAvatarDraft = undefined; editCoverDraft = undefined; dirResults = null;
          window.__desiredSurface = 'profile';
          if (state) { state.activeSurface = 'profile'; render(); }
          api('POST', '/api/navigate', { surfaceId: 'profile' }).catch(() => {});
          viewedProfile = await api('GET', '/api/profile/view?handle=' + encodeURIComponent(clean));
          if (state) state.activeSurface = 'profile';
          render();
        }),
        toggleSidebar: () => {
          sidebarExpanded = !sidebarExpanded;
          try { localStorage.setItem('flare_sb_exp', sidebarExpanded ? '1' : '0'); } catch (_e) {}
          const lay = $('flareAppLayout'), sb = $('flareLeftSidebar'), expBtn = $('flareSbExpBtn');
          if (lay && sb) {
            lay.classList.toggle('rail', !sidebarExpanded);
            sb.classList.toggle('collapsed', !sidebarExpanded);
            if (expBtn) {
              expBtn.setAttribute('data-tip', sidebarExpanded ? 'Collapse' : 'Expand menu');
              expBtn.setAttribute('title', sidebarExpanded ? 'Collapse sidebar' : 'Expand sidebar');
            }
          } else {
            render();
          }
        },
        setProfTab: (t) => { profEditing = false; profEditDraft = null; profTab = t; render(); },
        setAboutSec: (sec) => { profAboutSec = sec; render(); },
        openEditSec: (sec) => {
          const curP = viewedProfile || state.profile || {};
          initProfEditDraft(curP);
          profEditSec = sec || 'basic';
          profEditing = true;
          render();
        },
        setEditSec: (sec) => {
          syncProfEditDraft();
          profEditSec = sec;
          render();
        },
        toggleEditProfile: () => {
          profEditing = !profEditing;
          if (profEditing) {
            initProfEditDraft(viewedProfile || state.profile || {});
            profEditSec = 'basic';
          } else {
            profEditDraft = null;
            editAvatarDraft = undefined;
            editCoverDraft = undefined;
          }
          render();
        },
        pickProfileImg: act(async (kind, inputEl) => {
          const file = inputEl && inputEl.files && inputEl.files[0];
          if (!file) return;
          const dataUrl = kind === 'cover'
            ? await resizeImageFile(file, 1200, 420, 0.84)
            : await resizeImageFile(file, 360, 360, 0.86);
          if (profEditing) {
            syncProfEditDraft();
            if (kind === 'cover') editCoverDraft = dataUrl;
            else editAvatarDraft = dataUrl;
            render();
            toast((kind === 'cover' ? 'Cover' : 'Profile') + ' photo ready — click Save', false);
          } else {
            const payload = kind === 'cover' ? { coverPhotoDataUrl: dataUrl } : { avatarDataUrl: dataUrl };
            const r = await api('POST', '/api/profile/update', payload);
            viewedProfile = r.profile;
            await sync((kind === 'cover' ? 'Cover' : 'Profile') + ' photo updated');
          }
        }),
        removeProfileImg: act(async (kind) => {
          if (profEditing) {
            syncProfEditDraft();
            if (kind === 'cover') editCoverDraft = null;
            else editAvatarDraft = null;
            render();
            return;
          }
          const payload = kind === 'cover' ? { coverPhotoDataUrl: null } : { avatarDataUrl: null };
          const r = await api('POST', '/api/profile/update', payload);
          viewedProfile = r.profile;
          await sync((kind === 'cover' ? 'Cover' : 'Profile') + ' photo removed');
        }),
        saveProfile: act(async () => {
          syncProfEditDraft();
          const d = profEditDraft || {};
          const payload = {
            displayName: d.displayName,
            pronouns: d.pronouns,
            headline: d.headline,
            bioStatus: d.bioStatus,
            bio: d.bio,
            jobTitle: d.jobTitle,
            workplace: d.workplace,
            education: d.education,
            highSchool: d.highSchool,
            cityLabel: d.cityLabel,
            hometown: d.hometown,
            gender: d.gender || null,
            relationshipStatus: d.relationshipStatus || null,
            birthday: d.birthday || null,
            languages: d.languages,
            interests: d.interests,
            website: d.website,
            phone: d.phone,
            profileVisibility: d.profileVisibility || 'public',
            showContactInfo: Boolean(d.showContactInfo),
          };
          if (editAvatarDraft !== undefined) payload.avatarDataUrl = editAvatarDraft;
          if (editCoverDraft !== undefined) payload.coverPhotoDataUrl = editCoverDraft;
          const r = await api('POST', '/api/profile/update', payload);
          profEditing = false; profEditDraft = null; editAvatarDraft = undefined; editCoverDraft = undefined;
          viewedProfile = r.profile;
          await sync('Profile saved');
        }),
        searchPeople: act(async () => {
          dirQuery = val('profDirInput').trim();
          const r = await api('GET', '/api/profile/search?q=' + encodeURIComponent(dirQuery));
          dirResults = r.results || [];
          render();
        }),
        clearSearch: () => { dirQuery = ''; dirResults = null; render(); },
        toggleTopSearch: () => {
          topSearchOpen = !topSearchOpen;
          if (!topSearchOpen) { topSearchQuery = ''; topSearchResults = null; }
          render();
          if (topSearchOpen) setTimeout(() => { const el = $('topSearchInput'); if (el) el.focus(); }, 50);
        },
        openTopSearch: () => {
          topSearchOpen = true;
          render();
          setTimeout(() => { const el = $('topSearchInput'); if (el) el.focus(); }, 50);
        },
        closeTopSearch: () => {
          topSearchOpen = false;
          topSearchQuery = '';
          topSearchResults = null;
          render();
        },
        onTopSearchInput: async (q) => {
          topSearchQuery = q;
          if (!q.trim()) {
            topSearchResults = null;
            render();
            const el = $('topSearchInput'); if (el) { el.focus(); el.value = q; }
            return;
          }
          try {
            const r = await api('GET', '/api/profile/search?q=' + encodeURIComponent(q.trim()));
            topSearchResults = r.results || [];
            render();
            const el = $('topSearchInput'); if (el) { el.focus(); el.value = q; }
          } catch (_e) {}
        },
        executeTopSearch: act(async () => {
          const el = $('topSearchInput');
          const q = (el ? el.value : topSearchQuery).trim();
          if (!q) return;
          const r = await api('GET', '/api/profile/search?q=' + encodeURIComponent(q));
          topSearchResults = r.results || [];
          render();
        }),
        selectTopSearchResult: act(async (handle) => {
          topSearchOpen = false;
          topSearchQuery = '';
          topSearchResults = null;
          await window.flareApp.openProfile(handle);
        }),
        setNotifFilter: (f) => { notifFilter = f; render(); },
        markNotifRead: act(async (notificationId) => {
          await api('POST', '/api/notifications/read', { notificationId });
          await sync();
        }),
        markAllNotifsRead: act(async () => {
          await api('POST', '/api/notifications/read', {});
          await sync('All notifications marked read');
        }),
        clearReadNotifs: act(async () => {
          await api('POST', '/api/notifications/clear', {});
          await sync('Cleared read notifications');
        }),
        openNotif: act(async (notificationId, actionKind, targetVal) => {
          api('POST', '/api/notifications/read', { notificationId }).catch(() => {});
          if (actionKind === 'post' && targetVal) {
            window.__focusedCapsuleId = targetVal;
            window.__openCommentsId = targetVal;
            window.__desiredSurface = 'radar';
            if (state) { state.activeSurface = 'radar'; render(); }
            api('POST', '/api/navigate', { surfaceId: 'radar' }).catch(() => {});
            try {
              const res = await api('GET', '/api/posts/' + encodeURIComponent(targetVal) + '/comments');
              window.__commentsCache = window.__commentsCache || {};
              window.__commentsCache[targetVal] = res.comments || [];
              render();
            } catch {}
          } else if (actionKind === 'pod' && targetVal) {
            window.__desiredSurface = 'pod-room';
            if (state) { state.activeSurface = 'pod-room'; render(); }
            await api('POST', '/api/pod/join', { podId: targetVal });
            await sync('Joined Live Voice Pod');
          } else if (actionKind === 'profile' && targetVal) {
            await window.flareApp.openProfile(targetVal);
          } else {
            const dest = targetVal || 'radar';
            window.__desiredSurface = dest;
            if (state) { state.activeSurface = dest; render(); }
            await api('POST', '/api/navigate', { surfaceId: dest });
            await sync();
          }
        }),
        setTalkTab: (tab) => { talkTab = tab === 'KNOCKS' ? 'KNOCKS' : 'CIRCLE'; render(); },
        selectTalkThread: act(async (tid) => {
          talkThreadId = tid;
          talkReplyTo = null;
          talkEditingMsg = null;
          await api('POST', '/api/talks/read', { threadId: tid });
          await sync();
        }),
        closeTalkThread: () => {
          talkThreadId = null;
          talkReplyTo = null;
          talkEditingMsg = null;
          render();
        },
        startTalkWith: act(async (peerHandleOrUserId) => {
          const r = await api('POST', '/api/talks/open', { peerHandleOrUserId, navigate: true });
          talkThreadId = r.threadId;
          talkTab = 'CIRCLE';
          talkNewSearchResults = null;
          talkFilterQuery = '';
          await sync();
          setTimeout(() => { const el = $('talkMsgInput'); if (el) el.focus(); }, 40);
        }),
        onTalkFilter: async (q) => {
          talkFilterQuery = q;
          const trimmed = (q || '').trim();
          if (!trimmed) {
            talkNewSearchResults = null;
            render();
            return;
          }
          render();
          try {
            const r = await api('GET', '/api/profile/search?q=' + encodeURIComponent(trimmed));
            const meId = state.session ? state.session.userId : '';
            talkNewSearchResults = (r.results || []).filter((u) => u.userId !== meId);
            render();
          } catch (_e) {}
        },
        clearTalkMemberSearch: () => { talkFilterQuery = ''; talkNewSearchResults = null; render(); },
        onTalkTyping: (v) => {
          talkDraft = v;
          if (!talkThreadId || !v.trim()) return;
          const now = Date.now();
          if (now - talkLastTypingSentMs > 2200) {
            talkLastTypingSentMs = now;
            api('POST', '/api/talks/typing', { threadId: talkThreadId, isTyping: true }).catch(() => {});
          }
          if (talkTypingTimer) clearTimeout(talkTypingTimer);
          talkTypingTimer = setTimeout(() => {
            if (talkThreadId) api('POST', '/api/talks/typing', { threadId: talkThreadId, isTyping: false }).catch(() => {});
          }, 3400);
        },
        sendTalkText: act(async () => {
          if (!talkThreadId) return;
          const el = $('talkMsgInput');
          const text = (el ? el.value : talkDraft).trim();
          if (!text) return;
          if (talkEditingMsg) {
            const mid = talkEditingMsg.messageId;
            talkEditingMsg = null;
            talkDraft = '';
            if (el) el.value = '';
            await api('POST', '/api/talks/edit', { messageId: mid, text });
            await sync();
            return;
          }
          const clientMsgId = 'cm_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
          const replyId = talkReplyTo ? talkReplyTo.messageId : null;
          talkDraft = '';
          talkReplyTo = null;
          if (el) el.value = '';
          if (state.talks && Array.isArray(state.talks.activeMessages)) {
            state.talks.activeMessages.push({
              messageId: 'opt_' + clientMsgId,
              threadId: talkThreadId,
              seq: 999999,
              clientMsgId,
              senderUserId: state.session.userId,
              isMine: true,
              kind: 'TEXT',
              text,
              audioDataUrl: null,
              audioDurationSec: 0,
              mediaDataUrl: null,
              replyToMessageId: replyId,
              replyPreviewText: null,
              replySenderName: null,
              deliveryState: 'SENDING',
              createdAtUnixMs: Date.now(),
              timeLabel: 'Now',
              deliveredAtUnixMs: null,
              readAtUnixMs: null,
              isEdited: false,
              isUnsent: false,
              integrityVerified: true,
              reactions: [],
            });
            render();
          }
          await api('POST', '/api/talks/send', {
            threadId: talkThreadId,
            clientMsgId,
            kind: 'TEXT',
            text,
            replyToMessageId: replyId,
          });
          await sync();
        }),
        toggleTalkVoice: () => {
          stopStreams();
          talkVoiceOpen = !talkVoiceOpen;
          if (!talkVoiceOpen) { talkRecUrl = null; talkRecDur = 0; }
          render();
        },
        closeTalkVoice: () => {
          stopStreams();
          talkVoiceOpen = false;
          talkRecUrl = null;
          talkRecDur = 0;
          render();
        },
        startTalkVoice: act(async () => {
          stopStreams();
          micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          const chunks = [], mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
          mediaRecorder = mime ? new MediaRecorder(micStream, { mimeType: mime }) : new MediaRecorder(micStream);
          talkRecSec = 0; talkRecUrl = null; talkIsRec = true;
          mediaRecorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
          mediaRecorder.onstop = () => {
            const dur = Math.max(1, Math.min(15, talkRecSec || 1));
            const fr = new FileReader();
            fr.onloadend = () => {
              talkRecUrl = String(fr.result || ''); talkRecDur = dur; talkIsRec = false;
              if (micStream) { micStream.getTracks().forEach((t) => t.stop()); micStream = null; }
              render();
            };
            fr.readAsDataURL(new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' }));
          };
          mediaRecorder.start(250); render();
          talkRecTimer = setInterval(() => { talkRecSec += 1; if (talkRecSec >= 30) window.flareApp.stopTalkVoice(); else render(); }, 1000);
        }),
        stopTalkVoice: () => {
          if (talkRecTimer) { clearInterval(talkRecTimer); talkRecTimer = null; }
          if (mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop();
        },
        sendTalkVoice: act(async () => {
          if (!talkThreadId || !talkRecUrl) return;
          const audioUrl = talkRecUrl, dur = talkRecDur;
          talkRecUrl = null; talkRecDur = 0; talkVoiceOpen = false;
          await api('POST', '/api/talks/send', {
            threadId: talkThreadId,
            clientMsgId: 'cm_v_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7),
            kind: 'VOICE',
            text: '',
            audioDataUrl: audioUrl,
            audioDurationSec: dur,
            replyToMessageId: talkReplyTo ? talkReplyTo.messageId : null,
          });
          talkReplyTo = null;
          await sync();
        }),
        pickTalkPhoto: act(async (inputEl) => {
          const f = inputEl && inputEl.files && inputEl.files[0];
          if (!f || !talkThreadId) return;
          const compressed = await resizeImageFile(f, 960, 960, 0.82);
          inputEl.value = '';
          await api('POST', '/api/talks/send', {
            threadId: talkThreadId,
            clientMsgId: 'cm_p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7),
            kind: 'PHOTO',
            text: talkDraft.trim(),
            mediaDataUrl: compressed,
            replyToMessageId: talkReplyTo ? talkReplyTo.messageId : null,
          });
          talkDraft = '';
          talkReplyTo = null;
          await sync();
        }),
        playTalkVoice: (mid) => {
          if (playingId === mid && activeAudio) { activeAudio.pause(); activeAudio = null; playingId = null; render(); return; }
          if (activeAudio) activeAudio.pause();
          const msgs = (state.talks && state.talks.activeMessages) || [];
          const found = msgs.find((m) => m.messageId === mid);
          if (!found || !found.audioDataUrl) return toast('Voice note unavailable', true);
          activeAudio = new Audio(found.audioDataUrl); playingId = mid; render();
          activeAudio.onended = () => { playingId = null; activeAudio = null; render(); };
          activeAudio.play().catch((e) => { playingId = null; activeAudio = null; toast(e.message, true); render(); });
        },
        setTalkReply: (mid) => {
          const msgs = (state.talks && state.talks.activeMessages) || [];
          const found = msgs.find((m) => m.messageId === mid);
          if (!found) return;
          talkEditingMsg = null;
          talkReplyTo = { messageId: found.messageId, preview: found.text || (found.kind === 'VOICE' ? 'Voice note' : 'Photo') };
          render();
          setTimeout(() => { const el = $('talkMsgInput'); if (el) el.focus(); }, 30);
        },
        startTalkEdit: (mid) => {
          const msgs = (state.talks && state.talks.activeMessages) || [];
          const found = msgs.find((m) => m.messageId === mid);
          if (!found || !found.isMine || found.kind !== 'TEXT') return;
          talkReplyTo = null;
          talkEditingMsg = { messageId: found.messageId };
          talkDraft = found.text || '';
          render();
          setTimeout(() => { const el = $('talkMsgInput'); if (el) { el.focus(); el.value = talkDraft; } }, 30);
        },
        cancelTalkMeta: () => {
          if (talkEditingMsg) talkDraft = '';
          talkReplyTo = null;
          talkEditingMsg = null;
          render();
        },
        reactTalk: act(async (messageId, reactionCode) => {
          await api('POST', '/api/talks/react', { messageId, reactionCode });
          await sync();
        }),
        unsendTalk: act(async (messageId) => {
          await api('POST', '/api/talks/unsend', { messageId });
          await sync('Message unsent');
        }),
        respondKnock: act(async (threadId, action) => {
          await api('POST', '/api/talks/knock', { threadId, action });
          if (action === 'ACCEPT') talkTab = 'CIRCLE';
          else if (action === 'DECLINE') talkThreadId = null;
          await sync(action === 'ACCEPT' ? 'Knock accepted! Moved to Circle.' : action === 'BLOCK' ? 'Conversation blocked' : 'Knock declined');
        }),
        unblockTalk: act(async (threadId) => {
          await api('POST', '/api/talks/unblock', { threadId });
          await sync('Conversation unblocked');
        }),
        pinTalk: act(async (threadId) => {
          const r = await api('POST', '/api/talks/pin', { threadId });
          await sync(r.isPinned ? 'Pinned to top of Circle' : 'Unpinned');
        }),
      };

      // Native iPhone / Android Virtual Keyboard & Hardware Back-Gesture Adapter + PWA Service Worker
      if (window.visualViewport) {
        const syncVvh = () => {
          document.documentElement.style.setProperty('--vvh', Math.round(window.visualViewport.height) + 'px');
        };
        window.visualViewport.addEventListener('resize', syncVvh);
        syncVvh();
      }
      window.addEventListener('popstate', () => {
        if (logoutConfirmOpen) { logoutConfirmOpen = false; render(); return; }
        if (topSearchOpen) { topSearchOpen = false; topSearchQuery = ''; topSearchResults = null; render(); return; }
        if (state && state.activeSurface === 'talks' && talkThreadId && window.innerWidth <= 760) {
          talkThreadId = null; render(); return;
        }
        if (state && state.authenticated && state.activeSurface && state.activeSurface !== 'radar') {
          window.flareApp.nav('radar');
        }
      });
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      }

      if (!authToken) {
        render();
      } else if (state.authenticated && state.session) {
        render();
        sync().catch(() => {
          authToken = '';
          try {
            sessionStorage.removeItem('flare_auth_token');
            sessionStorage.removeItem('flare_cached_state');
          } catch (_e) {}
          state = { authenticated: false, theme: state.theme || 'day', session: null };
          render();
        });
      } else {
        const bootMount = $('shellMount');
        if (bootMount) {
          bootMount.innerHTML = '<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;"><div class="brand-logo" style="width:44px;height:44px;">' + IC.mark + '</div></div>';
        }
        sync().catch(() => {
          authToken = '';
          try {
            sessionStorage.removeItem('flare_auth_token');
            sessionStorage.removeItem('flare_cached_state');
          } catch (_e) {}
          state = { authenticated: false, theme: state.theme || 'day', session: null };
          render();
        });
      }
      setInterval(() => {
        if (!authToken || !state.authenticated || isRec || camOpen || playingId || profEditing || dirResults !== null) return;
        const tag = document.activeElement ? document.activeElement.tagName : '';
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') sync(null, true).catch(() => {});
      }, 3500);
    })();
  </script>
</body>
</html>`;
}

// ── Clean Zero-Mock In-Memory Fallback (Used ONLY when unit tests pass `disablePostgres: true`) ──

interface MemUser {
  userId: string;
  handle: string;
  displayName: string;
  pwSalt: string;
  pwHash: string;
  bioStatus: string;
  cityLabel: string;
  lat: number;
  lng: number;
  campusDomain: string | null;
  masterDek: string;
  createdAtMs: number;
  profile: UserProfileDetails;
}

const MEM_ALLOWED_GENDERS = new Set(['male', 'female', 'non-binary', 'other', 'prefer-not-to-say']);
const MEM_ALLOWED_REL = new Set([
  'single',
  'in-a-relationship',
  'engaged',
  'married',
  'complicated',
  'prefer-not-to-say',
]);

function createEmptyMemProfile(initialBio = ''): UserProfileDetails {
  return {
    avatarDataUrl: null,
    coverPhotoDataUrl: null,
    headline: '',
    bio: initialBio,
    gender: null,
    pronouns: '',
    birthday: null,
    relationshipStatus: null,
    workplace: '',
    jobTitle: '',
    education: '',
    highSchool: '',
    hometown: '',
    website: '',
    phone: '',
    languages: '',
    interests: '',
    profileVisibility: 'public',
    showContactInfo: false,
  };
}

class ZeroMockMemoryBackend {
  public usersByHandle = new Map<string, MemUser>();
  public usersById = new Map<string, MemUser>();
  public sessions = new Map<string, { token: string; userId: string; theme: ThemeMode; activeSurface: ConsumerSurfaceId; campusRingActive: boolean; curiosityUnlocked: boolean; activePodId: string | null }>();
  public capsules: Array<Record<string, unknown>> = [];
  public pods = new Map<string, { podId: string; title: string; hostUserId: string; quorumLocked: boolean; expiresAtMs: number; lastHex: string; members: string[]; messages: Array<{ messageId: string; senderUserId: string; senderName: string; text: string; sentAtLabel: string }>; ballots: Set<string> }>();
  public musicChecks = new Map<string, { userId: string; displayName: string; trackTitle: string; isrc: string; offsetSec: number }>();
  public showdown: { showdownId: string; metroCode: string; promptText: string; choiceALabel: string; choiceBLabel: string; votesA: number; votesB: number; votesByUser: Map<string, 'A' | 'B'> } | null = null;
  public passes = new Map<string, { passId: string; passTokenHash: string; targetPodId: string; expiresAtUnixMs: number; redeemed: boolean }>();
  public vault: Array<{ memoryId: string; userId: string; peerDisplayName: string; memoryKind: string; venueName: string; spatialCellId: string; sealed: ReturnType<typeof sealConstellationMemory>; isShredded: boolean; createdLabel: string }> = [];
  public orbits = new Map<string, { userAId: string; userBId: string; tier: 'INNER' | 'OUTER'; collisions: number; nomA: boolean; nomB: boolean }>();
  public beacons = new Map<string, Record<string, unknown>>();
  public venues = new Map<string, { venueId: string; orgId: string; ownerUserId: string; venueName: string; metroCode: string; category: string; addressLine: string; perkSummary: string; spatialCellId: string; cpaBidCents: number; dailyBudgetCents: number; dailySpentCents: number; totalCheckins: number; fraudBlockedCount: number }>();
  public notifications: Array<{
    notificationId: string;
    recipientUserId: string;
    actorUserId: string | null;
    kind: NotificationKind;
    title: string;
    body: string;
    targetSurface: ConsumerSurfaceId;
    targetPodId: string | null;
    isRead: boolean;
    createdAtUnixMs: number;
  }> = [];
  public dmThreadsByPair = new Map<string, string>();
  public dmThreadsById = new Map<string, {
    threadId: string;
    lowId: string;
    highId: string;
    initiatorUserId: string;
    status: DmThreadStatus;
    blockedByUserId: string | null;
    knockMessageCount: number;
    lastSeq: number;
    lastMessageId: string | null;
    lastSenderId: string | null;
    lastMessageKind: DmMessageKind | null;
    lastMessagePreview: string;
    lastMessageAtMs: number;
    participants: Map<string, {
      folder: DmInboxFolder;
      lastDeliveredSeq: number;
      lastReadSeq: number;
      unreadCount: number;
      isPinned: boolean;
      isMuted: boolean;
      typingUntilMs: number;
    }>;
  }>();
  public dmMessagesByThread = new Map<string, Array<{
    messageId: string;
    threadId: string;
    seq: number;
    clientMsgId: string;
    senderUserId: string;
    kind: DmMessageKind;
    cipherPayloadB64: string | null;
    cipherIvHex: string | null;
    cipherTagHex: string | null;
    integritySha256: string;
    audioDataUrl: string | null;
    audioDurationSec: number;
    mediaDataUrl: string | null;
    replyToMessageId: string | null;
    replyPreviewText: string | null;
    replySenderName: string | null;
    createdAtMs: number;
    deliveredAtMs: number | null;
    readAtMs: number | null;
    editedAtMs: number | null;
    unsentAtMs: number | null;
    reactions: Map<string, DmReactionCode>;
  }>>();
  public dmMessagesById = new Map<string, { threadId: string; seq: number }>();
}

function readJsonBody(req: IncomingMessage, maxBytes = 16 * 1024 * 1024): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) { reject(new Error('This upload is too large. Please keep it under 6 MB.')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch (err) { reject(err); }
    });
    req.on('error', reject);
  });
}

let cachedLkClientJs: string | null = null;
function mintLiveKitJwt(userId: string, displayName: string, roomName: string): { configured: boolean; url: string; token: string; room: string; identity: string; displayName: string } {
  const url = (process.env['LIVEKIT_URL'] ?? process.env['LIVEKIT_WS_URL'] ?? '').trim();
  const apiKey = (process.env['LIVEKIT_API_KEY'] ?? '').trim();
  const apiSecret = (process.env['LIVEKIT_API_SECRET'] ?? '').trim();
  if (!url || !apiKey || !apiSecret) {
    return { configured: false, url: '', token: '', room: roomName, identity: userId, displayName };
  }
  const b64u = (obj: unknown) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const header = b64u({ alg: 'HS256', typ: 'JWT' });
  const payload = b64u({
    iss: apiKey,
    sub: userId,
    name: displayName,
    iat: now,
    nbf: now - 5,
    exp: now + 3600,
    video: {
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    },
  });
  const sig = createHmac('sha256', apiSecret).update(`${header}.${payload}`).digest('base64url');
  return { configured: true, url, token: `${header}.${payload}.${sig}`, room: roomName, identity: userId, displayName };
}

export const WEB_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'content-security-policy':
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' https://res.cloudinary.com data: blob:; media-src 'self' https://res.cloudinary.com data: blob:; connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://api.cloudinary.com https://*.livekit.cloud ws: wss:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'x-xss-protection': '1; mode=block',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(), screen-wake-lock=(self)',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
  'server': 'Flare-Kernel/2.0 (Sovereign)',
};

interface WebRateBucket {
  count: number;
  resetAt: number;
}
const webRateBuckets = new Map<string, WebRateBucket>();

function checkWebRateLimit(ip: string, limit = 400, windowMs = 60000): { ok: boolean; remaining: number; resetSec: number } {
  const now = Date.now();
  const b = webRateBuckets.get(ip);
  if (!b || now > b.resetAt) {
    webRateBuckets.set(ip, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: limit - 1, resetSec: Math.ceil(windowMs / 1000) };
  }
  b.count += 1;
  const resetSec = Math.max(1, Math.ceil((b.resetAt - now) / 1000));
  return { ok: b.count <= limit, remaining: Math.max(0, limit - b.count), resetSec };
}

let cachedDashboardHtml: string | null = null;
let cachedDashboardEtag: string | null = null;
let cachedTheme: string | null = null;

const sendJson = (res: ServerResponse, code: number, data: unknown, extraHeaders?: Record<string, string>): void => {
  for (const [k, v] of Object.entries(WEB_SECURITY_HEADERS)) {
    res.setHeader(k, v);
  }
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store, no-cache, must-revalidate');
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v);
    }
  }
  res.writeHead(code);
  res.end(JSON.stringify(data));
};

function extractBearerToken(req: IncomingMessage): string | null {
  const auth = req.headers['authorization'];
  if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim() || null;
  const xTok = req.headers['x-flare-token'];
  return typeof xTok === 'string' && xTok.trim() ? xTok.trim() : null;
}

const INTERNAL_CODE_MAP: Readonly<Record<string, string>> = {
  AUTH_REQUIRED: 'Please sign in to continue.',
  DATABASE_UNAVAILABLE: 'Service is temporarily unavailable. Please try again in a moment.',
  EMPTY_POD_MESSAGE: 'Write a message before sending.',
  SELF_RESONATE_FORBIDDEN: 'Select another member in the pod to Spark.',
  DUNBAR_ORBIT_CAP_EXCEEDED: 'Your Close Circle has reached its maximum limit.',
  MEMORY_CAPSULE_NOT_FOUND: 'This memory could not be found.',
  CRYPTO_SHREDDED_UNRECOVERABLE: 'This memory was permanently deleted.',
  FORBIDDEN_TENANT_ACCESS: 'Only the venue owner can update this bid.',
};

export function toHumanErrorMessage(err: unknown): string {
  if (!err) return 'Something went wrong. Please try again.';
  if (err instanceof SyntaxError) {
    return 'We could not process that request. Please refresh and try again.';
  }
  const pgCode = typeof (err as { code?: unknown })?.code === 'string' ? String((err as { code: string }).code) : '';
  if (pgCode === '23505') return 'That username or item is already taken. Please try another.';
  if (pgCode === '23503') return 'That item is no longer available. Please refresh and try again.';
  if (pgCode === '23514') return 'Please check the details you entered and try again.';
  if (pgCode === '22001') return 'One of your entries is too long. Please shorten it and try again.';
  if (pgCode === '22P02') return 'Some of the information entered is not valid. Please check and try again.';
  if (/^[0-9A-Z]{5}$/.test(pgCode)) {
    return 'Could not save your changes right now. Please try again in a moment.';
  }
  if (pgCode === 'ECONNREFUSED' || pgCode === 'ETIMEDOUT' || pgCode === 'ECONNRESET' || pgCode === 'ENOTFOUND') {
    return 'Service is temporarily unavailable. Please try again in a moment.';
  }

  const raw = err instanceof Error ? err.message : String(err);
  const trimmed = raw.trim();
  if (!trimmed) return 'Something went wrong. Please try again.';
  if (INTERNAL_CODE_MAP[trimmed]) return INTERNAL_CODE_MAP[trimmed]!;

  const stripped = trimmed.replace(/^[A-Z][A-Z0-9_]{2,}:\s*/, '').trim();
  if (!stripped || /^[A-Z][A-Z0-9_]{2,}$/.test(stripped)) {
    return INTERNAL_CODE_MAP[stripped] ?? 'Something went wrong. Please try again.';
  }

  if (
    /\b(relation|column|constraint|syntax error|violates|operator does not exist|null value in column|duplicate key|foreign key|typeerror|referenceerror|rangeerror|cannot read propert|is not a function|unexpected token|at position \d+|econnrefused|etimedout|connection terminated|timeout expired|select |insert into|update |delete from)\b/i.test(
      stripped,
    )
  ) {
    return 'Could not save your changes right now. Please try again.';
  }

  return stripped;
}

export function createFlareWebServer(
  initialTheme: ThemeMode = 'day',
  options?: { databaseUrl?: string; disablePostgres?: boolean },
): { readonly server: Server; readonly router: FlareWebRouter; readonly db: WebPostgresPersistence } {
  const router = new FlareWebRouter(initialTheme);
  const skipPg = options?.disablePostgres === true || (process.env['NODE_ENV'] === 'test' && !process.env['FORCE_PG_WEB_TEST']);
  const db = new WebPostgresPersistence(skipPg ? 'postgres://invalid:invalid@127.0.0.1:1/disabled' : options?.databaseUrl);
  const mem = new ZeroMockMemoryBackend();
  const sseClientsByUser = new Map<string, Set<ServerResponse>>();
  const sseHeartbeats = new Set<ReturnType<typeof setInterval>>();

  function registerSseClient(userId: string, res: ServerResponse): void {
    let set = sseClientsByUser.get(userId);
    if (!set) {
      set = new Set<ServerResponse>();
      sseClientsByUser.set(userId, set);
    }
    set.add(res);
    const hb = setInterval(() => {
      try {
        res.write(`data: ${JSON.stringify({ type: 'ping', ts: Date.now() })}\n\n`);
      } catch {
        clearInterval(hb);
        sseHeartbeats.delete(hb);
      }
    }, 20000);
    if (typeof hb.unref === 'function') hb.unref();
    sseHeartbeats.add(hb);
    res.on('close', () => {
      clearInterval(hb);
      sseHeartbeats.delete(hb);
      const cur = sseClientsByUser.get(userId);
      if (cur) {
        cur.delete(res);
        if (cur.size === 0) sseClientsByUser.delete(userId);
      }
    });
  }

  function pushSseEvent(targetUserId: string | null | undefined, eventPayload: Record<string, unknown>): void {
    if (!targetUserId) return;
    const clients = sseClientsByUser.get(targetUserId);
    if (!clients || clients.size === 0) return;
    const frame = `data: ${JSON.stringify(eventPayload)}\n\n`;
    for (const client of clients) {
      try {
        client.write(frame);
      } catch {
        clients.delete(client);
      }
    }
  }

  function closeAllSseClients(): void {
    for (const hb of sseHeartbeats) clearInterval(hb);
    sseHeartbeats.clear();
    for (const set of sseClientsByUser.values()) {
      for (const r of set) {
        try { r.end(); } catch { /* ignore */ }
      }
    }
    sseClientsByUser.clear();
  }

  function resolveMemPeer(peerHandleOrUserId: string): MemUser {
    const cleaned = peerHandleOrUserId.trim().replace(/^@+/, '');
    if (!cleaned) throw new Error('Select a valid person to message.');
    const byId = mem.usersById.get(cleaned);
    if (byId) return byId;
    const byHandle = mem.usersByHandle.get(cleaned.toLowerCase());
    if (!byHandle) throw new Error('Member not found.');
    return byHandle;
  }

  function memCheckOrbitTier(userAId: string, userBId: string): 'INNER' | 'OUTER' | 'NONE' {
    const [low, high] = canonicalUserPair(userAId, userBId);
    const edge = mem.orbits.get(`${low}:${high}`);
    return edge ? edge.tier : 'NONE';
  }

  function memOpenOrEnsureTalkThread(
    caller: MemUser,
    peerHandleOrUserId: string,
  ): { readonly threadId: string; readonly peerUserId: string; readonly status: DmThreadStatus } {
    const peer = resolveMemPeer(peerHandleOrUserId);
    if (peer.userId === caller.userId) {
      throw new Error('Choose another member to start a Talk.');
    }
    const [lowId, highId] = canonicalUserPair(caller.userId, peer.userId);
    const pairKey = `${lowId}:${highId}`;
    const isCircle = memCheckOrbitTier(caller.userId, peer.userId) !== 'NONE';

    const existingId = mem.dmThreadsByPair.get(pairKey);
    if (existingId) {
      const existing = mem.dmThreadsById.get(existingId)!;
      if (isCircle && existing.status === 'KNOCK_PENDING') {
        existing.status = 'CIRCLE_ACTIVE';
        for (const p of existing.participants.values()) p.folder = 'CIRCLE';
      }
      return { threadId: existing.threadId, peerUserId: peer.userId, status: existing.status };
    }

    const threadId = `tlk_${randomBytes(7).toString('hex')}`;
    const initialStatus: DmThreadStatus = isCircle ? 'CIRCLE_ACTIVE' : 'KNOCK_PENDING';
    const participants = new Map<string, {
      folder: DmInboxFolder;
      lastDeliveredSeq: number;
      lastReadSeq: number;
      unreadCount: number;
      isPinned: boolean;
      isMuted: boolean;
      typingUntilMs: number;
    }>();
    participants.set(caller.userId, {
      folder: 'CIRCLE',
      lastDeliveredSeq: 0,
      lastReadSeq: 0,
      unreadCount: 0,
      isPinned: false,
      isMuted: false,
      typingUntilMs: 0,
    });
    participants.set(peer.userId, {
      folder: isCircle ? 'CIRCLE' : 'KNOCKS',
      lastDeliveredSeq: 0,
      lastReadSeq: 0,
      unreadCount: 0,
      isPinned: false,
      isMuted: false,
      typingUntilMs: 0,
    });

    mem.dmThreadsByPair.set(pairKey, threadId);
    mem.dmThreadsById.set(threadId, {
      threadId,
      lowId,
      highId,
      initiatorUserId: caller.userId,
      status: initialStatus,
      blockedByUserId: null,
      knockMessageCount: 0,
      lastSeq: 0,
      lastMessageId: null,
      lastSenderId: null,
      lastMessageKind: null,
      lastMessagePreview: '',
      lastMessageAtMs: Date.now(),
      participants,
    });
    mem.dmMessagesByThread.set(threadId, []);
    return { threadId, peerUserId: peer.userId, status: initialStatus };
  }

  function memSendTalkMessage(
    caller: MemUser,
    body: Record<string, unknown>,
  ): { readonly threadId: string; readonly peerUserId: string; readonly messageId: string; readonly seq: number } {
    let threadId = String(body['threadId'] ?? '').trim();
    if (!threadId && body['peerHandleOrUserId']) {
      threadId = memOpenOrEnsureTalkThread(caller, String(body['peerHandleOrUserId'])).threadId;
    }
    const thread = mem.dmThreadsById.get(threadId);
    if (!thread) throw new Error('Conversation could not be found.');
    if (caller.userId !== thread.lowId && caller.userId !== thread.highId) {
      throw new Error('You do not have access to this conversation.');
    }
    const peerUserId = caller.userId === thread.lowId ? thread.highId : thread.lowId;

    const kind: DmMessageKind =
      body['kind'] === 'VOICE' ? 'VOICE' : body['kind'] === 'PHOTO' ? 'PHOTO' : 'TEXT';
    const cleanText = String(body['text'] ?? '').trim().slice(0, 2000);
    const audioDataUrl = typeof body['audioDataUrl'] === 'string' && body['audioDataUrl'] ? body['audioDataUrl'] : null;
    const audioDurationSec = Math.max(0, Math.min(30, Number(body['audioDurationSec'] ?? 0)));
    const mediaDataUrl = typeof body['mediaDataUrl'] === 'string' && body['mediaDataUrl'] ? body['mediaDataUrl'] : null;

    if (kind === 'VOICE' && (!audioDataUrl || !audioDataUrl.startsWith('data:audio/'))) {
      throw new Error('Record a voice message before sending.');
    }
    if (kind === 'PHOTO') {
      validateProfileImageDataUrl(mediaDataUrl, 'photo', 4_500_000);
      if (!mediaDataUrl) throw new Error('Select a photo before sending.');
    }
    if (kind === 'TEXT' && !cleanText) {
      throw new Error('Write a message before sending.');
    }

    const clientMsgId = String(body['clientMsgId'] ?? '').trim().slice(0, 80) || `c_${randomBytes(8).toString('hex')}`;
    const list = mem.dmMessagesByThread.get(threadId) ?? [];
    const existingDup = list.find((m) => m.senderUserId === caller.userId && m.clientMsgId === clientMsgId);
    if (existingDup) {
      return { threadId, peerUserId, messageId: existingDup.messageId, seq: existingDup.seq };
    }

    if (thread.status === 'BLOCKED') {
      throw new Error('Messages cannot be sent in this blocked conversation.');
    }
    if (thread.status === 'DECLINED' && thread.initiatorUserId === caller.userId) {
      throw new Error('This Knock was declined.');
    }

    const isCircle = memCheckOrbitTier(caller.userId, peerUserId) !== 'NONE';
    let shouldNotifyKnock = false;
    if (thread.status === 'KNOCK_PENDING') {
      if (isCircle || thread.initiatorUserId !== caller.userId) {
        thread.status = 'CIRCLE_ACTIVE';
        for (const p of thread.participants.values()) p.folder = 'CIRCLE';
      } else {
        if (thread.knockMessageCount >= KNOCK_MAX_INTRO_MESSAGES) {
          throw new Error('Wait for them to accept your Knock before sending more messages.');
        }
        if (thread.knockMessageCount === 0) shouldNotifyKnock = true;
        thread.knockMessageCount += 1;
      }
    } else if (thread.status === 'DECLINED' && thread.initiatorUserId !== caller.userId) {
      thread.status = 'CIRCLE_ACTIVE';
      for (const p of thread.participants.values()) p.folder = 'CIRCLE';
    }

    let replyToMessageId: string | null = null;
    let replyPreviewText: string | null = null;
    let replySenderName: string | null = null;
    if (typeof body['replyToMessageId'] === 'string' && body['replyToMessageId']) {
      const targetMsg = list.find((m) => m.messageId === body['replyToMessageId'] && !m.unsentAtMs);
      if (targetMsg) {
        replyToMessageId = targetMsg.messageId;
        const repAuthor = mem.usersById.get(targetMsg.senderUserId);
        replySenderName = repAuthor?.displayName ?? 'Member';
        const openedRep = openTalkTextEnvelope(
          WEB_KMS_MASTER_KEY,
          threadId,
          targetMsg.seq,
          targetMsg.cipherPayloadB64,
          targetMsg.cipherIvHex,
          targetMsg.cipherTagHex,
          '',
        );
        replyPreviewText = buildTalkMessagePreview(targetMsg.kind, openedRep.text, targetMsg.audioDurationSec);
      }
    }

    const seq = thread.lastSeq + 1;
    const messageId = `dm_${randomBytes(7).toString('hex')}`;
    const sealed = sealTalkTextEnvelope(WEB_KMS_MASTER_KEY, threadId, seq, cleanText);
    const integritySha256 = computeMessageIntegrityHash(
      threadId,
      seq,
      caller.userId,
      kind,
      cleanText,
      Boolean(audioDataUrl),
      Boolean(mediaDataUrl),
    );
    const now = Date.now();
    const peerHasLiveSse = (sseClientsByUser.get(peerUserId)?.size ?? 0) > 0;

    list.push({
      messageId,
      threadId,
      seq,
      clientMsgId,
      senderUserId: caller.userId,
      kind,
      cipherPayloadB64: sealed.cipherPayloadB64,
      cipherIvHex: sealed.cipherIvHex,
      cipherTagHex: sealed.cipherTagHex,
      integritySha256,
      audioDataUrl,
      audioDurationSec,
      mediaDataUrl,
      replyToMessageId,
      replyPreviewText,
      replySenderName,
      createdAtMs: now,
      deliveredAtMs: peerHasLiveSse ? now : null,
      readAtMs: null,
      editedAtMs: null,
      unsentAtMs: null,
      reactions: new Map(),
    });
    mem.dmMessagesByThread.set(threadId, list);
    mem.dmMessagesById.set(messageId, { threadId, seq });

    thread.lastSeq = seq;
    thread.lastMessageId = messageId;
    thread.lastSenderId = caller.userId;
    thread.lastMessageKind = kind;
    thread.lastMessagePreview = buildTalkMessagePreview(kind, cleanText, audioDurationSec);
    thread.lastMessageAtMs = now;

    const myPart = thread.participants.get(caller.userId)!;
    myPart.lastDeliveredSeq = seq;
    myPart.lastReadSeq = seq;
    myPart.typingUntilMs = 0;

    const peerPart = thread.participants.get(peerUserId)!;
    if (peerPart.folder === 'ARCHIVED') {
      peerPart.folder = thread.status === 'KNOCK_PENDING' ? 'KNOCKS' : 'CIRCLE';
    }
    peerPart.unreadCount += 1;
    if (peerHasLiveSse) peerPart.lastDeliveredSeq = seq;

    if (shouldNotifyKnock) {
      pushMemNotification({
        recipientUserId: peerUserId,
        actorUserId: caller.userId,
        kind: 'dm_knock',
        title: 'New Knock received',
        body: `${caller.displayName} (@${caller.handle}) sent you a Knock in Talks.`,
        targetSurface: 'talks',
      });
    }

    return { threadId, peerUserId, messageId, seq };
  }

  function memAckTalkDelivered(recipientUserId: string, specificThreadId?: string): Array<{ threadId: string; senderUserId: string }> {
    const now = Date.now();
    const out: Array<{ threadId: string; senderUserId: string }> = [];
    for (const thread of mem.dmThreadsById.values()) {
      if (recipientUserId !== thread.lowId && recipientUserId !== thread.highId) continue;
      if (specificThreadId && thread.threadId !== specificThreadId) continue;
      const msgs = mem.dmMessagesByThread.get(thread.threadId) ?? [];
      let changed = false;
      let senderId = '';
      for (const m of msgs) {
        if (m.senderUserId !== recipientUserId && m.deliveredAtMs === null) {
          m.deliveredAtMs = now;
          senderId = m.senderUserId;
          changed = true;
        }
      }
      const myPart = thread.participants.get(recipientUserId);
      if (myPart && myPart.lastDeliveredSeq < thread.lastSeq) {
        myPart.lastDeliveredSeq = thread.lastSeq;
      }
      if (changed && senderId) out.push({ threadId: thread.threadId, senderUserId: senderId });
    }
    return out;
  }

  function memMarkTalkRead(callerUserId: string, threadId: string): { threadId: string; peerUserId: string | null; readSeq: number } {
    const thread = mem.dmThreadsById.get(threadId);
    if (!thread) return { threadId, peerUserId: null, readSeq: 0 };
    if (callerUserId !== thread.lowId && callerUserId !== thread.highId) {
      throw new Error('You do not have access to this conversation.');
    }
    const peerUserId = callerUserId === thread.lowId ? thread.highId : thread.lowId;
    const now = Date.now();
    const msgs = mem.dmMessagesByThread.get(threadId) ?? [];
    for (const m of msgs) {
      if (m.senderUserId !== callerUserId) {
        if (m.deliveredAtMs === null) m.deliveredAtMs = now;
        if (m.readAtMs === null) m.readAtMs = now;
      }
    }
    const myPart = thread.participants.get(callerUserId)!;
    myPart.lastDeliveredSeq = Math.max(myPart.lastDeliveredSeq, thread.lastSeq);
    myPart.lastReadSeq = Math.max(myPart.lastReadSeq, thread.lastSeq);
    myPart.unreadCount = 0;
    return { threadId, peerUserId, readSeq: thread.lastSeq };
  }

  function buildMemTalksOverview(callerUserId: string, requestedThreadId?: string | null): TalksOverviewState {
    memAckTalkDelivered(callerUserId);
    const nowMs = Date.now();
    let circleUnreadCount = 0;
    let knocksUnreadCount = 0;

    const rawThreads = Array.from(mem.dmThreadsById.values()).filter((t) => {
      if (callerUserId !== t.lowId && callerUserId !== t.highId) return false;
      const myPart = t.participants.get(callerUserId);
      if (!myPart) return false;
      if (t.threadId === requestedThreadId) return true;
      return (myPart.folder === 'CIRCLE' || myPart.folder === 'KNOCKS') && t.lastSeq > 0;
    });

    rawThreads.sort((a, b) => {
      const pa = a.participants.get(callerUserId)?.isPinned ? 1 : 0;
      const pb = b.participants.get(callerUserId)?.isPinned ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return b.lastMessageAtMs - a.lastMessageAtMs;
    });

    const threads: DmThreadSummaryView[] = rawThreads.map((t) => {
      const peerId = callerUserId === t.lowId ? t.highId : t.lowId;
      const peer = mem.usersById.get(peerId)!;
      const myPart = t.participants.get(callerUserId)!;
      const peerPart = t.participants.get(peerId)!;
      const orbitTier = memCheckOrbitTier(callerUserId, peerId);
      if (orbitTier !== 'NONE' && t.status === 'KNOCK_PENDING') {
        t.status = 'CIRCLE_ACTIVE';
        myPart.folder = 'CIRCLE';
        peerPart.folder = 'CIRCLE';
      }
      const folder: DmInboxFolder =
        t.status === 'KNOCK_PENDING' && t.initiatorUserId !== callerUserId ? 'KNOCKS' : myPart.folder;
      if (folder === 'KNOCKS') knocksUnreadCount += myPart.unreadCount;
      else if (folder === 'CIRCLE') circleUnreadCount += myPart.unreadCount;

      const lastIsMine = t.lastSenderId === callerUserId;
      return {
        threadId: t.threadId,
        folder,
        status: t.status,
        isInitiator: t.initiatorUserId === callerUserId,
        isBlockedByMe: t.blockedByUserId === callerUserId,
        knockRemainingCount: Math.max(0, KNOCK_MAX_INTRO_MESSAGES - t.knockMessageCount),
        peerUserId: peerId,
        peerHandle: peer?.handle ?? 'member',
        peerDisplayName: peer?.displayName ?? 'Member',
        peerAvatarDataUrl: peer?.profile.avatarDataUrl ?? null,
        peerCityLabel: peer?.cityLabel ?? 'Dhaka',
        peerHeadline: peer?.profile.headline ?? '',
        peerConnectionTier: orbitTier,
        isPeerTyping: peerPart.typingUntilMs > nowMs,
        isPinned: myPart.isPinned,
        isMuted: myPart.isMuted,
        unreadCount: myPart.unreadCount,
        lastSeq: t.lastSeq,
        peerLastDeliveredSeq: peerPart.lastDeliveredSeq,
        peerLastReadSeq: peerPart.lastReadSeq,
        lastMessagePreview: t.lastMessagePreview,
        lastMessageKind: t.lastMessageKind,
        lastMessageIsMine: lastIsMine,
        lastMessageDeliveryState:
          t.lastSeq > 0 && lastIsMine
            ? resolveOutgoingDeliveryState(t.lastSeq, null, null, peerPart.lastDeliveredSeq, peerPart.lastReadSeq)
            : null,
        lastMessageAtUnixMs: t.lastMessageAtMs,
        lastMessageTimeLabel: t.lastSeq > 0 ? formatTalkRelativeTime(t.lastMessageAtMs, nowMs) : '',
      };
    });

    const activeThreadId =
      requestedThreadId && threads.some((t) => t.threadId === requestedThreadId)
        ? requestedThreadId
        : null;

    let activeMessages: DmMessageView[] = [];
    if (activeThreadId) {
      const activeSummary = threads.find((t) => t.threadId === activeThreadId)!;
      const list = (mem.dmMessagesByThread.get(activeThreadId) ?? []).slice(-80);
      activeMessages = list.map((m) => {
        const isMine = m.senderUserId === callerUserId;
        const isUnsent = m.unsentAtMs !== null;
        const opened = isUnsent
          ? { text: '', verified: true }
          : openTalkTextEnvelope(
            WEB_KMS_MASTER_KEY,
            activeThreadId,
            m.seq,
            m.cipherPayloadB64,
            m.cipherIvHex,
            m.cipherTagHex,
            '',
          );

        const counts = new Map<DmReactionCode, { count: number; reactedByMe: boolean }>();
        for (const [uid, code] of m.reactions.entries()) {
          const prev = counts.get(code) ?? { count: 0, reactedByMe: false };
          counts.set(code, { count: prev.count + 1, reactedByMe: prev.reactedByMe || uid === callerUserId });
        }
        const reactions: DmMessageReactionSummary[] = Array.from(counts.entries()).map(([code, v]) => ({
          code,
          count: v.count,
          reactedByMe: v.reactedByMe,
        }));

        return {
          messageId: m.messageId,
          threadId: activeThreadId,
          seq: m.seq,
          clientMsgId: m.clientMsgId,
          senderUserId: m.senderUserId,
          isMine,
          kind: m.kind,
          text: isUnsent ? 'Message unsent' : opened.text,
          audioDataUrl: !isUnsent ? m.audioDataUrl : null,
          audioDurationSec: !isUnsent ? m.audioDurationSec : 0,
          mediaDataUrl: !isUnsent ? m.mediaDataUrl : null,
          replyToMessageId: m.replyToMessageId,
          replyPreviewText: m.replyPreviewText,
          replySenderName: m.replySenderName,
          deliveryState: isMine
            ? resolveOutgoingDeliveryState(
              m.seq,
              m.deliveredAtMs,
              m.readAtMs,
              activeSummary.peerLastDeliveredSeq,
              activeSummary.peerLastReadSeq,
            )
            : 'READ',
          createdAtUnixMs: m.createdAtMs,
          timeLabel: formatTalkMessageClock(m.createdAtMs),
          deliveredAtUnixMs: m.deliveredAtMs,
          readAtUnixMs: m.readAtMs,
          isEdited: m.editedAtMs !== null && !isUnsent,
          isUnsent,
          integrityVerified: opened.verified,
          reactions,
        };
      });
    }

    return {
      totalUnreadCount: circleUnreadCount + knocksUnreadCount,
      circleUnreadCount,
      knocksUnreadCount,
      activeThreadId,
      threads,
      activeMessages,
    };
  }

  function pushMemNotification(input: {
    recipientUserId: string;
    actorUserId: string | null;
    kind: NotificationKind;
    title: string;
    body: string;
    targetSurface: ConsumerSurfaceId;
    targetPodId?: string | null;
  }): void {
    mem.notifications.unshift({
      notificationId: `ntf_${randomBytes(5).toString('hex')}`,
      recipientUserId: input.recipientUserId,
      actorUserId: input.actorUserId,
      kind: input.kind,
      title: input.title.slice(0, 140),
      body: input.body.slice(0, 320),
      targetSurface: input.targetSurface,
      targetPodId: input.targetPodId ?? null,
      isRead: false,
      createdAtUnixMs: Date.now(),
    });
  }

  function buildMemNotificationsView(userId: string): {
    readonly unreadCount: number;
    readonly items: readonly UserNotificationItem[];
  } {
    const now = Date.now();
    const userItems = mem.notifications.filter((n) => n.recipientUserId === userId);
    const unreadCount = userItems.filter((n) => !n.isRead).length;
    const items: UserNotificationItem[] = userItems.slice(0, 50).map((n) => {
      const actor = n.actorUserId ? mem.usersById.get(n.actorUserId) : undefined;
      const diffSec = Math.max(0, Math.floor((now - n.createdAtUnixMs) / 1000));
      const createdLabel =
        diffSec < 60
          ? 'Just now'
          : diffSec < 3600
            ? `${Math.floor(diffSec / 60)}m ago`
            : `${Math.floor(diffSec / 3600)}h ago`;
      return {
        notificationId: n.notificationId,
        kind: n.kind,
        title: n.title,
        body: n.body,
        actorHandle: actor?.handle ?? null,
        actorDisplayName: actor?.displayName ?? null,
        actorAvatarDataUrl: actor?.profile.avatarDataUrl ?? null,
        targetSurface: n.targetSurface,
        targetPodId: n.targetPodId,
        isRead: n.isRead,
        createdAtUnixMs: n.createdAtUnixMs,
        createdLabel,
      };
    });
    return { unreadCount, items };
  }

  function buildMemProfileView(
    viewer: MemUser,
    target: MemUser,
    viewerCuriosityUnlocked: boolean,
  ): UserProfileView {
    const isOwnProfile = viewer.userId === target.userId;
    let viewerConnectionTier: 'SELF' | 'INNER' | 'OUTER' | 'NONE' = isOwnProfile ? 'SELF' : 'NONE';
    if (!isOwnProfile) {
      const edge = mem.orbits.get([viewer.userId, target.userId].sort().join(':'));
      if (edge) {
        viewerConnectionTier = edge.tier;
      }
    }
    const targetOrbits = Array.from(mem.orbits.values()).filter(
      (o) => o.userAId === target.userId || o.userBId === target.userId,
    );
    const connectionCount = targetOrbits.length;
    const innerCircleCount = targetOrbits.filter((o) => o.tier === 'INNER').length;
    const allTargetPosts = mem.capsules.filter((c) => c['authorUserId'] === target.userId);
    const postCount = allTargetPosts.length;

    const pr = target.profile;
    const isRestrictedByPrivacy =
      !isOwnProfile && pr.profileVisibility === 'connections-only' && viewerConnectionTier === 'NONE';
    const canSeeContact = isOwnProfile || (pr.showContactInfo && !isRestrictedByPrivacy);

    const isUnlocked = isOwnProfile || viewerCuriosityUnlocked || viewerConnectionTier !== 'NONE';
    const recentPosts: RadarCapsuleNode[] = isRestrictedByPrivacy
      ? []
      : allTargetPosts
        .filter((c) => isOwnProfile || !c['campusOnly'] || Boolean(viewer.campusDomain))
        .slice(0, 20)
        .map((c) => ({
          capsuleId: String(c['capsuleId']),
          podId: String(c['podId']),
          cellId: String(c['cellId']),
          kind: (c['kind'] as 'pod' | 'vortex' | 'music' | 'campus') ?? 'pod',
          title: String(c['title']),
          authorUserId: String(c['authorUserId']),
          authorDisplayName: target.displayName,
          authorHandle: target.handle,
          authorAvatarDataUrl: pr.avatarDataUrl,
          authorLocationLabel: target.cityLabel,
          maskedPreview: String(c['maskedPreview'] ?? 'Hidden'),
          unlockedTopic: isUnlocked ? String(c['unlockedTopic'] ?? '') : '',
          isUnlockedForViewer: isUnlocked,
          participantCount: Number(c['participantCount'] ?? 1),
          distanceMiles: Number(c['distanceMiles'] ?? 0.1),
          campusOnly: Boolean(c['campusOnly']),
          modality: (c['modality'] as 'VOICE_WAVEFORM' | 'DUAL_LIVE_LENS' | 'LIVE_KEYSTROKE') ?? 'LIVE_KEYSTROKE',
          audioDataUrl: isUnlocked ? ((c['audioDataUrl'] as string | null) ?? null) : null,
          audioDurationSec: Number(c['audioDurationSec'] ?? 0),
          mediaDataUrl: isUnlocked ? ((c['mediaDataUrl'] as string | null) ?? null) : null,
          createdAtUnixMs: Number(c['createdAtUnixMs'] ?? Date.now()),
        }));

    const joinedAtLabel = new Date(target.createdAtMs).toLocaleDateString('en-US', {
      month: 'short',
      year: 'numeric',
    });

    return {
      userId: target.userId,
      handle: target.handle,
      displayName: target.displayName,
      bioStatus: target.bioStatus,
      cityLabel: target.cityLabel,
      isVerifiedAdult: true,
      campusDomain: target.campusDomain,
      trustAura: 85,
      tier: 'FREE',
      joinedAtLabel,
      postCount,
      connectionCount,
      innerCircleCount,
      isOwnProfile,
      viewerConnectionTier,
      isRestrictedByPrivacy,
      avatarDataUrl: pr.avatarDataUrl,
      coverPhotoDataUrl: pr.coverPhotoDataUrl,
      headline: pr.headline,
      bio: isRestrictedByPrivacy ? '' : pr.bio,
      gender: isRestrictedByPrivacy ? null : pr.gender,
      pronouns: pr.pronouns,
      birthday: canSeeContact ? pr.birthday : null,
      relationshipStatus: isRestrictedByPrivacy ? null : pr.relationshipStatus,
      workplace: pr.workplace,
      jobTitle: pr.jobTitle,
      education: pr.education,
      highSchool: isRestrictedByPrivacy ? '' : pr.highSchool,
      hometown: isRestrictedByPrivacy ? '' : pr.hometown,
      website: isRestrictedByPrivacy ? '' : pr.website,
      phone: canSeeContact ? pr.phone : '',
      languages: pr.languages,
      interests: isRestrictedByPrivacy ? '' : pr.interests,
      profileVisibility: pr.profileVisibility,
      showContactInfo: pr.showContactInfo,
      recentPosts,
    };
  }

  function applyMemProfileUpdate(u: MemUser, body: Record<string, unknown>): void {
    if (body['displayName'] !== undefined) {
      const dn = String(body['displayName']).trim();
      if (dn.length < 2 || dn.length > 48) {
        throw new Error('Enter your full name (2–48 characters).');
      }
      u.displayName = dn;
    }
    if (body['cityLabel'] !== undefined) {
      u.cityLabel = String(body['cityLabel']).trim().slice(0, 64) || 'Dhaka';
    }
    if (body['bioStatus'] !== undefined) {
      u.bioStatus = String(body['bioStatus']).trim().slice(0, 100);
    }

    const cur = u.profile;
    const rawAvatar =
      body['avatarDataUrl'] !== undefined
        ? body['avatarDataUrl'] === null
          ? null
          : String(body['avatarDataUrl'])
        : undefined;
    const rawCover =
      body['coverPhotoDataUrl'] !== undefined
        ? body['coverPhotoDataUrl'] === null
          ? null
          : String(body['coverPhotoDataUrl'])
        : undefined;
    const valAvatar = validateProfileImageDataUrl(rawAvatar, 'profile photo', 3_500_000);
    const valCover = validateProfileImageDataUrl(rawCover, 'cover photo', 4_500_000);

    let nextGender: ProfileGender = cur.gender;
    if (body['gender'] !== undefined) {
      const g = body['gender'];
      if (g === null || g === '') nextGender = null;
      else if (typeof g === 'string' && MEM_ALLOWED_GENDERS.has(g)) nextGender = g as ProfileGender;
      else throw new Error('Choose a valid gender option.');
    }

    let nextRel: ProfileRelationshipStatus = cur.relationshipStatus;
    if (body['relationshipStatus'] !== undefined) {
      const r = body['relationshipStatus'];
      if (r === null || r === '') nextRel = null;
      else if (typeof r === 'string' && MEM_ALLOWED_REL.has(r)) nextRel = r as ProfileRelationshipStatus;
      else throw new Error('Choose a valid relationship status.');
    }

    let nextBirthday: string | null = cur.birthday;
    if (body['birthday'] !== undefined) {
      const b = body['birthday'] === null ? '' : String(body['birthday']).trim();
      if (!b) nextBirthday = null;
      else if (/^\d{4}-\d{2}-\d{2}$/.test(b)) nextBirthday = b;
      else throw new Error('Enter your birthday in YYYY-MM-DD format.');
    }

    const nextWebsite =
      body['website'] !== undefined ? sanitizeWebsiteUrl(String(body['website'])) : cur.website;
    const nextVis: ProfileVisibility =
      body['profileVisibility'] === 'connections-only'
        ? 'connections-only'
        : body['profileVisibility'] === 'public'
          ? 'public'
          : cur.profileVisibility;

    u.profile = {
      avatarDataUrl: valAvatar !== undefined ? valAvatar : cur.avatarDataUrl,
      coverPhotoDataUrl: valCover !== undefined ? valCover : cur.coverPhotoDataUrl,
      headline: body['headline'] !== undefined ? String(body['headline']).trim().slice(0, 120) : cur.headline,
      bio: body['bio'] !== undefined ? String(body['bio']).trim().slice(0, 600) : cur.bio,
      gender: nextGender,
      pronouns: body['pronouns'] !== undefined ? String(body['pronouns']).trim().slice(0, 32) : cur.pronouns,
      birthday: nextBirthday,
      relationshipStatus: nextRel,
      workplace: body['workplace'] !== undefined ? String(body['workplace']).trim().slice(0, 100) : cur.workplace,
      jobTitle: body['jobTitle'] !== undefined ? String(body['jobTitle']).trim().slice(0, 100) : cur.jobTitle,
      education: body['education'] !== undefined ? String(body['education']).trim().slice(0, 120) : cur.education,
      highSchool: body['highSchool'] !== undefined ? String(body['highSchool']).trim().slice(0, 120) : cur.highSchool,
      hometown: body['hometown'] !== undefined ? String(body['hometown']).trim().slice(0, 80) : cur.hometown,
      website: nextWebsite,
      phone: body['phone'] !== undefined ? String(body['phone']).trim().slice(0, 32) : cur.phone,
      languages: body['languages'] !== undefined ? String(body['languages']).trim().slice(0, 140) : cur.languages,
      interests: body['interests'] !== undefined ? String(body['interests']).trim().slice(0, 240) : cur.interests,
      profileVisibility: nextVis,
      showContactInfo: body['showContactInfo'] !== undefined ? Boolean(body['showContactInfo']) : cur.showContactInfo,
    };

    for (const cap of mem.capsules) {
      if (cap['authorUserId'] === u.userId) {
        cap['authorDisplayName'] = u.displayName;
        cap['authorLocationLabel'] = u.cityLabel;
        cap['authorAvatarDataUrl'] = u.profile.avatarDataUrl;
      }
    }
  }

  const server = createServer(async (req, res) => {
    const t0 = performance.now();
    try {
      if (req.socket && typeof req.socket.setNoDelay === 'function') {
        req.socket.setNoDelay(true);
      }
      for (const [k, v] of Object.entries(WEB_SECURITY_HEADERS)) {
        res.setHeader(k, v);
      }
      const reqOrigin = typeof req.headers['origin'] === 'string' ? req.headers['origin'] : '*';
      res.setHeader('access-control-allow-origin', reqOrigin);
      res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
      res.setHeader(
        'access-control-allow-headers',
        'Content-Type, Authorization, X-Flare-Token, X-Flare-Client, X-Flare-Platform, X-Flare-Device-Id',
      );
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const parsedReqUrl = new URL(req.url ?? '/', 'http://localhost');
      const url = parsedReqUrl.pathname || '/';
      const searchParams = parsedReqUrl.searchParams;
      const usePg = !skipPg && (await db.ensureConnected());
      const rawToken = extractBearerToken(req);
      const clientIp = (typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0]?.trim() : req.socket.remoteAddress) || '127.0.0.1';

      // DDoS & Brute-force Rate Limit Defense (Separate Auth vs General API Buckets)
      const isAuthRoute = url.startsWith('/api/auth/');
      const rateLimit = checkWebRateLimit(`${isAuthRoute ? 'auth' : 'api'}:${clientIp}`, isAuthRoute ? 40 : 400, 60000);
      res.setHeader('x-ratelimit-limit', isAuthRoute ? '40' : '400');
      res.setHeader('x-ratelimit-remaining', String(rateLimit.remaining));
      res.setHeader('x-ratelimit-reset', String(rateLimit.resetSec));

      if (!rateLimit.ok) {
        return sendJson(res, 429, { error: 'Too many requests. Please wait a moment before trying again.' }, { 'retry-after': String(rateLimit.resetSec) });
      }

      if (req.method === 'GET' && url === '/sw.js') {
        const swSource =
          "const CACHE='flare-mobile-v2';" +
          "self.addEventListener('install',(e)=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then((c)=>c.addAll(['/logo.png','/chat-icon.png?v=2'])).catch(()=>{}));});" +
          "self.addEventListener('activate',(e)=>{e.waitUntil(self.clients.claim());});" +
          "self.addEventListener('fetch',(e)=>{if(e.request.method!=='GET'||e.request.url.includes('/api/'))return;e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)));});";
        res.setHeader('content-type', 'application/javascript; charset=utf-8');
        res.setHeader('cache-control', 'no-cache');
        res.writeHead(200);
        res.end(swSource);
        return;
      }
      if (req.method === 'GET' && url === '/manifest.webmanifest') {
        return sendJson(
          res,
          200,
          {
            name: 'Flare',
            short_name: 'Flare',
            description: 'Live social pods, spatial moments, and encrypted Talks nearby.',
            start_url: '/',
            display: 'standalone',
            orientation: 'portrait',
            background_color: '#F8F9FD',
            theme_color: '#EC297B',
            icons: [
              { src: '/logo.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
              { src: '/logo.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
            ],
          },
          { 'content-type': 'application/manifest+json; charset=utf-8', 'cache-control': 'public, max-age=3600' },
        );
      }
      if (req.method === 'GET' && (url === '/logo.png' || url === '/favicon.ico' || url === '/favicon.png' || url === '/assets/logo.png')) {
        if (OFFICIAL_LOGO_BUFFER) {
          const etag = '"flr_logo_v1"';
          res.setHeader('content-type', 'image/png');
          res.setHeader('cache-control', 'public, max-age=31536000, immutable');
          res.setHeader('etag', etag);
          if (req.headers['if-none-match'] === etag) {
            res.writeHead(304);
            res.end();
            return;
          }
          res.writeHead(200);
          res.end(OFFICIAL_LOGO_BUFFER);
          return;
        }
      }
      if (req.method === 'GET' && (url === '/chat-icon.png' || url === '/assets/chat-icon.png')) {
        if (OFFICIAL_CHAT_ICON_BUFFER) {
          const etag = '"flr_chat_ico_v2"';
          res.setHeader('content-type', 'image/png');
          res.setHeader('cache-control', 'public, max-age=31536000, immutable');
          res.setHeader('etag', etag);
          if (req.headers['if-none-match'] === etag) {
            res.writeHead(304);
            res.end();
            return;
          }
          res.writeHead(200);
          res.end(OFFICIAL_CHAT_ICON_BUFFER);
          return;
        }
      }
      if (req.method === 'GET' && url === '/healthz') {
        const delta = Math.round((performance.now() - t0) * 100) / 100;
        return sendJson(res, 200, { status: 'ok', service: 'flare-web', persistence: usePg ? 'postgresql' : 'memory-test', activeSurface: router.getActiveSurface(), theme: router.getTheme(), latencyMs: delta });
      }
      if (req.method === 'GET' && url === '/') {
        const curTheme = router.getTheme();
        if (!cachedDashboardHtml || cachedTheme !== curTheme) {
          cachedDashboardHtml = renderWebDashboardHtml(router);
          cachedDashboardEtag = `"${createHash('sha256').update(cachedDashboardHtml).digest('base64url').slice(0, 24)}"`;
          cachedTheme = curTheme;
        }

        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.setHeader('etag', cachedDashboardEtag ?? '""');
        res.setHeader('cache-control', 'no-cache');

        if (req.headers['if-none-match'] === cachedDashboardEtag) {
          res.writeHead(304);
          res.end();
          return;
        }

        res.writeHead(200);
        res.end(cachedDashboardHtml);
        return;
      }

      if (url === '/flarecontroll' || url.startsWith('/flarecontroll/')) {
        const adminUser = (process.env['FLARE_ADMIN_USER'] ?? 'rifat_admin').trim();
        const adminPass = (process.env['FLARE_ADMIN_PASS'] ?? '').trim();
        const adminSecret = createHash('sha256')
          .update(`${adminUser}:${adminPass}:flare-overwatch-gate`)
          .digest('hex');

        const parseAdminCookie = (): boolean => {
          if (!adminPass) return false;
          const cookieHdr = String(req.headers.cookie ?? '');
          const m = /(?:^|;\s*)flare_admin_session=([^;]+)/.exec(cookieHdr);
          if (!m || !m[1]) return false;
          const parts = decodeURIComponent(m[1]).split('.');
          if (parts.length !== 2) return false;
          const [expStr, sig] = parts;
          const exp = Number(expStr);
          if (!Number.isFinite(exp) || exp < Date.now()) return false;
          const expected = createHash('sha256').update(`${expStr}:${adminSecret}`).digest('hex');
          const a = Buffer.from(sig ?? '', 'utf8');
          const b = Buffer.from(expected, 'utf8');
          return a.length === b.length && timingSafeEqual(a, b);
        };

        if (req.method === 'POST' && url === '/flarecontroll/__login') {
          const body = await readJsonBody(req);
          const u = String(body['username'] ?? '').trim();
          const p = String(body['password'] ?? '');
          if (!adminPass) {
            return sendJson(res, 503, { error: 'Admin passcode is not configured on the server.' });
          }
          const uOk =
            u.length === adminUser.length &&
            timingSafeEqual(Buffer.from(u, 'utf8'), Buffer.from(adminUser, 'utf8'));
          const pOk =
            p.length === adminPass.length &&
            timingSafeEqual(Buffer.from(p, 'utf8'), Buffer.from(adminPass, 'utf8'));
          if (!uOk || !pOk) {
            return sendJson(res, 401, { error: 'Invalid administrator credentials.' });
          }
          const exp = String(Date.now() + 12 * 60 * 60 * 1000);
          const sig = createHash('sha256').update(`${exp}:${adminSecret}`).digest('hex');
          res.setHeader(
            'set-cookie',
            `flare_admin_session=${encodeURIComponent(`${exp}.${sig}`)}; Path=/flarecontroll; HttpOnly; SameSite=Strict; Max-Age=43200`,
          );
          return sendJson(res, 200, { ok: true });
        }

        if (req.method === 'POST' && url === '/flarecontroll/__logout') {
          res.setHeader(
            'set-cookie',
            'flare_admin_session=; Path=/flarecontroll; HttpOnly; SameSite=Strict; Max-Age=0',
          );
          return sendJson(res, 200, { ok: true });
        }

        if (!parseAdminCookie()) {
          if (url.startsWith('/flarecontroll/api/')) {
            return sendJson(res, 401, { error: 'Administrator authentication required.' });
          }
          const loginHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Flare Sovereign Control — Admin Sign In</title>
<style>
  body { margin:0; font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif; background:#0A0D14; color:#F8FAFC; display:flex; align-items:center; justify-content:center; min-height:100vh; padding:24px; }
  .card { max-width:390px; width:100%; background:#121621; border:1px solid rgba(255,255,255,0.1); border-radius:24px; padding:30px; box-shadow:0 24px 60px rgba(0,0,0,0.5); }
  .badge { display:inline-flex; align-items:center; gap:6px; font-size:11px; font-weight:700; letter-spacing:0.8px; text-transform:uppercase; color:#EC297B; background:rgba(236,41,123,0.12); border:1px solid rgba(236,41,123,0.28); padding:4px 10px; border-radius:999px; margin-bottom:14px; }
  h1 { font-size:22px; margin:0 0 6px; letter-spacing:-0.3px; }
  p { font-size:13px; color:#94A3B8; margin:0 0 22px; line-height:1.5; }
  label { display:block; font-size:12px; font-weight:700; color:#94A3B8; margin-bottom:6px; }
  input { width:100%; box-sizing:border-box; height:44px; border-radius:12px; border:1px solid rgba(255,255,255,0.12); background:#171C2A; color:#F8FAFC; padding:0 14px; font-size:14px; margin-bottom:14px; outline:none; }
  input:focus { border-color:#EC297B; }
  button { width:100%; height:46px; border-radius:14px; border:none; background:linear-gradient(135deg,#FF5E3A,#EC297B); color:#fff; font-size:14.5px; font-weight:700; cursor:pointer; margin-top:4px; }
  .err { display:none; margin-bottom:14px; padding:11px 13px; border-radius:12px; background:rgba(225,29,72,0.14); border:1px solid rgba(244,63,94,0.35); border-left:4px solid #E11D48; color:#FDA4AF; font-size:12.5px; }
</style>
</head>
<body>
<div class="card">
  <div class="badge">Sovereign Overwatch</div>
  <h1>Admin Sign In</h1>
  <p>Restricted access. Authorized Flare administrators only.</p>
  <div id="err" class="err"></div>
  <form id="f">
    <label for="u">Admin Username</label>
    <input id="u" autocomplete="username" placeholder="Admin username" required />
    <label for="p">Passcode</label>
    <input id="p" type="password" autocomplete="current-password" placeholder="Passcode" required />
    <button type="submit" id="btn">Unlock Command Center</button>
  </form>
</div>
<script>
  document.getElementById('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('err');
    const btn = document.getElementById('btn');
    err.style.display = 'none';
    btn.disabled = true;
    btn.textContent = 'Verifying...';
    try {
      const r = await fetch('/flarecontroll/__login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: document.getElementById('u').value.trim(),
          password: document.getElementById('p').value
        })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Access denied.');
      window.location.href = '/flarecontroll';
    } catch (ex) {
      err.textContent = ex.message || 'Access denied.';
      err.style.display = 'block';
      btn.disabled = false;
      btn.textContent = 'Unlock Command Center';
    }
  });
</script>
</body>
</html>`;
          res.setHeader('content-type', 'text/html; charset=utf-8');
          res.setHeader('cache-control', 'no-store');
          res.writeHead(200);
          res.end(loginHtml);
          return;
        }

        const targetPort = Number(process.env['OVERWATCH_PORT'] ?? '3001');
        const rawPath = (req.url ?? '/flarecontroll').replace(/^\/flarecontroll(?=\/|\?|$)/, '') || '/';
        const proxyPath = rawPath.startsWith('?') ? `/${rawPath}` : rawPath;
        const proxyReq = httpRequest(
          {
            hostname: '127.0.0.1',
            port: targetPort,
            path: proxyPath,
            method: req.method ?? 'GET',
            headers: {
              ...req.headers,
              host: `127.0.0.1:${targetPort}`,
            },
          },
          (proxyRes) => {
            res.writeHead(proxyRes.statusCode ?? 200, proxyRes.headers);
            proxyRes.pipe(res);
          },
        );
        proxyReq.on('error', () => {
          sendJson(res, 503, { error: 'Command Center is starting up. Please refresh in a few seconds.' });
        });
        req.pipe(proxyReq);
        return;
      }

      if (req.method === 'GET' && url === '/auth/lk-client.js') {
        try {
          if (!cachedLkClientJs) {
            const lkRes = await fetch('https://cdn.jsdelivr.net/npm/livekit-client@2.5.9/dist/livekit-client.umd.min.js');
            if (!lkRes.ok) return sendJson(res, 502, { error: 'Voice engine unavailable.' });
            cachedLkClientJs = await lkRes.text();
          }
          res.writeHead(200, {
            ...WEB_SECURITY_HEADERS,
            'content-type': 'application/javascript; charset=utf-8',
            'cache-control': 'public, max-age=86400',
          });
          res.end(cachedLkClientJs);
          return;
        } catch {
          return sendJson(res, 502, { error: 'Voice engine unavailable.' });
        }
      }

      if (req.method === 'GET' && url === '/auth/google-mobile') {
        const apiKey = process.env['FIREBASE_WEB_API_KEY']?.trim() || '';
        const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? 'flareapps.vercel.app').split(',')[0]?.trim() || 'flareapps.vercel.app';
        const proto = host.includes('localhost') || host.startsWith('127.') ? 'http' : 'https';
        const callbackUrl = `${proto}://${host}/auth/google-callback`;
        try {
          const uriRes = await fetch(
            `https://identitytoolkit.googleapis.com/v1/accounts:createAuthUri?key=${encodeURIComponent(apiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                providerId: 'google.com',
                continueUri: callbackUrl,
                authFlowType: 'CODE_FLOW',
              }),
            },
          );
          const uriData = (await uriRes.json()) as { authUri?: string; sessionId?: string; error?: { message?: string } };
          if (!uriRes.ok || !uriData.authUri || !uriData.sessionId) {
            throw new Error(uriData.error?.message ?? 'Could not initiate Google Sign-In.');
          }
          res.setHeader(
            'set-cookie',
            `flare_g_sid=${encodeURIComponent(uriData.sessionId)}; Path=/auth; HttpOnly; SameSite=Lax; Max-Age=600`,
          );
          res.writeHead(302, { Location: uriData.authUri });
          res.end();
        } catch (err) {
          res.setHeader('content-type', 'text/html; charset=utf-8');
          res.writeHead(500);
          res.end(`<html><body style="background:#0A0D14;color:#fff;font-family:sans-serif;padding:40px;text-align:center;"><h2>Google Sign-In Error</h2><p>${String(err instanceof Error ? err.message : err)}</p><a href="/" style="color:#EC297B;">Return to Flare</a></body></html>`);
        }
        return;
      }

      if (req.method === 'GET' && url === '/auth/google-callback') {
        const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Signing in to Flare...</title>
<style>
  body { margin:0; font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif; background:#0A0D14; color:#F8FAFC; display:flex; align-items:center; justify-content:center; min-height:100vh; padding:24px; }
  .card { max-width:380px; width:100%; background:#121621; border:1px solid rgba(255,255,255,0.1); border-radius:24px; padding:28px; text-align:center; }
  h1 { font-size:20px; margin:0 0 8px; }
  p { font-size:13.5px; color:#94A3B8; margin:0 0 18px; }
  .btn { display:none; align-items:center; justify-content:center; width:100%; height:46px; border-radius:14px; background:#EC297B; color:#fff; font-weight:700; text-decoration:none; margin-top:10px; }
  .err { display:none; padding:12px; border-radius:12px; background:rgba(225,29,72,0.14); border-left:4px solid #E11D48; color:#FDA4AF; font-size:12.5px; text-align:left; }
</style>
</head>
<body>
<div class="card">
  <h1>Sign in to Flare</h1>
  <p id="st">Completing Google Sign-In...</p>
  <div id="err" class="err"></div>
  <a id="openApp" class="btn">Return to Flare App</a>
  <a id="openWeb" href="/" class="btn" style="background:#1E293B;">Continue on Web</a>
</div>
<script>
  const st = document.getElementById('st');
  const err = document.getElementById('err');
  const openApp = document.getElementById('openApp');
  const openWeb = document.getElementById('openWeb');
  const isMobileUa = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  (async () => {
    try {
      const res = await fetch('/auth/google-complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestUri: window.location.href })
      });
      const data = await res.json();
      if (!res.ok || !data.token) throw new Error(data.error || 'Google Sign-In failed.');
      try { sessionStorage.setItem('flare_auth_token', data.token); } catch (_e) {}
      if (!isMobileUa) {
        st.textContent = 'Signed in! Opening Flare...';
        window.location.href = '/';
        return;
      }
      const deepLink = 'flare://auth?token=' + encodeURIComponent(data.token);
      st.textContent = 'Signed in! Returning to Flare...';
      openApp.href = deepLink;
      openApp.style.display = 'inline-flex';
      openWeb.style.display = 'inline-flex';
      window.location.href = deepLink;
    } catch (e) {
      st.textContent = 'Could not complete sign-in.';
      err.textContent = e && e.message ? e.message : String(e);
      err.style.display = 'block';
      openWeb.style.display = 'inline-flex';
    }
  })();
</script>
</body>
</html>`;
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.setHeader('cache-control', 'no-store');
        res.writeHead(200);
        res.end(html);
        return;
      }

      if (req.method === 'POST' && url === '/auth/google-complete') {
        const body = await readJsonBody(req);
        const apiKey = process.env['FIREBASE_WEB_API_KEY']?.trim() || '';
        const cookieHdr = String(req.headers.cookie ?? '');
        const m = /(?:^|;\s*)flare_g_sid=([^;]+)/.exec(cookieHdr);
        const sessionId = m && m[1] ? decodeURIComponent(m[1]) : '';
        const requestUri = String(body['requestUri'] ?? '').trim();
        if (!apiKey || !sessionId || !requestUri) {
          return sendJson(res, 400, { error: 'Google Sign-In session expired. Please try again.' });
        }
        try {
          const idpRes = await fetch(
            `https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${encodeURIComponent(apiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                requestUri,
                sessionId,
                returnIdpCredential: true,
                returnSecureToken: true,
              }),
            },
          );
          const idpData = (await idpRes.json()) as { idToken?: string; error?: { message?: string } };
          if (!idpRes.ok || !idpData.idToken) {
            throw new Error(idpData.error?.message ?? 'Could not verify Google account.');
          }
          if (!usePg) return sendJson(res, 503, { error: 'Database unavailable.' });
          const out = await db.authenticateWithFirebase(idpData.idToken);
          res.setHeader('set-cookie', 'flare_g_sid=; Path=/auth; HttpOnly; SameSite=Lax; Max-Age=0');
          return sendJson(res, 200, { token: out.token, user: out.session.user });
        } catch (err) {
          return sendJson(res, 400, {
            error: sanitizeClientError(err, 'Could not complete Google Sign-In. Please try again.'),
          });
        }
      }

      if (req.method === 'POST' && url === '/api/auth/register') {
        const body = await readJsonBody(req);
        if (usePg) {
          const out = await db.registerAccount({
            displayName: String(body['displayName'] ?? ''),
            handle: String(body['handle'] ?? ''),
            password: String(body['password'] ?? ''),
            campusEmail: body['campusEmail'] ? String(body['campusEmail']) : undefined,
            bioStatus: body['bioStatus'] ? String(body['bioStatus']) : undefined,
            cityLabel: body['cityLabel'] ? String(body['cityLabel']) : undefined,
            lat: typeof body['lat'] === 'number' ? body['lat'] : undefined,
            lng: typeof body['lng'] === 'number' ? body['lng'] : undefined,
            over18Confirmed: Boolean(body['over18Confirmed']),
          });
          return sendJson(res, 200, { token: out.token, user: out.session.user });
        }

        const displayName = String(body['displayName'] ?? '').trim();
        const rawHandle = String(body['handle'] ?? '').trim();
        if (rawHandle.includes('@')) return sendJson(res, 400, { error: 'Enter your username without @.' });
        const handle = rawHandle.toLowerCase();
        const password = String(body['password'] ?? '');
        if (displayName.length < 2 || displayName.length > 48) return sendJson(res, 400, { error: 'Enter your full name (2–48 characters).' });
        if (!/^[a-z0-9_]{3,24}$/.test(handle)) return sendJson(res, 400, { error: 'Use 3–24 letters, numbers, or underscores for your username.' });
        if (password.length < 6) return sendJson(res, 400, { error: 'Use at least 6 characters for your password.' });
        if (!body['over18Confirmed']) return sendJson(res, 400, { error: 'Confirm that you are 18 or older to continue.' });
        if (mem.usersByHandle.has(handle)) return sendJson(res, 409, { error: 'That username is already taken. Try another one.' });

        let campusDomain: string | null = null;
        if (body['campusEmail'] && String(body['campusEmail']).trim()) {
          const em = String(body['campusEmail']).trim().toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) return sendJson(res, 400, { error: 'Enter a valid email address.' });
          const dom = em.split('@')[1] ?? '';
          if (/\.(edu|ac\.[a-z]{2}|edu\.[a-z]{2})$/.test(dom)) campusDomain = dom;
        }
        const pwSalt = randomBytes(16).toString('hex');
        const initBio = String(body['bioStatus'] ?? '').trim();
        const user: MemUser = {
          userId: randomUUID(), handle, displayName, pwSalt,
          pwHash: scryptSync(password, pwSalt, 64).toString('hex'),
          bioStatus: initBio || 'Available nearby',
          cityLabel: String(body['cityLabel'] ?? 'Dhaka'),
          lat: typeof body['lat'] === 'number' ? body['lat'] : 23.8103,
          lng: typeof body['lng'] === 'number' ? body['lng'] : 90.4125,
          campusDomain, masterDek: randomBytes(24).toString('hex'),
          createdAtMs: Date.now(),
          profile: createEmptyMemProfile(initBio),
        };
        mem.usersByHandle.set(handle, user);
        mem.usersById.set(user.userId, user);
        const token = `flr_${randomBytes(20).toString('hex')}`;
        mem.sessions.set(token, { token, userId: user.userId, theme: router.getTheme(), activeSurface: 'radar', campusRingActive: false, curiosityUnlocked: false, activePodId: null });
        const userState: WebSessionState = { userId: user.userId, handle: user.handle, displayName: user.displayName, avatarDataUrl: null, bioStatus: user.bioStatus, cityLabel: user.cityLabel, lat: user.lat, lng: user.lng, isVerifiedAdult: true, campusDomain: user.campusDomain, trustAura: 85, token, tier: 'FREE' };
        return sendJson(res, 200, { token, user: userState });
      }

      if (req.method === 'POST' && url === '/api/auth/login') {
        const body = await readJsonBody(req);
        if (usePg) {
          const out = await db.loginAccount({ handle: String(body['handle'] ?? ''), password: String(body['password'] ?? '') });
          return sendJson(res, 200, { token: out.token, user: out.session.user });
        }
        const rawHandle = String(body['handle'] ?? '').trim();
        if (rawHandle.includes('@')) return sendJson(res, 400, { error: 'Enter your username without @.' });
        const u = mem.usersByHandle.get(rawHandle.toLowerCase());
        if (!u) return sendJson(res, 401, { error: 'Incorrect username or password.' });
        const comp = scryptSync(String(body['password'] ?? ''), u.pwSalt, 64), stored = Buffer.from(u.pwHash, 'hex');
        if (comp.length !== stored.length || !timingSafeEqual(comp, stored)) return sendJson(res, 401, { error: 'Incorrect username or password.' });
        const token = `flr_${randomBytes(20).toString('hex')}`;
        mem.sessions.set(token, { token, userId: u.userId, theme: router.getTheme(), activeSurface: 'radar', campusRingActive: false, curiosityUnlocked: false, activePodId: null });
        return sendJson(res, 200, { token, user: { userId: u.userId, handle: u.handle, displayName: u.displayName, avatarDataUrl: u.profile.avatarDataUrl, bioStatus: u.bioStatus, cityLabel: u.cityLabel, isVerifiedAdult: true, campusDomain: u.campusDomain, trustAura: 85, token, tier: 'FREE' } });
      }

function sanitizeClientError(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (!raw) return fallback;
  const lower = raw.toLowerCase();
  if (
    lower.includes('relation ') ||
    lower.includes('column ') ||
    lower.includes('violates ') ||
    lower.includes('constraint') ||
    lower.includes('syntax error') ||
    lower.includes('econnrefused') ||
    lower.includes('postgres') ||
    lower.includes('sql') ||
    lower.includes('null value in')
  ) {
    return fallback;
  }
  return raw;
}

      if (req.method === 'POST' && url === '/api/auth/firebase') {
        const body = await readJsonBody(req);
        if (!usePg) return sendJson(res, 503, { error: 'Service temporarily unavailable. Please try again.' });
        try {
          const out = await db.authenticateWithFirebase(String(body['idToken'] ?? ''), {
            displayName: typeof body['displayName'] === 'string' ? body['displayName'] : undefined,
            handle: typeof body['handle'] === 'string' ? body['handle'] : undefined,
            city: typeof body['city'] === 'string' ? body['city'] : undefined,
            bio: typeof body['bio'] === 'string' ? body['bio'] : undefined,
          });
          return sendJson(res, 200, { token: out.token, user: out.session.user });
        } catch (err) {
          return sendJson(res, 400, {
            error: sanitizeClientError(err, 'Could not complete sign-in. Please try again.'),
          });
        }
      }

      if (req.method === 'POST' && url === '/api/auth/logout') {
        if (rawToken) { if (usePg) await db.logoutSession(rawToken); else mem.sessions.delete(rawToken); }
        return sendJson(res, 200, { loggedOut: true });
      }

      if (req.method === 'POST' && (url === '/api/theme/toggle' || url === '/api/theme/set')) {
        const body = url === '/api/theme/set' ? await readJsonBody(req) : {};
        const mode: ThemeMode = url === '/api/theme/set' ? (body['mode'] === 'day' ? 'day' : 'night') : router.toggleTheme();
        if (url === '/api/theme/set') router.setTheme(mode);
        if (rawToken) {
          if (usePg) await db.updateSessionPrefs(rawToken, { themeMode: mode });
          else { const ms = mem.sessions.get(rawToken); if (ms) ms.theme = mode; }
        }
        return sendJson(res, 200, { theme: mode });
      }

      if (req.method === 'GET' && url === '/api/talks/stream') {
        const sseToken = rawToken ?? (searchParams.get('token')?.trim() || null);
        let sseUserId: string | null = null;
        if (usePg) {
          const sess = await db.resolveSession(sseToken);
          sseUserId = sess?.user.userId ?? null;
          if (sseUserId) {
            const acks = await db.ackTalkDelivered(sseUserId);
            for (const a of acks) pushSseEvent(a.senderUserId, { type: 'receipt', state: 'DELIVERED', threadId: a.threadId });
          }
        } else {
          const msSse = sseToken ? mem.sessions.get(sseToken) : undefined;
          sseUserId = msSse?.userId ?? null;
          if (sseUserId) {
            const acks = memAckTalkDelivered(sseUserId);
            for (const a of acks) pushSseEvent(a.senderUserId, { type: 'receipt', state: 'DELIVERED', threadId: a.threadId });
          }
        }
        if (!sseUserId) return sendJson(res, 401, { error: 'Sign in to connect real-time stream.' });
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          'connection': 'keep-alive',
          'x-accel-buffering': 'no',
        });
        res.write(`data: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);
        registerSseClient(sseUserId, res);
        return;
      }

      if (req.method === 'GET' && url === '/api/cache/health') {
        const cacheInfo = usePg
          ? await db.getCacheHealth()
          : { l1: { mode: 'memory-only' }, l2Valkey: { enabled: false, connected: false } };
        return sendJson(res, 200, {
          ok: true,
          postgresEnabled: usePg,
          sttPool: getSharedVoiceSttPool().getPoolStatus(),
          ...cacheInfo,
        });
      }

      if (req.method === 'GET' && url === '/api/feed') {
        const limit = Math.max(1, Math.min(30, Number(searchParams.get('limit') ?? 10)));
        const offset = Math.max(0, Number(searchParams.get('offset') ?? 0));
        const campusParam = searchParams.get('campusOnly');
        const campusOnly = campusParam === '1' || campusParam === 'true';
        if (usePg) {
          const sess = await db.resolveSession(rawToken);
          if (!sess) return sendJson(res, 401, { error: 'Sign in required.' });
          return sendJson(res, 200, await db.fetchPaginatedFeed(sess, { limit, offset, campusOnly }));
        }
        const ms = rawToken ? mem.sessions.get(rawToken) : undefined;
        const u = ms ? mem.usersById.get(ms.userId) : undefined;
        if (!ms || !u) return sendJson(res, 401, { error: 'Sign in required.' });
        const filtered = mem.capsules.filter((c) => !campusOnly || Boolean(c['campusOnly']));
        const slice = filtered.slice(offset, offset + limit).map((c) => {
          const unlocked = c['authorUserId'] === u.userId || ms.curiosityUnlocked;
          return { ...c, isUnlockedForViewer: unlocked, unlockedTopic: unlocked ? c['unlockedTopic'] : '', audioDataUrl: unlocked ? c['audioDataUrl'] : null, mediaDataUrl: unlocked ? c['mediaDataUrl'] : null };
        });
        return sendJson(res, 200, { capsules: slice, hasMore: offset + limit < filtered.length, nextOffset: offset + slice.length });
      }

      const postFlareMatch = url.match(/^\/api\/posts\/([^/]+)\/flare$/);
      if (req.method === 'POST' && postFlareMatch) {
        const capsuleId = decodeURIComponent(postFlareMatch[1] ?? '');
        if (!rawToken) return sendJson(res, 401, { error: 'Sign in required.' });
        if (usePg) {
          return sendJson(res, 200, await db.togglePostFlare(rawToken, capsuleId));
        }
        const ms = mem.sessions.get(rawToken);
        if (!ms) return sendJson(res, 401, { error: 'Sign in required.' });
        const cap = mem.capsules.find((c) => c['capsuleId'] === capsuleId);
        if (!cap) return sendJson(res, 404, { error: 'Post not found.' });
        const flaredBy = (cap['flaredBy'] as Set<string> | undefined) ?? new Set<string>();
        cap['flaredBy'] = flaredBy;
        let viewerFlared = false;
        if (flaredBy.has(ms.userId)) {
          flaredBy.delete(ms.userId);
          viewerFlared = false;
        } else {
          flaredBy.add(ms.userId);
          viewerFlared = true;
        }
        cap['flareCount'] = flaredBy.size;
        return sendJson(res, 200, { capsuleId, flareCount: flaredBy.size, viewerFlared });
      }

      const postCommentsMatch = url.match(/^\/api\/posts\/([^/]+)\/comments$/);
      if (req.method === 'GET' && postCommentsMatch) {
        const capsuleId = decodeURIComponent(postCommentsMatch[1] ?? '');
        if (usePg) {
          return sendJson(res, 200, { comments: await db.listPostComments(capsuleId) });
        }
        const cap = mem.capsules.find((c) => c['capsuleId'] === capsuleId);
        const comments = (cap?.['comments'] as Array<Record<string, unknown>> | undefined) ?? [];
        return sendJson(res, 200, { comments });
      }

      if (req.method === 'POST' && postCommentsMatch) {
        const capsuleId = decodeURIComponent(postCommentsMatch[1] ?? '');
        if (!rawToken) return sendJson(res, 401, { error: 'Sign in required.' });
        const body = await readJsonBody(req);
        const text = String(body['body'] ?? '').trim();
        if (usePg) {
          return sendJson(res, 201, await db.addPostComment(rawToken, capsuleId, text));
        }
        const ms = mem.sessions.get(rawToken);
        const u = ms ? mem.usersById.get(ms.userId) : undefined;
        if (!ms || !u) return sendJson(res, 401, { error: 'Sign in required.' });
        if (!text) return sendJson(res, 400, { error: 'Comment cannot be empty.' });
        const cap = mem.capsules.find((c) => c['capsuleId'] === capsuleId);
        if (!cap) return sendJson(res, 404, { error: 'Post not found.' });
        const comments = (cap['comments'] as Array<Record<string, unknown>> | undefined) ?? [];
        cap['comments'] = comments;
        const comment = {
          commentId: `cmt_${Date.now()}`,
          capsuleId,
          authorUserId: u.userId,
          authorDisplayName: u.displayName,
          authorHandle: u.handle,
          body: text,
          createdAtUnixMs: Date.now(),
        };
        comments.push(comment);
        cap['commentCount'] = comments.length;
        return sendJson(res, 201, { comment, commentCount: comments.length });
      }

      if (req.method === 'GET' && url === '/api/state') {
        const requestedThreadId = searchParams.get('threadId')?.trim() || null;
        if (usePg) {
          const sess = await db.resolveSession(rawToken);
          return sendJson(res, 200, sess ? await db.buildUserSnapshot(sess, requestedThreadId) : { authenticated: false, theme: router.getTheme(), session: null });
        }
        const ms = rawToken ? mem.sessions.get(rawToken) : undefined;
        const u = ms ? mem.usersById.get(ms.userId) : undefined;
        if (!ms || !u) return sendJson(res, 200, { authenticated: false, theme: router.getTheme(), session: null });

        const fuzzed = fuzzCoordinates(u.lat, u.lng, 120);
        const centerCell = latLngToHexCell(fuzzed.fuzzedLat, fuzzed.fuzzedLng, 9);
        const activePod = ms.activePodId ? mem.pods.get(ms.activePodId) : undefined;

        return sendJson(res, 200, {
          authenticated: true, theme: ms.theme, activeSurface: ms.activeSurface,
          session: { userId: u.userId, handle: u.handle, displayName: u.displayName, avatarDataUrl: u.profile.avatarDataUrl, bioStatus: u.bioStatus, cityLabel: u.cityLabel, lat: u.lat, lng: u.lng, isVerifiedAdult: true, campusDomain: u.campusDomain, trustAura: 85, token: ms.token, tier: 'FREE' },
          profile: buildMemProfileView(u, u, ms.curiosityUnlocked),
          notifications: buildMemNotificationsView(u.userId),
          talks: buildMemTalksOverview(u.userId, requestedThreadId),
          nearbyUsers: Array.from(mem.usersById.values()).filter((p) => p.userId !== u.userId).map((p) => ({ userId: p.userId, handle: p.handle, displayName: p.displayName, avatarDataUrl: p.profile.avatarDataUrl, headline: p.profile.headline, workplace: p.profile.workplace, education: p.profile.education, bioStatus: p.bioStatus, cityLabel: p.cityLabel, campusDomain: p.campusDomain, distanceMiles: 0.2 })),
          openPods: Array.from(mem.pods.values()).map((p) => ({ podId: p.podId, title: p.title, quorumLocked: p.quorumLocked, remainingSeconds: Math.max(0, Math.round((p.expiresAtMs - Date.now()) / 1000)), memberCount: p.members.length })),
          radar: {
            centerCell, ringCellCount: hexKRing(centerCell, 1).length, isCuriosityUnlocked: ms.curiosityUnlocked, campusRingActive: ms.campusRingActive,
            capsules: mem.capsules.filter((c) => !ms.campusRingActive || Boolean(c['campusOnly'])).map((c) => {
              const unlocked = c['authorUserId'] === u.userId || ms.curiosityUnlocked;
              return { ...c, isUnlockedForViewer: unlocked, unlockedTopic: unlocked ? c['unlockedTopic'] : '', audioDataUrl: unlocked ? c['audioDataUrl'] : null, mediaDataUrl: unlocked ? c['mediaDataUrl'] : null };
            }),
          },
          pod: activePod ? {
            podId: activePod.podId, title: activePod.title, quorumLocked: activePod.quorumLocked, remainingSeconds: Math.max(0, Math.round((activePod.expiresAtMs - Date.now()) / 1000)), lastBinaryHeartbeatHex: activePod.lastHex,
            participants: activePod.members.map((uid, idx) => {
              const mu = mem.usersById.get(uid), seat = computeCampfireSeatPosition(idx, activePod.members.length);
              const myCast = activePod.ballots.has(`${u.userId}->${uid}`), peerCast = activePod.ballots.has(`${uid}->${u.userId}`);
              return { userId: uid, handle: mu?.handle ?? 'member', displayName: mu?.displayName ?? 'Member', archetype: activePod.hostUserId === uid ? 'Host' : 'Member', trustAura: 85, azimuthDeg: seat.azimuthDeg, stereoPan: seat.stereoPan, isSpeaking: false, myResonateCast: myCast, isMutualSpark: myCast && peerCast };
            }),
            messages: activePod.messages,
          } : { podId: null, title: '', quorumLocked: false, remainingSeconds: 0, lastBinaryHeartbeatHex: '', participants: [], messages: [] },
          musicSync: { activeTrack: mem.musicChecks.get(u.userId) ?? null, matchedListeners: [] },
          showdown: mem.showdown ? { hasActiveShowdown: true, showdownId: mem.showdown.showdownId, metroCode: mem.showdown.metroCode, promptText: mem.showdown.promptText, choiceALabel: mem.showdown.choiceALabel, choiceBLabel: mem.showdown.choiceBLabel, votesA: mem.showdown.votesA, votesB: mem.showdown.votesB, myChoice: mem.showdown.votesByUser.get(u.userId) ?? null, split: computeGoldenSplitBalance(mem.showdown.votesA, mem.showdown.votesB) } : { hasActiveShowdown: false, showdownId: null, votesA: 0, votesB: 0, myChoice: null },
          vault: { capsules: mem.vault.filter((v) => v.userId === u.userId).map((v) => ({ memoryId: v.memoryId, createdLabel: v.createdLabel, peerDisplayName: v.peerDisplayName, memoryKind: v.memoryKind, venueName: v.venueName, spatialCellId: v.spatialCellId, isShredded: v.isShredded })) },
          orbits: {
            innerMax: DUNBAR_INNER_ORBIT_MAX, outerMax: DUNBAR_OUTER_ORBIT_MAX,
            peers: Array.from(mem.orbits.values()).filter((o) => o.userAId === u.userId || o.userBId === u.userId).map((o) => {
              const peerId = o.userAId === u.userId ? o.userBId : o.userAId, pu = mem.usersById.get(peerId);
              return { peerId, handle: pu?.handle ?? 'member', displayName: pu?.displayName ?? 'Friend', tier: o.tier, verifiedCollisions: o.collisions, statusBeacon: pu?.bioStatus ?? 'Connected', nominatedForInner: o.userAId === u.userId ? o.nomA : o.nomB, peerNominatedYou: o.userAId === u.userId ? o.nomB : o.nomA };
            }),
            activeOpenDoorBeacon: mem.beacons.get(u.userId) ?? null,
          },
          partnerPortal: { venues: Array.from(mem.venues.values()) },
        });
      }

      // ── AUTHENTICATED ROUTES (POSTGRESQL) ──
      if (usePg) {
        const sess = await db.resolveSession(rawToken);
        if (!sess) return sendJson(res, 401, { error: 'Please sign in first' });
        const body = req.method === 'POST' ? await readJsonBody(req) : {};

        if (url === '/api/navigate') { const surfaceId = String(body['surfaceId'] ?? 'radar') as ConsumerSurfaceId; await db.updateSessionPrefs(sess.user.token, { activeSurface: surfaceId }); return sendJson(res, 200, { activeSurface: surfaceId }); }
        if (url === '/api/radar/campus-ring') { const next = !sess.campusRingActive; await db.updateSessionPrefs(sess.user.token, { campusRingActive: next }); return sendJson(res, 200, { campusRingActive: next }); }
        if (url === '/api/radar/curiosity-gate') { const unlocked = Boolean(body['unlocked'] ?? true); await db.updateSessionPrefs(sess.user.token, { curiosityUnlocked: unlocked }); return sendJson(res, 200, { isCuriosityUnlocked: unlocked }); }
        if (url === '/api/media/sign') {
          const allowedKinds: FlareMediaKind[] = ['avatar', 'cover', 'post_image', 'voice_audio', 'video'];
          const kind = allowedKinds.includes(body['kind'] as FlareMediaKind)
            ? (body['kind'] as FlareMediaKind)
            : 'video';
          const flipHorizontal = Boolean(body['flipHorizontal']);
          return sendJson(res, 200, generateSignedCloudinaryUpload(kind, { flipHorizontal }));
        }
        if (url === '/api/flare/edit') {
          return sendJson(
            res,
            200,
            await db.editFlarePost(sess, String(body['capsuleId'] ?? ''), String(body['topicText'] ?? body['text'] ?? '')),
          );
        }
        if (url === '/api/push/register') {
          return sendJson(
            res,
            200,
            await db.registerPushToken(
              { userId: sess.user.userId },
              String(body['token'] ?? ''),
              String(body['platform'] ?? 'android'),
            ),
          );
        }
        if (url === '/api/flare/delete') {
          return sendJson(res, 200, await db.deleteFlarePost(sess, String(body['capsuleId'] ?? '')));
        }
        if (req.method === 'GET' && url === '/api/flare/post') {
          const cid = String(searchParams.get('capsuleId') ?? '').trim();
          return sendJson(res, 200, await db.getSingleFlarePost(sess, cid));
        }
        if (url === '/api/report') {
          const rawKind = String(body['targetKind'] ?? 'post');
          const targetKind =
            rawKind === 'voice_abuse' ? 'voice_abuse' : rawKind === 'pod_message' ? 'pod_message' : 'post';
          const uploadedEvidence =
            typeof body['audioEvidenceUrl'] === 'string' && body['audioEvidenceUrl'].startsWith('data:audio/')
              ? await uploadMediaSmartCompressed(body['audioEvidenceUrl'], 'voice_audio')
              : typeof body['audioEvidenceUrl'] === 'string'
                ? body['audioEvidenceUrl']
                : null;
          return sendJson(
            res,
            200,
            await db.submitContentReport(sess, {
              targetKind,
              targetId: String(body['targetId'] ?? ''),
              reasonCode: String(body['reasonCode'] ?? 'ABUSIVE_LANGUAGE'),
              audioEvidenceUrl: uploadedEvidence,
              reportedText: typeof body['reportedText'] === 'string' ? body['reportedText'] : null,
            }),
          );
        }
        if (url === '/api/radar/drop-flare') {
          const samples: KeystrokeSample[] | undefined = Array.isArray(body['keystrokeSamples']) ? body['keystrokeSamples'].map((s: Record<string, unknown>) => ({ deltaMs: Number(s['deltaMs'] ?? 80), charsInserted: Number(s['charsInserted'] ?? 1) })) : undefined;
          const modality =
            body['modality'] === 'VOICE_WAVEFORM'
              ? 'VOICE_WAVEFORM'
              : body['modality'] === 'DUAL_LIVE_LENS'
                ? 'DUAL_LIVE_LENS'
                : body['modality'] === 'LIVE_VIDEO'
                  ? 'LIVE_VIDEO'
                  : 'LIVE_KEYSTROKE';
          const rawMediaList: string[] = Array.isArray(body['mediaUrls'])
            ? (body['mediaUrls'] as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 4)
            : typeof body['mediaDataUrl'] === 'string' && body['mediaDataUrl']
              ? [body['mediaDataUrl']]
              : [];
          const flippedFlags: boolean[] = Array.isArray(body['mediaFlipped'])
            ? (body['mediaFlipped'] as unknown[]).map((b) => Boolean(b))
            : [];
          const uploadedMediaUrls = (
            await Promise.all(
              rawMediaList.map((rawImg, idx) =>
                uploadMediaSmartCompressed(rawImg, 'post_image', { flipHorizontal: Boolean(flippedFlags[idx]) }),
              ),
            )
          ).filter((u): u is string => typeof u === 'string' && u.length > 0);

          const created = await db.createFlareDrop(sess, {
            topicText: String(body['topicText'] ?? ''),
            modality,
            campusOnly: Boolean(body['campusOnly']), pasteDetected: Boolean(body['pasteDetected']), keystrokeSamples: samples,
            audioDataUrl: await uploadMediaSmartCompressed(
              typeof body['audioDataUrl'] === 'string' ? body['audioDataUrl'] : null,
              'voice_audio',
            ),
            audioDurationSec: Number(body['audioDurationSec'] ?? 0),
            mediaDataUrl: uploadedMediaUrls[0] ?? null,
            mediaUrls: uploadedMediaUrls,
            videoDataUrl: await uploadMediaSmartCompressed(
              typeof body['videoDataUrl'] === 'string' ? body['videoDataUrl'] : null,
              'video',
            ),
            videoDurationSec: Number(body['videoDurationSec'] ?? 0),
          });
          return sendJson(res, 200, { ...created, isCuriosityUnlocked: true });
        }
        if (url === '/api/pod/join') return sendJson(res, 200, await db.joinPod(sess, String(body['podId'] ?? '')));
        if (url === '/api/pod/voice-token') {
          const podId = String(body['podId'] || sess.activePodId || '').trim();
          if (!podId) return sendJson(res, 400, { error: 'Pod ID is required.' });
          return sendJson(res, 200, mintLiveKitJwt(sess.user.userId, sess.user.displayName, podId));
        }
        if (url === '/api/pod/quorum-hold') return sendJson(res, 200, await db.holdPodQuorum(sess, String(body['podId'] || sess.activePodId || '')));
        if (url === '/api/pod/message') return sendJson(res, 200, await db.sendPodMessage(sess, String(body['podId'] || sess.activePodId || ''), String(body['text'] ?? '')));
        if (url === '/api/pod/resonate') return sendJson(res, 200, await db.castPodResonate(sess, String(body['podId'] || sess.activePodId || ''), String(body['targetUserId'] ?? '')));
        if (url === '/api/sync/evaluate') return sendJson(res, 200, await db.broadcastSoundtrackSync(sess, { trackTitle: String(body['trackTitle'] ?? body['myIsrc'] ?? ''), isrc: String(body['myIsrc'] ?? body['trackTitle'] ?? ''), offsetSec: Number(body['myOffsetSec'] ?? 0) }));
        if (url === '/api/showdown/create') return sendJson(res, 200, await db.createShowdownSession({ metroCode: String(body['metroCode'] ?? 'DAC'), promptText: String(body['promptText'] ?? ''), choiceALabel: String(body['choiceALabel'] ?? ''), choiceBLabel: String(body['choiceBLabel'] ?? '') }));
        if (url === '/api/showdown/vote') return sendJson(res, 200, await db.voteShowdown(sess, String(body['showdownId'] ?? ''), body['choice'] === 'B' ? 'B' : 'A'));
        if (url === '/api/showdown/pod-pass/mint') return sendJson(res, 200, await db.mintPodPass(sess));
        if (url === '/api/showdown/pod-pass/redeem') return sendJson(res, 200, await db.redeemPodPass(sess, String(body['passToken'] ?? '')));
        if (url === '/api/vault/seal') {
          const allowed: ConstellationMemoryPayload['memoryKind'][] = ['cosmic_glitch', 'soundtrack_sync', 'safe_haven_meetup', 'pod_communion'];
          const kind = allowed.includes(body['memoryKind'] as ConstellationMemoryPayload['memoryKind']) ? (body['memoryKind'] as ConstellationMemoryPayload['memoryKind']) : 'pod_communion';
          return sendJson(res, 200, await db.sealMemory(sess, { peerUserId: typeof body['peerUserId'] === 'string' ? body['peerUserId'] : undefined, peerDisplayName: String(body['peerDisplayName'] ?? ''), venueName: String(body['venueName'] ?? ''), memoryKind: kind, reflectionsText: String(body['reflectionsText'] ?? '') }));
        }
        if (url === '/api/vault/open') return sendJson(res, 200, await db.openMemory(sess, String(body['memoryId'] ?? '')));
        if (url === '/api/vault/shred') return sendJson(res, 200, await db.shredUserVaultMemories(sess));
        if (url === '/api/orbits/nominate') return sendJson(res, 200, await db.nominateInnerOrbit(sess, String(body['peerId'] ?? '')));
        if (url === '/api/orbits/open-door') return sendJson(res, 200, await db.armOpenDoor(sess, String(body['peerId'] ?? ''), String(body['intent'] ?? 'Coffee')));
        if (url === '/api/orbits/alibi') return sendJson(res, 200, await db.triggerAlibiCall(sess, body['persona'] === 'MOM' || body['persona'] === 'TEAM_LEAD' ? body['persona'] : 'ROOMMATE'));
        if (url === '/api/partner/register') return sendJson(res, 200, await db.registerPartnerCafe(sess, { orgName: String(body['orgName'] ?? ''), billingEmail: String(body['billingEmail'] ?? ''), venueName: String(body['venueName'] ?? ''), metroCode: String(body['metroCode'] ?? 'DAC'), addressLine: String(body['addressLine'] ?? ''), perkSummary: String(body['perkSummary'] ?? ''), cpaBidCents: Number(body['cpaBidCents'] ?? 500), dailyBudgetCents: Number(body['dailyBudgetCents'] ?? 10000) }));
        if (url === '/api/partner/bid') {
          try { return sendJson(res, 200, await db.updatePartnerBid(sess, String(body['venueId'] ?? ''), Number(body['bidCents'] ?? 500))); }
          catch (err) {
            const rawMsg = err instanceof Error ? err.message : '';
            const isForbidden = (err as { code?: string })?.code === 'FORBIDDEN_TENANT_ACCESS' || rawMsg.includes('FORBIDDEN_TENANT_ACCESS');
            return sendJson(res, isForbidden ? 403 : 400, { error: toHumanErrorMessage(err) });
          }
        }
        if (url === '/api/partner/checkin') return sendJson(res, 200, await db.checkinAtPartnerVenue(sess, String(body['venueId'] ?? ''), Number(body['timeDeltaMs'] ?? 1500)));
        if (req.method === 'GET' && url === '/api/notifications') {
          return sendJson(res, 200, await db.listNotifications(sess));
        }
        if (req.method === 'POST' && url === '/api/notifications/read') {
          const nid = typeof body['notificationId'] === 'string' ? body['notificationId'] : undefined;
          return sendJson(res, 200, await db.markNotificationsRead(sess, nid));
        }
        if (req.method === 'POST' && url === '/api/notifications/clear') {
          return sendJson(res, 200, await db.clearNotifications(sess, Boolean(body['all'])));
        }
        if (req.method === 'GET' && url === '/api/profile/me') {
          return sendJson(res, 200, await db.getUserProfileByHandle(sess, sess.user.handle));
        }
        if (req.method === 'GET' && (url === '/api/profile/view' || url.startsWith('/api/profile/u/'))) {
          const targetHandle = url.startsWith('/api/profile/u/')
            ? decodeURIComponent(url.slice('/api/profile/u/'.length))
            : String(searchParams.get('handle') ?? '');
          try {
            return sendJson(res, 200, await db.getUserProfileByHandle(sess, targetHandle));
          } catch (err) {
            const rawMsg = err instanceof Error ? err.message : '';
            return sendJson(res, rawMsg.includes('not found') ? 404 : 400, { error: toHumanErrorMessage(err) });
          }
        }
        if (req.method === 'GET' && url === '/api/profile/search') {
          const q = String(searchParams.get('q') ?? '');
          return sendJson(res, 200, { results: await db.searchDirectoryProfiles(sess, q) });
        }
        if (req.method === 'POST' && url === '/api/profile/update') {
          const patch: ProfileUpdateInput = {
            displayName: body['displayName'] !== undefined ? String(body['displayName']) : undefined,
            bioStatus: body['bioStatus'] !== undefined ? String(body['bioStatus']) : undefined,
            cityLabel: body['cityLabel'] !== undefined ? String(body['cityLabel']) : undefined,
            avatarDataUrl:
              body['avatarDataUrl'] !== undefined
                ? body['avatarDataUrl'] === null
                  ? null
                  : (await uploadMediaSmartCompressed(String(body['avatarDataUrl']), 'avatar')) ?? String(body['avatarDataUrl'])
                : undefined,
            coverPhotoDataUrl:
              body['coverPhotoDataUrl'] !== undefined
                ? body['coverPhotoDataUrl'] === null
                  ? null
                  : (await uploadMediaSmartCompressed(String(body['coverPhotoDataUrl']), 'cover')) ?? String(body['coverPhotoDataUrl'])
                : undefined,
            headline: body['headline'] !== undefined ? String(body['headline']) : undefined,
            bio: body['bio'] !== undefined ? String(body['bio']) : undefined,
            gender: body['gender'] !== undefined ? ((body['gender'] as ProfileGender) ?? null) : undefined,
            pronouns: body['pronouns'] !== undefined ? String(body['pronouns']) : undefined,
            birthday:
              body['birthday'] !== undefined
                ? body['birthday'] === null
                  ? null
                  : String(body['birthday'])
                : undefined,
            relationshipStatus:
              body['relationshipStatus'] !== undefined
                ? ((body['relationshipStatus'] as ProfileRelationshipStatus) ?? null)
                : undefined,
            workplace: body['workplace'] !== undefined ? String(body['workplace']) : undefined,
            jobTitle: body['jobTitle'] !== undefined ? String(body['jobTitle']) : undefined,
            education: body['education'] !== undefined ? String(body['education']) : undefined,
            highSchool: body['highSchool'] !== undefined ? String(body['highSchool']) : undefined,
            hometown: body['hometown'] !== undefined ? String(body['hometown']) : undefined,
            website: body['website'] !== undefined ? String(body['website']) : undefined,
            phone: body['phone'] !== undefined ? String(body['phone']) : undefined,
            languages: body['languages'] !== undefined ? String(body['languages']) : undefined,
            interests: body['interests'] !== undefined ? String(body['interests']) : undefined,
            profileVisibility:
              body['profileVisibility'] !== undefined
                ? (String(body['profileVisibility']) as ProfileVisibility)
                : undefined,
            showContactInfo:
              body['showContactInfo'] !== undefined ? Boolean(body['showContactInfo']) : undefined,
          };
          const updatedProfile = await db.updateUserProfile(sess, patch);
          return sendJson(res, 200, {
            profile: updatedProfile,
            user: {
              ...sess.user,
              displayName: updatedProfile.displayName,
              bioStatus: updatedProfile.bioStatus,
              cityLabel: updatedProfile.cityLabel,
              avatarDataUrl: updatedProfile.avatarDataUrl,
            },
          });
        }
        if (req.method === 'GET' && url === '/api/talks') {
          const tid = searchParams.get('threadId')?.trim() || null;
          return sendJson(res, 200, await db.getTalksOverview(sess, tid));
        }
        if (req.method === 'POST' && url === '/api/talks/open') {
          const out = await db.openOrEnsureTalkThread(sess, String(body['peerHandleOrUserId'] ?? ''));
          if (body['navigate']) {
            await db.updateSessionPrefs(sess.user.token, { activeSurface: 'talks' });
          }
          await db.markTalkRead(sess, out.threadId);
          return sendJson(res, 200, out);
        }
        if (req.method === 'POST' && url === '/api/talks/send') {
          const sent = await db.sendTalkMessage(sess, {
            threadId: typeof body['threadId'] === 'string' ? body['threadId'] : undefined,
            peerHandleOrUserId: typeof body['peerHandleOrUserId'] === 'string' ? body['peerHandleOrUserId'] : undefined,
            clientMsgId: typeof body['clientMsgId'] === 'string' ? body['clientMsgId'] : undefined,
            kind: body['kind'] === 'VOICE' ? 'VOICE' : body['kind'] === 'PHOTO' ? 'PHOTO' : 'TEXT',
            text: typeof body['text'] === 'string' ? body['text'] : '',
            audioDataUrl: await uploadMediaSmartCompressed(
              typeof body['audioDataUrl'] === 'string' ? body['audioDataUrl'] : null,
              'voice_audio'
            ),
            audioDurationSec: Number(body['audioDurationSec'] ?? 0),
            mediaDataUrl: await uploadMediaSmartCompressed(
              typeof body['mediaDataUrl'] === 'string' ? body['mediaDataUrl'] : null,
              'post_image'
            ),
            replyToMessageId: typeof body['replyToMessageId'] === 'string' ? body['replyToMessageId'] : null,
          });
          if ((sseClientsByUser.get(sent.peerUserId)?.size ?? 0) > 0) {
            await db.ackTalkDelivered(sent.peerUserId, sent.threadId);
          }
          pushSseEvent(sent.peerUserId, { type: 'message', threadId: sent.threadId, messageId: sent.messageId, seq: sent.seq });
          return sendJson(res, 200, sent);
        }
        if (req.method === 'POST' && url === '/api/talks/delivered') {
          const tid = typeof body['threadId'] === 'string' ? body['threadId'] : undefined;
          const acks = await db.ackTalkDelivered(sess.user.userId, tid);
          for (const a of acks) pushSseEvent(a.senderUserId, { type: 'receipt', state: 'DELIVERED', threadId: a.threadId });
          return sendJson(res, 200, { deliveredCount: acks.length });
        }
        if (req.method === 'POST' && url === '/api/talks/read') {
          const out = await db.markTalkRead(sess, String(body['threadId'] ?? ''));
          pushSseEvent(out.peerUserId, { type: 'receipt', state: 'READ', threadId: out.threadId, seq: out.readSeq });
          return sendJson(res, 200, out);
        }
        if (req.method === 'POST' && url === '/api/talks/knock') {
          const rawAct = String(body['action'] ?? 'ACCEPT').toUpperCase();
          const action: 'ACCEPT' | 'DECLINE' | 'BLOCK' = rawAct === 'BLOCK' ? 'BLOCK' : rawAct === 'DECLINE' ? 'DECLINE' : 'ACCEPT';
          const out = await db.respondToTalkKnock(sess, String(body['threadId'] ?? ''), action);
          pushSseEvent(out.peerUserId, { type: 'knock', action, threadId: out.threadId });
          return sendJson(res, 200, out);
        }
        if (req.method === 'POST' && url === '/api/talks/unblock') {
          return sendJson(res, 200, await db.unblockTalkThread(sess, String(body['threadId'] ?? '')));
        }
        if (req.method === 'POST' && url === '/api/talks/pin') {
          return sendJson(res, 200, await db.toggleTalkPin(sess, String(body['threadId'] ?? '')));
        }
        if (req.method === 'POST' && url === '/api/talks/react') {
          const code = String(body['reactionCode'] ?? 'spark') as DmReactionCode;
          const out = await db.reactTalkMessage(sess, String(body['messageId'] ?? ''), code);
          pushSseEvent(out.peerUserId, { type: 'reaction', threadId: out.threadId });
          return sendJson(res, 200, out);
        }
        if (req.method === 'POST' && url === '/api/talks/edit') {
          const out = await db.editTalkMessage(sess, String(body['messageId'] ?? ''), String(body['text'] ?? ''));
          pushSseEvent(out.peerUserId, { type: 'edit', threadId: out.threadId });
          return sendJson(res, 200, out);
        }
        if (req.method === 'POST' && url === '/api/talks/unsend') {
          const out = await db.unsendTalkMessage(sess, String(body['messageId'] ?? ''));
          pushSseEvent(out.peerUserId, { type: 'unsend', threadId: out.threadId });
          return sendJson(res, 200, out);
        }
        if (req.method === 'POST' && url === '/api/talks/typing') {
          const tid = String(body['threadId'] ?? '');
          const isTyping = Boolean(body['isTyping']);
          const out = await db.setTalkTyping(sess, tid, isTyping);
          pushSseEvent(out.peerUserId, { type: 'typing', threadId: tid, isTyping });
          return sendJson(res, 200, { ok: true });
        }
        return sendJson(res, 404, { error: 'Page or action not found.' });
      }

      // ── IN-MEMORY FALLBACK HANDLERS (Unit Tests) ──
      const ms = rawToken ? mem.sessions.get(rawToken) : undefined;
      const u = ms ? mem.usersById.get(ms.userId) : undefined;
      if (!ms || !u) return sendJson(res, 401, { error: 'Sign in to continue.' });
      const body = req.method === 'POST' ? await readJsonBody(req) : {};

      if (url === '/api/navigate') { ms.activeSurface = String(body['surfaceId'] ?? 'radar') as ConsumerSurfaceId; return sendJson(res, 200, { activeSurface: ms.activeSurface }); }
      if (url === '/api/radar/campus-ring') { ms.campusRingActive = !ms.campusRingActive; return sendJson(res, 200, { campusRingActive: ms.campusRingActive }); }
      if (url === '/api/radar/curiosity-gate') { ms.curiosityUnlocked = Boolean(body['unlocked'] ?? true); return sendJson(res, 200, { isCuriosityUnlocked: ms.curiosityUnlocked }); }
      if (url === '/api/radar/drop-flare') {
        if (body['pasteDetected']) return sendJson(res, 400, { error: 'Copy-paste is disabled for live posts. Type your own thought.' });
        if (Array.isArray(body['keystrokeSamples']) && body['keystrokeSamples'].length >= 4) {
          const v = verifyKeystrokeKinematics(body['keystrokeSamples'].map((s: Record<string, unknown>) => ({ deltaMs: Number(s['deltaMs'] ?? 80), charsInserted: Number(s['charsInserted'] ?? 1) })));
          if (!v.isAuthenticHuman) return sendJson(res, 400, { error: 'Unusual typing pattern detected. Type naturally without pasting.' });
        }
        const modality = body['modality'] === 'VOICE_WAVEFORM' ? 'VOICE_WAVEFORM' : body['modality'] === 'DUAL_LIVE_LENS' ? 'DUAL_LIVE_LENS' : 'LIVE_KEYSTROKE';
        const topicText = String(body['topicText'] ?? '').trim();
        const rawAudioDataUrl = typeof body['audioDataUrl'] === 'string' ? body['audioDataUrl'] : null;
        const rawMediaDataUrl = typeof body['mediaDataUrl'] === 'string' ? body['mediaDataUrl'] : null;
        if (modality === 'VOICE_WAVEFORM' && (!rawAudioDataUrl || !rawAudioDataUrl.startsWith('data:audio/'))) return sendJson(res, 400, { error: 'Record a voice note before posting.' });
        if (modality === 'DUAL_LIVE_LENS' && (!rawMediaDataUrl || !rawMediaDataUrl.startsWith('data:image/'))) return sendJson(res, 400, { error: 'Capture a live camera photo before posting.' });
        if (modality === 'LIVE_KEYSTROKE' && topicText.length < 4) return sendJson(res, 400, { error: 'Write at least 4 characters before posting.' });

        const audioDataUrl = await uploadMediaSmartCompressed(rawAudioDataUrl, 'voice_audio');
        const mediaDataUrl = await uploadMediaSmartCompressed(rawMediaDataUrl, 'post_image');

        const podId = `pod_${randomBytes(5).toString('hex')}`, capsuleId = `cap_${randomBytes(5).toString('hex')}`, cell = latLngToHexCell(u.lat, u.lng, 9);
        mem.pods.set(podId, { podId, title: topicText || `${u.displayName}'s Pod`, hostUserId: u.userId, quorumLocked: false, expiresAtMs: Date.now() + 2700_000, lastHex: '', members: [u.userId], messages: [], ballots: new Set() });
        mem.capsules.unshift({ capsuleId, podId, cellId: cell.cellId, kind: body['campusOnly'] ? 'campus' : 'pod', title: topicText || `${u.displayName}'s Pod`, authorUserId: u.userId, authorDisplayName: u.displayName, authorHandle: u.handle, authorAvatarDataUrl: u.profile.avatarDataUrl, authorLocationLabel: u.cityLabel, maskedPreview: 'Hidden', unlockedTopic: topicText || 'Voice Flare', participantCount: 1, distanceMiles: 0.1, campusOnly: Boolean(body['campusOnly']), modality, audioDataUrl, audioDurationSec: Number(body['audioDurationSec'] ?? 0), mediaDataUrl, createdAtUnixMs: Date.now() });
        ms.curiosityUnlocked = true; ms.activePodId = podId;
        return sendJson(res, 200, { capsuleId, podId, isCuriosityUnlocked: true });
      }
      if (url === '/api/pod/join') {
        const podId = String(body['podId'] ?? ''), pod = mem.pods.get(podId);
        if (!pod) return sendJson(res, 404, { error: 'This pod has ended or is no longer available.' });
        const wasMember = pod.members.includes(u.userId);
        if (!wasMember) {
          pod.members.push(u.userId);
          if (pod.hostUserId && pod.hostUserId !== u.userId) {
            pushMemNotification({
              recipientUserId: pod.hostUserId,
              actorUserId: u.userId,
              kind: 'pod_join',
              title: 'New member joined your pod',
              body: `${u.displayName} (@${u.handle}) joined "${pod.title}".`,
              targetSurface: 'pod-room',
              targetPodId: podId,
            });
          }
        }
        ms.activePodId = podId; ms.activeSurface = 'pod-room';
        return sendJson(res, 200, { podId });
      }
      if (url === '/api/pod/quorum-hold') {
        const podId = String(body['podId'] || ms.activePodId || ''), pod = mem.pods.get(podId);
        if (!pod) return sendJson(res, 404, { error: 'Join an active pod first.' });
        const out = router.triggerQuorumResonanceLock(podId);
        if (!pod.quorumLocked) { pod.quorumLocked = true; pod.expiresAtMs += 900_000; }
        pod.lastHex = out.wireHexPreview;
        for (const memberId of pod.members) {
          if (memberId !== u.userId) {
            pushMemNotification({
              recipientUserId: memberId,
              actorUserId: u.userId,
              kind: 'pod_quorum',
              title: 'Pod extended +15m',
              body: `${u.displayName} activated a +15 minute extension for your live pod.`,
              targetSurface: 'pod-room',
              targetPodId: podId,
            });
          }
        }
        return sendJson(res, 200, { locked: true, remainingSeconds: Math.round((pod.expiresAtMs - Date.now()) / 1000), wireHexPreview: out.wireHexPreview });
      }
      if (url === '/api/pod/message') {
        const podId = String(body['podId'] || ms.activePodId || '');
        const pod = mem.pods.get(podId);
        if (!pod) return sendJson(res, 404, { error: 'Join an active pod before sending a message.' });
        const messageId = `msg_${randomBytes(4).toString('hex')}`;
        const cleanMsg = String(body['text'] ?? '').trim();
        pod.messages.push({ messageId, senderUserId: u.userId, senderName: u.displayName, text: cleanMsg, sentAtLabel: 'Now' });
        for (const memberId of pod.members) {
          if (memberId !== u.userId) {
            pushMemNotification({
              recipientUserId: memberId,
              actorUserId: u.userId,
              kind: 'pod_message',
              title: `Message from ${u.displayName}`,
              body: cleanMsg.slice(0, 110),
              targetSurface: 'pod-room',
              targetPodId: podId,
            });
          }
        }
        return sendJson(res, 200, { messageId });
      }
      if (url === '/api/pod/resonate') {
        const pod = mem.pods.get(String(body['podId'] || ms.activePodId || '')), targetId = String(body['targetUserId'] ?? '');
        if (!pod || targetId === u.userId) return sendJson(res, 400, { error: 'Select another pod member to spark with.' });
        pod.ballots.add(`${u.userId}->${targetId}`);
        const isMutualSpark = pod.ballots.has(`${targetId}->${u.userId}`);
        if (isMutualSpark) {
          const [aId, bId] = [u.userId, targetId].sort() as [string, string];
          mem.orbits.set(`${aId}:${bId}`, { userAId: aId, userBId: bId, tier: 'OUTER', collisions: 1, nomA: false, nomB: false });
          const targetUser = mem.usersById.get(targetId);
          pushMemNotification({
            recipientUserId: targetId,
            actorUserId: u.userId,
            kind: 'mutual_spark',
            title: 'Mutual Spark Matched!',
            body: `You and ${u.displayName} sparked mutually and joined each other's Close Circle.`,
            targetSurface: 'orbits',
          });
          pushMemNotification({
            recipientUserId: u.userId,
            actorUserId: targetId,
            kind: 'mutual_spark',
            title: 'Mutual Spark Matched!',
            body: `You and ${targetUser?.displayName ?? 'Member'} sparked mutually and joined each other's Close Circle.`,
            targetSurface: 'orbits',
          });
        }
        return sendJson(res, 200, { isMutualSpark });
      }
      if (url === '/api/sync/evaluate') {
        const trackTitle = String(body['trackTitle'] ?? body['myIsrc'] ?? '').trim();
        const isrc = String(body['myIsrc'] ?? trackTitle).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        const offsetSec = Number(body['myOffsetSec'] ?? 0);
        mem.musicChecks.set(u.userId, { userId: u.userId, displayName: u.displayName, trackTitle, isrc, offsetSec });
        const matchedListeners = Array.from(mem.musicChecks.values()).filter((m) => m.userId !== u.userId && m.isrc === isrc && Math.abs(m.offsetSec - offsetSec) <= 5.0).map((m) => ({ userId: m.userId, displayName: m.displayName, offsetSec: m.offsetSec, deltaSec: Math.abs(m.offsetSec - offsetSec) }));
        if (matchedListeners.length > 0) {
          const musicPodId = `pod_music_${isrc.toLowerCase().slice(0, 12)}`;
          if (!mem.pods.has(musicPodId)) {
            mem.pods.set(musicPodId, { podId: musicPodId, title: `Music Twin Pod: ${trackTitle || isrc}`, hostUserId: u.userId, quorumLocked: false, expiresAtMs: Date.now() + 2700_000, lastHex: '', members: [u.userId], messages: [], ballots: new Set() });
          }
          for (const m of matchedListeners) {
            pushMemNotification({
              recipientUserId: m.userId,
              actorUserId: u.userId,
              kind: 'music_sync',
              title: 'Music Sync Match!',
              body: `${u.displayName} is listening to "${trackTitle || isrc}" within 5 seconds of you.`,
              targetSurface: 'pod-room',
              targetPodId: musicPodId,
            });
          }
        }
        return sendJson(res, 200, { isSynced: matchedListeners.length > 0, matchedListeners });
      }
      if (url === '/api/showdown/create') {
        const showdownId = `shd_${randomBytes(4).toString('hex')}`;
        const promptText = String(body['promptText'] ?? '');
        const choiceALabel = String(body['choiceALabel'] ?? '');
        const choiceBLabel = String(body['choiceBLabel'] ?? '');
        mem.showdown = { showdownId, metroCode: String(body['metroCode'] ?? 'DAC'), promptText, choiceALabel, choiceBLabel, votesA: 0, votesB: 0, votesByUser: new Map() };
        for (const targetU of mem.usersById.values()) {
          if (targetU.userId !== u.userId) {
            pushMemNotification({
              recipientUserId: targetU.userId,
              actorUserId: u.userId,
              kind: 'showdown_live',
              title: 'New 9:09 City Poll is live',
              body: `${promptText} (${choiceALabel} vs ${choiceBLabel})`,
              targetSurface: 'showdown',
            });
          }
        }
        return sendJson(res, 200, { showdownId });
      }
      if (url === '/api/showdown/vote') {
        if (!mem.showdown) return sendJson(res, 400, { error: 'There is no active poll right now.' });
        if (mem.showdown.votesByUser.has(u.userId)) return sendJson(res, 400, { error: 'You have already voted in this poll.' });
        const choice: 'A' | 'B' = body['choice'] === 'B' ? 'B' : 'A';
        mem.showdown.votesByUser.set(u.userId, choice);
        if (choice === 'A') mem.showdown.votesA += 1; else mem.showdown.votesB += 1;
        return sendJson(res, 200, { choice, votesA: mem.showdown.votesA, votesB: mem.showdown.votesB });
      }
      if (url === '/api/showdown/pod-pass/mint') {
        let podId = ms.activePodId;
        if (!podId) {
          podId = `pod_inv_${randomBytes(4).toString('hex')}`;
          mem.pods.set(podId, { podId, title: `${u.displayName}'s Pod`, hostUserId: u.userId, quorumLocked: false, expiresAtMs: Date.now() + 2700_000, lastHex: '', members: [u.userId], messages: [], ballots: new Set() });
          ms.activePodId = podId;
        }
        const pass = createEphemeralPodPass(u.userId, podId, 60_000, Date.now());
        mem.passes.set(pass.passToken, { passId: pass.passId, passTokenHash: pass.passTokenHash, targetPodId: podId, expiresAtUnixMs: pass.expiresAtUnixMs, redeemed: false });
        return sendJson(res, 200, pass);
      }
      if (url === '/api/showdown/pod-pass/redeem') {
        const tok = String(body['passToken'] ?? ''), stored = mem.passes.get(tok);
        if (!stored) return sendJson(res, 200, { isValid: false, reason: 'Invalid invite code.' });
        const check = verifyPodPassRedemption(tok, stored.passTokenHash, stored.expiresAtUnixMs, stored.redeemed, Date.now());
        if (check.isValid) { stored.redeemed = true; const pod = mem.pods.get(stored.targetPodId); if (pod && !pod.members.includes(u.userId)) pod.members.push(u.userId); ms.activePodId = stored.targetPodId; }
        return sendJson(res, 200, check);
      }
      if (url === '/api/vault/seal') {
        const memoryId = `mem_${randomBytes(5).toString('hex')}`, cell = latLngToHexCell(u.lat, u.lng, 9);
        const sealed = sealConstellationMemory(WEB_KMS_MASTER_KEY, u.masterDek, { memoryId, userAId: u.userId, userBId: u.userId, memoryKind: 'pod_communion', venueName: String(body['venueName'] ?? ''), spatialCellId: cell.cellId, reflectionsText: String(body['reflectionsText'] ?? ''), recordedAtUnixMs: Date.now() });
        mem.vault.unshift({ memoryId, userId: u.userId, peerDisplayName: String(body['peerDisplayName'] ?? ''), memoryKind: 'pod_communion', venueName: String(body['venueName'] ?? ''), spatialCellId: cell.cellId, sealed, isShredded: false, createdLabel: new Date().toLocaleString() });
        return sendJson(res, 200, { memoryId });
      }
      if (url === '/api/vault/open') {
        const item = mem.vault.find((v) => v.memoryId === body['memoryId'] && v.userId === u.userId);
        if (!item) return sendJson(res, 404, { error: 'Memory could not be found.' });
        if (item.isShredded) return sendJson(res, 400, { error: 'This memory was permanently deleted.' });
        return sendJson(res, 200, { memoryId: item.memoryId, decryptedText: openConstellationMemory(WEB_KMS_MASTER_KEY, u.masterDek, item.sealed).reflectionsText ?? '' });
      }
      if (url === '/api/vault/shred') {
        u.masterDek = randomBytes(24).toString('hex');
        let cnt = 0;
        for (const item of mem.vault) if (item.userId === u.userId && !item.isShredded) { item.isShredded = true; cnt += 1; }
        return sendJson(res, 200, { shreddedCapsulesCount: cnt, jurisdiction: 'US_CCPA_CA_PIPEDA' });
      }
      if (url === '/api/orbits/nominate') {
        const peerId = String(body['peerId'] ?? ''), edge = mem.orbits.get([u.userId, peerId].sort().join(':'));
        if (!edge) return sendJson(res, 404, { error: 'Connection not found in your Close Circle.' });
        const prevTier = edge.tier;
        if (edge.userAId === u.userId) edge.nomA = true; else edge.nomB = true;
        if (edge.nomA && edge.nomB) edge.tier = 'INNER';
        const peerUser = mem.usersById.get(peerId);
        if (edge.tier === 'INNER' && prevTier !== 'INNER') {
          pushMemNotification({
            recipientUserId: peerId,
            actorUserId: u.userId,
            kind: 'inner_circle',
            title: 'Welcome to Close 15!',
            body: `You and ${u.displayName} mutually promoted each other to Close 15.`,
            targetSurface: 'orbits',
          });
          pushMemNotification({
            recipientUserId: u.userId,
            actorUserId: peerId,
            kind: 'inner_circle',
            title: 'Welcome to Close 15!',
            body: `You and ${peerUser?.displayName ?? 'Friend'} mutually promoted each other to Close 15.`,
            targetSurface: 'orbits',
          });
        }
        return sendJson(res, 200, { peerId, displayName: peerUser?.displayName ?? 'Friend', tier: edge.tier });
      }
      if (url === '/api/orbits/open-door') {
        const peerId = String(body['peerId'] ?? ''), pu = mem.usersById.get(peerId), epochSlot = deriveEpochSlot(Date.now(), 900);
        const blindTokenHex = computeBlindPairToken(WEB_BLIND_PAIR_KEY, epochSlot, u.userId, peerId, 'fh3:r8:0:0', 'OPEN_DOOR');
        const fv = Array.from(mem.venues.values())[0];
        const intentLabel = String(body['intent'] ?? 'Coffee');
        const midVenue = fv?.venueName ?? 'Halfway Meetup Point';
        const beacon = { peerName: pu?.displayName ?? 'Friend', intent: intentLabel, epochSlot, blindTokenHex, midpointVenueName: midVenue, midpointAddress: fv?.addressLine ?? u.cityLabel, midpointPerk: fv?.perkSummary ?? '15% off', myTravelMinutes: 6 };
        mem.beacons.set(u.userId, beacon);
        if (pu) {
          pushMemNotification({
            recipientUserId: peerId,
            actorUserId: u.userId,
            kind: 'open_door',
            title: 'Meet Halfway Invite',
            body: `${u.displayName} suggested meeting halfway at ${midVenue} (${intentLabel}).`,
            targetSurface: 'orbits',
          });
        }
        return sendJson(res, 200, beacon);
      }
      if (url === '/api/orbits/alibi') return sendJson(res, 200, router.triggerInteractiveAlibiCall(body['persona'] === 'MOM' || body['persona'] === 'TEAM_LEAD' ? body['persona'] : 'ROOMMATE'));
      if (url === '/api/partner/register') {
        const cpaBidCents = Number(body['cpaBidCents'] ?? 500);
        if (cpaBidCents < 300 || cpaBidCents > 1000) return sendJson(res, 400, { error: 'Check-in bid must be between $3.00 and $10.00.' });
        const venueId = `ven_${randomBytes(4).toString('hex')}`;
        const created = { venueId, orgId: `org_${randomBytes(4).toString('hex')}`, ownerUserId: u.userId, venueName: String(body['venueName'] ?? ''), metroCode: String(body['metroCode'] ?? 'DAC').toUpperCase(), category: 'CAFE_LOUNGE', addressLine: String(body['addressLine'] ?? ''), perkSummary: String(body['perkSummary'] ?? '15% off'), spatialCellId: latLngToHexCell(u.lat, u.lng, 9).cellId, cpaBidCents, dailyBudgetCents: Number(body['dailyBudgetCents'] ?? 10000), dailySpentCents: 0, totalCheckins: 0, fraudBlockedCount: 0 };
        mem.venues.set(venueId, created);
        return sendJson(res, 200, created);
      }
      if (url === '/api/partner/bid') {
        const venue = mem.venues.get(String(body['venueId'] ?? ''));
        if (!venue) return sendJson(res, 404, { error: 'Venue could not be found.' });
        if (venue.ownerUserId !== u.userId) return sendJson(res, 403, { error: 'Only the venue owner can update this bid.' });
        const bidCents = Number(body['bidCents'] ?? 500);
        if (bidCents < 300 || bidCents > 1000) return sendJson(res, 400, { error: 'Check-in bid must be between $3.00 and $10.00.' });
        venue.cpaBidCents = bidCents;
        return sendJson(res, 200, { venueId: venue.venueId, cpaBidCents: bidCents });
      }
      if (url === '/api/partner/checkin') {
        const venue = mem.venues.get(String(body['venueId'] ?? ''));
        if (!venue) return sendJson(res, 404, { error: 'Venue could not be found.' });
        const now = Date.now(), attest = validateDualAttestation({ checkinId: `chk_${randomBytes(4).toString('hex')}`, venueId: venue.venueId, userId: u.userId, userAttestedAtUnixMs: now, venueAttestedAtUnixMs: now + Number(body['timeDeltaMs'] ?? 1500), checkinMethod: 'QR', secretHex: WEB_BLIND_PAIR_KEY });
        if (!attest.isDualAttested) { venue.fraudBlockedCount += 1; return sendJson(res, 200, { isDualAttested: false, cpaChargedCents: 0, fraudFlags: attest.fraudFlags }); }
        const today = new Date().toISOString().slice(0, 10);
        const bidCheck = validateCpaBid({ venueId: venue.venueId, bidCents: venue.cpaBidCents, dailyBudgetCents: venue.dailyBudgetCents, dailySpentCents: venue.dailySpentCents, budgetResetDate: today }, today);
        const charged = bidCheck.isValid ? bidCheck.effectiveBidCents : 0;
        venue.dailySpentCents += charged; venue.totalCheckins += 1;
        return sendJson(res, 200, { isDualAttested: true, cpaChargedCents: charged, fraudFlags: [] });
      }
      if (req.method === 'GET' && url === '/api/profile/me') {
        return sendJson(res, 200, buildMemProfileView(u, u, ms.curiosityUnlocked));
      }
      if (req.method === 'GET' && (url === '/api/profile/view' || url.startsWith('/api/profile/u/'))) {
        const rawTarget = url.startsWith('/api/profile/u/')
          ? decodeURIComponent(url.slice('/api/profile/u/'.length))
          : String(searchParams.get('handle') ?? '');
        const cleanHandle = rawTarget.trim().replace(/^@+/, '').toLowerCase();
        const targetUser = mem.usersByHandle.get(cleanHandle);
        if (!targetUser) return sendJson(res, 404, { error: 'User profile not found.' });
        return sendJson(res, 200, buildMemProfileView(u, targetUser, ms.curiosityUnlocked));
      }
      if (req.method === 'GET' && url === '/api/profile/search') {
        const q = String(searchParams.get('q') ?? '').trim().replace(/^@+/, '').toLowerCase();
        const results = Array.from(mem.usersById.values())
          .filter(
            (m) =>
              !q ||
              m.handle.includes(q) ||
              m.displayName.toLowerCase().includes(q) ||
              m.cityLabel.toLowerCase().includes(q) ||
              m.profile.workplace.toLowerCase().includes(q) ||
              m.profile.education.toLowerCase().includes(q),
          )
          .slice(0, 25)
          .map((m) => ({
            userId: m.userId,
            handle: m.handle,
            displayName: m.displayName,
            avatarDataUrl: m.profile.avatarDataUrl,
            headline: m.profile.headline,
            bioStatus: m.bioStatus,
            cityLabel: m.cityLabel,
            workplace: m.profile.workplace,
            jobTitle: m.profile.jobTitle,
            education: m.profile.education,
            campusDomain: m.campusDomain,
            trustAura: 85,
          }));
        return sendJson(res, 200, { results });
      }
      if (req.method === 'POST' && url === '/api/profile/update') {
        applyMemProfileUpdate(u, body);
        const updatedProfile = buildMemProfileView(u, u, ms.curiosityUnlocked);
        return sendJson(res, 200, {
          profile: updatedProfile,
          user: {
            userId: u.userId,
            handle: u.handle,
            displayName: u.displayName,
            avatarDataUrl: u.profile.avatarDataUrl,
            bioStatus: u.bioStatus,
            cityLabel: u.cityLabel,
            lat: u.lat,
            lng: u.lng,
            isVerifiedAdult: true,
            campusDomain: u.campusDomain,
            trustAura: 85,
            token: ms.token,
            tier: 'FREE',
          },
        });
      }
      if (req.method === 'GET' && url === '/api/notifications') {
        return sendJson(res, 200, buildMemNotificationsView(u.userId));
      }
      if (req.method === 'POST' && url === '/api/notifications/read') {
        const targetNid = typeof body['notificationId'] === 'string' ? body['notificationId'].trim() : '';
        for (const item of mem.notifications) {
          if (item.recipientUserId === u.userId && (!targetNid || item.notificationId === targetNid)) {
            item.isRead = true;
          }
        }
        return sendJson(res, 200, { unreadCount: buildMemNotificationsView(u.userId).unreadCount });
      }
      if (req.method === 'POST' && url === '/api/notifications/clear') {
        const clearAll = Boolean(body['all']);
        mem.notifications = mem.notifications.filter(
          (item) => item.recipientUserId !== u.userId || (!clearAll && !item.isRead),
        );
        return sendJson(res, 200, { unreadCount: buildMemNotificationsView(u.userId).unreadCount });
      }
      if (req.method === 'GET' && url === '/api/talks') {
        const tid = searchParams.get('threadId')?.trim() || null;
        return sendJson(res, 200, buildMemTalksOverview(u.userId, tid));
      }
      if (req.method === 'POST' && url === '/api/talks/open') {
        const out = memOpenOrEnsureTalkThread(u, String(body['peerHandleOrUserId'] ?? ''));
        if (body['navigate']) ms.activeSurface = 'talks';
        memMarkTalkRead(u.userId, out.threadId);
        return sendJson(res, 200, out);
      }
      if (req.method === 'POST' && url === '/api/talks/send') {
        const sent = memSendTalkMessage(u, body);
        pushSseEvent(sent.peerUserId, { type: 'message', threadId: sent.threadId, messageId: sent.messageId, seq: sent.seq });
        return sendJson(res, 200, sent);
      }
      if (req.method === 'POST' && url === '/api/talks/delivered') {
        const tid = typeof body['threadId'] === 'string' ? body['threadId'] : undefined;
        const acks = memAckTalkDelivered(u.userId, tid);
        for (const a of acks) pushSseEvent(a.senderUserId, { type: 'receipt', state: 'DELIVERED', threadId: a.threadId });
        return sendJson(res, 200, { deliveredCount: acks.length });
      }
      if (req.method === 'POST' && url === '/api/talks/read') {
        const out = memMarkTalkRead(u.userId, String(body['threadId'] ?? ''));
        pushSseEvent(out.peerUserId, { type: 'receipt', state: 'READ', threadId: out.threadId, seq: out.readSeq });
        return sendJson(res, 200, out);
      }
      if (req.method === 'POST' && url === '/api/talks/knock') {
        const tid = String(body['threadId'] ?? '');
        const thread = mem.dmThreadsById.get(tid);
        if (!thread || (u.userId !== thread.lowId && u.userId !== thread.highId)) {
          return sendJson(res, 404, { error: 'Conversation not found.' });
        }
        const peerUserId = u.userId === thread.lowId ? thread.highId : thread.lowId;
        const rawAct = String(body['action'] ?? 'ACCEPT').toUpperCase();
        if (rawAct === 'BLOCK') {
          thread.status = 'BLOCKED';
          thread.blockedByUserId = u.userId;
          const mp = thread.participants.get(u.userId)!;
          mp.folder = 'ARCHIVED';
          mp.unreadCount = 0;
          pushSseEvent(peerUserId, { type: 'knock', action: 'BLOCK', threadId: tid });
          return sendJson(res, 200, { threadId: tid, peerUserId, status: 'BLOCKED' });
        }
        if (rawAct === 'DECLINE') {
          thread.status = 'DECLINED';
          const mp = thread.participants.get(u.userId)!;
          mp.folder = 'ARCHIVED';
          mp.unreadCount = 0;
          return sendJson(res, 200, { threadId: tid, peerUserId, status: 'DECLINED' });
        }
        thread.status = 'CIRCLE_ACTIVE';
        thread.blockedByUserId = null;
        for (const p of thread.participants.values()) p.folder = 'CIRCLE';
        pushMemNotification({
          recipientUserId: peerUserId,
          actorUserId: u.userId,
          kind: 'dm_accepted',
          title: 'Knock accepted!',
          body: `${u.displayName} (@${u.handle}) accepted your Knock. You can now talk freely.`,
          targetSurface: 'talks',
        });
        pushSseEvent(peerUserId, { type: 'knock', action: 'ACCEPT', threadId: tid });
        return sendJson(res, 200, { threadId: tid, peerUserId, status: 'CIRCLE_ACTIVE' });
      }
      if (req.method === 'POST' && url === '/api/talks/unblock') {
        const tid = String(body['threadId'] ?? '');
        const thread = mem.dmThreadsById.get(tid);
        if (thread && thread.blockedByUserId === u.userId) {
          thread.status = 'CIRCLE_ACTIVE';
          thread.blockedByUserId = null;
          const mp = thread.participants.get(u.userId);
          if (mp) mp.folder = 'CIRCLE';
        }
        return sendJson(res, 200, { threadId: tid, status: 'CIRCLE_ACTIVE' });
      }
      if (req.method === 'POST' && url === '/api/talks/pin') {
        const tid = String(body['threadId'] ?? '');
        const thread = mem.dmThreadsById.get(tid);
        const mp = thread?.participants.get(u.userId);
        if (!mp) return sendJson(res, 404, { error: 'Conversation not found.' });
        mp.isPinned = !mp.isPinned;
        return sendJson(res, 200, { isPinned: mp.isPinned });
      }
      if (req.method === 'POST' && url === '/api/talks/react') {
        const mid = String(body['messageId'] ?? '');
        const code = String(body['reactionCode'] ?? 'spark') as DmReactionCode;
        if (!ALLOWED_DM_REACTIONS.has(code)) return sendJson(res, 400, { error: 'Choose a valid reaction.' });
        const ref = mem.dmMessagesById.get(mid);
        const thread = ref ? mem.dmThreadsById.get(ref.threadId) : undefined;
        if (!ref || !thread || (u.userId !== thread.lowId && u.userId !== thread.highId)) {
          return sendJson(res, 404, { error: 'Message not found.' });
        }
        const msg = (mem.dmMessagesByThread.get(ref.threadId) ?? []).find((m) => m.messageId === mid);
        if (!msg || msg.unsentAtMs !== null) return sendJson(res, 404, { error: 'Message not found.' });
        if (msg.reactions.get(u.userId) === code) msg.reactions.delete(u.userId);
        else msg.reactions.set(u.userId, code);
        const peerUserId = u.userId === thread.lowId ? thread.highId : thread.lowId;
        pushSseEvent(peerUserId, { type: 'reaction', threadId: thread.threadId });
        return sendJson(res, 200, { threadId: thread.threadId, peerUserId });
      }
      if (req.method === 'POST' && url === '/api/talks/edit') {
        const mid = String(body['messageId'] ?? '');
        const cleanText = String(body['text'] ?? '').trim().slice(0, 2000);
        if (!cleanText) return sendJson(res, 400, { error: 'Write a message before saving.' });
        const ref = mem.dmMessagesById.get(mid);
        const thread = ref ? mem.dmThreadsById.get(ref.threadId) : undefined;
        const msg = ref ? (mem.dmMessagesByThread.get(ref.threadId) ?? []).find((m) => m.messageId === mid) : undefined;
        if (!thread || !msg) return sendJson(res, 404, { error: 'Message not found.' });
        if (msg.senderUserId !== u.userId) return sendJson(res, 403, { error: 'You can only edit your own messages.' });
        if (msg.unsentAtMs !== null || msg.kind !== 'TEXT') return sendJson(res, 400, { error: 'This message can no longer be edited.' });
        const sealed = sealTalkTextEnvelope(WEB_KMS_MASTER_KEY, thread.threadId, msg.seq, cleanText);
        msg.cipherPayloadB64 = sealed.cipherPayloadB64;
        msg.cipherIvHex = sealed.cipherIvHex;
        msg.cipherTagHex = sealed.cipherTagHex;
        msg.integritySha256 = computeMessageIntegrityHash(thread.threadId, msg.seq, u.userId, 'TEXT', cleanText, false, false);
        msg.editedAtMs = Date.now();
        if (thread.lastMessageId === mid) thread.lastMessagePreview = buildTalkMessagePreview('TEXT', cleanText, 0);
        const peerUserId = u.userId === thread.lowId ? thread.highId : thread.lowId;
        pushSseEvent(peerUserId, { type: 'edit', threadId: thread.threadId });
        return sendJson(res, 200, { threadId: thread.threadId, peerUserId });
      }
      if (req.method === 'POST' && url === '/api/talks/unsend') {
        const mid = String(body['messageId'] ?? '');
        const ref = mem.dmMessagesById.get(mid);
        const thread = ref ? mem.dmThreadsById.get(ref.threadId) : undefined;
        const msg = ref ? (mem.dmMessagesByThread.get(ref.threadId) ?? []).find((m) => m.messageId === mid) : undefined;
        if (!thread || !msg) return sendJson(res, 404, { error: 'Message not found.' });
        if (msg.senderUserId !== u.userId) return sendJson(res, 403, { error: 'You can only unsend your own messages.' });
        msg.cipherPayloadB64 = null;
        msg.cipherIvHex = null;
        msg.cipherTagHex = null;
        msg.audioDataUrl = null;
        msg.audioDurationSec = 0;
        msg.mediaDataUrl = null;
        msg.unsentAtMs = Date.now();
        msg.reactions.clear();
        if (thread.lastMessageId === mid) thread.lastMessagePreview = 'Message unsent';
        const peerUserId = u.userId === thread.lowId ? thread.highId : thread.lowId;
        pushSseEvent(peerUserId, { type: 'unsend', threadId: thread.threadId });
        return sendJson(res, 200, { threadId: thread.threadId, peerUserId });
      }
      if (req.method === 'POST' && url === '/api/talks/typing') {
        const tid = String(body['threadId'] ?? '');
        const isTyping = Boolean(body['isTyping']);
        const thread = mem.dmThreadsById.get(tid);
        if (thread && (u.userId === thread.lowId || u.userId === thread.highId)) {
          const mp = thread.participants.get(u.userId);
          if (mp) mp.typingUntilMs = isTyping ? Date.now() + 5000 : 0;
          const peerUserId = u.userId === thread.lowId ? thread.highId : thread.lowId;
          pushSseEvent(peerUserId, { type: 'typing', threadId: tid, isTyping });
        }
        return sendJson(res, 200, { ok: true });
      }
      return sendJson(res, 404, { error: 'Page or action not found.' });
    } catch (err) {
      return sendJson(res, 400, { error: toHumanErrorMessage(err) });
    }
  });

  server.on('close', () => { closeAllSseClients(); void db.close(); });
  return { server, router, db };
}

const isDirectMain = process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isDirectMain) {
  const port = Number(process.env['WEB_APP_PORT'] ?? process.env['PORT'] ?? 3000);
  createFlareWebServer('day').server.listen(port, '0.0.0.0', () => {
    console.log(`[FLARE-WEB] Minimal Light-First Web listening on :${port}`);
  });
}
