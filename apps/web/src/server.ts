/**
 * FLARE Flagship Consumer Web & B2B Partner Portal Live HTTP Server (:3000)
 *
 * Ultra-Clean Standard Social Media UI (Instagram / Threads / Airbnb Design Standard):
 * - Zero badge clutter, zero technical jargon on consumer cards, zero broken text wrapping
 * - Rich SVG illustrated portrait avatars (no ugly "ML", "Y(", "CG" text circles)
 * - Clean left navigation rail (icon + label only), breathable center feed, and clean right social sidebar
 * - Full desktop, tablet, and mobile (<860px bottom glass tab bar) responsiveness
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import type { ThemeMode } from '@flare/ui-tokens';
import type { ConstellationMemoryPayload } from '@flare/shared';
import { WebPostgresPersistence } from './db-sync.js';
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
  <title>Flare</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet" />
  <style>
    :root {
      ${cssVarsInline}
      --font-sans: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      --font-display: 'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
    }

    html[data-theme="day"] {
      --bg-page: #FAFAFA;
      --bg-card: #FFFFFF;
      --bg-subtle: #F4F4F5;
      --bg-hover: #F1F5F9;
      --bg-glass: rgba(255, 255, 255, 0.90);
      --text-main: #0F172A;
      --text-sub: #64748B;
      --text-muted: #94A3B8;
      --border: #E4E4E7;
      --border-strong: #D4D4D8;
      --brand: #F95A2C;
      --brand-hover: #E04819;
      --brand-tint: #FFF3EE;
      --green: #10B981;
      --green-tint: #ECFDF5;
      --blue: #0284C7;
      --blue-tint: #F0F9FF;
      --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.04);
      --shadow-md: 0 4px 16px rgba(15, 23, 42, 0.04);
    }

    html[data-theme="night"] {
      --bg-page: #090A0F;
      --bg-card: #12141C;
      --bg-subtle: #1A1D28;
      --bg-hover: #202432;
      --bg-glass: rgba(18, 20, 28, 0.88);
      --text-main: #F8FAFC;
      --text-sub: #94A3B8;
      --text-muted: #64748B;
      --border: #232736;
      --border-strong: #31374B;
      --brand: #F95A2C;
      --brand-hover: #FF6B40;
      --brand-tint: rgba(249, 90, 44, 0.14);
      --green: #10B981;
      --green-tint: rgba(16, 185, 129, 0.14);
      --blue: #38BDF8;
      --blue-tint: rgba(56, 189, 248, 0.14);
      --shadow-sm: 0 1px 3px rgba(0, 0, 0, 0.3);
      --shadow-md: 0 8px 24px rgba(0, 0, 0, 0.35);
    }

    * {
      box-sizing: border-box;
      -webkit-tap-highlight-color: transparent;
    }

    body {
      margin: 0;
      background: var(--bg-page);
      color: var(--text-main);
      font-family: var(--font-sans);
      font-size: 14px;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }

    /* ── CLEAN 3-COLUMN APP LAYOUT (Instagram / Threads Web Standard) ── */
    .shell {
      max-width: 1260px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: 240px minmax(0, 620px) 320px;
      justify-content: space-between;
      gap: 32px;
      padding: 0 24px;
      min-height: 100vh;
    }

    /* ── LEFT NAVIGATION SIDEBAR ── */
    .sidebar-left {
      position: sticky;
      top: 0;
      height: 100vh;
      padding: 28px 0 24px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    .logo-row {
      display: flex;
      align-items: center;
      gap: 11px;
      padding: 0 12px 24px;
      cursor: pointer;
    }

    .logo-mark {
      width: 34px;
      height: 34px;
      border-radius: 10px;
      background: linear-gradient(135deg, #F95A2C, #FF2E63);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #FFFFFF;
    }

    .logo-text {
      font-family: var(--font-display);
      font-size: 22px;
      font-weight: 800;
      letter-spacing: -0.03em;
      color: var(--text-main);
    }

    .nav-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .nav-link {
      width: 100%;
      border: none;
      background: transparent;
      color: var(--text-sub);
      padding: 11px 14px;
      border-radius: 12px;
      font-family: var(--font-sans);
      font-size: 15px;
      font-weight: 500;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 14px;
      text-align: left;
      transition: background 140ms ease, color 140ms ease;
    }

    .nav-link:hover {
      background: var(--bg-hover);
      color: var(--text-main);
    }

    .nav-link.active {
      background: var(--bg-card);
      color: var(--text-main);
      font-weight: 700;
      box-shadow: var(--shadow-sm);
      border: 1px solid var(--border);
    }

    .nav-link.active svg {
      color: var(--brand);
    }

    .live-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--brand);
      margin-left: auto;
    }

    /* Profile Footer in Sidebar */
    .sidebar-footer {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding-top: 16px;
      border-top: 1px solid var(--border);
    }

    .profile-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 10px;
      border-radius: 12px;
      background: var(--bg-card);
      border: 1px solid var(--border);
    }

    .profile-meta {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    /* ── CENTER STREAM ── */
    .main-column {
      padding: 28px 0 96px;
      min-width: 0;
    }

    .page-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 20px;
      gap: 12px;
    }

    .page-title {
      font-family: var(--font-display);
      font-size: 20px;
      font-weight: 800;
      letter-spacing: -0.02em;
      margin: 0;
    }

    /* Clean Segmented Tabs */
    .segmented {
      display: inline-flex;
      background: var(--bg-subtle);
      padding: 3px;
      border-radius: 10px;
      border: 1px solid var(--border);
    }

    .seg-btn {
      border: none;
      background: transparent;
      color: var(--text-sub);
      padding: 6px 12px;
      border-radius: 7px;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }

    .seg-btn.active {
      background: var(--bg-card);
      color: var(--text-main);
      box-shadow: var(--shadow-sm);
    }

    /* Stories Row (Clean Instagram Style) */
    .stories-bar {
      display: flex;
      gap: 18px;
      overflow-x: auto;
      padding: 4px 2px 18px;
      margin-bottom: 18px;
      border-bottom: 1px solid var(--border);
    }

    .story-item {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      background: none;
      border: none;
      cursor: pointer;
      padding: 0;
      flex-shrink: 0;
    }

    .story-ring {
      padding: 2.5px;
      border-radius: 50%;
      background: linear-gradient(45deg, #F95A2C, #EC4899, #8B5CF6);
      display: inline-flex;
      position: relative;
    }

    .story-ring.green {
      background: linear-gradient(45deg, #10B981, #0EA5E9);
    }

    .story-ring-inner {
      width: 56px;
      height: 56px;
      border-radius: 50%;
      border: 2.5px solid var(--bg-page);
      overflow: hidden;
      background: var(--bg-card);
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .story-name {
      font-size: 12px;
      font-weight: 500;
      color: var(--text-main);
      max-width: 68px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* Standard Social Card */
    .card {
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 20px;
      margin-bottom: 16px;
      box-shadow: var(--shadow-md);
    }

    .avatar {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      overflow: hidden;
      flex-shrink: 0;
      position: relative;
      background: var(--bg-subtle);
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .avatar.lg { width: 48px; height: 48px; }
    .avatar.sm { width: 32px; height: 32px; }

    /* Buttons */
    .btn {
      border: 1px solid var(--border-strong);
      background: var(--bg-card);
      color: var(--text-main);
      padding: 8px 14px;
      border-radius: 10px;
      font-family: var(--font-sans);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      white-space: nowrap;
      transition: all 140ms ease;
    }

    .btn:hover {
      background: var(--bg-hover);
    }

    .btn-primary {
      background: var(--brand);
      border-color: var(--brand);
      color: #FFFFFF;
    }

    .btn-primary:hover {
      background: var(--brand-hover);
      border-color: var(--brand-hover);
    }

    .btn-subtle {
      background: var(--bg-subtle);
      border-color: transparent;
      color: var(--text-main);
    }

    .btn-green {
      background: var(--green-tint);
      border-color: transparent;
      color: var(--green);
    }

    .tag {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 9px;
      border-radius: 6px;
      font-size: 11.5px;
      font-weight: 600;
      white-space: nowrap;
    }

    .tag.brand { background: var(--brand-tint); color: var(--brand); }
    .tag.green { background: var(--green-tint); color: var(--green); }
    .tag.blue { background: var(--blue-tint); color: var(--blue); }
    .tag.subtle { background: var(--bg-subtle); color: var(--text-sub); }

    /* Form Controls */
    .input, .select, .textarea {
      width: 100%;
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      color: var(--text-main);
      padding: 10px 13px;
      border-radius: 10px;
      font-family: var(--font-sans);
      font-size: 14px;
    }

    .input:focus, .select:focus, .textarea:focus {
      outline: none;
      border-color: var(--brand);
      background: var(--bg-card);
    }

    .textarea {
      min-height: 64px;
      resize: none;
    }

    /* Post Action Bar (Instagram / Threads bottom row) */
    .post-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-top: 14px;
      margin-top: 14px;
      border-top: 1px solid var(--border);
      gap: 12px;
    }

    .action-group {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    /* Audio Waveform */
    .audio-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 14px;
      border-radius: 12px;
      background: var(--bg-subtle);
      margin-top: 12px;
    }

    .wave-bars {
      display: flex;
      align-items: center;
      gap: 3px;
      flex: 1;
      height: 22px;
    }

    .wave-bar {
      width: 3px;
      border-radius: 99px;
      background: var(--brand);
      opacity: 0.7;
    }

    /* Pod Room Clean Roster */
    .pod-member-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 0;
      border-bottom: 1px solid var(--border);
      gap: 12px;
    }

    .pod-member-row:last-child {
      border-bottom: none;
    }

    /* Messenger Chat */
    .chat-feed {
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-height: 280px;
      overflow-y: auto;
      padding: 14px;
      border-radius: 12px;
      background: var(--bg-subtle);
      margin: 14px 0 12px;
    }

    .chat-msg {
      display: flex;
      flex-direction: column;
      max-width: 82%;
      padding: 9px 13px;
      border-radius: 14px;
      background: var(--bg-card);
      border: 1px solid var(--border);
      font-size: 13.5px;
    }

    .chat-msg.self {
      align-self: flex-end;
      background: var(--brand);
      color: #FFFFFF;
      border-color: var(--brand);
    }

    /* ── RIGHT SIDEBAR (Clean Recommendations) ── */
    .sidebar-right {
      position: sticky;
      top: 0;
      height: 100vh;
      padding: 28px 0;
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .side-section-title {
      font-size: 13px;
      font-weight: 700;
      color: var(--text-sub);
      margin: 0 0 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .side-list {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .side-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    /* Mobile Header & Bottom Tab Bar */
    .mobile-header {
      display: none;
      position: sticky;
      top: 0;
      z-index: 90;
      background: var(--bg-glass);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border-bottom: 1px solid var(--border);
      padding: 12px 16px;
      align-items: center;
      justify-content: space-between;
    }

    .mobile-tabs {
      display: none;
      position: fixed;
      bottom: 0;
      left: 0;
      right: 0;
      z-index: 100;
      background: var(--bg-glass);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border-top: 1px solid var(--border);
      padding: 8px 12px calc(8px + env(safe-area-inset-bottom, 0px));
      justify-content: space-around;
    }

    .mob-btn {
      border: none;
      background: transparent;
      color: var(--text-sub);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
      font-size: 10.5px;
      font-weight: 600;
      cursor: pointer;
      padding: 4px 8px;
    }

    .mob-btn.active {
      color: var(--brand);
    }

    .toast-bar {
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 200;
      background: var(--text-main);
      color: var(--bg-card);
      padding: 11px 16px;
      border-radius: 10px;
      font-size: 13px;
      font-weight: 600;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);
      display: none;
      align-items: center;
      gap: 10px;
    }

    .toast-bar.visible { display: flex; }

    @media (max-width: 1120px) {
      .shell {
        grid-template-columns: 220px minmax(0, 1fr);
      }
      .sidebar-right {
        display: none;
      }
    }

    @media (max-width: 820px) {
      .mobile-header { display: flex; }
      .mobile-tabs { display: flex; }
      .sidebar-left { display: none; }
      .shell {
        grid-template-columns: 1fr;
        padding: 0 14px;
      }
      .main-column {
        padding: 16px 0 90px;
      }
      .toast-bar {
        bottom: 74px;
        left: 14px;
        right: 14px;
      }
    }
  </style>
</head>
<body>
  <!-- MOBILE TOP BAR -->
  <header class="mobile-header">
    <div style="display:flex;align-items:center;gap:9px;">
      <div class="logo-mark" style="width:28px;height:28px;border-radius:8px;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 2L19 7V17L12 22L5 17V7L12 2Z"></path><circle cx="12" cy="12" r="3"></circle></svg>
      </div>
      <span class="logo-text" style="font-size:19px;">flare</span>
    </div>
    <button type="button" class="btn" style="padding:5px 10px;font-size:12px;" onclick="window.flareApp.toggleTheme()">
      <span id="mobThemeBtnText">${theme.mode === 'night' ? 'Light' : 'Dark'}</span>
    </button>
  </header>

  <div class="shell">
    <!-- LEFT NAVIGATION SIDEBAR (Clean Instagram / Threads Style — No Cluttered Badges) -->
    <aside class="sidebar-left" aria-label="Main Navigation">
      <div>
        <div class="logo-row" onclick="window.flareApp.navigate('radar')">
          <div class="logo-mark">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <path d="M12 2L19 7V17L12 22L5 17V7L12 2Z"></path>
              <circle cx="12" cy="12" r="3"></circle>
            </svg>
          </div>
          <span class="logo-text">flare</span>
        </div>

        <nav class="nav-list" id="leftNavList"></nav>
      </div>

      <div class="sidebar-footer">
        <div class="segmented" style="width:100%;">
          <button type="button" id="btnDay" class="seg-btn ${theme.mode === 'day' ? 'active' : ''}" style="flex:1;" onclick="window.flareApp.setTheme('day')">Light</button>
          <button type="button" id="btnNight" class="seg-btn ${theme.mode === 'night' ? 'active' : ''}" style="flex:1;" onclick="window.flareApp.setTheme('night')">Dark</button>
        </div>

        <div class="profile-row">
          <div class="profile-meta">
            <div class="avatar sm" id="selfAvatarMount"></div>
            <div style="min-width:0;">
              <div style="font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${escapeHtml(snapshot.session?.displayName ?? 'Patron Vance')}
              </div>
              <div style="font-size:11.5px;color:var(--text-sub);white-space:nowrap;">@patron • Austin</div>
            </div>
          </div>
          <span class="tag brand">Plus</span>
        </div>
      </div>
    </aside>

    <!-- CENTER DYNAMIC STREAM -->
    <main class="main-column">
      <div id="activeSurfaceMount">
        <div class="card">
          <h2>FLARE CONSUMER WEB &amp; B2B EXCHANGE</h2>
          <p>Theme: <strong>${escapeHtml(theme.id)}</strong> | WCAG Primary Contrast: <strong>${a11y.primaryTextContrast}:1</strong></p>
        </div>
      </div>
    </main>

    <!-- RIGHT SIDEBAR (Clean Social Context) -->
    <aside class="sidebar-right" aria-label="Trending and Suggestions">
      <div class="card" style="padding:16px;margin-bottom:0;">
        <div class="side-section-title">
          <span>Happening Right Now</span>
          <span class="tag green" id="sidePodTimer">44:12 left</span>
        </div>
        <div style="font-weight:700;font-size:14.5px;margin-bottom:4px;">4th St Builders &amp; Espresso</div>
        <div style="font-size:12.5px;color:var(--text-sub);margin-bottom:14px;">
          Maya Lin, Leo Patel &amp; Sara Vance are talking nearby
        </div>
        <button type="button" class="btn btn-primary" style="width:100%;" onclick="window.flareApp.navigate('pod-room')">
          Open Live Pod
        </button>
      </div>

      <div style="padding:0 4px;">
        <div class="side-section-title">
          <span>People Nearby in Austin</span>
          <a href="javascript:void(0)" style="font-size:12px;color:var(--brand);text-decoration:none;font-weight:600;" onclick="window.flareApp.navigate('orbits')">See all</a>
        </div>
        <div class="side-list" id="sidePeopleList"></div>
      </div>

      <div style="padding:0 4px;">
        <div class="side-section-title">
          <span>Partner Safe-Haven Cafes</span>
          <a href="javascript:void(0)" style="font-size:12px;color:var(--brand);text-decoration:none;font-weight:600;" onclick="window.flareApp.navigate('partner-portal')">Perks</a>
        </div>
        <div class="side-list">
          ${snapshot.partnerPortal.venues
      .map(
        (v) => `<div class="side-item">
                <div style="min-width:0;">
                  <div style="font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(v.venueName)}</div>
                  <div style="font-size:11.5px;color:var(--text-sub);">${v.totalCheckins} people checked in</div>
                </div>
                <span class="tag subtle">15% Off</span>
              </div>`,
      )
      .join('')}
        </div>
      </div>

      <div style="margin-top:auto;padding:0 4px;font-size:11.5px;color:var(--text-muted);line-height:1.6;">
        120m Privacy-Fuzzed Location • End-to-End Encrypted Memories • <span id="a11yBadge">WCAG ${a11y.primaryTextContrast}:1</span>
      </div>
    </aside>
  </div>

  <!-- MOBILE BOTTOM NAVIGATION -->
  <nav class="mobile-tabs" id="mobileTabList"></nav>

  <!-- TOAST -->
  <div id="actionToast" class="toast-bar">
    <span id="actionToastText">Done</span>
  </div>

  <script>
    window.__FLARE_INITIAL_STATE__ = ${initialPayloadJson};

    (function() {
      let state = window.__FLARE_INITIAL_STATE__;
      let syncState = state.initialSync;
      let lastDecryptedMemory = null;
      let lastPartnerSimResult = null;
      let partnerCallerMode = 'usr_patron_01';
      let showRadarMap = false;
      let composerKeystrokeSamples = [];
      let lastKeystrokeTs = 0;
      let lastTextLength = 0;
      let composerPasteFlag = false;

      // High-craft illustrated SVG portrait avatars (looks like real profile portraits, never ugly "ML" or "Y(" letters)
      const PORTRAITS = {
        maya: '<svg viewBox="0 0 64 64" width="100%" height="100%"><defs><linearGradient id="gm" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFEDD5"/><stop offset="100%" stop-color="#FDBA74"/></linearGradient></defs><rect width="64" height="64" fill="url(#gm)"/><path d="M14 64 C14 46 50 46 50 64" fill="#F95A2C"/><circle cx="32" cy="27" r="12" fill="#FBBF24"/><path d="M18 26 C18 13 46 13 46 26 C46 20 38 18 32 18 C26 18 18 20 18 26 Z" fill="#1E293B"/><circle cx="32" cy="28" r="10.5" fill="#FDE68A"/></svg>',
        leo: '<svg viewBox="0 0 64 64" width="100%" height="100%"><defs><linearGradient id="gl" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#E0F2FE"/><stop offset="100%" stop-color="#7DD3FC"/></linearGradient></defs><rect width="64" height="64" fill="url(#gl)"/><path d="M14 64 C14 46 50 46 50 64" fill="#0284C7"/><circle cx="32" cy="27" r="11" fill="#D97706"/><path d="M21 23 C21 14 43 14 43 23 Z" fill="#0F172A"/></svg>',
        sara: '<svg viewBox="0 0 64 64" width="100%" height="100%"><defs><linearGradient id="gs" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#F3E8FF"/><stop offset="100%" stop-color="#D8B4FE"/></linearGradient></defs><rect width="64" height="64" fill="url(#gs)"/><path d="M14 64 C14 46 50 46 50 64" fill="#7E22CE"/><circle cx="32" cy="27" r="11" fill="#F59E0B"/><path d="M19 28 C19 14 45 14 45 28" fill="#3B0764"/></svg>',
        patron: '<svg viewBox="0 0 64 64" width="100%" height="100%"><defs><linearGradient id="gp" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#DCFCE7"/><stop offset="100%" stop-color="#86EFAC"/></linearGradient></defs><rect width="64" height="64" fill="url(#gp)"/><path d="M14 64 C14 46 50 46 50 64" fill="#059669"/><circle cx="32" cy="27" r="11" fill="#FBBF24"/><path d="M21 22 C21 14 43 14 43 22 Z" fill="#1E293B"/></svg>',
        ut: '<svg viewBox="0 0 64 64" width="100%" height="100%"><rect width="64" height="64" fill="#BF5700"/><circle cx="32" cy="32" r="18" fill="none" stroke="#FFFFFF" stroke-width="3"/><path d="M22 26 L32 38 L42 26" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round"/></svg>',
        cafe: '<svg viewBox="0 0 64 64" width="100%" height="100%"><rect width="64" height="64" fill="#0F766E"/><path d="M20 26 H42 V38 C42 44 20 44 20 38 Z" fill="#FFFFFF"/><path d="M42 28 H46 C48 28 48 34 46 34 H42" fill="none" stroke="#FFFFFF" stroke-width="3"/></svg>',
      };

      function getPortrait(key) {
        const k = String(key || '').toLowerCase();
        if (k.indexOf('maya') >= 0) return PORTRAITS.maya;
        if (k.indexOf('leo') >= 0) return PORTRAITS.leo;
        if (k.indexOf('sara') >= 0) return PORTRAITS.sara;
        if (k.indexOf('ut') >= 0 || k.indexOf('campus') >= 0) return PORTRAITS.ut;
        if (k.indexOf('halcyon') >= 0 || k.indexOf('cafe') >= 0) return PORTRAITS.cafe;
        return PORTRAITS.patron;
      }

      const NAV_ITEMS = [
        {
          id: 'radar',
          label: 'Home Feed',
          mob: 'Home',
          icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>',
        },
        {
          id: 'pod-room',
          label: 'Live Pod',
          mob: 'Pod',
          hasDot: true,
          icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" y1="19" x2="12" y2="23"></line><line x1="8" y1="23" x2="16" y2="23"></line></svg>',
        },
        {
          id: 'soundtrack-sync',
          label: 'Music Sync',
          mob: 'Music',
          icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>',
        },
        {
          id: 'showdown',
          label: '9:09 Poll',
          mob: '9:09',
          icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 20V10"></path><path d="M12 20V4"></path><path d="M6 20v-6"></path></svg>',
        },
        {
          id: 'constellation',
          label: 'Memories',
          mob: 'Memories',
          icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>',
        },
        {
          id: 'orbits',
          label: 'Close Circle',
          mob: 'Circle',
          icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>',
        },
        {
          id: 'partner-portal',
          label: 'Partner Cafes',
          mob: 'Cafes',
          icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8h1a4 4 0 0 1 0 8h-1"></path><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"></path></svg>',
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

      let toastTimer = null;
      function showToast(msg) {
        const el = document.getElementById('actionToast');
        const txt = document.getElementById('actionToastText');
        if (!el || !txt) return;
        txt.textContent = msg;
        el.className = 'toast-bar visible';
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(function() {
          el.className = 'toast-bar';
        }, 3500);
      }

      async function apiPost(path, bodyObj) {
        const res = await fetch(path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(bodyObj || {}),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
        return data;
      }

      async function refreshState(toastMsg) {
        const res = await fetch('/api/state');
        state = await res.json();
        renderAll();
        if (toastMsg) showToast(toastMsg);
      }

      function renderChrome() {
        document.documentElement.setAttribute('data-theme', state.theme);
        const btnDay = document.getElementById('btnDay');
        const btnNight = document.getElementById('btnNight');
        if (btnDay) btnDay.className = 'seg-btn ' + (state.theme === 'day' ? 'active' : '');
        if (btnNight) btnNight.className = 'seg-btn ' + (state.theme === 'night' ? 'active' : '');
        const mobTxt = document.getElementById('mobThemeBtnText');
        if (mobTxt) mobTxt.textContent = state.theme === 'night' ? 'Light' : 'Dark';

        const selfAv = document.getElementById('selfAvatarMount');
        if (selfAv) selfAv.innerHTML = PORTRAITS.patron;

        const leftNav = document.getElementById('leftNavList');
        if (leftNav) {
          leftNav.innerHTML = NAV_ITEMS.map(function(item) {
            const isAct = item.id === state.activeSurface;
            return '<button type="button" class="nav-link ' + (isAct ? 'active' : '') + '" onclick="window.flareApp.navigate(\\'' + item.id + '\\')">' +
              item.icon +
              '<span>' + esc(item.label) + '</span>' +
              (item.hasDot ? '<span class="live-dot"></span>' : '') +
            '</button>';
          }).join('');
        }

        const mobNav = document.getElementById('mobileTabList');
        if (mobNav) {
          mobNav.innerHTML = NAV_ITEMS.slice(0, 6).map(function(item) {
            const isAct = item.id === state.activeSurface;
            return '<button type="button" class="mob-btn ' + (isAct ? 'active' : '') + '" onclick="window.flareApp.navigate(\\'' + item.id + '\\')">' +
              item.icon +
              '<span>' + esc(item.mob) + '</span>' +
            '</button>';
          }).join('');
        }

        const sideTimer = document.getElementById('sidePodTimer');
        if (sideTimer) {
          sideTimer.textContent = fmtSec(state.pod.remainingSeconds) + ' left';
        }

        const sidePeople = document.getElementById('sidePeopleList');
        if (sidePeople) {
          sidePeople.innerHTML = state.orbits.peers.map(function(p) {
            return '<div class="side-item">' +
              '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' +
                '<div class="avatar sm">' + getPortrait(p.displayName) + '</div>' +
                '<div style="min-width:0;">' +
                  '<div style="font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(p.displayName) + '</div>' +
                  '<div style="font-size:11.5px;color:var(--text-sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(p.statusBeacon) + '</div>' +
                '</div>' +
              '</div>' +
              '<button type="button" class="btn" style="padding:5px 10px;font-size:12px;" onclick="window.flareApp.armOpenDoor(\\'' + p.peerId + '\\')">Wave</button>' +
            '</div>';
          }).join('');
        }
      }

      // ── 1. HOME FEED & RADAR ──
      function renderRadarSurface() {
        const r = state.radar;
        const stories = [
          { name: 'Maya Lin', key: 'maya', target: 'pod-room', green: false },
          { name: 'Leo Patel', key: 'leo', target: 'pod-room', green: true },
          { name: 'Sara Vance', key: 'sara', target: 'soundtrack-sync', green: false },
          { name: 'UT Campus', key: 'ut', target: 'campus', green: false },
          { name: 'Halcyon 4th', key: 'cafe', target: 'partner-portal', green: true },
        ];

        const storiesHtml = '<div class="stories-bar">' +
          stories.map(function(st) {
            const clickCall = st.target === 'campus'
              ? 'window.flareApp.toggleCampusRing()'
              : 'window.flareApp.navigate(\\'' + st.target + '\\')';
            return '<button type="button" class="story-item" onclick="' + clickCall + '">' +
              '<div class="story-ring ' + (st.green ? 'green' : '') + '">' +
                '<div class="story-ring-inner">' + getPortrait(st.key) + '</div>' +
              '</div>' +
              '<span class="story-name">' + esc(st.name) + '</span>' +
            '</button>';
          }).join('') +
        '</div>';

        const authors = [
          { name: 'Maya Lin', sub: 'Halcyon Coffee, 4th St • 0.3 mi', key: 'maya' },
          { name: 'Sara Vance', sub: 'South Congress Courtyard • 0.6 mi', key: 'sara' },
          { name: 'Leo Patel', sub: 'Caffe Medici Guadalupe • 0.4 mi', key: 'leo' },
        ];

        const postsHtml = r.capsules.map(function(c, idx) {
          const auth = authors[idx] || { name: 'Patron Vance', sub: 'Downtown Austin • Just now', key: 'patron' };
          return '<article class="card">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">' +
              '<div style="display:flex;align-items:center;gap:11px;">' +
                '<div class="avatar">' + getPortrait(auth.key) + '</div>' +
                '<div>' +
                  '<div style="font-weight:700;font-size:14.5px;display:flex;align-items:center;gap:6px;">' +
                    esc(auth.name) +
                    (c.campusOnly ? '<span class="tag blue">UT .edu</span>' : '') +
                  '</div>' +
                  '<div style="font-size:12px;color:var(--text-sub);">' + esc(auth.sub) + '</div>' +
                '</div>' +
              '</div>' +
              '<span class="tag subtle">' + c.participantCount + ' in pod</span>' +
            '</div>' +

            (r.isCuriosityUnlocked
              ? '<div style="font-size:15px;line-height:1.55;color:var(--text-main);">' + esc(c.unlockedTopic) + '</div>' +
                '<div class="audio-row">' +
                  '<svg width="16" height="16" viewBox="0 0 24 24" fill="var(--brand)" stroke="none"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>' +
                  '<div class="wave-bars">' +
                    [10, 18, 13, 21, 15, 9, 19, 14, 22, 12, 17, 20, 11, 16, 19, 13, 21, 14, 17, 11, 18, 15].map(function(h) {
                      return '<span class="wave-bar" style="height:' + h + 'px;"></span>';
                    }).join('') +
                  '</div>' +
                  '<span style="font-size:11.5px;font-weight:600;color:var(--text-sub);">0:15 Voice Note</span>' +
                '</div>'
              : '<div style="padding:16px;border-radius:12px;background:var(--bg-subtle);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">' +
                  '<div>' +
                    '<div style="font-weight:600;font-size:13.5px;">Nearby live post is hidden</div>' +
                    '<div style="font-size:12px;color:var(--text-sub);">Unlock the Mutual Curiosity Gate or post what you are doing to see nearby pods.</div>' +
                  '</div>' +
                  '<button type="button" class="btn btn-primary" onclick="window.flareApp.toggleCuriosityGate(true)">Unlock Feed</button>' +
                '</div>') +

            '<div class="post-actions">' +
              '<div class="action-group">' +
                '<button type="button" class="btn btn-primary" onclick="window.flareApp.navigate(\\'pod-room\\')">Join Conversation</button>' +
                '<button type="button" class="btn btn-subtle" onclick="window.flareApp.navigate(\\'soundtrack-sync\\')">Music Sync</button>' +
              '</div>' +
              '<span style="font-size:12px;color:var(--text-muted);">Expires in 44m</span>' +
            '</div>' +
          '</article>';
        }).join('');

        return (
          '<div class="page-header">' +
            '<h1 class="page-title">Home</h1>' +
            '<div class="segmented">' +
              '<button type="button" class="seg-btn ' + (!r.campusRingActive ? 'active' : '') + '" onclick="if(window.__FLARE_CAMPUS__)window.flareApp.toggleCampusRing()">Nearby Austin</button>' +
              '<button type="button" class="seg-btn ' + (r.campusRingActive ? 'active' : '') + '" onclick="if(!window.__FLARE_CAMPUS__)window.flareApp.toggleCampusRing()">UT .edu Ring</button>' +
            '</div>' +
          '</div>' +

          storiesHtml +

          /* Clean Composer Card */
          '<div class="card">' +
            '<div style="display:flex;gap:12px;">' +
              '<div class="avatar">' + PORTRAITS.patron + '</div>' +
              '<div style="flex:1;">' +
                '<textarea id="flareDropTopic" class="textarea" placeholder="What are you up to right now? Type a live thought (Copy-paste is blocked)..." onpaste="return window.flareApp.handlePasteAttempt(event)" oninput="window.flareApp.recordKeystroke(event)"></textarea>' +
                '<div style="display:flex;align-items:center;justify-content:space-between;margin-top:10px;gap:10px;flex-wrap:wrap;">' +
                  '<div style="display:flex;gap:8px;">' +
                    '<select id="flareDropModality" class="select" style="width:auto;padding:6px 10px;font-size:12.5px;">' +
                      '<option value="VOICE_WAVEFORM">Voice Note</option>' +
                      '<option value="DUAL_LIVE_LENS">Live Camera</option>' +
                      '<option value="LIVE_KEYSTROKE">Text Post</option>' +
                    '</select>' +
                    '<select id="flareDropScope" class="select" style="width:auto;padding:6px 10px;font-size:12.5px;">' +
                      '<option value="city">Everyone Nearby</option>' +
                      '<option value="campus">UT .edu Only</option>' +
                    '</select>' +
                  '</div>' +
                  '<button type="button" class="btn btn-primary" onclick="window.flareApp.submitFlareDrop()">Post Flare</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +

          postsHtml
        );
      }

      // ── 2. LIVE CAMPFIRE POD ROOM (Clean Roster + Messenger Chat) ──
      function renderPodSurface() {
        const p = state.pod;
        const rosterHtml = p.participants.map(function(member) {
          const isMe = member.displayName.indexOf('You') === 0;
          return '<div class="pod-member-row">' +
            '<div style="display:flex;align-items:center;gap:12px;min-width:0;">' +
              '<div class="avatar lg">' + getPortrait(member.displayName) + '</div>' +
              '<div style="min-width:0;">' +
                '<div style="font-weight:700;font-size:15px;display:flex;align-items:center;gap:8px;">' +
                  esc(member.displayName) +
                  (member.isSpeaking ? '<span class="tag green">Speaking</span>' : '') +
                  (member.isMutualSpark ? '<span class="tag brand">Mutual Match</span>' : '') +
                '</div>' +
                '<div style="font-size:12.5px;color:var(--text-sub);">' + esc(member.archetype) + ' • Verified nearby</div>' +
              '</div>' +
            '</div>' +
            '<div>' +
              (!isMe
                ? '<button type="button" class="btn ' + (member.isMutualSpark ? 'btn-primary' : (member.myResonateCast ? 'btn-green' : '')) + '" onclick="window.flareApp.castResonate(\\'' + member.userId + '\\')">' +
                    '<svg width="14" height="14" viewBox="0 0 24 24" fill="' + (member.myResonateCast ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>' +
                    (member.isMutualSpark ? 'Matched' : (member.myResonateCast ? 'Liked' : 'Connect')) +
                  '</button>'
                : '<span class="tag subtle">You</span>') +
            '</div>' +
          '</div>';
        }).join('');

        const chatHtml = p.messages.map(function(m) {
          const isSelf = m.senderName === 'Patron Vance' || m.senderName.indexOf('You') === 0;
          return '<div class="chat-msg ' + (isSelf ? 'self' : '') + '">' +
            '<div style="font-size:11px;font-weight:700;opacity:0.75;margin-bottom:2px;">' + esc(m.senderName) + ' • ' + esc(m.sentAtLabel) + '</div>' +
            '<div>' + esc(m.text) + '</div>' +
          '</div>';
        }).join('');

        return (
          '<div class="page-header">' +
            '<div>' +
              '<h1 class="page-title">4th St Espresso &amp; Builders</h1>' +
              '<div style="font-size:13px;color:var(--text-sub);">Small group voice &amp; chat pod • Auto-closes when timer ends</div>' +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:8px;">' +
              '<span class="tag ' + (p.quorumLocked ? 'green' : 'brand') + '" style="font-size:13px;padding:6px 11px;">' +
                fmtSec(p.remainingSeconds) + ' left' +
              '</span>' +
              '<button type="button" class="btn ' + (p.quorumLocked ? 'btn-green' : 'btn-primary') + '" onclick="window.flareApp.triggerQuorumHold()">' +
                (p.quorumLocked ? '+15m Extended' : 'Extend +15m') +
              '</button>' +
            '</div>' +
          '</div>' +

          /* Path Crossing Callout (Clean & Subtle) */
          '<div class="card" style="padding:14px 18px;background:var(--blue-tint);border-color:transparent;display:flex;align-items:center;justify-content:space-between;gap:12px;">' +
            '<div style="font-size:13px;">' +
              '<strong>Path Crossing:</strong> You and <strong>Maya Lin</strong> were both at Caffe Medici Guadalupe at 9:14 AM today.' +
            '</div>' +
            '<span class="tag blue">Serendipity</span>' +
          '</div>' +

          /* Clean Participant List */
          '<div class="card">' +
            '<div style="font-weight:700;font-size:14px;margin-bottom:6px;">People in this Pod (4/6)</div>' +
            '<div>' + rosterHtml + '</div>' +

            '<div class="chat-feed">' + chatHtml + '</div>' +
            '<div style="display:flex;gap:8px;">' +
              '<input id="podChatInput" type="text" class="input" placeholder="Write a message to the group..." onkeydown="if(event.key===\\'Enter\\')window.flareApp.sendPodMessage()" />' +
              '<button type="button" class="btn btn-primary" onclick="window.flareApp.sendPodMessage()">Send</button>' +
            '</div>' +
          '</div>'
        );
      }

      // ── 3. MUSIC SYNC ──
      function renderSoundtrackSurface() {
        const s = syncState;
        return (
          '<div class="page-header">' +
            '<h1 class="page-title">Music Sync</h1>' +
            '<span class="tag ' + (s.isSynced ? 'green' : 'brand') + '">' +
              (s.isSynced ? 'Matched within ' + s.offsetDiffSec.toFixed(1) + 's' : 'Offset ' + s.offsetDiffSec.toFixed(1) + 's') +
            '</span>' +
          '</div>' +

          '<div class="card">' +
            '<div style="display:flex;align-items:center;gap:16px;padding-bottom:18px;margin-bottom:18px;border-bottom:1px solid var(--border);flex-wrap:wrap;">' +
              '<div style="width:64px;height:64px;border-radius:14px;background:linear-gradient(135deg,#F95A2C,#9333EA);display:flex;align-items:center;justify-content:center;color:#FFF;flex-shrink:0;">' +
                '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>' +
              '</div>' +
              '<div style="flex:1;min-width:180px;">' +
                '<div style="font-size:12px;font-weight:700;color:var(--brand);margin-bottom:2px;">LISTENING AT THE SAME SECOND</div>' +
                '<div style="font-family:var(--font-display);font-size:18px;font-weight:800;">Khruangbin — Time (You and I)</div>' +
                '<div style="font-size:13px;color:var(--text-sub);">Maya Lin &amp; Aria Chen are listening right now nearby</div>' +
              '</div>' +
              '<button type="button" class="btn btn-primary" onclick="window.flareApp.navigate(\\'pod-room\\')">Open Music Pod</button>' +
            '</div>' +

            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-bottom:14px;">' +
              '<div>' +
                '<label style="font-size:12px;font-weight:600;color:var(--text-sub);display:block;margin-bottom:5px;">Song</label>' +
                '<select id="syncMyIsrc" class="select">' +
                  '<option value="USRC17607839">Khruangbin — Time (You and I)</option>' +
                  '<option value="GBUM71505078">Bicep — Glue</option>' +
                  '<option value="USUM72214920">Fred again.. — Delilah</option>' +
                '</select>' +
              '</div>' +
              '<div>' +
                '<label style="font-size:12px;font-weight:600;color:var(--text-sub);display:block;margin-bottom:5px;">Your Timestamp (sec)</label>' +
                '<input id="syncMyOffset" type="number" step="0.5" class="input" value="132.4" />' +
              '</div>' +
              '<div>' +
                '<label style="font-size:12px;font-weight:600;color:var(--text-sub);display:block;margin-bottom:5px;">Friend Timestamp (sec)</label>' +
                '<input id="syncPeerOffset" type="number" step="0.5" class="input" value="134.2" />' +
              '</div>' +
            '</div>' +
            '<button type="button" class="btn btn-primary" style="width:100%;" onclick="window.flareApp.evaluateSoundtrack()">Check Sync Match (+-5.0s)</button>' +
          '</div>'
        );
      }

      // ── 4. 9:09 PM DAILY POLL ──
      function renderShowdownSurface() {
        const sh = state.showdown;
        const pctA = Math.round(sh.split.ratioA * 100);
        const pctB = 100 - pctA;

        return (
          '<div class="page-header">' +
            '<h1 class="page-title">9:09 PM Daily City Poll</h1>' +
            '<span class="tag green">' + (sh.votesA + sh.votesB).toLocaleString() + ' Austin votes</span>' +
          '</div>' +

          '<div class="card">' +
            '<div style="font-family:var(--font-display);font-size:18px;font-weight:700;line-height:1.45;margin-bottom:18px;">' +
              '"If an AI could introduce you to your most compatible weekend crew in Austin, would you take the intro or leave it to chance?"' +
            '</div>' +

            '<div style="display:flex;flex-direction:column;gap:10px;margin-bottom:18px;">' +
              '<button type="button" class="btn" style="position:relative;overflow:hidden;justify-content:space-between;padding:15px 16px;border-radius:12px;" onclick="window.flareApp.voteShowdown(\\'A\\')">' +
                '<div style="position:absolute;left:0;top:0;bottom:0;width:' + pctA + '%;background:var(--brand-tint);z-index:0;"></div>' +
                '<span style="position:relative;z-index:1;font-weight:600;">Make the introduction</span>' +
                '<span style="position:relative;z-index:1;font-weight:800;color:var(--brand);">' + pctA + '%</span>' +
              '</button>' +

              '<button type="button" class="btn" style="position:relative;overflow:hidden;justify-content:space-between;padding:15px 16px;border-radius:12px;" onclick="window.flareApp.voteShowdown(\\'B\\')">' +
                '<div style="position:absolute;left:0;top:0;bottom:0;width:' + pctB + '%;background:var(--blue-tint);z-index:0;"></div>' +
                '<span style="position:relative;z-index:1;font-weight:600;">Leave it to pure serendipity</span>' +
                '<span style="position:relative;z-index:1;font-weight:800;color:var(--blue);">' + pctB + '%</span>' +
              '</button>' +
            '</div>' +

            '<div style="padding-top:14px;border-top:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">' +
              '<div style="font-size:13px;color:var(--text-sub);">' +
                (sh.activePodPass
                  ? 'Invite link ready (' + (sh.activePodPassRedeemed ? 'Used' : 'Active for 60s') + ')'
                  : 'Invite a friend directly into your 9:09 discussion pod.') +
              '</div>' +
              '<div style="display:flex;gap:8px;">' +
                '<button type="button" class="btn btn-subtle" onclick="window.flareApp.mintPodPass()">Create 60s Invite Link</button>' +
                (sh.activePodPass ? '<button type="button" class="btn btn-green" onclick="window.flareApp.redeemPodPass()">Redeem Link</button>' : '') +
              '</div>' +
            '</div>' +
          '</div>'
        );
      }

      // ── 5. MEMORIES VAULT ──
      function renderVaultSurface() {
        const v = state.vault;
        const cardsHtml = v.capsules.map(function(c) {
          const isOpened = lastDecryptedMemory && lastDecryptedMemory.memoryId === c.memoryId;
          return '<div class="card">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">' +
              '<div style="display:flex;align-items:center;gap:10px;">' +
                '<div class="avatar">' + getPortrait(c.peerDisplayName) + '</div>' +
                '<div>' +
                  '<div style="font-weight:700;font-size:14.5px;">Met with ' + esc(c.peerDisplayName) + '</div>' +
                  '<div style="font-size:12px;color:var(--text-sub);">' + esc(c.venueName) + ' • ' + esc(c.createdLabel) + '</div>' +
                '</div>' +
              '</div>' +
              '<button type="button" class="btn btn-subtle" onclick="window.flareApp.openVaultCapsule(\\'' + c.memoryId + '\\')">' +
                (c.isShredded ? 'Deleted' : (isOpened ? 'Unlocked' : 'View Note')) +
              '</button>' +
            '</div>' +
            (isOpened
              ? '<div style="padding:12px 14px;border-radius:10px;background:var(--green-tint);font-size:14px;">' + esc(lastDecryptedMemory.decryptedText) + '</div>'
              : '') +
          '</div>';
        }).join('');

        return (
          '<div class="page-header">' +
            '<h1 class="page-title">Saved Memories</h1>' +
            '<button type="button" class="btn" style="color:#EF4444;" onclick="window.flareApp.shredVault()">Delete All Memories</button>' +
          '</div>' +

          '<div class="card">' +
            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">' +
              '<input id="vaultPeerName" class="input" placeholder="Friend met" value="Maya Lin" />' +
              '<input id="vaultVenueName" class="input" placeholder="Location" value="Halcyon Coffee 4th St" />' +
            '</div>' +
            '<div style="display:flex;gap:10px;">' +
              '<input id="vaultReflection" class="input" placeholder="Add a private note from your meetup..." value="Late espresso &amp; product design chat." />' +
              '<button type="button" class="btn btn-primary" onclick="window.flareApp.sealVaultCapsule()">Save</button>' +
            '</div>' +
          '</div>' +
          cardsHtml
        );
      }

      // ── 6. CLOSE CIRCLE (ORBITS & SAFETY) ──
      function renderOrbitsSurface() {
        const o = state.orbits;
        const peersHtml = o.peers.map(function(p) {
          return '<div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">' +
            '<div style="display:flex;align-items:center;gap:12px;">' +
              '<div class="avatar lg">' + getPortrait(p.displayName) + '</div>' +
              '<div>' +
                '<div style="font-weight:700;font-size:15px;display:flex;align-items:center;gap:8px;">' +
                  esc(p.displayName) +
                  '<span class="tag ' + (p.tier === 'INNER' ? 'brand' : 'subtle') + '">' + (p.tier === 'INNER' ? 'Close Friend' : 'Outer Circle') + '</span>' +
                '</div>' +
                '<div style="font-size:13px;color:var(--text-sub);">' + esc(p.statusBeacon) + ' • Met ' + p.verifiedCollisions + ' times</div>' +
              '</div>' +
            '</div>' +
            '<div style="display:flex;gap:8px;">' +
              '<button type="button" class="btn btn-primary" onclick="window.flareApp.armOpenDoor(\\'' + p.peerId + '\\')">Meet Halfway</button>' +
              (p.tier !== 'INNER'
                ? '<button type="button" class="btn btn-subtle" onclick="window.flareApp.nominateOrbit(\\'' + p.peerId + '\\')">' +
                    (p.nominatedForInner ? 'Invited' : 'Add to Close Friends') +
                  '</button>'
                : '') +
            '</div>' +
          '</div>';
        }).join('');

        return (
          '<div class="page-header">' +
            '<h1 class="page-title">Close Circle</h1>' +
            '<div style="display:flex;gap:8px;">' +
              '<button type="button" class="btn btn-subtle" onclick="window.flareApp.triggerAlibi(\\'MOM\\')">Safety Call: Mom</button>' +
              '<button type="button" class="btn btn-subtle" onclick="window.flareApp.triggerAlibi(\\'ROOMMATE\\')">Safety Call: Roommate</button>' +
            '</div>' +
          '</div>' +

          (o.activeOpenDoorBeacon
            ? '<div class="card" style="background:var(--green-tint);border-color:transparent;">' +
                '<div style="font-weight:700;font-size:15px;">Halfway Cafe with ' + esc(o.activeOpenDoorBeacon.peerName) + ': ' + esc(o.activeOpenDoorBeacon.midpointVenueName) + '</div>' +
                '<div style="font-size:13px;color:var(--text-sub);margin-top:3px;">' + esc(o.activeOpenDoorBeacon.midpointAddress) + ' • ' + o.activeOpenDoorBeacon.myTravelMinutes + ' min walk • ' + esc(o.activeOpenDoorBeacon.midpointPerk) + '</div>' +
              '</div>'
            : '') +

          (o.activeAlibiCall
            ? '<div class="card" style="background:#0F172A;color:#FFFFFF;">' +
                '<div style="font-size:11px;color:#38BDF8;font-weight:700;">INCOMING PHONE CALL</div>' +
                '<div style="font-size:17px;font-weight:800;margin:2px 0;">' + esc(o.activeAlibiCall.callerLabel) + '</div>' +
                '<div style="font-size:13.5px;opacity:0.9;">"' + esc(o.activeAlibiCall.openingLine) + '"</div>' +
              '</div>'
            : '') +

          peersHtml
        );
      }

      // ── 7. PARTNER CAFES ──
      function renderPartnerSurface() {
        const pp = state.partnerPortal;
        return (
          '<div class="page-header">' +
            '<h1 class="page-title">Partner Cafes</h1>' +
            '<select id="partnerCallerSelect" class="select" style="width:auto;padding:6px 10px;font-size:12.5px;" onchange="window.flareApp.setPartnerCaller(this.value)">' +
              '<option value="usr_patron_01" ' + (partnerCallerMode === 'usr_patron_01' ? 'selected' : '') + '>Owner: Patron Vance</option>' +
              '<option value="usr_intruder_99" ' + (partnerCallerMode === 'usr_intruder_99' ? 'selected' : '') + '>View as Guest</option>' +
            '</select>' +
          '</div>' +

          pp.venues.map(function(v) {
            return '<div class="card">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">' +
                '<div style="display:flex;align-items:center;gap:12px;">' +
                  '<div class="avatar">' + PORTRAITS.cafe + '</div>' +
                  '<div>' +
                    '<div style="font-weight:700;font-size:15.5px;">' + esc(v.venueName) + '</div>' +
                    '<div style="font-size:12.5px;color:var(--text-sub);">' + esc(v.metroCode) + ' • ' + v.totalCheckins + ' verified table check-ins</div>' +
                  '</div>' +
                '</div>' +
                '<span class="tag green">$' + (v.cpaBidCents / 100).toFixed(2) + ' / arrival</span>' +
              '</div>' +
              '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                '<input id="bidInput_' + v.venueId + '" type="number" min="300" max="1000" step="50" class="input" style="max-width:140px;" value="' + v.cpaBidCents + '" />' +
                '<button type="button" class="btn btn-primary" onclick="window.flareApp.updatePartnerBid(\\'' + v.venueId + '\\')">Update Offer</button>' +
                '<button type="button" class="btn btn-subtle" onclick="window.flareApp.simulateCheckin(\\'' + v.venueId + '\\', 1800)">Test Table Check-In</button>' +
              '</div>' +
            '</div>';
          }).join('')
        );
      }

      function renderActiveSurface() {
        window.__FLARE_CAMPUS__ = state.radar.campusRingActive;
        const mount = document.getElementById('activeSurfaceMount');
        if (!mount) return;
        const s = state.activeSurface;
        if (s === 'radar') mount.innerHTML = renderRadarSurface();
        else if (s === 'pod-room') mount.innerHTML = renderPodSurface();
        else if (s === 'soundtrack-sync') mount.innerHTML = renderSoundtrackSurface();
        else if (s === 'showdown') mount.innerHTML = renderShowdownSurface();
        else if (s === 'constellation') mount.innerHTML = renderVaultSurface();
        else if (s === 'orbits') mount.innerHTML = renderOrbitsSurface();
        else if (s === 'partner-portal') mount.innerHTML = renderPartnerSurface();
      }

      function renderAll() {
        renderChrome();
        renderActiveSurface();
      }

      window.flareApp = {
        setTheme: async function(mode) {
          try {
            await apiPost('/api/theme/set', { mode: mode });
            await refreshState();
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
            await refreshState(r.campusRingActive ? 'Filtered to UT .edu Campus Ring' : 'Showing all nearby posts');
          } catch (e) { showToast(e.message); }
        },
        toggleCuriosityGate: async function(unlocked) {
          try {
            await apiPost('/api/radar/curiosity-gate', { unlocked: unlocked });
            await refreshState('Nearby posts unlocked');
          } catch (e) { showToast(e.message); }
        },
        handlePasteAttempt: function(ev) {
          if (ev && ev.preventDefault) ev.preventDefault();
          composerPasteFlag = true;
          showToast('ZERO-SLOP SHIELD: Copy-paste is blocked! Please type your live thought directly.');
          return false;
        },
        recordKeystroke: function(ev) {
          const el = ev && ev.target ? ev.target : document.getElementById('flareDropTopic');
          if (!el) return;
          const now = performance.now();
          const curLen = el.value.length;
          const diffChars = curLen - lastTextLength;
          if (curLen === 0) {
            composerKeystrokeSamples = [];
            lastKeystrokeTs = 0;
            lastTextLength = 0;
            composerPasteFlag = false;
            return;
          }
          if (diffChars > 2) {
            // Sudden multi-character insertion without paste event (e.g., drag-and-drop or mobile clipboard)
            el.value = el.value.slice(0, lastTextLength);
            showToast('ZERO-SLOP SHIELD: Multi-character paste blocked! Type live character by character.');
            return;
          }
          if (diffChars > 0) {
            const deltaMs = lastKeystrokeTs > 0 ? Math.max(20, Math.round(now - lastKeystrokeTs)) : 95;
            composerKeystrokeSamples.push({ deltaMs: deltaMs, charsInserted: diffChars });
            lastKeystrokeTs = now;
          }
          lastTextLength = el.value.length;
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
              pasteDetected: false,
              keystrokeSamples: composerKeystrokeSamples.length >= 4 ? composerKeystrokeSamples : undefined,
            });
            composerKeystrokeSamples = [];
            lastKeystrokeTs = 0;
            lastTextLength = 0;
            composerPasteFlag = false;
            await refreshState('Posted to nearby feed');
          } catch (e) { showToast(e.message); }
        },
        triggerQuorumHold: async function() {
          try {
            await apiPost('/api/pod/quorum-hold', {});
            await refreshState('Pod extended by 15 minutes');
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
            await refreshState(r.isMutualSpark ? 'It is a Mutual Match!' : 'Connection request sent privately');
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
            showToast(syncState.isSynced ? 'Matched within 5 seconds!' : 'Not synced right now');
          } catch (e) { showToast(e.message); }
        },
        voteShowdown: async function(choice) {
          try {
            await apiPost('/api/showdown/vote', { choice: choice });
            await refreshState('Vote recorded');
          } catch (e) { showToast(e.message); }
        },
        mintPodPass: async function() {
          try {
            await apiPost('/api/showdown/pod-pass/mint', {});
            await refreshState('60-second invite link created');
          } catch (e) { showToast(e.message); }
        },
        redeemPodPass: async function() {
          try {
            const r = await apiPost('/api/showdown/pod-pass/redeem', {});
            await refreshState(r.isValid ? 'Invite link redeemed' : (r.reason || 'Already used'));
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
            await refreshState('Memory saved');
          } catch (e) { showToast(e.message); }
        },
        openVaultCapsule: async function(memoryId) {
          try {
            lastDecryptedMemory = await apiPost('/api/vault/open', { memoryId: memoryId });
            renderActiveSurface();
          } catch (e) { showToast(e.message); }
        },
        shredVault: async function() {
          try {
            lastDecryptedMemory = null;
            await apiPost('/api/vault/shred', {});
            await refreshState('All memories permanently deleted');
          } catch (e) { showToast(e.message); }
        },
        nominateOrbit: async function(peerId) {
          try {
            const r = await apiPost('/api/orbits/nominate', { peerId: peerId });
            await refreshState(r.tier === 'INNER' ? ('Added ' + r.displayName + ' to Close Friends!') : 'Invite sent privately');
          } catch (e) { showToast(e.message); }
        },
        armOpenDoor: async function(peerId) {
          try {
            await apiPost('/api/orbits/open-door', { peerId: peerId, intent: 'Coffee / Walk' });
            await refreshState('Halfway cafe spot found');
          } catch (e) { showToast(e.message); }
        },
        triggerAlibi: async function(persona) {
          try {
            await apiPost('/api/orbits/alibi', { persona: persona });
            await refreshState('Incoming safety call triggered');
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
            await refreshState('Offer updated');
          } catch (e) { showToast(e.message); }
        },
        simulateCheckin: async function(venueId, timeDeltaMs) {
          try {
            lastPartnerSimResult = await apiPost('/api/partner/checkin', {
              venueId: venueId,
              timeDeltaMs: timeDeltaMs,
            });
            await refreshState('Table check-in verified');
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
  readonly db: WebPostgresPersistence;
} {
  const router = new FlareWebRouter(initialTheme);
  const db = new WebPostgresPersistence();
  let dbSeeded = false;
  router.setSession({
    userId: 'usr_patron_01',
    displayName: 'Patron Vance',
    isVerifiedAdult: true,
    campusDomain: 'utexas.edu',
    trustAura: 92,
    token: 'web_session_active',
    tier: 'PLUS',
  });

  const ensureDbInit = async () => {
    if (!dbSeeded) {
      dbSeeded = true;
      await db.initAndSeed(router);
    }
  };

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = (req.url ?? '/').split('?')[0];
    await ensureDbInit();

    try {
      if (req.method === 'GET' && url === '/healthz') {
        sendJson(res, 200, {
          status: 'ok',
          service: 'flare-web',
          activeSurface: router.getActiveSurface(),
          theme: router.getTheme(),
          databaseConnected: db.isReady(),
        });
        return;
      }

      if (req.method === 'GET' && url === '/api/state') {
        const snapshot = router.getFullInteractiveSnapshot();
        sendJson(res, 200, {
          ...snapshot,
          venues: router.listPartnerVenues(),
          databaseConnected: db.isReady(),
        });
        return;
      }

      if (req.method === 'POST' && url === '/api/theme/toggle') {
        const nextMode = router.toggleTheme();
        await db.recordUiPreference({ themeMode: nextMode });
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
        await db.recordUiPreference({ themeMode: mode });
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
        await db.recordUiPreference({ activeSurface: surfaceId });
        sendJson(res, 200, { activeSurface: router.getActiveSurface() });
        return;
      }

      if (req.method === 'POST' && url === '/api/radar/campus-ring') {
        const campusRingActive = router.toggleCampusRing();
        await db.recordUiPreference({ campusRingActive });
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
        await db.recordUiPreference({ curiosityGateUnlocked: unlocked });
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
        const pasteDetected = Boolean(body['pasteDetected']);
        const keystrokeSamples = Array.isArray(body['keystrokeSamples'])
          ? (body['keystrokeSamples'] as Array<{ deltaMs: number; charsInserted: number }>)
          : undefined;
        const capsule = router.emitLiveFlareDrop({
          topicText,
          modality,
          campusOnly,
          pasteDetected,
          keystrokeSamples,
        });
        await db.insertFlareCapsule(capsule);
        sendJson(res, 200, { capsule, isCuriosityUnlocked: true });
        return;
      }

      if (req.method === 'POST' && url === '/api/pod/quorum-hold') {
        const result = router.triggerQuorumResonanceLock();
        await db.updatePodQuorumLock('pod_atx_rainey_01', result.remainingSeconds, result.wireHexPreview);
        sendJson(res, 200, result);
        return;
      }

      if (req.method === 'POST' && url === '/api/pod/message') {
        const body = await readJsonBody(req);
        const message = router.appendPodChatMessage(String(body['text'] ?? ''));
        await db.insertPodChatMessage('pod_atx_rainey_01', message);
        sendJson(res, 200, { message });
        return;
      }

      if (req.method === 'POST' && url === '/api/pod/resonate') {
        const body = await readJsonBody(req);
        const targetUserId = String(body['targetUserId'] ?? '');
        const voterId = router.getSession()?.userId ?? 'usr_patron_01';
        const outcome = router.castDoubleBlindResonate('pod_atx_rainey_01', voterId, targetUserId);
        await db.insertResonateBallot('pod_atx_rainey_01', voterId, targetUserId);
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
        await db.insertSoundtrackCheck({
          userId: router.getSession()?.userId ?? 'usr_patron_01',
          isrc: myIsrc,
          myOffsetSec,
          peerOffsetSec,
          offsetDeltaSec: evaluation.offsetDiffSec,
          isSynced: evaluation.isSynced,
        });
        sendJson(res, 200, evaluation);
        return;
      }

      if (req.method === 'POST' && url === '/api/showdown/vote') {
        const body = await readJsonBody(req);
        const choice: 'A' | 'B' = body['choice'] === 'B' ? 'B' : 'A';
        const result = router.submitShowdownVote(choice);
        await db.updateShowdownVotes(result.votesA, result.votesB, result.split.ratioA);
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
        await db.insertVaultCapsuleRecord({
          memoryId: capsule.memoryId,
          venueName: capsule.venueName,
          spatialCellId: capsule.spatialCellId,
          memoryKind: capsule.memoryKind,
          ivHex: capsule.sealed.ivHex,
          authTagHex: capsule.sealed.authTagHex,
          encryptedPayloadB64: capsule.sealed.encryptedPayloadB64,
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
        await db.shredVaultInDb(shredded.newDestroyedSaltFingerprint);
        sendJson(res, 200, shredded);
        return;
      }

      if (req.method === 'POST' && url === '/api/orbits/nominate') {
        const body = await readJsonBody(req);
        const peer = router.nominateOrbitPeerForInner(String(body['peerId'] ?? ''));
        await db.updateOrbitNomination(peer.peerId, peer.tier);
        sendJson(res, 200, peer);
        return;
      }

      if (req.method === 'POST' && url === '/api/orbits/open-door') {
        const body = await readJsonBody(req);
        const peerId = String(body['peerId'] ?? 'usr_maya_01');
        const intent = String(body['intent'] ?? 'Coffee / Walk (Next 45m)');
        const result = router.armInteractiveOpenDoorWithMidpoint(peerId, intent);
        await db.insertOpenDoorBeacon({
          userId: router.getSession()?.userId ?? 'usr_patron_01',
          peerId,
          ...result,
        });
        sendJson(res, 200, result);
        return;
      }

      if (req.method === 'POST' && url === '/api/orbits/alibi') {
        const body = await readJsonBody(req);
        const rawPersona = String(body['persona'] ?? 'ROOMMATE');
        const persona: 'MOM' | 'ROOMMATE' | 'TEAM_LEAD' =
          rawPersona === 'MOM' || rawPersona === 'TEAM_LEAD' ? rawPersona : 'ROOMMATE';
        const call = router.triggerInteractiveAlibiCall(persona);
        await db.insertAlibiCallLog({
          callId: call.callId,
          userId: router.getSession()?.userId ?? 'usr_patron_01',
          persona: call.persona,
          callerLabel: call.callerLabel,
          openingLine: call.openingLine,
        });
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
        await db.updatePartnerVenueBid(venueId, bidCents);
        sendJson(res, 200, updated);
        return;
      }

      if (req.method === 'POST' && url === '/api/partner/checkin') {
        const body = await readJsonBody(req);
        const venueId = String(body['venueId'] ?? 'venue_alibi_atx');
        const timeDeltaMs = Number(body['timeDeltaMs'] ?? 1800);
        const result = router.simulateDualAttestedCheckin(venueId, timeDeltaMs);
        await db.recordPartnerCheckin({
          venueId,
          userId: router.getSession()?.userId ?? 'usr_patron_01',
          isDualAttested: result.isDualAttested,
          cpaChargedCents: result.cpaChargedCents,
          dailySpentCents: result.venue.dailySpentCents,
        });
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
    console.log(`[FLARE-WEB] Consumer Web & B2B Portal listening on :${port}`);
  });
}
