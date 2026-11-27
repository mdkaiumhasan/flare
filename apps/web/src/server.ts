/**
 * FLARE Consumer Web & Partner Portal (:3000)
 * Minimal Light-First Standard UI — Concise Production Architecture (Zero Mock Data, Zero Emojis)
 */

import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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
import type {
  ConsumerSurfaceId,
  NotificationKind,
  ProfileGender,
  ProfileRelationshipStatus,
  ProfileUpdateInput,
  ProfileVisibility,
  RadarCapsuleNode,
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
  } catch (_e) {}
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
    body { margin: 0; background: var(--bg-page); color: var(--txt-main); font-family: var(--font-sans); line-height: 1.45; -webkit-font-smoothing: antialiased; min-height: 100vh; overflow-x: hidden; }
    .ambient-bg { position: fixed; inset: 0; pointer-events: none; z-index: 0; overflow: hidden; }
    .blob-tl { position: absolute; top: -150px; left: -130px; width: 440px; height: 400px; border-radius: 50%; background: var(--blob-tl); }
    .blob-br { position: absolute; bottom: -160px; right: -130px; width: 500px; height: 460px; border-radius: 50%; background: var(--blob-br); }
    #shellMount { position: relative; z-index: 1; }

    .brand { display: inline-flex; align-items: center; gap: 10px; color: var(--txt-main); text-decoration: none; }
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
    .left-sidebar { position: sticky; top: 18px; flex: 0 0 auto; width: 236px; background: var(--bg-card); border: 1px solid var(--bdr-card); border-radius: 22px; padding: 14px; box-shadow: var(--shadow); display: flex; flex-direction: column; justify-content: space-between; min-height: calc(100vh - 36px); z-index: 45; overflow: visible; transition: width 320ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 260ms ease, background-color 200ms ease; will-change: width; }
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
    .sb-exit-btn { padding: 0 13px; }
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

    .page-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; gap: 10px; }
    .page-title { margin: 0; font-family: var(--font-display); font-size: 21px; font-weight: 800; letter-spacing: -0.02em; }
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
    .toast { position: fixed; top: 18px; left: 50%; transform: translateX(-50%); z-index: 300; background: var(--bg-card); color: var(--txt-main); border: 1px solid var(--bdr-input); padding: 8px 15px 8px 10px; border-radius: 999px; font-size: 13px; font-weight: 500; box-shadow: 0 12px 32px rgba(15, 23, 42, 0.12), 0 2px 6px rgba(15, 23, 42, 0.06); display: none; align-items: center; gap: 9px; max-width: calc(100vw - 28px); }
    .toast.visible { display: inline-flex; }
    .toast-badge { width: 22px; height: 22px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; background: var(--safe-bg); color: var(--safe); }
    .toast.error .toast-badge { background: var(--danger-bg); color: var(--danger); }

    .mobile-topbar { display: none; position: sticky; top: 0; z-index: 90; background: var(--bg-card); border-bottom: 1px solid var(--bdr-input); padding: 10px 14px; align-items: center; justify-content: space-between; }
    .mobile-bottom-nav { display: none; position: fixed; bottom: 0; left: 0; right: 0; z-index: 95; background: var(--bg-card); border-top: 1px solid var(--bdr-input); padding: 5px 8px calc(5px + env(safe-area-inset-bottom)); justify-content: space-around; }
    .mob-tab { border: none; background: transparent; color: var(--txt-sub); display: flex; flex-direction: column; align-items: center; gap: 2px; font-size: 10px; font-weight: 600; padding: 4px 6px; cursor: pointer; }
    .mob-tab.active { color: var(--pink); font-weight: 700; }

    @media (max-width: 1100px) {
      .app-layout { max-width: 100%; }
      .left-sidebar { width: 224px; }
      .left-sidebar.collapsed { width: 74px; }
      .right-sidebar { display: none; }
    }
    @media (max-width: 760px) {
      .mobile-topbar, .mobile-bottom-nav { display: flex; }
      .left-sidebar { display: none; }
      .app-layout { padding: 12px 12px 84px; }
      .auth-page { padding: 14px 12px 24px; }
      .auth-card { padding: 22px 18px 18px; }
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
  </style>
</head>
<body>
  <div class="ambient-bg" aria-hidden="true"><div class="blob-tl"></div><div class="blob-br"></div></div>
  <div id="appRoot">
    <div id="shellMount"></div>
    <div style="display:none;" aria-hidden="true">${navSsr}</div>
  </div>
  <div id="flareToast" class="toast" role="status"><span id="flareToastIcon" class="toast-badge"></span><span id="flareToastMsg"></span></div>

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
      let authTab = 'register', showPw = false, authToken = '';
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
      let notifFilter = 'all';
      let topSearchOpen = false, topSearchQuery = '', topSearchResults = null;
      let sidebarExpanded = false;
      try { sidebarExpanded = localStorage.getItem('flare_sb_exp') === '1'; } catch (_e) {}

      const $ = (id) => document.getElementById(id);
      const val = (id, fb = '') => ($(id) ? $(id).value : fb);
      const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const fmtTime = (sec) => { const s = Math.max(0, Math.floor(Number(sec || 0))); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

      const svg = (body, w = 16, sw = 1.9) => '<svg width="' + w + '" height="' + w + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + sw + '" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
      const IC = {
        mark: '<img src="/logo.png" alt="Flare" class="brand-logo-img" />',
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
        const el = $('flareToast'), txt = $('flareToastMsg'), ico = $('flareToastIcon');
        if (!el || !txt) return;
        txt.textContent = humanize(msg);
        if (ico) ico.innerHTML = err ? IC.alert : IC.check;
        el.className = 'toast visible' + (err ? ' error' : '');
        if (toastT) clearTimeout(toastT);
        toastT = setTimeout(() => { el.className = 'toast'; }, 3600);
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

      async function sync(msg, redraw = true) {
        const snap = await api('GET', '/api/state');
        if (!snap || !snap.authenticated) {
          authToken = '';
          try {
            sessionStorage.removeItem('flare_auth_token');
            sessionStorage.removeItem('flare_cached_state');
          } catch (_e) {}
        }
        state = snap;
        persistCachedState(snap);
        if (state.profile && (!viewedProfile || viewedProfile.isOwnProfile)) {
          viewedProfile = state.profile;
        }
        document.documentElement.setAttribute('data-theme', state.theme || 'day');
        if (redraw) render();
        if (msg) toast(msg, false);
      }

      const act = (fn) => async (...args) => { try { await fn(...args); } catch (e) { toast(e.message, true); } };

      function stopStreams() {
        if (recTimer) { clearInterval(recTimer); recTimer = null; }
        if (mediaRecorder && mediaRecorder.state !== 'inactive') { try { mediaRecorder.stop(); } catch (_e) {} }
        if (micStream) { micStream.getTracks().forEach((t) => t.stop()); micStream = null; }
        if (camStream) { camStream.getTracks().forEach((t) => t.stop()); camStream = null; }
        isRec = false; camOpen = false;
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
              '<div class="seg-track" style="margin-bottom:15px;">' +
                '<button type="button" class="seg-btn ' + (authTab === 'register' ? 'active' : '') + '" onclick="window.flareApp.setTab(\\'register\\')">' + IC.userFill + '<span>Create Account</span></button>' +
                '<button type="button" class="seg-btn ' + (authTab === 'login' ? 'active' : '') + '" onclick="window.flareApp.setTab(\\'login\\')">' + IC.login + '<span>Sign In</span></button>' +
              '</div>' +
              (authTab === 'register'
                ? '<form onsubmit="event.preventDefault();window.flareApp.register();" style="display:flex;flex-direction:column;gap:9px;">' +
                    field(IC.user, 'regDisplayName', 'Full name', 'required oninput="window.flareApp.clearAuthErr()"', authDraft.displayName) +
                    field(IC.handle, 'regHandle', 'Username', 'required oninput="window.flareApp.guardHandle(this)"', authDraft.handle) +
                    pwField('regPassword', authDraft.password) +
                    '<div style="display:flex;gap:8px;">' +
                      '<div class="field-wrap" style="flex:1;"><span class="field-icon-l">' + IC.globe + '</span><select id="regCity" class="select has-l">' + cities + '</select><span class="field-icon-r" style="pointer-events:none;">' + IC.chev + '</span></div>' +
                      '<button type="button" class="btn" style="height:41px;" onclick="window.flareApp.detectGps()">' + IC.pin + '<span id="gpsBtnText">' + (geo ? 'GPS Set' : 'Use GPS') + '</span></button>' +
                    '</div>' +
                    field(IC.mail, 'regCampusEmail', 'Email (optional)', 'type="email" oninput="window.flareApp.clearAuthErr()"', authDraft.campusEmail) +
                    field(IC.pulse, 'regBio', 'Current vibe (optional)', 'oninput="window.flareApp.clearAuthErr()"', authDraft.bio) +
                    '<label class="check-row"><input id="regAgeCheck" type="checkbox" ' + (authDraft.over18 ? 'checked' : '') + ' onchange="window.flareApp.clearAuthErr()" /><span class="check-box">' + IC.check + '</span><span>I am 18 or older</span></label>' +
                    '<div id="authAlert" class="form-alert" role="alert"><span style="display:inline-flex;margin-top:1px;">' + IC.alert + '</span><span id="authAlertMsg"></span></div>' +
                    '<button type="submit" class="btn btn-primary" style="width:100%;height:43px;font-size:14px;margin-top:3px;">' + IC.userPlus + '<span>Create Account</span>' + IC.arrow + '</button>' +
                  '</form>'
                : '<form onsubmit="event.preventDefault();window.flareApp.login();" style="display:flex;flex-direction:column;gap:10px;">' +
                    field(IC.handle, 'loginHandle', 'Username', 'required oninput="window.flareApp.guardHandle(this)"', authDraft.loginHandle) +
                    pwField('loginPassword', authDraft.loginPassword) +
                    '<div id="authAlert" class="form-alert" role="alert"><span style="display:inline-flex;margin-top:1px;">' + IC.alert + '</span><span id="authAlertMsg"></span></div>' +
                    '<button type="submit" class="btn btn-primary" style="width:100%;height:43px;font-size:14px;margin-top:3px;">' + IC.login + '<span>Sign In</span>' + IC.arrow + '</button>' +
                  '</form>'
              ) +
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
              '<div>' + (isRec ? '<span class="rec-dot"></span> <strong style="font-size:13px;color:var(--danger);">Recording ' + fmtTime(recSec) + ' / 0:15</strong>' : recAudioUrl ? '<span class="badge live">Voice ready (' + fmtTime(recAudioDur) + ')</span>' : '<span style="font-size:12.5px;color:var(--txt-sub);">15s microphone note</span>') + '</div>' +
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

          const feed = r.capsules.length === 0
            ? '<div class="card" style="text-align:center;padding:30px 20px;">' +
                '<div style="font-family:var(--font-display);font-size:16px;font-weight:700;margin-bottom:4px;">No live posts nearby</div>' +
                '<p style="margin:0;font-size:13.5px;color:var(--txt-sub);">Share a moment above to open the first pod in ' + esc(s.cityLabel || 'your area') + '.</p>' +
              '</div>'
            : r.capsules.map((c) => {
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
                  '<div class="post-actions"><div style="display:flex;gap:6px;"><button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.joinPod(\\'' + esc(c.podId) + '\\')"><span>Join Pod</span>' + IC.arrow + '</button><button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.nav(\\'soundtrack-sync\\')">' + IC.music + '<span>Sync</span></button></div>' +
                  (c.campusOnly ? '<span class="badge edu">Campus</span>' : '<span style="font-size:11.5px;color:var(--txt-muted);">45m pod</span>') + '</div></article>';
              }).join('');

          return '<div class="page-header"><h1 class="page-title">Home</h1>' +
            '<div class="seg-track"><button type="button" class="seg-btn ' + (!r.campusRingActive ? 'active' : '') + '" style="height:31px;font-size:12px;padding:0 12px;" onclick="if(' + r.campusRingActive + ')window.flareApp.toggleCampus()">Everyone</button><button type="button" class="seg-btn ' + (r.campusRingActive ? 'active' : '') + '" style="height:31px;font-size:12px;padding:0 12px;" onclick="if(!' + r.campusRingActive + ')window.flareApp.toggleCampus()">Campus</button></div></div>' +
            stories + renderComposer() + feed;
        }

        if (surf === 'notifications') {
          const nf = state.notifications || { unreadCount: 0, items: [] };
          const allItems = nf.items || [];
          const unreadCnt = Number(nf.unreadCount || 0);
          const list = notifFilter === 'unread' ? allItems.filter((x) => !x.isRead) : allItems;
          const hasRead = allItems.some((x) => x.isRead);
          const kindIcon = (k) => {
            if (k === 'mutual_spark') return IC.spark;
            if (k === 'inner_circle' || k === 'open_door') return IC.orbit;
            if (k === 'music_sync') return IC.music;
            if (k === 'showdown_live') return IC.poll;
            return IC.pod;
          };

          return '<div class="page-header">' +
              '<div style="display:flex;align-items:center;gap:9px;"><h1 class="page-title">Notifications</h1>' + (unreadCnt > 0 ? '<span class="badge accent">' + unreadCnt + ' new</span>' : '') + '</div>' +
              '<div class="seg-track">' +
                '<button type="button" class="seg-btn ' + (notifFilter === 'all' ? 'active' : '') + '" style="height:31px;font-size:12px;padding:0 13px;" onclick="window.flareApp.setNotifFilter(\\'all\\')">All</button>' +
                '<button type="button" class="seg-btn ' + (notifFilter === 'unread' ? 'active' : '') + '" style="height:31px;font-size:12px;padding:0 13px;" onclick="window.flareApp.setNotifFilter(\\'unread\\')">Unread' + (unreadCnt ? ' (' + unreadCnt + ')' : '') + '</button>' +
              '</div>' +
            '</div>' +
            (allItems.length > 0
              ? '<div style="display:flex;justify-content:flex-end;gap:8px;margin-bottom:12px;">' +
                  (unreadCnt > 0 ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.markAllNotifsRead()">' + IC.check + '<span>Mark all read</span></button>' : '') +
                  (hasRead ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.clearReadNotifs()">' + IC.trash + '<span>Clear read</span></button>' : '') +
                '</div>'
              : '') +
            (list.length === 0
              ? '<div class="card" style="text-align:center;padding:34px 20px;">' +
                  '<div style="display:inline-flex;width:44px;height:44px;border-radius:50%;background:var(--bg-soft);color:var(--pink);align-items:center;justify-content:center;margin-bottom:10px;">' + IC.bell + '</div>' +
                  '<div style="font-family:var(--font-display);font-size:16px;font-weight:700;margin-bottom:4px;">' + (notifFilter === 'unread' ? 'You are all caught up' : 'No notifications yet') + '</div>' +
                  '<p style="margin:0;font-size:13.5px;color:var(--txt-sub);">Mutual Sparks, Live Pod joins, Meet Halfway invites, Music Sync matches, and 9:09 Polls appear here.</p>' +
                '</div>'
              : list.map((n) =>
                  '<div class="notif-card ' + (n.isRead ? '' : 'unread') + '">' +
                    (n.actorHandle
                      ? '<div class="prof-link" onclick="window.flareApp.openNotif(\\'' + esc(n.notificationId) + '\\',\\'profile\\',\\'' + esc(n.actorHandle) + '\\')">' + avatar(n.actorHandle, false, n.actorAvatarDataUrl) + '</div>'
                      : '<div class="notif-ico-wrap">' + kindIcon(n.kind) + '</div>'
                    ) +
                    '<div style="flex:1;min-width:0;">' +
                      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
                        '<div style="font-weight:700;font-size:14px;color:var(--txt-main);">' + esc(n.title) + '</div>' +
                        '<div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">' +
                          '<span style="font-size:11.5px;color:var(--txt-muted);">' + esc(n.createdLabel || 'Now') + '</span>' +
                          (!n.isRead ? '<span class="notif-dot" title="Unread"></span>' : '') +
                        '</div>' +
                      '</div>' +
                      '<div style="font-size:13.5px;color:var(--txt-label);margin-top:3px;line-height:1.45;">' + esc(n.body) + '</div>' +
                      '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:9px;">' +
                        (n.targetPodId ? '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.openNotif(\\'' + esc(n.notificationId) + '\\',\\'pod\\',\\'' + esc(n.targetPodId) + '\\')"><span>Join Pod</span>' + IC.arrow + '</button>' : '') +
                        (n.actorHandle ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.openNotif(\\'' + esc(n.notificationId) + '\\',\\'profile\\',\\'' + esc(n.actorHandle) + '\\')">View Profile</button>' : '') +
                        (!n.targetPodId ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.openNotif(\\'' + esc(n.notificationId) + '\\',\\'surface\\',\\'' + esc(n.targetSurface || 'radar') + '\\')">Open</button>' : '') +
                        (!n.isRead ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.markNotifRead(\\'' + esc(n.notificationId) + '\\')">Mark read</button>' : '') +
                      '</div>' +
                    '</div>' +
                  '</div>'
                ).join('')
            );
        }

        if (surf === 'pod-room') {
          const p = state.pod, pods = state.openPods || [];
          const bar = pods.length ? '<div class="card"><div style="font-size:12.5px;font-weight:700;color:var(--txt-sub);margin-bottom:8px;">Open Pods</div><div style="display:flex;gap:6px;flex-wrap:wrap;">' + pods.map((op) => '<button type="button" class="btn btn-sm btn-pill ' + (op.podId === p.podId ? 'btn-primary' : '') + '" onclick="window.flareApp.joinPod(\\'' + esc(op.podId) + '\\')">' + esc(op.title) + ' (' + op.memberCount + '/6)</button>').join('') + '</div></div>' : '';
          if (!p.podId) return '<div class="page-header"><h1 class="page-title">Live Pod</h1></div>' + bar + '<div class="card" style="text-align:center;padding:30px 20px;"><div style="font-weight:700;font-size:16px;margin-bottom:6px;">No active pod</div><p style="margin:0 0 14px;font-size:13.5px;color:var(--txt-sub);">Join an open pod or share a post on Home.</p><button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.nav(\\'radar\\')"><span>Go to Home</span>' + IC.arrow + '</button></div>';

          return '<div class="page-header"><h1 class="page-title">Live Pod</h1><span class="badge live">' + fmtTime(p.remainingSeconds) + ' left</span></div>' + bar +
            '<div class="card">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;"><div><div style="font-weight:700;font-size:17px;">' + esc(p.title) + '</div><div style="font-size:12.5px;color:var(--txt-sub);">' + p.participants.length + '/6 joined</div></div>' +
              '<button type="button" class="btn btn-sm ' + (p.quorumLocked ? 'btn-safe' : 'btn-primary') + '" onclick="window.flareApp.quorum(\\'' + esc(p.podId) + '\\')">' + (p.quorumLocked ? '+15m Active' : 'Extend +15m') + '</button></div>' +
              '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;margin-bottom:14px;">' +
                p.participants.map((m) => {
                  const me = m.userId === s.userId;
                  return '<div class="soft-box" style="display:flex;align-items:center;justify-content:space-between;gap:8px;"><div class="prof-link" onclick="window.flareApp.openProfile(\\'' + esc(m.handle) + '\\')" style="display:flex;align-items:center;gap:9px;min-width:0;">' + avatar(m.handle, true) + '<div style="min-width:0;"><div style="font-weight:600;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(m.displayName) + (me ? ' (You)' : '') + '</div><div style="font-size:11.5px;color:var(--txt-sub);">@' + esc(m.handle) + '</div></div></div>' +
                    (!me ? '<button type="button" class="btn btn-sm btn-pill ' + (m.isMutualSpark ? 'btn-safe' : m.myResonateCast ? 'btn-primary' : '') + '" onclick="window.flareApp.resonate(\\'' + esc(p.podId) + '\\',\\'' + esc(m.userId) + '\\')">' + IC.spark + '<span>' + (m.isMutualSpark ? 'Matched' : m.myResonateCast ? 'Sent' : 'Spark') + '</span></button>' : '') + '</div>';
                }).join('') +
              '</div>' +
              '<div class="soft-box">' +
                '<div style="max-height:220px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;margin-bottom:10px;">' +
                  (p.messages.length === 0 ? '<div style="font-size:13px;color:var(--txt-muted);">Say hello to the pod.</div>' : p.messages.map((m) => '<div style="background:var(--bg-card);padding:9px 12px;border-radius:12px;border:1px solid var(--bdr-input);"><div style="display:flex;justify-content:space-between;font-size:11.5px;"><strong>' + esc(m.senderName) + '</strong><span style="color:var(--txt-muted);">' + esc(m.sentAtLabel) + '</span></div><div style="font-size:13.5px;">' + esc(m.text) + '</div></div>').join('')) +
                '</div>' +
                '<form onsubmit="event.preventDefault();window.flareApp.sendMsg(\\'' + esc(p.podId) + '\\');" style="display:flex;gap:8px;"><input id="podMsgInput" class="input" placeholder="Message..." /><button type="submit" class="btn btn-primary" style="height:41px;padding:0 18px;">Send</button></form>' +
              '</div>' +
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
              : '<div class="card">' + o.peers.map((p, i) => '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:' + (i ? '12px 0 0' : '0') + ';border-top:' + (i ? '1px solid var(--bdr-input)' : 'none') + ';"><div class="prof-link" onclick="window.flareApp.openProfile(\\'' + esc(p.handle) + '\\')" style="display:flex;align-items:center;gap:10px;">' + avatar(p.handle) + '<div><div style="font-weight:700;font-size:14px;">' + esc(p.displayName) + ' <span class="badge ' + (p.tier === 'INNER' ? 'accent' : '') + '">' + (p.tier === 'INNER' ? 'Close 15' : 'Circle') + '</span></div><div style="font-size:12px;color:var(--txt-sub);">@' + esc(p.handle) + '</div></div></div><div style="display:flex;gap:6px;">' + (p.tier !== 'INNER' ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.nominate(\\'' + esc(p.peerId) + '\\')">' + (p.nominatedForInner ? 'Sent' : 'Close 15') + '</button>' : '') + '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.openDoor(\\'' + esc(p.peerId) + '\\')">Meet Halfway</button></div></div>').join('') + '</div>') +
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
                    ? '<button type="button" class="btn ' + (profEditing ? '' : 'btn-primary') + ' btn-sm btn-pill" onclick="window.flareApp.toggleEditProfile()">' + IC.pen + '<span>' + (profEditing ? 'Cancel Editing' : 'Edit Profile') + '</span></button>' +
                      '<button type="button" class="btn btn-sm btn-pill theme-toggle-btn" onclick="window.flareApp.toggleTheme()" title="' + (isDay ? 'Switch to Dark Mode' : 'Switch to Light Mode') + '">' + (isDay ? IC.moon + '<span>Dark Mode</span>' : IC.sun + '<span>Light Mode</span>') + '</button>' +
                      '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.logout()" title="Log out">' + IC.logout + '<span>Log Out</span></button>'
                    : (p.viewerConnectionTier === 'INNER' || p.viewerConnectionTier === 'OUTER'
                        ? '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.openDoor(\\'' + esc(p.userId) + '\\')">Meet Halfway</button>' +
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
                (isMe ? '<button type="button" class="seg-btn ' + (profEditing ? 'active' : '') + '" onclick="window.flareApp.toggleEditProfile()">Edit Profile</button>' : '') +
              '</div>' +
            '</div>' +
          '</div>';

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
              { id: 'settings', label: 'Settings', icon: IC.logout },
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
                '<div><label class="form-label">Headline</label><input id="epHeadline" class="input" placeholder="e.g. Software Architect | Coffee & Systems" value="' + esc(d.headline) + '" maxlength="120" /></div>' +
                '<div><label class="form-label">Vibe Status</label><input id="epBioStatus" class="input" placeholder="Short status on nearby radar" value="' + esc(d.bioStatus) + '" maxlength="100" /></div>' +
                '<div><label class="form-label">Bio</label><textarea id="epBio" class="textarea" placeholder="Write a short bio about yourself..." maxlength="600">' + esc(d.bio) + '</textarea></div>';
            } else if (profEditSec === 'work') {
              paneTitle = 'Work & Education';
              paneFields =
                '<div class="form-grid-2">' +
                  '<div><label class="form-label">Job Title</label><input id="epJobTitle" class="input" placeholder="e.g. Lead Engineer" value="' + esc(d.jobTitle) + '" maxlength="100" /></div>' +
                  '<div><label class="form-label">Workplace</label><input id="epWorkplace" class="input" placeholder="e.g. Flare Labs" value="' + esc(d.workplace) + '" maxlength="100" /></div>' +
                '</div>' +
                '<div class="form-grid-2">' +
                  '<div><label class="form-label">University / College</label><input id="epEducation" class="input" placeholder="e.g. BUET — CSE" value="' + esc(d.education) + '" maxlength="120" /></div>' +
                  '<div><label class="form-label">High School</label><input id="epHighSchool" class="input" placeholder="e.g. Notre Dame College" value="' + esc(d.highSchool) + '" maxlength="120" /></div>' +
                '</div>';
            } else if (profEditSec === 'personal') {
              paneTitle = 'Personal Info';
              paneFields =
                '<div class="form-grid-2">' +
                  '<div><label class="form-label">Current City</label><input id="epCity" class="input" placeholder="e.g. Dhaka" value="' + esc(d.cityLabel) + '" maxlength="64" /></div>' +
                  '<div><label class="form-label">Hometown</label><input id="epHometown" class="input" placeholder="e.g. Sylhet" value="' + esc(d.hometown) + '" maxlength="80" /></div>' +
                '</div>' +
                '<div class="form-grid-2">' +
                  '<div><label class="form-label">Gender</label><select id="epGender" class="select">' + gOpts + '</select></div>' +
                  '<div><label class="form-label">Relationship</label><select id="epRelationship" class="select">' + rOpts + '</select></div>' +
                '</div>' +
                '<div class="form-grid-2">' +
                  '<div><label class="form-label">Birthday</label><input id="epBirthday" type="date" class="input" value="' + esc(d.birthday) + '" /></div>' +
                  '<div><label class="form-label">Languages</label><input id="epLanguages" class="input" placeholder="e.g. Bangla, English" value="' + esc(d.languages) + '" maxlength="140" /></div>' +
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
            if (isMe) {
              aboutTabs.push({ id: 'settings', label: 'Settings', icon: IC.shield });
            }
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
          '<div class="card" style="margin:0;"><div class="side-heading"><span style="color:var(--pink);display:inline-flex;">' + IC.cafe + '</span><span>Partner Cafes</span></div>' +
            (venues.length === 0 ? '<div style="font-size:13px;color:var(--txt-sub);">No partner cafes yet.</div>' : venues.slice(0, 4).map((v) => '<div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;"><span style="font-weight:600;font-size:13px;">' + esc(v.venueName) + '</span><span class="badge">' + v.totalCheckins + '</span></div>').join('')) +
          '</div>' +
        '</aside>';
      }

      function render() {
        const mount = $('shellMount');
        if (!mount) return;
        collectAuthDraft();
        if (!state.authenticated || !state.session) { mount.innerHTML = renderAuth(); return; }
        const s = state.session, surf = state.activeSurface, isDay = state.theme !== 'night';
        const unreadCnt = Number((state.notifications && state.notifications.unreadCount) || 0);
        const badgeLabel = unreadCnt > 99 ? '99+' : String(unreadCnt);
        const navs = [
          { id: 'radar', label: 'Home', icon: IC.home, badge: 0 },
          { id: 'notifications', label: 'Notifications', icon: IC.bell, badge: unreadCnt },
          { id: 'pod-room', label: 'Live Pod', icon: IC.pod, badge: 0 },
          { id: 'soundtrack-sync', label: 'Music Sync', icon: IC.music, badge: 0 },
          { id: 'showdown', label: '9:09 Poll', icon: IC.poll, badge: 0 },
          { id: 'constellation', label: 'Memories', icon: IC.vault, badge: 0 },
          { id: 'orbits', label: 'Close Circle', icon: IC.orbit, badge: 0 },
          { id: 'partner-portal', label: 'Partner Cafes', icon: IC.cafe, badge: 0 },
          { id: 'profile', label: 'Profile', icon: IC.user, badge: 0 },
        ];
        const mobNavs = [navs[0], navs[1], navs[2], navs[6], navs[8]];
        const sbFooter =
          '<div class="profile-footer">' +
            '<div class="sb-user-row prof-link has-tip" data-tip="' + esc(s.displayName) + ' (@' + esc(s.handle) + ')" onclick="window.flareApp.openMyProfile()">' +
              avatar(s.handle, false, s.avatarDataUrl) +
              '<div class="sb-user-meta"><div style="font-weight:700;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(s.displayName) + '</div><div style="font-size:11.5px;color:var(--txt-sub);">@' + esc(s.handle) + '</div></div>' +
            '</div>' +
            '<div class="sb-foot-actions">' +
              '<button type="button" class="sb-theme-btn has-tip theme-toggle-btn" data-tip="' + (isDay ? 'Light Mode' : 'Dark Mode') + '" onclick="window.flareApp.toggleTheme()">' + (isDay ? IC.sun + '<span class="sb-act-lbl">Light</span>' : IC.moon + '<span class="sb-act-lbl">Dark</span>') + '</button>' +
              '<button type="button" class="sb-exit-btn has-tip" data-tip="Exit" onclick="window.flareApp.logout()">' + IC.logout + '<span class="sb-act-lbl">Exit</span></button>' +
            '</div>' +
          '</div>';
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
          : '<header class="mobile-topbar"><div class="brand prof-link" onclick="window.flareApp.nav(\\'radar\\')"><div class="brand-logo" style="width:32px;height:32px;">' + IC.mark + '</div><span class="brand-title" style="font-size:19px;">Flare</span></div><div style="display:flex;gap:6px;align-items:center;"><button type="button" class="btn btn-sm btn-pill" title="Search people" onclick="window.flareApp.openTopSearch()">' + IC.search + '</button><button type="button" class="btn btn-sm btn-pill" style="position:relative;" title="Notifications" onclick="window.flareApp.nav(\\'notifications\\')">' + IC.bell + (unreadCnt > 0 ? '<span class="nav-badge" style="position:absolute;top:-4px;right:-4px;min-width:17px;height:17px;font-size:10px;padding:0 4px;">' + badgeLabel + '</span>' : '') + '</button></div></header>';
        mount.innerHTML =
          topbarHtml +
          '<div id="flareAppLayout" class="app-layout ' + (sidebarExpanded ? '' : 'rail') + '">' +
            '<aside id="flareLeftSidebar" class="left-sidebar ' + (sidebarExpanded ? '' : 'collapsed') + '">' +
              '<div style="width:100%;">' +
                '<div class="sb-top-row">' +
                  '<div id="flareSbBrand" class="brand prof-link has-tip" data-tip="Flare" onclick="window.flareApp.nav(\\'radar\\')"><div class="brand-logo">' + IC.mark + '</div><span class="brand-title sb-brand-txt">Flare</span></div>' +
                  '<button id="flareSbExpBtn" type="button" class="sb-exp-btn has-tip" data-tip="' + (sidebarExpanded ? 'Collapse' : 'Expand menu') + '" title="' + (sidebarExpanded ? 'Collapse sidebar' : 'Expand sidebar') + '" onclick="window.flareApp.toggleSidebar()">' + IC.sidebar + '</button>' +
                '</div>' +
                '<nav class="nav-list">' + navs.map((n, idx) => '<button type="button" style="--i:' + idx + ';" class="nav-item has-tip ' + (surf === n.id ? 'active' : '') + '" data-tip="' + esc(n.label + (n.badge > 0 ? ' (' + badgeLabel + ')' : '')) + '" onclick="' + (n.id === 'profile' ? 'window.flareApp.openMyProfile()' : 'window.flareApp.nav(\\'' + n.id + '\\')') + '"><span class="nav-ico">' + n.icon + '</span><span class="nav-lbl">' + n.label + '</span>' + (n.badge > 0 ? '<span class="nav-badge">' + badgeLabel + '</span>' : '') + '</button>').join('') + '</nav>' +
              '</div>' +
              sbFooter +
            '</aside>' +
            '<main>' + renderSurface() + '</main>' +
            renderRight() +
          '</div>' +
          '<nav class="mobile-bottom-nav">' + mobNavs.map((n) => '<button type="button" style="position:relative;" class="mob-tab ' + (surf === n.id ? 'active' : '') + '" onclick="' + (n.id === 'profile' ? 'window.flareApp.openMyProfile()' : 'window.flareApp.nav(\\'' + n.id + '\\')') + '">' + n.icon + (n.badge > 0 ? '<span class="nav-badge" style="position:absolute;top:0;right:4px;min-width:15px;height:15px;font-size:9px;padding:0 3px;">' + badgeLabel + '</span>' : '') + '<span>' + (n.id === 'notifications' ? 'Alerts' : n.label.split(' ')[0]) + '</span></button>').join('') + '</nav>';

        if (surf === 'radar') {
          bindAntiPaste();
          if (camOpen && camStream && $('liveCamPreview')) $('liveCamPreview').srcObject = camStream;
        }
      }

      window.flareApp = {
        setTab: (t) => { collectAuthDraft(); authTab = t; render(); },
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
            if (handleRaw.includes('@')) return setAuthErr('Enter your username without @.');
            const r = await api('POST', '/api/auth/login', { handle: handleRaw, password: val('loginPassword') });
            authToken = r.token;
            try { sessionStorage.setItem('flare_auth_token', authToken); } catch (_e) {}
            await sync('Signed in as @' + r.user.handle);
          } catch (e) { setAuthErr(e.message); }
        },
        logout: async () => {
          stopStreams();
          try { await api('POST', '/api/auth/logout', {}); } catch (_e) {}
          authToken = '';
          try {
            sessionStorage.removeItem('flare_auth_token');
            sessionStorage.removeItem('flare_cached_state');
          } catch (_e) {}
          state = { authenticated: false, theme: state.theme || 'day', session: null, profile: null, notifications: { unreadCount: 0, items: [] } };
          viewedProfile = null; profEditing = false; profEditDraft = null; dirQuery = ''; dirResults = null; editAvatarDraft = undefined; editCoverDraft = undefined;
          topSearchOpen = false; topSearchQuery = ''; topSearchResults = null;
          authDraft.displayName = ''; authDraft.handle = ''; authDraft.password = ''; authDraft.campusEmail = ''; authDraft.bio = ''; authDraft.loginHandle = ''; authDraft.loginPassword = '';
          render();
        },
        toggleTheme: act(async () => {
          collectAuthDraft();
          const r = await api('POST', '/api/theme/toggle', {});
          state.theme = r.theme;
          document.documentElement.setAttribute('data-theme', state.theme);
          persistCachedState(state);
          const isDay = state.theme !== 'night';
          document.querySelectorAll('.theme-toggle-btn').forEach((btn) => {
            const cls = btn.classList.contains('sb-theme-btn') ? 'sb-act-lbl' : '';
            btn.innerHTML = (isDay ? IC.sun + '<span' + (cls ? ' class="' + cls + '"' : '') + '>Light</span>' : IC.moon + '<span' + (cls ? ' class="' + cls + '"' : '') + '>Dark</span>');
            if (btn.hasAttribute('data-tip')) btn.setAttribute('data-tip', isDay ? 'Light Mode' : 'Dark Mode');
          });
          document.querySelectorAll('.theme-toggle-icon').forEach((btn) => {
            btn.innerHTML = (isDay ? IC.sun : IC.moon);
          });
        }),
        nav: act(async (surfaceId) => { stopStreams(); await api('POST', '/api/navigate', { surfaceId }); await sync(); }),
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
          recTimer = setInterval(() => { recSec += 1; if (recSec >= 15) window.flareApp.stopVoice(); else render(); }, 1000);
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
        joinPod: act(async (podId) => { await api('POST', '/api/pod/join', { podId }); await sync('Joined pod'); }),
        quorum: act(async (podId) => { await api('POST', '/api/pod/quorum-hold', { podId }); await sync('Extended +15m'); }),
        sendMsg: act(async (podId) => { const text = val('podMsgInput').trim(); if (!text) return; await api('POST', '/api/pod/message', { podId, text }); await sync(); }),
        resonate: act(async (podId, targetUserId) => { const r = await api('POST', '/api/pod/resonate', { podId, targetUserId }); await sync(r.isMutualSpark ? 'Matched! Added to Close Circle.' : 'Spark sent privately'); }),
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
          await api('POST', '/api/navigate', { surfaceId: 'profile' });
          viewedProfile = await api('GET', '/api/profile/me');
          await sync();
        }),
        openProfile: act(async (handle) => {
          stopStreams();
          const clean = String(handle || '').trim().replace(/^@+/, '');
          if (!clean) return;
          profEditing = false; profEditDraft = null; profTab = 'timeline'; editAvatarDraft = undefined; editCoverDraft = undefined; dirResults = null;
          await api('POST', '/api/navigate', { surfaceId: 'profile' });
          viewedProfile = await api('GET', '/api/profile/view?handle=' + encodeURIComponent(clean));
          state.activeSurface = 'profile';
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
          await api('POST', '/api/notifications/read', { notificationId });
          if (actionKind === 'pod' && targetVal) {
            await api('POST', '/api/pod/join', { podId: targetVal });
            await sync('Joined pod');
          } else if (actionKind === 'profile' && targetVal) {
            await window.flareApp.openProfile(targetVal);
          } else {
            await api('POST', '/api/navigate', { surfaceId: targetVal || 'radar' });
            await sync();
          }
        }),
      };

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
}

function readJsonBody(req: IncomingMessage, maxBytes = 6 * 1024 * 1024): Promise<Record<string, unknown>> {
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

export const WEB_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'content-security-policy':
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' ws: wss:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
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

      if (req.method === 'GET' && url === '/api/state') {
        if (usePg) {
          const sess = await db.resolveSession(rawToken);
          return sendJson(res, 200, sess ? await db.buildUserSnapshot(sess) : { authenticated: false, theme: router.getTheme(), session: null });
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
        if (url === '/api/radar/drop-flare') {
          const samples: KeystrokeSample[] | undefined = Array.isArray(body['keystrokeSamples']) ? body['keystrokeSamples'].map((s: Record<string, unknown>) => ({ deltaMs: Number(s['deltaMs'] ?? 80), charsInserted: Number(s['charsInserted'] ?? 1) })) : undefined;
          const created = await db.createFlareDrop(sess, {
            topicText: String(body['topicText'] ?? ''),
            modality: body['modality'] === 'VOICE_WAVEFORM' ? 'VOICE_WAVEFORM' : body['modality'] === 'DUAL_LIVE_LENS' ? 'DUAL_LIVE_LENS' : 'LIVE_KEYSTROKE',
            campusOnly: Boolean(body['campusOnly']), pasteDetected: Boolean(body['pasteDetected']), keystrokeSamples: samples,
            audioDataUrl: typeof body['audioDataUrl'] === 'string' ? body['audioDataUrl'] : null,
            audioDurationSec: Number(body['audioDurationSec'] ?? 0),
            mediaDataUrl: typeof body['mediaDataUrl'] === 'string' ? body['mediaDataUrl'] : null,
          });
          return sendJson(res, 200, { ...created, isCuriosityUnlocked: true });
        }
        if (url === '/api/pod/join') return sendJson(res, 200, await db.joinPod(sess, String(body['podId'] ?? '')));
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
                  : String(body['avatarDataUrl'])
                : undefined,
            coverPhotoDataUrl:
              body['coverPhotoDataUrl'] !== undefined
                ? body['coverPhotoDataUrl'] === null
                  ? null
                  : String(body['coverPhotoDataUrl'])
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
        const audioDataUrl = typeof body['audioDataUrl'] === 'string' ? body['audioDataUrl'] : null;
        const mediaDataUrl = typeof body['mediaDataUrl'] === 'string' ? body['mediaDataUrl'] : null;
        if (modality === 'VOICE_WAVEFORM' && (!audioDataUrl || !audioDataUrl.startsWith('data:audio/'))) return sendJson(res, 400, { error: 'Record a voice note before posting.' });
        if (modality === 'DUAL_LIVE_LENS' && (!mediaDataUrl || !mediaDataUrl.startsWith('data:image/'))) return sendJson(res, 400, { error: 'Capture a live camera photo before posting.' });
        if (modality === 'LIVE_KEYSTROKE' && topicText.length < 4) return sendJson(res, 400, { error: 'Write at least 4 characters before posting.' });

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
      return sendJson(res, 404, { error: 'Page or action not found.' });
    } catch (err) {
      return sendJson(res, 400, { error: toHumanErrorMessage(err) });
    }
  });

  server.on('close', () => { void db.close(); });
  return { server, router, db };
}

const isDirectMain = process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isDirectMain) {
  const port = Number(process.env['WEB_APP_PORT'] ?? process.env['PORT'] ?? 3000);
  createFlareWebServer('day').server.listen(port, '0.0.0.0', () => {
    console.log(`[FLARE-WEB] Minimal Light-First Web listening on :${port}`);
  });
}
