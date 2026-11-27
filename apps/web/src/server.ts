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
import { WebPostgresPersistence } from './db-sync.js';
import { FlareWebRouter, WEB_BLIND_PAIR_KEY, WEB_KMS_MASTER_KEY } from './router.js';
import type { ConsumerSurfaceId, WebSessionState } from './types.js';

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

    /* 3-Column App Shell */
    .app-layout { max-width: 1180px; margin: 0 auto; display: grid; grid-template-columns: 236px minmax(0, 590px) 292px; gap: 20px; padding: 18px 18px 88px; align-items: start; justify-content: center; }
    .left-sidebar { position: sticky; top: 18px; background: var(--bg-card); border: 1px solid var(--bdr-card); border-radius: 22px; padding: 16px 12px; box-shadow: var(--shadow); display: flex; flex-direction: column; justify-content: space-between; min-height: calc(100vh - 36px); }
    .nav-list { display: flex; flex-direction: column; gap: 3px; margin-top: 14px; }
    .nav-item { width: 100%; border: none; background: transparent; color: var(--txt-label); height: 40px; padding: 0 13px; border-radius: 999px; display: flex; align-items: center; gap: 10px; font-family: var(--font-sans); font-size: 13.5px; font-weight: 600; cursor: pointer; transition: all 140ms ease; text-align: left; }
    .nav-item:hover { background: var(--bg-soft); color: var(--txt-main); }
    .nav-item.active { background: var(--flare-gradient); color: #FFF; font-weight: 700; box-shadow: 0 6px 16px rgba(240, 46, 122, 0.22); }
    .profile-footer { border-top: 1px solid var(--bdr-input); padding-top: 12px; margin-top: 12px; display: flex; flex-direction: column; gap: 8px; }

    .page-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; gap: 10px; }
    .page-title { margin: 0; font-family: var(--font-display); font-size: 21px; font-weight: 800; letter-spacing: -0.02em; }
    .right-sidebar { position: sticky; top: 18px; display: flex; flex-direction: column; gap: 14px; }

    .card { background: var(--bg-card); border: 1px solid var(--bdr-card); border-radius: 20px; padding: 18px 20px; margin-bottom: 14px; box-shadow: var(--shadow); }
    .soft-box { background: var(--bg-soft); border: 1px solid var(--bdr-input); border-radius: 14px; padding: 12px 14px; }

    .stories-card { background: var(--bg-card); border: 1px solid var(--bdr-card); border-radius: 18px; padding: 12px 14px; margin-bottom: 14px; box-shadow: var(--shadow); display: flex; gap: 14px; overflow-x: auto; scrollbar-width: none; }
    .stories-card::-webkit-scrollbar { display: none; }
    .story-item { display: flex; flex-direction: column; align-items: center; gap: 5px; min-width: 58px; flex-shrink: 0; }
    .story-ring { width: 52px; height: 52px; border-radius: 50%; padding: 2px; background: var(--flare-gradient); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .story-ring-in { width: 100%; height: 100%; border-radius: 50%; background: var(--bg-card); padding: 2.5px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
    .story-ring-in .avatar { width: 100%; height: 100%; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
    .story-ring-in .avatar svg { width: 100%; height: 100%; display: block; border-radius: 50%; }
    .story-name { font-size: 11.5px; font-weight: 600; color: var(--txt-label); max-width: 62px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; }

    .avatar { width: 38px; height: 38px; border-radius: 50%; overflow: hidden; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; vertical-align: middle; }
    .avatar.sm { width: 32px; height: 32px; }
    .avatar svg { width: 100%; height: 100%; display: block; border-radius: 50%; }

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

    @media (max-width: 1100px) { .app-layout { grid-template-columns: 224px minmax(0, 590px); } .right-sidebar { display: none; } }
    @media (max-width: 760px) {
      .mobile-topbar, .mobile-bottom-nav { display: flex; }
      .left-sidebar { display: none; }
      .app-layout { grid-template-columns: 1fr; padding: 12px 12px 84px; }
      .auth-page { padding: 14px 12px 24px; }
      .auth-card { padding: 22px 18px 18px; }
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
      try { authToken = sessionStorage.getItem('flare_auth_token') || ''; } catch (_e) {}

      let composerMode = 'LIVE_KEYSTROKE', composerAudience = 'everyone', composerDraft = '', pasteFlag = false, keystrokes = [], lastKeyMs = 0;
      let mediaRecorder = null, micStream = null, isRec = false, recSec = 0, recTimer = null, recAudioUrl = null, recAudioDur = 0;
      let camStream = null, camOpen = false, camImgUrl = null;
      let activeAudio = null, playingId = null, mintedPass = null, decrypted = {}, lastAlibi = null, geo = null, toastT = null;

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
      };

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

      function avatar(seed, sm) {
        const s = String(seed || 'u');
        let h = 0;
        for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
        const cols = [['#FF512F', '#EC297B'], ['#6366F1', '#A855F7'], ['#0EA5E9', '#38BDF8'], ['#10B981', '#34D399'], ['#F59E0B', '#FB7185']][h % 5];
        const ini = s.replace(/^@/, '').trim().slice(0, 2).toUpperCase() || 'FL';
        return '<span class="avatar' + (sm ? ' sm' : '') + '"><svg viewBox="0 0 40 40" width="100%" height="100%"><defs><linearGradient id="g_' + (h % 997) + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="' + cols[0] + '"/><stop offset="100%" stop-color="' + cols[1] + '"/></linearGradient></defs><circle cx="20" cy="20" r="20" fill="url(#g_' + (h % 997) + ')"/><text x="20" y="20" text-anchor="middle" dominant-baseline="central" fill="#FFF" font-family="Plus Jakarta Sans, sans-serif" font-weight="700" font-size="13.5">' + esc(ini) + '</text></svg></span>';
      }

      function humanize(raw) {
        const m = String(raw || '').replace(/^[A-Z][A-Z0-9_]{2,}:\s*/, '').trim();
        if (!m || /^[A-Z][A-Z0-9_]{2,}$/.test(m)) return 'Something went wrong. Please try again.';
        if (/failed to fetch|networkerror|load failed/i.test(m)) return 'Couldn\\'t connect. Check your internet connection and try again.';
        if (/notallowederror|permission denied/i.test(m)) return 'Allow microphone or camera access in your browser settings.';
        if (/notfounderror|requested device not found/i.test(m)) return 'No microphone or camera was found on this device.';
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
        const data = await res.json();
        if (!res.ok) throw new Error(humanize(data.error || 'Something went wrong. Please try again.'));
        return data;
      }

      async function sync(msg, redraw = true) {
        const snap = await api('GET', '/api/state');
        state = snap;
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

        return '<div class="card">' +
          '<div style="display:flex;gap:11px;align-items:flex-start;">' +
            avatar(s.handle || s.displayName) +
            '<div style="flex:1;min-width:0;">' +
              '<textarea id="flareTopicInput" class="textarea" placeholder="What\\'s happening nearby?"></textarea>' +
              media +
              '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;gap:8px;flex-wrap:wrap;">' +
                '<div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">' +
                  '<button type="button" class="btn btn-sm btn-pill ' + (composerMode === 'LIVE_KEYSTROKE' ? 'btn-primary' : '') + '" onclick="window.flareApp.setMode(\\'LIVE_KEYSTROKE\\')">' + IC.pen + '<span>Text</span></button>' +
                  '<button type="button" class="btn btn-sm btn-pill ' + (composerMode === 'VOICE_WAVEFORM' ? 'btn-primary' : '') + '" onclick="window.flareApp.setMode(\\'VOICE_WAVEFORM\\')">' + IC.mic + '<span>Voice</span></button>' +
                  '<button type="button" class="btn btn-sm btn-pill ' + (composerMode === 'DUAL_LIVE_LENS' ? 'btn-primary' : '') + '" onclick="window.flareApp.setMode(\\'DUAL_LIVE_LENS\\')">' + IC.cam + '<span>Camera</span></button>' +
                  (s.campusDomain ? '<select class="select" style="width:auto;height:33px;padding:0 28px 0 12px;border-radius:999px;font-size:12px;" onchange="window.flareApp.setAud(this.value)"><option value="everyone" ' + (composerAudience === 'everyone' ? 'selected' : '') + '>Everyone</option><option value="campus" ' + (composerAudience === 'campus' ? 'selected' : '') + '>' + esc(s.campusDomain) + '</option></select>' : '') +
                '</div>' +
                '<button type="button" class="btn btn-primary btn-sm" style="padding:0 16px;height:35px;" onclick="window.flareApp.dropFlare()"><span>Post</span>' + IC.arrow + '</button>' +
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
        const surf = state.activeSurface, s = state.session;

        if (surf === 'radar') {
          const r = state.radar, near = state.nearbyUsers || [];
          const stories = '<div class="stories-card">' +
            '<div class="story-item"><div class="story-ring"><div class="story-ring-in">' + avatar(s.handle || s.displayName) + '</div></div><span class="story-name">You</span></div>' +
            near.map((u) => '<div class="story-item"><div class="story-ring"><div class="story-ring-in">' + avatar(u.handle) + '</div></div><span class="story-name">' + esc(u.displayName) + '</span></div>').join('') +
          '</div>';

          const feed = r.capsules.length === 0
            ? '<div class="card" style="text-align:center;padding:30px 20px;">' +
                '<div style="font-family:var(--font-display);font-size:16px;font-weight:700;margin-bottom:4px;">No live posts nearby</div>' +
                '<p style="margin:0;font-size:13.5px;color:var(--txt-sub);">Share a moment above to open the first pod in ' + esc(s.cityLabel || 'your area') + '.</p>' +
              '</div>'
            : r.capsules.map((c) => {
                const mine = c.authorUserId === s.userId, open = Boolean(c.isUnlockedForViewer);
                return '<article class="card">' +
                  '<div class="post-header"><div class="post-author">' + avatar(c.authorHandle || c.authorDisplayName) +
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
                  return '<div class="soft-box" style="display:flex;align-items:center;justify-content:space-between;gap:8px;"><div style="display:flex;align-items:center;gap:9px;min-width:0;">' + avatar(m.handle, true) + '<div style="min-width:0;"><div style="font-weight:600;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(m.displayName) + (me ? ' (You)' : '') + '</div><div style="font-size:11.5px;color:var(--txt-sub);">@' + esc(m.handle) + '</div></div></div>' +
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
              : '<div class="card">' + o.peers.map((p, i) => '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:' + (i ? '12px 0 0' : '0') + ';border-top:' + (i ? '1px solid var(--bdr-input)' : 'none') + ';"><div style="display:flex;align-items:center;gap:10px;">' + avatar(p.handle) + '<div><div style="font-weight:700;font-size:14px;">' + esc(p.displayName) + ' <span class="badge ' + (p.tier === 'INNER' ? 'accent' : '') + '">' + (p.tier === 'INNER' ? 'Close 15' : 'Circle') + '</span></div><div style="font-size:12px;color:var(--txt-sub);">@' + esc(p.handle) + '</div></div></div><div style="display:flex;gap:6px;">' + (p.tier !== 'INNER' ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.nominate(\\'' + esc(p.peerId) + '\\')">' + (p.nominatedForInner ? 'Sent' : 'Close 15') + '</button>' : '') + '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.openDoor(\\'' + esc(p.peerId) + '\\')">Meet Halfway</button></div></div>').join('') + '</div>') +
            (o.activeOpenDoorBeacon ? '<div class="card"><span class="badge live" style="margin-bottom:6px;">Midpoint with ' + esc(o.activeOpenDoorBeacon.peerName) + '</span><div style="font-weight:700;font-size:15px;">' + esc(o.activeOpenDoorBeacon.midpointVenueName) + '</div><div style="font-size:13px;color:var(--txt-sub);">' + esc(o.activeOpenDoorBeacon.midpointAddress) + ' • ~' + o.activeOpenDoorBeacon.myTravelMinutes + 'm walk</div></div>' : '') +
            '<div class="card"><div style="font-weight:700;font-size:15px;margin-bottom:4px;">Safety Call</div><p style="margin:0 0 10px;font-size:13px;color:var(--txt-sub);">Trigger an instant incoming excuse call.</p><div style="display:flex;gap:6px;flex-wrap:wrap;"><button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.alibi(\\'MOM\\')">' + IC.phone + '<span>Mom</span></button><button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.alibi(\\'ROOMMATE\\')">' + IC.phone + '<span>Roommate</span></button><button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.alibi(\\'TEAM_LEAD\\')">' + IC.phone + '<span>Work Lead</span></button></div>' +
            (lastAlibi ? '<div class="soft-box" style="margin-top:10px;font-size:13px;"><strong>' + esc(lastAlibi.callerLabel) + ':</strong> "' + esc(lastAlibi.openingLine) + '"</div>' : '') + '</div>';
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
            (near.length === 0 ? '<div style="font-size:13px;color:var(--txt-sub);">No one else online nearby yet.</div>' : near.slice(0, 5).map((u) => '<div style="display:flex;align-items:center;gap:9px;padding:5px 0;">' + avatar(u.handle, true) + '<div style="min-width:0;"><div style="font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(u.displayName) + '</div><div style="font-size:11.5px;color:var(--txt-sub);">@' + esc(u.handle) + ' • ' + u.distanceMiles + ' mi</div></div></div>').join('')) +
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
        const navs = [
          { id: 'radar', label: 'Home', icon: IC.home },
          { id: 'pod-room', label: 'Live Pod', icon: IC.pod },
          { id: 'soundtrack-sync', label: 'Music Sync', icon: IC.music },
          { id: 'showdown', label: '9:09 Poll', icon: IC.poll },
          { id: 'constellation', label: 'Memories', icon: IC.vault },
          { id: 'orbits', label: 'Close Circle', icon: IC.orbit },
          { id: 'partner-portal', label: 'Partner Cafes', icon: IC.cafe },
        ];
        mount.innerHTML =
          '<header class="mobile-topbar"><div class="brand"><div class="brand-logo" style="width:32px;height:32px;">' + IC.mark + '</div><span class="brand-title" style="font-size:19px;">Flare</span></div><div style="display:flex;gap:6px;"><button type="button" class="btn btn-sm btn-pill theme-toggle-icon" onclick="window.flareApp.toggleTheme()">' + (isDay ? IC.sun : IC.moon) + '</button><button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.logout()">' + IC.logout + '</button></div></header>' +
          '<div class="app-layout">' +
            '<aside class="left-sidebar"><div><div style="padding:2px 6px;"><div class="brand"><div class="brand-logo">' + IC.mark + '</div><span class="brand-title">Flare</span></div></div><nav class="nav-list">' + navs.map((n) => '<button type="button" class="nav-item ' + (surf === n.id ? 'active' : '') + '" onclick="window.flareApp.nav(\\'' + n.id + '\\')">' + n.icon + '<span>' + n.label + '</span></button>').join('') + '</nav></div>' +
              '<div class="profile-footer"><div style="display:flex;align-items:center;gap:9px;padding:0 4px;">' + avatar(s.handle, true) + '<div style="min-width:0;flex:1;"><div style="font-weight:700;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(s.displayName) + '</div><div style="font-size:11.5px;color:var(--txt-sub);">@' + esc(s.handle) + '</div></div></div><div style="display:flex;gap:6px;"><button type="button" class="btn btn-sm btn-pill theme-toggle-btn" style="flex:1;" onclick="window.flareApp.toggleTheme()">' + (isDay ? IC.sun + '<span>Light</span>' : IC.moon + '<span>Dark</span>') + '</button><button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.logout()">' + IC.logout + '<span>Exit</span></button></div></div>' +
            '</aside>' +
            '<main>' + renderSurface() + '</main>' +
            renderRight() +
          '</div>' +
          '<nav class="mobile-bottom-nav">' + navs.slice(0, 6).map((n) => '<button type="button" class="mob-tab ' + (surf === n.id ? 'active' : '') + '" onclick="window.flareApp.nav(\\'' + n.id + '\\')">' + n.icon + '<span>' + n.label.split(' ')[0] + '</span></button>').join('') + '</nav>';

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
          try { sessionStorage.removeItem('flare_auth_token'); } catch (_e) {}
          state = { authenticated: false, theme: state.theme || 'day', session: null };
          authDraft.displayName = ''; authDraft.handle = ''; authDraft.password = ''; authDraft.campusEmail = ''; authDraft.bio = ''; authDraft.loginHandle = ''; authDraft.loginPassword = '';
          render();
        },
        toggleTheme: act(async () => {
          collectAuthDraft();
          const r = await api('POST', '/api/theme/toggle', {});
          state.theme = r.theme;
          document.documentElement.setAttribute('data-theme', state.theme);
          const isDay = state.theme !== 'night';
          document.querySelectorAll('.theme-toggle-btn').forEach((btn) => {
            btn.innerHTML = (isDay ? IC.sun + '<span>Light</span>' : IC.moon + '<span>Dark</span>');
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
      };

      render();
      if (authToken) sync().catch(() => {});
      setInterval(() => {
        if (!authToken || !state.authenticated || isRec || camOpen || playingId) return;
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

export function createFlareWebServer(
  initialTheme: ThemeMode = 'day',
  options?: { databaseUrl?: string; disablePostgres?: boolean },
): { readonly server: Server; readonly router: FlareWebRouter; readonly db: WebPostgresPersistence } {
  const router = new FlareWebRouter(initialTheme);
  const skipPg = options?.disablePostgres === true || (process.env['NODE_ENV'] === 'test' && !process.env['FORCE_PG_WEB_TEST']);
  const db = new WebPostgresPersistence(skipPg ? 'postgres://invalid:invalid@127.0.0.1:1/disabled' : options?.databaseUrl);
  const mem = new ZeroMockMemoryBackend();

  const server = createServer(async (req, res) => {
    const t0 = performance.now();
    try {
      if (req.socket && typeof req.socket.setNoDelay === 'function') {
        req.socket.setNoDelay(true);
      }
      for (const [k, v] of Object.entries(WEB_SECURITY_HEADERS)) {
        res.setHeader(k, v);
      }

      const url = (req.url ?? '/').split('?')[0] ?? '/';
      const usePg = !skipPg && (await db.ensureConnected());
      const rawToken = extractBearerToken(req);
      const clientIp = (typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0]?.trim() : req.socket.remoteAddress) || '127.0.0.1';

      // DDoS & Brute-force Rate Limit Defense
      const isAuthRoute = url.startsWith('/api/auth/');
      const rateLimit = checkWebRateLimit(clientIp, isAuthRoute ? 40 : 400, 60000);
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
        const user: MemUser = {
          userId: randomUUID(), handle, displayName, pwSalt,
          pwHash: scryptSync(password, pwSalt, 64).toString('hex'),
          bioStatus: String(body['bioStatus'] ?? 'Available nearby'),
          cityLabel: String(body['cityLabel'] ?? 'Dhaka'),
          lat: typeof body['lat'] === 'number' ? body['lat'] : 23.8103,
          lng: typeof body['lng'] === 'number' ? body['lng'] : 90.4125,
          campusDomain, masterDek: randomBytes(24).toString('hex'),
        };
        mem.usersByHandle.set(handle, user);
        mem.usersById.set(user.userId, user);
        const token = `flr_${randomBytes(20).toString('hex')}`;
        mem.sessions.set(token, { token, userId: user.userId, theme: router.getTheme(), activeSurface: 'radar', campusRingActive: false, curiosityUnlocked: false, activePodId: null });
        const userState: WebSessionState = { userId: user.userId, handle: user.handle, displayName: user.displayName, bioStatus: user.bioStatus, cityLabel: user.cityLabel, lat: user.lat, lng: user.lng, isVerifiedAdult: true, campusDomain: user.campusDomain, trustAura: 85, token, tier: 'FREE' };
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
        return sendJson(res, 200, { token, user: { userId: u.userId, handle: u.handle, displayName: u.displayName, cityLabel: u.cityLabel, isVerifiedAdult: true, campusDomain: u.campusDomain, trustAura: 85, token, tier: 'FREE' } });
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
          session: { userId: u.userId, handle: u.handle, displayName: u.displayName, bioStatus: u.bioStatus, cityLabel: u.cityLabel, lat: u.lat, lng: u.lng, isVerifiedAdult: true, campusDomain: u.campusDomain, trustAura: 85, token: ms.token, tier: 'FREE' },
          nearbyUsers: Array.from(mem.usersById.values()).filter((p) => p.userId !== u.userId).map((p) => ({ userId: p.userId, handle: p.handle, displayName: p.displayName, bioStatus: p.bioStatus, cityLabel: p.cityLabel, campusDomain: p.campusDomain, distanceMiles: 0.2 })),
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
            const msg = err instanceof Error ? err.message : 'Unable to update this bid right now.';
            const isForbidden = (err as { code?: string })?.code === 'FORBIDDEN_TENANT_ACCESS' || msg.includes('FORBIDDEN_TENANT_ACCESS');
            return sendJson(res, isForbidden ? 403 : 400, { error: msg });
          }
        }
        if (url === '/api/partner/checkin') return sendJson(res, 200, await db.checkinAtPartnerVenue(sess, String(body['venueId'] ?? ''), Number(body['timeDeltaMs'] ?? 1500)));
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
        mem.capsules.unshift({ capsuleId, podId, cellId: cell.cellId, kind: body['campusOnly'] ? 'campus' : 'pod', title: topicText || `${u.displayName}'s Pod`, authorUserId: u.userId, authorDisplayName: u.displayName, authorHandle: u.handle, authorLocationLabel: u.cityLabel, maskedPreview: 'Hidden', unlockedTopic: topicText || 'Voice Flare', participantCount: 1, distanceMiles: 0.1, campusOnly: Boolean(body['campusOnly']), modality, audioDataUrl, audioDurationSec: Number(body['audioDurationSec'] ?? 0), mediaDataUrl, createdAtUnixMs: Date.now() });
        ms.curiosityUnlocked = true; ms.activePodId = podId;
        return sendJson(res, 200, { capsuleId, podId, isCuriosityUnlocked: true });
      }
      if (url === '/api/pod/join') {
        const podId = String(body['podId'] ?? ''), pod = mem.pods.get(podId);
        if (!pod) return sendJson(res, 404, { error: 'This pod has ended or is no longer available.' });
        if (!pod.members.includes(u.userId)) pod.members.push(u.userId);
        ms.activePodId = podId; ms.activeSurface = 'pod-room';
        return sendJson(res, 200, { podId });
      }
      if (url === '/api/pod/quorum-hold') {
        const podId = String(body['podId'] || ms.activePodId || ''), pod = mem.pods.get(podId);
        if (!pod) return sendJson(res, 404, { error: 'Join an active pod first.' });
        const out = router.triggerQuorumResonanceLock(podId);
        if (!pod.quorumLocked) { pod.quorumLocked = true; pod.expiresAtMs += 900_000; }
        pod.lastHex = out.wireHexPreview;
        return sendJson(res, 200, { locked: true, remainingSeconds: Math.round((pod.expiresAtMs - Date.now()) / 1000), wireHexPreview: out.wireHexPreview });
      }
      if (url === '/api/pod/message') {
        const pod = mem.pods.get(String(body['podId'] || ms.activePodId || ''));
        if (!pod) return sendJson(res, 404, { error: 'Join an active pod before sending a message.' });
        const messageId = `msg_${randomBytes(4).toString('hex')}`;
        pod.messages.push({ messageId, senderUserId: u.userId, senderName: u.displayName, text: String(body['text'] ?? '').trim(), sentAtLabel: 'Now' });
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
        }
        return sendJson(res, 200, { isMutualSpark });
      }
      if (url === '/api/sync/evaluate') {
        const trackTitle = String(body['trackTitle'] ?? body['myIsrc'] ?? '').trim();
        const isrc = String(body['myIsrc'] ?? trackTitle).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        const offsetSec = Number(body['myOffsetSec'] ?? 0);
        mem.musicChecks.set(u.userId, { userId: u.userId, displayName: u.displayName, trackTitle, isrc, offsetSec });
        const matchedListeners = Array.from(mem.musicChecks.values()).filter((m) => m.userId !== u.userId && m.isrc === isrc && Math.abs(m.offsetSec - offsetSec) <= 5.0).map((m) => ({ userId: m.userId, displayName: m.displayName, offsetSec: m.offsetSec, deltaSec: Math.abs(m.offsetSec - offsetSec) }));
        return sendJson(res, 200, { isSynced: matchedListeners.length > 0, matchedListeners });
      }
      if (url === '/api/showdown/create') {
        const showdownId = `shd_${randomBytes(4).toString('hex')}`;
        mem.showdown = { showdownId, metroCode: String(body['metroCode'] ?? 'DAC'), promptText: String(body['promptText'] ?? ''), choiceALabel: String(body['choiceALabel'] ?? ''), choiceBLabel: String(body['choiceBLabel'] ?? ''), votesA: 0, votesB: 0, votesByUser: new Map() };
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
        if (edge.userAId === u.userId) edge.nomA = true; else edge.nomB = true;
        if (edge.nomA && edge.nomB) edge.tier = 'INNER';
        return sendJson(res, 200, { peerId, displayName: mem.usersById.get(peerId)?.displayName ?? 'Friend', tier: edge.tier });
      }
      if (url === '/api/orbits/open-door') {
        const peerId = String(body['peerId'] ?? ''), pu = mem.usersById.get(peerId), epochSlot = deriveEpochSlot(Date.now(), 900);
        const blindTokenHex = computeBlindPairToken(WEB_BLIND_PAIR_KEY, epochSlot, u.userId, peerId, 'fh3:r8:0:0', 'OPEN_DOOR');
        const fv = Array.from(mem.venues.values())[0];
        const beacon = { peerName: pu?.displayName ?? 'Friend', intent: String(body['intent'] ?? 'Coffee'), epochSlot, blindTokenHex, midpointVenueName: fv?.venueName ?? 'Halfway Meetup Point', midpointAddress: fv?.addressLine ?? u.cityLabel, midpointPerk: fv?.perkSummary ?? '15% off', myTravelMinutes: 6 };
        mem.beacons.set(u.userId, beacon);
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
      return sendJson(res, 404, { error: 'Page or action not found.' });
    } catch (err) {
      return sendJson(res, 400, { error: err instanceof Error ? err.message : 'Something went wrong. Please try again.' });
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
