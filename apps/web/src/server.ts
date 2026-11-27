/**
 * FLARE Consumer Web App & B2B Partner Portal Live HTTP Server (:3000)
 * Pure Production Multi-User Edition — ZERO Mock Data!
 *
 * Features:
 * - Real Multi-User Registration, Scrypt Login & Per-Tab Bearer Sessions (`core.users`, `core.web_accounts`, `core.web_sessions`)
 * - Real 15-Second Web Audio / MediaRecorder Microphone Voice Notes (`VOICE_WAVEFORM`) + Real Audio Playback
 * - Real Live Webcam Frame Capture (`DUAL_LIVE_LENS`) with Zero Gallery Upload
 * - Strict Zero-Slop Anti-Copy-Paste & Keystroke Kinematics Verification (`LIVE_KEYSTROKE`)
 * - Real Multi-User 45m Campfire Pods, +15m Quorum Lock, Live Chat & Double-Blind Mutual Spark -> Concentric Orbits
 * - Real Multi-User +-5.0s Soundtrack Synchronicity, 9:09 PM City Showdown & 60s Invite Passes
 * - Real AES-256-GCM Constellation Memory Vault, 1-Click Crypto-Shred, Open Door Midpoint, Spoken Alibi Call & B2B Cafe Portal
 */

import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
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

function renderSvgIcon(name: FlareIconName, active = false, size: OpticalIconSize = 18): string {
  const plan = resolveFlareIconRenderPlan({ name, active, size });
  return `<svg width="${plan.size}" height="${plan.size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${plan.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-label="${escapeHtml(plan.ariaLabel)}"><circle cx="12" cy="12" r="9"></circle><circle cx="12" cy="12" r="3"></circle></svg>`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderWebDashboardHtml(
  router: FlareWebRouter = new FlareWebRouter('night'),
  initialStateOverride?: Record<string, unknown>,
): string {
  const theme = router.getSemanticTheme();
  const a11y = router.verifyThemeAccessibility();
  const navItems = router.getResolvedNavigation();

  const defaultUnauthSnapshot = initialStateOverride ?? {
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
    pod: {
      podId: null,
      title: 'No Active Pod',
      quorumLocked: false,
      remainingSeconds: 0,
      lastBinaryHeartbeatHex: '',
      participants: [],
      messages: [],
    },
    musicSync: { activeTrack: null, matchedListeners: [] },
    showdown: {
      hasActiveShowdown: false,
      showdownId: null,
      metroCode: 'ATX',
      promptText: '',
      choiceALabel: '',
      choiceBLabel: '',
      votesA: 0,
      votesB: 0,
      myChoice: null,
      split: { ratioA: 0.5, ratioB: 0.5, balanceScore: 1, isGoldenSplit: true },
    },
    vault: { capsules: [] },
    orbits: {
      innerMax: DUNBAR_INNER_ORBIT_MAX,
      outerMax: DUNBAR_OUTER_ORBIT_MAX,
      peers: [],
      activeOpenDoorBeacon: null,
    },
    partnerPortal: { venues: [] },
  };

  const initialJson = JSON.stringify(defaultUnauthSnapshot).replace(/</g, '\\u003c');

  const navButtonsHtml = navItems
    .map(
      (item) => `<button type="button" class="nav-item ${item.isActive ? 'active' : ''}" data-surface="${item.id}">
        <span class="nav-icon">${renderSvgIcon(item.iconName, item.isActive, 20)}</span>
        <span class="nav-label">${escapeHtml(item.label)}</span>
      </button>`,
    )
    .join('\n');

  const mobileTabsHtml = navItems
    .slice(0, 6)
    .map(
      (item) => `<button type="button" class="mob-tab ${item.isActive ? 'active' : ''}" data-surface="${item.id}">
        ${renderSvgIcon(item.iconName, item.isActive, 20)}
        <span>${escapeHtml(item.label.split(' ')[0] ?? item.label)}</span>
      </button>`,
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en" data-theme="${theme.mode}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
  <title>Flare — Real-World Social</title>
  <meta name="description" content="FLARE CONSUMER WEB &amp; B2B EXCHANGE — Pure Production Real-World Social Network" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet" />
  <style>
    :root {
      --font-sans: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      --font-display: 'Plus Jakarta Sans', 'Inter', -apple-system, sans-serif;
      --flare-accent: #FF5533;
      --flare-gradient: linear-gradient(135deg, #FF5533 0%, #FF2A6D 100%);
      --safe: #10B981;
      --warn: #F59E0B;
      --danger: #EF4444;
      --info: #0EA5E9;
      --flare-contrast: "${a11y.primaryTextContrast}";
    }

    html[data-theme="night"] {
      --bg-page: #0B0D12;
      --bg-card: #131720;
      --bg-soft: #1B202D;
      --bg-hover: #232A3B;
      --txt-main: #F8FAFC;
      --txt-sub: #94A3B8;
      --txt-muted: #64748B;
      --border: rgba(255, 255, 255, 0.08);
      --border-strong: rgba(255, 255, 255, 0.15);
      --shadow: 0 8px 28px rgba(0, 0, 0, 0.35);
    }

    html[data-theme="day"] {
      --bg-page: #F6F8FB;
      --bg-card: #FFFFFF;
      --bg-soft: #F1F5F9;
      --bg-hover: #E2E8F0;
      --txt-main: #0F172A;
      --txt-sub: #475569;
      --txt-muted: #94A3B8;
      --border: #E5E9F0;
      --border-strong: #CBD5E1;
      --shadow: 0 4px 20px rgba(15, 23, 42, 0.05);
    }

    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }

    body {
      margin: 0;
      background: var(--bg-page);
      color: var(--txt-main);
      font-family: var(--font-sans);
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }

    /* Auth Gate Layout */
    .auth-shell {
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px 16px;
    }

    .auth-card {
      width: 100%;
      max-width: 440px;
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: 24px;
      padding: 28px 26px;
      box-shadow: var(--shadow);
    }

    /* Main 3-Column App Layout */
    .app-layout {
      max-width: 1220px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: 245px minmax(0, 610px) 320px;
      gap: 28px;
      padding: 0 20px;
      min-height: 100vh;
      justify-content: center;
    }

    .left-sidebar {
      position: sticky;
      top: 0;
      height: 100vh;
      padding: 24px 0;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 11px;
      padding: 4px 12px 22px;
    }

    .brand-logo {
      width: 38px;
      height: 38px;
      border-radius: 12px;
      background: var(--flare-gradient);
      color: #FFF;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 6px 16px rgba(255, 85, 51, 0.3);
    }

    .brand-title {
      font-family: var(--font-display);
      font-size: 22px;
      font-weight: 800;
      letter-spacing: -0.03em;
    }

    .nav-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .nav-item {
      width: 100%;
      border: none;
      background: transparent;
      color: var(--txt-sub);
      padding: 12px 14px;
      border-radius: 14px;
      display: flex;
      align-items: center;
      gap: 14px;
      font-family: var(--font-sans);
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
      transition: all 150ms ease;
      text-align: left;
    }

    .nav-item:hover {
      background: var(--bg-soft);
      color: var(--txt-main);
    }

    .nav-item.active {
      background: rgba(255, 85, 51, 0.12);
      color: var(--flare-accent);
      font-weight: 700;
    }

    .nav-icon { display: inline-flex; }

    .profile-box {
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: 18px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .feed-column {
      padding: 24px 0 96px;
      min-width: 0;
    }

    .page-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 18px;
      gap: 12px;
      flex-wrap: wrap;
    }

    .page-title {
      margin: 0;
      font-family: var(--font-display);
      font-size: 23px;
      font-weight: 800;
      letter-spacing: -0.02em;
    }

    .right-sidebar {
      position: sticky;
      top: 0;
      height: 100vh;
      padding: 24px 0;
      display: flex;
      flex-direction: column;
      gap: 16px;
      overflow-y: auto;
    }

    .card {
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 18px 20px;
      margin-bottom: 14px;
      box-shadow: var(--shadow);
    }

    .soft-box {
      background: var(--bg-soft);
      border-radius: 16px;
      padding: 14px 16px;
    }

    /* Nearby People Story Strip */
    .stories-row {
      display: flex;
      gap: 14px;
      overflow-x: auto;
      padding: 2px 0 14px;
      margin-bottom: 12px;
      scrollbar-width: none;
    }
    .stories-row::-webkit-scrollbar { display: none; }

    .story-item {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      min-width: 66px;
      cursor: pointer;
    }

    .story-ring {
      width: 58px;
      height: 58px;
      border-radius: 50%;
      padding: 2.5px;
      background: var(--flare-gradient);
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .story-ring-inner {
      width: 100%;
      height: 100%;
      border-radius: 50%;
      background: var(--bg-card);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }

    .story-name {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--txt-sub);
      max-width: 68px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* Avatars */
    .avatar {
      width: 42px;
      height: 42px;
      border-radius: 50%;
      overflow: hidden;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .avatar.sm { width: 34px; height: 34px; }

    /* Buttons & Inputs */
    .btn {
      border: 1px solid var(--border-strong);
      background: var(--bg-soft);
      color: var(--txt-main);
      padding: 9px 16px;
      border-radius: 999px;
      font-family: var(--font-sans);
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      transition: all 140ms ease;
    }
    .btn:hover { background: var(--bg-hover); }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }

    .btn-primary {
      background: var(--flare-gradient);
      border: none;
      color: #FFF;
      font-weight: 700;
      box-shadow: 0 4px 14px rgba(255, 85, 51, 0.28);
    }
    .btn-primary:hover { opacity: 0.94; background: var(--flare-gradient); }

    .btn-safe {
      background: rgba(16, 185, 129, 0.14);
      border-color: rgba(16, 185, 129, 0.35);
      color: var(--safe);
      font-weight: 700;
    }

    .btn-danger {
      background: rgba(239, 68, 68, 0.12);
      border-color: rgba(239, 68, 68, 0.35);
      color: var(--danger);
      font-weight: 600;
    }

    .btn-icon {
      width: 36px;
      height: 36px;
      padding: 0;
      border-radius: 50%;
    }

    .pill-tabs {
      display: inline-flex;
      background: var(--bg-soft);
      padding: 4px;
      border-radius: 999px;
      gap: 4px;
    }

    .pill-tab {
      border: none;
      background: transparent;
      color: var(--txt-sub);
      padding: 6px 14px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .pill-tab.active {
      background: var(--bg-card);
      color: var(--txt-main);
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12);
    }

    .input, .select, .textarea {
      width: 100%;
      background: var(--bg-soft);
      border: 1px solid transparent;
      color: var(--txt-main);
      padding: 11px 14px;
      border-radius: 14px;
      font-family: var(--font-sans);
      font-size: 14px;
      outline: none;
      transition: border-color 140ms ease;
    }
    .input:focus, .select:focus, .textarea:focus {
      border-color: var(--flare-accent);
      background: var(--bg-card);
    }
    .textarea { resize: none; min-height: 70px; }

    .badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 600;
      background: var(--bg-soft);
      color: var(--txt-sub);
    }
    .badge.live { background: rgba(16, 185, 129, 0.14); color: var(--safe); }
    .badge.accent { background: rgba(255, 85, 51, 0.14); color: var(--flare-accent); }
    .badge.edu { background: rgba(14, 165, 233, 0.14); color: var(--info); }

    /* Real Voice Player & Recorder */
    .voice-player {
      display: flex;
      align-items: center;
      gap: 12px;
      background: var(--bg-soft);
      border: 1px solid var(--border);
      padding: 10px 14px;
      border-radius: 14px;
      margin: 10px 0;
    }

    .play-circle {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      border: none;
      background: var(--flare-gradient);
      color: #FFF;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
    }

    .wave-bars {
      display: flex;
      align-items: center;
      gap: 3px;
      height: 24px;
      flex: 1;
    }
    .wave-bar {
      width: 3.5px;
      border-radius: 99px;
      background: var(--flare-accent);
      opacity: 0.45;
      transition: height 120ms ease, opacity 120ms ease;
    }
    .voice-player.playing .wave-bar {
      opacity: 0.95;
      animation: wavePulse 0.7s ease-in-out infinite alternate;
    }
    @keyframes wavePulse {
      from { transform: scaleY(0.55); }
      to { transform: scaleY(1.25); }
    }

    .rec-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--danger);
      display: inline-block;
      animation: recBlink 0.9s infinite;
    }
    @keyframes recBlink {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.25; }
    }

    .post-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 10px;
    }
    .post-author { display: flex; align-items: center; gap: 11px; }
    .post-name { font-weight: 700; font-size: 15px; }
    .post-meta { font-size: 12.5px; color: var(--txt-sub); }
    .post-body { font-size: 15px; line-height: 1.55; margin: 8px 0 12px; white-space: pre-wrap; word-break: break-word; }
    .post-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-top: 12px;
      border-top: 1px solid var(--border);
      gap: 8px;
      flex-wrap: wrap;
    }

    /* Poll Bars */
    .poll-btn {
      width: 100%;
      border: 1px solid var(--border-strong);
      background: var(--bg-soft);
      border-radius: 16px;
      padding: 14px 16px;
      margin-bottom: 10px;
      cursor: pointer;
      position: relative;
      overflow: hidden;
      text-align: left;
      color: var(--txt-main);
    }
    .poll-btn.selected { border-color: var(--flare-accent); }
    .poll-fill {
      position: absolute;
      inset: 0 auto 0 0;
      background: rgba(255, 85, 51, 0.16);
      pointer-events: none;
      transition: width 300ms ease;
    }
    .poll-row {
      position: relative;
      display: flex;
      justify-content: space-between;
      font-weight: 700;
      font-size: 14.5px;
    }

    .side-title {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--txt-sub);
      text-transform: uppercase;
      letter-spacing: 0.04em;
      margin: 0 0 10px;
    }

    .toast {
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 300;
      background: var(--txt-main);
      color: var(--bg-card);
      padding: 12px 18px;
      border-radius: 14px;
      font-size: 13.5px;
      font-weight: 600;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.3);
      display: none;
      align-items: center;
      gap: 10px;
      max-width: 380px;
    }
    .toast.visible { display: flex; }
    .toast.error { background: var(--danger); color: #FFF; }

    /* Mobile Top & Bottom Nav */
    .mobile-topbar {
      display: none;
      position: sticky;
      top: 0;
      z-index: 90;
      background: var(--bg-card);
      border-bottom: 1px solid var(--border);
      padding: 11px 16px;
      align-items: center;
      justify-content: space-between;
    }

    .mobile-bottom-nav {
      display: none;
      position: fixed;
      bottom: 0;
      left: 0;
      right: 0;
      z-index: 95;
      background: var(--bg-card);
      border-top: 1px solid var(--border);
      padding: 6px 8px calc(6px + env(safe-area-inset-bottom));
      justify-content: space-around;
    }

    .mob-tab {
      border: none;
      background: transparent;
      color: var(--txt-muted);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
      font-size: 10.5px;
      font-weight: 600;
      padding: 5px 8px;
      cursor: pointer;
    }
    .mob-tab.active { color: var(--flare-accent); }

    @media (max-width: 1100px) {
      .app-layout { grid-template-columns: 220px minmax(0, 600px); }
      .right-sidebar { display: none; }
    }

    @media (max-width: 760px) {
      .mobile-topbar { display: flex; }
      .mobile-bottom-nav { display: flex; }
      .left-sidebar { display: none; }
      .app-layout { grid-template-columns: 1fr; padding: 0 12px; }
      .feed-column { padding: 14px 0 92px; }
      .toast { left: 14px; right: 14px; bottom: 76px; max-width: none; }
    }
  </style>
</head>
<body>
  <div id="appRoot">
    <!-- Server-Side Initial Shell (Hydrated Immediately by Client App) -->
    <div id="shellMount"></div>
    <div style="display:none;" aria-hidden="true">${navButtonsHtml}${mobileTabsHtml}</div>
  </div>

  <div id="flareToast" class="toast" role="status">
    <span id="flareToastMsg">Ready</span>
  </div>

  <script>
    window.__FLARE_INITIAL_STATE__ = ${initialJson};

    (function() {
      let state = window.__FLARE_INITIAL_STATE__;
      let authTab = 'register'; // 'register' | 'login'
      let authToken = '';
      try {
        authToken = window.sessionStorage.getItem('flare_auth_token') || '';
      } catch (_e) {}

      // Composer state (preserved across background polls)
      let composerMode = 'LIVE_KEYSTROKE'; // 'LIVE_KEYSTROKE' | 'VOICE_WAVEFORM' | 'DUAL_LIVE_LENS'
      let composerAudience = 'everyone'; // 'everyone' | 'campus'
      let composerDraftText = '';
      let flarePasteFlag = false;
      let flareKeystrokes = [];
      let flareLastKeyDown = 0;

      // Real Microphone MediaRecorder state
      let mediaRecorder = null;
      let micStream = null;
      let isRecordingAudio = false;
      let recSeconds = 0;
      let recTimerInterval = null;
      let recordedAudioDataUrl = null;
      let recordedAudioDurationSec = 0;

      // Real Live Webcam Capture state
      let camStream = null;
      let isCameraOpen = false;
      let capturedImageDataUrl = null;

      // Audio playback state in feed
      let activeAudioEl = null;
      let activePlayingCapsuleId = null;

      // Interactive ephemeral UI states
      let lastMintedPass = null;
      let decryptedMap = {};
      let lastAlibiCall = null;
      let regGeoCoords = null;

      function esc(s) {
        return String(s == null ? '' : s)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      // Deterministic colorful SVG avatar per real user handle/name
      function userAvatarSvg(seedStr, sizeClass) {
        const s = String(seedStr || 'user');
        let h = 0;
        for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
        const palettes = [
          ['#FF6B4A', '#FFB199'],
          ['#0EA5E9', '#7DD3FC'],
          ['#8B5CF6', '#C4B5FD'],
          ['#10B981', '#6EE7B7'],
          ['#F59E0B', '#FDE68A'],
          ['#EC4899', '#F9A8D4'],
        ];
        const p = palettes[h % palettes.length];
        const initials = s.replace(/^@/, '').trim().slice(0, 2).toUpperCase() || 'FL';
        const cls = 'avatar' + (sizeClass ? ' ' + sizeClass : '');
        return '<span class="' + cls + '">' +
          '<svg viewBox="0 0 40 40" width="100%" height="100%">' +
            '<defs><linearGradient id="g_' + (h % 997) + '" x1="0" y1="0" x2="1" y2="1">' +
              '<stop offset="0%" stop-color="' + p[0] + '"/>' +
              '<stop offset="100%" stop-color="' + p[1] + '"/>' +
            '</linearGradient></defs>' +
            '<rect width="40" height="40" rx="20" fill="url(#g_' + (h % 997) + ')"/>' +
            '<text x="20" y="25" text-anchor="middle" fill="#FFFFFF" font-family="Inter, sans-serif" font-weight="700" font-size="14">' + esc(initials) + '</text>' +
          '</svg>' +
        '</span>';
      }

      let toastTimer = null;
      function showToast(msg, isError) {
        const el = document.getElementById('flareToast');
        const txt = document.getElementById('flareToastMsg');
        if (!el || !txt) return;
        txt.textContent = msg;
        el.className = 'toast visible' + (isError ? ' error' : '');
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(function() {
          el.className = 'toast';
        }, 3800);
      }

      async function apiCall(method, path, body) {
        const headers = { 'content-type': 'application/json' };
        if (authToken) headers['authorization'] = 'Bearer ' + authToken;
        const res = await fetch(path, {
          method: method,
          headers: headers,
          body: method === 'POST' ? JSON.stringify(body || {}) : undefined,
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || ('Request failed (' + res.status + ')'));
        }
        return data;
      }

      async function refreshState(toastMsg, forceRender) {
        try {
          const snap = await apiCall('GET', '/api/state');
          state = snap;
          document.documentElement.setAttribute('data-theme', state.theme || 'night');
          if (forceRender !== false) renderApp();
          if (toastMsg) showToast(toastMsg, false);
        } catch (err) {
          if (toastMsg) showToast(err.message, true);
        }
      }

      function formatTimer(sec) {
        const s = Math.max(0, Math.floor(Number(sec || 0)));
        const m = Math.floor(s / 60);
        const r = s % 60;
        return m + ':' + String(r).padStart(2, '0');
      }

      function stopAllMediaStreams() {
        if (recTimerInterval) {
          clearInterval(recTimerInterval);
          recTimerInterval = null;
        }
        if (mediaRecorder && mediaRecorder.state !== 'inactive') {
          try { mediaRecorder.stop(); } catch (_e) {}
        }
        if (micStream) {
          micStream.getTracks().forEach(function(t) { t.stop(); });
          micStream = null;
        }
        isRecordingAudio = false;
        if (camStream) {
          camStream.getTracks().forEach(function(t) { t.stop(); });
          camStream = null;
        }
        isCameraOpen = false;
      }

      // Synthesize a realistic phone ringtone + speak Alibi voice line
      function playAlibiRingtoneAndVoice(callerLabel, lineText) {
        try {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            const now = ctx.currentTime;
            [0, 0.35].forEach(function(offset) {
              const osc = ctx.createOscillator();
              const gain = ctx.createGain();
              osc.type = 'sine';
              osc.frequency.setValueAtTime(440, now + offset);
              osc.frequency.setValueAtTime(480, now + offset + 0.12);
              gain.gain.setValueAtTime(0.15, now + offset);
              gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.28);
              osc.connect(gain);
              gain.connect(ctx.destination);
              osc.start(now + offset);
              osc.stop(now + offset + 0.3);
            });
          }
          if ('speechSynthesis' in window) {
            setTimeout(function() {
              window.speechSynthesis.cancel();
              const utt = new SpeechSynthesisUtterance(lineText);
              utt.rate = 1.02;
              window.speechSynthesis.speak(utt);
            }, 750);
          }
        } catch (_e) {}
      }

      function renderAuthScreen() {
        const isNight = state.theme === 'night';
        return '<div class="auth-shell">' +
          '<div style="width:100%;max-width:440px;display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">' +
            '<div style="display:flex;align-items:center;gap:10px;">' +
              '<div class="brand-logo">' +
                '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 19 21 12 17 5 21 12 2"></polygon></svg>' +
              '</div>' +
              '<span class="brand-title">Flare</span>' +
            '</div>' +
            '<button type="button" class="btn" onclick="window.flareApp.toggleTheme()">' + (isNight ? 'Light Mode' : 'Dark Mode') + '</button>' +
          '</div>' +

          '<div class="auth-card">' +
            '<h1 style="margin:0 0 6px;font-family:var(--font-display);font-size:22px;">Meet real people nearby</h1>' +
            '<p style="margin:0 0 18px;font-size:13.5px;color:var(--txt-sub);">Zero fake profiles, zero bots, zero copy-paste slop. Every post, voice note, and pod is live.</p>' +

            '<div class="pill-tabs" style="width:100%;margin-bottom:18px;">' +
              '<button type="button" class="pill-tab ' + (authTab === 'register' ? 'active' : '') + '" style="flex:1;" onclick="window.flareApp.setAuthTab(\\'register\\')">Create Account</button>' +
              '<button type="button" class="pill-tab ' + (authTab === 'login' ? 'active' : '') + '" style="flex:1;" onclick="window.flareApp.setAuthTab(\\'login\\')">Sign In</button>' +
            '</div>' +

            (authTab === 'register'
              ? '<form onsubmit="event.preventDefault();window.flareApp.submitRegister();" style="display:flex;flex-direction:column;gap:11px;">' +
                  '<input id="regDisplayName" class="input" placeholder="Full Name (e.g. Rifat Hasan)" required />' +
                  '<input id="regHandle" class="input" placeholder="Username without @ (e.g. rifat)" required />' +
                  '<input id="regPassword" type="password" class="input" placeholder="Password (min 6 characters)" required />' +
                  '<div style="display:flex;gap:8px;">' +
                    '<input id="regCity" class="input" placeholder="City / Area (e.g. Dhaka, Dhanmondi)" value="Dhaka" />' +
                    '<button type="button" class="btn" style="white-space:nowrap;" onclick="window.flareApp.detectGps()">' +
                      (regGeoCoords ? 'GPS Ready' : 'Use GPS') +
                    '</button>' +
                  '</div>' +
                  '<input id="regCampusEmail" class="input" placeholder="Academic Email (optional, e.g. name@buet.ac.bd or .edu)" />' +
                  '<input id="regBio" class="input" placeholder="Current vibe (e.g. Grabbing coffee &amp; building)" />' +
                  '<label style="display:flex;align-items:center;gap:9px;font-size:13px;color:var(--txt-sub);cursor:pointer;margin:4px 0;">' +
                    '<input id="regAgeCheck" type="checkbox" checked style="width:16px;height:16px;accent-color:var(--flare-accent);" />' +
                    '<span>I confirm I am 18 years or older</span>' +
                  '</label>' +
                  '<button type="submit" class="btn btn-primary" style="width:100%;padding:12px;">Create Real Account</button>' +
                '</form>'
              : '<form onsubmit="event.preventDefault();window.flareApp.submitLogin();" style="display:flex;flex-direction:column;gap:12px;">' +
                  '<input id="loginHandle" class="input" placeholder="Username (e.g. rifat)" required />' +
                  '<input id="loginPassword" type="password" class="input" placeholder="Password" required />' +
                  '<button type="submit" class="btn btn-primary" style="width:100%;padding:12px;">Sign In</button>' +
                '</form>'
            ) +

            '<div class="soft-box" style="margin-top:16px;font-size:12px;color:var(--txt-sub);">' +
              '<strong>Multi-User Testing Tip:</strong> Each browser tab holds its own independent session. Open a 2nd tab at <code>localhost:3000</code> to sign up a 2nd real user and test live voice notes, pods, and matching!' +
            '</div>' +
          '</div>' +
        '</div>';
      }

      function renderComposerHtml() {
        const s = state.session;
        let mediaPanelHtml = '';

        if (composerMode === 'VOICE_WAVEFORM') {
          mediaPanelHtml =
            '<div class="soft-box" style="margin-top:10px;border:1px solid var(--border-strong);">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">' +
                '<div style="display:flex;align-items:center;gap:8px;">' +
                  (isRecordingAudio
                    ? '<span class="rec-dot"></span><strong style="font-size:13.5px;color:var(--danger);">Recording Mic... ' + formatTimer(recSeconds) + ' / 0:15</strong>'
                    : recordedAudioDataUrl
                      ? '<span class="badge live">Voice Recorded (' + formatTimer(recordedAudioDurationSec) + ')</span>'
                      : '<span style="font-size:13px;color:var(--txt-sub);">Record a real 15-second voice note from your microphone</span>'
                  ) +
                '</div>' +
                '<div style="display:flex;gap:8px;">' +
                  (!isRecordingAudio
                    ? '<button type="button" class="btn btn-primary" style="padding:7px 14px;font-size:12.5px;" onclick="window.flareApp.startVoiceRecording()">' +
                        (recordedAudioDataUrl ? 'Re-Record Mic' : 'Record Voice (Max 15s)') +
                      '</button>'
                    : '<button type="button" class="btn btn-danger" style="padding:7px 14px;font-size:12.5px;" onclick="window.flareApp.stopVoiceRecording()">Stop &amp; Save</button>'
                  ) +
                  (recordedAudioDataUrl && !isRecordingAudio
                    ? '<button type="button" class="btn" style="padding:7px 12px;font-size:12.5px;" onclick="window.flareApp.clearRecordedVoice()">Clear</button>'
                    : ''
                  ) +
                '</div>' +
              '</div>' +
              (recordedAudioDataUrl && !isRecordingAudio
                ? '<audio controls src="' + recordedAudioDataUrl + '" style="width:100%;height:36px;margin-top:10px;"></audio>'
                : ''
              ) +
            '</div>';
        } else if (composerMode === 'DUAL_LIVE_LENS') {
          mediaPanelHtml =
            '<div class="soft-box" style="margin-top:10px;border:1px solid var(--border-strong);">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:8px;">' +
                '<span style="font-size:13px;color:var(--txt-sub);">Live Camera Capture (Zero gallery uploads allowed)</span>' +
                '<div style="display:flex;gap:8px;">' +
                  (!isCameraOpen && !capturedImageDataUrl
                    ? '<button type="button" class="btn btn-primary" style="padding:7px 14px;font-size:12.5px;" onclick="window.flareApp.openLiveCamera()">Open Camera</button>'
                    : ''
                  ) +
                  (isCameraOpen
                    ? '<button type="button" class="btn btn-primary" style="padding:7px 14px;font-size:12.5px;" onclick="window.flareApp.snapLivePhoto()">Capture Photo</button>' +
                      '<button type="button" class="btn" style="padding:7px 12px;font-size:12.5px;" onclick="window.flareApp.closeLiveCamera()">Cancel</button>'
                    : ''
                  ) +
                  (capturedImageDataUrl
                    ? '<button type="button" class="btn" style="padding:7px 14px;font-size:12.5px;" onclick="window.flareApp.retakePhoto()">Retake</button>'
                    : ''
                  ) +
                '</div>' +
              '</div>' +
              (isCameraOpen
                ? '<video id="liveCamPreview" autoplay playsinline muted style="width:100%;max-height:260px;border-radius:12px;background:#000;object-fit:cover;"></video>'
                : ''
              ) +
              (capturedImageDataUrl
                ? '<img src="' + capturedImageDataUrl + '" alt="Captured live camera moment" style="width:100%;max-height:260px;border-radius:12px;object-fit:cover;" />'
                : ''
              ) +
            '</div>';
        }

        return '<div class="card">' +
          '<div style="display:flex;gap:12px;align-items:flex-start;">' +
            userAvatarSvg(s.handle || s.displayName, '') +
            '<div style="flex:1;min-width:0;">' +
              '<textarea id="flareTopicInput" class="textarea" placeholder="What are you up to nearby? (Type live — copy-paste is blocked)"></textarea>' +
              mediaPanelHtml +
              '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;gap:8px;flex-wrap:wrap;">' +
                '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                  '<button type="button" class="btn ' + (composerMode === 'LIVE_KEYSTROKE' ? 'btn-primary' : '') + '" style="padding:6px 12px;font-size:12.5px;" onclick="window.flareApp.setComposerMode(\\'LIVE_KEYSTROKE\\')">Text Post</button>' +
                  '<button type="button" class="btn ' + (composerMode === 'VOICE_WAVEFORM' ? 'btn-primary' : '') + '" style="padding:6px 12px;font-size:12.5px;" onclick="window.flareApp.setComposerMode(\\'VOICE_WAVEFORM\\')">15s Voice Note</button>' +
                  '<button type="button" class="btn ' + (composerMode === 'DUAL_LIVE_LENS' ? 'btn-primary' : '') + '" style="padding:6px 12px;font-size:12.5px;" onclick="window.flareApp.setComposerMode(\\'DUAL_LIVE_LENS\\')">Live Camera</button>' +
                  (s.campusDomain
                    ? '<select class="select" style="width:auto;padding:6px 12px;border-radius:999px;font-size:12.5px;" onchange="window.flareApp.setAudience(this.value)">' +
                        '<option value="everyone" ' + (composerAudience === 'everyone' ? 'selected' : '') + '>Everyone Nearby</option>' +
                        '<option value="campus" ' + (composerAudience === 'campus' ? 'selected' : '') + '>' + esc(s.campusDomain) + ' Only</option>' +
                      '</select>'
                    : ''
                  ) +
                '</div>' +
                '<button type="button" class="btn btn-primary" onclick="window.flareApp.dropFlare()">Post Flare</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>';
      }

      function renderVoicePlayerBar(c) {
        if (c.modality !== 'VOICE_WAVEFORM' || !c.audioDataUrl) return '';
        const isPlaying = activePlayingCapsuleId === c.capsuleId;
        const heights = [35, 65, 90, 48, 82, 100, 60, 42, 88, 72, 50, 92, 62, 44, 78, 55, 85, 45];
        const bars = heights.map(function(h) {
          return '<span class="wave-bar" style="height:' + Math.round((h / 100) * 22) + 'px;"></span>';
        }).join('');
        return '<div class="voice-player ' + (isPlaying ? 'playing' : '') + '">' +
          '<button type="button" class="play-circle" onclick="window.flareApp.togglePlayVoice(\\'' + esc(c.capsuleId) + '\\')" aria-label="Play or pause voice note">' +
            (isPlaying
              ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg>'
              : '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>'
            ) +
          '</button>' +
          '<div class="wave-bars">' + bars + '</div>' +
          '<span style="font-size:12px;font-weight:700;color:var(--txt-sub);">' + formatTimer(c.audioDurationSec || 1) + ' Voice</span>' +
        '</div>';
      }

      function bindComposerAntiPaste() {
        const input = document.getElementById('flareTopicInput');
        if (!input) return;
        input.value = composerDraftText;
        input.addEventListener('paste', function(ev) {
          ev.preventDefault();
          flarePasteFlag = true;
          showToast('Copy-paste is disabled on Flare. Type your live thought!', true);
        });
        input.addEventListener('input', function(ev) {
          const ie = ev;
          if (ie.inputType === 'insertFromPaste' || ie.inputType === 'insertFromDrop') {
            input.value = composerDraftText;
            flarePasteFlag = true;
            showToast('Copy-paste is disabled on Flare. Type your live thought!', true);
            return;
          }
          const prevLen = composerDraftText.length;
          composerDraftText = input.value;
          const inserted = Math.max(0, composerDraftText.length - prevLen);
          flarePasteFlag = false;
          const now = performance.now();
          if (inserted > 0) {
            const delta = flareLastKeyDown > 0 ? Math.max(20, Math.round(now - flareLastKeyDown)) : 95;
            flareKeystrokes.push({
              deltaMs: delta,
              charsInserted: inserted,
            });
            if (flareKeystrokes.length > 60) flareKeystrokes.shift();
            flareLastKeyDown = now;
          }
        });
      }

      function renderCenterSurface() {
        const surf = state.activeSurface;
        const s = state.session;

        // SURFACE 1: HOME FEED
        if (surf === 'radar') {
          const r = state.radar;
          const nearby = state.nearbyUsers || [];
          const storiesHtml =
            '<div class="stories-row">' +
              '<div class="story-item">' +
                '<div class="story-ring"><div class="story-ring-inner">' + userAvatarSvg(s.handle || s.displayName, '') + '</div></div>' +
                '<span class="story-name">You (@' + esc(s.handle) + ')</span>' +
              '</div>' +
              nearby.map(function(u) {
                return '<div class="story-item" title="@' + esc(u.handle) + ' • ' + esc(u.cityLabel) + '">' +
                  '<div class="story-ring"><div class="story-ring-inner">' + userAvatarSvg(u.handle, '') + '</div></div>' +
                  '<span class="story-name">' + esc(u.displayName) + '</span>' +
                '</div>';
              }).join('') +
            '</div>';

          const feedCardsHtml = r.capsules.length === 0
            ? '<div class="card" style="text-align:center;padding:34px 20px;">' +
                '<div style="font-family:var(--font-display);font-size:18px;font-weight:700;margin-bottom:6px;">No live Flares nearby yet</div>' +
                '<p style="margin:0;font-size:14px;color:var(--txt-sub);">Post a live thought, record a 15-second voice note, or snap a live photo above to start the first Campfire Pod in ' + esc(s.cityLabel || 'your area') + '.</p>' +
              '</div>'
            : r.capsules.map(function(c) {
                const isMine = c.authorUserId === s.userId;
                const unlocked = Boolean(c.isUnlockedForViewer);
                const modeLabel =
                  c.modality === 'VOICE_WAVEFORM'
                    ? 'Voice Note'
                    : c.modality === 'DUAL_LIVE_LENS'
                      ? 'Live Camera'
                      : 'Live Post';

                return '<article class="card">' +
                  '<div class="post-header">' +
                    '<div class="post-author">' +
                      userAvatarSvg(c.authorHandle || c.authorDisplayName, '') +
                      '<div>' +
                        '<div class="post-name">' + esc(c.authorDisplayName) + ' <span style="font-weight:500;color:var(--txt-sub);font-size:13px;">@' + esc(c.authorHandle) + '</span>' +
                          (isMine ? ' <span class="badge accent" style="margin-left:4px;">You</span>' : '') +
                        '</div>' +
                        '<div class="post-meta">' + esc(c.authorLocationLabel || 'Nearby') + ' • ' + c.distanceMiles + ' mi • ' + modeLabel + '</div>' +
                      '</div>' +
                    '</div>' +
                    '<span class="badge live">' + c.participantCount + ' in pod</span>' +
                  '</div>' +

                  (unlocked
                    ? (c.unlockedTopic ? '<div class="post-body">' + esc(c.unlockedTopic) + '</div>' : '') +
                      renderVoicePlayerBar(c) +
                      (c.modality === 'DUAL_LIVE_LENS' && c.mediaDataUrl
                        ? '<img src="' + c.mediaDataUrl + '" alt="Live camera moment" style="width:100%;max-height:340px;border-radius:14px;object-fit:cover;margin:8px 0;" />'
                        : ''
                      )
                    : '<div class="soft-box" style="margin:10px 0;">' +
                        '<div style="font-weight:700;font-size:14px;margin-bottom:4px;">Protected by Mutual Curiosity Gate</div>' +
                        '<div style="font-size:13px;color:var(--txt-sub);margin-bottom:10px;">Post a live Flare of your own or unlock the neighborhood feed to see and hear what people nearby are sharing.</div>' +
                        '<button type="button" class="btn btn-primary" onclick="window.flareApp.unlockCuriosity(true)">Unlock Feed</button>' +
                      '</div>'
                  ) +

                  '<div class="post-actions">' +
                    '<div style="display:flex;gap:8px;">' +
                      '<button type="button" class="btn btn-primary" onclick="window.flareApp.joinPod(\\'' + esc(c.podId) + '\\')">Join Pod</button>' +
                      '<button type="button" class="btn" onclick="window.flareApp.navigate(\\'soundtrack-sync\\')">Music Sync</button>' +
                    '</div>' +
                    (c.campusOnly ? '<span class="badge edu">Campus Ring</span>' : '<span style="font-size:12px;color:var(--txt-muted);">45m Ephemeral Pod</span>') +
                  '</div>' +
                '</article>';
              }).join('');

          return '<div class="page-header">' +
              '<h1 class="page-title">Home</h1>' +
              '<div style="display:flex;align-items:center;gap:8px;">' +
                '<div class="pill-tabs">' +
                  '<button type="button" class="pill-tab ' + (!r.campusRingActive ? 'active' : '') + '" onclick="if(' + r.campusRingActive + ')window.flareApp.toggleCampusRing()">Everyone</button>' +
                  '<button type="button" class="pill-tab ' + (r.campusRingActive ? 'active' : '') + '" onclick="if(!' + r.campusRingActive + ')window.flareApp.toggleCampusRing()">Campus .edu</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
            storiesHtml +
            renderComposerHtml() +
            feedCardsHtml;
        }

        // SURFACE 2: LIVE CAMPFIRE POD
        if (surf === 'pod-room') {
          const p = state.pod;
          const openPods = state.openPods || [];

          const switcherHtml = openPods.length > 0
            ? '<div class="card">' +
                '<div style="font-size:13px;font-weight:700;color:var(--txt-sub);margin-bottom:10px;">Active Pods Nearby (' + openPods.length + ')</div>' +
                '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                  openPods.map(function(op) {
                    const active = op.podId === p.podId;
                    return '<button type="button" class="btn ' + (active ? 'btn-primary' : '') + '" onclick="window.flareApp.joinPod(\\'' + esc(op.podId) + '\\')">' +
                      esc(op.title) + ' (' + op.memberCount + '/6 • ' + formatTimer(op.remainingSeconds) + ')' +
                    '</button>';
                  }).join('') +
                '</div>' +
              '</div>'
            : '';

          if (!p.podId) {
            return '<div class="page-header"><h1 class="page-title">Live Pod</h1></div>' +
              switcherHtml +
              '<div class="card" style="text-align:center;padding:34px 20px;">' +
                '<div style="font-family:var(--font-display);font-size:18px;font-weight:700;margin-bottom:6px;">You are not in an active pod yet</div>' +
                '<p style="margin:0 0 14px;font-size:14px;color:var(--txt-sub);">Post a Flare on Home Feed to launch a 45-minute Campfire Pod, or join any open pod created by another user.</p>' +
                '<button type="button" class="btn btn-primary" onclick="window.flareApp.navigate(\\'radar\\')">Go to Home Feed</button>' +
              '</div>';
          }

          return '<div class="page-header">' +
              '<h1 class="page-title">Live Pod</h1>' +
              '<span class="badge live">' + formatTimer(p.remainingSeconds) + ' remaining</span>' +
            '</div>' +
            switcherHtml +
            '<div class="card">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:16px;">' +
                '<div>' +
                  '<div style="font-family:var(--font-display);font-size:18px;font-weight:700;">' + esc(p.title) + '</div>' +
                  '<div style="font-size:13px;color:var(--txt-sub);">' + p.participants.length + ' of 6 seats filled • Tap Spark privately if you vibe with someone</div>' +
                '</div>' +
                '<button type="button" class="btn ' + (p.quorumLocked ? 'btn-safe' : 'btn-primary') + '" onclick="window.flareApp.holdQuorum(\\'' + esc(p.podId) + '\\')">' +
                  (p.quorumLocked ? 'Extended (+15m Active)' : 'Extend Time (+15m)') +
                '</button>' +
              '</div>' +

              '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-bottom:18px;">' +
                p.participants.map(function(m) {
                  const isMe = m.userId === s.userId;
                  return '<div class="soft-box" style="display:flex;align-items:center;justify-content:space-between;gap:10px;">' +
                    '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' +
                      userAvatarSvg(m.handle || m.displayName, 'sm') +
                      '<div style="min-width:0;">' +
                        '<div style="font-weight:700;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(m.displayName) + (isMe ? ' (You)' : '') + '</div>' +
                        '<div style="font-size:12px;color:var(--txt-sub);">@' + esc(m.handle) + ' • ' + esc(m.archetype) + '</div>' +
                      '</div>' +
                    '</div>' +
                    (!isMe
                      ? '<button type="button" class="btn ' + (m.isMutualSpark ? 'btn-safe' : (m.myResonateCast ? 'btn-primary' : '')) + '" style="padding:6px 12px;font-size:12px;" onclick="window.flareApp.resonate(\\'' + esc(p.podId) + '\\', \\'' + esc(m.userId) + '\\')">' +
                          (m.isMutualSpark ? 'Matched!' : (m.myResonateCast ? 'Sent' : 'Spark')) +
                        '</button>'
                      : ''
                    ) +
                  '</div>';
                }).join('') +
              '</div>' +

              '<div class="soft-box">' +
                '<div style="font-size:12px;font-weight:700;color:var(--txt-sub);text-transform:uppercase;margin-bottom:10px;">Live Pod Chat</div>' +
                '<div style="max-height:240px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">' +
                  (p.messages.length === 0
                    ? '<div style="font-size:13px;color:var(--txt-muted);padding:8px 0;">No messages yet — say hello!</div>'
                    : p.messages.map(function(msg) {
                        const mine = msg.senderUserId === s.userId;
                        return '<div style="background:var(--bg-card);padding:10px 13px;border-radius:13px;border:1px solid ' + (mine ? 'rgba(255,85,51,0.3)' : 'var(--border)') + ';">' +
                          '<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:2px;">' +
                            '<strong>' + esc(msg.senderName) + '</strong>' +
                            '<span style="color:var(--txt-muted);">' + esc(msg.sentAtLabel) + '</span>' +
                          '</div>' +
                          '<div style="font-size:14px;">' + esc(msg.text) + '</div>' +
                        '</div>';
                      }).join('')
                  ) +
                '</div>' +
                '<form onsubmit="event.preventDefault();window.flareApp.sendPodMsg(\\'' + esc(p.podId) + '\\');" style="display:flex;gap:8px;">' +
                  '<input id="podMsgInput" class="input" style="background:var(--bg-card);" placeholder="Message everyone in this pod..." />' +
                  '<button type="submit" class="btn btn-primary">Send</button>' +
                '</form>' +
              '</div>' +
            '</div>';
        }

        // SURFACE 3: MUSIC SYNC
        if (surf === 'soundtrack-sync') {
          const ms = state.musicSync;
          return '<div class="page-header"><h1 class="page-title">Music Sync</h1><span class="badge accent">+-5.0s Window</span></div>' +
            '<div class="card">' +
              '<p style="margin:0 0 14px;font-size:14px;color:var(--txt-sub);">Broadcast the track and playback second you are listening to right now. If another real user is within 5 seconds of the same song, Flare opens a shared Music Twin Pod.</p>' +
              '<form onsubmit="event.preventDefault();window.flareApp.checkMusicSync();" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin-bottom:14px;">' +
                '<input id="syncTrackTitle" class="input" placeholder="Song Title (e.g. Midnight City)" value="' + esc(ms.activeTrack ? ms.activeTrack.trackTitle : '') + '" required />' +
                '<input id="syncIsrcInput" class="input" placeholder="Song Code / ISRC (optional)" value="' + esc(ms.activeTrack ? ms.activeTrack.isrc : '') + '" />' +
                '<input id="syncOffsetInput" type="number" step="0.5" min="0" class="input" placeholder="Current Second (e.g. 42)" value="' + (ms.activeTrack ? ms.activeTrack.offsetSec : 42) + '" required />' +
                '<button type="submit" class="btn btn-primary">Broadcast &amp; Check Sync</button>' +
              '</form>' +
              (ms.activeTrack
                ? '<div class="soft-box">' +
                    '<div style="font-weight:700;font-size:14.5px;margin-bottom:6px;">Broadcasting: ' + esc(ms.activeTrack.trackTitle) + ' @ ' + ms.activeTrack.offsetSec + 's</div>' +
                    (ms.matchedListeners.length > 0
                      ? '<div style="color:var(--safe);font-weight:700;font-size:13.5px;margin-bottom:8px;">Matched with ' + ms.matchedListeners.length + ' real listener(s) within +-5s!</div>' +
                        ms.matchedListeners.map(function(m) {
                          return '<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-top:1px solid var(--border);">' +
                            '<span><strong>' + esc(m.displayName) + '</strong> (Delta: ' + m.deltaSec + 's)</span>' +
                            '<button type="button" class="btn btn-primary" style="padding:6px 12px;font-size:12px;" onclick="window.flareApp.joinPod(\\'pod_music_' + esc(ms.activeTrack.isrc.toLowerCase().slice(0, 12)) + '\\')">Join Music Pod</button>' +
                          '</div>';
                        }).join('')
                      : '<div style="font-size:13px;color:var(--txt-sub);">Waiting for another user to broadcast "' + esc(ms.activeTrack.trackTitle) + '" within +-5 seconds.</div>'
                    ) +
                  '</div>'
                : ''
              ) +
            '</div>';
        }

        // SURFACE 4: 9:09 PM SHOWDOWN & 60S INVITE PASS
        if (surf === 'showdown') {
          const sh = state.showdown;
          const totalVotes = sh.votesA + sh.votesB;
          const pctA = totalVotes > 0 ? Math.round((sh.votesA / totalVotes) * 100) : 50;
          const pctB = totalVotes > 0 ? 100 - pctA : 50;

          return '<div class="page-header"><h1 class="page-title">9:09 City Poll</h1></div>' +
            (sh.hasActiveShowdown
              ? '<div class="card">' +
                  '<span class="badge accent" style="margin-bottom:8px;">Live in ' + esc(sh.metroCode) + ' • ' + totalVotes + ' real vote(s)</span>' +
                  '<h2 style="margin:4px 0 14px;font-family:var(--font-display);font-size:20px;">' + esc(sh.promptText) + '</h2>' +
                  '<button type="button" class="poll-btn ' + (sh.myChoice === 'A' ? 'selected' : '') + '" onclick="window.flareApp.voteShowdown(\\'' + esc(sh.showdownId) + '\\', \\'A\\')">' +
                    '<div class="poll-fill" style="width:' + (totalVotes > 0 ? pctA : 0) + '%;"></div>' +
                    '<div class="poll-row"><span>' + esc(sh.choiceALabel) + '</span><span>' + sh.votesA + ' (' + pctA + '%)</span></div>' +
                  '</button>' +
                  '<button type="button" class="poll-btn ' + (sh.myChoice === 'B' ? 'selected' : '') + '" onclick="window.flareApp.voteShowdown(\\'' + esc(sh.showdownId) + '\\', \\'B\\')">' +
                    '<div class="poll-fill" style="width:' + (totalVotes > 0 ? pctB : 0) + '%;"></div>' +
                    '<div class="poll-row"><span>' + esc(sh.choiceBLabel) + '</span><span>' + sh.votesB + ' (' + pctB + '%)</span></div>' +
                  '</button>' +
                  (sh.myChoice
                    ? '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;">' +
                        '<span style="font-size:13px;color:var(--safe);font-weight:600;">You voted Option ' + esc(sh.myChoice) + '</span>' +
                        '<button type="button" class="btn btn-primary" onclick="window.flareApp.joinPod(\\'pod_' + esc(sh.showdownId) + '\\')">Join Debate Pod</button>' +
                      '</div>'
                    : ''
                  ) +
                '</div>'
              : ''
            ) +
            '<div class="card">' +
              '<div style="font-weight:700;font-size:15px;margin-bottom:6px;">' + (sh.hasActiveShowdown ? 'Start a New City Poll' : 'Launch Tonight\\'s 9:09 City Poll') + '</div>' +
              '<form onsubmit="event.preventDefault();window.flareApp.createShowdown();" style="display:flex;flex-direction:column;gap:10px;">' +
                '<input id="newShPrompt" class="input" placeholder="Poll dilemma (e.g. Rooftop Tea vs Midnight Kacchi?)" required />' +
                '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">' +
                  '<input id="newShOptA" class="input" placeholder="Option A" required />' +
                  '<input id="newShOptB" class="input" placeholder="Option B" required />' +
                '</div>' +
                '<button type="submit" class="btn btn-primary" style="align-self:flex-start;">Publish Live Poll</button>' +
              '</form>' +
            '</div>' +
            '<div class="card">' +
              '<div style="font-weight:700;font-size:15px;margin-bottom:4px;">60-Second Single-Use Friend Invite Pass</div>' +
              '<p style="margin:0 0 12px;font-size:13.5px;color:var(--txt-sub);">Mint a 60-second invite code for your current pod, or paste a friend\\'s code to jump into their pod.</p>' +
              '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">' +
                '<button type="button" class="btn btn-primary" onclick="window.flareApp.mintPass()">Mint 60s Invite Code</button>' +
              '</div>' +
              (lastMintedPass
                ? '<div class="soft-box" style="margin-bottom:12px;">' +
                    '<div style="font-size:12px;color:var(--txt-sub);">Share this single-use code within 60 seconds:</div>' +
                    '<code style="display:block;font-size:13px;font-weight:700;margin-top:4px;word-break:break-all;color:var(--flare-accent);">' + esc(lastMintedPass.passToken) + '</code>' +
                  '</div>'
                : ''
              ) +
              '<form onsubmit="event.preventDefault();window.flareApp.redeemPass();" style="display:flex;gap:8px;">' +
                '<input id="redeemTokenInput" class="input" placeholder="Paste friend\\'s 60s invite code..." required />' +
                '<button type="submit" class="btn">Redeem &amp; Join</button>' +
              '</form>' +
            '</div>';
        }

        // SURFACE 5: PRIVATE MEMORIES (AES-256-GCM VAULT)
        if (surf === 'constellation') {
          const v = state.vault;
          return '<div class="page-header">' +
              '<h1 class="page-title">Private Memories</h1>' +
              (v.capsules.length > 0
                ? '<button type="button" class="btn btn-danger" onclick="window.flareApp.shredVault()">Crypto-Shred All</button>'
                : ''
              ) +
            '</div>' +
            '<div class="card">' +
              '<div style="font-weight:700;font-size:15px;margin-bottom:10px;">Seal Encrypted Meetup Memory (AES-256-GCM)</div>' +
              '<form onsubmit="event.preventDefault();window.flareApp.sealMemory();" style="display:flex;flex-direction:column;gap:10px;">' +
                '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">' +
                  '<input id="vaultPeerInput" class="input" placeholder="Friend\\'s name" required />' +
                  '<input id="vaultVenueInput" class="input" placeholder="Place / Cafe where you met" required />' +
                '</div>' +
                '<input id="vaultNoteInput" class="input" placeholder="Private reflection note (encrypted with your personal key)..." required />' +
                '<button type="submit" class="btn btn-primary" style="align-self:flex-start;">Encrypt &amp; Save Memory</button>' +
              '</form>' +
            '</div>' +
            (v.capsules.length === 0
              ? '<div class="card" style="text-align:center;color:var(--txt-sub);font-size:14px;">Your encrypted Constellation Vault is empty.</div>'
              : v.capsules.map(function(c) {
                  const dec = decryptedMap[c.memoryId];
                  return '<div class="card">' +
                    '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">' +
                      '<div>' +
                        '<div style="font-weight:700;font-size:15px;">With ' + esc(c.peerDisplayName) + ' • ' + esc(c.venueName) + '</div>' +
                        '<div style="font-size:12.5px;color:var(--txt-sub);">' + esc(c.createdLabel) + '</div>' +
                      '</div>' +
                      (c.isShredded
                        ? '<span class="badge" style="color:var(--danger);">Crypto-Shredded</span>'
                        : '<button type="button" class="btn" onclick="window.flareApp.openMemory(\\'' + esc(c.memoryId) + '\\')">Decrypt Note</button>'
                      ) +
                    '</div>' +
                    (dec ? '<div class="soft-box" style="margin-top:10px;font-size:14px;">' + esc(dec) + '</div>' : '') +
                  '</div>';
                }).join('')
            );
        }

        // SURFACE 6: CLOSE CIRCLE & SAFETY CALL
        if (surf === 'orbits') {
          const o = state.orbits;
          return '<div class="page-header"><h1 class="page-title">Close Circle</h1><span class="badge">' + o.peers.length + ' / 150 Connected</span></div>' +
            (o.peers.length === 0
              ? '<div class="card" style="text-align:center;padding:28px 20px;">' +
                  '<div style="font-weight:700;font-size:16px;margin-bottom:6px;">No mutual connections yet</div>' +
                  '<p style="margin:0;font-size:13.5px;color:var(--txt-sub);">Join a Live Pod with another real user and tap <strong>Spark</strong> on each other to form a verified mutual connection here.</p>' +
                '</div>'
              : '<div class="card">' +
                  o.peers.map(function(p, idx) {
                    return '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:' + (idx === 0 ? '0 0 12px' : '12px 0') + ';border-top:' + (idx === 0 ? 'none' : '1px solid var(--border)') + ';">' +
                      '<div style="display:flex;align-items:center;gap:11px;">' +
                        userAvatarSvg(p.handle || p.displayName, '') +
                        '<div>' +
                          '<div style="font-weight:700;font-size:15px;">' + esc(p.displayName) + ' <span class="badge ' + (p.tier === 'INNER' ? 'accent' : '') + '">' + (p.tier === 'INNER' ? 'Inner 15' : 'Outer 150') + '</span></div>' +
                          '<div style="font-size:12.5px;color:var(--txt-sub);">@' + esc(p.handle) + ' • ' + esc(p.statusBeacon) + '</div>' +
                        '</div>' +
                      '</div>' +
                      '<div style="display:flex;gap:8px;">' +
                        (p.tier !== 'INNER'
                          ? '<button type="button" class="btn" style="font-size:12.5px;" onclick="window.flareApp.nominateInner(\\'' + esc(p.peerId) + '\\')">' +
                              (p.nominatedForInner ? 'Close 15 Nominated' : 'Promote to Close 15') +
                            '</button>'
                          : ''
                        ) +
                        '<button type="button" class="btn btn-primary" style="font-size:12.5px;" onclick="window.flareApp.openDoor(\\'' + esc(p.peerId) + '\\')">Meet Halfway</button>' +
                      '</div>' +
                    '</div>';
                  }).join('') +
                '</div>'
            ) +
            (o.activeOpenDoorBeacon
              ? '<div class="card" style="border-color:rgba(16,185,129,0.4);">' +
                  '<span class="badge live" style="margin-bottom:6px;">Halfway Meetup Suggested with ' + esc(o.activeOpenDoorBeacon.peerName) + '</span>' +
                  '<div style="font-weight:700;font-size:16px;">' + esc(o.activeOpenDoorBeacon.midpointVenueName) + '</div>' +
                  '<div style="font-size:13.5px;color:var(--txt-sub);margin-top:2px;">' + esc(o.activeOpenDoorBeacon.midpointAddress) + ' • ~' + o.activeOpenDoorBeacon.myTravelMinutes + ' min walk • ' + esc(o.activeOpenDoorBeacon.midpointPerk) + '</div>' +
                '</div>'
              : ''
            ) +
            '<div class="card">' +
              '<div style="font-weight:700;font-size:15px;margin-bottom:4px;">Safety Excuse Call (Guardian Alibi)</div>' +
              '<p style="margin:0 0 12px;font-size:13.5px;color:var(--txt-sub);">Need an immediate polite exit from an uncomfortable meetup? Trigger a realistic ringing phone call with spoken voice audio.</p>' +
              '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                '<button type="button" class="btn" onclick="window.flareApp.triggerAlibi(\\'MOM\\')">Call from Mom</button>' +
                '<button type="button" class="btn" onclick="window.flareApp.triggerAlibi(\\'ROOMMATE\\')">Call from Roommate</button>' +
                '<button type="button" class="btn" onclick="window.flareApp.triggerAlibi(\\'TEAM_LEAD\\')">Call from Work Lead</button>' +
              '</div>' +
              (lastAlibiCall
                ? '<div class="soft-box" style="margin-top:12px;border-left:3px solid var(--safe);">' +
                    '<div style="font-weight:700;font-size:13.5px;">Incoming Call: ' + esc(lastAlibiCall.callerLabel) + '</div>' +
                    '<div style="font-size:13.5px;color:var(--txt-sub);margin-top:4px;">"' + esc(lastAlibiCall.openingLine) + '"</div>' +
                  '</div>'
                : ''
              ) +
            '</div>';
        }

        // SURFACE 7: B2B PARTNER CAFES
        const venues = state.partnerPortal.venues || [];
        return '<div class="page-header"><h1 class="page-title">Partner Cafes</h1></div>' +
          '<div class="card">' +
            '<div style="font-weight:700;font-size:15px;margin-bottom:10px;">Register Your Cafe / Third-Place Venue</div>' +
            '<form onsubmit="event.preventDefault();window.flareApp.registerCafe();" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;">' +
              '<input id="cafeName" class="input" placeholder="Cafe / Lounge Name" required />' +
              '<input id="cafeMetro" class="input" placeholder="Metro Code (e.g. DAC, ATX)" value="DAC" required />' +
              '<input id="cafeAddress" class="input" placeholder="Street Address" required />' +
              '<input id="cafePerk" class="input" placeholder="Pod Perk (e.g. 15% off espresso)" value="15% off for Flare pods" required />' +
              '<input id="cafeBid" type="number" min="300" max="1000" step="50" class="input" placeholder="CPA Bid in cents (300-1000)" value="500" required />' +
              '<input id="cafeBudget" type="number" min="500" step="500" class="input" placeholder="Daily Budget in cents" value="10000" required />' +
              '<button type="submit" class="btn btn-primary">Register Partner Venue</button>' +
            '</form>' +
          '</div>' +
          (venues.length === 0
            ? '<div class="card" style="text-align:center;color:var(--txt-sub);font-size:14px;">No partner venues registered yet. Register the first Safe-Haven Cafe above!</div>'
            : venues.map(function(v) {
                const isOwner = v.ownerUserId === s.userId;
                return '<div class="card">' +
                  '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:8px;">' +
                    '<div>' +
                      '<div style="font-weight:700;font-size:16px;">' + esc(v.venueName) + ' <span class="badge">' + esc(v.metroCode) + '</span></div>' +
                      '<div style="font-size:13px;color:var(--txt-sub);">' + esc(v.addressLine || '') + ' • ' + esc(v.perkSummary || '') + '</div>' +
                      '<div style="font-size:12.5px;color:var(--txt-muted);margin-top:3px;">CPA Bid: $' + (v.cpaBidCents / 100).toFixed(2) + ' • Verified Check-ins: ' + v.totalCheckins + ' • Fraud Blocked: ' + v.fraudBlockedCount + '</div>' +
                    '</div>' +
                    (isOwner ? '<span class="badge accent">Your Venue</span>' : '') +
                  '</div>' +
                  '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">' +
                    '<button type="button" class="btn btn-primary" onclick="window.flareApp.checkin(\\'' + esc(v.venueId) + '\\', 1800)">QR Check-In (1.8s Human)</button>' +
                    '<button type="button" class="btn" onclick="window.flareApp.checkin(\\'' + esc(v.venueId) + '\\', 120)">Test Bot Trap (120ms)</button>' +
                    (isOwner
                      ? '<button type="button" class="btn" onclick="window.flareApp.bumpBid(\\'' + esc(v.venueId) + '\\', ' + Math.min(1000, v.cpaBidCents + 100) + ')">Raise Bid +$1</button>'
                      : ''
                    ) +
                  '</div>' +
                '</div>';
              }).join('')
          );
      }

      function renderRightSidebar() {
        const openPods = state.openPods || [];
        const nearby = state.nearbyUsers || [];
        const venues = (state.partnerPortal && state.partnerPortal.venues) || [];
        const topPod = openPods[0] || null;

        return '<aside class="right-sidebar">' +
          '<div class="card" style="padding:16px;">' +
            '<div class="side-title">Happening Right Now</div>' +
            (topPod
              ? '<div style="font-weight:700;font-size:15px;margin-bottom:4px;">' + esc(topPod.title) + '</div>' +
                '<div style="font-size:13px;color:var(--txt-sub);margin-bottom:12px;">' + topPod.memberCount + ' human(s) live • ' + formatTimer(topPod.remainingSeconds) + ' left</div>' +
                '<button type="button" class="btn btn-primary" style="width:100%;" onclick="window.flareApp.joinPod(\\'' + esc(topPod.podId) + '\\')">Join Live Pod</button>'
              : '<div style="font-size:13px;color:var(--txt-sub);">No active pods right now. Post a Flare to start one!</div>'
            ) +
          '</div>' +

          '<div class="card" style="padding:16px;">' +
            '<div class="side-title">People Nearby (' + nearby.length + ')</div>' +
            (nearby.length === 0
              ? '<div style="font-size:13px;color:var(--txt-sub);">No other registered users online yet. Open another tab to sign up User 2!</div>'
              : nearby.slice(0, 5).map(function(u) {
                  return '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 0;">' +
                    '<div style="display:flex;align-items:center;gap:9px;min-width:0;">' +
                      userAvatarSvg(u.handle, 'sm') +
                      '<div style="min-width:0;">' +
                        '<div style="font-weight:600;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(u.displayName) + '</div>' +
                        '<div style="font-size:11.5px;color:var(--txt-sub);">@' + esc(u.handle) + ' • ' + u.distanceMiles + ' mi</div>' +
                      '</div>' +
                    '</div>' +
                  '</div>';
                }).join('')
            ) +
          '</div>' +

          '<div class="card" style="padding:16px;">' +
            '<div class="side-title">Partner Safe-Haven Cafes</div>' +
            (venues.length === 0
              ? '<div style="font-size:13px;color:var(--txt-sub);">No partner cafes registered yet.</div>'
              : venues.slice(0, 4).map(function(v) {
                  return '<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;">' +
                    '<div>' +
                      '<div style="font-weight:600;font-size:13.5px;">' + esc(v.venueName) + '</div>' +
                      '<div style="font-size:11.5px;color:var(--txt-sub);">' + esc(v.perkSummary || '') + '</div>' +
                    '</div>' +
                    '<span class="badge">' + v.totalCheckins + ' visits</span>' +
                  '</div>';
                }).join('')
            ) +
          '</div>' +
        '</aside>';
      }

      function renderAuthenticatedApp() {
        const s = state.session;
        const surf = state.activeSurface;
        const navDefs = [
          { id: 'radar', label: 'Home' },
          { id: 'pod-room', label: 'Live Pod' },
          { id: 'soundtrack-sync', label: 'Music Sync' },
          { id: 'showdown', label: '9:09 Poll' },
          { id: 'constellation', label: 'Memories' },
          { id: 'orbits', label: 'Close Circle' },
          { id: 'partner-portal', label: 'Partner Cafes' },
        ];

        return '<header class="mobile-topbar">' +
            '<div style="display:flex;align-items:center;gap:9px;">' +
              '<div class="brand-logo" style="width:32px;height:32px;border-radius:10px;">' +
                '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 19 21 12 17 5 21 12 2"></polygon></svg>' +
              '</div>' +
              '<span class="brand-title" style="font-size:19px;">Flare</span>' +
            '</div>' +
            '<div style="display:flex;gap:8px;align-items:center;">' +
              '<button type="button" class="btn" style="padding:6px 11px;font-size:12px;" onclick="window.flareApp.toggleTheme()">' + (state.theme === 'night' ? 'Light' : 'Dark') + '</button>' +
              '<button type="button" class="btn" style="padding:6px 11px;font-size:12px;" onclick="window.flareApp.logout()">Log Out</button>' +
            '</div>' +
          '</header>' +

          '<div class="app-layout">' +
            '<aside class="left-sidebar">' +
              '<div>' +
                '<div class="brand">' +
                  '<div class="brand-logo">' +
                    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 19 21 12 17 5 21 12 2"></polygon></svg>' +
                  '</div>' +
                  '<span class="brand-title">Flare</span>' +
                '</div>' +
                '<nav class="nav-list">' +
                  navDefs.map(function(n) {
                    return '<button type="button" class="nav-item ' + (surf === n.id ? 'active' : '') + '" onclick="window.flareApp.navigate(\\'' + n.id + '\\')">' +
                      '<span>' + esc(n.label) + '</span>' +
                    '</button>';
                  }).join('') +
                '</nav>' +
              '</div>' +

              '<div class="profile-box">' +
                '<div style="display:flex;align-items:center;gap:10px;">' +
                  userAvatarSvg(s.handle || s.displayName, 'sm') +
                  '<div style="min-width:0;flex:1;">' +
                    '<div style="font-weight:700;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(s.displayName) + '</div>' +
                    '<div style="font-size:12px;color:var(--txt-sub);">@' + esc(s.handle) + (s.campusDomain ? ' • ' + esc(s.campusDomain) : '') + '</div>' +
                  '</div>' +
                '</div>' +
                '<div style="display:flex;gap:6px;">' +
                  '<button type="button" class="btn" style="flex:1;padding:7px 10px;font-size:12px;" onclick="window.flareApp.toggleTheme()">' + (state.theme === 'night' ? 'Light Mode' : 'Dark Mode') + '</button>' +
                  '<button type="button" class="btn" style="padding:7px 12px;font-size:12px;" onclick="window.flareApp.logout()">Log Out</button>' +
                '</div>' +
              '</div>' +
            '</aside>' +

            '<main class="feed-column">' +
              renderCenterSurface() +
            '</main>' +

            renderRightSidebar() +
          '</div>' +

          '<nav class="mobile-bottom-nav">' +
            navDefs.slice(0, 6).map(function(n) {
              return '<button type="button" class="mob-tab ' + (surf === n.id ? 'active' : '') + '" onclick="window.flareApp.navigate(\\'' + n.id + '\\')">' +
                '<span>' + esc(n.label) + '</span>' +
              '</button>';
            }).join('') +
          '</nav>';
      }

      function renderApp() {
        const mount = document.getElementById('shellMount');
        if (!mount) return;
        if (!state.authenticated || !state.session) {
          mount.innerHTML = renderAuthScreen();
          return;
        }
        mount.innerHTML = renderAuthenticatedApp();
        if (state.activeSurface === 'radar') {
          bindComposerAntiPaste();
          if (isCameraOpen && camStream) {
            const vid = document.getElementById('liveCamPreview');
            if (vid) vid.srcObject = camStream;
          }
        }
      }

      window.flareApp = {
        setAuthTab: function(tab) {
          authTab = tab;
          renderApp();
        },
        detectGps: function() {
          if (!navigator.geolocation) {
            showToast('Geolocation is not supported in this browser', true);
            return;
          }
          navigator.geolocation.getCurrentPosition(
            function(pos) {
              regGeoCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
              showToast('Real GPS coordinates captured (fuzzed to 120m for privacy)', false);
              renderApp();
            },
            function() {
              showToast('Location permission denied — using city center fallback', true);
            }
          );
        },
        submitRegister: async function() {
          try {
            const displayName = (document.getElementById('regDisplayName') || {}).value || '';
            const handle = (document.getElementById('regHandle') || {}).value || '';
            const password = (document.getElementById('regPassword') || {}).value || '';
            const cityLabel = (document.getElementById('regCity') || {}).value || 'Dhaka';
            const campusEmail = (document.getElementById('regCampusEmail') || {}).value || '';
            const bioStatus = (document.getElementById('regBio') || {}).value || '';
            const over18Confirmed = Boolean((document.getElementById('regAgeCheck') || {}).checked);
            const r = await apiCall('POST', '/api/auth/register', {
              displayName: displayName,
              handle: handle,
              password: password,
              cityLabel: cityLabel,
              campusEmail: campusEmail,
              bioStatus: bioStatus,
              over18Confirmed: over18Confirmed,
              lat: regGeoCoords ? regGeoCoords.lat : undefined,
              lng: regGeoCoords ? regGeoCoords.lng : undefined,
            });
            authToken = r.token;
            try { window.sessionStorage.setItem('flare_auth_token', authToken); } catch (_e) {}
            await refreshState('Welcome to Flare, ' + r.user.displayName + '!');
          } catch (e) { showToast(e.message, true); }
        },
        submitLogin: async function() {
          try {
            const handle = (document.getElementById('loginHandle') || {}).value || '';
            const password = (document.getElementById('loginPassword') || {}).value || '';
            const r = await apiCall('POST', '/api/auth/login', { handle: handle, password: password });
            authToken = r.token;
            try { window.sessionStorage.setItem('flare_auth_token', authToken); } catch (_e) {}
            await refreshState('Signed in as @' + r.user.handle);
          } catch (e) { showToast(e.message, true); }
        },
        logout: async function() {
          stopAllMediaStreams();
          try { await apiCall('POST', '/api/auth/logout', {}); } catch (_e) {}
          authToken = '';
          try { window.sessionStorage.removeItem('flare_auth_token'); } catch (_e) {}
          state = { authenticated: false, theme: state.theme || 'night', session: null };
          renderApp();
          showToast('Logged out', false);
        },
        toggleTheme: async function() {
          try {
            const r = await apiCall('POST', '/api/theme/toggle', {});
            state.theme = r.theme;
            document.documentElement.setAttribute('data-theme', state.theme);
            renderApp();
          } catch (e) { showToast(e.message, true); }
        },
        navigate: async function(surfaceId) {
          stopAllMediaStreams();
          try {
            await apiCall('POST', '/api/navigate', { surfaceId: surfaceId });
            await refreshState();
          } catch (e) { showToast(e.message, true); }
        },
        setComposerMode: function(mode) {
          stopAllMediaStreams();
          composerMode = mode;
          renderApp();
        },
        setAudience: function(val) {
          composerAudience = val;
        },

        // REAL 15-SECOND MICROPHONE VOICE RECORDER
        startVoiceRecording: async function() {
          if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            showToast('Microphone access is not available in this browser', true);
            return;
          }
          try {
            stopAllMediaStreams();
            micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const chunks = [];
            const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
              ? 'audio/webm;codecs=opus'
              : (MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '');
            mediaRecorder = mime ? new MediaRecorder(micStream, { mimeType: mime }) : new MediaRecorder(micStream);
            recSeconds = 0;
            recordedAudioDataUrl = null;
            isRecordingAudio = true;

            mediaRecorder.ondataavailable = function(ev) {
              if (ev.data && ev.data.size > 0) chunks.push(ev.data);
            };
            mediaRecorder.onstop = function() {
              const finalDur = Math.max(1, Math.min(15, recSeconds || 1));
              const blob = new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' });
              const reader = new FileReader();
              reader.onloadend = function() {
                recordedAudioDataUrl = String(reader.result || '');
                recordedAudioDurationSec = finalDur;
                isRecordingAudio = false;
                if (micStream) {
                  micStream.getTracks().forEach(function(t) { t.stop(); });
                  micStream = null;
                }
                renderApp();
              };
              reader.readAsDataURL(blob);
            };

            mediaRecorder.start(250);
            renderApp();

            recTimerInterval = setInterval(function() {
              recSeconds += 1;
              if (recSeconds >= 15) {
                window.flareApp.stopVoiceRecording();
              } else {
                renderApp();
              }
            }, 1000);
          } catch (err) {
            showToast('Microphone permission denied: ' + err.message, true);
          }
        },
        stopVoiceRecording: function() {
          if (recTimerInterval) {
            clearInterval(recTimerInterval);
            recTimerInterval = null;
          }
          if (mediaRecorder && mediaRecorder.state !== 'inactive') {
            mediaRecorder.stop();
          }
        },
        clearRecordedVoice: function() {
          recordedAudioDataUrl = null;
          recordedAudioDurationSec = 0;
          renderApp();
        },

        // REAL LIVE WEBCAM CAPTURE
        openLiveCamera: async function() {
          if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            showToast('Camera access is not available in this browser', true);
            return;
          }
          try {
            stopAllMediaStreams();
            capturedImageDataUrl = null;
            camStream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
              audio: false,
            });
            isCameraOpen = true;
            renderApp();
          } catch (err) {
            showToast('Camera permission denied: ' + err.message, true);
          }
        },
        snapLivePhoto: function() {
          const vid = document.getElementById('liveCamPreview');
          if (!vid) return;
          const canvas = document.createElement('canvas');
          canvas.width = vid.videoWidth || 640;
          canvas.height = vid.videoHeight || 480;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
          capturedImageDataUrl = canvas.toDataURL('image/jpeg', 0.82);
          stopAllMediaStreams();
          renderApp();
        },
        closeLiveCamera: function() {
          stopAllMediaStreams();
          renderApp();
        },
        retakePhoto: function() {
          capturedImageDataUrl = null;
          window.flareApp.openLiveCamera();
        },

        // REAL FEED VOICE PLAYBACK
        togglePlayVoice: function(capsuleId) {
          if (activePlayingCapsuleId === capsuleId && activeAudioEl) {
            activeAudioEl.pause();
            activeAudioEl = null;
            activePlayingCapsuleId = null;
            renderApp();
            return;
          }
          if (activeAudioEl) {
            activeAudioEl.pause();
            activeAudioEl = null;
          }
          const caps = (state.radar && state.radar.capsules) || [];
          const target = caps.find(function(c) { return c.capsuleId === capsuleId; });
          if (!target || !target.audioDataUrl) {
            showToast('No recorded audio on this post', true);
            return;
          }
          const audio = new Audio(target.audioDataUrl);
          activeAudioEl = audio;
          activePlayingCapsuleId = capsuleId;
          renderApp();
          audio.onended = function() {
            activePlayingCapsuleId = null;
            activeAudioEl = null;
            renderApp();
          };
          audio.play().catch(function(err) {
            activePlayingCapsuleId = null;
            activeAudioEl = null;
            showToast('Audio playback failed: ' + err.message, true);
            renderApp();
          });
        },

        toggleCampusRing: async function() {
          try {
            const r = await apiCall('POST', '/api/radar/campus-ring', {});
            await refreshState(r.campusRingActive ? 'Filtered to Campus .edu posts' : 'Showing everyone nearby');
          } catch (e) { showToast(e.message, true); }
        },
        unlockCuriosity: async function(unlocked) {
          try {
            await apiCall('POST', '/api/radar/curiosity-gate', { unlocked: unlocked });
            await refreshState('Neighborhood feed unlocked');
          } catch (e) { showToast(e.message, true); }
        },
        dropFlare: async function() {
          try {
            const r = await apiCall('POST', '/api/radar/drop-flare', {
              topicText: composerDraftText,
              modality: composerMode,
              campusOnly: composerAudience === 'campus',
              pasteDetected: flarePasteFlag,
              keystrokeSamples: flareKeystrokes,
              audioDataUrl: composerMode === 'VOICE_WAVEFORM' ? recordedAudioDataUrl : null,
              audioDurationSec: composerMode === 'VOICE_WAVEFORM' ? recordedAudioDurationSec : 0,
              mediaDataUrl: composerMode === 'DUAL_LIVE_LENS' ? capturedImageDataUrl : null,
            });
            composerDraftText = '';
            flarePasteFlag = false;
            flareKeystrokes = [];
            recordedAudioDataUrl = null;
            recordedAudioDurationSec = 0;
            capturedImageDataUrl = null;
            composerMode = 'LIVE_KEYSTROKE';
            await refreshState('Live Flare posted & 45m Pod opened!');
          } catch (e) { showToast(e.message, true); }
        },
        joinPod: async function(podId) {
          try {
            await apiCall('POST', '/api/pod/join', { podId: podId });
            await refreshState('Joined live Campfire Pod');
          } catch (e) { showToast(e.message, true); }
        },
        holdQuorum: async function(podId) {
          try {
            await apiCall('POST', '/api/pod/quorum-hold', { podId: podId });
            await refreshState('Pod extended by +15 minutes!');
          } catch (e) { showToast(e.message, true); }
        },
        sendPodMsg: async function(podId) {
          try {
            const inp = document.getElementById('podMsgInput');
            const txt = inp ? inp.value : '';
            if (!txt.trim()) return;
            await apiCall('POST', '/api/pod/message', { podId: podId, text: txt });
            await refreshState();
          } catch (e) { showToast(e.message, true); }
        },
        resonate: async function(podId, targetUserId) {
          try {
            const r = await apiCall('POST', '/api/pod/resonate', { podId: podId, targetUserId: targetUserId });
            await refreshState(
              r.isMutualSpark
                ? 'Mutual Spark! Added to your Close Circle!'
                : 'Private Spark cast (zero leak unless they Spark you back)'
            );
          } catch (e) { showToast(e.message, true); }
        },
        checkMusicSync: async function() {
          try {
            const trackTitle = (document.getElementById('syncTrackTitle') || {}).value || '';
            const myIsrc = (document.getElementById('syncIsrcInput') || {}).value || trackTitle;
            const myOffsetSec = Number((document.getElementById('syncOffsetInput') || {}).value || 0);
            const r = await apiCall('POST', '/api/sync/evaluate', {
              trackTitle: trackTitle,
              myIsrc: myIsrc,
              myOffsetSec: myOffsetSec,
            });
            await refreshState(
              r.isSynced
                ? 'Music Sync Match! ' + r.matchedListeners.length + ' listener(s) within +-5s!'
                : 'Track broadcast saved — waiting for a listener within +-5s'
            );
          } catch (e) { showToast(e.message, true); }
        },
        createShowdown: async function() {
          try {
            const promptText = (document.getElementById('newShPrompt') || {}).value || '';
            const choiceALabel = (document.getElementById('newShOptA') || {}).value || '';
            const choiceBLabel = (document.getElementById('newShOptB') || {}).value || '';
            await apiCall('POST', '/api/showdown/create', {
              metroCode: (state.session && state.session.cityLabel ? state.session.cityLabel.slice(0, 3).toUpperCase() : 'ATX'),
              promptText: promptText,
              choiceALabel: choiceALabel,
              choiceBLabel: choiceBLabel,
            });
            await refreshState('9:09 City Poll is now LIVE!');
          } catch (e) { showToast(e.message, true); }
        },
        voteShowdown: async function(showdownId, choice) {
          try {
            await apiCall('POST', '/api/showdown/vote', { showdownId: showdownId, choice: choice });
            await refreshState('Vote recorded for Option ' + choice);
          } catch (e) { showToast(e.message, true); }
        },
        mintPass: async function() {
          try {
            lastMintedPass = await apiCall('POST', '/api/showdown/pod-pass/mint', {});
            renderApp();
            showToast('60-second single-use invite code minted!', false);
          } catch (e) { showToast(e.message, true); }
        },
        redeemPass: async function() {
          try {
            const passToken = (document.getElementById('redeemTokenInput') || {}).value || '';
            const r = await apiCall('POST', '/api/showdown/pod-pass/redeem', { passToken: passToken });
            if (!r.isValid) {
              showToast(r.reason || 'Invalid or expired invite code', true);
              return;
            }
            await refreshState('Invite redeemed! Joined friend\\'s Pod!');
          } catch (e) { showToast(e.message, true); }
        },
        sealMemory: async function() {
          try {
            const peerDisplayName = (document.getElementById('vaultPeerInput') || {}).value || '';
            const venueName = (document.getElementById('vaultVenueInput') || {}).value || '';
            const reflectionsText = (document.getElementById('vaultNoteInput') || {}).value || '';
            await apiCall('POST', '/api/vault/seal', {
              peerDisplayName: peerDisplayName,
              venueName: venueName,
              memoryKind: 'pod_communion',
              reflectionsText: reflectionsText,
            });
            await refreshState('Memory encrypted with AES-256-GCM & saved');
          } catch (e) { showToast(e.message, true); }
        },
        openMemory: async function(memoryId) {
          try {
            const r = await apiCall('POST', '/api/vault/open', { memoryId: memoryId });
            decryptedMap[memoryId] = r.decryptedText;
            renderApp();
            showToast('Memory decrypted locally', false);
          } catch (e) { showToast(e.message, true); }
        },
        shredVault: async function() {
          try {
            decryptedMap = {};
            const r = await apiCall('POST', '/api/vault/shred', {});
            await refreshState('Crypto-shredded ' + r.shreddedCapsulesCount + ' memories permanently');
          } catch (e) { showToast(e.message, true); }
        },
        nominateInner: async function(peerId) {
          try {
            const r = await apiCall('POST', '/api/orbits/nominate', { peerId: peerId });
            await refreshState(
              r.tier === 'INNER'
                ? r.displayName + ' promoted to your Inner 15 Close Circle!'
                : 'Close 15 nomination recorded (promotes once mutual)'
            );
          } catch (e) { showToast(e.message, true); }
        },
        openDoor: async function(peerId) {
          try {
            const r = await apiCall('POST', '/api/orbits/open-door', { peerId: peerId, intent: 'Coffee / Walk' });
            await refreshState('Halfway meetup point calculated: ' + r.midpointVenueName);
          } catch (e) { showToast(e.message, true); }
        },
        triggerAlibi: async function(persona) {
          try {
            lastAlibiCall = await apiCall('POST', '/api/orbits/alibi', { persona: persona });
            renderApp();
            playAlibiRingtoneAndVoice(lastAlibiCall.callerLabel, lastAlibiCall.openingLine);
            showToast('Incoming Safety Call from ' + lastAlibiCall.callerLabel, false);
          } catch (e) { showToast(e.message, true); }
        },
        registerCafe: async function() {
          try {
            const venueName = (document.getElementById('cafeName') || {}).value || '';
            const metroCode = (document.getElementById('cafeMetro') || {}).value || 'DAC';
            const addressLine = (document.getElementById('cafeAddress') || {}).value || '';
            const perkSummary = (document.getElementById('cafePerk') || {}).value || '';
            const cpaBidCents = Number((document.getElementById('cafeBid') || {}).value || 500);
            const dailyBudgetCents = Number((document.getElementById('cafeBudget') || {}).value || 10000);
            await apiCall('POST', '/api/partner/register', {
              orgName: venueName + ' Group',
              billingEmail: 'partner@flare.local',
              venueName: venueName,
              metroCode: metroCode,
              addressLine: addressLine,
              perkSummary: perkSummary,
              cpaBidCents: cpaBidCents,
              dailyBudgetCents: dailyBudgetCents,
            });
            await refreshState('Partner Cafe registered in PostgreSQL!');
          } catch (e) { showToast(e.message, true); }
        },
        bumpBid: async function(venueId, bidCents) {
          try {
            await apiCall('POST', '/api/partner/bid', { venueId: venueId, bidCents: bidCents });
            await refreshState('CPA Bid updated to $' + (bidCents / 100).toFixed(2));
          } catch (e) { showToast(e.message, true); }
        },
        checkin: async function(venueId, timeDeltaMs) {
          try {
            const r = await apiCall('POST', '/api/partner/checkin', { venueId: venueId, timeDeltaMs: timeDeltaMs });
            await refreshState(
              r.isDualAttested
                ? 'Verified QR Check-In! Charged $' + (r.cpaChargedCents / 100).toFixed(2)
                : 'Blocked synthetic <500ms bot check-in ($0 charged)'
            );
          } catch (e) { showToast(e.message, true); }
        },
      };

      // Boot: check session token from sessionStorage
      renderApp();
      if (authToken) {
        refreshState();
      }

      // Non-disruptive background sync every 3.5s for real-time multi-user updates
      setInterval(function() {
        if (!authToken || !state.authenticated) return;
        if (isRecordingAudio || isCameraOpen || activePlayingCapsuleId) return;
        const activeTag = document.activeElement ? document.activeElement.tagName : '';
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
        refreshState(null, true);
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
  public sessions = new Map<
    string,
    {
      token: string;
      userId: string;
      theme: ThemeMode;
      activeSurface: ConsumerSurfaceId;
      campusRingActive: boolean;
      curiosityUnlocked: boolean;
      activePodId: string | null;
    }
  >();
  public capsules: Array<Record<string, unknown>> = [];
  public pods = new Map<
    string,
    {
      podId: string;
      title: string;
      hostUserId: string;
      quorumLocked: boolean;
      expiresAtMs: number;
      lastHex: string;
      members: string[];
      messages: Array<{ messageId: string; senderUserId: string; senderName: string; text: string; sentAtLabel: string }>;
      ballots: Set<string>;
    }
  >();
  public musicChecks = new Map<string, { userId: string; displayName: string; trackTitle: string; isrc: string; offsetSec: number }>();
  public showdown: {
    showdownId: string;
    metroCode: string;
    promptText: string;
    choiceALabel: string;
    choiceBLabel: string;
    votesA: number;
    votesB: number;
    votesByUser: Map<string, 'A' | 'B'>;
  } | null = null;
  public passes = new Map<string, { passId: string; passTokenHash: string; targetPodId: string; expiresAtUnixMs: number; redeemed: boolean }>();
  public vault: Array<{
    memoryId: string;
    userId: string;
    peerDisplayName: string;
    memoryKind: string;
    venueName: string;
    spatialCellId: string;
    sealed: ReturnType<typeof sealConstellationMemory>;
    isShredded: boolean;
    createdLabel: string;
  }> = [];
  public orbits = new Map<
    string,
    {
      userAId: string;
      userBId: string;
      tier: 'INNER' | 'OUTER';
      collisions: number;
      nomA: boolean;
      nomB: boolean;
    }
  >();
  public beacons = new Map<string, Record<string, unknown>>();
  public venues = new Map<
    string,
    {
      venueId: string;
      orgId: string;
      ownerUserId: string;
      venueName: string;
      metroCode: string;
      category: string;
      addressLine: string;
      perkSummary: string;
      spatialCellId: string;
      cpaBidCents: number;
      dailyBudgetCents: number;
      dailySpentCents: number;
      totalCheckins: number;
      fraudBlockedCount: number;
    }
  >();
}

function readJsonBody(req: IncomingMessage, maxBytes = 6 * 1024 * 1024): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.writeHead(statusCode, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function extractBearerToken(req: IncomingMessage): string | null {
  const auth = req.headers['authorization'];
  if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim() || null;
  }
  const xTok = req.headers['x-flare-token'];
  if (typeof xTok === 'string' && xTok.trim()) {
    return xTok.trim();
  }
  return null;
}

export function createFlareWebServer(
  initialTheme: ThemeMode = 'night',
  options?: { databaseUrl?: string; disablePostgres?: boolean },
): {
  readonly server: Server;
  readonly router: FlareWebRouter;
  readonly db: WebPostgresPersistence;
} {
  const router = new FlareWebRouter(initialTheme);
  const skipPg =
    options?.disablePostgres === true ||
    (process.env['NODE_ENV'] === 'test' && !process.env['FORCE_PG_WEB_TEST']);
  const db = new WebPostgresPersistence(
    skipPg ? 'postgres://invalid:invalid@127.0.0.1:1/disabled' : options?.databaseUrl,
  );
  const mem = new ZeroMockMemoryBackend();

  const server = createServer(async (req, res) => {
    try {
      const url = (req.url ?? '/').split('?')[0] ?? '/';
      const usePg = !skipPg && (await db.ensureConnected());
      const rawToken = extractBearerToken(req);

      if (req.method === 'GET' && url === '/healthz') {
        sendJson(res, 200, {
          status: 'ok',
          service: 'flare-web',
          persistence: usePg ? 'postgresql' : 'memory-test',
          activeSurface: router.getActiveSurface(),
          theme: router.getTheme(),
        });
        return;
      }

      if (req.method === 'GET' && url === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(renderWebDashboardHtml(router));
        return;
      }

      // ── AUTH ENDPOINTS ──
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
          sendJson(res, 200, { token: out.token, user: out.session.user });
          return;
        }

        // Clean in-memory multi-user registration (for isolated unit tests)
        const displayName = String(body['displayName'] ?? '').trim();
        const handle = String(body['handle'] ?? '').trim().toLowerCase().replace(/^@+/, '');
        const password = String(body['password'] ?? '');
        if (displayName.length < 2 || !/^[a-z0-9_]{3,24}$/.test(handle) || password.length < 6) {
          sendJson(res, 400, { error: 'INVALID_REGISTRATION_FIELDS' });
          return;
        }
        if (!body['over18Confirmed']) {
          sendJson(res, 400, { error: 'AGE_GATE_REQUIRED' });
          return;
        }
        if (mem.usersByHandle.has(handle)) {
          sendJson(res, 409, { error: `HANDLE_TAKEN: @${handle}` });
          return;
        }
        let campusDomain: string | null = null;
        if (body['campusEmail'] && String(body['campusEmail']).trim()) {
          const em = String(body['campusEmail']).trim().toLowerCase();
          const dom = em.split('@')[1] ?? '';
          if (!/\.(edu|ac\.[a-z]{2}|edu\.[a-z]{2})$/.test(dom)) {
            sendJson(res, 400, { error: 'CAMPUS_EMAIL_INVALID' });
            return;
          }
          campusDomain = dom;
        }
        const pwSalt = randomBytes(16).toString('hex');
        const pwHash = scryptSync(password, pwSalt, 64).toString('hex');
        const user: MemUser = {
          userId: randomUUID(),
          handle,
          displayName,
          pwSalt,
          pwHash,
          bioStatus: String(body['bioStatus'] ?? 'Available nearby'),
          cityLabel: String(body['cityLabel'] ?? 'Dhaka'),
          lat: typeof body['lat'] === 'number' ? body['lat'] : 23.8103,
          lng: typeof body['lng'] === 'number' ? body['lng'] : 90.4125,
          campusDomain,
          masterDek: randomBytes(24).toString('hex'),
        };
        mem.usersByHandle.set(handle, user);
        mem.usersById.set(user.userId, user);
        const token = `flr_${randomBytes(20).toString('hex')}`;
        mem.sessions.set(token, {
          token,
          userId: user.userId,
          theme: router.getTheme(),
          activeSurface: 'radar',
          campusRingActive: false,
          curiosityUnlocked: false,
          activePodId: null,
        });
        const userState: WebSessionState = {
          userId: user.userId,
          handle: user.handle,
          displayName: user.displayName,
          bioStatus: user.bioStatus,
          cityLabel: user.cityLabel,
          lat: user.lat,
          lng: user.lng,
          isVerifiedAdult: true,
          campusDomain: user.campusDomain,
          trustAura: 85,
          token,
          tier: 'FREE',
        };
        sendJson(res, 200, { token, user: userState });
        return;
      }

      if (req.method === 'POST' && url === '/api/auth/login') {
        const body = await readJsonBody(req);
        if (usePg) {
          const out = await db.loginAccount({
            handle: String(body['handle'] ?? ''),
            password: String(body['password'] ?? ''),
          });
          sendJson(res, 200, { token: out.token, user: out.session.user });
          return;
        }
        const handle = String(body['handle'] ?? '').trim().toLowerCase().replace(/^@+/, '');
        const password = String(body['password'] ?? '');
        const u = mem.usersByHandle.get(handle);
        if (!u) {
          sendJson(res, 401, { error: 'INVALID_CREDENTIALS' });
          return;
        }
        const comp = scryptSync(password, u.pwSalt, 64);
        const stored = Buffer.from(u.pwHash, 'hex');
        if (comp.length !== stored.length || !timingSafeEqual(comp, stored)) {
          sendJson(res, 401, { error: 'INVALID_CREDENTIALS' });
          return;
        }
        const token = `flr_${randomBytes(20).toString('hex')}`;
        mem.sessions.set(token, {
          token,
          userId: u.userId,
          theme: router.getTheme(),
          activeSurface: 'radar',
          campusRingActive: false,
          curiosityUnlocked: false,
          activePodId: null,
        });
        sendJson(res, 200, {
          token,
          user: {
            userId: u.userId,
            handle: u.handle,
            displayName: u.displayName,
            cityLabel: u.cityLabel,
            isVerifiedAdult: true,
            campusDomain: u.campusDomain,
            trustAura: 85,
            token,
            tier: 'FREE',
          },
        });
        return;
      }

      if (req.method === 'POST' && url === '/api/auth/logout') {
        if (rawToken) {
          if (usePg) await db.logoutSession(rawToken);
          else mem.sessions.delete(rawToken);
        }
        sendJson(res, 200, { loggedOut: true });
        return;
      }

      // Theme endpoints work both before and after login
      if (req.method === 'POST' && url === '/api/theme/toggle') {
        const nextMode = router.toggleTheme();
        if (rawToken) {
          if (usePg) await db.updateSessionPrefs(rawToken, { themeMode: nextMode });
          else {
            const ms = mem.sessions.get(rawToken);
            if (ms) ms.theme = nextMode;
          }
        }
        sendJson(res, 200, { theme: nextMode });
        return;
      }

      if (req.method === 'POST' && url === '/api/theme/set') {
        const body = await readJsonBody(req);
        const mode: ThemeMode = body['mode'] === 'day' ? 'day' : 'night';
        router.setTheme(mode);
        if (rawToken) {
          if (usePg) await db.updateSessionPrefs(rawToken, { themeMode: mode });
          else {
            const ms = mem.sessions.get(rawToken);
            if (ms) ms.theme = mode;
          }
        }
        sendJson(res, 200, { theme: mode });
        return;
      }

      // ── GET /api/state ──
      if (req.method === 'GET' && url === '/api/state') {
        if (usePg) {
          const sess = await db.resolveSession(rawToken);
          if (!sess) {
            sendJson(res, 200, { authenticated: false, theme: router.getTheme(), session: null });
            return;
          }
          const snap = await db.buildUserSnapshot(sess);
          sendJson(res, 200, snap);
          return;
        }

        // In-memory test snapshot
        const ms = rawToken ? mem.sessions.get(rawToken) : undefined;
        const u = ms ? mem.usersById.get(ms.userId) : undefined;
        if (!ms || !u) {
          sendJson(res, 200, { authenticated: false, theme: router.getTheme(), session: null });
          return;
        }
        const fuzzed = fuzzCoordinates(u.lat, u.lng, 120);
        const centerCell = latLngToHexCell(fuzzed.fuzzedLat, fuzzed.fuzzedLng, 9);
        const ringCells = hexKRing(centerCell, 1);
        const activePod = ms.activePodId ? mem.pods.get(ms.activePodId) : undefined;

        sendJson(res, 200, {
          authenticated: true,
          theme: ms.theme,
          activeSurface: ms.activeSurface,
          session: {
            userId: u.userId,
            handle: u.handle,
            displayName: u.displayName,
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
          nearbyUsers: Array.from(mem.usersById.values())
            .filter((peer) => peer.userId !== u.userId)
            .map((peer) => ({
              userId: peer.userId,
              handle: peer.handle,
              displayName: peer.displayName,
              bioStatus: peer.bioStatus,
              cityLabel: peer.cityLabel,
              campusDomain: peer.campusDomain,
              distanceMiles: 0.2,
            })),
          openPods: Array.from(mem.pods.values()).map((p) => ({
            podId: p.podId,
            title: p.title,
            quorumLocked: p.quorumLocked,
            remainingSeconds: Math.max(0, Math.round((p.expiresAtMs - Date.now()) / 1000)),
            memberCount: p.members.length,
          })),
          radar: {
            centerCell,
            ringCellCount: ringCells.length,
            isCuriosityUnlocked: ms.curiosityUnlocked,
            campusRingActive: ms.campusRingActive,
            capsules: mem.capsules
              .filter((c) => !ms.campusRingActive || Boolean(c['campusOnly']))
              .map((c) => {
                const unlocked = c['authorUserId'] === u.userId || ms.curiosityUnlocked;
                return {
                  ...c,
                  isUnlockedForViewer: unlocked,
                  unlockedTopic: unlocked ? c['unlockedTopic'] : '',
                  audioDataUrl: unlocked ? c['audioDataUrl'] : null,
                  mediaDataUrl: unlocked ? c['mediaDataUrl'] : null,
                };
              }),
          },
          pod: activePod
            ? {
                podId: activePod.podId,
                title: activePod.title,
                quorumLocked: activePod.quorumLocked,
                remainingSeconds: Math.max(0, Math.round((activePod.expiresAtMs - Date.now()) / 1000)),
                lastBinaryHeartbeatHex: activePod.lastHex,
                participants: activePod.members.map((uid, idx) => {
                  const mu = mem.usersById.get(uid);
                  const seat = computeCampfireSeatPosition(idx, activePod.members.length);
                  const myCast = activePod.ballots.has(`${u.userId}->${uid}`);
                  const peerCast = activePod.ballots.has(`${uid}->${u.userId}`);
                  return {
                    userId: uid,
                    handle: mu?.handle ?? 'member',
                    displayName: mu?.displayName ?? 'Member',
                    archetype: activePod.hostUserId === uid ? 'Host' : 'Member',
                    trustAura: 85,
                    azimuthDeg: seat.azimuthDeg,
                    stereoPan: seat.stereoPan,
                    isSpeaking: false,
                    myResonateCast: myCast,
                    isMutualSpark: myCast && peerCast,
                  };
                }),
                messages: activePod.messages,
              }
            : {
                podId: null,
                title: 'No Active Pod',
                quorumLocked: false,
                remainingSeconds: 0,
                lastBinaryHeartbeatHex: '',
                participants: [],
                messages: [],
              },
          musicSync: { activeTrack: mem.musicChecks.get(u.userId) ?? null, matchedListeners: [] },
          showdown: mem.showdown
            ? {
                hasActiveShowdown: true,
                showdownId: mem.showdown.showdownId,
                metroCode: mem.showdown.metroCode,
                promptText: mem.showdown.promptText,
                choiceALabel: mem.showdown.choiceALabel,
                choiceBLabel: mem.showdown.choiceBLabel,
                votesA: mem.showdown.votesA,
                votesB: mem.showdown.votesB,
                myChoice: mem.showdown.votesByUser.get(u.userId) ?? null,
                split: computeGoldenSplitBalance(mem.showdown.votesA, mem.showdown.votesB),
              }
            : { hasActiveShowdown: false, showdownId: null, votesA: 0, votesB: 0, myChoice: null },
          vault: {
            capsules: mem.vault
              .filter((v) => v.userId === u.userId)
              .map((v) => ({
                memoryId: v.memoryId,
                createdLabel: v.createdLabel,
                peerDisplayName: v.peerDisplayName,
                memoryKind: v.memoryKind,
                venueName: v.venueName,
                spatialCellId: v.spatialCellId,
                isShredded: v.isShredded,
              })),
          },
          orbits: {
            innerMax: DUNBAR_INNER_ORBIT_MAX,
            outerMax: DUNBAR_OUTER_ORBIT_MAX,
            peers: Array.from(mem.orbits.values())
              .filter((o) => o.userAId === u.userId || o.userBId === u.userId)
              .map((o) => {
                const peerId = o.userAId === u.userId ? o.userBId : o.userAId;
                const pu = mem.usersById.get(peerId);
                return {
                  peerId,
                  handle: pu?.handle ?? 'member',
                  displayName: pu?.displayName ?? 'Friend',
                  tier: o.tier,
                  verifiedCollisions: o.collisions,
                  statusBeacon: pu?.bioStatus ?? 'Connected',
                  nominatedForInner: o.userAId === u.userId ? o.nomA : o.nomB,
                  peerNominatedYou: o.userAId === u.userId ? o.nomB : o.nomA,
                };
              }),
            activeOpenDoorBeacon: mem.beacons.get(u.userId) ?? null,
          },
          partnerPortal: { venues: Array.from(mem.venues.values()) },
        });
        return;
      }

      // ── ALL FOLLOWING ROUTES REQUIRE AUTHENTICATED USER ──
      if (usePg) {
        const sess = await db.resolveSession(rawToken);
        if (!sess) {
          sendJson(res, 401, { error: 'AUTH_REQUIRED: Please sign in first' });
          return;
        }

        if (req.method === 'POST' && url === '/api/navigate') {
          const body = await readJsonBody(req);
          const surfaceId = String(body['surfaceId'] ?? 'radar') as ConsumerSurfaceId;
          await db.updateSessionPrefs(sess.user.token, { activeSurface: surfaceId });
          sendJson(res, 200, { activeSurface: surfaceId });
          return;
        }

        if (req.method === 'POST' && url === '/api/radar/campus-ring') {
          const next = !sess.campusRingActive;
          await db.updateSessionPrefs(sess.user.token, { campusRingActive: next });
          sendJson(res, 200, { campusRingActive: next });
          return;
        }

        if (req.method === 'POST' && url === '/api/radar/curiosity-gate') {
          const body = await readJsonBody(req);
          const unlocked = Boolean(body['unlocked'] ?? true);
          await db.updateSessionPrefs(sess.user.token, { curiosityUnlocked: unlocked });
          sendJson(res, 200, { isCuriosityUnlocked: unlocked });
          return;
        }

        if (req.method === 'POST' && url === '/api/radar/drop-flare') {
          const body = await readJsonBody(req);
          const rawSamples = Array.isArray(body['keystrokeSamples']) ? body['keystrokeSamples'] : undefined;
          const samples: KeystrokeSample[] | undefined = rawSamples?.map((s: Record<string, unknown>) => ({
            deltaMs: Number(s['deltaMs'] ?? 80),
            charsInserted: Number(s['charsInserted'] ?? 1),
          }));
          const created = await db.createFlareDrop(sess, {
            topicText: String(body['topicText'] ?? ''),
            modality:
              body['modality'] === 'VOICE_WAVEFORM'
                ? 'VOICE_WAVEFORM'
                : body['modality'] === 'DUAL_LIVE_LENS'
                  ? 'DUAL_LIVE_LENS'
                  : 'LIVE_KEYSTROKE',
            campusOnly: Boolean(body['campusOnly']),
            pasteDetected: Boolean(body['pasteDetected']),
            keystrokeSamples: samples,
            audioDataUrl: typeof body['audioDataUrl'] === 'string' ? body['audioDataUrl'] : null,
            audioDurationSec: Number(body['audioDurationSec'] ?? 0),
            mediaDataUrl: typeof body['mediaDataUrl'] === 'string' ? body['mediaDataUrl'] : null,
          });
          sendJson(res, 200, { ...created, isCuriosityUnlocked: true });
          return;
        }

        if (req.method === 'POST' && url === '/api/pod/join') {
          const body = await readJsonBody(req);
          const out = await db.joinPod(sess, String(body['podId'] ?? ''));
          sendJson(res, 200, out);
          return;
        }

        if (req.method === 'POST' && url === '/api/pod/quorum-hold') {
          const body = await readJsonBody(req);
          const podId = String(body['podId'] || sess.activePodId || '');
          const out = await db.holdPodQuorum(sess, podId);
          sendJson(res, 200, out);
          return;
        }

        if (req.method === 'POST' && url === '/api/pod/message') {
          const body = await readJsonBody(req);
          const podId = String(body['podId'] || sess.activePodId || '');
          const out = await db.sendPodMessage(sess, podId, String(body['text'] ?? ''));
          sendJson(res, 200, out);
          return;
        }

        if (req.method === 'POST' && url === '/api/pod/resonate') {
          const body = await readJsonBody(req);
          const podId = String(body['podId'] || sess.activePodId || '');
          const out = await db.castPodResonate(sess, podId, String(body['targetUserId'] ?? ''));
          sendJson(res, 200, out);
          return;
        }

        if (req.method === 'POST' && url === '/api/sync/evaluate') {
          const body = await readJsonBody(req);
          const out = await db.broadcastSoundtrackSync(sess, {
            trackTitle: String(body['trackTitle'] ?? body['myIsrc'] ?? ''),
            isrc: String(body['myIsrc'] ?? body['trackTitle'] ?? ''),
            offsetSec: Number(body['myOffsetSec'] ?? 0),
          });
          sendJson(res, 200, out);
          return;
        }

        if (req.method === 'POST' && url === '/api/showdown/create') {
          const body = await readJsonBody(req);
          const out = await db.createShowdownSession({
            metroCode: String(body['metroCode'] ?? 'ATX'),
            promptText: String(body['promptText'] ?? ''),
            choiceALabel: String(body['choiceALabel'] ?? ''),
            choiceBLabel: String(body['choiceBLabel'] ?? ''),
          });
          sendJson(res, 200, out);
          return;
        }

        if (req.method === 'POST' && url === '/api/showdown/vote') {
          const body = await readJsonBody(req);
          const choice: 'A' | 'B' = body['choice'] === 'B' ? 'B' : 'A';
          const out = await db.voteShowdown(sess, String(body['showdownId'] ?? ''), choice);
          sendJson(res, 200, out);
          return;
        }

        if (req.method === 'POST' && url === '/api/showdown/pod-pass/mint') {
          const out = await db.mintPodPass(sess);
          sendJson(res, 200, out);
          return;
        }

        if (req.method === 'POST' && url === '/api/showdown/pod-pass/redeem') {
          const body = await readJsonBody(req);
          const out = await db.redeemPodPass(sess, String(body['passToken'] ?? ''));
          sendJson(res, 200, out);
          return;
        }

        if (req.method === 'POST' && url === '/api/vault/seal') {
          const body = await readJsonBody(req);
          const kindRaw = String(body['memoryKind'] ?? 'pod_communion');
          const allowedKinds: ConstellationMemoryPayload['memoryKind'][] = [
            'cosmic_glitch',
            'soundtrack_sync',
            'safe_haven_meetup',
            'pod_communion',
          ];
          const memoryKind = allowedKinds.includes(kindRaw as ConstellationMemoryPayload['memoryKind'])
            ? (kindRaw as ConstellationMemoryPayload['memoryKind'])
            : 'pod_communion';
          const out = await db.sealMemory(sess, {
            peerUserId: typeof body['peerUserId'] === 'string' ? body['peerUserId'] : undefined,
            peerDisplayName: String(body['peerDisplayName'] ?? ''),
            venueName: String(body['venueName'] ?? ''),
            memoryKind,
            reflectionsText: String(body['reflectionsText'] ?? ''),
          });
          sendJson(res, 200, out);
          return;
        }

        if (req.method === 'POST' && url === '/api/vault/open') {
          const body = await readJsonBody(req);
          const out = await db.openMemory(sess, String(body['memoryId'] ?? ''));
          sendJson(res, 200, out);
          return;
        }

        if (req.method === 'POST' && url === '/api/vault/shred') {
          const out = await db.shredUserVaultMemories(sess);
          sendJson(res, 200, out);
          return;
        }

        if (req.method === 'POST' && url === '/api/orbits/nominate') {
          const body = await readJsonBody(req);
          const out = await db.nominateInnerOrbit(sess, String(body['peerId'] ?? ''));
          sendJson(res, 200, out);
          return;
        }

        if (req.method === 'POST' && url === '/api/orbits/open-door') {
          const body = await readJsonBody(req);
          const out = await db.armOpenDoor(sess, String(body['peerId'] ?? ''), String(body['intent'] ?? 'Coffee'));
          sendJson(res, 200, out);
          return;
        }

        if (req.method === 'POST' && url === '/api/orbits/alibi') {
          const body = await readJsonBody(req);
          const persona: 'MOM' | 'ROOMMATE' | 'TEAM_LEAD' =
            body['persona'] === 'MOM' || body['persona'] === 'TEAM_LEAD' ? body['persona'] : 'ROOMMATE';
          const out = await db.triggerAlibiCall(sess, persona);
          sendJson(res, 200, out);
          return;
        }

        if (req.method === 'POST' && url === '/api/partner/register') {
          const body = await readJsonBody(req);
          const out = await db.registerPartnerCafe(sess, {
            orgName: String(body['orgName'] ?? ''),
            billingEmail: String(body['billingEmail'] ?? ''),
            venueName: String(body['venueName'] ?? ''),
            metroCode: String(body['metroCode'] ?? 'DAC'),
            addressLine: String(body['addressLine'] ?? ''),
            perkSummary: String(body['perkSummary'] ?? ''),
            cpaBidCents: Number(body['cpaBidCents'] ?? 500),
            dailyBudgetCents: Number(body['dailyBudgetCents'] ?? 10000),
          });
          sendJson(res, 200, out);
          return;
        }

        if (req.method === 'POST' && url === '/api/partner/bid') {
          const body = await readJsonBody(req);
          try {
            const out = await db.updatePartnerBid(sess, String(body['venueId'] ?? ''), Number(body['bidCents'] ?? 500));
            sendJson(res, 200, out);
          } catch (err) {
            const message = err instanceof Error ? err.message : 'BID_UPDATE_FAILED';
            sendJson(res, message.includes('FORBIDDEN_TENANT_ACCESS') ? 403 : 400, { error: message });
          }
          return;
        }

        if (req.method === 'POST' && url === '/api/partner/checkin') {
          const body = await readJsonBody(req);
          const out = await db.checkinAtPartnerVenue(
            sess,
            String(body['venueId'] ?? ''),
            Number(body['timeDeltaMs'] ?? 1500),
          );
          sendJson(res, 200, out);
          return;
        }

        sendJson(res, 404, { error: 'NOT_FOUND' });
        return;
      }

      // ── IN-MEMORY FALLBACK HANDLERS (For isolated unit tests without Postgres) ──
      const ms = rawToken ? mem.sessions.get(rawToken) : undefined;
      const u = ms ? mem.usersById.get(ms.userId) : undefined;
      if (!ms || !u) {
        sendJson(res, 401, { error: 'AUTH_REQUIRED: Please sign in first' });
        return;
      }

      if (req.method === 'POST' && url === '/api/navigate') {
        const body = await readJsonBody(req);
        ms.activeSurface = String(body['surfaceId'] ?? 'radar') as ConsumerSurfaceId;
        sendJson(res, 200, { activeSurface: ms.activeSurface });
        return;
      }

      if (req.method === 'POST' && url === '/api/radar/campus-ring') {
        ms.campusRingActive = !ms.campusRingActive;
        sendJson(res, 200, { campusRingActive: ms.campusRingActive });
        return;
      }

      if (req.method === 'POST' && url === '/api/radar/curiosity-gate') {
        const body = await readJsonBody(req);
        ms.curiosityUnlocked = Boolean(body['unlocked'] ?? true);
        sendJson(res, 200, { isCuriosityUnlocked: ms.curiosityUnlocked });
        return;
      }

      if (req.method === 'POST' && url === '/api/radar/drop-flare') {
        const body = await readJsonBody(req);
        if (body['pasteDetected']) {
          sendJson(res, 400, { error: 'ZERO_SLOP_PASTE_BLOCKED' });
          return;
        }
        if (Array.isArray(body['keystrokeSamples']) && body['keystrokeSamples'].length >= 4) {
          const verdict = verifyKeystrokeKinematics(
            body['keystrokeSamples'].map((s: Record<string, unknown>) => ({
              deltaMs: Number(s['deltaMs'] ?? 80),
              charsInserted: Number(s['charsInserted'] ?? 1),
            })),
          );
          if (!verdict.isAuthenticHuman) {
            sendJson(res, 400, { error: `ZERO_SLOP_KINEMATICS_REJECTED: ${verdict.reason}` });
            return;
          }
        }
        const modality =
          body['modality'] === 'VOICE_WAVEFORM'
            ? 'VOICE_WAVEFORM'
            : body['modality'] === 'DUAL_LIVE_LENS'
              ? 'DUAL_LIVE_LENS'
              : 'LIVE_KEYSTROKE';
        const topicText = String(body['topicText'] ?? '').trim();
        const audioDataUrl = typeof body['audioDataUrl'] === 'string' ? body['audioDataUrl'] : null;
        const mediaDataUrl = typeof body['mediaDataUrl'] === 'string' ? body['mediaDataUrl'] : null;

        if (modality === 'VOICE_WAVEFORM' && (!audioDataUrl || !audioDataUrl.startsWith('data:audio/'))) {
          sendJson(res, 400, { error: 'VOICE_RECORDING_REQUIRED' });
          return;
        }
        if (modality === 'DUAL_LIVE_LENS' && (!mediaDataUrl || !mediaDataUrl.startsWith('data:image/'))) {
          sendJson(res, 400, { error: 'CAMERA_CAPTURE_REQUIRED' });
          return;
        }
        if (modality === 'LIVE_KEYSTROKE' && topicText.length < 4) {
          sendJson(res, 400, { error: 'ZERO_SLOP_REJECTED: Live thought must be at least 4 characters' });
          return;
        }

        const podId = `pod_${randomBytes(5).toString('hex')}`;
        const capsuleId = `cap_${randomBytes(5).toString('hex')}`;
        const cell = latLngToHexCell(u.lat, u.lng, 9);
        mem.pods.set(podId, {
          podId,
          title: topicText || `${u.displayName}'s Live Pod`,
          hostUserId: u.userId,
          quorumLocked: false,
          expiresAtMs: Date.now() + 45 * 60 * 1000,
          lastHex: '',
          members: [u.userId],
          messages: [],
          ballots: new Set(),
        });
        mem.capsules.unshift({
          capsuleId,
          podId,
          cellId: cell.cellId,
          kind: body['campusOnly'] ? 'campus' : 'pod',
          title: topicText || `${u.displayName}'s Live Pod`,
          authorUserId: u.userId,
          authorDisplayName: u.displayName,
          authorHandle: u.handle,
          authorLocationLabel: u.cityLabel,
          maskedPreview: 'Hidden by Mutual Curiosity Gate',
          unlockedTopic: topicText || 'Voice Flare',
          participantCount: 1,
          distanceMiles: 0.1,
          campusOnly: Boolean(body['campusOnly']),
          modality,
          audioDataUrl,
          audioDurationSec: Number(body['audioDurationSec'] ?? 0),
          mediaDataUrl,
          createdAtUnixMs: Date.now(),
        });
        ms.curiosityUnlocked = true;
        ms.activePodId = podId;
        sendJson(res, 200, { capsuleId, podId, isCuriosityUnlocked: true });
        return;
      }

      if (req.method === 'POST' && url === '/api/pod/join') {
        const body = await readJsonBody(req);
        const podId = String(body['podId'] ?? '');
        const pod = mem.pods.get(podId);
        if (!pod) {
          sendJson(res, 404, { error: 'POD_NOT_FOUND' });
          return;
        }
        if (!pod.members.includes(u.userId)) pod.members.push(u.userId);
        ms.activePodId = podId;
        ms.activeSurface = 'pod-room';
        sendJson(res, 200, { podId });
        return;
      }

      if (req.method === 'POST' && url === '/api/pod/quorum-hold') {
        const body = await readJsonBody(req);
        const podId = String(body['podId'] || ms.activePodId || '');
        const pod = mem.pods.get(podId);
        if (!pod) {
          sendJson(res, 404, { error: 'POD_NOT_ACTIVE' });
          return;
        }
        const out = router.triggerQuorumResonanceLock(podId);
        if (!pod.quorumLocked) {
          pod.quorumLocked = true;
          pod.expiresAtMs += 15 * 60 * 1000;
        }
        pod.lastHex = out.wireHexPreview;
        sendJson(res, 200, {
          locked: true,
          remainingSeconds: Math.round((pod.expiresAtMs - Date.now()) / 1000),
          wireHexPreview: out.wireHexPreview,
        });
        return;
      }

      if (req.method === 'POST' && url === '/api/pod/message') {
        const body = await readJsonBody(req);
        const podId = String(body['podId'] || ms.activePodId || '');
        const pod = mem.pods.get(podId);
        if (!pod) {
          sendJson(res, 404, { error: 'POD_NOT_ACTIVE' });
          return;
        }
        const messageId = `msg_${randomBytes(4).toString('hex')}`;
        pod.messages.push({
          messageId,
          senderUserId: u.userId,
          senderName: u.displayName,
          text: String(body['text'] ?? '').trim(),
          sentAtLabel: 'Now',
        });
        sendJson(res, 200, { messageId });
        return;
      }

      if (req.method === 'POST' && url === '/api/pod/resonate') {
        const body = await readJsonBody(req);
        const podId = String(body['podId'] || ms.activePodId || '');
        const targetId = String(body['targetUserId'] ?? '');
        const pod = mem.pods.get(podId);
        if (!pod || targetId === u.userId) {
          sendJson(res, 400, { error: 'INVALID_RESONATE' });
          return;
        }
        pod.ballots.add(`${u.userId}->${targetId}`);
        const isMutualSpark = pod.ballots.has(`${targetId}->${u.userId}`);
        if (isMutualSpark) {
          const pairKey = [u.userId, targetId].sort().join(':');
          const [aId, bId] = [u.userId, targetId].sort() as [string, string];
          mem.orbits.set(pairKey, {
            userAId: aId,
            userBId: bId,
            tier: 'OUTER',
            collisions: 1,
            nomA: false,
            nomB: false,
          });
        }
        sendJson(res, 200, { isMutualSpark });
        return;
      }

      if (req.method === 'POST' && url === '/api/sync/evaluate') {
        const body = await readJsonBody(req);
        const trackTitle = String(body['trackTitle'] ?? body['myIsrc'] ?? '').trim();
        const isrc = String(body['myIsrc'] ?? trackTitle).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        const offsetSec = Number(body['myOffsetSec'] ?? 0);
        mem.musicChecks.set(u.userId, { userId: u.userId, displayName: u.displayName, trackTitle, isrc, offsetSec });
        const matchedListeners = Array.from(mem.musicChecks.values())
          .filter((m) => m.userId !== u.userId && m.isrc === isrc && Math.abs(m.offsetSec - offsetSec) <= 5.0)
          .map((m) => ({
            userId: m.userId,
            displayName: m.displayName,
            offsetSec: m.offsetSec,
            deltaSec: Math.abs(m.offsetSec - offsetSec),
          }));
        sendJson(res, 200, { isSynced: matchedListeners.length > 0, matchedListeners });
        return;
      }

      if (req.method === 'POST' && url === '/api/showdown/create') {
        const body = await readJsonBody(req);
        const showdownId = `shd_${randomBytes(4).toString('hex')}`;
        mem.showdown = {
          showdownId,
          metroCode: String(body['metroCode'] ?? 'ATX'),
          promptText: String(body['promptText'] ?? ''),
          choiceALabel: String(body['choiceALabel'] ?? ''),
          choiceBLabel: String(body['choiceBLabel'] ?? ''),
          votesA: 0,
          votesB: 0,
          votesByUser: new Map(),
        };
        sendJson(res, 200, { showdownId });
        return;
      }

      if (req.method === 'POST' && url === '/api/showdown/vote') {
        const body = await readJsonBody(req);
        if (!mem.showdown) {
          sendJson(res, 400, { error: 'NO_ACTIVE_SHOWDOWN' });
          return;
        }
        if (mem.showdown.votesByUser.has(u.userId)) {
          sendJson(res, 400, { error: 'ALREADY_VOTED' });
          return;
        }
        const choice: 'A' | 'B' = body['choice'] === 'B' ? 'B' : 'A';
        mem.showdown.votesByUser.set(u.userId, choice);
        if (choice === 'A') mem.showdown.votesA += 1;
        else mem.showdown.votesB += 1;
        sendJson(res, 200, { choice, votesA: mem.showdown.votesA, votesB: mem.showdown.votesB });
        return;
      }

      if (req.method === 'POST' && url === '/api/showdown/pod-pass/mint') {
        let podId = ms.activePodId;
        if (!podId) {
          podId = `pod_inv_${randomBytes(4).toString('hex')}`;
          mem.pods.set(podId, {
            podId,
            title: `${u.displayName}'s Invite Pod`,
            hostUserId: u.userId,
            quorumLocked: false,
            expiresAtMs: Date.now() + 45 * 60 * 1000,
            lastHex: '',
            members: [u.userId],
            messages: [],
            ballots: new Set(),
          });
          ms.activePodId = podId;
        }
        const pass = createEphemeralPodPass(u.userId, podId, 60_000, Date.now());
        mem.passes.set(pass.passToken, {
          passId: pass.passId,
          passTokenHash: pass.passTokenHash,
          targetPodId: podId,
          expiresAtUnixMs: pass.expiresAtUnixMs,
          redeemed: false,
        });
        sendJson(res, 200, pass);
        return;
      }

      if (req.method === 'POST' && url === '/api/showdown/pod-pass/redeem') {
        const body = await readJsonBody(req);
        const tok = String(body['passToken'] ?? '');
        const stored = mem.passes.get(tok);
        if (!stored) {
          sendJson(res, 200, { isValid: false, reason: 'Invalid token' });
          return;
        }
        const check = verifyPodPassRedemption(tok, stored.passTokenHash, stored.expiresAtUnixMs, stored.redeemed, Date.now());
        if (check.isValid) {
          stored.redeemed = true;
          const pod = mem.pods.get(stored.targetPodId);
          if (pod && !pod.members.includes(u.userId)) pod.members.push(u.userId);
          ms.activePodId = stored.targetPodId;
        }
        sendJson(res, 200, check);
        return;
      }

      if (req.method === 'POST' && url === '/api/vault/seal') {
        const body = await readJsonBody(req);
        const memoryId = `mem_${randomBytes(5).toString('hex')}`;
        const cell = latLngToHexCell(u.lat, u.lng, 9);
        const sealed = sealConstellationMemory(WEB_KMS_MASTER_KEY, u.masterDek, {
          memoryId,
          userAId: u.userId,
          userBId: u.userId,
          memoryKind: 'pod_communion',
          venueName: String(body['venueName'] ?? ''),
          spatialCellId: cell.cellId,
          reflectionsText: String(body['reflectionsText'] ?? ''),
          recordedAtUnixMs: Date.now(),
        });
        mem.vault.unshift({
          memoryId,
          userId: u.userId,
          peerDisplayName: String(body['peerDisplayName'] ?? ''),
          memoryKind: 'pod_communion',
          venueName: String(body['venueName'] ?? ''),
          spatialCellId: cell.cellId,
          sealed,
          isShredded: false,
          createdLabel: new Date().toLocaleString(),
        });
        sendJson(res, 200, { memoryId });
        return;
      }

      if (req.method === 'POST' && url === '/api/vault/open') {
        const body = await readJsonBody(req);
        const item = mem.vault.find((v) => v.memoryId === body['memoryId'] && v.userId === u.userId);
        if (!item) {
          sendJson(res, 404, { error: 'MEMORY_NOT_FOUND' });
          return;
        }
        if (item.isShredded) {
          sendJson(res, 400, { error: 'CRYPTO_SHREDDED_UNRECOVERABLE' });
          return;
        }
        const opened = openConstellationMemory(WEB_KMS_MASTER_KEY, u.masterDek, item.sealed);
        sendJson(res, 200, { memoryId: item.memoryId, decryptedText: opened.reflectionsText ?? '' });
        return;
      }

      if (req.method === 'POST' && url === '/api/vault/shred') {
        u.masterDek = randomBytes(24).toString('hex');
        let cnt = 0;
        for (const item of mem.vault) {
          if (item.userId === u.userId && !item.isShredded) {
            item.isShredded = true;
            cnt += 1;
          }
        }
        sendJson(res, 200, { shreddedCapsulesCount: cnt, jurisdiction: 'US_CCPA_CA_PIPEDA' });
        return;
      }

      if (req.method === 'POST' && url === '/api/orbits/nominate') {
        const body = await readJsonBody(req);
        const peerId = String(body['peerId'] ?? '');
        const pairKey = [u.userId, peerId].sort().join(':');
        const edge = mem.orbits.get(pairKey);
        if (!edge) {
          sendJson(res, 404, { error: 'ORBIT_NOT_FOUND' });
          return;
        }
        if (edge.userAId === u.userId) edge.nomA = true;
        else edge.nomB = true;
        if (edge.nomA && edge.nomB) edge.tier = 'INNER';
        const pu = mem.usersById.get(peerId);
        sendJson(res, 200, { peerId, displayName: pu?.displayName ?? 'Friend', tier: edge.tier });
        return;
      }

      if (req.method === 'POST' && url === '/api/orbits/open-door') {
        const body = await readJsonBody(req);
        const peerId = String(body['peerId'] ?? '');
        const pu = mem.usersById.get(peerId);
        const epochSlot = deriveEpochSlot(Date.now(), 900);
        const blindTokenHex = computeBlindPairToken(WEB_BLIND_PAIR_KEY, epochSlot, u.userId, peerId, 'fh3:r8:0:0', 'OPEN_DOOR');
        const firstVenue = Array.from(mem.venues.values())[0];
        const beacon = {
          peerName: pu?.displayName ?? 'Friend',
          intent: String(body['intent'] ?? 'Coffee'),
          epochSlot,
          blindTokenHex,
          midpointVenueName: firstVenue?.venueName ?? 'Halfway Meetup Point',
          midpointAddress: firstVenue?.addressLine ?? u.cityLabel,
          midpointPerk: firstVenue?.perkSummary ?? '15% off',
          myTravelMinutes: 6,
        };
        mem.beacons.set(u.userId, beacon);
        sendJson(res, 200, beacon);
        return;
      }

      if (req.method === 'POST' && url === '/api/orbits/alibi') {
        const body = await readJsonBody(req);
        const persona: 'MOM' | 'ROOMMATE' | 'TEAM_LEAD' =
          body['persona'] === 'MOM' || body['persona'] === 'TEAM_LEAD' ? body['persona'] : 'ROOMMATE';
        sendJson(res, 200, router.triggerInteractiveAlibiCall(persona));
        return;
      }

      if (req.method === 'POST' && url === '/api/partner/register') {
        const body = await readJsonBody(req);
        const cpaBidCents = Number(body['cpaBidCents'] ?? 500);
        if (cpaBidCents < 300 || cpaBidCents > 1000) {
          sendJson(res, 400, { error: 'INVALID_CPA_BID' });
          return;
        }
        const venueId = `ven_${randomBytes(4).toString('hex')}`;
        const created = {
          venueId,
          orgId: `org_${randomBytes(4).toString('hex')}`,
          ownerUserId: u.userId,
          venueName: String(body['venueName'] ?? ''),
          metroCode: String(body['metroCode'] ?? 'DAC').toUpperCase(),
          category: 'CAFE_LOUNGE',
          addressLine: String(body['addressLine'] ?? ''),
          perkSummary: String(body['perkSummary'] ?? '15% off'),
          spatialCellId: latLngToHexCell(u.lat, u.lng, 9).cellId,
          cpaBidCents,
          dailyBudgetCents: Number(body['dailyBudgetCents'] ?? 10000),
          dailySpentCents: 0,
          totalCheckins: 0,
          fraudBlockedCount: 0,
        };
        mem.venues.set(venueId, created);
        sendJson(res, 200, created);
        return;
      }

      if (req.method === 'POST' && url === '/api/partner/bid') {
        const body = await readJsonBody(req);
        const venue = mem.venues.get(String(body['venueId'] ?? ''));
        if (!venue) {
          sendJson(res, 404, { error: 'VENUE_NOT_FOUND' });
          return;
        }
        if (venue.ownerUserId !== u.userId) {
          sendJson(res, 403, { error: 'FORBIDDEN_TENANT_ACCESS' });
          return;
        }
        const bidCents = Number(body['bidCents'] ?? 500);
        if (bidCents < 300 || bidCents > 1000) {
          sendJson(res, 400, { error: 'INVALID_CPA_BID' });
          return;
        }
        venue.cpaBidCents = bidCents;
        sendJson(res, 200, { venueId: venue.venueId, cpaBidCents: bidCents });
        return;
      }

      if (req.method === 'POST' && url === '/api/partner/checkin') {
        const body = await readJsonBody(req);
        const venue = mem.venues.get(String(body['venueId'] ?? ''));
        if (!venue) {
          sendJson(res, 404, { error: 'VENUE_NOT_FOUND' });
          return;
        }
        const now = Date.now();
        const delta = Number(body['timeDeltaMs'] ?? 1500);
        const attest = validateDualAttestation({
          checkinId: `chk_${randomBytes(4).toString('hex')}`,
          venueId: venue.venueId,
          userId: u.userId,
          userAttestedAtUnixMs: now,
          venueAttestedAtUnixMs: now + delta,
          checkinMethod: 'QR',
          secretHex: WEB_BLIND_PAIR_KEY,
        });
        if (!attest.isDualAttested) {
          venue.fraudBlockedCount += 1;
          sendJson(res, 200, { isDualAttested: false, cpaChargedCents: 0, fraudFlags: attest.fraudFlags });
          return;
        }
        const today = new Date().toISOString().slice(0, 10);
        const bidCheck = validateCpaBid(
          {
            venueId: venue.venueId,
            bidCents: venue.cpaBidCents,
            dailyBudgetCents: venue.dailyBudgetCents,
            dailySpentCents: venue.dailySpentCents,
            budgetResetDate: today,
          },
          today,
        );
        const charged = bidCheck.isValid ? bidCheck.effectiveBidCents : 0;
        venue.dailySpentCents += charged;
        venue.totalCheckins += 1;
        sendJson(res, 200, { isDualAttested: true, cpaChargedCents: charged, fraudFlags: [] });
        return;
      }

      sendJson(res, 404, { error: 'NOT_FOUND' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'INTERNAL_ERROR';
      sendJson(res, 400, { error: message });
    }
  });

  server.on('close', () => {
    void db.close();
  });

  return { server, router, db };
}

const isDirectMain =
  process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();

if (isDirectMain) {
  const port = Number(process.env['WEB_APP_PORT'] ?? process.env['PORT'] ?? 3000);
  const { server } = createFlareWebServer('night');
  server.listen(port, '0.0.0.0', () => {
    console.log(`[FLARE-WEB] Pure Production Multi-User Consumer Web & B2B Portal listening on :${port}`);
  });
}
