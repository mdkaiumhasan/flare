/**
 * FLARE Flagship Consumer Web & B2B Partner Portal Live HTTP Server (:3000)
 *
 * Serves:
 * - GET  /healthz                       -> 200 JSON health check
 * - GET  /api/state                     -> 200 JSON full interactive snapshot across all 7 surfaces
 * - POST /api/theme/toggle              -> 200 JSON toggles Obsidian Carbon Night <-> Alabaster Precision Day
 * - POST /api/theme/set                 -> 200 JSON sets explicit Night or Day theme mode
 * - POST /api/navigate                  -> 200 JSON switches active consumer surface
 * - POST /api/radar/campus-ring         -> 200 JSON toggles .edu Campus Ring filter
 * - POST /api/radar/curiosity-gate      -> 200 JSON locks/unlocks 3-second Mutual Curiosity Gate
 * - POST /api/radar/drop-flare          -> 200 JSON emits Zero-Slop live Flare capsule onto H3 Hex Radar
 * - POST /api/pod/quorum-hold           -> 200 JSON encodes binary FH frame & locks +15m Quorum Resonance
 * - POST /api/pod/message               -> 200 JSON appends kinematics-verified message to 45m Campfire Pod
 * - POST /api/pod/resonate              -> 200 JSON casts Double-Blind Resonate ballot (zero unilateral leak)
 * - POST /api/sync/evaluate             -> 200 JSON evaluates +-5s Soundtrack Synchronicity & Music Twin clusters
 * - POST /api/showdown/vote             -> 200 JSON casts 9:09 PM Showdown vote & updates Golden-Split + JSD
 * - POST /api/showdown/pod-pass/mint    -> 200 JSON mints 60-second single-use App Clip Pod Pass
 * - POST /api/showdown/pod-pass/redeem  -> 200 JSON redeems 60-second single-use App Clip Pod Pass
 * - POST /api/vault/seal                -> 200 JSON seals new AES-256-GCM Constellation Memory capsule
 * - POST /api/vault/open                -> 200 JSON decrypts AES-256-GCM Constellation Memory capsule live
 * - POST /api/vault/shred               -> 200 JSON executes 1-click CCPA/PIPEDA Crypto-Shredding
 * - POST /api/orbits/nominate           -> 200 JSON casts double-blind Inner Orbit nomination
 * - POST /api/orbits/open-door          -> 200 JSON arms 15m rotating Blind Open Door HMAC & Safe-Haven Midpoint
 * - POST /api/orbits/alibi              -> 200 JSON triggers CallKit Alibi rescue call
 * - POST /api/partner/bid               -> 200 JSON updates B2B Partner Cafe CPA bid ($3-$10) with tenant guard
 * - POST /api/partner/checkin           -> 200 JSON simulates Dual-Attested QR check-in vs <500ms bot trap
 * - GET  /                              -> 200 HTML Flagship Zero-Emoji Dual-Polarity Interactive Web Application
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

  const ssrNavButtons = snapshot.navigation
    .map(
      (item) => `<button type="button" class="nav-pill ${item.isActive ? 'active' : ''}" data-surface="${item.id}">
        <span class="nav-code">${escapeHtml(item.shortCode)}</span>
        <span class="nav-label">${escapeHtml(item.label)}</span>
        <span class="nav-meta">${escapeHtml(item.iconPlan.library)}:${escapeHtml(item.iconPlan.componentName)}</span>
      </button>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en" data-theme="${theme.mode}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>FLARE — Sovereign Real-Time Human Synchronicity &amp; B2B Partner Exchange</title>
  <style>
    :root {
      ${cssVarsInline}
      --bg-canvas: ${theme.colors.canvasBase};
      --bg-elev0: ${theme.colors.surface0};
      --bg-elev1: ${theme.colors.surface1};
      --bg-elev2: ${theme.colors.surface2};
      --bg-elev3: ${theme.colors.surface2};
      --txt-primary: ${theme.colors.textPrimary};
      --txt-secondary: ${theme.colors.textSecondary};
      --txt-muted: ${theme.colors.textTertiary};
      --bdr-subtle: ${theme.colors.borderSubtle};
      --bdr-strong: ${theme.colors.borderStrong};
      --acc-primary: ${theme.colors.accentPrimary};
      --acc-hover: ${theme.colors.accentPrimary};
      --acc-telemetry: ${theme.colors.accentTelemetry};
      --acc-showdown: ${theme.colors.accentShowdown};
      --st-safe: ${theme.colors.statusSafe};
      --st-warn: ${theme.colors.statusWarning};
      --st-danger: ${theme.colors.statusDanger};
      --font-sans: 'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      --font-mono: 'JetBrains Mono', 'Fira Code', Consolas, monospace;
    }

    html[data-theme="night"] {
      --bg-canvas: #07090E;
      --bg-elev0: #0B0E16;
      --bg-elev1: #111622;
      --bg-elev2: #171D2C;
      --bg-elev3: #1F273B;
      --txt-primary: #F8FAFC;
      --txt-secondary: #94A3B8;
      --txt-muted: #64748B;
      --bdr-subtle: rgba(148, 163, 184, 0.14);
      --bdr-strong: rgba(148, 163, 184, 0.28);
      --acc-primary: #F95A2C;
      --acc-hover: #FF6F43;
      --acc-telemetry: #0EA5E9;
      --acc-showdown: #9333EA;
      --st-safe: #10B981;
      --st-warn: #F59E0B;
      --st-danger: #EF4444;
    }

    html[data-theme="day"] {
      --bg-canvas: #F3F5F8;
      --bg-elev0: #FFFFFF;
      --bg-elev1: #F8FAFC;
      --bg-elev2: #EEF2F6;
      --bg-elev3: #E2E8F0;
      --txt-primary: #0F172A;
      --txt-secondary: #334155;
      --txt-muted: #64748B;
      --bdr-subtle: #CBD5E1;
      --bdr-strong: #94A3B8;
      --acc-primary: #D9380B;
      --acc-hover: #B82D06;
      --acc-telemetry: #0284C7;
      --acc-showdown: #7E22CE;
      --st-safe: #059669;
      --st-warn: #D97706;
      --st-danger: #DC2626;
    }

    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg-canvas);
      color: var(--txt-primary);
      font-family: var(--font-sans);
      line-height: 1.5;
      transition: background-color 180ms ease, color 180ms ease;
    }

    /* Top Enterprise Bar */
    .top-bar {
      position: sticky;
      top: 0;
      z-index: 100;
      background: var(--bg-elev0);
      border-bottom: 1px solid var(--bdr-subtle);
      padding: 12px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }

    .brand-cluster {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .brand-mark {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      background: linear-gradient(135deg, var(--acc-primary), #FF8A4C);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #FFFFFF;
      box-shadow: 0 4px 16px rgba(249, 90, 44, 0.28);
    }

    .brand-title {
      font-weight: 800;
      font-size: 16px;
      letter-spacing: -0.02em;
    }

    .brand-sub {
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--txt-secondary);
    }

    .dynamic-island-pill {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 6px 14px;
      border-radius: 999px;
      background: var(--bg-elev2);
      border: 1px solid var(--bdr-strong);
      font-family: var(--font-mono);
      font-size: 11px;
    }

    .pulse-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--st-safe);
      box-shadow: 0 0 0 4px rgba(16, 185, 129, 0.18);
    }

    .top-actions {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }

    .badge-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      border-radius: 8px;
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 600;
      background: var(--bg-elev1);
      border: 1px solid var(--bdr-subtle);
      color: var(--txt-secondary);
    }

    .badge-chip.safe {
      color: var(--st-safe);
      border-color: rgba(16, 185, 129, 0.35);
      background: rgba(16, 185, 129, 0.08);
    }

    .badge-chip.accent {
      color: var(--acc-primary);
      border-color: rgba(249, 90, 44, 0.35);
      background: rgba(249, 90, 44, 0.08);
    }

    .badge-chip.telemetry {
      color: var(--acc-telemetry);
      border-color: rgba(14, 165, 233, 0.35);
      background: rgba(14, 165, 233, 0.08);
    }

    .theme-switch {
      display: inline-flex;
      background: var(--bg-elev2);
      padding: 3px;
      border-radius: 10px;
      border: 1px solid var(--bdr-subtle);
    }

    .theme-btn {
      border: none;
      background: transparent;
      color: var(--txt-secondary);
      padding: 6px 12px;
      border-radius: 7px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .theme-btn.active {
      background: var(--acc-primary);
      color: #FFFFFF;
    }

    /* 7-Surface Navigation Rail */
    .surface-rail {
      background: var(--bg-elev1);
      border-bottom: 1px solid var(--bdr-subtle);
      padding: 10px 24px;
      display: flex;
      gap: 8px;
      overflow-x: auto;
    }

    .nav-pill {
      border: 1px solid var(--bdr-subtle);
      background: var(--bg-elev0);
      color: var(--txt-secondary);
      padding: 8px 14px;
      border-radius: 10px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-family: var(--font-sans);
      font-size: 12px;
      font-weight: 700;
      white-space: nowrap;
      transition: all 140ms ease;
    }

    .nav-pill:hover {
      border-color: var(--bdr-strong);
      color: var(--txt-primary);
    }

    .nav-pill.active {
      background: var(--bg-elev2);
      color: var(--txt-primary);
      border-color: var(--acc-primary);
      box-shadow: 0 0 0 1px var(--acc-primary);
    }

    .nav-code {
      font-family: var(--font-mono);
      font-size: 10px;
      padding: 2px 6px;
      border-radius: 5px;
      background: rgba(249, 90, 44, 0.14);
      color: var(--acc-primary);
    }

    .nav-meta {
      font-family: var(--font-mono);
      font-size: 10px;
      color: var(--txt-muted);
    }

    /* Main Workspace Grid */
    .workspace-shell {
      max-width: 1560px;
      margin: 0 auto;
      padding: 20px 24px 48px;
      display: grid;
      grid-template-columns: minmax(0, 1fr) 390px;
      gap: 22px;
      align-items: start;
    }

    @media (max-width: 1120px) {
      .workspace-shell {
        grid-template-columns: 1fr;
      }
    }

    .panel-card {
      background: var(--bg-elev1);
      border: 1px solid var(--bdr-subtle);
      border-radius: 16px;
      padding: 20px;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.14);
    }

    .panel-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      padding-bottom: 14px;
      margin-bottom: 18px;
      border-bottom: 1px solid var(--bdr-subtle);
      flex-wrap: wrap;
    }

    .panel-title {
      margin: 0;
      font-size: 19px;
      font-weight: 800;
      letter-spacing: -0.02em;
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .panel-subtitle {
      margin: 4px 0 0;
      font-size: 13px;
      color: var(--txt-secondary);
    }

    .grid-2 {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(310px, 1fr));
      gap: 16px;
    }

    .grid-3 {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
      gap: 14px;
    }

    .sub-card {
      background: var(--bg-elev0);
      border: 1px solid var(--bdr-subtle);
      border-radius: 12px;
      padding: 15px;
    }

    .sub-card-title {
      font-size: 13px;
      font-weight: 700;
      margin: 0 0 8px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .mono-val {
      font-family: var(--font-mono);
      font-size: 12px;
    }

    .btn {
      border: 1px solid var(--bdr-strong);
      background: var(--bg-elev2);
      color: var(--txt-primary);
      padding: 9px 15px;
      border-radius: 9px;
      font-family: var(--font-sans);
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      transition: all 140ms ease;
    }

    .btn:hover {
      border-color: var(--acc-primary);
    }

    .btn-primary {
      background: var(--acc-primary);
      border-color: var(--acc-primary);
      color: #FFFFFF;
    }

    .btn-primary:hover {
      background: var(--acc-hover);
    }

    .btn-safe {
      background: rgba(16, 185, 129, 0.14);
      border-color: var(--st-safe);
      color: var(--st-safe);
    }

    .btn-danger {
      background: rgba(239, 68, 68, 0.14);
      border-color: var(--st-danger);
      color: var(--st-danger);
    }

    .btn-telemetry {
      background: rgba(14, 165, 233, 0.14);
      border-color: var(--acc-telemetry);
      color: var(--acc-telemetry);
    }

    .input-field, .select-field, .textarea-field {
      width: 100%;
      background: var(--bg-elev1);
      border: 1px solid var(--bdr-strong);
      color: var(--txt-primary);
      padding: 9px 12px;
      border-radius: 8px;
      font-family: var(--font-sans);
      font-size: 13px;
    }

    .textarea-field {
      min-height: 70px;
      resize: vertical;
    }

    .field-label {
      display: block;
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--txt-secondary);
      margin-bottom: 5px;
      text-transform: uppercase;
    }

    /* Radar Canvas Box */
    .radar-stage {
      position: relative;
      background: radial-gradient(circle at 50% 50%, rgba(249, 90, 44, 0.10), transparent 72%), var(--bg-elev0);
      border: 1px solid var(--bdr-subtle);
      border-radius: 14px;
      padding: 14px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
    }

    #hexRadarCanvas {
      width: 100%;
      max-width: 480px;
      height: 300px;
      border-radius: 10px;
      background: rgba(7, 9, 14, 0.45);
      border: 1px solid var(--bdr-subtle);
    }

    html[data-theme="day"] #hexRadarCanvas {
      background: #E2E8F0;
    }

    /* Campfire Pod Table */
    .seat-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 12px;
    }

    .seat-card {
      padding: 14px;
      border-radius: 12px;
      background: var(--bg-elev0);
      border: 1px solid var(--bdr-subtle);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .seat-card.speaking {
      border-color: var(--st-safe);
      box-shadow: 0 0 0 1px rgba(16, 185, 129, 0.35);
    }

    .seat-card.mutual {
      border-color: var(--acc-primary);
      background: rgba(249, 90, 44, 0.06);
    }

    .chat-box {
      max-height: 220px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 10px;
      border-radius: 10px;
      background: var(--bg-elev1);
      border: 1px solid var(--bdr-subtle);
    }

    .chat-bubble {
      padding: 9px 12px;
      border-radius: 9px;
      background: var(--bg-elev0);
      border: 1px solid var(--bdr-subtle);
      font-size: 13px;
    }

    .progress-track {
      width: 100%;
      height: 12px;
      border-radius: 999px;
      background: var(--bg-elev2);
      overflow: hidden;
      display: flex;
      border: 1px solid var(--bdr-subtle);
    }

    .progress-fill-a {
      background: linear-gradient(90deg, var(--acc-primary), #FB923C);
      height: 100%;
      transition: width 240ms ease;
    }

    .progress-fill-b {
      background: linear-gradient(90deg, var(--acc-telemetry), var(--acc-showdown));
      height: 100%;
      transition: width 240ms ease;
    }

    .code-box {
      font-family: var(--font-mono);
      font-size: 11px;
      background: var(--bg-elev0);
      border: 1px solid var(--bdr-subtle);
      padding: 10px 12px;
      border-radius: 8px;
      color: var(--acc-telemetry);
      overflow-x: auto;
      word-break: break-all;
    }

    .toast-banner {
      margin-bottom: 14px;
      padding: 10px 14px;
      border-radius: 10px;
      border: 1px solid var(--acc-telemetry);
      background: rgba(14, 165, 233, 0.10);
      font-family: var(--font-mono);
      font-size: 12px;
      display: none;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .toast-banner.visible {
      display: flex;
    }

    .toast-banner.error {
      border-color: var(--st-danger);
      background: rgba(239, 68, 68, 0.12);
      color: var(--st-danger);
    }

    table.data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
    }

    table.data-table th, table.data-table td {
      padding: 10px;
      border-bottom: 1px solid var(--bdr-subtle);
      text-align: left;
    }

    table.data-table th {
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--txt-secondary);
      background: var(--bg-elev2);
    }
  </style>
</head>
<body>
  <!-- TOP SOVEREIGN BAR -->
  <header class="top-bar">
    <div class="brand-cluster">
      <div class="brand-mark">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polygon points="12 2 21 7 21 17 12 22 3 17 3 7 12 2"></polygon>
          <circle cx="12" cy="12" r="3"></circle>
        </svg>
      </div>
      <div>
        <div class="brand-title">FLARE CONSUMER WEB &amp; B2B EXCHANGE</div>
        <div class="brand-sub">SOVEREIGN SPATIAL SYNCHRONICITY ENGINE • ZERO-EMOJI VECTOR ARCHITECTURE</div>
      </div>
    </div>

    <div class="dynamic-island-pill" id="dynamicIslandBar">
      <span class="pulse-dot"></span>
      <span id="islandStatusText">H3 HEX CELL fh3:r9:-4191:1437 • POD TTL 44:12 • 9:09 SHOWDOWN ARMED</span>
    </div>

    <div class="top-actions">
      <span class="badge-chip safe" id="a11yBadge">
        WCAG ${a11y.primaryTextContrast}:1 (${a11y.passesWcagAa ? 'AAA PASS' : 'AA'})
      </span>
      <span class="badge-chip accent" id="sessionBadge">
        ${escapeHtml(snapshot.session?.displayName ?? 'Patron Vance')} • AURA ${snapshot.session?.trustAura ?? 92} • ${snapshot.session?.tier ?? 'PLUS'}
      </span>
      <div class="theme-switch" role="group" aria-label="Polarity Theme Switcher">
        <button type="button" class="theme-btn ${theme.mode === 'night' ? 'active' : ''}" id="btnThemeNight" onclick="window.flareApp.setTheme('night')">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>
          Obsidian Night
        </button>
        <button type="button" class="theme-btn ${theme.mode === 'day' ? 'active' : ''}" id="btnThemeDay" onclick="window.flareApp.setTheme('day')">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line></svg>
          Alabaster Day
        </button>
      </div>
    </div>
  </header>

  <!-- 7-SURFACE NAVIGATION RAIL -->
  <nav class="surface-rail" id="surfaceNavRail" aria-label="Consumer and Partner Surfaces">
    ${ssrNavButtons}
  </nav>

  <!-- MAIN WORKSPACE + RIGHT TELEMETRY INSPECTOR -->
  <main class="workspace-shell">
    <section>
      <div id="actionToast" class="toast-banner">
        <span id="actionToastText">Ready</span>
        <button type="button" class="btn" style="padding:3px 8px;font-size:10px;" onclick="window.flareApp.hideToast()">DISMISS</button>
      </div>
      <div id="activeSurfaceMount" class="panel-card">
        <!-- Populated dynamically and SSR-hydrated -->
        <div class="panel-header">
          <div>
            <h1 class="panel-title">FLARE Interactive Surface Engine</h1>
            <p class="panel-subtitle">Theme: <strong>${escapeHtml(theme.id)}</strong> | WCAG Primary Contrast: <strong>${a11y.primaryTextContrast}:1</strong></p>
          </div>
        </div>
      </div>
    </section>

    <!-- RIGHT ARCHITECTURAL & CRYPTOGRAPHIC INSPECTOR -->
    <aside class="panel-card" aria-label="Live Cryptographic and Spatial Telemetry">
      <div class="panel-header" style="margin-bottom:14px;padding-bottom:10px;">
        <div>
          <h2 class="panel-title" style="font-size:15px;">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="var(--acc-telemetry)" stroke-width="1.8">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline>
            </svg>
            LIVE PROTOCOL INSPECTOR
          </h2>
          <p class="panel-subtitle" style="font-size:11px;">Real-time server proof from @flare/shared &amp; @flare/ui-tokens</p>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:12px;">
        <div class="sub-card">
          <div class="sub-card-title">
            <span>H3 Spatial Privacy Cell (k-Ring=7)</span>
            <span class="badge-chip safe">120m FUZZED</span>
          </div>
          <div class="code-box" id="inspectorHexCell">${escapeHtml(snapshot.radar.centerCell.cellId)}</div>
        </div>

        <div class="sub-card">
          <div class="sub-card-title">
            <span>Binary Quorum Frame (FH 0x46 0x48)</span>
            <span class="badge-chip telemetry" id="inspectorQuorumBadge">${snapshot.pod.quorumLocked ? '+15M LOCKED' : '60HZ READY'}</span>
          </div>
          <div class="code-box" id="inspectorBinaryHex">${escapeHtml(snapshot.pod.lastBinaryHeartbeatHex)}</div>
        </div>

        <div class="sub-card">
          <div class="sub-card-title">
            <span>AES-256-GCM Vault Master DEK</span>
            <span class="badge-chip ${snapshot.vault.isCryptoShredded ? 'accent' : 'safe'}" id="inspectorVaultBadge">${snapshot.vault.isCryptoShredded ? 'SHREDDED' : 'SEALED'}</span>
          </div>
          <div class="code-box" id="inspectorVaultSalt">${escapeHtml(snapshot.vault.saltFingerprint)}</div>
        </div>

        <div class="sub-card">
          <div class="sub-card-title">
            <span>B2B Third-Place Safe-Haven CPA Exchange</span>
            <span class="badge-chip accent">$3.00 - $10.00</span>
          </div>
          <table class="data-table">
            <thead>
              <tr><th>Venue</th><th>Metro</th><th>CPA</th><th>Spend</th></tr>
            </thead>
            <tbody id="inspectorVenueTable">
              ${snapshot.partnerPortal.venues
                .map(
                  (v) => `<tr>
                    <td>${escapeHtml(v.venueName)}</td>
                    <td>${escapeHtml(v.metroCode)}</td>
                    <td>$${(v.cpaBidCents / 100).toFixed(2)}</td>
                    <td>$${(v.dailySpentCents / 100).toFixed(0)}/$${(v.dailyBudgetCents / 100).toFixed(0)}</td>
                  </tr>`,
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </aside>
  </main>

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

      function showToast(msg, isError) {
        const el = document.getElementById('actionToast');
        const txt = document.getElementById('actionToastText');
        if (!el || !txt) return;
        txt.textContent = msg;
        el.className = 'toast-banner visible' + (isError ? ' error' : '');
      }

      function hideToast() {
        const el = document.getElementById('actionToast');
        if (el) el.className = 'toast-banner';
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
        if (toastMsg) showToast(toastMsg, false);
      }

      function updateChrome() {
        document.documentElement.setAttribute('data-theme', state.theme);
        const btnNight = document.getElementById('btnThemeNight');
        const btnDay = document.getElementById('btnThemeDay');
        if (btnNight) btnNight.className = 'theme-btn ' + (state.theme === 'night' ? 'active' : '');
        if (btnDay) btnDay.className = 'theme-btn ' + (state.theme === 'day' ? 'active' : '');

        const a11yBadge = document.getElementById('a11yBadge');
        if (a11yBadge && state.accessibility) {
          a11yBadge.textContent = 'WCAG ' + state.accessibility.primaryTextContrast + ':1 (' + (state.accessibility.passesWcagAa ? 'AAA PASS' : 'AA') + ')';
        }

        const islandText = document.getElementById('islandStatusText');
        if (islandText) {
          islandText.textContent =
            'H3 ' + state.radar.centerCell.cellId +
            ' • POD TTL ' + fmtSec(state.pod.remainingSeconds) +
            (state.pod.quorumLocked ? ' (+15M QUORUM LOCKED)' : '') +
            ' • GOLDEN SPLIT ' + Math.round(state.showdown.split.ratioA * 100) + '/' + Math.round(state.showdown.split.ratioB * 100);
        }

        const navRail = document.getElementById('surfaceNavRail');
        if (navRail) {
          navRail.innerHTML = state.navigation.map(function(item) {
            return '<button type="button" class="nav-pill ' + (item.id === state.activeSurface ? 'active' : '') + '" onclick="window.flareApp.navigate(\\'' + item.id + '\\')">' +
              '<span class="nav-code">' + esc(item.shortCode) + '</span>' +
              '<span class="nav-label">' + esc(item.label) + '</span>' +
              '<span class="nav-meta">' + esc(item.iconPlan.library) + ':' + esc(item.iconPlan.componentName) + '</span>' +
            '</button>';
          }).join('');
        }

        const hexEl = document.getElementById('inspectorHexCell');
        if (hexEl) hexEl.textContent = state.radar.centerCell.cellId + ' (' + state.radar.ringCellCount + ' k-ring cells)';
        const qBadge = document.getElementById('inspectorQuorumBadge');
        if (qBadge) qBadge.textContent = state.pod.quorumLocked ? '+15M LOCKED' : '60HZ READY';
        const binEl = document.getElementById('inspectorBinaryHex');
        if (binEl) binEl.textContent = state.pod.lastBinaryHeartbeatHex;
        const vBadge = document.getElementById('inspectorVaultBadge');
        if (vBadge) vBadge.textContent = state.vault.isCryptoShredded ? 'SHREDDED' : 'AES-256-GCM';
        const vSalt = document.getElementById('inspectorVaultSalt');
        if (vSalt) vSalt.textContent = state.vault.saltFingerprint;

        const vTable = document.getElementById('inspectorVenueTable');
        if (vTable) {
          vTable.innerHTML = state.partnerPortal.venues.map(function(v) {
            return '<tr>' +
              '<td>' + esc(v.venueName) + '</td>' +
              '<td>' + esc(v.metroCode) + '</td>' +
              '<td>$' + (v.cpaBidCents / 100).toFixed(2) + '</td>' +
              '<td>$' + (v.dailySpentCents / 100).toFixed(0) + '/$' + (v.dailyBudgetCents / 100).toFixed(0) + '</td>' +
            '</tr>';
          }).join('');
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
          radarPulsePhase = (radarPulsePhase + 0.025) % (Math.PI * 2);
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          const cx = w / 2;
          const cy = h / 2;
          const isDay = state.theme === 'day';

          // Concentric range rings
          [42, 85, 125].forEach(function(r) {
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.strokeStyle = isDay ? 'rgba(15,23,42,0.14)' : 'rgba(148,163,184,0.16)';
            ctx.lineWidth = 1;
            ctx.stroke();
          });

          // Sonar expanding pulse
          const pulseRadius = 24 + ((radarPulsePhase / (Math.PI * 2)) * 110);
          ctx.beginPath();
          ctx.arc(cx, cy, pulseRadius, 0, Math.PI * 2);
          ctx.strokeStyle = state.radar.isCuriosityUnlocked ? 'rgba(16, 185, 129, 0.45)' : 'rgba(249, 90, 44, 0.55)';
          ctx.lineWidth = 2;
          ctx.stroke();

          // Draw 7 k-Ring Hexagons
          const offsets = [
            [0, 0],
            [0, -64],
            [56, -32],
            [56, 32],
            [0, 64],
            [-56, 32],
            [-56, -32],
          ];

          offsets.forEach(function(off, idx) {
            const hx = cx + off[0];
            const hy = cy + off[1];
            const rad = 28;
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
              : (state.radar.campusRingActive ? 'rgba(14, 165, 233, 0.14)' : 'rgba(148, 163, 184, 0.08)');
            ctx.fill();
            ctx.strokeStyle = idx === 0 ? '#F95A2C' : (isDay ? '#64748B' : 'rgba(148,163,184,0.38)');
            ctx.lineWidth = idx === 0 ? 2 : 1.2;
            ctx.stroke();

            // Node indicator inside hex
            const cap = state.radar.capsules[idx];
            if (cap) {
              ctx.beginPath();
              ctx.arc(hx, hy, 6, 0, Math.PI * 2);
              ctx.fillStyle = cap.campusOnly ? '#0EA5E9' : '#10B981';
              ctx.fill();
            }
          });

          radarAnimFrame = requestAnimationFrame(renderTick);
        }
        renderTick();
      }

      function renderRadarSurface() {
        const r = state.radar;
        const capsulesHtml = r.capsules.map(function(c) {
          const bodyText = r.isCuriosityUnlocked ? c.unlockedTopic : c.maskedPreview;
          return '<div class="sub-card" style="border-left:3px solid ' + (c.campusOnly ? 'var(--acc-telemetry)' : 'var(--acc-primary)') + ';">' +
            '<div class="sub-card-title">' +
              '<span>' + esc(c.title) + '</span>' +
              '<span class="badge-chip ' + (c.campusOnly ? 'telemetry' : 'accent') + '">' + esc(c.modality) + ' • ' + c.participantCount + ' LIVE</span>' +
            '</div>' +
            '<p style="margin:6px 0 10px;font-size:13px;color:' + (r.isCuriosityUnlocked ? 'var(--txt-primary)' : 'var(--txt-secondary)') + ';">' +
              esc(bodyText) +
            '</p>' +
            '<div style="display:flex;justify-content:space-between;align-items:center;font-family:var(--font-mono);font-size:11px;color:var(--txt-muted);">' +
              '<span>CELL ' + esc(c.cellId) + ' • ' + c.distanceMiles + ' MI</span>' +
              '<button type="button" class="btn" style="padding:4px 10px;font-size:11px;" onclick="window.flareApp.navigate(\\'pod-room\\')">ENTER 45M POD</button>' +
            '</div>' +
          '</div>';
        }).join('');

        return '<div class="panel-header">' +
          '<div>' +
            '<h1 class="panel-title">01. 3D Spatial Hex Radar &amp; Mutual Curiosity Gate</h1>' +
            '<p class="panel-subtitle">Anti-Voyeur Discovery: Nearby capsules remain masked until you unlock the 3-second Mutual Reality Gate or drop a live Flare.</p>' +
          '</div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
            '<button type="button" class="btn ' + (r.campusRingActive ? 'btn-telemetry' : '') + '" onclick="window.flareApp.toggleCampusRing()">' +
              (r.campusRingActive ? '.EDU CAMPUS RING: ACTIVE (UTEXAS.EDU)' : 'FILTER .EDU CAMPUS RING') +
            '</button>' +
            '<button type="button" class="btn ' + (r.isCuriosityUnlocked ? 'btn-safe' : 'btn-primary') + '" onclick="window.flareApp.toggleCuriosityGate(' + (!r.isCuriosityUnlocked) + ')">' +
              (r.isCuriosityUnlocked ? 'MUTUAL CURIOSITY GATE: UNLOCKED (3.5s)' : 'HOLD 3S MUTUAL CURIOSITY GATE TO UNLOCK') +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div class="grid-2">' +
          '<div class="radar-stage">' +
            '<canvas id="hexRadarCanvas" width="460" height="280"></canvas>' +
            '<div style="display:flex;justify-content:space-between;width:100%;font-family:var(--font-mono);font-size:11px;color:var(--txt-secondary);">' +
              '<span>CENTER: ' + esc(r.centerCell.cellId) + '</span>' +
              '<span>K-RING CELLS: ' + r.ringCellCount + '</span>' +
              '<span>STATUS: ' + (r.isCuriosityUnlocked ? 'REALITY UNLOCKED' : 'MASKED') + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="sub-card">' +
            '<div class="sub-card-title">' +
              '<span>Drop Live Zero-Slop Flare (Unlocks Radar)</span>' +
              '<span class="badge-chip safe">ENCLAVE ATTESTED</span>' +
            '</div>' +
            '<div style="display:flex;flex-direction:column;gap:10px;">' +
              '<div>' +
                '<label class="field-label" for="flareDropTopic">Live Spontaneous Thought / Activity (No Gallery Uploads)</label>' +
                '<textarea id="flareDropTopic" class="textarea-field" placeholder="e.g., Grabbing late espresso at Halcyon 4th St — 2 seats open for builders..."></textarea>' +
              '</div>' +
              '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">' +
                '<div>' +
                  '<label class="field-label" for="flareDropModality">Capture Modality</label>' +
                  '<select id="flareDropModality" class="select-field">' +
                    '<option value="VOICE_WAVEFORM">15s Ambient Voice Waveform</option>' +
                    '<option value="DUAL_LIVE_LENS">Dual-Camera Live Lens</option>' +
                    '<option value="LIVE_KEYSTROKE">Kinematics-Verified Keystroke</option>' +
                  '</select>' +
                '</div>' +
                '<div>' +
                  '<label class="field-label" for="flareDropScope">Discovery Ring</label>' +
                  '<select id="flareDropScope" class="select-field">' +
                    '<option value="city">Austin Metro H3 Neighborhood</option>' +
                    '<option value="campus">UT Austin .edu Campus Ring Only</option>' +
                  '</select>' +
                '</div>' +
              '</div>' +
              '<button type="button" class="btn btn-primary" onclick="window.flareApp.submitFlareDrop()">EMIT LIVE FLARE CAPSULE &amp; UNLOCK RADAR</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<h3 style="font-size:14px;margin:20px 0 10px;">Active Nearby H3 Capsules (' + r.capsules.length + ')</h3>' +
        '<div class="grid-3">' + capsulesHtml + '</div>';
      }

      function renderPodSurface() {
        const p = state.pod;
        const seatsHtml = p.participants.map(function(member) {
          const isMe = member.role === 'Host' || member.displayName.indexOf('You') === 0;
          return '<div class="seat-card ' + (member.isSpeaking ? 'speaking ' : '') + (member.isMutualSpark ? 'mutual' : '') + '">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;">' +
              '<strong>' + esc(member.displayName) + '</strong>' +
              '<span class="badge-chip ' + (member.isMutualSpark ? 'accent' : 'telemetry') + '">' + esc(member.archetype) + '</span>' +
            '</div>' +
            '<div class="mono-val" style="color:var(--txt-secondary);">' +
              'Azimuth: ' + member.azimuthDeg + ' deg • Stereo Pan: ' + member.stereoPan + ' • Aura: ' + member.trustAura +
            '</div>' +
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;">' +
              '<span class="mono-val" style="font-size:11px;color:' + (member.isMutualSpark ? 'var(--acc-primary)' : 'var(--txt-muted)') + ';">' +
                (member.isMutualSpark ? 'MUTUAL SPARK MINTED' : (member.myResonateCast ? 'BALLOT SEALED (ZERO-LEAK)' : 'Spatial Audio Active')) +
              '</span>' +
              (!isMe
                ? '<button type="button" class="btn ' + (member.isMutualSpark ? 'btn-primary' : (member.myResonateCast ? 'btn-safe' : '')) + '" style="padding:5px 10px;font-size:11px;" onclick="window.flareApp.castResonate(\\'' + member.userId + '\\')">' +
                    (member.isMutualSpark ? 'SPARK LOCKED' : (member.myResonateCast ? 'RESONATE CAST' : 'DOUBLE-BLIND RESONATE')) +
                  '</button>'
                : '<span class="badge-chip safe">HOST SEAT</span>') +
            '</div>' +
          '</div>';
        }).join('');

        const chatHtml = p.messages.map(function(m) {
          return '<div class="chat-bubble">' +
            '<div style="display:flex;justify-content:space-between;font-size:11px;color:var(--txt-secondary);margin-bottom:3px;">' +
              '<strong>' + esc(m.senderName) + ' (' + esc(m.senderRole) + ')</strong>' +
              '<span class="mono-val">' + esc(m.sentAtLabel) + ' • KINEMATICS OK</span>' +
            '</div>' +
            '<div>' + esc(m.text) + '</div>' +
          '</div>';
        }).join('');

        return '<div class="panel-header">' +
          '<div>' +
            '<h1 class="panel-title">02. 45-Minute Ephemeral Campfire Pod &amp; Binary Quorum Orb</h1>' +
            '<p class="panel-subtitle">Micro-Community of 4-6 Humans • 360-Deg Spatial Audio Panning • Zero-Leak Double-Blind Resonate</p>' +
          '</div>' +
          '<div style="display:flex;gap:10px;align-items:center;">' +
            '<span class="badge-chip ' + (p.quorumLocked ? 'safe' : 'accent') + '" style="font-size:13px;padding:7px 12px;">' +
              'POD TTL: ' + fmtSec(p.remainingSeconds) + (p.quorumLocked ? ' (+15:00 QUORUM LOCKED)' : '') +
            '</span>' +
            '<button type="button" class="btn ' + (p.quorumLocked ? 'btn-safe' : 'btn-primary') + '" onclick="window.flareApp.triggerQuorumHold()">' +
              (p.quorumLocked ? 'QUORUM RESONANCE LOCKED (FH 0x46 0x48)' : 'HOLD QUORUM HEARTBEAT ORB (+15M)') +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div class="sub-card" style="margin-bottom:16px;border-color:var(--acc-telemetry);background:rgba(14,165,233,0.08);">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">' +
            '<div>' +
              '<strong>COSMIC GLITCH PROXIMITY ALERT (&lt;15ft Prior Path Crossing)</strong>' +
              '<div style="font-size:12px;color:var(--txt-secondary);">You and <strong>Maya Lin</strong> crossed paths within 15ft at 09:14 AM near Caffe Medici Guadalupe before colliding in this pod.</div>' +
            '</div>' +
            '<span class="badge-chip telemetry">HEX PROOF VERIFIED</span>' +
          '</div>' +
        '</div>' +
        '<div class="grid-2">' +
          '<div>' +
            '<h3 style="font-size:14px;margin:0 0 10px;">360-Deg Spatial Campfire Seating (4/6 Seats Active)</h3>' +
            '<div class="seat-grid">' + seatsHtml + '</div>' +
          '</div>' +
          '<div class="sub-card">' +
            '<div class="sub-card-title">' +
              '<span>Ephemeral Campfire Stream (Auto-Destructs at TTL 00:00)</span>' +
              '<span class="badge-chip safe">E2E EPHEMERAL</span>' +
            '</div>' +
            '<div class="chat-box">' + chatHtml + '</div>' +
            '<div style="display:flex;gap:8px;margin-top:10px;">' +
              '<input id="podChatInput" type="text" class="input-field" placeholder="Send live message to campfire pod..." />' +
              '<button type="button" class="btn btn-primary" onclick="window.flareApp.sendPodMessage()">SEND</button>' +
            '</div>' +
          '</div>' +
        '</div>';
      }

      function renderSoundtrackSurface() {
        const s = syncState;
        return '<div class="panel-header">' +
          '<div>' +
            '<h1 class="panel-title">03. +-5-Second Soundtrack Synchronicity &amp; Music Twin Pods</h1>' +
            '<p class="panel-subtitle">Matches humans across the city listening to the exact same ISRC track within a strict +-5.0 second playback offset window.</p>' +
          '</div>' +
          '<span class="badge-chip ' + (s.isSynced ? 'safe' : 'accent') + '" style="font-size:13px;">' +
            (s.isSynced ? 'MUSIC TWIN SYNC LOCKED (DELTA ' + s.offsetDeltaSec.toFixed(1) + 's)' : 'OFFSET OUTSIDE +-5.0s WINDOW (' + s.offsetDeltaSec.toFixed(1) + 's)') +
          '</span>' +
        '</div>' +
        '<div class="grid-2">' +
          '<div class="sub-card">' +
            '<div class="sub-card-title"><span>Live ISRC &amp; Playback Offset Comparator</span><span class="badge-chip telemetry">+-5.0S WINDOW</span></div>' +
            '<div style="display:flex;flex-direction:column;gap:12px;">' +
              '<div>' +
                '<label class="field-label" for="syncMyIsrc">Your Active Track (ISRC Code)</label>' +
                '<select id="syncMyIsrc" class="select-field">' +
                  '<option value="USRC17607839">Khruangbin — Time (You and I) [ISRC: USRC17607839]</option>' +
                  '<option value="GBUM71505078">Bicep — Glue [ISRC: GBUM71505078]</option>' +
                  '<option value="USUM72214920">Fred again.. — Delilah [ISRC: USUM72214920]</option>' +
                '</select>' +
              '</div>' +
              '<div>' +
                '<label class="field-label" for="syncMyOffset">Your Playback Position (Seconds)</label>' +
                '<input id="syncMyOffset" type="number" step="0.5" class="input-field" value="132.4" />' +
              '</div>' +
              '<div>' +
                '<label class="field-label" for="syncPeerOffset">Nearby Peer Playback Position (Seconds)</label>' +
                '<input id="syncPeerOffset" type="number" step="0.5" class="input-field" value="134.2" />' +
              '</div>' +
              '<button type="button" class="btn btn-primary" onclick="window.flareApp.evaluateSoundtrack()">EVALUATE +-5S SOUNDTRACK SYNCHRONICITY</button>' +
            '</div>' +
          '</div>' +
          '<div class="sub-card">' +
            '<div class="sub-card-title"><span>Synchronicity Telemetry &amp; Twin Cluster</span><span class="badge-chip safe">' + s.activeClusterCount + ' ACTIVE CLUSTER</span></div>' +
            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px;">' +
              '<div class="sub-card" style="background:var(--bg-elev1);">' +
                '<div class="field-label">Playback Offset Delta</div>' +
                '<div style="font-size:22px;font-weight:800;font-family:var(--font-mono);color:' + (s.isSynced ? 'var(--st-safe)' : 'var(--st-danger)') + ';">' + s.offsetDeltaSec.toFixed(2) + 's</div>' +
              '</div>' +
              '<div class="sub-card" style="background:var(--bg-elev1);">' +
                '<div class="field-label">Normalized ISRC</div>' +
                '<div style="font-size:16px;font-weight:800;font-family:var(--font-mono);">' + esc(s.normalizedIsrc || 'MISMATCH') + '</div>' +
              '</div>' +
            '</div>' +
            '<p style="font-size:13px;color:var(--txt-secondary);margin:0 0 12px;">' +
              (s.isSynced
                ? '3 listeners in Austin H3 ring are within +-5.0 seconds on this track. Instant Music Twin Campfire Pod unlocked.'
                : 'Playback offset exceeds +-5.0 seconds. Adjust peer offset within 5 seconds of your position to lock a Music Twin Pod.') +
            '</p>' +
            '<button type="button" class="btn btn-telemetry" onclick="window.flareApp.navigate(\\'pod-room\\')">JOIN MUSIC TWIN CAMPFIRE POD</button>' +
          '</div>' +
        '</div>';
      }

      function renderShowdownSurface() {
        const sh = state.showdown;
        const pctA = Math.round(sh.split.ratioA * 100);
        const pctB = 100 - pctA;
        return '<div class="panel-header">' +
          '<div>' +
            '<h1 class="panel-title">04. 9:09 PM City Cultural Showdown &amp; 60s App Clip Pod Pass</h1>' +
            '<p class="panel-subtitle">Daily 180-second city-wide philosophical dilemma that splits the metro into balanced 50/50 cross-perspective pods.</p>' +
          '</div>' +
          '<span class="badge-chip ' + (sh.split.isGoldenSplit ? 'safe' : 'accent') + '">' +
            'GOLDEN SPLIT: ' + pctA + '% / ' + pctB + '% • JSD ' + sh.districtJsd.toFixed(4) +
          '</span>' +
        '</div>' +
        '<div class="sub-card" style="margin-bottom:16px;">' +
          '<div class="sub-card-title">' +
            '<span>TONIGHT AT 9:09 PM CST • AUSTIN METRO DILEMMA (#ATX-909)</span>' +
            '<span class="badge-chip telemetry">' + (sh.VotesA || sh.votesA) + (sh.votesB) + ' VERIFIED BALLOTS</span>' +
          '</div>' +
          '<h2 style="font-size:18px;margin:8px 0 14px;">"If an AI could predict your most compatible lifelong third-place crew, would you want the introduction or prefer pure human chance?"</h2>' +
          '<div class="progress-track" style="margin-bottom:12px;">' +
            '<div class="progress-fill-a" style="width:' + pctA + '%;"></div>' +
            '<div class="progress-fill-b" style="width:' + pctB + '%;"></div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">' +
            '<button type="button" class="btn ' + (sh.myChoice === 'A' ? 'btn-primary' : '') + '" onclick="window.flareApp.voteShowdown(\\'A\\')">' +
              'VOTE OPTION A: ARCHITECTED COLLISION (' + sh.votesA + ' votes • ' + pctA + '%)' +
            '</button>' +
            '<button type="button" class="btn ' + (sh.myChoice === 'B' ? 'btn-telemetry' : '') + '" onclick="window.flareApp.voteShowdown(\\'B\\')">' +
              'VOTE OPTION B: PURE HUMAN CHANCE (' + sh.votesB + ' votes • ' + pctB + '%)' +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div class="grid-2">' +
          '<div class="sub-card">' +
            '<div class="sub-card-title"><span>District Polarization &amp; Empirical-Bayes Balance</span><span class="badge-chip safe">JSD ' + sh.districtJsd.toFixed(4) + '</span></div>' +
            '<table class="data-table">' +
              '<thead><tr><th>Austin District</th><th>Option A</th><th>Option B</th><th>Pod Pairing</th></tr></thead>' +
              '<tbody>' +
                '<tr><td>Downtown / 4th St</td><td>44%</td><td>56%</td><td>2A + 2B Balanced</td></tr>' +
                '<tr><td>UT Guadalupe Campus</td><td>63%</td><td>37%</td><td>2A + 2B Balanced</td></tr>' +
                '<tr><td>East Austin</td><td>51%</td><td>49%</td><td>2A + 2B Balanced</td></tr>' +
                '<tr><td>South Congress</td><td>47%</td><td>53%</td><td>2A + 2B Balanced</td></tr>' +
              '</tbody>' +
            '</table>' +
          '</div>' +
          '<div class="sub-card">' +
            '<div class="sub-card-title"><span>60-Second Self-Destructing App Clip / Instant Pod Pass</span><span class="badge-chip accent">SINGLE-USE SHA-256</span></div>' +
            '<p style="font-size:12px;color:var(--txt-secondary);margin:0 0 10px;">Mint a 60-second cryptographic invite token to bring a real-life friend directly into your 9:09 afterparty pod without an account wall.</p>' +
            '<div class="code-box" style="margin-bottom:10px;">' +
              (sh.activePodPass
                ? 'PASS ID: ' + esc(sh.activePodPass.passId) + ' | HASH: ' + esc(sh.activePodPass.passTokenHash.slice(0, 24)) + '... | STATUS: ' + (sh.activePodPassRedeemed ? 'REDEEMED (LOCKED)' : 'ACTIVE (60S TTL)')
                : 'No active Pod Pass minted yet. Click Mint below.') +
            '</div>' +
            '<div style="display:flex;gap:8px;">' +
              '<button type="button" class="btn btn-primary" onclick="window.flareApp.mintPodPass()">MINT 60S POD PASS</button>' +
              '<button type="button" class="btn btn-safe" onclick="window.flareApp.redeemPodPass()">REDEEM / TEST REPLAY GUARD</button>' +
            '</div>' +
          '</div>' +
        '</div>';
      }

      function renderVaultSurface() {
        const v = state.vault;
        const cardsHtml = v.capsules.map(function(c) {
          const isOpened = lastDecryptedMemory && lastDecryptedMemory.memoryId === c.memoryId;
          return '<div class="sub-card">' +
            '<div class="sub-card-title">' +
              '<span>' + esc(c.peerDisplayName) + ' @ ' + esc(c.venueName) + '</span>' +
              '<span class="badge-chip ' + (c.isShredded ? 'accent' : 'safe') + '">' + (c.isShredded ? 'SHREDDED (0x00)' : 'AES-256-GCM') + '</span>' +
            '</div>' +
            '<div style="font-size:11px;font-family:var(--font-mono);color:var(--txt-secondary);margin-bottom:8px;">' +
              esc(c.createdLabel) + ' • CELL ' + esc(c.spatialCellId) + ' • KIND: ' + esc(c.memoryKind) +
            '</div>' +
            '<div class="code-box" style="margin-bottom:10px;">' +
              'IV: ' + esc(c.sealed.ivHex) + ' | TAG: ' + esc(c.sealed.authTagHex) +
            '</div>' +
            (isOpened
              ? '<div style="padding:10px;border-radius:8px;background:rgba(16,185,129,0.12);border:1px solid var(--st-safe);font-size:13px;margin-bottom:10px;">' +
                  '<strong>DECRYPTED PLAINTEXT:</strong> ' + esc(lastDecryptedMemory.decryptedText) +
                '</div>'
              : '') +
            '<button type="button" class="btn ' + (c.isShredded ? 'btn-danger' : 'btn-telemetry') + '" style="width:100%;" onclick="window.flareApp.openVaultCapsule(\\'' + c.memoryId + '\\')">' +
              (c.isShredded ? 'ATTEMPT DECRYPTION (PROVE CRYPTO-SHRED)' : 'DECRYPT &amp; OPEN CAPSULE WITH MASTER DEK') +
            '</button>' +
          '</div>';
        }).join('');

        return '<div class="panel-header">' +
          '<div>' +
            '<h1 class="panel-title">05. Private Constellation Memory Vault (AES-256-GCM)</h1>' +
            '<p class="panel-subtitle">Zero Public Leaderboards: Every IRL collision artifact is sealed with your per-user HKDF Master DEK and can be permanently crypto-shredded in 1 click.</p>' +
          '</div>' +
          '<button type="button" class="btn btn-danger" onclick="window.flareApp.shredVault()">' +
            '1-CLICK CCPA/PIPEDA CRYPTO-SHRED ALL KEYS' +
          '</button>' +
        '</div>' +
        '<div class="grid-2" style="margin-bottom:18px;">' +
          '<div class="sub-card">' +
            '<div class="sub-card-title"><span>Seal New AES-256-GCM Constellation Memory</span><span class="badge-chip safe">HKDF-SHA256</span></div>' +
            '<div style="display:flex;flex-direction:column;gap:10px;">' +
              '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">' +
                '<div>' +
                  '<label class="field-label" for="vaultPeerName">Met With (Peer)</label>' +
                  '<input id="vaultPeerName" class="input-field" value="Maya Lin" />' +
                '</div>' +
                '<div>' +
                  '<label class="field-label" for="vaultVenueName">Third-Place Safe Haven</label>' +
                  '<input id="vaultVenueName" class="input-field" value="Halcyon Coffee &amp; Lounge (4th St)" />' +
                '</div>' +
              '</div>' +
              '<div>' +
                '<label class="field-label" for="vaultReflection">Private Ambient Note (Encrypted at Rest)</label>' +
                '<input id="vaultReflection" class="input-field" value="Sketched distributed consensus on a napkin until midnight." />' +
              '</div>' +
              '<button type="button" class="btn btn-primary" onclick="window.flareApp.sealVaultCapsule()">SEAL NEW AES-256-GCM CAPSULE</button>' +
            '</div>' +
          '</div>' +
          '<div class="sub-card">' +
            '<div class="sub-card-title"><span>Cryptographic Sovereignty Status</span><span class="badge-chip ' + (v.isCryptoShredded ? 'accent' : 'safe') + '">' + (v.isCryptoShredded ? 'SHREDDED' : 'ACTIVE DEK') + '</span></div>' +
            '<p style="font-size:13px;color:var(--txt-secondary);margin:0 0 10px;">' +
              (v.isCryptoShredded
                ? 'Master DEK salt has been permanently zeroed and all GCM Auth-Tags wiped. Ciphertext is mathematically unrecoverable.'
                : 'Your Master DEK salt is intact in the hardware enclave. You can decrypt your capsules or trigger irreversible crypto-shredding.') +
            '</p>' +
            '<div class="code-box">ACTIVE SALT FINGERPRINT: ' + esc(v.saltFingerprint) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="grid-2">' + cardsHtml + '</div>';
      }

      function renderOrbitsSurface() {
        const o = state.orbits;
        const peersHtml = o.peers.map(function(p) {
          return '<div class="sub-card">' +
            '<div class="sub-card-title">' +
              '<span>' + esc(p.displayName) + '</span>' +
              '<span class="badge-chip ' + (p.tier === 'INNER' ? 'accent' : 'telemetry') + '">' + esc(p.tier) + ' ORBIT • ' + p.verifiedCollisions + ' COLLISIONS</span>' +
            '</div>' +
            '<p style="font-size:12px;color:var(--txt-secondary);margin:4px 0 10px;">' + esc(p.statusBeacon) + '</p>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
              (p.tier !== 'INNER'
                ? '<button type="button" class="btn ' + (p.nominatedForInner ? 'btn-safe' : '') + '" style="font-size:11px;padding:6px 10px;" onclick="window.flareApp.nominateOrbit(\\'' + p.peerId + '\\')">' +
                    (p.nominatedForInner ? 'NOMINATION SEALED (ZERO-LEAK)' : 'NOMINATE FOR INNER ORBIT') +
                  '</button>'
                : '<span class="badge-chip safe">MUTUAL INNER ORBIT</span>') +
              '<button type="button" class="btn btn-primary" style="font-size:11px;padding:6px 10px;" onclick="window.flareApp.armOpenDoor(\\'' + p.peerId + '\\')">ARM BLIND OPEN DOOR</button>' +
            '</div>' +
          '</div>';
        }).join('');

        return '<div class="panel-header">' +
          '<div>' +
            '<h1 class="panel-title">06. Concentric Orbits (15/150 Dunbar Cap), Blind Open Door &amp; CallKit Alibi</h1>' +
            '<p class="panel-subtitle">Anti-scroll relationship topology with rotating 15m HMAC Blind Open Door beacons, Isochrone Safe-Haven Midpoints, and 1-tap CallKit Alibi rescue.</p>' +
          '</div>' +
          '<span class="badge-chip safe">INNER CAP: ' + o.innerMax + ' • OUTER CAP: ' + o.outerMax + '</span>' +
        '</div>' +
        '<div class="grid-3" style="margin-bottom:18px;">' + peersHtml + '</div>' +
        '<div class="grid-2">' +
          '<div class="sub-card">' +
            '<div class="sub-card-title"><span>Double-Blind Open Door &amp; Isochrone Fair Midpoint</span><span class="badge-chip telemetry">15M ROTATING HMAC</span></div>' +
            (o.activeOpenDoorBeacon
              ? '<div style="display:flex;flex-direction:column;gap:8px;">' +
                  '<div><strong>Matched Inner Peer:</strong> ' + esc(o.activeOpenDoorBeacon.peerName) + ' (' + esc(o.activeOpenDoorBeacon.intent) + ')</div>' +
                  '<div><strong>Isochrone Fair Safe-Haven:</strong> ' + esc(o.activeOpenDoorBeacon.midpointVenueName) + ' — ' + esc(o.activeOpenDoorBeacon.midpointAddress) + '</div>' +
                  '<div><strong>Your Travel Time:</strong> ' + o.activeOpenDoorBeacon.myTravelMinutes + ' mins walk (Peer coordinates never exposed) • Perk: ' + esc(o.activeOpenDoorBeacon.midpointPerk) + '</div>' +
                  '<div class="code-box">EPOCH ' + o.activeOpenDoorBeacon.epochSlot + ' | BLIND HMAC: ' + esc(o.activeOpenDoorBeacon.blindTokenHex) + '</div>' +
                '</div>'
              : '<p style="font-size:13px;color:var(--txt-secondary);">Click "ARM BLIND OPEN DOOR" on any Orbit peer card above to compute a rotating 15m blind pair token and Isochrone Fair-Midpoint Safe-Haven cafe.</p>') +
          '</div>' +
          '<div class="sub-card">' +
            '<div class="sub-card-title"><span>Guardian Safety Shield &amp; CallKit Alibi Rescue</span><span class="badge-chip accent">&lt;300MS AUDIO</span></div>' +
            '<p style="font-size:12px;color:var(--txt-secondary);margin:0 0 10px;">Need a graceful exit from any IRL interaction? Trigger a realistic incoming system phone call with contextual voice script.</p>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">' +
              '<button type="button" class="btn btn-primary" onclick="window.flareApp.triggerAlibi(\\'MOM\\')">CALL FROM MOM</button>' +
              '<button type="button" class="btn btn-telemetry" onclick="window.flareApp.triggerAlibi(\\'ROOMMATE\\')">CALL FROM ROOMMATE</button>' +
              '<button type="button" class="btn" onclick="window.flareApp.triggerAlibi(\\'TEAM_LEAD\\')">P1 ON-CALL LEAD</button>' +
            '</div>' +
            (o.activeAlibiCall
              ? '<div style="padding:12px;border-radius:10px;background:rgba(249,90,44,0.12);border:1px solid var(--acc-primary);">' +
                  '<div style="display:flex;justify-content:space-between;font-weight:800;margin-bottom:4px;">' +
                    '<span>INCOMING CALL: ' + esc(o.activeAlibiCall.callerLabel) + '</span>' +
                    '<span class="mono-val">' + esc(o.activeAlibiCall.triggeredAtLabel) + '</span>' +
                  '</div>' +
                  '<div style="font-size:13px;font-style:italic;">"' + esc(o.activeAlibiCall.openingLine) + '"</div>' +
                '</div>'
              : '') +
          '</div>' +
        '</div>';
      }

      function renderPartnerSurface() {
        const pp = state.partnerPortal;
        const venueCards = pp.venues.map(function(v) {
          const isOwned = v.ownerUserId === partnerCallerMode;
          return '<div class="sub-card">' +
            '<div class="sub-card-title">' +
              '<span>' + esc(v.venueName) + ' (' + esc(v.metroCode) + ')</span>' +
              '<span class="badge-chip ' + (isOwned ? 'safe' : 'accent') + '">' + (isOwned ? 'OWNER TENANT' : 'FOREIGN TENANT') + '</span>' +
            '</div>' +
            '<div class="mono-val" style="color:var(--txt-secondary);margin-bottom:10px;">' +
              'CELL ' + esc(v.spatialCellId) + ' • CHECK-INS: ' + v.totalCheckins + ' • FRAUD BLOCKED: ' + v.fraudBlockedCount +
            '</div>' +
            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px;">' +
              '<div class="sub-card" style="background:var(--bg-elev1);padding:10px;">' +
                '<div class="field-label">Active CPA Bid</div>' +
                '<div style="font-size:18px;font-weight:800;font-family:var(--font-mono);color:var(--acc-primary);">$' + (v.cpaBidCents / 100).toFixed(2) + '</div>' +
              '</div>' +
              '<div class="sub-card" style="background:var(--bg-elev1);padding:10px;">' +
                '<div class="field-label">Daily Budget Pacing</div>' +
                '<div style="font-size:14px;font-weight:800;font-family:var(--font-mono);">$' + (v.dailySpentCents / 100).toFixed(2) + ' / $' + (v.dailyBudgetCents / 100).toFixed(2) + '</div>' +
              '</div>' +
            '</div>' +
            '<div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;">' +
              '<input id="bidInput_' + v.venueId + '" type="number" min="300" max="1000" step="50" class="input-field" value="' + v.cpaBidCents + '" />' +
              '<button type="button" class="btn btn-primary" onclick="window.flareApp.updatePartnerBid(\\'' + v.venueId + '\\')">UPDATE CPA (CENTS)</button>' +
            '</div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
              '<button type="button" class="btn btn-safe" style="font-size:11px;flex:1;" onclick="window.flareApp.simulateCheckin(\\'' + v.venueId + '\\', 1800)">VALID QR CHECK-IN (1.8S)</button>' +
              '<button type="button" class="btn btn-danger" style="font-size:11px;flex:1;" onclick="window.flareApp.simulateCheckin(\\'' + v.venueId + '\\', 120)">BOT REPLAY ATTACK (120MS)</button>' +
            '</div>' +
          '</div>';
        }).join('');

        return '<div class="panel-header">' +
          '<div>' +
            '<h1 class="panel-title">07. B2B Third-Place Safe-Haven CPA Exchange ($3.00 - $10.00)</h1>' +
            '<p class="panel-subtitle">Zero Surveillance Ads: Cafes, bookstores, and lounges bid solely for verified Dual-Attested IRL foot traffic with strict tenant isolation.</p>' +
          '</div>' +
          '<div style="display:flex;gap:8px;align-items:center;">' +
            '<span class="field-label" style="margin:0;">Active Caller Identity:</span>' +
            '<select id="partnerCallerSelect" class="select-field" style="width:auto;" onchange="window.flareApp.setPartnerCaller(this.value)">' +
              '<option value="usr_patron_01" ' + (partnerCallerMode === 'usr_patron_01' ? 'selected' : '') + '>usr_patron_01 (Austin Owner Tenant)</option>' +
              '<option value="usr_intruder_99" ' + (partnerCallerMode === 'usr_intruder_99' ? 'selected' : '') + '>usr_intruder_99 (Unauthorized Intruder)</option>' +
            '</select>' +
          '</div>' +
        '</div>' +
        (lastPartnerSimResult
          ? '<div class="sub-card" style="margin-bottom:16px;border-color:' + (lastPartnerSimResult.isDualAttested ? 'var(--st-safe)' : 'var(--st-danger)') + ';">' +
              '<div class="sub-card-title">' +
                '<span>' + (lastPartnerSimResult.isDualAttested ? 'DUAL-ATTESTED IRL CHECK-IN VERIFIED' : 'ANTI-FRAUD BOT TRAP TRIGGERED (&lt;500MS IMPOSSIBLE SCAN)') + '</span>' +
                '<span class="badge-chip ' + (lastPartnerSimResult.isDualAttested ? 'safe' : 'accent') + '">CPA CHARGED: $' + (lastPartnerSimResult.cpaChargedCents / 100).toFixed(2) + '</span>' +
              '</div>' +
              '<div class="mono-val">' +
                (lastPartnerSimResult.isDualAttested && lastPartnerSimResult.podUnitEconomics
                  ? 'Pod Gross Revenue: $' + (lastPartnerSimResult.podUnitEconomics.grossRevenueCents / 100).toFixed(2) +
                    ' | Infra Cost: $' + (lastPartnerSimResult.podUnitEconomics.totalCostCents / 100).toFixed(2) +
                    ' | Net Margin: ' + (lastPartnerSimResult.podUnitEconomics.grossMarginRatio * 100).toFixed(1) + '%'
                  : 'Fraud Flags Blocked: ' + esc((lastPartnerSimResult.fraudFlags || []).join(', ')) + ' | Zero CPA billed to partner.') +
              '</div>' +
            '</div>'
          : '') +
        '<div class="grid-3">' + venueCards + '</div>';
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
        updateChrome();
        renderActiveSurface();
      }

      window.flareApp = {
        hideToast: hideToast,
        setTheme: async function(mode) {
          try {
            await apiPost('/api/theme/set', { mode: mode });
            await refreshState('Polarity switched to ' + (mode === 'night' ? 'Obsidian Carbon Night' : 'Alabaster Precision Day'));
          } catch (e) {
            showToast(e.message, true);
          }
        },
        navigate: async function(surfaceId) {
          try {
            await apiPost('/api/navigate', { surfaceId: surfaceId });
            await refreshState();
          } catch (e) {
            showToast(e.message, true);
          }
        },
        toggleCampusRing: async function() {
          try {
            const r = await apiPost('/api/radar/campus-ring', {});
            await refreshState('.EDU Campus Ring ' + (r.campusRingActive ? 'enabled (utexas.edu filter)' : 'disabled (full metro radar)'));
          } catch (e) {
            showToast(e.message, true);
          }
        },
        toggleCuriosityGate: async function(unlocked) {
          try {
            await apiPost('/api/radar/curiosity-gate', { unlocked: unlocked });
            await refreshState(unlocked ? '3-Second Mutual Curiosity Gate unlocked — nearby capsules revealed' : 'Curiosity Gate re-masked');
          } catch (e) {
            showToast(e.message, true);
          }
        },
        submitFlareDrop: async function() {
          try {
            const topicEl = document.getElementById('flareDropTopic');
            const modEl = document.getElementById('flareDropModality');
            const scopeEl = document.getElementById('flareDropScope');
            const topicText = topicEl ? topicEl.value : '';
            const modality = modEl ? modEl.value : 'VOICE_WAVEFORM';
            const campusOnly = scopeEl ? scopeEl.value === 'campus' : false;
            await apiPost('/api/radar/drop-flare', {
              topicText: topicText,
              modality: modality,
              campusOnly: campusOnly,
            });
            await refreshState('Live Zero-Slop Flare emitted onto H3 Hex Radar & Mutual Curiosity Gate unlocked');
          } catch (e) {
            showToast(e.message, true);
          }
        },
        triggerQuorumHold: async function() {
          try {
            const r = await apiPost('/api/pod/quorum-hold', {});
            await refreshState('Binary FH Quorum frame verified (' + r.wireHexPreview + ') — Pod extended by +15:00');
          } catch (e) {
            showToast(e.message, true);
          }
        },
        sendPodMessage: async function() {
          try {
            const el = document.getElementById('podChatInput');
            const text = el ? el.value : '';
            await apiPost('/api/pod/message', { text: text });
            await refreshState('Kinematics-verified message appended to ephemeral Campfire stream');
          } catch (e) {
            showToast(e.message, true);
          }
        },
        castResonate: async function(targetUserId) {
          try {
            const r = await apiPost('/api/pod/resonate', { targetUserId: targetUserId });
            await refreshState(
              r.isMutualSpark
                ? 'MUTUAL SPARK MINTED! Both participants resonated — Constellation connection unlocked.'
                : 'Double-Blind Resonate ballot sealed in hardware enclave (Zero unilateral leak).'
            );
          } catch (e) {
            showToast(e.message, true);
          }
        },
        evaluateSoundtrack: async function() {
          try {
            const isrcEl = document.getElementById('syncMyIsrc');
            const myOffEl = document.getElementById('syncMyOffset');
            const peerOffEl = document.getElementById('syncPeerOffset');
            const isrc = isrcEl ? isrcEl.value : 'USRC17607839';
            const myOffsetSec = Number(myOffEl ? myOffEl.value : 132.4);
            const peerOffsetSec = Number(peerOffEl ? peerOffEl.value : 134.2);
            syncState = await apiPost('/api/sync/evaluate', {
              myIsrc: isrc,
              myOffsetSec: myOffsetSec,
              peerIsrc: isrc,
              peerOffsetSec: peerOffsetSec,
            });
            renderActiveSurface();
            showToast(
              syncState.isSynced
                ? 'Soundtrack Sync Locked! Offset delta ' + syncState.offsetDeltaSec.toFixed(2) + 's is within +-5.0s.'
                : 'Offset delta ' + syncState.offsetDeltaSec.toFixed(2) + 's exceeds +-5.0s window.',
              !syncState.isSynced
            );
          } catch (e) {
            showToast(e.message, true);
          }
        },
        voteShowdown: async function(choice) {
          try {
            await apiPost('/api/showdown/vote', { choice: choice });
            await refreshState('9:09 PM Showdown ballot recorded for Option ' + choice + ' — Golden Split updated');
          } catch (e) {
            showToast(e.message, true);
          }
        },
        mintPodPass: async function() {
          try {
            await apiPost('/api/showdown/pod-pass/mint', {});
            await refreshState('60-second single-use App Clip Pod Pass minted');
          } catch (e) {
            showToast(e.message, true);
          }
        },
        redeemPodPass: async function() {
          try {
            const r = await apiPost('/api/showdown/pod-pass/redeem', {});
            await refreshState();
            showToast(
              r.isValid
                ? 'Pod Pass redeemed successfully! Subsequent replays will now be blocked.'
                : 'Pod Pass Redemption Blocked: ' + (r.reason || 'Single-use token already consumed'),
              !r.isValid
            );
          } catch (e) {
            showToast(e.message, true);
          }
        },
        sealVaultCapsule: async function() {
          try {
            const peerEl = document.getElementById('vaultPeerName');
            const venueEl = document.getElementById('vaultVenueName');
            const refEl = document.getElementById('vaultReflection');
            await apiPost('/api/vault/seal', {
              peerDisplayName: peerEl ? peerEl.value : 'Maya Lin',
              venueName: venueEl ? venueEl.value : 'Halcyon Coffee',
              memoryKind: 'pod_communion',
              reflectionsText: refEl ? refEl.value : 'Encrypted memory',
            });
            await refreshState('New Constellation Memory sealed with AES-256-GCM');
          } catch (e) {
            showToast(e.message, true);
          }
        },
        openVaultCapsule: async function(memoryId) {
          try {
            lastDecryptedMemory = await apiPost('/api/vault/open', { memoryId: memoryId });
            renderActiveSurface();
            showToast('AES-256-GCM Auth-Tag verified — memory capsule decrypted in-memory', false);
          } catch (e) {
            showToast(e.message, true);
          }
        },
        shredVault: async function() {
          try {
            lastDecryptedMemory = null;
            const r = await apiPost('/api/vault/shred', {});
            await refreshState('CCPA/PIPEDA Crypto-Shredding complete: ' + r.shreddedCapsulesCount + ' capsules zeroed');
          } catch (e) {
            showToast(e.message, true);
          }
        },
        nominateOrbit: async function(peerId) {
          try {
            const r = await apiPost('/api/orbits/nominate', { peerId: peerId });
            await refreshState(
              r.tier === 'INNER'
                ? 'Mutual Inner Orbit Match! ' + r.displayName + ' had also nominated you.'
                : 'Double-Blind Inner Orbit nomination sealed for ' + r.displayName + ' (Zero leak).'
            );
          } catch (e) {
            showToast(e.message, true);
          }
        },
        armOpenDoor: async function(peerId) {
          try {
            await apiPost('/api/orbits/open-door', {
              peerId: peerId,
              intent: 'Spontaneous Espresso / Walk (Next 45m)',
            });
            await refreshState('15m Rotating Blind Open Door HMAC & Isochrone Fair Midpoint computed');
          } catch (e) {
            showToast(e.message, true);
          }
        },
        triggerAlibi: async function(persona) {
          try {
            await apiPost('/api/orbits/alibi', { persona: persona });
            await refreshState('CallKit Alibi Rescue audio triggered (' + persona + ')');
          } catch (e) {
            showToast(e.message, true);
          }
        },
        setPartnerCaller: function(callerId) {
          partnerCallerMode = callerId;
          renderActiveSurface();
          showToast('Active B2B caller switched to ' + callerId, false);
        },
        updatePartnerBid: async function(venueId) {
          try {
            const el = document.getElementById('bidInput_' + venueId);
            const bidCents = Number(el ? el.value : 650);
            await apiPost('/api/partner/bid', {
              venueId: venueId,
              bidCents: bidCents,
              callerUserId: partnerCallerMode,
            });
            await refreshState('CPA Bid updated to $' + (bidCents / 100).toFixed(2) + ' for ' + venueId);
          } catch (e) {
            showToast(e.message, true);
          }
        },
        simulateCheckin: async function(venueId, timeDeltaMs) {
          try {
            lastPartnerSimResult = await apiPost('/api/partner/checkin', {
              venueId: venueId,
              timeDeltaMs: timeDeltaMs,
            });
            await refreshState();
            showToast(
              lastPartnerSimResult.isDualAttested
                ? 'Dual-Attested Check-In verified (' + timeDeltaMs + 'ms) — CPA billed: $' + (lastPartnerSimResult.cpaChargedCents / 100).toFixed(2)
                : 'Anti-Fraud Bot Trap blocked impossible scan (' + timeDeltaMs + 'ms < 500ms threshold)',
              !lastPartnerSimResult.isDualAttested
            );
          } catch (e) {
            showToast(e.message, true);
          }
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
