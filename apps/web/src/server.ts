/**
 * FLARE Flagship Consumer Web & B2B Partner Portal Live HTTP Server (:3000)
 *
 * Consumer-Grade Social Media UI Architecture (Instagram / Threads / Snapchat Map aesthetic):
 * - Responsive 3-column desktop layout -> tablet rail -> mobile bottom glass tab bar (<860px)
 * - Google Fonts ('Plus Jakarta Sans', 'Inter', 'JetBrains Mono')
 * - Top Stories / Live Nearby Pulse ring bar with gradient avatars & verified badges
 * - Frosted-glass Mutual Curiosity blur cards, animated voice waveform bars, Messenger-style Pod Chat,
 *   Spotify-style Music Twin player, Viral 9:09 Showdown Poll cards, Polaroid Memory Vault cards,
 *   and iOS CallKit Alibi incoming call screen.
 * - Zero emojis (100% bespoke crisp SVG vector icons), full Dark/Light mode support.
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import type { ThemeMode } from '@flare/ui-tokens';
import type { ConstellationMemoryPayload } from '@flare/shared';
import { FlareWebRouter } from './router.js';
import type { ConsumerSurfaceId } from './types.js';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderWebDashboardHtml(router: FlareWebRouter): string {
  const snapshot = router.getFullInteractiveSnapshot();
  const initialSync = router.checkSoundtrackTwin('USRC17607839', 132.4, 'USRC17607839', 134.2);
  const theme = snapshot.semanticTheme;
  const a11y = snapshot.accessibility;
  const cssVars = router.getCssVariables();

  const cssVarsInline = Object.entries(cssVars)
    .map(([k, v]) => `${k}:${v};`)
    .join('');

  const initialPayloadJson = JSON.stringify({
    ...snapshot,
    initialSync,
  }).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="en" data-theme="${theme.mode}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
  <title>FLARE — Real-Time Social Synchronicity</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet" />
  <style>
    :root {
      ${cssVarsInline}
      --font-display: 'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      --font-sans: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      --font-mono: 'JetBrains Mono', monospace;
      --brand-gradient: linear-gradient(135deg, #FF512F 0%, #F09819 50%, #9333EA 100%);
      --flare-gradient: linear-gradient(135deg, #F95A2C 0%, #FF2E63 100%);
      --ring-gradient: linear-gradient(45deg, #F95A2C, #F59E0B, #EC4899, #8B5CF6);
    }

    html[data-theme="night"] {
      --bg-app: #05070B;
      --bg-surface: #0D111A;
      --bg-card: #121723;
      --bg-card-hover: #181F2F;
      --bg-input: #0A0D14;
      --bg-glass: rgba(18, 23, 35, 0.82);
      --txt-1: #F8FAFC;
      --txt-2: #94A3B8;
      --txt-3: #64748B;
      --bdr-1: rgba(255, 255, 255, 0.08);
      --bdr-2: rgba(255, 255, 255, 0.15);
      --accent: #F95A2C;
      --accent-soft: rgba(249, 90, 44, 0.14);
      --blue: #0EA5E9;
      --blue-soft: rgba(14, 165, 233, 0.14);
      --green: #10B981;
      --green-soft: rgba(16, 185, 129, 0.14);
      --purple: #A855F7;
      --purple-soft: rgba(168, 85, 247, 0.14);
      --danger: #EF4444;
      --shadow-card: 0 8px 30px rgba(0, 0, 0, 0.35);
      --shadow-float: 0 20px 50px rgba(0, 0, 0, 0.55);
    }

    html[data-theme="day"] {
      --bg-app: #F8FAFC;
      --bg-surface: #FFFFFF;
      --bg-card: #FFFFFF;
      --bg-card-hover: #F1F5F9;
      --bg-input: #F1F5F9;
      --bg-glass: rgba(255, 255, 255, 0.88);
      --txt-1: #0F172A;
      --txt-2: #475569;
      --txt-3: #94A3B8;
      --bdr-1: #E2E8F0;
      --bdr-2: #CBD5E1;
      --accent: #E04819;
      --accent-soft: rgba(224, 72, 25, 0.10);
      --blue: #0284C7;
      --blue-soft: rgba(2, 132, 199, 0.10);
      --green: #059669;
      --green-soft: rgba(5, 150, 105, 0.10);
      --purple: #7E22CE;
      --purple-soft: rgba(126, 34, 206, 0.10);
      --danger: #DC2626;
      --shadow-card: 0 4px 20px rgba(15, 23, 42, 0.05);
      --shadow-float: 0 16px 40px rgba(15, 23, 42, 0.12);
    }

    * {
      box-sizing: border-box;
      -webkit-tap-highlight-color: transparent;
    }

    ::-webkit-scrollbar {
      width: 6px;
      height: 6px;
    }
    ::-webkit-scrollbar-track {
      background: transparent;
    }
    ::-webkit-scrollbar-thumb {
      background: var(--bdr-2);
      border-radius: 999px;
    }

    body {
      margin: 0;
      background: var(--bg-app);
      color: var(--txt-1);
      font-family: var(--font-sans);
      font-size: 14px;
      line-height: 1.5;
      overflow-x: hidden;
      -webkit-font-smoothing: antialiased;
    }

    /* ── TOP MOBILE HEADER (Visible only on <860px) ── */
    .mobile-topbar {
      display: none;
      position: sticky;
      top: 0;
      z-index: 90;
      background: var(--bg-glass);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border-bottom: 1px solid var(--bdr-1);
      padding: 12px 16px;
      align-items: center;
      justify-content: space-between;
    }

    /* ── 3-COLUMN SOCIAL MEDIA SHELL (Instagram / Threads Web Architecture) ── */
    .app-layout {
      max-width: 1440px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: 270px minmax(0, 680px) 360px;
      justify-content: center;
      gap: 28px;
      padding: 0 20px;
      min-height: 100vh;
    }

    /* ── LEFT NAVIGATION SIDEBAR ── */
    .left-sidebar {
      position: sticky;
      top: 0;
      height: 100vh;
      padding: 24px 12px 20px 0;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      border-right: 1px solid var(--bdr-1);
    }

    .brand-header {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 0 14px 22px;
    }

    .brand-logo {
      width: 40px;
      height: 40px;
      border-radius: 12px;
      background: var(--flare-gradient);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #FFFFFF;
      box-shadow: 0 6px 18px rgba(249, 90, 44, 0.35);
      flex-shrink: 0;
    }

    .brand-wordmark {
      font-family: var(--font-display);
      font-size: 22px;
      font-weight: 800;
      letter-spacing: -0.03em;
      background: var(--flare-gradient);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }

    .brand-tag {
      font-size: 11px;
      font-weight: 600;
      color: var(--txt-3);
      display: block;
      margin-top: -3px;
    }

    .nav-menu {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .nav-item {
      width: 100%;
      border: none;
      background: transparent;
      color: var(--txt-2);
      padding: 12px 14px;
      border-radius: 14px;
      font-family: var(--font-sans);
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 14px;
      text-align: left;
      transition: all 160ms cubic-bezier(0.16, 1, 0.3, 1);
      position: relative;
    }

    .nav-item:hover {
      background: var(--bg-card-hover);
      color: var(--txt-1);
      transform: translateX(2px);
    }

    .nav-item.active {
      background: var(--accent-soft);
      color: var(--accent);
      font-weight: 700;
    }

    .nav-item .nav-icon {
      width: 22px;
      height: 22px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .nav-badge {
      margin-left: auto;
      font-size: 11px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--bg-card);
      color: var(--txt-2);
      border: 1px solid var(--bdr-1);
    }

    .nav-item.active .nav-badge {
      background: var(--accent);
      color: #FFFFFF;
      border-color: var(--accent);
    }

    .user-profile-mini {
      margin-top: auto;
      padding: 12px;
      border-radius: 16px;
      background: var(--bg-card);
      border: 1px solid var(--bdr-1);
      display: flex;
      align-items: center;
      gap: 12px;
      box-shadow: var(--shadow-card);
    }

    /* ── AVATARS & STORY RINGS ── */
    .avatar-ring {
      padding: 2.5px;
      border-radius: 50%;
      background: var(--ring-gradient);
      display: inline-flex;
      position: relative;
      flex-shrink: 0;
    }

    .avatar-ring.campus {
      background: linear-gradient(135deg, #0EA5E9, #38BDF8);
    }

    .avatar-ring.safe {
      background: linear-gradient(135deg, #10B981, #34D399);
    }

    .avatar-circle {
      width: 42px;
      height: 42px;
      border-radius: 50%;
      background: var(--bg-card);
      border: 2px solid var(--bg-surface);
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: var(--font-display);
      font-weight: 800;
      font-size: 14px;
      color: #FFFFFF;
      user-select: none;
    }

    .avatar-circle.sm { width: 34px; height: 34px; font-size: 12px; }
    .avatar-circle.lg { width: 54px; height: 54px; font-size: 17px; }

    .status-dot {
      position: absolute;
      bottom: 1px;
      right: 1px;
      width: 11px;
      height: 11px;
      border-radius: 50%;
      background: var(--green);
      border: 2px solid var(--bg-surface);
    }

    /* ── CENTER FEED COLUMN ── */
    .center-column {
      padding: 20px 0 96px;
      min-width: 0;
    }

    /* Stories / Nearby Live Pulse Strip */
    .stories-strip {
      background: var(--bg-card);
      border: 1px solid var(--bdr-1);
      border-radius: 20px;
      padding: 14px 16px;
      margin-bottom: 20px;
      display: flex;
      align-items: center;
      gap: 16px;
      overflow-x: auto;
      box-shadow: var(--shadow-card);
    }

    .story-node {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      flex-shrink: 0;
      background: none;
      border: none;
      color: var(--txt-1);
      padding: 0;
    }

    .story-node:hover .avatar-ring {
      transform: scale(1.05);
      transition: transform 150ms ease;
    }

    .story-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--txt-2);
      max-width: 68px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* Social Cards */
    .social-card {
      background: var(--bg-card);
      border: 1px solid var(--bdr-1);
      border-radius: 22px;
      padding: 20px;
      margin-bottom: 18px;
      box-shadow: var(--shadow-card);
      transition: border-color 160ms ease;
    }

    .card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 14px;
    }

    .author-row {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .author-name {
      font-family: var(--font-display);
      font-weight: 700;
      font-size: 15px;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .author-meta {
      font-size: 12px;
      color: var(--txt-2);
    }

    /* Pills & Badges */
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      border: 1px solid transparent;
    }

    .pill.accent { background: var(--accent-soft); color: var(--accent); }
    .pill.blue { background: var(--blue-soft); color: var(--blue); }
    .pill.green { background: var(--green-soft); color: var(--green); }
    .pill.purple { background: var(--purple-soft); color: var(--purple); }
    .pill.neutral { background: var(--bg-input); color: var(--txt-2); border-color: var(--bdr-1); }

    /* Buttons */
    .btn {
      border: 1px solid var(--bdr-2);
      background: var(--bg-surface);
      color: var(--txt-1);
      padding: 10px 16px;
      border-radius: 12px;
      font-family: var(--font-sans);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      transition: all 150ms ease;
    }

    .btn:hover {
      background: var(--bg-card-hover);
      border-color: var(--txt-3);
    }

    .btn-brand {
      background: var(--flare-gradient);
      border: none;
      color: #FFFFFF;
      font-weight: 700;
      box-shadow: 0 4px 14px rgba(249, 90, 44, 0.30);
    }

    .btn-brand:hover {
      opacity: 0.94;
      transform: translateY(-1px);
    }

    .btn-green {
      background: var(--green-soft);
      border-color: rgba(16, 185, 129, 0.35);
      color: var(--green);
      font-weight: 700;
    }

    .btn-blue {
      background: var(--blue-soft);
      border-color: rgba(14, 165, 233, 0.35);
      color: var(--blue);
      font-weight: 700;
    }

    .btn-danger {
      background: rgba(239, 68, 68, 0.12);
      border-color: rgba(239, 68, 68, 0.35);
      color: var(--danger);
      font-weight: 700;
    }

    .btn-sm {
      padding: 7px 12px;
      font-size: 12px;
      border-radius: 10px;
    }

    /* Inputs */
    .input-modern, .select-modern, .textarea-modern {
      width: 100%;
      background: var(--bg-input);
      border: 1px solid var(--bdr-1);
      color: var(--txt-1);
      padding: 11px 14px;
      border-radius: 14px;
      font-family: var(--font-sans);
      font-size: 14px;
      transition: border-color 150ms ease;
    }

    .input-modern:focus, .select-modern:focus, .textarea-modern:focus {
      outline: none;
      border-color: var(--accent);
    }

    .textarea-modern {
      min-height: 68px;
      resize: vertical;
    }

    /* Audio Waveform Visualizer */
    .waveform-bar {
      display: flex;
      align-items: center;
      gap: 3px;
      height: 28px;
      padding: 6px 12px;
      border-radius: 12px;
      background: var(--bg-input);
      margin: 10px 0;
    }

    .wave-stick {
      width: 3px;
      border-radius: 99px;
      background: var(--accent);
      opacity: 0.75;
    }

    /* Curiosity Frosted Blur Overlay */
    .curiosity-blur-box {
      position: relative;
      border-radius: 16px;
      padding: 16px;
      background: var(--bg-input);
      border: 1px dashed var(--bdr-2);
      overflow: hidden;
    }

    .curiosity-blur-text {
      filter: blur(5px);
      user-select: none;
      opacity: 0.55;
    }

    /* Right Context Sidebar */
    .right-sidebar {
      position: sticky;
      top: 0;
      height: 100vh;
      padding: 20px 0;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .widget-card {
      background: var(--bg-card);
      border: 1px solid var(--bdr-1);
      border-radius: 20px;
      padding: 18px;
      box-shadow: var(--shadow-card);
    }

    .widget-title {
      font-family: var(--font-display);
      font-size: 14px;
      font-weight: 800;
      margin: 0 0 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    /* Radar Stage */
    .radar-map-card {
      position: relative;
      border-radius: 20px;
      overflow: hidden;
      background: radial-gradient(circle at 50% 50%, rgba(249, 90, 44, 0.14), transparent 70%), var(--bg-input);
      border: 1px solid var(--bdr-1);
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 12px;
      margin-bottom: 16px;
    }

    #hexRadarCanvas {
      width: 100%;
      max-width: 580px;
      height: 250px;
      border-radius: 14px;
    }

    /* Campfire Audio Circle */
    .campfire-circle-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 14px;
      margin-bottom: 18px;
    }

    .participant-tile {
      background: var(--bg-input);
      border: 1px solid var(--bdr-1);
      border-radius: 18px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      transition: all 160ms ease;
    }

    .participant-tile.speaking {
      border-color: var(--green);
      box-shadow: 0 0 0 1px rgba(16, 185, 129, 0.3);
    }

    .participant-tile.mutual {
      border-color: var(--accent);
      background: var(--accent-soft);
    }

    /* Messenger Chat Stream */
    .dm-stream {
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-height: 260px;
      overflow-y: auto;
      padding: 14px;
      border-radius: 16px;
      background: var(--bg-input);
      border: 1px solid var(--bdr-1);
      margin-bottom: 12px;
    }

    .dm-bubble {
      max-width: 85%;
      padding: 10px 14px;
      border-radius: 16px;
      background: var(--bg-card);
      border: 1px solid var(--bdr-1);
      font-size: 13.5px;
    }

    .dm-bubble.mine {
      align-self: flex-end;
      background: var(--flare-gradient);
      color: #FFFFFF;
      border: none;
    }

    /* Mobile Bottom Tab Bar */
    .mobile-bottom-nav {
      display: none;
      position: fixed;
      bottom: 0;
      left: 0;
      right: 0;
      z-index: 100;
      background: var(--bg-glass);
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      border-top: 1px solid var(--bdr-1);
      padding: 8px 10px calc(8px + env(safe-area-inset-bottom, 0px));
      justify-content: space-around;
      align-items: center;
    }

    .mob-tab {
      border: none;
      background: transparent;
      color: var(--txt-2);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
      font-size: 10px;
      font-weight: 600;
      cursor: pointer;
      padding: 4px 8px;
      border-radius: 10px;
    }

    .mob-tab.active {
      color: var(--accent);
      font-weight: 700;
    }

    /* Toast Notification */
    .floating-toast {
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 200;
      background: var(--bg-card);
      color: var(--txt-1);
      border: 1px solid var(--accent);
      border-radius: 14px;
      padding: 12px 18px;
      box-shadow: var(--shadow-float);
      display: none;
      align-items: center;
      gap: 12px;
      font-weight: 600;
      font-size: 13px;
      max-width: 420px;
    }

    .floating-toast.visible {
      display: flex;
    }

    /* ── RESPONSIVE BREAKPOINTS ── */
    @media (max-width: 1180px) {
      .app-layout {
        grid-template-columns: 240px minmax(0, 1fr);
      }
      .right-sidebar {
        display: none;
      }
    }

    @media (max-width: 860px) {
      .mobile-topbar {
        display: flex;
      }
      .app-layout {
        grid-template-columns: 1fr;
        padding: 0 12px;
      }
      .left-sidebar {
        display: none;
      }
      .mobile-bottom-nav {
        display: flex;
      }
      .campfire-circle-grid {
        grid-template-columns: 1fr;
      }
      .floating-toast {
        bottom: 76px;
        left: 14px;
        right: 14px;
        max-width: none;
      }
    }
  </style>
</head>
<body>
  <!-- MOBILE STICKY TOPBAR (<860px) -->
  <header class="mobile-topbar">
    <div style="display:flex;align-items:center;gap:10px;">
      <div class="brand-logo" style="width:32px;height:32px;border-radius:9px;">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <path d="M12 2L19 7V17L12 22L5 17V7L12 2Z"></path>
          <circle cx="12" cy="12" r="3"></circle>
        </svg>
      </div>
      <span class="brand-wordmark" style="font-size:19px;">flare</span>
    </div>
    <div style="display:flex;align-items:center;gap:8px;">
      <span class="pill green">44:12 Pod</span>
      <button type="button" class="btn btn-sm" onclick="window.flareApp.toggleTheme()">
        <span id="mobThemeLabel">${theme.mode === 'night' ? 'Day' : 'Night'}</span>
      </button>
    </div>
  </header>

  <!-- 3-COLUMN DESKTOP / 1-COLUMN MOBILE SHELL -->
  <div class="app-layout">
    <!-- LEFT NAVIGATION BAR (Instagram / Threads Web Style) -->
    <aside class="left-sidebar" aria-label="Primary Social Navigation">
      <div>
        <div class="brand-header">
          <div class="brand-logo">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <path d="M12 2L19 7V17L12 22L5 17V7L12 2Z"></path>
              <circle cx="12" cy="12" r="3"></circle>
            </svg>
          </div>
          <div>
            <span class="brand-wordmark">flare</span>
            <span class="brand-tag">Real-Life Synchronicity</span>
          </div>
        </div>

        <nav class="nav-menu" id="desktopNavMenu">
          <!-- Populated dynamically with clean social icons & labels -->
        </nav>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px;">
        <!-- Theme Toggle Pill -->
        <div style="display:flex;background:var(--bg-card);padding:4px;border-radius:14px;border:1px solid var(--bdr-1);">
          <button type="button" id="btnThemeNight" class="btn btn-sm" style="flex:1;border:none;background:${theme.mode === 'night' ? 'var(--accent)' : 'transparent'};color:${theme.mode === 'night' ? '#FFF' : 'var(--txt-2)'};" onclick="window.flareApp.setTheme('night')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>
            Dark
          </button>
          <button type="button" id="btnThemeDay" class="btn btn-sm" style="flex:1;border:none;background:${theme.mode === 'day' ? 'var(--accent)' : 'transparent'};color:${theme.mode === 'day' ? '#FFF' : 'var(--txt-2)'};" onclick="window.flareApp.setTheme('day')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line></svg>
            Light
          </button>
        </div>

        <!-- Logged-In User Profile Card -->
        <div class="user-profile-mini">
          <div class="avatar-ring">
            <div class="avatar-circle sm" style="background:linear-gradient(135deg,#F95A2C,#9333EA);">PV</div>
            <span class="status-dot"></span>
          </div>
          <div style="min-width:0;flex:1;">
            <div style="font-weight:700;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
              ${escapeHtml(snapshot.session?.displayName ?? 'Patron Vance')}
            </div>
            <div style="font-size:11px;color:var(--txt-2);">
              @patron.utexas • Aura ${snapshot.session?.trustAura ?? 92}
            </div>
          </div>
          <span class="pill accent">PLUS</span>
        </div>
      </div>
    </aside>

    <!-- CENTER SOCIAL FEED & INTERACTIVE SURFACE -->
    <main class="center-column">
      <!-- STORIES / NEARBY LIVE PULSE BAR -->
      <section class="stories-strip" aria-label="Nearby Live Stories and Pulses">
        <button type="button" class="story-node" onclick="window.flareApp.navigate('radar')">
          <div class="avatar-ring">
            <div class="avatar-circle" style="background:linear-gradient(135deg,#F95A2C,#FB923C);">+</div>
          </div>
          <span class="story-label">Drop Flare</span>
        </button>

        <button type="button" class="story-node" onclick="window.flareApp.navigate('pod-room')">
          <div class="avatar-ring">
            <div class="avatar-circle" style="background:linear-gradient(135deg,#EC4899,#8B5CF6);">ML</div>
            <span class="status-dot"></span>
          </div>
          <span class="story-label">Maya Lin</span>
        </button>

        <button type="button" class="story-node" onclick="window.flareApp.navigate('pod-room')">
          <div class="avatar-ring safe">
            <div class="avatar-circle" style="background:linear-gradient(135deg,#10B981,#059669);">LP</div>
            <span class="status-dot"></span>
          </div>
          <span class="story-label">Leo Patel</span>
        </button>

        <button type="button" class="story-node" onclick="window.flareApp.navigate('soundtrack-sync')">
          <div class="avatar-ring">
            <div class="avatar-circle" style="background:linear-gradient(135deg,#6366F1,#A855F7);">SV</div>
          </div>
          <span class="story-label">Sara • Music</span>
        </button>

        <button type="button" class="story-node" onclick="window.flareApp.toggleCampusRing()">
          <div class="avatar-ring campus">
            <div class="avatar-circle" style="background:linear-gradient(135deg,#0284C7,#38BDF8);">UT</div>
          </div>
          <span class="story-label">UT .edu Ring</span>
        </button>

        <button type="button" class="story-node" onclick="window.flareApp.navigate('showdown')">
          <div class="avatar-ring">
            <div class="avatar-circle" style="background:linear-gradient(135deg,#9333EA,#EC4899);">9:09</div>
          </div>
          <span class="story-label">Showdown</span>
        </button>

        <button type="button" class="story-node" onclick="window.flareApp.navigate('partner-portal')">
          <div class="avatar-ring safe">
            <div class="avatar-circle" style="background:linear-gradient(135deg,#0D9488,#10B981);">HC</div>
          </div>
          <span class="story-label">Halcyon 4th</span>
        </button>
      </section>

      <!-- DYNAMIC SURFACE MOUNT -->
      <div id="activeSurfaceMount">
        <!-- Populated dynamically and SSR-hydrated -->
        <div class="social-card">
          <h2>FLARE CONSUMER WEB &amp; B2B EXCHANGE</h2>
          <p>Theme: <strong>${escapeHtml(theme.id)}</strong> | WCAG Primary Contrast: <strong>${a11y.primaryTextContrast}:1</strong></p>
        </div>
      </div>
    </main>

    <!-- RIGHT SOCIAL CONTEXT & SAFE-HAVEN SIDEBAR -->
    <aside class="right-sidebar" aria-label="Live Pod Status and Nearby Safe Havens">
      <!-- Active Campfire Pod Live Widget -->
      <div class="widget-card" style="background:linear-gradient(145deg, var(--bg-card), var(--accent-soft));">
        <div class="widget-title">
          <span>Active Campfire Pod</span>
          <span class="pill green" id="rightPodTtlBadge">44:12 left</span>
        </div>
        <div style="font-weight:700;font-size:15px;margin-bottom:4px;">4th St Espresso &amp; Builders</div>
        <div style="font-size:12.5px;color:var(--txt-2);margin-bottom:14px;">
          Maya Lin, Leo Patel, Sara Vance &amp; You
        </div>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn btn-brand btn-sm" style="flex:1;" onclick="window.flareApp.navigate('pod-room')">
            Open Pod Room
          </button>
          <button type="button" class="btn btn-sm" onclick="window.flareApp.triggerQuorumHold()">
            +15m Lock
          </button>
        </div>
      </div>

      <!-- Nearby Verified Third-Place Cafes -->
      <div class="widget-card">
        <div class="widget-title">
          <span>Verified Safe-Haven Cafes</span>
          <span class="pill accent">Live Perks</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:12px;" id="rightVenuesList">
          ${snapshot.partnerPortal.venues
            .map(
              (v) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                <div style="min-width:0;">
                  <div style="font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(v.venueName)}</div>
                  <div style="font-size:11.5px;color:var(--txt-2);">${escapeHtml(v.metroCode)} • ${v.totalCheckins} verified check-ins</div>
                </div>
                <span class="pill green">$${(v.cpaBidCents / 100).toFixed(2)}</span>
              </div>`,
            )
            .join('')}
        </div>
      </div>

      <!-- Privacy & Cryptographic Shield Card -->
      <div class="widget-card">
        <div class="widget-title">
          <span>Privacy &amp; Safety Shield</span>
          <span class="pill blue" id="a11yBadge">WCAG ${a11y.primaryTextContrast}:1</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;font-size:12px;color:var(--txt-2);">
          <div style="display:flex;justify-content:space-between;">
            <span>Location Fuzzing</span>
            <strong style="color:var(--green);">120m H3 Hex Shield</strong>
          </div>
          <div style="display:flex;justify-content:space-between;">
            <span>Memory Vault</span>
            <strong id="inspectorVaultBadge" style="color:var(--txt-1);">${snapshot.vault.isCryptoShredded ? 'Shredded' : 'AES-256-GCM'}</strong>
          </div>
          <div style="display:flex;justify-content:space-between;">
            <span>Quorum Heartbeat</span>
            <strong id="inspectorQuorumBadge" style="color:var(--blue);">${snapshot.pod.quorumLocked ? '+15m Locked' : '60Hz Active'}</strong>
          </div>
        </div>
        <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--bdr-1);display:flex;gap:8px;">
          <button type="button" class="btn btn-sm" style="flex:1;" onclick="window.flareApp.triggerAlibi('MOM')">
            Alibi Rescue Call
          </button>
        </div>
      </div>
    </aside>
  </div>

  <!-- MOBILE GLASS BOTTOM NAVIGATION BAR (<860px) -->
  <nav class="mobile-bottom-nav" id="mobileNavBar" aria-label="Mobile Navigation"></nav>

  <!-- FLOATING FEEDBACK TOAST -->
  <div id="actionToast" class="floating-toast">
    <span id="actionToastText">Ready</span>
    <button type="button" class="btn btn-sm" style="padding:4px 8px;" onclick="window.flareApp.hideToast()">OK</button>
  </div>

  <script>
    window.__FLARE_INITIAL_STATE__ = ${initialPayloadJson};

    (function() {
      let state = window.__FLARE_INITIAL_STATE__;
      let syncState = state.initialSync;
      let lastDecryptedMemory = null;
      let lastPartnerSimResult = null;
      let partnerCallerMode = 'usr_patron_01';
      let radarAnimFrame = null;
      let radarPulsePhase = 0;

      const NAV_ITEMS = [
        {
          id: 'radar',
          label: 'Explore Radar',
          mobLabel: 'Explore',
          badge: '3 Live',
          svg: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon></svg>',
        },
        {
          id: 'pod-room',
          label: 'Campfire Pod',
          mobLabel: 'Pod',
          badge: '44:12',
          svg: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>',
        },
        {
          id: 'soundtrack-sync',
          label: 'Music Twins',
          mobLabel: 'Music',
          badge: '+-5s',
          svg: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>',
        },
        {
          id: 'showdown',
          label: '9:09 Showdown',
          mobLabel: '9:09',
          badge: 'Live',
          svg: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>',
        },
        {
          id: 'constellation',
          label: 'Memory Vault',
          mobLabel: 'Vault',
          badge: 'E2EE',
          svg: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>',
        },
        {
          id: 'orbits',
          label: 'Inner Orbits',
          mobLabel: 'Orbits',
          badge: '15/150',
          svg: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"></circle><circle cx="12" cy="12" r="8" stroke-dasharray="4 4"></circle><circle cx="12" cy="12" r="11"></circle></svg>',
        },
        {
          id: 'partner-portal',
          label: 'Partner Cafes',
          mobLabel: 'Cafes',
          badge: 'B2B',
          svg: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8h1a4 4 0 0 1 0 8h-1"></path><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"></path><line x1="6" y1="1" x2="6" y2="4"></line><line x1="10" y1="1" x2="10" y2="4"></line><line x1="14" y1="1" x2="14" y2="4"></line></svg>',
        },
      ];

      function esc(str) {
        return String(str == null ? '' : str)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      function fmtSec(totalSec) {
        const m = Math.floor(totalSec / 60);
        const s = totalSec % 60;
        return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
      }

      function initials(name) {
        return String(name || 'FL')
          .split(' ')
          .map(function(p) { return p[0] || ''; })
          .join('')
          .slice(0, 2)
          .toUpperCase();
      }

      let toastTimer = null;
      function showToast(msg) {
        const el = document.getElementById('actionToast');
        const txt = document.getElementById('actionToastText');
        if (!el || !txt) return;
        txt.textContent = msg;
        el.className = 'floating-toast visible';
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(hideToast, 4500);
      }

      function hideToast() {
        const el = document.getElementById('actionToast');
        if (el) el.className = 'floating-toast';
      }

      async function apiPost(path, bodyObj) {
        const res = await fetch(path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(bodyObj || {}),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || ('HTTP ' + res.status));
        }
        return data;
      }

      async function refreshState(toastMsg) {
        const res = await fetch('/api/state');
        state = await res.json();
        renderAll();
        if (toastMsg) showToast(toastMsg);
      }

      function updateNavigationAndChrome() {
        document.documentElement.setAttribute('data-theme', state.theme);
        const btnNight = document.getElementById('btnThemeNight');
        const btnDay = document.getElementById('btnThemeDay');
        if (btnNight) {
          btnNight.style.background = state.theme === 'night' ? 'var(--accent)' : 'transparent';
          btnNight.style.color = state.theme === 'night' ? '#FFF' : 'var(--txt-2)';
        }
        if (btnDay) {
          btnDay.style.background = state.theme === 'day' ? 'var(--accent)' : 'transparent';
          btnDay.style.color = state.theme === 'day' ? '#FFF' : 'var(--txt-2)';
        }
        const mobTheme = document.getElementById('mobThemeLabel');
        if (mobTheme) mobTheme.textContent = state.theme === 'night' ? 'Light' : 'Dark';

        const deskMenu = document.getElementById('desktopNavMenu');
        if (deskMenu) {
          deskMenu.innerHTML = NAV_ITEMS.map(function(item) {
            const isAct = item.id === state.activeSurface;
            const badgeText = item.id === 'pod-room' ? fmtSec(state.pod.remainingSeconds) : item.badge;
            return '<button type="button" class="nav-item ' + (isAct ? 'active' : '') + '" onclick="window.flareApp.navigate(\\'' + item.id + '\\')">' +
              '<span class="nav-icon">' + item.svg + '</span>' +
              '<span>' + esc(item.label) + '</span>' +
              '<span class="nav-badge">' + esc(badgeText) + '</span>' +
            '</button>';
          }).join('');
        }

        const mobBar = document.getElementById('mobileNavBar');
        if (mobBar) {
          mobBar.innerHTML = NAV_ITEMS.slice(0, 6).map(function(item) {
            const isAct = item.id === state.activeSurface;
            return '<button type="button" class="mob-tab ' + (isAct ? 'active' : '') + '" onclick="window.flareApp.navigate(\\'' + item.id + '\\')">' +
              item.svg +
              '<span>' + esc(item.mobLabel) + '</span>' +
            '</button>';
          }).join('');
        }

        const ttlBadge = document.getElementById('rightPodTtlBadge');
        if (ttlBadge) {
          ttlBadge.textContent = fmtSec(state.pod.remainingSeconds) + (state.pod.quorumLocked ? ' (+15m)' : ' left');
        }
      }

      function drawHexRadarCanvas() {
        if (radarAnimFrame) {
          cancelAnimationFrame(radarAnimFrame);
          radarAnimFrame = null;
        }
        const canvas = document.getElementById('hexRadarCanvas');
        if (!canvas || state.activeSurface !== 'radar') return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        function renderTick() {
          if (state.activeSurface !== 'radar') return;
          radarPulsePhase = (radarPulsePhase + 0.022) % (Math.PI * 2);
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          const cx = w / 2;
          const cy = h / 2;
          const isDay = state.theme === 'day';

          // Soft radar distance rings
          [38, 76, 114].forEach(function(r) {
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.strokeStyle = isDay ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.08)';
            ctx.lineWidth = 1.2;
            ctx.stroke();
          });

          // Expanding live pulse wave
          const pulseRadius = 22 + ((radarPulsePhase / (Math.PI * 2)) * 102);
          ctx.beginPath();
          ctx.arc(cx, cy, pulseRadius, 0, Math.PI * 2);
          ctx.strokeStyle = state.radar.isCuriosityUnlocked ? 'rgba(16, 185, 129, 0.50)' : 'rgba(249, 90, 44, 0.55)';
          ctx.lineWidth = 2;
          ctx.stroke();

          // 7 H3 Neighborhood Cells with user avatar nodes
          const offsets = [
            [0, 0, 'YOU', '#F95A2C'],
            [0, -60, 'ML', '#EC4899'],
            [54, -30, 'LP', '#10B981'],
            [54, 30, 'UT', '#0EA5E9'],
            [0, 60, 'SV', '#8B5CF6'],
            [-54, 30, 'HC', '#F59E0B'],
            [-54, -30, 'AC', '#06B6D4'],
          ];

          offsets.forEach(function(item, idx) {
            const hx = cx + item[0];
            const hy = cy + item[1];
            const rad = 26;
            ctx.beginPath();
            for (let i = 0; i < 6; i++) {
              const ang = (Math.PI / 3) * i - Math.PI / 6;
              const px = hx + rad * Math.cos(ang);
              const py = hy + rad * Math.sin(ang);
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fillStyle = idx === 0
              ? 'rgba(249, 90, 44, 0.22)'
              : (isDay ? 'rgba(255, 255, 255, 0.85)' : 'rgba(18, 23, 35, 0.85)');
            ctx.fill();
            ctx.strokeStyle = idx === 0 ? '#F95A2C' : (isDay ? '#CBD5E1' : 'rgba(255,255,255,0.16)');
            ctx.lineWidth = idx === 0 ? 2 : 1.2;
            ctx.stroke();

            // Avatar circle inside hex
            ctx.beginPath();
            ctx.arc(hx, hy, 11, 0, Math.PI * 2);
            ctx.fillStyle = item[3];
            ctx.fill();

            ctx.fillStyle = '#FFFFFF';
            ctx.font = 'bold 8.5px Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(item[2], hx, hy);
          });

          radarAnimFrame = requestAnimationFrame(renderTick);
        }
        renderTick();
      }

      // ── SURFACE 1: EXPLORE RADAR & SOCIAL FEED ──
      function renderRadarSurface() {
        const r = state.radar;
        const avatarColors = [
          'linear-gradient(135deg,#F95A2C,#EC4899)',
          'linear-gradient(135deg,#8B5CF6,#0EA5E9)',
          'linear-gradient(135deg,#0284C7,#10B981)',
          'linear-gradient(135deg,#F59E0B,#EF4444)',
        ];
        const authors = [
          { name: 'Maya Lin & 3 others', handle: '@mayalin • Halcyon 4th St' },
          { name: 'South Congress Live Vortex', handle: '7 Dual-Lens Cameras Synced' },
          { name: 'UT Austin .edu Study Pod', handle: '@leo.utexas • Caffe Medici' },
        ];

        const feedCardsHtml = r.capsules.map(function(c, idx) {
          const auth = authors[idx] || { name: 'Patron Vance (You)', handle: '@patron.utexas • Just now' };
          const bgGrad = avatarColors[idx % avatarColors.length];
          const modalityBadge = c.modality === 'VOICE_WAVEFORM'
            ? 'Voice Note • 0:15'
            : (c.modality === 'DUAL_LIVE_LENS' ? 'Dual-Lens Live' : 'Live Thought');

          return '<article class="social-card">' +
            '<div class="card-top">' +
              '<div class="author-row">' +
                '<div class="avatar-ring ' + (c.campusOnly ? 'campus' : '') + '">' +
                  '<div class="avatar-circle" style="background:' + bgGrad + ';">' + esc(initials(auth.name)) + '</div>' +
                  '<span class="status-dot"></span>' +
                '</div>' +
                '<div>' +
                  '<div class="author-name">' +
                    esc(c.title) +
                    (c.campusOnly ? ' <span class="pill blue">.EDU Verified</span>' : '') +
                  '</div>' +
                  '<div class="author-meta">' + esc(auth.handle) + ' • ' + c.distanceMiles + ' mi away</div>' +
                '</div>' +
              '</div>' +
              '<span class="pill ' + (c.campusOnly ? 'blue' : 'accent') + '">' + esc(modalityBadge) + '</span>' +
            '</div>' +

            (r.isCuriosityUnlocked
              ? '<div style="font-size:15.5px;font-weight:500;line-height:1.55;margin-bottom:14px;">' +
                  esc(c.unlockedTopic) +
                '</div>' +
                '<div class="waveform-bar">' +
                  [12, 20, 15, 24, 18, 10, 22, 16, 25, 14, 19, 23, 11, 17, 21, 13, 24, 15, 19, 12, 22, 16, 14, 20].map(function(h) {
                    return '<span class="wave-stick" style="height:' + h + 'px;"></span>';
                  }).join('') +
                  '<span style="margin-left:auto;font-size:11.5px;font-weight:700;color:var(--txt-2);">' + c.participantCount + ' people in pod</span>' +
                '</div>'
              : '<div class="curiosity-blur-box" style="margin-bottom:14px;">' +
                  '<div class="curiosity-blur-text" style="font-size:15px;">' + esc(c.unlockedTopic) + '</div>' +
                  '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:8px;">' +
                    '<span style="font-size:12.5px;font-weight:600;color:var(--txt-2);">Mutual Curiosity Gate: Hold 3s or drop a Flare to reveal nearby thought</span>' +
                    '<button type="button" class="btn btn-brand btn-sm" onclick="window.flareApp.toggleCuriosityGate(true)">Unlock Now (3s)</button>' +
                  '</div>' +
                '</div>') +

            '<div style="display:flex;align-items:center;justify-content:space-between;padding-top:12px;border-top:1px solid var(--bdr-1);gap:10px;flex-wrap:wrap;">' +
              '<div style="display:flex;gap:8px;">' +
                '<button type="button" class="btn btn-brand btn-sm" onclick="window.flareApp.navigate(\\'pod-room\\')">' +
                  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle></svg>' +
                  'Join 45m Campfire (' + c.participantCount + '/6)' +
                '</button>' +
                '<button type="button" class="btn btn-sm" onclick="window.flareApp.navigate(\\'soundtrack-sync\\')">' +
                  'Music Sync' +
                '</button>' +
              '</div>' +
              '<span style="font-size:12px;color:var(--txt-3);font-weight:600;">Ephemeral • Auto-destructs in 44m</span>' +
            '</div>' +
          '</article>';
        }).join('');

        return (
          /* Composer Card (Instagram / Threads "What's happening nearby?" style) */
          '<div class="social-card">' +
            '<div style="display:flex;gap:12px;align-items:flex-start;">' +
              '<div class="avatar-ring">' +
                '<div class="avatar-circle" style="background:linear-gradient(135deg,#F95A2C,#9333EA);">PV</div>' +
              '</div>' +
              '<div style="flex:1;">' +
                '<textarea id="flareDropTopic" class="textarea-modern" placeholder="What are you up to right now in Austin? Drop a live Flare to unlock nearby pods..."></textarea>' +
                '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:12px;flex-wrap:wrap;">' +
                  '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                    '<select id="flareDropModality" class="select-modern" style="width:auto;padding:7px 12px;font-size:12.5px;">' +
                      '<option value="VOICE_WAVEFORM">15s Voice Pulse</option>' +
                      '<option value="DUAL_LIVE_LENS">Dual-Camera Live</option>' +
                      '<option value="LIVE_KEYSTROKE">Live Thought</option>' +
                    '</select>' +
                    '<select id="flareDropScope" class="select-modern" style="width:auto;padding:7px 12px;font-size:12.5px;">' +
                      '<option value="city">Everyone Nearby (0.5 mi)</option>' +
                      '<option value="campus">UT Austin .edu Ring Only</option>' +
                    '</select>' +
                  '</div>' +
                  '<button type="button" class="btn btn-brand" onclick="window.flareApp.submitFlareDrop()">' +
                    'Drop Live Flare' +
                  '</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +

          /* Live Spatial Radar Map Card */
          '<div class="social-card" style="padding:16px;">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;flex-wrap:wrap;gap:8px;">' +
              '<div>' +
                '<div style="font-family:var(--font-display);font-weight:800;font-size:16px;">Live Austin Neighborhood Radar</div>' +
                '<div style="font-size:12px;color:var(--txt-2);">120m Privacy-Fuzzed Hex Grid • Zero exact GPS pins exposed</div>' +
              '</div>' +
              '<div style="display:flex;gap:8px;">' +
                '<button type="button" class="btn btn-sm ' + (r.campusRingActive ? 'btn-blue' : '') + '" onclick="window.flareApp.toggleCampusRing()">' +
                  (r.campusRingActive ? '.edu Ring: ON' : 'Filter .edu Ring') +
                '</button>' +
                '<button type="button" class="btn btn-sm ' + (r.isCuriosityUnlocked ? 'btn-green' : 'btn-brand') + '" onclick="window.flareApp.toggleCuriosityGate(' + (!r.isCuriosityUnlocked) + ')">' +
                  (r.isCuriosityUnlocked ? 'Feed Unlocked' : 'Unlock Feed (3s)') +
                '</button>' +
              '</div>' +
            '</div>' +
            '<div class="radar-map-card">' +
              '<canvas id="hexRadarCanvas" width="540" height="230"></canvas>' +
            '</div>' +
          '</div>' +

          /* Nearby Feed Stream */
          feedCardsHtml
        );
      }

      // ── SURFACE 2: 45-MINUTE CAMPFIRE POD ROOM ──
      function renderPodSurface() {
        const p = state.pod;
        const avatarGrads = [
          'linear-gradient(135deg,#EC4899,#8B5CF6)',
          'linear-gradient(135deg,#10B981,#059669)',
          'linear-gradient(135deg,#6366F1,#A855F7)',
          'linear-gradient(135deg,#F95A2C,#FB923C)',
        ];

        const seatsHtml = p.participants.map(function(member, idx) {
          const isMe = member.displayName.indexOf('You') === 0;
          return '<div class="participant-tile ' + (member.isSpeaking ? 'speaking ' : '') + (member.isMutualSpark ? 'mutual' : '') + '">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">' +
              '<div style="display:flex;align-items:center;gap:12px;">' +
                '<div class="avatar-ring ' + (member.isSpeaking ? 'safe' : '') + '">' +
                  '<div class="avatar-circle" style="background:' + avatarGrads[idx % avatarGrads.length] + ';">' + esc(initials(member.displayName)) + '</div>' +
                  '<span class="status-dot"></span>' +
                '</div>' +
                '<div>' +
                  '<div style="font-weight:700;font-size:15px;">' + esc(member.displayName) + '</div>' +
                  '<div style="font-size:12px;color:var(--txt-2);">' + esc(member.archetype) + ' • Aura ' + member.trustAura + '</div>' +
                '</div>' +
              '</div>' +
              '<span class="pill ' + (member.isSpeaking ? 'green' : 'neutral') + '">' +
                (member.isSpeaking ? 'Speaking' : member.azimuthDeg + '° Spatial') +
              '</span>' +
            '</div>' +
            '<div style="display:flex;align-items:center;justify-content:space-between;padding-top:10px;border-top:1px solid var(--bdr-1);">' +
              '<span style="font-size:12px;font-weight:600;color:' + (member.isMutualSpark ? 'var(--accent)' : 'var(--txt-2)') + ';">' +
                (member.isMutualSpark ? 'Mutual Spark Unlocked!' : (member.myResonateCast ? 'Resonate Sent (Private)' : '360° Spatial Audio')) +
              '</span>' +
              (!isMe
                ? '<button type="button" class="btn btn-sm ' + (member.isMutualSpark ? 'btn-brand' : (member.myResonateCast ? 'btn-green' : '')) + '" onclick="window.flareApp.castResonate(\\'' + member.userId + '\\')">' +
                    '<svg width="14" height="14" viewBox="0 0 24 24" fill="' + (member.myResonateCast ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>' +
                    (member.isMutualSpark ? 'Sparked' : (member.myResonateCast ? 'Resonated' : 'Resonate')) +
                  '</button>'
                : '<span class="pill green">Host</span>') +
            '</div>' +
          '</div>';
        }).join('');

        const chatHtml = p.messages.map(function(m) {
          const isMine = m.senderName === 'Patron Vance' || m.senderName.indexOf('You') === 0;
          return '<div class="dm-bubble ' + (isMine ? 'mine' : '') + '">' +
            '<div style="font-size:11px;font-weight:700;opacity:0.8;margin-bottom:3px;">' +
              esc(m.senderName) + ' • ' + esc(m.sentAtLabel) +
            '</div>' +
            '<div>' + esc(m.text) + '</div>' +
          '</div>';
        }).join('');

        return (
          /* Cosmic Glitch Serendipity Banner */
          '<div class="social-card" style="background:linear-gradient(135deg, rgba(14,165,233,0.14), rgba(168,85,247,0.14));border-color:rgba(14,165,233,0.35);">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">' +
              '<div style="display:flex;align-items:center;gap:12px;">' +
                '<div class="avatar-circle" style="background:linear-gradient(135deg,#0EA5E9,#A855F7);">CG</div>' +
                '<div>' +
                  '<div style="font-family:var(--font-display);font-weight:800;font-size:15px;">Cosmic Glitch: You &amp; Maya crossed paths today!</div>' +
                  '<div style="font-size:12.5px;color:var(--txt-2);">You were both within 15ft at Caffe Medici Guadalupe at 9:14 AM before matching into this pod.</div>' +
                '</div>' +
              '</div>' +
              '<span class="pill blue">&lt;15ft Path Crossing</span>' +
            '</div>' +
          '</div>' +

          /* Main Campfire Audio & Chat Room */
          '<div class="social-card">' +
            '<div class="card-top">' +
              '<div>' +
                '<div class="author-name" style="font-size:18px;">4th St Espresso &amp; Product Architecture Pod</div>' +
                '<div class="author-meta">4 Humans Connected • Spatial Campfire Audio &amp; Ephemeral Chat</div>' +
              '</div>' +
              '<div style="display:flex;gap:8px;align-items:center;">' +
                '<span class="pill ' + (p.quorumLocked ? 'green' : 'accent') + '" style="font-size:13px;padding:6px 12px;">' +
                  fmtSec(p.remainingSeconds) + (p.quorumLocked ? ' (+15m Locked)' : ' remaining') +
                '</span>' +
                '<button type="button" class="btn ' + (p.quorumLocked ? 'btn-green' : 'btn-brand') + ' btn-sm" onclick="window.flareApp.triggerQuorumHold()">' +
                  (p.quorumLocked ? 'Quorum Extended (+15m)' : 'Hold Quorum Orb (+15m)') +
                '</button>' +
              '</div>' +
            '</div>' +

            '<div class="campfire-circle-grid">' + seatsHtml + '</div>' +

            '<div style="font-family:var(--font-display);font-weight:700;font-size:14px;margin-bottom:8px;">Campfire Live Chat</div>' +
            '<div class="dm-stream">' + chatHtml + '</div>' +
            '<div style="display:flex;gap:10px;">' +
              '<input id="podChatInput" type="text" class="input-modern" placeholder="Message your campfire pod..." onkeydown="if(event.key===\\'Enter\\')window.flareApp.sendPodMessage()" />' +
              '<button type="button" class="btn btn-brand" onclick="window.flareApp.sendPodMessage()">Send</button>' +
            '</div>' +
          '</div>'
        );
      }

      // ── SURFACE 3: SOUNDTRACK SYNCHRONICITY (MUSIC TWINS) ──
      function renderSoundtrackSurface() {
        const s = syncState;
        return '<div class="social-card">' +
          '<div class="card-top">' +
            '<div>' +
              '<div class="author-name" style="font-size:18px;">Soundtrack Synchronicity • Music Twins</div>' +
              '<div class="author-meta">Matches people across Austin listening to the exact same song within +-5.0 seconds</div>' +
            '</div>' +
            '<span class="pill ' + (s.isSynced ? 'green' : 'accent') + '">' +
              (s.isSynced ? 'Music Twin Matched (' + s.offsetDeltaSec.toFixed(1) + 's)' : 'Delta ' + s.offsetDeltaSec.toFixed(1) + 's') +
            '</span>' +
          '</div>' +

          /* Now Playing Card (Spotify / Apple Music Social Card aesthetic) */
          '<div style="padding:18px;border-radius:18px;background:linear-gradient(135deg, rgba(168,85,247,0.16), rgba(249,90,44,0.14));border:1px solid var(--bdr-2);margin-bottom:18px;display:flex;align-items:center;gap:16px;flex-wrap:wrap;">' +
            '<div style="width:68px;height:68px;border-radius:16px;background:var(--flare-gradient);display:flex;align-items:center;justify-content:center;color:#FFF;flex-shrink:0;">' +
              '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>' +
            '</div>' +
            '<div style="flex:1;min-width:200px;">' +
              '<span class="pill purple" style="margin-bottom:6px;">NOW PLAYING IN AUSTIN</span>' +
              '<div style="font-family:var(--font-display);font-weight:800;font-size:17px;">Khruangbin — Time (You and I)</div>' +
              '<div style="font-size:12.5px;color:var(--txt-2);">3 people within 0.6 miles are at the exact same chorus right now</div>' +
            '</div>' +
            '<button type="button" class="btn btn-brand" onclick="window.flareApp.navigate(\\'pod-room\\')">Join Music Twin Pod</button>' +
          '</div>' +

          '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-bottom:14px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;color:var(--txt-2);display:block;margin-bottom:6px;">Select Track</label>' +
              '<select id="syncMyIsrc" class="select-modern">' +
                '<option value="USRC17607839">Khruangbin — Time (You and I)</option>' +
                '<option value="GBUM71505078">Bicep — Glue</option>' +
                '<option value="USUM72214920">Fred again.. — Delilah</option>' +
              '</select>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;color:var(--txt-2);display:block;margin-bottom:6px;">Your Playback Timestamp (sec)</label>' +
              '<input id="syncMyOffset" type="number" step="0.5" class="input-modern" value="132.4" />' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;color:var(--txt-2);display:block;margin-bottom:6px;">Maya\\'s Timestamp (sec)</label>' +
              '<input id="syncPeerOffset" type="number" step="0.5" class="input-modern" value="134.2" />' +
            '</div>' +
          '</div>' +
          '<button type="button" class="btn btn-brand" style="width:100%;" onclick="window.flareApp.evaluateSoundtrack()">Check +-5.0s Music Twin Synchronicity</button>' +
        '</div>';
      }

      // ── SURFACE 4: 9:09 PM CULTURAL SHOWDOWN ──
      function renderShowdownSurface() {
        const sh = state.showdown;
        const pctA = Math.round(sh.split.ratioA * 100);
        const pctB = 100 - pctA;

        return '<div class="social-card">' +
          '<div class="card-top">' +
            '<div>' +
              '<span class="pill purple" style="margin-bottom:6px;">DAILY CITY-WIDE EVENT • 9:09 PM CST</span>' +
              '<div class="author-name" style="font-size:19px;">Tonight\\'s Austin Showdown Dilemma</div>' +
            '</div>' +
            '<span class="pill green">' + (sh.votesA + sh.votesB).toLocaleString() + ' Votes</span>' +
          '</div>' +

          '<div style="font-family:var(--font-display);font-size:18px;font-weight:700;line-height:1.45;margin:10px 0 18px;">' +
            '"If an AI could predict your most compatible lifelong weekend crew, would you want the introduction or prefer pure serendipity?"' +
          '</div>' +

          /* Interactive Viral Poll Buttons */
          '<div style="display:flex;flex-direction:column;gap:12px;margin-bottom:20px;">' +
            '<button type="button" class="btn" style="position:relative;overflow:hidden;justify-content:space-between;padding:16px 18px;border-radius:16px;border-color:' + (sh.myChoice === 'A' ? 'var(--accent)' : 'var(--bdr-2)') + ';" onclick="window.flareApp.voteShowdown(\\'A\\')">' +
              '<div style="position:absolute;left:0;top:0;bottom:0;width:' + pctA + '%;background:var(--accent-soft);z-index:0;"></div>' +
              '<span style="position:relative;z-index:1;font-weight:700;font-size:15px;">Option A: Make the introduction — life is short</span>' +
              '<span style="position:relative;z-index:1;font-family:var(--font-display);font-weight:800;font-size:16px;color:var(--accent);">' + pctA + '% (' + sh.votesA.toLocaleString() + ')</span>' +
            '</button>' +

            '<button type="button" class="btn" style="position:relative;overflow:hidden;justify-content:space-between;padding:16px 18px;border-radius:16px;border-color:' + (sh.myChoice === 'B' ? 'var(--blue)' : 'var(--bdr-2)') + ';" onclick="window.flareApp.voteShowdown(\\'B\\')">' +
              '<div style="position:absolute;left:0;top:0;bottom:0;width:' + pctB + '%;background:var(--blue-soft);z-index:0;"></div>' +
              '<span style="position:relative;z-index:1;font-weight:700;font-size:15px;">Option B: Keep it pure chance &amp; serendipity</span>' +
              '<span style="position:relative;z-index:1;font-family:var(--font-display);font-weight:800;font-size:16px;color:var(--blue);">' + pctB + '% (' + sh.votesB.toLocaleString() + ')</span>' +
            '</button>' +
          '</div>' +

          /* 60-Second Instant Friend Invite Pass */
          '<div style="padding:16px;border-radius:16px;background:var(--bg-input);border:1px solid var(--bdr-1);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">' +
            '<div>' +
              '<div style="font-weight:700;font-size:14px;">60-Second App Clip Friend Pass</div>' +
              '<div style="font-size:12px;color:var(--txt-2);">' +
                (sh.activePodPass
                  ? 'Pass Active (' + esc(sh.activePodPass.passId) + ') • Status: ' + (sh.activePodPassRedeemed ? 'Redeemed (Single-Use Locked)' : 'Ready to Share (60s TTL)')
                  : 'Bring a friend directly into your 9:09 debate pod with a single-use 60s link.') +
              '</div>' +
            '</div>' +
            '<div style="display:flex;gap:8px;">' +
              '<button type="button" class="btn btn-brand btn-sm" onclick="window.flareApp.mintPodPass()">Create 60s Invite Link</button>' +
              (sh.activePodPass ? '<button type="button" class="btn btn-green btn-sm" onclick="window.flareApp.redeemPodPass()">Test Redeem</button>' : '') +
            '</div>' +
          '</div>' +
        '</div>';
      }

      // ── SURFACE 5: CONSTELLATION MEMORY VAULT ──
      function renderVaultSurface() {
        const v = state.vault;
        const cardsHtml = v.capsules.map(function(c, idx) {
          const isOpened = lastDecryptedMemory && lastDecryptedMemory.memoryId === c.memoryId;
          const grads = ['linear-gradient(135deg,#EC4899,#8B5CF6)', 'linear-gradient(135deg,#10B981,#0EA5E9)'];
          return '<div class="social-card">' +
            '<div class="card-top">' +
              '<div class="author-row">' +
                '<div class="avatar-ring">' +
                  '<div class="avatar-circle" style="background:' + grads[idx % grads.length] + ';">' + esc(initials(c.peerDisplayName)) + '</div>' +
                '</div>' +
                '<div>' +
                  '<div class="author-name">Met with ' + esc(c.peerDisplayName) + '</div>' +
                  '<div class="author-meta">' + esc(c.venueName) + ' • ' + esc(c.createdLabel) + '</div>' +
                '</div>' +
              '</div>' +
              '<span class="pill ' + (c.isShredded ? 'accent' : 'green') + '">' + (c.isShredded ? 'Shredded' : 'Encrypted E2EE') + '</span>' +
            '</div>' +

            (isOpened
              ? '<div style="padding:14px;border-radius:14px;background:var(--green-soft);border:1px solid rgba(16,185,129,0.35);font-size:14.5px;margin-bottom:12px;">' +
                  esc(lastDecryptedMemory.decryptedText) +
                '</div>'
              : '<div style="padding:12px;border-radius:12px;background:var(--bg-input);font-family:var(--font-mono);font-size:11.5px;color:var(--txt-2);margin-bottom:12px;">' +
                  (c.isShredded ? '0x0000000000000000 (Keys Permanently Destroyed)' : 'AES-256-GCM Sealed Memory • Tap Unlock to view private note') +
                '</div>') +

            '<button type="button" class="btn ' + (c.isShredded ? 'btn-danger' : 'btn-blue') + ' btn-sm" onclick="window.flareApp.openVaultCapsule(\\'' + c.memoryId + '\\')">' +
              (c.isShredded ? 'Verify Unrecoverable Shred' : 'Unlock Memory Note') +
            '</button>' +
          '</div>';
        }).join('');

        return (
          '<div class="social-card">' +
            '<div class="card-top">' +
              '<div>' +
                '<div class="author-name" style="font-size:18px;">Private Constellation Memory Vault</div>' +
                '<div class="author-meta">Only you and the people you met in real life can unlock these moments. Zero public follower counts.</div>' +
              '</div>' +
              '<button type="button" class="btn btn-danger btn-sm" onclick="window.flareApp.shredVault()">1-Click Crypto-Shred All</button>' +
            '</div>' +
            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">' +
              '<input id="vaultPeerName" class="input-modern" placeholder="Friend met (e.g. Maya Lin)" value="Maya Lin" />' +
              '<input id="vaultVenueName" class="input-modern" placeholder="Cafe or spot" value="Halcyon Coffee 4th St" />' +
            '</div>' +
            '<div style="display:flex;gap:10px;">' +
              '<input id="vaultReflection" class="input-modern" placeholder="Write a private memory note..." value="Late espresso &amp; systems design sketch on a napkin." />' +
              '<button type="button" class="btn btn-brand" onclick="window.flareApp.sealVaultCapsule()">Save Memory</button>' +
            '</div>' +
          '</div>' +
          cardsHtml
        );
      }

      // ── SURFACE 6: CONCENTRIC ORBITS, OPEN DOOR & CALLKIT ALIBI ──
      function renderOrbitsSurface() {
        const o = state.orbits;
        const peersHtml = o.peers.map(function(p, idx) {
          const grads = [
            'linear-gradient(135deg,#EC4899,#8B5CF6)',
            'linear-gradient(135deg,#10B981,#059669)',
            'linear-gradient(135deg,#0EA5E9,#6366F1)',
          ];
          return '<div class="social-card">' +
            '<div class="card-top">' +
              '<div class="author-row">' +
                '<div class="avatar-ring ' + (p.tier === 'INNER' ? '' : 'campus') + '">' +
                  '<div class="avatar-circle" style="background:' + grads[idx % grads.length] + ';">' + esc(initials(p.displayName)) + '</div>' +
                  '<span class="status-dot"></span>' +
                '</div>' +
                '<div>' +
                  '<div class="author-name">' + esc(p.displayName) + '</div>' +
                  '<div class="author-meta">' + esc(p.statusBeacon) + ' • Met ' + p.verifiedCollisions + 'x IRL</div>' +
                '</div>' +
              '</div>' +
              '<span class="pill ' + (p.tier === 'INNER' ? 'accent' : 'blue') + '">' + esc(p.tier) + ' ORBIT</span>' +
            '</div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
              '<button type="button" class="btn btn-brand btn-sm" onclick="window.flareApp.armOpenDoor(\\'' + p.peerId + '\\')">' +
                'Signal Open Door (Meet Halfway)' +
              '</button>' +
              (p.tier !== 'INNER'
                ? '<button type="button" class="btn btn-sm ' + (p.nominatedForInner ? 'btn-green' : '') + '" onclick="window.flareApp.nominateOrbit(\\'' + p.peerId + '\\')">' +
                    (p.nominatedForInner ? 'Inner Invite Sent (Double-Blind)' : 'Add to Inner 15 Orbit') +
                  '</button>'
                : '<span class="pill green">In Your Inner 15</span>') +
            '</div>' +
          '</div>';
        }).join('');

        return (
          /* Open Door Fair Midpoint Result Card */
          (o.activeOpenDoorBeacon
            ? '<div class="social-card" style="border-color:var(--green);background:var(--green-soft);">' +
                '<div class="card-top" style="margin-bottom:6px;">' +
                  '<div class="author-name">Fair Halfway Spot Unlocked with ' + esc(o.activeOpenDoorBeacon.peerName) + '</div>' +
                  '<span class="pill green">' + o.activeOpenDoorBeacon.myTravelMinutes + ' min walk for you</span>' +
                '</div>' +
                '<div style="font-size:14px;font-weight:600;">' + esc(o.activeOpenDoorBeacon.midpointVenueName) + ' — ' + esc(o.activeOpenDoorBeacon.midpointAddress) + '</div>' +
                '<div style="font-size:12.5px;color:var(--txt-2);margin-top:4px;">Partner Perk: ' + esc(o.activeOpenDoorBeacon.midpointPerk) + '</div>' +
              '</div>'
            : '') +

          /* Guardian Alibi Call Rescue Card */
          '<div class="social-card">' +
            '<div class="card-top">' +
              '<div>' +
                '<div class="author-name" style="font-size:17px;">Guardian Safety • 1-Tap Alibi Rescue Call</div>' +
                '<div class="author-meta">Need an excuse to leave an awkward meetup? Trigger a realistic incoming phone call on your screen.</div>' +
              '</div>' +
              '<span class="pill accent">Instant Audio</span>' +
            '</div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
              '<button type="button" class="btn btn-brand btn-sm" onclick="window.flareApp.triggerAlibi(\\'MOM\\')">Incoming Call: Mom</button>' +
              '<button type="button" class="btn btn-blue btn-sm" onclick="window.flareApp.triggerAlibi(\\'ROOMMATE\\')">Incoming Call: Roommate</button>' +
              '<button type="button" class="btn btn-sm" onclick="window.flareApp.triggerAlibi(\\'TEAM_LEAD\\')">Incoming Call: Work Lead</button>' +
            '</div>' +
            (o.activeAlibiCall
              ? '<div style="margin-top:14px;padding:16px;border-radius:16px;background:#0F172A;color:#FFFFFF;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">' +
                  '<div>' +
                    '<div style="font-size:11px;color:#38BDF8;font-weight:700;">INCOMING CALLKIT AUDIO</div>' +
                    '<div style="font-size:18px;font-weight:800;">' + esc(o.activeAlibiCall.callerLabel) + '</div>' +
                    '<div style="font-size:13px;opacity:0.85;margin-top:4px;">"' + esc(o.activeAlibiCall.openingLine) + '"</div>' +
                  '</div>' +
                  '<span class="pill green">Connected</span>' +
                '</div>'
              : '') +
          '</div>' +

          peersHtml
        );
      }

      // ── SURFACE 7: B2B PARTNER CAFES & SAFE HAVENS ──
      function renderPartnerSurface() {
        const pp = state.partnerPortal;
        const venueCards = pp.venues.map(function(v) {
          const isOwned = v.ownerUserId === partnerCallerMode;
          return '<div class="social-card">' +
            '<div class="card-top">' +
              '<div>' +
                '<div class="author-name" style="font-size:17px;">' + esc(v.venueName) + '</div>' +
                '<div class="author-meta">' + esc(v.metroCode) + ' • ' + v.totalCheckins + ' Verified Group Check-Ins • ' + v.fraudBlockedCount + ' Bot Scans Blocked</div>' +
              '</div>' +
              '<span class="pill ' + (isOwned ? 'green' : 'neutral') + '">' + (isOwned ? 'Your Cafe' : 'Other Owner') + '</span>' +
            '</div>' +

            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px;">' +
              '<div style="padding:12px;border-radius:14px;background:var(--bg-input);">' +
                '<div style="font-size:11.5px;color:var(--txt-2);">CPA Bid per Verified Arrival</div>' +
                '<div style="font-family:var(--font-display);font-size:20px;font-weight:800;color:var(--accent);">$' + (v.cpaBidCents / 100).toFixed(2) + '</div>' +
              '</div>' +
              '<div style="padding:12px;border-radius:14px;background:var(--bg-input);">' +
                '<div style="font-size:11.5px;color:var(--txt-2);">Daily Budget Pacing</div>' +
                '<div style="font-family:var(--font-display);font-size:18px;font-weight:800;">$' + (v.dailySpentCents / 100).toFixed(2) + ' / $' + (v.dailyBudgetCents / 100).toFixed(2) + '</div>' +
              '</div>' +
            '</div>' +

            '<div style="display:flex;gap:8px;margin-bottom:10px;">' +
              '<input id="bidInput_' + v.venueId + '" type="number" min="300" max="1000" step="50" class="input-modern" value="' + v.cpaBidCents + '" />' +
              '<button type="button" class="btn btn-brand" onclick="window.flareApp.updatePartnerBid(\\'' + v.venueId + '\\')">Update CPA (cents)</button>' +
            '</div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
              '<button type="button" class="btn btn-green btn-sm" style="flex:1;" onclick="window.flareApp.simulateCheckin(\\'' + v.venueId + '\\', 1800)">Simulate Real Table QR Scan (1.8s)</button>' +
              '<button type="button" class="btn btn-danger btn-sm" style="flex:1;" onclick="window.flareApp.simulateCheckin(\\'' + v.venueId + '\\', 120)">Simulate Spoofed Bot Scan (120ms)</button>' +
            '</div>' +
          '</div>';
        }).join('');

        return (
          '<div class="social-card">' +
            '<div class="card-top" style="margin-bottom:0;">' +
              '<div>' +
                '<div class="author-name" style="font-size:18px;">Partner Cafe &amp; Safe-Haven Exchange</div>' +
                '<div class="author-meta">Zero behavioral ads. Local cafes sponsor table perks and pay only when a pod arrives in person.</div>' +
              '</div>' +
              '<select id="partnerCallerSelect" class="select-modern" style="width:auto;" onchange="window.flareApp.setPartnerCaller(this.value)">' +
                '<option value="usr_patron_01" ' + (partnerCallerMode === 'usr_patron_01' ? 'selected' : '') + '>Owner: Patron Vance</option>' +
                '<option value="usr_intruder_99" ' + (partnerCallerMode === 'usr_intruder_99' ? 'selected' : '') + '>Test Unauthorized User</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          venueCards
        );
      }

      function renderActiveSurface() {
        const mount = document.getElementById('activeSurfaceMount');
        if (!mount) return;
        const s = state.activeSurface;
        if (s === 'radar') {
          mount.innerHTML = renderRadarSurface();
          drawHexRadarCanvas();
        } else if (s === 'pod-room') {
          mount.innerHTML = renderPodSurface();
        } else if (s === 'soundtrack-sync') {
          mount.innerHTML = renderSoundtrackSurface();
        } else if (s === 'showdown') {
          mount.innerHTML = renderShowdownSurface();
        } else if (s === 'constellation') {
          mount.innerHTML = renderVaultSurface();
        } else if (s === 'orbits') {
          mount.innerHTML = renderOrbitsSurface();
        } else if (s === 'partner-portal') {
          mount.innerHTML = renderPartnerSurface();
        }
      }

      function renderAll() {
        updateNavigationAndChrome();
        renderActiveSurface();
      }

      window.flareApp = {
        hideToast: hideToast,
        setTheme: async function(mode) {
          try {
            await apiPost('/api/theme/set', { mode: mode });
            await refreshState('Switched to ' + (mode === 'night' ? 'Dark Mode' : 'Light Mode'));
          } catch (e) { showToast(e.message); }
        },
        toggleTheme: async function() {
          try {
            await apiPost('/api/theme/toggle', {});
            await refreshState();
          } catch (e) { showToast(e.message); }
        },
        navigate: async function(surfaceId) {
          try {
            await apiPost('/api/navigate', { surfaceId: surfaceId });
            await refreshState();
          } catch (e) { showToast(e.message); }
        },
        toggleCampusRing: async function() {
          try {
            const r = await apiPost('/api/radar/campus-ring', {});
            await refreshState(r.campusRingActive ? 'Filtered to UT Austin .edu Campus Ring' : 'Showing all Austin nearby pods');
          } catch (e) { showToast(e.message); }
        },
        toggleCuriosityGate: async function(unlocked) {
          try {
            await apiPost('/api/radar/curiosity-gate', { unlocked: unlocked });
            await refreshState(unlocked ? 'Mutual Curiosity Gate unlocked!' : 'Feed masked');
          } catch (e) { showToast(e.message); }
        },
        submitFlareDrop: async function() {
          try {
            const topicEl = document.getElementById('flareDropTopic');
            const modEl = document.getElementById('flareDropModality');
            const scopeEl = document.getElementById('flareDropScope');
            await apiPost('/api/radar/drop-flare', {
              topicText: topicEl ? topicEl.value : '',
              modality: modEl ? modEl.value : 'VOICE_WAVEFORM',
              campusOnly: scopeEl ? scopeEl.value === 'campus' : false,
            });
            await refreshState('Your live Flare is now pulsing on the radar!');
          } catch (e) { showToast(e.message); }
        },
        triggerQuorumHold: async function() {
          try {
            await apiPost('/api/pod/quorum-hold', {});
            await refreshState('Campfire Pod extended by +15:00 minutes!');
          } catch (e) { showToast(e.message); }
        },
        sendPodMessage: async function() {
          try {
            const el = document.getElementById('podChatInput');
            await apiPost('/api/pod/message', { text: el ? el.value : '' });
            await refreshState();
          } catch (e) { showToast(e.message); }
        },
        castResonate: async function(targetUserId) {
          try {
            const r = await apiPost('/api/pod/resonate', { targetUserId: targetUserId });
            await refreshState(
              r.isMutualSpark
                ? 'Mutual Spark! You and Maya both resonated.'
                : 'Resonate sent privately (Double-Blind).'
            );
          } catch (e) { showToast(e.message); }
        },
        evaluateSoundtrack: async function() {
          try {
            const isrc = (document.getElementById('syncMyIsrc') || {}).value || 'USRC17607839';
            const myOffsetSec = Number((document.getElementById('syncMyOffset') || {}).value || 132.4);
            const peerOffsetSec = Number((document.getElementById('syncPeerOffset') || {}).value || 134.2);
            syncState = await apiPost('/api/sync/evaluate', {
              myIsrc: isrc,
              myOffsetSec: myOffsetSec,
              peerIsrc: isrc,
              peerOffsetSec: peerOffsetSec,
            });
            renderActiveSurface();
            showToast(syncState.isSynced ? 'Music Twin matched within +-5 seconds!' : 'Outside +-5s sync window');
          } catch (e) { showToast(e.message); }
        },
        voteShowdown: async function(choice) {
          try {
            await apiPost('/api/showdown/vote', { choice: choice });
            await refreshState('Voted Option ' + choice + ' in tonight\\'s 9:09 Showdown!');
          } catch (e) { showToast(e.message); }
        },
        mintPodPass: async function() {
          try {
            await apiPost('/api/showdown/pod-pass/mint', {});
            await refreshState('60-second instant friend invite link created!');
          } catch (e) { showToast(e.message); }
        },
        redeemPodPass: async function() {
          try {
            const r = await apiPost('/api/showdown/pod-pass/redeem', {});
            await refreshState(r.isValid ? 'Invite pass redeemed!' : ('Blocked: ' + (r.reason || 'Already used')));
          } catch (e) { showToast(e.message); }
        },
        sealVaultCapsule: async function() {
          try {
            await apiPost('/api/vault/seal', {
              peerDisplayName: (document.getElementById('vaultPeerName') || {}).value || 'Maya Lin',
              venueName: (document.getElementById('vaultVenueName') || {}).value || 'Halcyon Coffee',
              memoryKind: 'pod_communion',
              reflectionsText: (document.getElementById('vaultReflection') || {}).value || 'Great meetup!',
            });
            await refreshState('Encrypted memory saved to your vault!');
          } catch (e) { showToast(e.message); }
        },
        openVaultCapsule: async function(memoryId) {
          try {
            lastDecryptedMemory = await apiPost('/api/vault/open', { memoryId: memoryId });
            renderActiveSurface();
            showToast('Memory note unlocked!');
          } catch (e) { showToast(e.message); }
        },
        shredVault: async function() {
          try {
            lastDecryptedMemory = null;
            await apiPost('/api/vault/shred', {});
            await refreshState('All encryption keys permanently shredded.');
          } catch (e) { showToast(e.message); }
        },
        nominateOrbit: async function(peerId) {
          try {
            const r = await apiPost('/api/orbits/nominate', { peerId: peerId });
            await refreshState(r.tier === 'INNER' ? ('Mutual Inner Orbit match with ' + r.displayName + '!') : 'Inner Orbit invite saved privately.');
          } catch (e) { showToast(e.message); }
        },
        armOpenDoor: async function(peerId) {
          try {
            await apiPost('/api/orbits/open-door', { peerId: peerId, intent: 'Coffee / Walk (Next 45m)' });
            await refreshState('Halfway Safe-Haven cafe calculated!');
          } catch (e) { showToast(e.message); }
        },
        triggerAlibi: async function(persona) {
          try {
            await apiPost('/api/orbits/alibi', { persona: persona });
            await refreshState('Incoming Alibi Rescue Call triggered!');
          } catch (e) { showToast(e.message); }
        },
        setPartnerCaller: function(callerId) {
          partnerCallerMode = callerId;
          renderActiveSurface();
        },
        updatePartnerBid: async function(venueId) {
          try {
            const bidCents = Number((document.getElementById('bidInput_' + venueId) || {}).value || 650);
            await apiPost('/api/partner/bid', {
              venueId: venueId,
              bidCents: bidCents,
              callerUserId: partnerCallerMode,
            });
            await refreshState('Cafe CPA bid updated to $' + (bidCents / 100).toFixed(2));
          } catch (e) { showToast(e.message); }
        },
        simulateCheckin: async function(venueId, timeDeltaMs) {
          try {
            lastPartnerSimResult = await apiPost('/api/partner/checkin', {
              venueId: venueId,
              timeDeltaMs: timeDeltaMs,
            });
            await refreshState(
              lastPartnerSimResult.isDualAttested
                ? 'Verified table check-in! Cafe billed $' + (lastPartnerSimResult.cpaChargedCents / 100).toFixed(2)
                : 'Bot scan blocked (<500ms)! $0.00 charged.'
            );
          } catch (e) { showToast(e.message); }
        },
      };

      renderAll();
    })();
  </script>
</body>
</html>`;
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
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

export function createFlareWebServer(initialTheme: ThemeMode = 'night'): {
  readonly server: Server;
  readonly router: FlareWebRouter;
} {
  const router = new FlareWebRouter(initialTheme);
  router.setSession({
    userId: 'usr_patron_01',
    displayName: 'Patron Vance',
    isVerifiedAdult: true,
    campusDomain: 'utexas.edu',
    trustAura: 92,
    token: 'web_session_active',
    tier: 'PLUS',
  });

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = (req.url ?? '/').split('?')[0];

    try {
      if (req.method === 'GET' && url === '/healthz') {
        sendJson(res, 200, {
          status: 'ok',
          service: 'flare-web',
          activeSurface: router.getActiveSurface(),
          theme: router.getTheme(),
        });
        return;
      }

      if (req.method === 'GET' && url === '/api/state') {
        const snapshot = router.getFullInteractiveSnapshot();
        sendJson(res, 200, {
          ...snapshot,
          venues: router.listPartnerVenues(),
        });
        return;
      }

      if (req.method === 'POST' && url === '/api/theme/toggle') {
        const nextMode = router.toggleTheme();
        sendJson(res, 200, {
          theme: nextMode,
          accessibility: router.verifyThemeAccessibility(),
        });
        return;
      }

      if (req.method === 'POST' && url === '/api/theme/set') {
        const body = await readJsonBody(req);
        const mode: ThemeMode = body['mode'] === 'day' ? 'day' : 'night';
        router.setTheme(mode);
        sendJson(res, 200, {
          theme: router.getTheme(),
          accessibility: router.verifyThemeAccessibility(),
        });
        return;
      }

      if (req.method === 'POST' && url === '/api/navigate') {
        const body = await readJsonBody(req);
        const surfaceId = String(body['surfaceId'] ?? 'radar') as ConsumerSurfaceId;
        router.navigate(surfaceId);
        sendJson(res, 200, { activeSurface: router.getActiveSurface() });
        return;
      }

      if (req.method === 'POST' && url === '/api/radar/campus-ring') {
        const campusRingActive = router.toggleCampusRing();
        sendJson(res, 200, {
          campusRingActive,
          capsules: router.getVisibleRadarCapsules(),
        });
        return;
      }

      if (req.method === 'POST' && url === '/api/radar/curiosity-gate') {
        const body = await readJsonBody(req);
        const unlocked = Boolean(body['unlocked']);
        router.setCuriosityGateUnlocked(unlocked);
        sendJson(res, 200, { isCuriosityUnlocked: unlocked });
        return;
      }

      if (req.method === 'POST' && url === '/api/radar/drop-flare') {
        const body = await readJsonBody(req);
        const topicText = String(body['topicText'] ?? '');
        const modalityRaw = String(body['modality'] ?? 'VOICE_WAVEFORM');
        const modality =
          modalityRaw === 'DUAL_LIVE_LENS' || modalityRaw === 'LIVE_KEYSTROKE'
            ? modalityRaw
            : 'VOICE_WAVEFORM';
        const campusOnly = Boolean(body['campusOnly']);
        const capsule = router.emitLiveFlareDrop({ topicText, modality, campusOnly });
        sendJson(res, 200, { capsule, isCuriosityUnlocked: true });
        return;
      }

      if (req.method === 'POST' && url === '/api/pod/quorum-hold') {
        const result = router.triggerQuorumResonanceLock();
        sendJson(res, 200, result);
        return;
      }

      if (req.method === 'POST' && url === '/api/pod/message') {
        const body = await readJsonBody(req);
        const message = router.appendPodChatMessage(String(body['text'] ?? ''));
        sendJson(res, 200, { message });
        return;
      }

      if (req.method === 'POST' && url === '/api/pod/resonate') {
        const body = await readJsonBody(req);
        const targetUserId = String(body['targetUserId'] ?? '');
        const voterId = router.getSession()?.userId ?? 'usr_patron_01';
        const outcome = router.castDoubleBlindResonate('pod_atx_rainey_01', voterId, targetUserId);
        sendJson(res, 200, outcome);
        return;
      }

      if (req.method === 'POST' && url === '/api/sync/evaluate') {
        const body = await readJsonBody(req);
        const myIsrc = String(body['myIsrc'] ?? 'USRC17607839');
        const myOffsetSec = Number(body['myOffsetSec'] ?? 132.4);
        const peerIsrc = String(body['peerIsrc'] ?? myIsrc);
        const peerOffsetSec = Number(body['peerOffsetSec'] ?? 134.2);
        const evaluation = router.checkSoundtrackTwin(myIsrc, myOffsetSec, peerIsrc, peerOffsetSec);
        sendJson(res, 200, evaluation);
        return;
      }

      if (req.method === 'POST' && url === '/api/showdown/vote') {
        const body = await readJsonBody(req);
        const choice: 'A' | 'B' = body['choice'] === 'B' ? 'B' : 'A';
        const result = router.submitShowdownVote(choice);
        sendJson(res, 200, result);
        return;
      }

      if (req.method === 'POST' && url === '/api/showdown/pod-pass/mint') {
        const pass = router.mintEphemeralShowdownPass();
        sendJson(res, 200, pass);
        return;
      }

      if (req.method === 'POST' && url === '/api/showdown/pod-pass/redeem') {
        const body = await readJsonBody(req);
        const token = typeof body['passToken'] === 'string' ? body['passToken'] : undefined;
        const result = router.redeemActiveShowdownPass(token);
        sendJson(res, 200, result);
        return;
      }

      if (req.method === 'POST' && url === '/api/vault/seal') {
        const body = await readJsonBody(req);
        const kindRaw = String(body['memoryKind'] ?? 'pod_communion');
        const memoryKind: ConstellationMemoryPayload['memoryKind'] =
          kindRaw === 'safe_haven_meetup' || kindRaw === 'soundtrack_sync' || kindRaw === 'cosmic_glitch'
            ? kindRaw
            : 'pod_communion';
        const capsule = router.createInteractiveVaultCapsule({
          peerDisplayName: String(body['peerDisplayName'] ?? 'Maya Lin'),
          venueName: String(body['venueName'] ?? 'Halcyon Coffee & Lounge (4th St)'),
          memoryKind,
          reflectionsText: String(body['reflectionsText'] ?? 'Verified IRL Campfire Pod'),
        });
        sendJson(res, 200, capsule);
        return;
      }

      if (req.method === 'POST' && url === '/api/vault/open') {
        const body = await readJsonBody(req);
        const opened = router.decryptInteractiveVaultCapsule(String(body['memoryId'] ?? ''));
        sendJson(res, 200, opened);
        return;
      }

      if (req.method === 'POST' && url === '/api/vault/shred') {
        const shredded = router.executeInteractiveVaultCryptoShred();
        sendJson(res, 200, shredded);
        return;
      }

      if (req.method === 'POST' && url === '/api/orbits/nominate') {
        const body = await readJsonBody(req);
        const peer = router.nominateOrbitPeerForInner(String(body['peerId'] ?? ''));
        sendJson(res, 200, peer);
        return;
      }

      if (req.method === 'POST' && url === '/api/orbits/open-door') {
        const body = await readJsonBody(req);
        const peerId = String(body['peerId'] ?? 'usr_maya_01');
        const intent = String(body['intent'] ?? 'Coffee / Walk (Next 45m)');
        const result = router.armInteractiveOpenDoorWithMidpoint(peerId, intent);
        sendJson(res, 200, result);
        return;
      }

      if (req.method === 'POST' && url === '/api/orbits/alibi') {
        const body = await readJsonBody(req);
        const rawPersona = String(body['persona'] ?? 'ROOMMATE');
        const persona: 'MOM' | 'ROOMMATE' | 'TEAM_LEAD' =
          rawPersona === 'MOM' || rawPersona === 'TEAM_LEAD' ? rawPersona : 'ROOMMATE';
        const call = router.triggerInteractiveAlibiCall(persona);
        sendJson(res, 200, call);
        return;
      }

      if (req.method === 'POST' && url === '/api/partner/bid') {
        const body = await readJsonBody(req);
        const venueId = String(body['venueId'] ?? 'venue_alibi_atx');
        const bidCents = Number(body['bidCents'] ?? 650);
        const callerUserId =
          typeof body['callerUserId'] === 'string' ? body['callerUserId'] : undefined;
        const updated = router.updateVenueBid(venueId, bidCents, callerUserId);
        sendJson(res, 200, updated);
        return;
      }

      if (req.method === 'POST' && url === '/api/partner/checkin') {
        const body = await readJsonBody(req);
        const venueId = String(body['venueId'] ?? 'venue_alibi_atx');
        const timeDeltaMs = Number(body['timeDeltaMs'] ?? 1800);
        const result = router.simulateDualAttestedCheckin(venueId, timeDeltaMs);
        sendJson(res, 200, result);
        return;
      }

      if (req.method === 'GET' && url === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(renderWebDashboardHtml(router));
        return;
      }

      sendJson(res, 404, { error: 'NOT_FOUND' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'INTERNAL_ERROR';
      const status = message.includes('FORBIDDEN_TENANT_ACCESS') ? 403 : 400;
      sendJson(res, status, { error: message });
    }
  });

  return { server, router };
}

const isDirectMain =
  process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();

if (isDirectMain) {
  const port = Number(process.env['WEB_APP_PORT'] ?? process.env['PORT'] ?? 3000);
  const { server } = createFlareWebServer('night');
  server.listen(port, '0.0.0.0', () => {
    console.log(`[FLARE-WEB] Consumer Web & B2B Portal listening on :${port}`);
  });
}
