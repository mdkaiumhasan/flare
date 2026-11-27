/**
 * FLARE Consumer Web App & B2B Partner Portal Live HTTP Server (:3000)
 * Minimal Standard Light-First Design System (Coral-to-Magenta Signature Palette)
 * Pure Production Multi-User Edition — ZERO Mock Data & ZERO Emojis!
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
  router: FlareWebRouter = new FlareWebRouter('day'),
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
      metroCode: 'DAC',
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

  return `<!DOCTYPE html>
<html lang="en" data-theme="${theme.mode}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
  <title>Flare — Meet Real People Nearby</title>
  <meta name="description" content="FLARE CONSUMER WEB &amp; B2B EXCHANGE — Minimal Real-World Social Network" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet" />
  <style>
    :root {
      --font-sans: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      --font-display: 'Plus Jakarta Sans', 'Inter', -apple-system, sans-serif;
      --flare-gradient: linear-gradient(92deg, #FF512F 0%, #F02E7A 54%, #DC2498 100%);
      --flare-gradient-soft: linear-gradient(92deg, rgba(255, 81, 47, 0.10) 0%, rgba(220, 36, 152, 0.10) 100%);
      --flare-brand-pink: #EC297B;
      --flare-brand-coral: #FF512F;
      --safe: #059669;
      --safe-bg: #ECFDF5;
      --warn: #D97706;
      --danger: #E11D48;
      --danger-bg: #FFF1F2;
      --info: #4F46E5;
      --info-bg: #EEF2FF;
      --flare-contrast: "${a11y.primaryTextContrast}";
    }

    html[data-theme="day"] {
      --bg-page: #F8F9FD;
      --bg-card: #FFFFFF;
      --bg-input: #FFFFFF;
      --bg-soft: #F4F5FA;
      --bg-hover: #ECEFF7;
      --txt-main: #0F172A;
      --txt-sub: #64748B;
      --txt-label: #334155;
      --txt-muted: #94A3B8;
      --border-card: rgba(15, 23, 42, 0.05);
      --border-input: #E4E8F0;
      --border-strong: #D5DCE8;
      --shadow-card: 0 18px 46px rgba(15, 23, 42, 0.05), 0 3px 12px rgba(15, 23, 42, 0.025);
      --shadow-elevated: 0 24px 60px rgba(15, 23, 42, 0.07), 0 4px 16px rgba(15, 23, 42, 0.03);
      --blob-tl: rgba(255, 214, 226, 0.55);
      --blob-br: rgba(215, 223, 255, 0.65);
    }

    html[data-theme="night"] {
      --bg-page: #0A0D14;
      --bg-card: #121621;
      --bg-input: #171C2A;
      --bg-soft: #1B2132;
      --bg-hover: #232B40;
      --txt-main: #F8FAFC;
      --txt-sub: #94A3B8;
      --txt-label: #CBD5E1;
      --txt-muted: #64748B;
      --border-card: rgba(255, 255, 255, 0.07);
      --border-input: rgba(255, 255, 255, 0.11);
      --border-strong: rgba(255, 255, 255, 0.18);
      --shadow-card: 0 18px 44px rgba(0, 0, 0, 0.42);
      --shadow-elevated: 0 26px 64px rgba(0, 0, 0, 0.55);
      --blob-tl: rgba(240, 46, 122, 0.11);
      --blob-br: rgba(99, 102, 241, 0.12);
      --safe: #10B981;
      --safe-bg: rgba(16, 185, 129, 0.14);
      --danger: #FB7185;
      --danger-bg: rgba(244, 63, 94, 0.14);
      --info: #818CF8;
      --info-bg: rgba(99, 102, 241, 0.15);
    }

    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }

    body {
      margin: 0;
      background: var(--bg-page);
      color: var(--txt-main);
      font-family: var(--font-sans);
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
      min-height: 100vh;
      position: relative;
      overflow-x: hidden;
    }

    /* Ambient Pastel Sweeps (Matching Reference Image 2) */
    .ambient-bg {
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 0;
      overflow: hidden;
    }
    .ambient-blob-tl {
      position: absolute;
      top: -140px;
      left: -120px;
      width: 460px;
      height: 420px;
      border-radius: 50%;
      background: var(--blob-tl);
      filter: blur(2px);
    }
    .ambient-blob-br {
      position: absolute;
      bottom: -160px;
      right: -130px;
      width: 520px;
      height: 480px;
      border-radius: 50%;
      background: var(--blob-br);
      filter: blur(2px);
    }

    #shellMount {
      position: relative;
      z-index: 1;
    }

    /* Brand Identity */
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 12px;
      text-decoration: none;
      color: var(--txt-main);
    }
    .brand-logo {
      width: 42px;
      height: 42px;
      border-radius: 13px;
      background: var(--flare-gradient);
      color: #FFFFFF;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 8px 20px rgba(240, 46, 122, 0.28);
      flex-shrink: 0;
    }
    .brand-title {
      font-family: var(--font-display);
      font-size: 24px;
      font-weight: 800;
      letter-spacing: -0.03em;
      color: var(--txt-main);
    }

    /* Auth Screen (1:1 Minimal Reference Layout) */
    .auth-page {
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      padding: 24px 28px 40px;
    }
    .auth-topbar {
      width: 100%;
      max-width: 980px;
      margin: 0 auto 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .auth-center {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .auth-card {
      width: 100%;
      max-width: 468px;
      background: var(--bg-card);
      border: 1px solid var(--border-card);
      border-radius: 28px;
      padding: 38px 36px 28px;
      box-shadow: var(--shadow-elevated);
    }

    .theme-pill-btn {
      background: var(--bg-card);
      border: 1px solid var(--border-input);
      color: var(--txt-label);
      padding: 9px 16px;
      border-radius: 999px;
      font-family: var(--font-sans);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
      transition: all 150ms ease;
    }
    .theme-pill-btn:hover {
      border-color: var(--border-strong);
      transform: translateY(-1px);
    }

    /* Segmented Gradient Pill Switcher */
    .seg-track {
      display: flex;
      background: var(--bg-soft);
      border: 1px solid var(--border-input);
      border-radius: 999px;
      padding: 4px;
      gap: 4px;
    }
    .seg-btn {
      flex: 1;
      border: none;
      background: transparent;
      color: var(--txt-label);
      height: 40px;
      padding: 0 16px;
      border-radius: 999px;
      font-family: var(--font-sans);
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      transition: all 160ms ease;
      white-space: nowrap;
    }
    .seg-btn.active {
      background: var(--flare-gradient);
      color: #FFFFFF;
      font-weight: 700;
      box-shadow: 0 6px 16px rgba(240, 46, 122, 0.25);
    }

    /* Minimal Icon-Prefixed Inputs */
    .field-wrap {
      position: relative;
      display: flex;
      align-items: center;
      width: 100%;
    }
    .field-icon-left {
      position: absolute;
      left: 15px;
      color: var(--txt-label);
      display: inline-flex;
      align-items: center;
      pointer-events: none;
      opacity: 0.85;
    }
    .field-icon-right {
      position: absolute;
      right: 12px;
      background: transparent;
      border: none;
      color: var(--txt-sub);
      cursor: pointer;
      padding: 6px;
      display: inline-flex;
      align-items: center;
      border-radius: 8px;
    }
    .field-icon-right:hover { color: var(--txt-main); }

    .input, .select, .textarea {
      width: 100%;
      background: var(--bg-input);
      border: 1px solid var(--border-input);
      color: var(--txt-main);
      height: 48px;
      padding: 0 15px;
      border-radius: 14px;
      font-family: var(--font-sans);
      font-size: 14px;
      outline: none;
      transition: border-color 150ms ease, box-shadow 150ms ease;
    }
    .input::placeholder, .textarea::placeholder {
      color: var(--txt-sub);
      opacity: 0.85;
    }
    .input.has-icon, .select.has-icon {
      padding-left: 44px;
    }
    .input.has-right-icon {
      padding-right: 44px;
    }
    .select {
      appearance: none;
      padding-right: 38px;
      cursor: pointer;
      font-weight: 500;
    }
    .input:focus, .select:focus, .textarea:focus {
      border-color: var(--flare-brand-pink);
      box-shadow: 0 0 0 3.5px rgba(236, 41, 123, 0.11);
    }
    .textarea {
      height: auto;
      min-height: 76px;
      padding: 13px 15px;
      resize: none;
      line-height: 1.55;
    }

    /* Custom Rounded Magenta Checkbox */
    .check-row {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      cursor: pointer;
      font-size: 13.5px;
      font-weight: 500;
      color: var(--txt-main);
      user-select: none;
      margin: 4px 0 2px;
    }
    .check-row input {
      position: absolute;
      opacity: 0;
      width: 0;
      height: 0;
    }
    .check-box {
      width: 20px;
      height: 20px;
      border-radius: 6px;
      border: 1.5px solid var(--border-strong);
      background: var(--bg-input);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: transparent;
      transition: all 140ms ease;
      flex-shrink: 0;
    }
    .check-row input:checked + .check-box {
      background: var(--flare-brand-pink);
      border-color: var(--flare-brand-pink);
      color: #FFFFFF;
      box-shadow: 0 3px 10px rgba(236, 41, 123, 0.28);
    }

    /* Buttons */
    .btn {
      border: 1px solid var(--border-input);
      background: var(--bg-input);
      color: var(--txt-label);
      height: 42px;
      padding: 0 16px;
      border-radius: 14px;
      font-family: var(--font-sans);
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      transition: all 150ms ease;
      white-space: nowrap;
    }
    .btn:hover {
      border-color: var(--border-strong);
      background: var(--bg-soft);
    }
    .btn-pill { border-radius: 999px; }

    .btn-primary {
      background: var(--flare-gradient);
      border: none;
      color: #FFFFFF;
      font-weight: 700;
      border-radius: 999px;
      box-shadow: 0 10px 24px rgba(240, 46, 122, 0.26);
    }
    .btn-primary:hover {
      background: var(--flare-gradient);
      opacity: 0.95;
      transform: translateY(-1px);
      box-shadow: 0 12px 28px rgba(240, 46, 122, 0.34);
    }

    .btn-safe {
      background: var(--safe-bg);
      border-color: rgba(5, 150, 105, 0.25);
      color: var(--safe);
      font-weight: 700;
      border-radius: 999px;
    }

    .btn-danger {
      background: var(--danger-bg);
      border-color: rgba(225, 29, 72, 0.22);
      color: var(--danger);
      font-weight: 600;
      border-radius: 999px;
    }

    .btn-sm {
      height: 36px;
      padding: 0 14px;
      font-size: 12.5px;
    }

    /* Main Authenticated 3-Column App Layout */
    .app-layout {
      max-width: 1240px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: 256px minmax(0, 620px) 308px;
      gap: 24px;
      padding: 22px 20px 96px;
      align-items: start;
      justify-content: center;
    }

    .left-sidebar {
      position: sticky;
      top: 22px;
      background: var(--bg-card);
      border: 1px solid var(--border-card);
      border-radius: 26px;
      padding: 20px 14px;
      box-shadow: var(--shadow-card);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-height: calc(100vh - 44px);
    }

    .nav-list {
      display: flex;
      flex-direction: column;
      gap: 5px;
      margin-top: 18px;
    }

    .nav-item {
      width: 100%;
      border: none;
      background: transparent;
      color: var(--txt-label);
      height: 44px;
      padding: 0 15px;
      border-radius: 999px;
      display: flex;
      align-items: center;
      gap: 12px;
      font-family: var(--font-sans);
      font-size: 14.5px;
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
      background: var(--flare-gradient);
      color: #FFFFFF;
      font-weight: 700;
      box-shadow: 0 8px 20px rgba(240, 46, 122, 0.24);
    }
    .nav-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .profile-footer {
      border-top: 1px solid var(--border-input);
      padding-top: 14px;
      margin-top: 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .feed-column { min-width: 0; }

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
      font-size: 24px;
      font-weight: 800;
      letter-spacing: -0.025em;
    }

    .right-sidebar {
      position: sticky;
      top: 22px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .card {
      background: var(--bg-card);
      border: 1px solid var(--border-card);
      border-radius: 24px;
      padding: 22px 24px;
      margin-bottom: 16px;
      box-shadow: var(--shadow-card);
    }

    .soft-box {
      background: var(--bg-soft);
      border: 1px solid var(--border-input);
      border-radius: 16px;
      padding: 14px 16px;
    }

    /* Stories Strip */
    .stories-card {
      background: var(--bg-card);
      border: 1px solid var(--border-card);
      border-radius: 22px;
      padding: 14px 18px;
      margin-bottom: 16px;
      box-shadow: var(--shadow-card);
      display: flex;
      gap: 16px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .stories-card::-webkit-scrollbar { display: none; }

    .story-item {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      min-width: 64px;
    }
    .story-ring {
      width: 56px;
      height: 56px;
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
      padding: 2px;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    .story-name {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--txt-label);
      max-width: 68px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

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
    .avatar.sm { width: 36px; height: 36px; }

    /* Badges */
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 5px 11px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 600;
      background: var(--bg-soft);
      color: var(--txt-label);
    }
    .badge.live { background: var(--safe-bg); color: var(--safe); }
    .badge.accent { background: var(--flare-gradient-soft); color: var(--flare-brand-pink); }
    .badge.edu { background: var(--info-bg); color: var(--info); }

    /* Voice Player */
    .voice-player {
      display: flex;
      align-items: center;
      gap: 12px;
      background: var(--bg-soft);
      border: 1px solid var(--border-input);
      padding: 10px 14px;
      border-radius: 16px;
      margin: 10px 0;
    }
    .play-circle {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      border: none;
      background: var(--flare-gradient);
      color: #FFFFFF;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      box-shadow: 0 4px 12px rgba(240, 46, 122, 0.25);
    }
    .wave-bars {
      display: flex;
      align-items: center;
      gap: 3.5px;
      height: 24px;
      flex: 1;
    }
    .wave-bar {
      width: 3.5px;
      border-radius: 99px;
      background: var(--flare-brand-pink);
      opacity: 0.42;
      transition: all 140ms ease;
    }
    .voice-player.playing .wave-bar {
      opacity: 0.95;
      animation: wavePulse 0.7s ease-in-out infinite alternate;
    }
    @keyframes wavePulse {
      from { transform: scaleY(0.5); }
      to { transform: scaleY(1.25); }
    }

    .rec-dot {
      width: 9px;
      height: 9px;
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
    .post-author { display: flex; align-items: center; gap: 12px; }
    .post-name { font-weight: 700; font-size: 15px; color: var(--txt-main); }
    .post-meta { font-size: 12.5px; color: var(--txt-sub); }
    .post-body { font-size: 15px; line-height: 1.6; margin: 10px 0 14px; white-space: pre-wrap; word-break: break-word; }
    .post-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-top: 14px;
      border-top: 1px solid var(--border-input);
      gap: 8px;
      flex-wrap: wrap;
    }

    /* Poll Option Buttons */
    .poll-btn {
      width: 100%;
      border: 1px solid var(--border-input);
      background: var(--bg-input);
      border-radius: 16px;
      padding: 15px 18px;
      margin-bottom: 10px;
      cursor: pointer;
      position: relative;
      overflow: hidden;
      text-align: left;
      color: var(--txt-main);
      transition: border-color 150ms ease;
    }
    .poll-btn:hover, .poll-btn.selected {
      border-color: var(--flare-brand-pink);
    }
    .poll-fill {
      position: absolute;
      inset: 0 auto 0 0;
      background: var(--flare-gradient-soft);
      pointer-events: none;
      transition: width 320ms ease;
    }
    .poll-row {
      position: relative;
      display: flex;
      justify-content: space-between;
      font-weight: 700;
      font-size: 14.5px;
    }

    .side-heading {
      display: flex;
      align-items: center;
      gap: 8px;
      font-family: var(--font-display);
      font-size: 13.5px;
      font-weight: 700;
      color: var(--txt-main);
      margin: 0 0 12px;
    }

    /* Toast */
    .toast {
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 300;
      background: var(--bg-card);
      color: var(--txt-main);
      border: 1px solid var(--border-input);
      padding: 13px 18px;
      border-radius: 16px;
      font-size: 13.5px;
      font-weight: 600;
      box-shadow: var(--shadow-elevated);
      display: none;
      align-items: center;
      gap: 10px;
      max-width: 380px;
    }
    .toast.visible { display: flex; }
    .toast.error {
      background: var(--danger);
      color: #FFFFFF;
      border-color: transparent;
    }

    /* Mobile Header & Bottom Tab Bar */
    .mobile-topbar {
      display: none;
      position: sticky;
      top: 0;
      z-index: 90;
      background: var(--bg-card);
      border-bottom: 1px solid var(--border-input);
      padding: 12px 16px;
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
      border-top: 1px solid var(--border-input);
      padding: 6px 8px calc(6px + env(safe-area-inset-bottom));
      justify-content: space-around;
    }

    .mob-tab {
      border: none;
      background: transparent;
      color: var(--txt-sub);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
      font-size: 10.5px;
      font-weight: 600;
      padding: 5px 8px;
      cursor: pointer;
    }
    .mob-tab.active { color: var(--flare-brand-pink); font-weight: 700; }

    @media (max-width: 1140px) {
      .app-layout { grid-template-columns: 240px minmax(0, 620px); }
      .right-sidebar { display: none; }
    }

    @media (max-width: 780px) {
      .mobile-topbar { display: flex; }
      .mobile-bottom-nav { display: flex; }
      .left-sidebar { display: none; }
      .app-layout { grid-template-columns: 1fr; padding: 14px 12px 92px; }
      .auth-page { padding: 16px 14px 32px; }
      .auth-card { padding: 28px 20px 24px; border-radius: 24px; }
      .card { padding: 18px; border-radius: 20px; }
      .toast { left: 14px; right: 14px; bottom: 78px; max-width: none; }
    }
  </style>
</head>
<body>
  <div class="ambient-bg" aria-hidden="true">
    <div class="ambient-blob-tl"></div>
    <div class="ambient-blob-br"></div>
  </div>

  <div id="appRoot">
    <div id="shellMount"></div>
    <div style="display:none;" aria-hidden="true">${navButtonsHtml}</div>
  </div>

  <div id="flareToast" class="toast" role="status">
    <span id="flareToastMsg">Ready</span>
  </div>

  <script>
    window.__FLARE_INITIAL_STATE__ = ${initialJson};

    (function() {
      let state = window.__FLARE_INITIAL_STATE__;
      let authTab = 'register';
      let showPassword = false;
      let authToken = '';
      try {
        authToken = window.sessionStorage.getItem('flare_auth_token') || '';
      } catch (_e) {}

      // Clean stroke SVG icons (Zero Emojis)
      const IC = {
        flareMark: '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 3 19 20.5 12 16.8 5 20.5 12 3"/></svg>',
        sun: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
        moon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
        user: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
        userFill: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="7.5" r="4"/><path d="M4.5 20.2c0-3.6 3.3-6.2 7.5-6.2s7.5 2.6 7.5 6.2H4.5z"/></svg>',
        userBadge: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><circle cx="19" cy="11" r="2.5"/></svg>',
        userPlus: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/></svg>',
        login: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>',
        logout: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
        lock: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
        eye: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
        eyeOff: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>',
        globe: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
        chevronDown: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>',
        pin: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
        mail: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2.5"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>',
        pulse: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
        check: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
        arrowRight: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>',
        shield: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>',
        home: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>',
        pod: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
        music: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
        poll: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>',
        vault: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
        orbit: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="9"/></svg>',
        cafe: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><line x1="6" y1="2" x2="6" y2="4"/><line x1="10" y1="2" x2="10" y2="4"/><line x1="14" y1="2" x2="14" y2="4"/></svg>',
        mic: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>',
        camera: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>',
        pen: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
        spark: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
        phone: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
      };

      // Composer state
      let composerMode = 'LIVE_KEYSTROKE';
      let composerAudience = 'everyone';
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

      function userAvatarSvg(seedStr, sizeClass) {
        const s = String(seedStr || 'user');
        let h = 0;
        for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
        const palettes = [
          ['#FF512F', '#EC297B'],
          ['#6366F1', '#A855F7'],
          ['#0EA5E9', '#38BDF8'],
          ['#10B981', '#34D399'],
          ['#F59E0B', '#FB7185'],
          ['#EC4899', '#8B5CF6'],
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
            '<text x="20" y="25" text-anchor="middle" fill="#FFFFFF" font-family="Plus Jakarta Sans, Inter, sans-serif" font-weight="700" font-size="13.5">' + esc(initials) + '</text>' +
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
          document.documentElement.setAttribute('data-theme', state.theme || 'day');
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

      function playAlibiRingtoneAndVoice(_callerLabel, lineText) {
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

      // ── 1:1 MINIMAL AUTH SCREEN (MATCHING IMAGE 2) ──
      function renderAuthScreen() {
        const isDay = state.theme !== 'night';
        const pwType = showPassword ? 'text' : 'password';

        return '<div class="auth-page">' +
          '<header class="auth-topbar">' +
            '<div class="brand">' +
              '<div class="brand-logo">' + IC.flareMark + '</div>' +
              '<span class="brand-title">Flare</span>' +
            '</div>' +
            '<button type="button" class="theme-pill-btn" onclick="window.flareApp.toggleTheme()">' +
              (isDay ? IC.sun + '<span>Light Mode</span>' : IC.moon + '<span>Dark Mode</span>') +
            '</button>' +
          '</header>' +

          '<div class="auth-center">' +
            '<div class="auth-card">' +
              '<div style="text-align:center;margin-bottom:22px;">' +
                '<h1 style="margin:0 0 8px;font-family:var(--font-display);font-size:26px;font-weight:800;letter-spacing:-0.025em;color:var(--txt-main);">Meet real people nearby</h1>' +
                '<p style="margin:0 auto;max-width:340px;font-size:14px;color:var(--txt-sub);line-height:1.55;">Zero fake profiles, zero bots, zero copy-paste slop. Every post, voice note, and pod is live.</p>' +
              '</div>' +

              '<div class="seg-track" style="margin-bottom:22px;">' +
                '<button type="button" class="seg-btn ' + (authTab === 'register' ? 'active' : '') + '" onclick="window.flareApp.setAuthTab(\\'register\\')">' +
                  IC.userFill + '<span>Create Account</span>' +
                '</button>' +
                '<button type="button" class="seg-btn ' + (authTab === 'login' ? 'active' : '') + '" onclick="window.flareApp.setAuthTab(\\'login\\')">' +
                  IC.login + '<span>Sign In</span>' +
                '</button>' +
              '</div>' +

              (authTab === 'register'
                ? '<form onsubmit="event.preventDefault();window.flareApp.submitRegister();" style="display:flex;flex-direction:column;gap:12px;">' +
                    '<div class="field-wrap">' +
                      '<span class="field-icon-left">' + IC.user + '</span>' +
                      '<input id="regDisplayName" class="input has-icon" placeholder="Full Name (e.g. Rifat Hasan)" required />' +
                    '</div>' +

                    '<div class="field-wrap">' +
                      '<span class="field-icon-left">' + IC.userBadge + '</span>' +
                      '<input id="regHandle" class="input has-icon" placeholder="Username without @ (e.g. rifat)" required />' +
                    '</div>' +

                    '<div class="field-wrap">' +
                      '<span class="field-icon-left">' + IC.lock + '</span>' +
                      '<input id="regPassword" type="' + pwType + '" class="input has-icon has-right-icon" placeholder="Password (min 6 characters)" required />' +
                      '<button type="button" class="field-icon-right" onclick="window.flareApp.toggleShowPw()" aria-label="Toggle password visibility">' +
                        (showPassword ? IC.eyeOff : IC.eye) +
                      '</button>' +
                    '</div>' +

                    '<div style="display:flex;gap:10px;">' +
                      '<div class="field-wrap" style="flex:1;">' +
                        '<span class="field-icon-left">' + IC.globe + '</span>' +
                        '<select id="regCity" class="select has-icon">' +
                          '<option value="Dhaka" selected>Dhaka</option>' +
                          '<option value="Chittagong">Chittagong</option>' +
                          '<option value="Sylhet">Sylhet</option>' +
                          '<option value="Rajshahi">Rajshahi</option>' +
                          '<option value="Austin">Austin</option>' +
                          '<option value="New York">New York</option>' +
                          '<option value="Toronto">Toronto</option>' +
                          '<option value="London">London</option>' +
                        '</select>' +
                        '<span class="field-icon-right" style="pointer-events:none;">' + IC.chevronDown + '</span>' +
                      '</div>' +
                      '<button type="button" class="btn" style="height:48px;padding:0 16px;" onclick="window.flareApp.detectGps()">' +
                        IC.pin + '<span>' + (regGeoCoords ? 'GPS Ready' : 'Use GPS') + '</span>' +
                      '</button>' +
                    '</div>' +

                    '<div class="field-wrap">' +
                      '<span class="field-icon-left">' + IC.mail + '</span>' +
                      '<input id="regCampusEmail" class="input has-icon" placeholder="Academic Email (optional, e.g. name@buet.ac.bd or .edu)" />' +
                    '</div>' +

                    '<div class="field-wrap">' +
                      '<span class="field-icon-left">' + IC.pulse + '</span>' +
                      '<input id="regBio" class="input has-icon" placeholder="Current vibe (e.g. Grabbing coffee &amp; building)" />' +
                    '</div>' +

                    '<label class="check-row">' +
                      '<input id="regAgeCheck" type="checkbox" checked />' +
                      '<span class="check-box">' + IC.check + '</span>' +
                      '<span>I confirm I am 18 years or older</span>' +
                    '</label>' +

                    '<button type="submit" class="btn btn-primary" style="width:100%;height:50px;font-size:15px;margin-top:4px;gap:10px;">' +
                      IC.userPlus + '<span>Create Real Account</span>' + IC.arrowRight +
                    '</button>' +
                  '</form>'
                : '<form onsubmit="event.preventDefault();window.flareApp.submitLogin();" style="display:flex;flex-direction:column;gap:13px;">' +
                    '<div class="field-wrap">' +
                      '<span class="field-icon-left">' + IC.userBadge + '</span>' +
                      '<input id="loginHandle" class="input has-icon" placeholder="Username (e.g. rifat)" required />' +
                    '</div>' +
                    '<div class="field-wrap">' +
                      '<span class="field-icon-left">' + IC.lock + '</span>' +
                      '<input id="loginPassword" type="' + pwType + '" class="input has-icon has-right-icon" placeholder="Password" required />' +
                      '<button type="button" class="field-icon-right" onclick="window.flareApp.toggleShowPw()" aria-label="Toggle password visibility">' +
                        (showPassword ? IC.eyeOff : IC.eye) +
                      '</button>' +
                    '</div>' +
                    '<button type="submit" class="btn btn-primary" style="width:100%;height:50px;font-size:15px;margin-top:4px;gap:10px;">' +
                      IC.login + '<span>Sign In to Flare</span>' + IC.arrowRight +
                    '</button>' +
                  '</form>'
              ) +

              '<div style="border-top:1px solid var(--border-input);margin-top:22px;padding-top:16px;display:flex;align-items:center;justify-content:center;gap:8px;font-size:12.5px;color:var(--txt-sub);">' +
                '<span style="color:#94A3B8;display:inline-flex;">' + IC.shield + '</span>' +
                '<span>Your privacy matters. We never share your data.</span>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>';
      }

      function renderComposerHtml() {
        const s = state.session;
        let mediaPanelHtml = '';

        if (composerMode === 'VOICE_WAVEFORM') {
          mediaPanelHtml =
            '<div class="soft-box" style="margin-top:12px;">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">' +
                '<div style="display:flex;align-items:center;gap:8px;">' +
                  (isRecordingAudio
                    ? '<span class="rec-dot"></span><strong style="font-size:13.5px;color:var(--danger);">Recording Mic... ' + formatTimer(recSeconds) + ' / 0:15</strong>'
                    : recordedAudioDataUrl
                      ? '<span class="badge live">Voice Note Ready (' + formatTimer(recordedAudioDurationSec) + ')</span>'
                      : '<span style="font-size:13px;color:var(--txt-sub);">Record up to 15 seconds of live microphone audio</span>'
                  ) +
                '</div>' +
                '<div style="display:flex;gap:8px;">' +
                  (!isRecordingAudio
                    ? '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.startVoiceRecording()">' +
                        IC.mic + '<span>' + (recordedAudioDataUrl ? 'Re-Record' : 'Record Voice (15s)') + '</span>' +
                      '</button>'
                    : '<button type="button" class="btn btn-danger btn-sm" onclick="window.flareApp.stopVoiceRecording()">Stop &amp; Save</button>'
                  ) +
                  (recordedAudioDataUrl && !isRecordingAudio
                    ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.clearRecordedVoice()">Clear</button>'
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
            '<div class="soft-box" style="margin-top:12px;">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:8px;">' +
                '<span style="font-size:13px;color:var(--txt-sub);">Live Camera Capture (Zero gallery uploads)</span>' +
                '<div style="display:flex;gap:8px;">' +
                  (!isCameraOpen && !capturedImageDataUrl
                    ? '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.openLiveCamera()">' + IC.camera + '<span>Open Camera</span></button>'
                    : ''
                  ) +
                  (isCameraOpen
                    ? '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.snapLivePhoto()">Capture Photo</button>' +
                      '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.closeLiveCamera()">Cancel</button>'
                    : ''
                  ) +
                  (capturedImageDataUrl
                    ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.retakePhoto()">Retake</button>'
                    : ''
                  ) +
                '</div>' +
              '</div>' +
              (isCameraOpen
                ? '<video id="liveCamPreview" autoplay playsinline muted style="width:100%;max-height:260px;border-radius:14px;background:#000;object-fit:cover;"></video>'
                : ''
              ) +
              (capturedImageDataUrl
                ? '<img src="' + capturedImageDataUrl + '" alt="Captured live camera moment" style="width:100%;max-height:260px;border-radius:14px;object-fit:cover;" />'
                : ''
              ) +
            '</div>';
        }

        return '<div class="card">' +
          '<div style="display:flex;gap:13px;align-items:flex-start;">' +
            userAvatarSvg(s.handle || s.displayName, '') +
            '<div style="flex:1;min-width:0;">' +
              '<textarea id="flareTopicInput" class="textarea" placeholder="What are you up to nearby? (Type live — copy-paste is disabled)"></textarea>' +
              mediaPanelHtml +
              '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;gap:8px;flex-wrap:wrap;">' +
                '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">' +
                  '<button type="button" class="btn btn-sm btn-pill ' + (composerMode === 'LIVE_KEYSTROKE' ? 'btn-primary' : '') + '" onclick="window.flareApp.setComposerMode(\\'LIVE_KEYSTROKE\\')">' + IC.pen + '<span>Text</span></button>' +
                  '<button type="button" class="btn btn-sm btn-pill ' + (composerMode === 'VOICE_WAVEFORM' ? 'btn-primary' : '') + '" onclick="window.flareApp.setComposerMode(\\'VOICE_WAVEFORM\\')">' + IC.mic + '<span>15s Voice</span></button>' +
                  '<button type="button" class="btn btn-sm btn-pill ' + (composerMode === 'DUAL_LIVE_LENS' ? 'btn-primary' : '') + '" onclick="window.flareApp.setComposerMode(\\'DUAL_LIVE_LENS\\')">' + IC.camera + '<span>Camera</span></button>' +
                  (s.campusDomain
                    ? '<select class="select" style="width:auto;height:36px;padding:0 32px 0 14px;border-radius:999px;font-size:12.5px;" onchange="window.flareApp.setAudience(this.value)">' +
                        '<option value="everyone" ' + (composerAudience === 'everyone' ? 'selected' : '') + '>Everyone Nearby</option>' +
                        '<option value="campus" ' + (composerAudience === 'campus' ? 'selected' : '') + '>' + esc(s.campusDomain) + ' Only</option>' +
                      '</select>'
                    : ''
                  ) +
                '</div>' +
                '<button type="button" class="btn btn-primary" style="height:40px;padding:0 20px;" onclick="window.flareApp.dropFlare()">' +
                  '<span>Post Flare</span>' + IC.arrowRight +
                '</button>' +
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
          '<span style="font-size:12px;font-weight:700;color:var(--txt-label);">' + formatTimer(c.audioDurationSec || 1) + ' Voice</span>' +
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
            '<div class="stories-card">' +
              '<div class="story-item">' +
                '<div class="story-ring"><div class="story-ring-inner">' + userAvatarSvg(s.handle || s.displayName, '') + '</div></div>' +
                '<span class="story-name">You</span>' +
              '</div>' +
              nearby.map(function(u) {
                return '<div class="story-item" title="@' + esc(u.handle) + ' • ' + esc(u.cityLabel) + '">' +
                  '<div class="story-ring"><div class="story-ring-inner">' + userAvatarSvg(u.handle, '') + '</div></div>' +
                  '<span class="story-name">' + esc(u.displayName) + '</span>' +
                '</div>';
              }).join('') +
            '</div>';

          const feedCardsHtml = r.capsules.length === 0
            ? '<div class="card" style="text-align:center;padding:38px 24px;">' +
                '<div style="width:48px;height:48px;border-radius:16px;background:var(--flare-gradient-soft);color:var(--flare-brand-pink);display:inline-flex;align-items:center;justify-content:center;margin-bottom:12px;">' + IC.spark + '</div>' +
                '<div style="font-family:var(--font-display);font-size:18px;font-weight:700;margin-bottom:6px;">No live Flares nearby yet</div>' +
                '<p style="margin:0 auto;max-width:380px;font-size:14px;color:var(--txt-sub);">Share a live thought, record a 15-second voice note, or capture a live photo above to start the first Campfire Pod in ' + esc(s.cityLabel || 'your area') + '.</p>' +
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
                        ? '<img src="' + c.mediaDataUrl + '" alt="Live camera moment" style="width:100%;max-height:340px;border-radius:16px;object-fit:cover;margin:8px 0;" />'
                        : ''
                      )
                    : '<div class="soft-box" style="margin:12px 0;">' +
                        '<div style="font-weight:700;font-size:14.5px;margin-bottom:4px;">Protected by Mutual Curiosity Gate</div>' +
                        '<div style="font-size:13.5px;color:var(--txt-sub);margin-bottom:12px;">Post a live Flare of your own or unlock the neighborhood feed to see and hear what people nearby are sharing.</div>' +
                        '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.unlockCuriosity(true)">' + IC.lock + '<span>Unlock Feed</span></button>' +
                      '</div>'
                  ) +

                  '<div class="post-actions">' +
                    '<div style="display:flex;gap:8px;">' +
                      '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.joinPod(\\'' + esc(c.podId) + '\\')"><span>Join Pod</span>' + IC.arrowRight + '</button>' +
                      '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.navigate(\\'soundtrack-sync\\')">' + IC.music + '<span>Music Sync</span></button>' +
                    '</div>' +
                    (c.campusOnly ? '<span class="badge edu">Campus Ring</span>' : '<span style="font-size:12px;color:var(--txt-muted);">45m Live Pod</span>') +
                  '</div>' +
                '</article>';
              }).join('');

          return '<div class="page-header">' +
              '<h1 class="page-title">Home</h1>' +
              '<div class="seg-track" style="width:auto;">' +
                '<button type="button" class="seg-btn ' + (!r.campusRingActive ? 'active' : '') + '" style="height:34px;font-size:12.5px;padding:0 14px;" onclick="if(' + r.campusRingActive + ')window.flareApp.toggleCampusRing()">Everyone</button>' +
                '<button type="button" class="seg-btn ' + (r.campusRingActive ? 'active' : '') + '" style="height:34px;font-size:12.5px;padding:0 14px;" onclick="if(!' + r.campusRingActive + ')window.flareApp.toggleCampusRing()">Campus .edu</button>' +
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
                '<div style="font-size:13px;font-weight:700;color:var(--txt-label);margin-bottom:10px;">Open Pods Nearby (' + openPods.length + ')</div>' +
                '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                  openPods.map(function(op) {
                    const active = op.podId === p.podId;
                    return '<button type="button" class="btn btn-sm btn-pill ' + (active ? 'btn-primary' : '') + '" onclick="window.flareApp.joinPod(\\'' + esc(op.podId) + '\\')">' +
                      esc(op.title) + ' (' + op.memberCount + '/6 • ' + formatTimer(op.remainingSeconds) + ')' +
                    '</button>';
                  }).join('') +
                '</div>' +
              '</div>'
            : '';

          if (!p.podId) {
            return '<div class="page-header"><h1 class="page-title">Live Pod</h1></div>' +
              switcherHtml +
              '<div class="card" style="text-align:center;padding:38px 24px;">' +
                '<div style="font-family:var(--font-display);font-size:18px;font-weight:700;margin-bottom:6px;">No active pod joined yet</div>' +
                '<p style="margin:0 auto 16px;max-width:380px;font-size:14px;color:var(--txt-sub);">Post a Flare on Home to launch a 45-minute Campfire Pod, or select any open pod above.</p>' +
                '<button type="button" class="btn btn-primary" onclick="window.flareApp.navigate(\\'radar\\')"><span>Go to Home</span>' + IC.arrowRight + '</button>' +
              '</div>';
          }

          return '<div class="page-header">' +
              '<h1 class="page-title">Live Pod</h1>' +
              '<span class="badge live">' + formatTimer(p.remainingSeconds) + ' remaining</span>' +
            '</div>' +
            switcherHtml +
            '<div class="card">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:18px;">' +
                '<div>' +
                  '<div style="font-family:var(--font-display);font-size:19px;font-weight:700;">' + esc(p.title) + '</div>' +
                  '<div style="font-size:13px;color:var(--txt-sub);">' + p.participants.length + ' of 6 seats filled • Tap Spark privately if you connect</div>' +
                '</div>' +
                '<button type="button" class="btn btn-sm ' + (p.quorumLocked ? 'btn-safe' : 'btn-primary') + '" onclick="window.flareApp.holdQuorum(\\'' + esc(p.podId) + '\\')">' +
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
                      ? '<button type="button" class="btn btn-sm btn-pill ' + (m.isMutualSpark ? 'btn-safe' : (m.myResonateCast ? 'btn-primary' : '')) + '" onclick="window.flareApp.resonate(\\'' + esc(p.podId) + '\\', \\'' + esc(m.userId) + '\\')">' +
                          IC.spark + '<span>' + (m.isMutualSpark ? 'Matched!' : (m.myResonateCast ? 'Sent' : 'Spark')) + '</span>' +
                        '</button>'
                      : ''
                    ) +
                  '</div>';
                }).join('') +
              '</div>' +

              '<div class="soft-box">' +
                '<div style="font-size:12px;font-weight:700;color:var(--txt-label);text-transform:uppercase;letter-spacing:0.04em;margin-bottom:10px;">Live Pod Conversation</div>' +
                '<div style="max-height:240px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">' +
                  (p.messages.length === 0
                    ? '<div style="font-size:13.5px;color:var(--txt-muted);padding:8px 0;">No messages yet — say hello!</div>'
                    : p.messages.map(function(msg) {
                        const mine = msg.senderUserId === s.userId;
                        return '<div style="background:var(--bg-card);padding:11px 14px;border-radius:14px;border:1px solid ' + (mine ? 'rgba(236,41,123,0.3)' : 'var(--border-input)') + ';">' +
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
                  '<input id="podMsgInput" class="input" placeholder="Write a live message..." />' +
                  '<button type="submit" class="btn btn-primary" style="height:48px;padding:0 22px;">Send</button>' +
                '</form>' +
              '</div>' +
            '</div>';
        }

        // SURFACE 3: MUSIC SYNC
        if (surf === 'soundtrack-sync') {
          const ms = state.musicSync;
          return '<div class="page-header"><h1 class="page-title">Music Sync</h1><span class="badge accent">+-5.0s Live Match</span></div>' +
            '<div class="card">' +
              '<p style="margin:0 0 16px;font-size:14px;color:var(--txt-sub);">Share the song and playback timestamp you are listening to right now. Anyone nearby within 5 seconds of the same track unlocks a shared Music Twin Pod.</p>' +
              '<form onsubmit="event.preventDefault();window.flareApp.checkMusicSync();" style="display:flex;flex-direction:column;gap:12px;margin-bottom:14px;">' +
                '<div class="field-wrap">' +
                  '<span class="field-icon-left">' + IC.music + '</span>' +
                  '<input id="syncTrackTitle" class="input has-icon" placeholder="Song Title (e.g. Midnight City)" value="' + esc(ms.activeTrack ? ms.activeTrack.trackTitle : '') + '" required />' +
                '</div>' +
                '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">' +
                  '<input id="syncIsrcInput" class="input" placeholder="Song Code / ISRC (optional)" value="' + esc(ms.activeTrack ? ms.activeTrack.isrc : '') + '" />' +
                  '<input id="syncOffsetInput" type="number" step="0.5" min="0" class="input" placeholder="Playback Second (e.g. 42)" value="' + (ms.activeTrack ? ms.activeTrack.offsetSec : 42) + '" required />' +
                '</div>' +
                '<button type="submit" class="btn btn-primary" style="height:46px;align-self:flex-start;padding:0 22px;">' +
                  IC.pulse + '<span>Broadcast &amp; Find Music Twins</span>' + IC.arrowRight +
                '</button>' +
              '</form>' +
              (ms.activeTrack
                ? '<div class="soft-box">' +
                    '<div style="font-weight:700;font-size:14.5px;margin-bottom:6px;">Broadcasting: ' + esc(ms.activeTrack.trackTitle) + ' @ ' + ms.activeTrack.offsetSec + 's</div>' +
                    (ms.matchedListeners.length > 0
                      ? '<div style="color:var(--safe);font-weight:700;font-size:13.5px;margin-bottom:8px;">Matched with ' + ms.matchedListeners.length + ' real listener(s) within +-5s!</div>' +
                        ms.matchedListeners.map(function(m) {
                          return '<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-top:1px solid var(--border-input);">' +
                            '<span><strong>' + esc(m.displayName) + '</strong> (Delta: ' + m.deltaSec + 's)</span>' +
                            '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.joinPod(\\'pod_music_' + esc(ms.activeTrack.isrc.toLowerCase().slice(0, 12)) + '\\')">Join Music Pod</button>' +
                          '</div>';
                        }).join('')
                      : '<div style="font-size:13.5px;color:var(--txt-sub);">Waiting for another listener on "' + esc(ms.activeTrack.trackTitle) + '" within +-5 seconds.</div>'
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

          return '<div class="page-header"><h1 class="page-title">9:09 City Poll</h1><span class="badge accent">Daily City Dilemma</span></div>' +
            (sh.hasActiveShowdown
              ? '<div class="card">' +
                  '<span class="badge live" style="margin-bottom:10px;">Live in ' + esc(sh.metroCode) + ' • ' + totalVotes + ' verified vote(s)</span>' +
                  '<h2 style="margin:2px 0 16px;font-family:var(--font-display);font-size:20px;">' + esc(sh.promptText) + '</h2>' +
                  '<button type="button" class="poll-btn ' + (sh.myChoice === 'A' ? 'selected' : '') + '" onclick="window.flareApp.voteShowdown(\\'' + esc(sh.showdownId) + '\\', \\'A\\')">' +
                    '<div class="poll-fill" style="width:' + (totalVotes > 0 ? pctA : 0) + '%;"></div>' +
                    '<div class="poll-row"><span>' + esc(sh.choiceALabel) + '</span><span>' + sh.votesA + ' (' + pctA + '%)</span></div>' +
                  '</button>' +
                  '<button type="button" class="poll-btn ' + (sh.myChoice === 'B' ? 'selected' : '') + '" onclick="window.flareApp.voteShowdown(\\'' + esc(sh.showdownId) + '\\', \\'B\\')">' +
                    '<div class="poll-fill" style="width:' + (totalVotes > 0 ? pctB : 0) + '%;"></div>' +
                    '<div class="poll-row"><span>' + esc(sh.choiceBLabel) + '</span><span>' + sh.votesB + ' (' + pctB + '%)</span></div>' +
                  '</button>' +
                  (sh.myChoice
                    ? '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;">' +
                        '<span style="font-size:13.5px;color:var(--safe);font-weight:600;">Voted Option ' + esc(sh.myChoice) + '</span>' +
                        '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.joinPod(\\'pod_' + esc(sh.showdownId) + '\\')"><span>Join Debate Pod</span>' + IC.arrowRight + '</button>' +
                      '</div>'
                    : ''
                  ) +
                '</div>'
              : ''
            ) +
            '<div class="card">' +
              '<div style="font-family:var(--font-display);font-weight:700;font-size:16px;margin-bottom:12px;">' + (sh.hasActiveShowdown ? 'Create Another City Poll' : 'Launch Tonight\\'s 9:09 City Poll') + '</div>' +
              '<form onsubmit="event.preventDefault();window.flareApp.createShowdown();" style="display:flex;flex-direction:column;gap:11px;">' +
                '<input id="newShPrompt" class="input" placeholder="Poll question (e.g. Rooftop Tea vs Midnight Kacchi?)" required />' +
                '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">' +
                  '<input id="newShOptA" class="input" placeholder="Option A" required />' +
                  '<input id="newShOptB" class="input" placeholder="Option B" required />' +
                '</div>' +
                '<button type="submit" class="btn btn-primary" style="align-self:flex-start;height:44px;padding:0 22px;"><span>Publish Live Poll</span>' + IC.arrowRight + '</button>' +
              '</form>' +
            '</div>' +
            '<div class="card">' +
              '<div style="font-family:var(--font-display);font-weight:700;font-size:16px;margin-bottom:4px;">60-Second Instant Friend Pass</div>' +
              '<p style="margin:0 0 14px;font-size:13.5px;color:var(--txt-sub);">Generate a single-use 60-second code for your pod, or enter a friend\\'s code to join immediately.</p>' +
              '<div style="margin-bottom:12px;">' +
                '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.mintPass()">Generate 60s Invite Code</button>' +
              '</div>' +
              (lastMintedPass
                ? '<div class="soft-box" style="margin-bottom:12px;">' +
                    '<div style="font-size:12px;color:var(--txt-sub);">Single-use invite code (valid 60s):</div>' +
                    '<code style="display:block;font-size:13.5px;font-weight:700;margin-top:4px;word-break:break-all;color:var(--flare-brand-pink);">' + esc(lastMintedPass.passToken) + '</code>' +
                  '</div>'
                : ''
              ) +
              '<form onsubmit="event.preventDefault();window.flareApp.redeemPass();" style="display:flex;gap:10px;">' +
                '<input id="redeemTokenInput" class="input" placeholder="Paste friend\\'s 60s invite code..." required />' +
                '<button type="submit" class="btn" style="height:48px;">Redeem</button>' +
              '</form>' +
            '</div>';
        }

        // SURFACE 5: PRIVATE MEMORIES (AES-256-GCM VAULT)
        if (surf === 'constellation') {
          const v = state.vault;
          return '<div class="page-header">' +
              '<h1 class="page-title">Private Memories</h1>' +
              (v.capsules.length > 0
                ? '<button type="button" class="btn btn-danger btn-sm" onclick="window.flareApp.shredVault()">Crypto-Shred All</button>'
                : '<span class="badge accent">AES-256-GCM Encrypted</span>'
              ) +
            '</div>' +
            '<div class="card">' +
              '<div style="font-family:var(--font-display);font-weight:700;font-size:16px;margin-bottom:12px;">Save Encrypted Meetup Memory</div>' +
              '<form onsubmit="event.preventDefault();window.flareApp.sealMemory();" style="display:flex;flex-direction:column;gap:11px;">' +
                '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">' +
                  '<div class="field-wrap"><span class="field-icon-left">' + IC.user + '</span><input id="vaultPeerInput" class="input has-icon" placeholder="Friend\\'s name" required /></div>' +
                  '<div class="field-wrap"><span class="field-icon-left">' + IC.pin + '</span><input id="vaultVenueInput" class="input has-icon" placeholder="Cafe / Meetup Spot" required /></div>' +
                '</div>' +
                '<input id="vaultNoteInput" class="input" placeholder="Write a private memory note (encrypted with your personal key)..." required />' +
                '<button type="submit" class="btn btn-primary" style="align-self:flex-start;height:44px;padding:0 22px;">' + IC.lock + '<span>Encrypt &amp; Save Memory</span></button>' +
              '</form>' +
            '</div>' +
            (v.capsules.length === 0
              ? '<div class="card" style="text-align:center;color:var(--txt-sub);font-size:14px;padding:30px;">Your encrypted memory vault is clean and empty.</div>'
              : v.capsules.map(function(c) {
                  const dec = decryptedMap[c.memoryId];
                  return '<div class="card">' +
                    '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">' +
                      '<div>' +
                        '<div style="font-weight:700;font-size:15px;">With ' + esc(c.peerDisplayName) + ' • ' + esc(c.venueName) + '</div>' +
                        '<div style="font-size:12.5px;color:var(--txt-sub);">' + esc(c.createdLabel) + '</div>' +
                      '</div>' +
                      (c.isShredded
                        ? '<span class="badge" style="color:var(--danger);">Shredded</span>'
                        : '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.openMemory(\\'' + esc(c.memoryId) + '\\')">Unlock Note</button>'
                      ) +
                    '</div>' +
                    (dec ? '<div class="soft-box" style="margin-top:12px;font-size:14px;">' + esc(dec) + '</div>' : '') +
                  '</div>';
                }).join('')
            );
        }

        // SURFACE 6: CLOSE CIRCLE & SAFETY CALL
        if (surf === 'orbits') {
          const o = state.orbits;
          return '<div class="page-header"><h1 class="page-title">Close Circle</h1><span class="badge accent">' + o.peers.length + ' / 150 Connected</span></div>' +
            (o.peers.length === 0
              ? '<div class="card" style="text-align:center;padding:34px 24px;">' +
                  '<div style="font-family:var(--font-display);font-weight:700;font-size:17px;margin-bottom:6px;">No mutual connections yet</div>' +
                  '<p style="margin:0 auto;max-width:360px;font-size:14px;color:var(--txt-sub);">Join a Live Pod with another real user and tap <strong>Spark</strong> on each other to build your private Close Circle.</p>' +
                '</div>'
              : '<div class="card">' +
                  o.peers.map(function(p, idx) {
                    return '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:' + (idx === 0 ? '0 0 14px' : '14px 0') + ';border-top:' + (idx === 0 ? 'none' : '1px solid var(--border-input)') + ';">' +
                      '<div style="display:flex;align-items:center;gap:12px;">' +
                        userAvatarSvg(p.handle || p.displayName, '') +
                        '<div>' +
                          '<div style="font-weight:700;font-size:15px;">' + esc(p.displayName) + ' <span class="badge ' + (p.tier === 'INNER' ? 'accent' : '') + '">' + (p.tier === 'INNER' ? 'Close 15' : 'Circle 150') + '</span></div>' +
                          '<div style="font-size:12.5px;color:var(--txt-sub);">@' + esc(p.handle) + ' • ' + esc(p.statusBeacon) + '</div>' +
                        '</div>' +
                      '</div>' +
                      '<div style="display:flex;gap:8px;">' +
                        (p.tier !== 'INNER'
                          ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.nominateInner(\\'' + esc(p.peerId) + '\\')">' +
                              (p.nominatedForInner ? 'Close 15 Sent' : 'Add to Close 15') +
                            '</button>'
                          : ''
                        ) +
                        '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.openDoor(\\'' + esc(p.peerId) + '\\')">' + IC.pin + '<span>Meet Halfway</span></button>' +
                      '</div>' +
                    '</div>';
                  }).join('') +
                '</div>'
            ) +
            (o.activeOpenDoorBeacon
              ? '<div class="card">' +
                  '<span class="badge live" style="margin-bottom:8px;">Halfway Meetup Point with ' + esc(o.activeOpenDoorBeacon.peerName) + '</span>' +
                  '<div style="font-weight:700;font-size:16px;">' + esc(o.activeOpenDoorBeacon.midpointVenueName) + '</div>' +
                  '<div style="font-size:13.5px;color:var(--txt-sub);margin-top:3px;">' + esc(o.activeOpenDoorBeacon.midpointAddress) + ' • ~' + o.activeOpenDoorBeacon.myTravelMinutes + ' min walk • ' + esc(o.activeOpenDoorBeacon.midpointPerk) + '</div>' +
                '</div>'
              : ''
            ) +
            '<div class="card">' +
              '<div style="font-family:var(--font-display);font-weight:700;font-size:16px;margin-bottom:4px;">Guardian Safety Call (Alibi)</div>' +
              '<p style="margin:0 0 14px;font-size:13.5px;color:var(--txt-sub);">Need a polite excuse to leave an uncomfortable situation? Trigger an instant ringing call with spoken voice audio.</p>' +
              '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                '<button type="button" class="btn btn-pill" onclick="window.flareApp.triggerAlibi(\\'MOM\\')">' + IC.phone + '<span>Call from Mom</span></button>' +
                '<button type="button" class="btn btn-pill" onclick="window.flareApp.triggerAlibi(\\'ROOMMATE\\')">' + IC.phone + '<span>Call from Roommate</span></button>' +
                '<button type="button" class="btn btn-pill" onclick="window.flareApp.triggerAlibi(\\'TEAM_LEAD\\')">' + IC.phone + '<span>Call from Work Lead</span></button>' +
              '</div>' +
              (lastAlibiCall
                ? '<div class="soft-box" style="margin-top:14px;">' +
                    '<div style="font-weight:700;font-size:13.5px;color:var(--safe);">Incoming Call: ' + esc(lastAlibiCall.callerLabel) + '</div>' +
                    '<div style="font-size:13.5px;color:var(--txt-label);margin-top:4px;">"' + esc(lastAlibiCall.openingLine) + '"</div>' +
                  '</div>'
                : ''
              ) +
            '</div>';
        }

        // SURFACE 7: B2B PARTNER CAFES
        const venues = state.partnerPortal.venues || [];
        return '<div class="page-header"><h1 class="page-title">Partner Cafes</h1><span class="badge accent">Safe-Haven Venues</span></div>' +
          '<div class="card">' +
            '<div style="font-family:var(--font-display);font-weight:700;font-size:16px;margin-bottom:12px;">Register a Partner Cafe / Lounge</div>' +
            '<form onsubmit="event.preventDefault();window.flareApp.registerCafe();" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:11px;">' +
              '<input id="cafeName" class="input" placeholder="Cafe / Venue Name" required />' +
              '<input id="cafeMetro" class="input" placeholder="City Code (e.g. DAC, ATX)" value="DAC" required />' +
              '<input id="cafeAddress" class="input" placeholder="Street Address" required />' +
              '<input id="cafePerk" class="input" placeholder="Pod Perk (e.g. 15% off espresso)" value="15% off for Flare pods" required />' +
              '<input id="cafeBid" type="number" min="300" max="1000" step="50" class="input" placeholder="CPA Bid in cents (300-1000)" value="500" required />' +
              '<input id="cafeBudget" type="number" min="500" step="500" class="input" placeholder="Daily Budget in cents" value="10000" required />' +
              '<button type="submit" class="btn btn-primary" style="height:48px;"><span>Register Venue</span>' + IC.arrowRight + '</button>' +
            '</form>' +
          '</div>' +
          (venues.length === 0
            ? '<div class="card" style="text-align:center;color:var(--txt-sub);font-size:14px;padding:30px;">No partner cafes registered yet. Add the first verified Safe-Haven venue above!</div>'
            : venues.map(function(v) {
                const isOwner = v.ownerUserId === s.userId;
                return '<div class="card">' +
                  '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:8px;">' +
                    '<div>' +
                      '<div style="font-weight:700;font-size:16px;">' + esc(v.venueName) + ' <span class="badge">' + esc(v.metroCode) + '</span></div>' +
                      '<div style="font-size:13.5px;color:var(--txt-sub);">' + esc(v.addressLine || '') + ' • ' + esc(v.perkSummary || '') + '</div>' +
                      '<div style="font-size:12.5px;color:var(--txt-muted);margin-top:4px;">CPA Bid: $' + (v.cpaBidCents / 100).toFixed(2) + ' • Verified Visits: ' + v.totalCheckins + ' • Bot Attempts Blocked: ' + v.fraudBlockedCount + '</div>' +
                    '</div>' +
                    (isOwner ? '<span class="badge accent">Owner</span>' : '') +
                  '</div>' +
                  '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">' +
                    '<button type="button" class="btn btn-primary btn-sm" onclick="window.flareApp.checkin(\\'' + esc(v.venueId) + '\\', 1800)">QR Check-In</button>' +
                    '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.checkin(\\'' + esc(v.venueId) + '\\', 120)">Test Anti-Bot Guard</button>' +
                    (isOwner
                      ? '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.bumpBid(\\'' + esc(v.venueId) + '\\', ' + Math.min(1000, v.cpaBidCents + 100) + ')">Raise Bid +$1</button>'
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
          '<div class="card" style="padding:20px;margin-bottom:0;">' +
            '<div class="side-heading"><span style="color:var(--flare-brand-pink);display:inline-flex;">' + IC.pod + '</span><span>Happening Right Now</span></div>' +
            (topPod
              ? '<div style="font-weight:700;font-size:15px;margin-bottom:4px;">' + esc(topPod.title) + '</div>' +
                '<div style="font-size:13px;color:var(--txt-sub);margin-bottom:14px;">' + topPod.memberCount + ' human(s) live • ' + formatTimer(topPod.remainingSeconds) + ' left</div>' +
                '<button type="button" class="btn btn-primary btn-sm" style="width:100%;" onclick="window.flareApp.joinPod(\\'' + esc(topPod.podId) + '\\')"><span>Join Live Pod</span>' + IC.arrowRight + '</button>'
              : '<div style="font-size:13.5px;color:var(--txt-sub);">No live pods right now. Share a Flare to open one!</div>'
            ) +
          '</div>' +

          '<div class="card" style="padding:20px;margin-bottom:0;">' +
            '<div class="side-heading"><span style="color:var(--flare-brand-pink);display:inline-flex;">' + IC.user + '</span><span>People Nearby (' + nearby.length + ')</span></div>' +
            (nearby.length === 0
              ? '<div style="font-size:13.5px;color:var(--txt-sub);">No other people online in your neighborhood yet.</div>'
              : nearby.slice(0, 5).map(function(u) {
                  return '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 0;">' +
                    '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' +
                      userAvatarSvg(u.handle, 'sm') +
                      '<div style="min-width:0;">' +
                        '<div style="font-weight:600;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(u.displayName) + '</div>' +
                        '<div style="font-size:12px;color:var(--txt-sub);">@' + esc(u.handle) + ' • ' + u.distanceMiles + ' mi</div>' +
                      '</div>' +
                    '</div>' +
                  '</div>';
                }).join('')
            ) +
          '</div>' +

          '<div class="card" style="padding:20px;margin-bottom:0;">' +
            '<div class="side-heading"><span style="color:var(--flare-brand-pink);display:inline-flex;">' + IC.cafe + '</span><span>Safe-Haven Cafes</span></div>' +
            (venues.length === 0
              ? '<div style="font-size:13.5px;color:var(--txt-sub);">No partner cafes listed yet.</div>'
              : venues.slice(0, 4).map(function(v) {
                  return '<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;">' +
                    '<div>' +
                      '<div style="font-weight:600;font-size:13.5px;">' + esc(v.venueName) + '</div>' +
                      '<div style="font-size:12px;color:var(--txt-sub);">' + esc(v.perkSummary || '') + '</div>' +
                    '</div>' +
                    '<span class="badge">' + v.totalCheckins + '</span>' +
                  '</div>';
                }).join('')
            ) +
          '</div>' +
        '</aside>';
      }

      function renderAuthenticatedApp() {
        const s = state.session;
        const surf = state.activeSurface;
        const isDay = state.theme !== 'night';
        const navDefs = [
          { id: 'radar', label: 'Home', icon: IC.home },
          { id: 'pod-room', label: 'Live Pod', icon: IC.pod },
          { id: 'soundtrack-sync', label: 'Music Sync', icon: IC.music },
          { id: 'showdown', label: '9:09 Poll', icon: IC.poll },
          { id: 'constellation', label: 'Memories', icon: IC.vault },
          { id: 'orbits', label: 'Close Circle', icon: IC.orbit },
          { id: 'partner-portal', label: 'Partner Cafes', icon: IC.cafe },
        ];

        return '<header class="mobile-topbar">' +
            '<div class="brand">' +
              '<div class="brand-logo" style="width:34px;height:34px;border-radius:10px;">' + IC.flareMark + '</div>' +
              '<span class="brand-title" style="font-size:20px;">Flare</span>' +
            '</div>' +
            '<div style="display:flex;gap:8px;align-items:center;">' +
              '<button type="button" class="theme-pill-btn" style="padding:6px 12px;font-size:12px;" onclick="window.flareApp.toggleTheme()">' + (isDay ? IC.sun : IC.moon) + '</button>' +
              '<button type="button" class="theme-pill-btn" style="padding:6px 12px;font-size:12px;" onclick="window.flareApp.logout()">' + IC.logout + '</button>' +
            '</div>' +
          '</header>' +

          '<div class="app-layout">' +
            '<aside class="left-sidebar">' +
              '<div>' +
                '<div style="padding:2px 8px;">' +
                  '<div class="brand">' +
                    '<div class="brand-logo">' + IC.flareMark + '</div>' +
                    '<span class="brand-title">Flare</span>' +
                  '</div>' +
                '</div>' +
                '<nav class="nav-list">' +
                  navDefs.map(function(n) {
                    return '<button type="button" class="nav-item ' + (surf === n.id ? 'active' : '') + '" onclick="window.flareApp.navigate(\\'' + n.id + '\\')">' +
                      '<span class="nav-icon">' + n.icon + '</span>' +
                      '<span>' + esc(n.label) + '</span>' +
                    '</button>';
                  }).join('') +
                '</nav>' +
              '</div>' +

              '<div class="profile-footer">' +
                '<div style="display:flex;align-items:center;gap:10px;padding:0 4px;">' +
                  userAvatarSvg(s.handle || s.displayName, 'sm') +
                  '<div style="min-width:0;flex:1;">' +
                    '<div style="font-weight:700;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(s.displayName) + '</div>' +
                    '<div style="font-size:12px;color:var(--txt-sub);">@' + esc(s.handle) + '</div>' +
                  '</div>' +
                '</div>' +
                '<div style="display:flex;gap:6px;">' +
                  '<button type="button" class="btn btn-sm btn-pill" style="flex:1;" onclick="window.flareApp.toggleTheme()">' +
                    (isDay ? IC.sun + '<span>Light</span>' : IC.moon + '<span>Dark</span>') +
                  '</button>' +
                  '<button type="button" class="btn btn-sm btn-pill" onclick="window.flareApp.logout()" title="Sign Out">' +
                    IC.logout + '<span>Exit</span>' +
                  '</button>' +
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
                n.icon +
                '<span>' + esc(n.label.split(' ')[0]) + '</span>' +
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
        toggleShowPw: function() {
          showPassword = !showPassword;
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
              showToast('GPS captured (fuzzed to 120m for privacy)', false);
              renderApp();
            },
            function() {
              showToast('Location permission denied — using selected city', true);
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
          state = { authenticated: false, theme: state.theme || 'day', session: null };
          renderApp();
          showToast('Signed out cleanly', false);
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
            await apiCall('POST', '/api/radar/drop-flare', {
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
                : 'Private Spark sent (only revealed if mutual)'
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
              metroCode: (state.session && state.session.cityLabel ? state.session.cityLabel.slice(0, 3).toUpperCase() : 'DAC'),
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
            showToast('60-second single-use invite code generated!', false);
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
            showToast('Memory unlocked locally', false);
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
                ? r.displayName + ' promoted to your Close 15!'
                : 'Close 15 nomination recorded (promotes once mutual)'
            );
          } catch (e) { showToast(e.message, true); }
        },
        openDoor: async function(peerId) {
          try {
            const r = await apiCall('POST', '/api/orbits/open-door', { peerId: peerId, intent: 'Coffee / Walk' });
            await refreshState('Halfway meetup suggested: ' + r.midpointVenueName);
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
            await refreshState('Partner Cafe registered!');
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

      renderApp();
      if (authToken) {
        refreshState();
      }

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
  initialTheme: ThemeMode = 'day',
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

      // ── AUTHENTICATED ROUTES (POSTGRESQL) ──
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
            metroCode: String(body['metroCode'] ?? 'DAC'),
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
          metroCode: String(body['metroCode'] ?? 'DAC'),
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
  const { server } = createFlareWebServer('day');
  server.listen(port, '0.0.0.0', () => {
    console.log(`[FLARE-WEB] Minimal Light-First Consumer Web & B2B Portal listening on :${port}`);
  });
}
