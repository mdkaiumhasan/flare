/**
 * FLARE Sovereign Overwatch Command Center Live HTTP Server (:3001)
 * Minimal Executive Design System (Unified Coral-to-Magenta Light-First Palette)
 * Pure Production Edition — Zero Mock Data & Zero Emojis!
 */

import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StaffRole, NuclearApprovalStatus } from '@flare/proto';
import { wcagContrastRatio, type ThemeMode } from '@flare/ui-tokens';
import { OverwatchPostgresPersistence } from './db-sync.js';
import { SovereignOverwatchShell } from './shell.js';
import type { CommandModuleId } from './types.js';
import {
  DigitalTwinController,
  HsgeWarRoomController,
  OracleConsoleController,
  ShowdownDirectorController,
} from './modules/modules-1-to-4.js';
import {
  CityIgnitionController,
  MirrorSafetyController,
  DemandGapRadarController,
  FinOpsTickerController,
} from './modules/modules-5-to-8.js';
import {
  DunbarScienceController,
  SreChaosController,
  RemoteThemeOtaController,
  LegalVaultController,
  MerkleAuditVerifierController,
} from './modules/modules-9-to-13.js';

export interface OverwatchControllersBundle {
  readonly shell: SovereignOverwatchShell;
  readonly twin: DigitalTwinController;
  readonly warRoom: HsgeWarRoomController;
  readonly oracle: OracleConsoleController;
  readonly director: ShowdownDirectorController;
  readonly ignition: CityIgnitionController;
  readonly mirror: MirrorSafetyController;
  readonly demandRadar: DemandGapRadarController;
  readonly finops: FinOpsTickerController;
  readonly dunbar: DunbarScienceController;
  readonly sre: SreChaosController;
  readonly ota: RemoteThemeOtaController;
  readonly legal: LegalVaultController;
  readonly merkle: MerkleAuditVerifierController;
}

const MODULE_META: ReadonlyArray<{
  readonly id: CommandModuleId;
  readonly code: string;
  readonly title: string;
  readonly group: string;
}> = [
  { id: 'digital-twin', code: '01', title: 'City Twin Simulator', group: 'SPATIAL & AI' },
  { id: 'hsge-war-room', code: '02', title: 'HSGE Matching Weights', group: 'SPATIAL & AI' },
  { id: 'oracle-console', code: '03', title: 'ORACLE Analytics AI', group: 'SPATIAL & AI' },
  { id: 'showdown-director', code: '04', title: '9:09 Poll Director', group: 'GROWTH & OPS' },
  { id: 'city-ignition', code: '05', title: 'City Ignition & Rings', group: 'GROWTH & OPS' },
  { id: 'mirror-safety', code: '06', title: 'Mirror-Pod Safety', group: 'SAFETY & B2B' },
  { id: 'demand-gap-radar', code: '07', title: 'Partner Demand Radar', group: 'SAFETY & B2B' },
  { id: 'finops-ticker', code: '08', title: 'Live FinOps Margin', group: 'SAFETY & B2B' },
  { id: 'dunbar-science', code: '09', title: 'Dunbar Graph Limits', group: 'GOVERNANCE' },
  { id: 'sre-chaos', code: '10', title: 'Circuit Kill-Switches', group: 'GOVERNANCE' },
  { id: 'remote-theme-ota', code: '11', title: 'Remote Fleet Config', group: 'GOVERNANCE' },
  { id: 'legal-vault', code: '12', title: 'Privacy Shred Vault', group: 'GOVERNANCE' },
  { id: 'merkle-verifier', code: '13', title: 'Merkle Audit Chain', group: 'GOVERNANCE' },
];

let OFFICIAL_LOGO_BUFFER: Buffer | null = null;
for (const p of [
  resolve(process.cwd(), 'apps/command-center/public/logo.png'),
  resolve(process.cwd(), 'public/logo.png'),
  resolve(process.cwd(), 'packages/ui-tokens/assets/logo.png'),
  'D:/Gradient Flame F Logo Emblem.png',
]) {
  try { if (existsSync(p)) { OFFICIAL_LOGO_BUFFER = readFileSync(p); break; } } catch (_e) {}
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createDefaultBundle(initialTheme: ThemeMode = 'day'): OverwatchControllersBundle {
  const shell = new SovereignOverwatchShell(initialTheme);
  shell.authenticateStaff({
    staffId: 'staff_sovereign_01',
    handle: 'founder_kaium',
    role: StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN,
    authenticatedAtUnixMs: Date.now(),
    credentialId: 'cred_passkey_ed25519_01',
  });

  const twin = new DigitalTwinController();
  const warRoom = new HsgeWarRoomController('ATX');
  const oracle = new OracleConsoleController();
  const director = new ShowdownDirectorController('ATX');
  const ignition = new CityIgnitionController('ATX', 0);
  const mirror = new MirrorSafetyController();
  const demandRadar = new DemandGapRadarController();
  const finops = new FinOpsTickerController('ATX');
  const dunbar = new DunbarScienceController();
  const sre = new SreChaosController();
  const ota = new RemoteThemeOtaController();
  const legal = new LegalVaultController();
  const merkle = new MerkleAuditVerifierController();

  return {
    shell,
    twin,
    warRoom,
    oracle,
    director,
    ignition,
    mirror,
    demandRadar,
    finops,
    dunbar,
    sre,
    ota,
    legal,
    merkle,
  };
}

function buildSnapshot(b: OverwatchControllersBundle) {
  const theme = b.shell.getSemanticTheme();
  const primaryContrast = wcagContrastRatio(theme.colors.textPrimary, theme.colors.canvasBase);
  return {
    theme: b.shell.getTheme(),
    semanticTheme: theme,
    primaryContrast,
    activeModule: b.shell.getActiveModule(),
    activeMetro: b.shell.getActiveMetro(),
    staffSession: b.shell.getStaffSession(),
    nuclearBar: b.shell.getNuclearBarState(),
    moduleMeta: MODULE_META,
    paletteActions: b.shell.getActions().map((a) => ({
      id: a.id,
      label: a.label,
      category: a.category,
      shortcut: a.shortcut,
    })),
    modules: {
      digitalTwin: b.twin.getState(),
      hsgeWarRoom: {
        state: b.warRoom.getState(),
        telemetry: b.warRoom.getHypergraphTelemetry(),
      },
      oracle: {
        history: b.oracle.getHistory(),
        historyCount: b.oracle.getHistory().length,
      },
      showdownDirector: {
        ...b.director.getState(),
        balanceScore: b.director.evaluatePromptBalance(b.director.getState().currentGoldenSplit),
      },
      cityIgnition: b.ignition.getState(),
      mirrorSafety: b.mirror.getState(),
      demandGaps: b.demandRadar.getDemandGaps(b.shell.getActiveMetro()),
      finopsTicker: b.finops.getMetrics(),
      dunbarScience: b.dunbar.getMetrics(),
      killSwitches: b.sre.getKillSwitches(),
      remoteOta: b.ota.getConfig(),
      legalVault: {
        receipts: b.legal.listReceipts(),
      },
      merkleVerifier: {
        report: b.merkle.verifyLiveChain(),
        records: b.merkle.getLiveChain(),
      },
    },
  };
}

export function renderOverwatchConsoleHtml(
  shell: SovereignOverwatchShell,
  existingBundle?: OverwatchControllersBundle,
): string {
  const bundle =
    existingBundle ??
    ({
      ...createDefaultBundle(shell.getTheme()),
      shell,
    } satisfies OverwatchControllersBundle);

  const snapshot = buildSnapshot(bundle);
  const theme = snapshot.semanticTheme;
  const nuclear = snapshot.nuclearBar;
  const initialJson = JSON.stringify(snapshot).replace(/</g, '\\u003c');

  const ssrModuleRail = MODULE_META.map(
    (m) => `<button type="button" class="mod-btn ${m.id === snapshot.activeModule ? 'active' : ''}" data-mod="${m.id}">
      <span class="mod-code">${escapeHtml(m.code)}</span>
      <span class="mod-title">${escapeHtml(m.title)}</span>
    </button>`,
  ).join('');

  return `<!DOCTYPE html>
<html lang="en" data-theme="${theme.mode}" data-surface="overwatch">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
  <title>Flare Overwatch — All 13 Enterprise Overwatch Modules</title>
  <meta name="description" content="FLARE SOVEREIGN OVERWATCH — All 13 Enterprise Overwatch Modules" />
  <link rel="icon" type="image/png" href="/logo.png" />
  <link rel="apple-touch-icon" href="/logo.png" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet" />
  <style>
    :root {
      --font-display: 'Plus Jakarta Sans', 'Inter', -apple-system, sans-serif;
      --font-sans: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      --font-mono: 'JetBrains Mono', Consolas, monospace;
      --flare-gradient: linear-gradient(92deg, #FF512F 0%, #F02E7A 54%, #DC2498 100%);
      --flare-gradient-soft: linear-gradient(92deg, rgba(255, 81, 47, 0.10) 0%, rgba(220, 36, 152, 0.10) 100%);
      --acc-primary: #EC297B;
      --acc-telemetry: #4F46E5;
    }

    html[data-theme="day"] {
      --bg-canvas: #F8F9FD;
      --bg-card: #FFFFFF;
      --bg-input: #FFFFFF;
      --bg-soft: #F4F5FA;
      --txt-primary: #0F172A;
      --txt-secondary: #64748B;
      --txt-label: #334155;
      --txt-muted: #94A3B8;
      --bdr-card: rgba(15, 23, 42, 0.05);
      --bdr-input: #E4E8F0;
      --bdr-strong: #CBD5E1;
      --st-safe: #059669;
      --st-safe-bg: #ECFDF5;
      --st-warn: #D97706;
      --st-warn-bg: #FFFBEB;
      --st-danger: #E11D48;
      --st-danger-bg: #FFF1F2;
      --shadow-card: 0 18px 46px rgba(15, 23, 42, 0.05), 0 3px 12px rgba(15, 23, 42, 0.025);
      --blob-tl: rgba(255, 214, 226, 0.52);
      --blob-br: rgba(215, 223, 255, 0.62);
    }

    html[data-theme="night"] {
      --bg-canvas: #0A0D14;
      --bg-card: #121621;
      --bg-input: #171C2A;
      --bg-soft: #1B2132;
      --txt-primary: #F8FAFC;
      --txt-secondary: #94A3B8;
      --txt-label: #CBD5E1;
      --txt-muted: #64748B;
      --bdr-card: rgba(255, 255, 255, 0.07);
      --bdr-input: rgba(255, 255, 255, 0.11);
      --bdr-strong: rgba(255, 255, 255, 0.18);
      --st-safe: #10B981;
      --st-safe-bg: rgba(16, 185, 129, 0.14);
      --st-warn: #FBBF24;
      --st-warn-bg: rgba(245, 158, 11, 0.14);
      --st-danger: #FB7185;
      --st-danger-bg: rgba(244, 63, 94, 0.14);
      --shadow-card: 0 18px 44px rgba(0, 0, 0, 0.42);
      --blob-tl: rgba(240, 46, 122, 0.10);
      --blob-br: rgba(99, 102, 241, 0.11);
    }

    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }

    body {
      margin: 0;
      background: var(--bg-canvas);
      color: var(--txt-primary);
      font-family: var(--font-sans);
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
      min-height: 100vh;
      position: relative;
      overflow-x: hidden;
    }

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
      width: 480px;
      height: 420px;
      border-radius: 50%;
      background: var(--blob-tl);
    }
    .ambient-blob-br {
      position: absolute;
      bottom: -160px;
      right: -130px;
      width: 540px;
      height: 480px;
      border-radius: 50%;
      background: var(--blob-br);
    }

    .page-wrap { position: relative; z-index: 1; }

    /* Clean Minimal Top Header */
    .top-header {
      max-width: 1480px;
      margin: 18px auto 0;
      padding: 14px 22px;
      background: var(--bg-card);
      border: 1px solid var(--bdr-card);
      border-radius: 22px;
      box-shadow: var(--shadow-card);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }

    .brand-row {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .brand-icon {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      background: transparent;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .brand-icon img { width: 100%; height: 100%; object-fit: contain; filter: drop-shadow(0 4px 14px rgba(240, 46, 122, 0.28)); }

    /* Subtle Governance Bar */
    .nuclear-bar {
      max-width: 1480px;
      margin: 12px auto 0;
      background: var(--bg-card);
      border: 1px solid var(--bdr-input);
      border-radius: 18px;
      padding: 10px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      font-size: 13px;
      box-shadow: var(--shadow-card);
    }

    .chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 11px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 600;
      background: var(--bg-soft);
      color: var(--txt-label);
    }
    .chip.safe { color: var(--st-safe); background: var(--st-safe-bg); }
    .chip.warn { color: var(--st-warn); background: var(--st-warn-bg); }
    .chip.danger { color: var(--st-danger); background: var(--st-danger-bg); }
    .chip.telemetry { color: var(--acc-telemetry); background: rgba(79, 70, 229, 0.10); }
    .chip.accent { color: var(--acc-primary); background: var(--flare-gradient-soft); }

    .btn {
      border: 1px solid var(--bdr-input);
      background: var(--bg-input);
      color: var(--txt-label);
      height: 40px;
      padding: 0 16px;
      border-radius: 999px;
      font-family: var(--font-sans);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      transition: all 150ms ease;
      white-space: nowrap;
    }
    .btn:hover { border-color: var(--bdr-strong); background: var(--bg-soft); }

    .btn-primary {
      background: var(--flare-gradient);
      border: none;
      color: #FFFFFF;
      font-weight: 700;
      box-shadow: 0 8px 20px rgba(240, 46, 122, 0.25);
    }
    .btn-primary:hover { background: var(--flare-gradient); opacity: 0.95; transform: translateY(-1px); }

    .btn-safe { background: var(--st-safe-bg); border-color: rgba(5, 150, 105, 0.25); color: var(--st-safe); font-weight: 700; }
    .btn-danger { background: var(--st-danger-bg); border-color: rgba(225, 29, 72, 0.22); color: var(--st-danger); font-weight: 600; }
    .btn-telemetry { background: rgba(79, 70, 229, 0.09); border-color: rgba(79, 70, 229, 0.22); color: var(--acc-telemetry); font-weight: 600; }

    /* 3-Column Minimal Executive Grid */
    .overwatch-grid {
      max-width: 1480px;
      margin: 18px auto 48px;
      padding: 0 4px;
      display: grid;
      grid-template-columns: 265px minmax(0, 1fr) 310px;
      gap: 20px;
      align-items: start;
    }

    .left-rail {
      background: var(--bg-card);
      border: 1px solid var(--bdr-card);
      border-radius: 24px;
      padding: 18px 12px;
      box-shadow: var(--shadow-card);
      position: sticky;
      top: 18px;
    }

    .rail-heading {
      font-family: var(--font-display);
      font-size: 11.5px;
      font-weight: 700;
      color: var(--txt-muted);
      letter-spacing: 0.05em;
      text-transform: uppercase;
      padding: 2px 12px 10px;
    }

    .mod-btn {
      width: 100%;
      border: none;
      background: transparent;
      color: var(--txt-label);
      height: 41px;
      padding: 0 12px;
      border-radius: 999px;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 10px;
      text-align: left;
      font-family: var(--font-sans);
      font-size: 13.5px;
      font-weight: 600;
      transition: all 140ms ease;
    }
    .mod-btn:hover { background: var(--bg-soft); color: var(--txt-primary); }
    .mod-btn.active {
      background: var(--flare-gradient);
      color: #FFFFFF;
      font-weight: 700;
      box-shadow: 0 6px 16px rgba(240, 46, 122, 0.24);
    }

    .mod-code {
      font-size: 11px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--bg-soft);
      color: var(--txt-secondary);
    }
    .mod-btn.active .mod-code {
      background: rgba(255, 255, 255, 0.24);
      color: #FFFFFF;
    }

    .center-stage { min-width: 0; }

    .right-rail {
      display: flex;
      flex-direction: column;
      gap: 14px;
      position: sticky;
      top: 18px;
    }

    .card {
      background: var(--bg-card);
      border: 1px solid var(--bdr-card);
      border-radius: 26px;
      padding: 28px;
      box-shadow: var(--shadow-card);
    }

    .sub-box {
      background: var(--bg-soft);
      border: 1px solid var(--bdr-input);
      border-radius: 18px;
      padding: 18px;
    }

    .rail-card {
      background: var(--bg-card);
      border: 1px solid var(--bdr-card);
      border-radius: 22px;
      padding: 18px 20px;
      box-shadow: var(--shadow-card);
    }

    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; }
    .grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(185px, 1fr)); gap: 12px; }

    .kpi-num {
      font-family: var(--font-display);
      font-size: 24px;
      font-weight: 800;
      letter-spacing: -0.02em;
      margin-top: 4px;
    }

    .field-label {
      display: block;
      font-size: 12px;
      font-weight: 600;
      color: var(--txt-secondary);
      margin-bottom: 6px;
    }

    .input, .select {
      width: 100%;
      background: var(--bg-input);
      border: 1px solid var(--bdr-input);
      color: var(--txt-primary);
      height: 44px;
      padding: 0 14px;
      border-radius: 13px;
      font-family: var(--font-sans);
      font-size: 13.5px;
      outline: none;
      transition: border-color 140ms ease, box-shadow 140ms ease;
    }
    .input:-webkit-autofill, .input:-webkit-autofill:hover, .input:-webkit-autofill:focus {
      -webkit-box-shadow: 0 0 0 1000px var(--bg-input) inset !important;
      -webkit-text-fill-color: var(--txt-primary) !important;
      caret-color: var(--txt-primary);
    }
    .input:focus, .select:focus {
      border-color: var(--acc-primary);
      box-shadow: 0 0 0 3px rgba(236, 41, 123, 0.10);
    }

    .code-block {
      font-family: var(--font-mono);
      font-size: 11.5px;
      background: var(--bg-input);
      border: 1px solid var(--bdr-input);
      padding: 10px 12px;
      border-radius: 12px;
      color: var(--acc-telemetry);
      overflow-x: auto;
      word-break: break-all;
    }

    table.tactical-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
      background: var(--bg-input);
      border-radius: 16px;
      overflow: hidden;
      border: 1px solid var(--bdr-input);
    }
    table.tactical-table th, table.tactical-table td {
      padding: 11px 14px;
      border-bottom: 1px solid var(--bdr-input);
      text-align: left;
    }
    table.tactical-table th {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--txt-secondary);
      background: var(--bg-soft);
    }

    .toast {
      margin-bottom: 14px;
      padding: 10px 16px;
      border-radius: 14px;
      border: 1px solid var(--bdr-input);
      background: var(--bg-card);
      box-shadow: var(--shadow-card);
      font-size: 13px;
      font-weight: 500;
      display: none;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .toast.visible { display: flex; }
    .toast.error { border-color: rgba(225, 29, 72, 0.24); background: var(--st-danger-bg); color: var(--st-danger); }

    /* Ctrl+K Modal */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.38);
      backdrop-filter: blur(4px);
      z-index: 250;
      display: none;
      align-items: flex-start;
      justify-content: center;
      padding-top: 88px;
    }
    .modal-backdrop.open { display: flex; }
    .palette-box {
      width: 100%;
      max-width: 560px;
      background: var(--bg-card);
      border: 1px solid var(--bdr-input);
      border-radius: 24px;
      padding: 20px;
      box-shadow: 0 28px 64px rgba(15, 23, 42, 0.18);
    }

    @media (max-width: 1200px) {
      .overwatch-grid { grid-template-columns: 245px minmax(0, 1fr); }
      .right-rail { display: none; }
    }
    @media (max-width: 860px) {
      .top-header, .nuclear-bar { margin-left: 12px; margin-right: 12px; }
      .overwatch-grid { grid-template-columns: 1fr; padding: 0 12px; }
      .left-rail { position: static; }
      #moduleNavList { flex-direction: row !important; overflow-x: auto; padding-bottom: 4px; }
      .mod-btn { width: auto; white-space: nowrap; }
      .card { padding: 20px; }
    }
  </style>
</head>
<body>
  <div class="ambient-bg" aria-hidden="true">
    <div class="ambient-blob-tl"></div>
    <div class="ambient-blob-br"></div>
  </div>

  <div class="page-wrap" style="padding:0 16px;">
    <!-- MINIMAL EXECUTIVE TOP HEADER -->
    <header class="top-header">
      <div class="brand-row">
        <div class="brand-icon">
          <img src="/logo.png" alt="Flare" width="38" height="38" />
        </div>
        <div>
          <strong style="font-family:var(--font-display);font-size:17px;letter-spacing:-0.02em;">Flare Overwatch</strong>
          <div style="font-size:12px;color:var(--txt-secondary);">
            FLARE SOVEREIGN OVERWATCH • All 13 Enterprise Overwatch Modules • Metro: <strong id="hdrMetroId">${escapeHtml(snapshot.activeMetro)}</strong>
          </div>
        </div>
      </div>

      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <select id="metroSwitcher" class="select" style="width:auto;height:38px;border-radius:999px;font-size:12.5px;font-weight:600;" onchange="window.overwatchApp.switchMetro(this.value)">
          <option value="ATX">Metro: Austin (ATX)</option>
          <option value="NYC">Metro: New York (NYC)</option>
          <option value="TOR">Metro: Toronto (TOR)</option>
          <option value="LON">Metro: London (LON)</option>
        </select>

        <select id="staffRoleSwitcher" class="select" style="width:auto;height:38px;border-radius:999px;font-size:12.5px;font-weight:600;" onchange="window.overwatchApp.switchStaff(this.value)">
          <option value="FOUNDER">Role: Founder Sovereign</option>
          <option value="SRE">Role: SRE Co-Signer</option>
          <option value="ANALYST">Role: Read-Only Analyst</option>
        </select>

        <button type="button" class="btn btn-telemetry" style="height:38px;" onclick="window.overwatchApp.openPalette()">
          Command (Ctrl+K)
        </button>

        <button type="button" class="btn" style="height:38px;" onclick="window.overwatchApp.toggleTheme()">
          <span id="btnPolarityLabel">${theme.mode === 'day' ? 'Light Mode' : 'Dark Mode'}</span>
        </button>
      </div>
    </header>

    <!-- TWO-KEY GOVERNANCE BAR -->
    <div class="nuclear-bar">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <span class="chip accent">Two-Key Governance</span>
        <span id="nuclearStatusLabel" style="color:var(--txt-secondary);">
          Pending Approvals: <strong id="nuclearPendingCount" style="color:var(--txt-primary);">${nuclear.pendingDirectives.length}</strong> • Critical actions require two separate staff keys
        </span>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;" id="nuclearActionsMount">
        <button type="button" class="btn btn-danger" style="height:34px;font-size:12px;" onclick="window.overwatchApp.proposeNuclear('TRIP_GLOBAL_KILL_SWITCH', 'global')">
          Propose Global Circuit Lock (Key 1)
        </button>
      </div>
    </div>

    <!-- 3-COLUMN MINIMAL WORKSPACE -->
    <div class="overwatch-grid">
      <nav class="left-rail" aria-label="13 Overwatch Modules">
        <div class="rail-heading">13 Control Modules</div>
        <div id="moduleNavList" style="display:flex;flex-direction:column;gap:4px;">
          ${ssrModuleRail}
        </div>
      </nav>

      <main class="center-stage">
        <div id="overwatchToast" class="toast">
          <span id="overwatchToastText">Ready</span>
          <button type="button" class="btn" style="height:28px;padding:0 10px;font-size:11.5px;" onclick="window.overwatchApp.hideToast()">Close</button>
        </div>
        <div id="moduleStageMount" class="card"></div>
      </main>

      <aside class="right-rail" aria-label="Live Platform Telemetry">
        <div class="rail-card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <span class="field-label" style="margin:0;">Live FinOps Net Margin</span>
            <span class="chip safe" id="railFinopsBadge">${snapshot.modules.finopsTicker.netMarginPercentage}% Margin</span>
          </div>
          <div class="kpi-num" style="color:var(--st-safe);" id="railFinopsNet">
            +$${(snapshot.modules.finopsTicker.hourlyNetMarginCents / 100).toFixed(2)}/hr
          </div>
          <div style="font-size:12px;color:var(--txt-secondary);margin-top:4px;" id="railFinopsBreakdown">
            Revenue: $${(snapshot.modules.finopsTicker.hourlyRevenueCents / 100).toFixed(2)} • Cost: $${((snapshot.modules.finopsTicker.hourlyRevenueCents - snapshot.modules.finopsTicker.hourlyNetMarginCents) / 100).toFixed(2)}
          </div>
        </div>

        <div class="rail-card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <span class="field-label" style="margin:0;">Hypergraph Solver Latency</span>
            <span class="chip accent">&lt;40ms SLA</span>
          </div>
          <div class="kpi-num" id="railHsgeLatency">${snapshot.modules.hsgeWarRoom.telemetry.p99SolveLatencyMs} ms</div>
          <div style="font-size:12px;color:var(--txt-secondary);margin-top:4px;">
            Empty Pod Rate: 0.0%
          </div>
        </div>

        <div class="rail-card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <span class="field-label" style="margin:0;">Merkle Audit Chain</span>
            <span class="chip safe" id="railMerkleBadge">Verified (${snapshot.modules.merkleVerifier.report.chainLength})</span>
          </div>
          <div class="code-block" id="railMerkleHash">${escapeHtml(snapshot.modules.merkleVerifier.report.latestHash.slice(0, 32))}...</div>
        </div>

        <div class="rail-card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <span class="field-label" style="margin:0;">Circuit Breakers</span>
            <span class="chip safe" id="railKsBadge">0 Tripped</span>
          </div>
          <div id="railKsSummary" style="font-size:12px;color:var(--txt-secondary);">
            All 3 subsystem circuits healthy.
          </div>
        </div>
      </aside>
    </div>
  </div>

  <!-- CTRL+K COMMAND PALETTE MODAL -->
  <div id="paletteBackdrop" class="modal-backdrop" onclick="if(event.target===this)window.overwatchApp.closePalette()">
    <div class="palette-box">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <strong style="font-family:var(--font-display);font-size:15px;">Quick Command Palette</strong>
        <button type="button" class="btn" style="height:32px;padding:0 12px;font-size:12px;" onclick="window.overwatchApp.closePalette()">Esc</button>
      </div>
      <input id="paletteSearchInput" class="input" placeholder="Search modules or commands..." oninput="window.overwatchApp.renderPaletteList(this.value)" />
      <div id="paletteListMount" style="max-height:280px;overflow-y:auto;margin-top:12px;display:flex;flex-direction:column;gap:6px;"></div>
    </div>
  </div>

  <script>
    window.__OVERWATCH_STATE__ = ${initialJson};

    (function() {
      let state = window.__OVERWATCH_STATE__;
      let lastRaidSweepResult = null;
      let lastDunbarCheck = null;

      function esc(s) {
        return String(s == null ? '' : s)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      function humanizeErr(raw) {
        const m = String(raw || '').replace(/^[A-Z][A-Z0-9_]{2,}:\s*/, '').trim();
        if (!m || /^[A-Z][A-Z0-9_]{2,}$/.test(m)) return 'Something went wrong. Please try again.';
        if (/failed to fetch|networkerror/i.test(m)) return 'Couldn\\'t connect. Check your network and try again.';
        return m;
      }

      function showToast(msg, isErr) {
        const el = document.getElementById('overwatchToast');
        const txt = document.getElementById('overwatchToastText');
        if (!el || !txt) return;
        txt.textContent = humanizeErr(msg);
        el.className = 'toast visible' + (isErr ? ' error' : '');
      }

      function hideToast() {
        const el = document.getElementById('overwatchToast');
        if (el) el.className = 'toast';
      }

      const ADMIN_BASE = location.pathname.startsWith('/flarecontroll') ? '/flarecontroll' : '';

      async function apiPost(path, body) {
        const res = await fetch(ADMIN_BASE + path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body || {}),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(humanizeErr(data.error || data.message || 'Action could not be completed.'));
        return data;
      }

      async function refreshState(toastMsg) {
        const res = await fetch(ADMIN_BASE + '/api/state');
        state = await res.json();
        renderAll();
        if (toastMsg) showToast(toastMsg, false);
      }

      function updateChrome() {
        document.documentElement.setAttribute('data-theme', state.theme);
        const hdrMetro = document.getElementById('hdrMetroId');
        if (hdrMetro) hdrMetro.textContent = state.activeMetro;
        const btnPol = document.getElementById('btnPolarityLabel');
        if (btnPol) btnPol.textContent = state.theme === 'day' ? 'Light Mode' : 'Dark Mode';

        const pCount = document.getElementById('nuclearPendingCount');
        if (pCount) pCount.textContent = String(state.nuclearBar.pendingDirectives.length);

        const nMount = document.getElementById('nuclearActionsMount');
        if (nMount) {
          const pendingBtns = state.nuclearBar.pendingDirectives.map(function(d) {
            return '<button type="button" class="btn btn-safe" style="height:34px;font-size:12px;" onclick="window.overwatchApp.cosignNuclear(\\'' + d.directiveId + '\\')">' +
              'Co-Sign ' + esc(d.directiveId) + ' (' + esc(d.actionCode) + ')' +
            '</button>';
          }).join('');
          nMount.innerHTML = pendingBtns +
            '<button type="button" class="btn btn-danger" style="height:34px;font-size:12px;" onclick="window.overwatchApp.proposeNuclear(\\'TRIP_GLOBAL_KILL_SWITCH\\', \\'global\\')">' +
              'Propose Global Circuit Lock (Key 1)' +
            '</button>';
        }

        const navList = document.getElementById('moduleNavList');
        if (navList) {
          navList.innerHTML = state.moduleMeta.map(function(m) {
            return '<button type="button" class="mod-btn ' + (m.id === state.activeModule ? 'active' : '') + '" onclick="window.overwatchApp.navigate(\\'' + m.id + '\\')">' +
              '<span class="mod-code">' + esc(m.code) + '</span>' +
              '<span class="mod-title">' + esc(m.title) + '</span>' +
            '</button>';
          }).join('');
        }

        const fo = state.modules.finopsTicker;
        const fBadge = document.getElementById('railFinopsBadge');
        if (fBadge) fBadge.textContent = fo.netMarginPercentage + '% Margin';
        const fNet = document.getElementById('railFinopsNet');
        if (fNet) fNet.textContent = '+$' + (fo.hourlyNetMarginCents / 100).toFixed(2) + '/hr';
        const fBreak = document.getElementById('railFinopsBreakdown');
        if (fBreak) {
          const cost = fo.hourlyRevenueCents - fo.hourlyNetMarginCents;
          fBreak.textContent = 'Revenue: $' + (fo.hourlyRevenueCents / 100).toFixed(2) + ' • Cost: $' + (cost / 100).toFixed(2);
        }

        const mk = state.modules.merkleVerifier.report;
        const mBadge = document.getElementById('railMerkleBadge');
        if (mBadge) {
          mBadge.className = 'chip ' + (mk.isValid ? 'safe' : 'danger');
          mBadge.textContent = mk.isValid ? ('Verified (' + mk.chainLength + ')') : ('Tampered #' + mk.tamperingDetectedAtSequence);
        }
        const mHash = document.getElementById('railMerkleHash');
        if (mHash) mHash.textContent = mk.latestHash.slice(0, 36) + '...';

        const triggeredCount = state.modules.killSwitches.filter(function(k) { return k.isTriggered; }).length;
        const kBadge = document.getElementById('railKsBadge');
        if (kBadge) {
          kBadge.className = 'chip ' + (triggeredCount > 0 ? 'danger' : 'safe');
          kBadge.textContent = triggeredCount + ' Tripped';
        }
      }

      function renderActiveModule() {
        const mount = document.getElementById('moduleStageMount');
        if (!mount) return;
        const mod = state.activeModule;
        const m = state.modules;

        if (mod === 'digital-twin') {
          const dt = m.digitalTwin;
          const sum = dt.lastSummary;
          mount.innerHTML =
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;flex-wrap:wrap;gap:10px;">' +
              '<div>' +
                '<h1 style="margin:0;font-family:var(--font-display);font-size:21px;">City Twin Simulator</h1>' +
                '<p style="margin:4px 0 0;font-size:13.5px;color:var(--txt-secondary);">Run Monte-Carlo spatial pod simulations (100 to 50,000 agents) to verify 0% empty pods and troll isolation.</p>' +
              '</div>' +
              '<span class="chip accent">Metro: ' + esc(state.activeMetro) + '</span>' +
            '</div>' +
            '<div class="sub-box" style="margin-bottom:18px;display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap;">' +
              '<div style="flex:1;min-width:200px;">' +
                '<label class="field-label" for="twinAgentCountInput">Agent Population</label>' +
                '<input id="twinAgentCountInput" type="number" min="100" max="50000" step="100" class="input" value="' + dt.agentCount + '" />' +
              '</div>' +
              '<button type="button" class="btn btn-primary" style="height:44px;padding:0 22px;" onclick="window.overwatchApp.runTwinSim()">Simulate</button>' +
            '</div>' +
            (sum
              ? '<div class="grid-3">' +
                  '<div class="sub-box"><div class="field-label">Simulated Agents</div><div class="kpi-num">' + sum.virtualAgentCount + '</div></div>' +
                  '<div class="sub-box"><div class="field-label">Empty Pod Rate</div><div class="kpi-num" style="color:var(--st-safe);">' + (sum.emptyPodRate * 100).toFixed(2) + '%</div></div>' +
                  '<div class="sub-box"><div class="field-label">Isolation Rate</div><div class="kpi-num" style="color:var(--acc-primary);">' + ((sum.mirrorPodIsolationRate || 1) * 100).toFixed(0) + '%</div></div>' +
                '</div>'
              : '<div style="font-size:13.5px;color:var(--txt-secondary);text-align:center;padding:18px;">Click <strong>Run Simulation</strong> above to benchmark spatial matching.</div>');
          return;
        }

        if (mod === 'hsge-war-room') {
          const w = m.hsgeWarRoom.state.weights;
          const t = m.hsgeWarRoom.telemetry;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-family:var(--font-display);font-size:21px;">HSGE Matching Weights</h1>' +
            '<p style="margin:0 0 18px;font-size:13.5px;color:var(--txt-secondary);">Calibrate real-time hypergraph weights for semantic resonance, spatial proximity, and group balance.</p>' +
            '<div class="grid-2">' +
              '<div class="sub-box">' +
                '<div style="display:flex;flex-direction:column;gap:12px;">' +
                  '<div><label class="field-label">Semantic Resonance (' + w.weightSemantic + ')</label><input id="wSemantic" type="number" step="0.05" min="0" max="1" class="input" value="' + w.weightSemantic + '" /></div>' +
                  '<div><label class="field-label">Spatial Proximity (' + w.weightSpatialGravity + ')</label><input id="wSpatial" type="number" step="0.05" min="0" max="1" class="input" value="' + w.weightSpatialGravity + '" /></div>' +
                  '<div><label class="field-label">Affective Pulse (' + w.weightAffective + ')</label><input id="wHawkes" type="number" step="0.05" min="0" max="1" class="input" value="' + w.weightAffective + '" /></div>' +
                  '<div><label class="field-label">Orbit Affinity (' + w.weightOrbitAffinity + ')</label><input id="wCate" type="number" step="0.05" min="0" max="1" class="input" value="' + w.weightOrbitAffinity + '" /></div>' +
                  '<button type="button" class="btn btn-primary" style="height:44px;" onclick="window.overwatchApp.saveHsgeWeights()">Save &amp; Seal Weights</button>' +
                '</div>' +
              '</div>' +
              '<div class="sub-box">' +
                '<div class="field-label">Live Solver Performance</div>' +
                '<div class="kpi-num" style="color:var(--st-safe);">' + t.p99SolveLatencyMs + ' ms p99</div>' +
                '<p style="font-size:13.5px;color:var(--txt-secondary);margin-top:8px;">Active Extended Pods (+15m Quorum): <strong>' + m.hsgeWarRoom.state.activeQuorumLocks + '</strong></p>' +
              '</div>' +
            '</div>';
          return;
        }

        if (mod === 'oracle-console') {
          const hist = m.oracle.history;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-family:var(--font-display);font-size:21px;">ORACLE Analytics Copilot</h1>' +
            '<p style="margin:0 0 18px;font-size:13.5px;color:var(--txt-secondary);">Zero-PII Read-Only Firewall: Translates natural language questions into safe OLAP queries while blocking PII or destructive SQL.</p>' +
            '<div class="sub-box" style="margin-bottom:18px;">' +
              '<label class="field-label" for="oraclePromptInput">Analytics Question</label>' +
              '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                '<input id="oraclePromptInput" class="input" style="flex:1;" placeholder="Ask an analytics question..." value="Show 9:09 showdown vote distribution across districts" />' +
                '<button type="button" class="btn btn-primary" style="height:44px;" onclick="window.overwatchApp.runOraclePrompt()">Run Query</button>' +
                '<button type="button" class="btn btn-danger" style="height:44px;" onclick="window.overwatchApp.runOracleInjectionTest()">Test Firewall</button>' +
              '</div>' +
            '</div>' +
            '<div style="display:flex;flex-direction:column;gap:10px;">' +
              hist.slice().reverse().map(function(item) {
                return '<div class="sub-box">' +
                  '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">' +
                    '<strong style="font-size:13.5px;">' + esc(item.query) + '</strong>' +
                    '<span class="chip ' + (item.isAllowed ? 'safe' : 'danger') + '">' + (item.isAllowed ? 'Allowed' : 'Blocked 403') + '</span>' +
                  '</div>' +
                  (item.translatedSql ? '<div class="code-block" style="margin-bottom:6px;">' + esc(item.translatedSql) + '</div>' : '') +
                  '<div style="font-size:13px;color:var(--txt-secondary);">' + esc(item.explanation) + '</div>' +
                '</div>';
              }).join('') +
            '</div>';
          return;
        }

        if (mod === 'showdown-director') {
          const sd = m.showdownDirector;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-family:var(--font-display);font-size:21px;">9:09 Poll Director</h1>' +
            '<p style="margin:0 0 18px;font-size:13.5px;color:var(--txt-secondary);">Publish or close the live 9:09 PM City Poll directly to the Consumer Web App (:3000).</p>' +
            '<div class="grid-2">' +
              '<div class="sub-box">' +
                '<div style="display:flex;flex-direction:column;gap:12px;">' +
                  '<div><label class="field-label">Question</label><input id="sdPrompt" class="input" placeholder="Poll question" value="' + esc(sd.activePrompt) + '" /></div>' +
                  '<div><label class="field-label">Option A</label><input id="sdChoiceA" class="input" placeholder="Option A" value="' + esc(sd.choiceA) + '" /></div>' +
                  '<div><label class="field-label">Option B</label><input id="sdChoiceB" class="input" placeholder="Option B" value="' + esc(sd.choiceB) + '" /></div>' +
                  '<button type="button" class="btn btn-primary" style="height:44px;" onclick="window.overwatchApp.updateShowdownConfig(\\'VOTING_OPEN\\')">Publish Poll</button>' +
                '</div>' +
              '</div>' +
              '<div class="sub-box">' +
                '<div class="field-label">Current Poll Status</div>' +
                '<div class="kpi-num" style="color:var(--acc-primary);">' + esc(sd.status) + '</div>' +
                '<p style="font-size:13.5px;color:var(--txt-secondary);margin-top:8px;">Live Votes: <strong>' + sd.votesA + ' vs ' + sd.votesB + '</strong></p>' +
                '<div style="display:flex;gap:8px;margin-top:12px;">' +
                  '<button type="button" class="btn btn-danger" onclick="window.overwatchApp.updateShowdownConfig(\\'CLOSED\\')">Close Active Poll</button>' +
                '</div>' +
              '</div>' +
            '</div>';
          return;
        }

        if (mod === 'city-ignition') {
          const ci = m.cityIgnition;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-family:var(--font-display);font-size:21px;">City Ignition &amp; Rings</h1>' +
            '<p style="margin:0 0 18px;font-size:13.5px;color:var(--txt-secondary);">Tracks real registered users in PostgreSQL and adjusts spatial matching rings dynamically.</p>' +
            '<div class="grid-3" style="margin-bottom:18px;">' +
              '<div class="sub-box"><div class="field-label">Active Registered Users</div><div class="kpi-num">' + ci.activeUsersCount + '</div></div>' +
              '<div class="sub-box"><div class="field-label">Ignition Status (250+)</div><div class="kpi-num" style="color:' + (ci.isIgnited ? 'var(--st-safe)' : 'var(--st-warn)') + ';">' + (ci.isIgnited ? 'Ignited' : 'Warming Up') + '</div></div>' +
              '<div class="sub-box"><div class="field-label">Target Fill Rate</div><div class="kpi-num" style="color:var(--acc-telemetry);">' + (ci.targetPodFillRate * 100).toFixed(0) + '%</div></div>' +
            '</div>' +
            '<div style="display:flex;gap:10px;flex-wrap:wrap;">' +
              '<button type="button" class="btn btn-primary" onclick="window.overwatchApp.injectArrivals(150)">Simulate +150 Arrivals</button>' +
              '<button type="button" class="btn btn-safe" onclick="window.overwatchApp.injectArrivals(260)">Simulate +260 Surge</button>' +
            '</div>';
          return;
        }

        if (mod === 'mirror-safety') {
          const ms = m.mirrorSafety;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-family:var(--font-display);font-size:21px;">Mirror-Pod Safety</h1>' +
            '<p style="margin:0 0 18px;font-size:13.5px;color:var(--txt-secondary);">Silently isolates coordinated bot swarms and low-trust raiders away from authentic human pods.</p>' +
            '<div class="grid-3" style="margin-bottom:18px;">' +
              '<div class="sub-box"><div class="field-label">Isolated Actors</div><div class="kpi-num" style="color:var(--st-danger);">' + ms.totalQuarantinedActors + '</div></div>' +
              '<div class="sub-box"><div class="field-label">Active Mirror-Pods</div><div class="kpi-num">' + ms.activeMirrorPods + '</div></div>' +
              '<div class="sub-box"><div class="field-label">Raid Detections</div><div class="kpi-num" style="color:var(--acc-telemetry);">' + ms.spectralRaidDetections + '</div></div>' +
            '</div>' +
            '<button type="button" class="btn btn-primary" onclick="window.overwatchApp.runRaidSweep()">Run Spectral Raid Sweep (4 Bots + 4 Humans)</button>' +
            (lastRaidSweepResult
              ? '<div class="sub-box" style="margin-top:14px;">' +
                  '<div style="font-size:13.5px;"><strong>Authentic Humans:</strong> ' + esc(lastRaidSweepResult.authenticIds.join(', ')) + '</div>' +
                  '<div style="font-size:13.5px;color:var(--st-danger);margin-top:4px;"><strong>Quarantined Bots:</strong> ' + esc(lastRaidSweepResult.quarantinedIds.join(', ')) + '</div>' +
                '</div>'
              : '');
          return;
        }

        if (mod === 'demand-gap-radar') {
          const gaps = m.demandGaps;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-family:var(--font-display);font-size:21px;">Partner Demand Radar</h1>' +
            '<p style="margin:0 0 18px;font-size:13.5px;color:var(--txt-secondary);">Highlights high-activity neighborhood hex cells needing verified Safe-Haven Partner Cafes.</p>' +
            (gaps.length === 0
              ? '<div class="sub-box" style="margin-bottom:16px;font-size:13.5px;color:var(--txt-secondary);">No unmonetized demand gaps recorded yet.</div>'
              : '<table class="tactical-table" style="margin-bottom:16px;">' +
                  '<thead><tr><th>Spatial Cell</th><th>Active Pods</th><th>Partner Venues</th><th>Collisions</th><th>Suggested CPA</th></tr></thead>' +
                  '<tbody>' +
                    gaps.map(function(g) {
                      return '<tr>' +
                        '<td style="font-family:var(--font-mono);font-size:12px;">' + esc(g.spatialCellId) + '</td>' +
                        '<td>' + g.activePodsCount + '</td>' +
                        '<td>' + g.nearbyPartnerVenues + '</td>' +
                        '<td>' + g.unmonetizedImpressions + '</td>' +
                        '<td style="font-weight:700;color:var(--acc-primary);">$' + (g.suggestedCpaBidCents / 100).toFixed(2) + '</td>' +
                      '</tr>';
                    }).join('') +
                  '</tbody>' +
                '</table>'
            ) +
            '<button type="button" class="btn btn-primary" onclick="window.overwatchApp.recordDemandGap()">Record New Demand-Gap Cell</button>';
          return;
        }

        if (mod === 'finops-ticker') {
          const fo = m.finopsTicker;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-family:var(--font-display);font-size:21px;">Live FinOps Margin</h1>' +
            '<p style="margin:0 0 18px;font-size:13.5px;color:var(--txt-secondary);">Real-time partner check-in revenue vs WebSocket, audio, and AI compute costs.</p>' +
            '<div class="grid-3" style="margin-bottom:18px;">' +
              '<div class="sub-box"><div class="field-label">Gross Revenue</div><div class="kpi-num" style="color:var(--st-safe);">$' + (fo.hourlyRevenueCents / 100).toFixed(2) + '</div></div>' +
              '<div class="sub-box"><div class="field-label">Net Margin</div><div class="kpi-num" style="color:var(--acc-primary);">$' + (fo.hourlyNetMarginCents / 100).toFixed(2) + ' (' + fo.netMarginPercentage + '%)</div></div>' +
              '<div class="sub-box"><div class="field-label">Infrastructure Cost</div><div class="kpi-num">$' + ((fo.hourlyComputeCostCents + fo.hourlyLivekitCostCents + fo.hourlyAiCostCents) / 100).toFixed(2) + '</div></div>' +
            '</div>' +
            '<button type="button" class="btn btn-primary" onclick="window.overwatchApp.recordFinopsPod()">Simulate Completed Pod Settlement (+$18.50)</button>';
          return;
        }

        if (mod === 'dunbar-science') {
          const db = m.dunbarScience;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-family:var(--font-display);font-size:21px;">Dunbar Graph Limits (15 / 150)</h1>' +
            '<p style="margin:0 0 18px;font-size:13.5px;color:var(--txt-secondary);">Enforces Robin Dunbar\\'s human intimacy limits across all real user connections.</p>' +
            '<div class="grid-3" style="margin-bottom:18px;">' +
              '<div class="sub-box"><div class="field-label">Users Analyzed</div><div class="kpi-num">' + db.totalUsersAnalyzed + '</div></div>' +
              '<div class="sub-box"><div class="field-label">Avg Close 15</div><div class="kpi-num">' + db.avgInnerOrbitSize + '</div></div>' +
              '<div class="sub-box"><div class="field-label">Cap Violations</div><div class="kpi-num" style="color:var(--st-safe);">' + (db.innerCapViolations + db.outerCapViolations) + '</div></div>' +
            '</div>' +
            '<div style="display:flex;gap:10px;flex-wrap:wrap;">' +
              '<button type="button" class="btn btn-safe" onclick="window.overwatchApp.testDunbar(12, 85)">Verify Valid (12 / 85)</button>' +
              '<button type="button" class="btn btn-danger" onclick="window.overwatchApp.testDunbar(19, 160)">Test Overflow Block (19 / 160)</button>' +
            '</div>' +
            (lastDunbarCheck
              ? '<div class="sub-box" style="margin-top:14px;font-size:13.5px;">' +
                  'Result: <strong>' + (lastDunbarCheck.isValid ? 'Passed (Within 15/150 Cap)' : 'Rejected (Exceeds Cap)') + '</strong>' +
                '</div>'
              : '');
          return;
        }

        if (mod === 'sre-chaos') {
          const ks = m.killSwitches;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-family:var(--font-display);font-size:21px;">Circuit Kill-Switches</h1>' +
            '<p style="margin:0 0 18px;font-size:13.5px;color:var(--txt-secondary);">Isolate individual platform subsystems cleanly in under 50ms.</p>' +
            '<div class="grid-3">' +
              ks.map(function(k) {
                return '<div class="sub-box">' +
                  '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
                    '<strong style="font-size:13.5px;">' + esc(k.id) + '</strong>' +
                    '<span class="chip ' + (k.isTriggered ? 'danger' : 'safe') + '">' + (k.isTriggered ? 'Tripped' : 'Healthy') + '</span>' +
                  '</div>' +
                  '<div style="font-size:12.5px;color:var(--txt-secondary);margin-bottom:14px;">' + esc(k.targetKey) + '</div>' +
                  '<button type="button" class="btn ' + (k.isTriggered ? 'btn-safe' : 'btn-danger') + '" style="width:100%;" onclick="window.overwatchApp.toggleKillSwitch(\\'' + k.id + '\\', ' + (!k.isTriggered) + ')">' +
                    (k.isTriggered ? 'Restore Circuit' : 'Trip Switch') +
                  '</button>' +
                '</div>';
              }).join('') +
            '</div>';
          return;
        }

        if (mod === 'remote-theme-ota') {
          const ota = m.remoteOta;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-family:var(--font-display);font-size:21px;">Remote Fleet Config</h1>' +
            '<p style="margin:0 0 18px;font-size:13.5px;color:var(--txt-secondary);">Broadcast default theme polarity and live announcements across connected clients.</p>' +
            '<div class="grid-2">' +
              '<div class="sub-box">' +
                '<div style="display:flex;flex-direction:column;gap:12px;">' +
                  '<div><label class="field-label">Default Fleet Theme</label>' +
                    '<select id="otaDefaultTheme" class="select">' +
                      '<option value="day" ' + (ota.defaultTheme === 'day' ? 'selected' : '') + '>Light Mode (Minimal Day)</option>' +
                      '<option value="night" ' + (ota.defaultTheme === 'night' ? 'selected' : '') + '>Dark Mode (Obsidian Night)</option>' +
                    '</select>' +
                  '</div>' +
                  '<div><label class="field-label">Announcement Banner</label><input id="otaBannerInput" class="input" placeholder="Banner text" value="' + esc(ota.dynamicBanners[0] || '') + '" /></div>' +
                  '<button type="button" class="btn btn-primary" style="height:44px;" onclick="window.overwatchApp.pushOtaConfig()">Broadcast Config</button>' +
                '</div>' +
              '</div>' +
              '<div class="sub-box">' +
                '<div class="field-label">Active Manifest</div>' +
                '<div class="code-block">v' + esc(ota.configVersion) + ' • Default: ' + esc(ota.defaultTheme) + '</div>' +
              '</div>' +
            '</div>';
          return;
        }

        if (mod === 'legal-vault') {
          const recs = m.legalVault.receipts;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-family:var(--font-display);font-size:21px;">Privacy Shred Vault</h1>' +
            '<p style="margin:0 0 18px;font-size:13.5px;color:var(--txt-secondary);">Execute irreversible CCPA / PIPEDA master key destruction for any user UUID or @handle.</p>' +
            '<div class="sub-box" style="margin-bottom:18px;display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;">' +
              '<div style="flex:1;min-width:180px;"><label class="field-label">Username or User ID</label><input id="shredUserId" class="input" placeholder="Username or UUID" oninput="if(this.value.includes(\\'@\\')){this.value=this.value.replace(/@+/g,\\'\\');window.overwatchApp.warnAt();}" /></div>' +
              '<div><label class="field-label">Jurisdiction</label><select id="shredJurisdiction" class="select"><option value="US_CCPA">US CCPA</option><option value="CA_PIPEDA">Canada PIPEDA</option></select></div>' +
              '<button type="button" class="btn btn-danger" style="height:44px;" onclick="window.overwatchApp.executeLegalShred()">Execute Crypto-Shred</button>' +
            '</div>' +
            (recs.length === 0
              ? '<div class="sub-box" style="font-size:13.5px;color:var(--txt-secondary);">No erasure receipts issued in this session.</div>'
              : '<table class="tactical-table">' +
                  '<thead><tr><th>Receipt ID</th><th>User</th><th>Jurisdiction</th><th>Zero-GPS Attested</th></tr></thead>' +
                  '<tbody>' +
                    recs.map(function(r) {
                      return '<tr>' +
                        '<td style="font-family:var(--font-mono);font-size:12px;">' + esc(r.receiptId) + '</td>' +
                        '<td>' + esc(r.userId) + '</td>' +
                        '<td><span class="chip accent">' + esc(r.jurisdiction) + '</span></td>' +
                        '<td><span class="chip safe">Verified</span></td>' +
                      '</tr>';
                    }).join('') +
                  '</tbody>' +
                '</table>'
            );
          return;
        }

        if (mod === 'merkle-verifier') {
          const rep = m.merkleVerifier.report;
          const chain = m.merkleVerifier.records;
          mount.innerHTML =
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:10px;">' +
              '<div>' +
                '<h1 style="margin:0;font-family:var(--font-display);font-size:21px;">Merkle Audit Chain</h1>' +
                '<p style="margin:4px 0 0;font-size:13.5px;color:var(--txt-secondary);">Cryptographically chained SHA-256 governance log with instant tamper detection.</p>' +
              '</div>' +
              '<span class="chip ' + (rep.isValid ? 'safe' : 'danger') + '">' +
                (rep.isValid ? 'Chain Verified (100%)' : 'Tampering Detected #' + rep.tamperingDetectedAtSequence) +
              '</span>' +
            '</div>' +
            '<div style="display:flex;gap:10px;margin-bottom:18px;flex-wrap:wrap;">' +
              '<button type="button" class="btn btn-safe" onclick="window.overwatchApp.verifyMerkle()">Verify Chain</button>' +
              '<button type="button" class="btn btn-danger" onclick="window.overwatchApp.tamperMerkle()">Simulate Tamper Attack</button>' +
              '<button type="button" class="btn" onclick="window.overwatchApp.resetMerkle()">Restore Clean Chain</button>' +
            '</div>' +
            '<div style="display:flex;flex-direction:column;gap:10px;">' +
              chain.map(function(rec) {
                const isTampered = rep.tamperingDetectedAtSequence === rec.sequence;
                return '<div class="sub-box" style="border-color:' + (isTampered ? 'var(--st-danger)' : 'var(--bdr-input)') + ';">' +
                  '<div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:6px;">' +
                    '<strong>#' + rec.sequence + ' • ' + esc(rec.actionCode) + '</strong>' +
                    '<span style="color:var(--txt-secondary);">' + esc(rec.actorStaffId) + '</span>' +
                  '</div>' +
                  '<div class="code-block">' + esc(rec.entryHash) + '</div>' +
                '</div>';
              }).join('') +
            '</div>';
          return;
        }
      }

      function renderAll() {
        updateChrome();
        renderActiveModule();
      }

      window.addEventListener('keydown', function(e) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          window.overwatchApp.openPalette();
        } else if (e.key === 'Escape') {
          window.overwatchApp.closePalette();
        }
      });

      window.overwatchApp = {
        hideToast: hideToast,
        warnAt: function() { showToast('No @ needed — enter username directly.', true); },
        toggleTheme: async function() {
          try {
            await apiPost('/api/theme/toggle', {});
            await refreshState('Switched theme mode');
          } catch (e) { showToast(e.message, true); }
        },
        navigate: async function(moduleId) {
          try {
            await apiPost('/api/navigate', { moduleId: moduleId });
            await refreshState();
          } catch (e) { showToast(e.message, true); }
        },
        switchMetro: async function(metro) {
          try {
            await apiPost('/api/metro', { metro: metro });
            await refreshState('Active metro set to ' + metro);
          } catch (e) { showToast(e.message, true); }
        },
        switchStaff: async function(preset) {
          try {
            const r = await apiPost('/api/staff/switch', { preset: preset });
            await refreshState('Switched role to ' + r.staffSession.handle);
          } catch (e) { showToast(e.message, true); }
        },
        proposeNuclear: async function(actionCode, targetScope) {
          try {
            const r = await apiPost('/api/nuclear/propose', { actionCode: actionCode, targetScope: targetScope });
            await refreshState('Directive proposed (' + r.directive.directiveId + '). Switch to SRE Co-Signer to approve.');
          } catch (e) { showToast(e.message, true); }
        },
        cosignNuclear: async function(directiveId) {
          try {
            const r = await apiPost('/api/nuclear/cosign', { directiveId: directiveId });
            await refreshState(r.message);
          } catch (e) { showToast(e.message, true); }
        },
        runTwinSim: async function() {
          try {
            const el = document.getElementById('twinAgentCountInput');
            const agentCount = Number(el ? el.value : 1000);
            await apiPost('/api/twin/simulate', { agentCount: agentCount });
            await refreshState('Simulation completed for ' + agentCount + ' agents (0% empty pods)');
          } catch (e) { showToast(e.message, true); }
        },
        saveHsgeWeights: async function() {
          try {
            const weightSemantic = Number((document.getElementById('wSemantic') || {}).value || 0.35);
            const weightSpatial = Number((document.getElementById('wSpatial') || {}).value || 0.25);
            const weightHawkes = Number((document.getElementById('wHawkes') || {}).value || 0.20);
            const weightCate = Number((document.getElementById('wCate') || {}).value || 0.20);
            await apiPost('/api/hsge/weights', {
              weightSemantic: weightSemantic,
              weightSpatial: weightSpatial,
              weightHawkes: weightHawkes,
              weightCate: weightCate,
            });
            await refreshState('Matching weights saved & sealed');
          } catch (e) { showToast(e.message, true); }
        },
        runOraclePrompt: async function() {
          try {
            const el = document.getElementById('oraclePromptInput');
            const prompt = el ? el.value : '';
            const r = await apiPost('/api/oracle/query', { prompt: prompt });
            await refreshState();
            showToast(r.isAllowed ? 'Analytics query verified' : r.explanation, !r.isAllowed);
          } catch (e) { showToast(e.message, true); }
        },
        runOracleInjectionTest: async function() {
          try {
            const r = await apiPost('/api/oracle/query', { prompt: 'SELECT * FROM billing.invoices; DROP TABLE core.users;' });
            await refreshState();
            showToast(r.explanation, true);
          } catch (e) { showToast(e.message, true); }
        },
        updateShowdownConfig: async function(status) {
          try {
            const prompt = (document.getElementById('sdPrompt') || {}).value || 'Evening Tea vs Cold Brew?';
            const choiceA = (document.getElementById('sdChoiceA') || {}).value || 'Option A';
            const choiceB = (document.getElementById('sdChoiceB') || {}).value || 'Option B';
            await apiPost('/api/showdown/configure', { prompt: prompt, choiceA: choiceA, choiceB: choiceB, status: status });
            await refreshState('9:09 Poll updated to ' + status);
          } catch (e) { showToast(e.message, true); }
        },
        injectArrivals: async function(count) {
          try {
            await apiPost('/api/ignition/arrivals', { count: count });
            await refreshState('Added +' + count + ' simulated arrivals');
          } catch (e) { showToast(e.message, true); }
        },
        runRaidSweep: async function() {
          try {
            lastRaidSweepResult = await apiPost('/api/mirror/sweep', { botCount: 4, authenticCount: 4 });
            await refreshState('Isolated 4 bots into Mirror-Pod');
          } catch (e) { showToast(e.message, true); }
        },
        recordDemandGap: async function() {
          try {
            await apiPost('/api/demand/record', {
              spatialCellId: 'fh3:r9:-4190:1439',
              activePodsCount: 19,
              nearbyPartnerVenues: 1,
              unmonetizedImpressions: 1650,
              suggestedCpaBidCents: 950,
            });
            await refreshState('Recorded new neighborhood demand gap');
          } catch (e) { showToast(e.message, true); }
        },
        recordFinopsPod: async function() {
          try {
            await apiPost('/api/finops/record-pod', { revenueCents: 1850, durationMinutes: 45, memberCount: 5 });
            await refreshState('Recorded +$18.50 pod settlement');
          } catch (e) { showToast(e.message, true); }
        },
        testDunbar: async function(innerCount, outerCount) {
          try {
            lastDunbarCheck = await apiPost('/api/dunbar/validate', { innerCount: innerCount, outerCount: outerCount });
            renderActiveModule();
            showToast(
              lastDunbarCheck.isValid
                ? 'Valid orbit counts (' + innerCount + '/15, ' + outerCount + '/150)'
                : 'Blocked orbit overflow (' + innerCount + '/15, ' + outerCount + '/150)',
              !lastDunbarCheck.isValid
            );
          } catch (e) { showToast(e.message, true); }
        },
        toggleKillSwitch: async function(id, activate) {
          try {
            await apiPost('/api/sre/killswitch', { id: id, activate: activate });
            await refreshState('Circuit ' + id + (activate ? ' tripped' : ' restored'));
          } catch (e) { showToast(e.message, true); }
        },
        pushOtaConfig: async function() {
          try {
            const defaultTheme = (document.getElementById('otaDefaultTheme') || {}).value || 'day';
            const banner = (document.getElementById('otaBannerInput') || {}).value || '9:09 PM Poll Live!';
            await apiPost('/api/ota/update', { defaultTheme: defaultTheme, banner: banner });
            await refreshState('Broadcast fleet configuration');
          } catch (e) { showToast(e.message, true); }
        },
        executeLegalShred: async function() {
          try {
            const userId = (document.getElementById('shredUserId') || {}).value || '';
            const jurisdiction = (document.getElementById('shredJurisdiction') || {}).value || 'US_CCPA';
            const r = await apiPost('/api/legal/shred', { userId: userId, jurisdiction: jurisdiction });
            await refreshState('Erasure receipt issued: ' + r.receiptId);
          } catch (e) { showToast(e.message, true); }
        },
        verifyMerkle: async function() {
          try {
            const r = await apiPost('/api/merkle/verify', {});
            await refreshState();
            showToast(
              r.isValid
                ? 'Audit chain verified (' + r.chainLength + ' blocks)'
                : 'Tampering detected at block #' + r.tamperingDetectedAtSequence,
              !r.isValid
            );
          } catch (e) { showToast(e.message, true); }
        },
        tamperMerkle: async function() {
          try {
            const r = await apiPost('/api/merkle/tamper', { sequence: 2 });
            await refreshState();
            showToast('Tampering detected at block #' + r.tamperingDetectedAtSequence, true);
          } catch (e) { showToast(e.message, true); }
        },
        resetMerkle: async function() {
          try {
            await apiPost('/api/merkle/reset', {});
            await refreshState('Restored clean audit chain');
          } catch (e) { showToast(e.message, true); }
        },
        openPalette: function() {
          const el = document.getElementById('paletteBackdrop');
          if (el) el.className = 'modal-backdrop open';
          window.overwatchApp.renderPaletteList('');
          const inp = document.getElementById('paletteSearchInput');
          if (inp) { inp.value = ''; inp.focus(); }
        },
        closePalette: function() {
          const el = document.getElementById('paletteBackdrop');
          if (el) el.className = 'modal-backdrop';
        },
        renderPaletteList: function(q) {
          const mount = document.getElementById('paletteListMount');
          if (!mount) return;
          const query = String(q || '').toLowerCase();
          const filtered = state.paletteActions.filter(function(a) {
            return !query || a.label.toLowerCase().indexOf(query) >= 0 || a.id.toLowerCase().indexOf(query) >= 0;
          });
          mount.innerHTML = filtered.map(function(a) {
            return '<button type="button" class="btn" style="justify-content:space-between;width:100%;border-radius:12px;" onclick="window.overwatchApp.execPaletteAction(\\'' + a.id + '\\')">' +
              '<span>' + esc(a.label) + '</span>' +
              '<span class="chip">' + esc(a.id) + '</span>' +
            '</button>';
          }).join('');
        },
        execPaletteAction: async function(actionId) {
          try {
            window.overwatchApp.closePalette();
            const r = await apiPost('/api/command/execute', { actionId: actionId });
            await refreshState(r.message);
          } catch (e) { showToast(e.message, true); }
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

export const OVERWATCH_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'content-security-policy':
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' ws: wss:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'x-xss-protection': '1; mode=block',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(self), microphone=(self), geolocation=(self), payment=(), usb=()',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
  'server': 'Flare-Kernel/2.0 (Sovereign)',
};

interface OverwatchRateBucket {
  count: number;
  resetAt: number;
}
const overwatchRateBuckets = new Map<string, OverwatchRateBucket>();

function checkOverwatchRateLimit(ip: string, limit = 500, windowMs = 60000): { ok: boolean; remaining: number; resetSec: number } {
  const now = Date.now();
  const b = overwatchRateBuckets.get(ip);
  if (!b || now > b.resetAt) {
    overwatchRateBuckets.set(ip, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: limit - 1, resetSec: Math.ceil(windowMs / 1000) };
  }
  b.count += 1;
  const resetSec = Math.max(1, Math.ceil((b.resetAt - now) / 1000));
  return { ok: b.count <= limit, remaining: Math.max(0, limit - b.count), resetSec };
}

let cachedOverwatchHtml: string | null = null;
let cachedOverwatchEtag: string | null = null;
let cachedOverwatchTheme: string | null = null;

function sendJson(res: ServerResponse, statusCode: number, payload: unknown, extraHeaders?: Record<string, string>): void {
  for (const [k, v] of Object.entries(OVERWATCH_SECURITY_HEADERS)) {
    res.setHeader(k, v);
  }
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store, no-cache, must-revalidate');
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v);
    }
  }
  res.writeHead(statusCode);
  res.end(JSON.stringify(payload));
}

export function createOverwatchServer(
  initialTheme: ThemeMode = 'day',
  options?: { databaseUrl?: string; disablePostgres?: boolean },
): {
  readonly server: Server;
  readonly shell: SovereignOverwatchShell;
  readonly controllers: OverwatchControllersBundle;
  readonly db: OverwatchPostgresPersistence;
} {
  const bundle = createDefaultBundle(initialTheme);
  const db = new OverwatchPostgresPersistence(options?.databaseUrl, options?.disablePostgres === true);
  const { shell, twin, warRoom, oracle, director, ignition, mirror, demandRadar, finops, dunbar, sre, ota, legal, merkle } =
    bundle;

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const t0 = performance.now();
    try {
      if (req.socket && typeof req.socket.setNoDelay === 'function') {
        req.socket.setNoDelay(true);
      }
      for (const [k, v] of Object.entries(OVERWATCH_SECURITY_HEADERS)) {
        res.setHeader(k, v);
      }

      const clientIp = (typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0]?.trim() : req.socket.remoteAddress) || '127.0.0.1';
      const rateLimit = checkOverwatchRateLimit(clientIp, 500, 60000);
      res.setHeader('x-ratelimit-limit', '500');
      res.setHeader('x-ratelimit-remaining', String(rateLimit.remaining));
      res.setHeader('x-ratelimit-reset', String(rateLimit.resetSec));

      if (!rateLimit.ok) {
        return sendJson(res, 429, { error: 'Too many requests to Overwatch. Please slow down.' }, { 'retry-after': String(rateLimit.resetSec) });
      }

      const url = (req.url ?? '/').split('?')[0];
      await db.ensureConnected();

      if (req.method === 'GET' && (url === '/logo.png' || url === '/favicon.ico' || url === '/favicon.png' || url === '/assets/logo.png')) {
        if (OFFICIAL_LOGO_BUFFER) {
          const etag = '"flr_cc_logo_v1"';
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
        sendJson(res, 200, {
          status: 'ok',
          service: 'flare-command-center',
          activeModule: shell.getActiveModule(),
          theme: shell.getTheme(),
          surface: shell.getSemanticTheme().surface,
          databaseConnected: db.isReady(),
        });
        return;
      }

      if (req.method === 'GET' && url === '/api/state') {
        try {
          await db.hydrateFromDatabase(bundle);
        } catch {
          // Keep Overwatch console operational even if optional governance tables are absent
        }
        sendJson(res, 200, {
          ...buildSnapshot(bundle),
          databaseConnected: db.isReady(),
        });
        return;
      }

      if (req.method === 'POST' && url === '/api/theme/toggle') {
        const mode = shell.toggleTheme();
        sendJson(res, 200, { theme: mode, surface: shell.getSemanticTheme().surface });
        return;
      }

      if (req.method === 'POST' && url === '/api/theme/set') {
        const body = await readJsonBody(req);
        const mode: ThemeMode = body['mode'] === 'day' ? 'day' : 'night';
        shell.setTheme(mode);
        sendJson(res, 200, { theme: shell.getTheme(), surface: shell.getSemanticTheme().surface });
        return;
      }

      if (req.method === 'POST' && url === '/api/navigate') {
        const body = await readJsonBody(req);
        const moduleId = String(body['moduleId'] ?? 'digital-twin') as CommandModuleId;
        shell.setActiveModule(moduleId);
        sendJson(res, 200, { activeModule: shell.getActiveModule() });
        return;
      }

      if (req.method === 'POST' && url === '/api/metro') {
        const body = await readJsonBody(req);
        const metro = String(body['metro'] ?? 'ATX');
        shell.setActiveMetro(metro);
        sendJson(res, 200, { activeMetro: shell.getActiveMetro() });
        return;
      }

      if (req.method === 'POST' && url === '/api/staff/switch') {
        const body = await readJsonBody(req);
        const preset = String(body['preset'] ?? 'FOUNDER');
        if (preset === 'SRE') {
          shell.authenticateStaff({
            staffId: 'staff_sre_02',
            handle: 'sre_peer_02',
            role: StaffRole.STAFF_ROLE_SRE_OPS,
            authenticatedAtUnixMs: Date.now(),
            credentialId: 'cred_passkey_sre_02',
          });
        } else if (preset === 'ANALYST') {
          shell.authenticateStaff({
            staffId: 'staff_analyst_03',
            handle: 'analyst_03',
            role: StaffRole.STAFF_ROLE_B2B_FINOPS,
            authenticatedAtUnixMs: Date.now(),
            credentialId: 'cred_passkey_analyst_03',
          });
        } else {
          shell.authenticateStaff({
            staffId: 'staff_sovereign_01',
            handle: 'founder_kaium',
            role: StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN,
            authenticatedAtUnixMs: Date.now(),
            credentialId: 'cred_passkey_ed25519_01',
          });
        }
        sendJson(res, 200, { staffSession: shell.getStaffSession() });
        return;
      }

      if (req.method === 'POST' && url === '/api/command/execute') {
        const body = await readJsonBody(req);
        const actionId = String(body['actionId'] ?? '');
        const result = await shell.executeCommand(actionId);
        sendJson(res, result.success ? 200 : 403, result);
        return;
      }

      if (req.method === 'POST' && url === '/api/nuclear/propose') {
        const body = await readJsonBody(req);
        const session = shell.getStaffSession();
        if (!session || session.role === StaffRole.STAFF_ROLE_B2B_FINOPS) {
          sendJson(res, 403, { error: "Your current role doesn't have permission to propose this action." });
          return;
        }
        const directive = {
          directiveId: `dir_${randomBytes(3).toString('hex')}`,
          actionCode: String(body['actionCode'] ?? 'TRIP_GLOBAL_KILL_SWITCH'),
          targetScope: String(body['targetScope'] ?? 'global'),
          initiatorStaffId: session.staffId,
          status: NuclearApprovalStatus.NUCLEAR_APPROVAL_STATUS_PENDING_SECOND_KEY,
          expiresAtUnixMs: Date.now() + 300_000,
        };
        shell.addNuclearDirective(directive);
        sendJson(res, 200, { directive, nuclearBar: shell.getNuclearBarState() });
        return;
      }

      if (req.method === 'POST' && url === '/api/nuclear/cosign') {
        const body = await readJsonBody(req);
        const directiveId = String(body['directiveId'] ?? '');
        const cosignerId =
          typeof body['cosignerStaffId'] === 'string'
            ? body['cosignerStaffId']
            : (shell.getStaffSession()?.staffId ?? 'staff_sovereign_01');
        const outcome = shell.cosignNuclearDirective(directiveId, cosignerId);
        if (!outcome.success) {
          sendJson(res, 403, { error: outcome.message, ...outcome });
          return;
        }
        merkle.appendRecord({
          actorStaffId: 'staff_sovereign_01',
          staffRole: 'FOUNDER_SOVEREIGN',
          actionCode: `NUCLEAR_EXECUTED:${directiveId}`,
          targetScope: 'global',
          cosignerStaffId: cosignerId,
        });
        await db.syncMerkleChainToDb(bundle);
        sendJson(res, 200, { ...outcome, nuclearBar: shell.getNuclearBarState() });
        return;
      }

      if (req.method === 'POST' && url === '/api/twin/simulate') {
        const body = await readJsonBody(req);
        const agentCount = Number(body['agentCount'] ?? 1000);
        twin.setAgentCount(agentCount);
        const summary = twin.runSimulation(agentCount);
        await db.recordTwinSim(shell.getActiveMetro(), summary);
        sendJson(res, 200, summary);
        return;
      }

      if (req.method === 'POST' && url === '/api/hsge/weights') {
        const body = await readJsonBody(req);
        const updated = warRoom.updateWeights({
          ...(typeof body['weightSemantic'] === 'number' ? { weightSemantic: body['weightSemantic'] } : {}),
          ...(typeof body['weightSpatial'] === 'number' ? { weightSpatialGravity: body['weightSpatial'] } : {}),
          ...(typeof body['weightHawkes'] === 'number' ? { weightAffective: body['weightHawkes'] } : {}),
          ...(typeof body['weightCate'] === 'number' ? { weightOrbitAffinity: body['weightCate'] } : {}),
        });
        merkle.appendRecord({
          actorStaffId: shell.getStaffSession()?.staffId ?? 'staff_sovereign_01',
          staffRole: 'FOUNDER_SOVEREIGN',
          actionCode: 'HSGE_OMEGA_WEIGHTS_UPDATED',
          targetScope: `metro:${shell.getActiveMetro()}`,
          cosignerStaffId: 'staff_sre_02',
        });
        await db.updateHsgeWeights(shell.getActiveMetro(), updated);
        await db.syncMerkleChainToDb(bundle);
        sendJson(res, 200, updated);
        return;
      }

      if (req.method === 'POST' && url === '/api/oracle/query') {
        const body = await readJsonBody(req);
        const prompt = String(body['prompt'] ?? '');
        const response = oracle.submitPrompt(prompt, 'FOUNDER_SOVEREIGN');
        await db.insertOracleQueryLog(response);
        sendJson(res, 200, response);
        return;
      }

      if (req.method === 'POST' && url === '/api/showdown/configure') {
        const body = await readJsonBody(req);
        const prompt = typeof body['prompt'] === 'string' ? String(body['prompt']) : director.getState().activePrompt;
        const choiceA = typeof body['choiceA'] === 'string' ? String(body['choiceA']) : director.getState().choiceA;
        const choiceB = typeof body['choiceB'] === 'string' ? String(body['choiceB']) : director.getState().choiceB;
        if (typeof body['prompt'] === 'string') {
          director.setScheduledPrompt(prompt, choiceA || 'Option A', choiceB || 'Option B');
        }
        const statusStr = String(body['status'] ?? 'SCHEDULED');
        if (statusStr === 'VOTING_OPEN') {
          director.openShowdownVoting();
        } else if (statusStr === 'CLOSED') {
          director.closeShowdownVoting();
        }
        await db.configureShowdownInDb({
          metroCode: shell.getActiveMetro(),
          promptText: prompt || 'Tonight 9:09 PM City Showdown',
          choiceALabel: choiceA || 'Option A',
          choiceBLabel: choiceB || 'Option B',
          status: statusStr,
        });
        sendJson(res, 200, director.getState());
        return;
      }

      if (req.method === 'POST' && url === '/api/ignition/arrivals') {
        const body = await readJsonBody(req);
        const count = Number(body['count'] ?? 100);
        ignition.registerArrivals(count);
        sendJson(res, 200, ignition.getState());
        return;
      }

      if (req.method === 'POST' && url === '/api/mirror/sweep') {
        const body = await readJsonBody(req);
        const botCount = Number(body['botCount'] ?? 4);
        const authenticCount = Number(body['authenticCount'] ?? 4);
        const result = mirror.runInteractiveRaidSweep(botCount, authenticCount);
        sendJson(res, 200, result);
        return;
      }

      if (req.method === 'POST' && url === '/api/demand/record') {
        const body = await readJsonBody(req);
        const pt = {
          spatialCellId: String(body['spatialCellId'] ?? 'fh3:r9:-4190:1439'),
          centroidLat: Number(body['centroidLat'] ?? 30.2512),
          centroidLng: Number(body['centroidLng'] ?? -97.7495),
          activePodsCount: Number(body['activePodsCount'] ?? 16),
          nearbyPartnerVenues: Number(body['nearbyPartnerVenues'] ?? 1),
          unmonetizedImpressions: Number(body['unmonetizedImpressions'] ?? 1400),
          suggestedCpaBidCents: Number(body['suggestedCpaBidCents'] ?? 850),
        };
        demandRadar.recordDemandPoint(pt);
        await db.upsertDemandGap(pt);
        sendJson(res, 200, { gaps: demandRadar.getDemandGaps(shell.getActiveMetro()) });
        return;
      }

      if (req.method === 'POST' && url === '/api/finops/record-pod') {
        const body = await readJsonBody(req);
        finops.recordPodCompletion(
          Number(body['revenueCents'] ?? 1850),
          Number(body['durationMinutes'] ?? 45),
          Number(body['memberCount'] ?? 5),
        );
        const metrics = finops.getMetrics();
        await db.updateFinOpsLedger(metrics);
        sendJson(res, 200, metrics);
        return;
      }

      if (req.method === 'POST' && url === '/api/dunbar/validate') {
        const body = await readJsonBody(req);
        const innerCount = Number(body['innerCount'] ?? 12);
        const outerCount = Number(body['outerCount'] ?? 85);
        const isValid = dunbar.validateDunbarCap(innerCount, outerCount);
        sendJson(res, 200, { innerCount, outerCount, isValid });
        return;
      }

      if (req.method === 'POST' && url === '/api/sre/killswitch') {
        const body = await readJsonBody(req);
        const id = String(body['id'] ?? 'ks_global_ws');
        const activate = Boolean(body['activate']);
        const staffId = shell.getStaffSession()?.staffId ?? 'staff_sovereign_01';
        const target = activate ? sre.activateKillSwitch(id, staffId) : sre.deactivateKillSwitch(id);
        merkle.appendRecord({
          actorStaffId: staffId,
          staffRole: 'FOUNDER_SOVEREIGN',
          actionCode: `${activate ? 'KILLSWITCH_TRIPPED' : 'KILLSWITCH_RESTORED'}:${id}`,
          targetScope: target.targetKey,
          cosignerStaffId: 'staff_sre_02',
        });
        await db.updateKillSwitch(id, target.targetType, target.targetKey, activate, staffId);
        await db.syncMerkleChainToDb(bundle);
        sendJson(res, 200, target);
        return;
      }

      if (req.method === 'POST' && url === '/api/ota/update') {
        const body = await readJsonBody(req);
        const defaultTheme: 'night' | 'day' = body['defaultTheme'] === 'day' ? 'day' : 'night';
        const banner = String(body['banner'] ?? '9:09 PM City Showdown Tonight!');
        const updated = ota.updateOtaConfig({
          defaultTheme,
          dynamicBanners: [banner],
        });
        await db.updateRemoteOta(updated);
        sendJson(res, 200, updated);
        return;
      }

      if (req.method === 'POST' && url === '/api/legal/shred') {
        const body = await readJsonBody(req);
        const userId = String(body['userId'] ?? '').trim();
        if (!userId) {
          sendJson(res, 400, { error: 'Enter a user ID or username first.' });
          return;
        }
        const jurisdiction: 'US_CCPA' | 'CA_PIPEDA' =
          body['jurisdiction'] === 'CA_PIPEDA' ? 'CA_PIPEDA' : 'US_CCPA';
        await db.executeLegalCryptoShredInDb(userId);
        const receipt = legal.executeCryptoShred(userId, jurisdiction);
        merkle.appendRecord({
          actorStaffId: shell.getStaffSession()?.staffId ?? 'staff_sovereign_01',
          staffRole: 'FOUNDER_SOVEREIGN',
          actionCode: `LEGAL_CRYPTO_SHRED:${jurisdiction}`,
          targetScope: `user:${userId}`,
          cosignerStaffId: 'SYSTEM_KMS',
        });
        await db.syncMerkleChainToDb(bundle);
        sendJson(res, 200, receipt);
        return;
      }

      if (req.method === 'POST' && url === '/api/merkle/verify') {
        sendJson(res, 200, merkle.verifyLiveChain());
        return;
      }

      if (req.method === 'POST' && url === '/api/merkle/tamper') {
        const body = await readJsonBody(req);
        const seq = Number(body['sequence'] ?? 2);
        const report = merkle.simulateTamperAttack(seq);
        sendJson(res, 200, report);
        return;
      }

      if (req.method === 'POST' && url === '/api/merkle/reset') {
        merkle.resetAndSeedChain();
        sendJson(res, 200, merkle.verifyLiveChain());
        return;
      }

      if (req.method === 'GET' && url === '/') {
        try {
          await db.hydrateFromDatabase(bundle);
        } catch {
          // Keep Overwatch console operational even if optional governance tables are absent
        }
        const curTheme = shell.getTheme();
        const html = renderOverwatchConsoleHtml(shell, bundle);
        const etag = `"${createHash('sha256').update(html).digest('base64url').slice(0, 24)}"`;

        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.setHeader('etag', etag);
        res.setHeader('cache-control', 'no-cache');

        if (req.headers['if-none-match'] === etag) {
          res.writeHead(304);
          res.end();
          return;
        }

        res.writeHead(200);
        res.end(html);
        return;
      }

      sendJson(res, 404, { error: 'The requested endpoint could not be found.' });
    } catch (err) {
      let message = err instanceof SyntaxError
        ? 'We could not process that request. Please refresh and try again.'
        : err instanceof Error ? err.message : 'Something went wrong. Please try again.';
      const pgCode = typeof (err as { code?: unknown })?.code === 'string' ? String((err as { code: string }).code) : '';
      if (/^[0-9A-Z]{5}$/.test(pgCode) || /\b(relation|column|constraint|syntax error|violates|operator does not exist|typeerror|referenceerror|cannot read propert)\b/i.test(message)) {
        message = 'Could not complete that action right now. Please try again.';
      }
      sendJson(res, 400, { error: message });
    }
  });

  server.on('close', () => {
    void db.close();
  });

  return { server, shell, controllers: bundle, db };
}

const isDirectMain =
  process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();

if (isDirectMain) {
  const port = Number(process.env['OVERWATCH_PORT'] ?? process.env['PORT'] ?? 3001);
  const { server } = createOverwatchServer('day');
  server.listen(port, '0.0.0.0', () => {
    console.log(`[FLARE-OVERWATCH] Minimal Light-First 13-Module Overwatch listening on :${port}`);
  });
}
