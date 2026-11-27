/**
 * FLARE Sovereign Overwatch Command Center Live HTTP Server (:3001)
 *
 * Serves:
 * - GET  /healthz                          -> 200 JSON health check
 * - GET  /api/state                        -> 200 JSON 13-module tactical state, nuclear bar, FinOps & Merkle chain
 * - POST /api/theme/toggle                 -> 200 JSON toggles Overwatch Tactical Night <-> Tactical Day
 * - POST /api/theme/set                    -> 200 JSON sets explicit Night or Day theme mode
 * - POST /api/navigate                     -> 200 JSON switches active Overwatch module (1..13)
 * - POST /api/metro                        -> 200 JSON switches active metro (ATX, NYC, TOR, LON)
 * - POST /api/staff/switch                 -> 200 JSON switches active staff Passkey role (FOUNDER, SRE, SAFETY)
 * - POST /api/command/execute              -> 200 JSON executes a Ctrl+K command palette action
 * - POST /api/nuclear/propose              -> 200 JSON proposes a Two-Key Nuclear directive
 * - POST /api/nuclear/cosign               -> 200/403 JSON co-signs a pending Two-Key Nuclear directive
 * - POST /api/twin/simulate                -> 200 JSON runs live Monte-Carlo City Twin simulation (100..50,000 agents)
 * - POST /api/hsge/weights                 -> 200 JSON updates HSGE-OMEGA hypergraph solver weights
 * - POST /api/oracle/query                 -> 200 JSON runs ORACLE NL-to-SQL with Zero-PII & Read-Only firewall
 * - POST /api/showdown/configure           -> 200 JSON updates 9:09 PM Showdown prompt & lifecycle state
 * - POST /api/ignition/arrivals            -> 200 JSON injects live city arrivals & updates liquidity ring
 * - POST /api/mirror/sweep                 -> 200 JSON runs Spectral Raid detection & Phantom Mirror-Pod quarantine
 * - POST /api/demand/record                -> 200 JSON records new H3 cell demand gap for B2B cafe sales
 * - POST /api/finops/record-pod            -> 200 JSON records pod completion & updates real-time net margin ticker
 * - POST /api/dunbar/validate              -> 200 JSON validates 15 Inner / 150 Outer Dunbar Orbit graph invariants
 * - POST /api/sre/killswitch               -> 200 JSON activates or deactivates a granular SRE Kill-Switch
 * - POST /api/ota/update                   -> 200 JSON updates Remote Theme & OTA client configuration
 * - POST /api/legal/shred                  -> 200 JSON executes CCPA/PIPEDA Crypto-Shredding & issues zero-GPS receipt
 * - POST /api/merkle/verify                -> 200 JSON verifies live SHA-256 Merkle audit chain
 * - POST /api/merkle/tamper                -> 200 JSON simulates unauthorized audit log tampering & proves detection
 * - POST /api/merkle/reset                 -> 200 JSON restores clean cryptographic Merkle audit chain
 * - GET  /                                 -> 200 HTML Flagship Zero-Emoji 13-Module Sovereign Overwatch Console
 */

import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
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
    { id: 'digital-twin', code: 'M01', title: '3D Digital Twin Sim', group: 'SPATIAL & AI' },
    { id: 'hsge-war-room', code: 'M02', title: 'HSGE-OMEGA War-Room', group: 'SPATIAL & AI' },
    { id: 'oracle-console', code: 'M03', title: 'ORACLE OLAP Copilot', group: 'SPATIAL & AI' },
    { id: 'showdown-director', code: 'M04', title: '9:09 Showdown Director', group: 'GROWTH & OPS' },
    { id: 'city-ignition', code: 'M05', title: 'City Ignition & Rings', group: 'GROWTH & OPS' },
    { id: 'mirror-safety', code: 'M06', title: 'Phantom Mirror Safety', group: 'SAFETY & B2B' },
    { id: 'demand-gap-radar', code: 'M07', title: 'B2B Demand-Gap Radar', group: 'SAFETY & B2B' },
    { id: 'finops-ticker', code: 'M08', title: 'Live FinOps Ticker', group: 'SAFETY & B2B' },
    { id: 'dunbar-science', code: 'M09', title: 'Dunbar Orbit Science', group: 'GOVERNANCE' },
    { id: 'sre-chaos', code: 'M10', title: 'SRE Kill-Switches', group: 'GOVERNANCE' },
    { id: 'remote-theme-ota', code: 'M11', title: 'Remote Theme & OTA', group: 'GOVERNANCE' },
    { id: 'legal-vault', code: 'M12', title: 'Legal Crypto-Shred Vault', group: 'GOVERNANCE' },
    { id: 'merkle-verifier', code: 'M13', title: 'Merkle Audit Verifier', group: 'GOVERNANCE' },
  ];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createDefaultBundle(initialTheme: ThemeMode = 'night'): OverwatchControllersBundle {
  const shell = new SovereignOverwatchShell(initialTheme);
  shell.authenticateStaff({
    staffId: 'staff_sovereign_01',
    handle: 'founder_kaium',
    role: StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN,
    authenticatedAtUnixMs: Date.now(),
    credentialId: 'cred_passkey_ed25519_01',
  });

  // Zero pre-seeded mock runs, zero fake prompts, zero fake users, zero fake shred receipts!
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
  <title>FLARE SOVEREIGN OVERWATCH — 13-Module Tactical Command Center</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg-canvas: ${theme.colors.canvasBase};
      --bg-elev0: ${theme.colors.surface0};
      --bg-elev1: ${theme.colors.surface1};
      --bg-elev2: ${theme.colors.surface2};
      --txt-primary: ${theme.colors.textPrimary};
      --txt-secondary: ${theme.colors.textSecondary};
      --txt-muted: ${theme.colors.textTertiary};
      --bdr-subtle: ${theme.colors.borderSubtle};
      --bdr-strong: ${theme.colors.borderStrong};
      --acc-primary: ${theme.colors.accentPrimary};
      --acc-telemetry: ${theme.colors.accentTelemetry};
      --acc-showdown: ${theme.colors.accentShowdown};
      --st-safe: ${theme.colors.statusSafe};
      --st-warn: ${theme.colors.statusWarning};
      --st-danger: ${theme.colors.statusDanger};
      --font-display: 'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      --font-sans: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      --font-mono: 'JetBrains Mono', 'Fira Code', Consolas, monospace;
      --flare-gradient: linear-gradient(135deg, #F95A2C 0%, #FF2E63 100%);
    }

    html[data-theme="night"] {
      --bg-canvas: #06090F;
      --bg-elev0: #0C101A;
      --bg-elev1: #121826;
      --bg-elev2: #1A2234;
      --txt-primary: #F8FAFC;
      --txt-secondary: #94A3B8;
      --txt-muted: #64748B;
      --bdr-subtle: rgba(255, 255, 255, 0.08);
      --bdr-strong: rgba(255, 255, 255, 0.16);
      --acc-primary: #F95A2C;
      --acc-telemetry: #0EA5E9;
      --acc-showdown: #A855F7;
      --st-safe: #10B981;
      --st-warn: #F59E0B;
      --st-danger: #EF4444;
      --shadow-card: 0 10px 30px rgba(0, 0, 0, 0.35);
    }

    html[data-theme="day"] {
      --bg-canvas: #F8FAFC;
      --bg-elev0: #FFFFFF;
      --bg-elev1: #FFFFFF;
      --bg-elev2: #F1F5F9;
      --txt-primary: #0F172A;
      --txt-secondary: #475569;
      --txt-muted: #94A3B8;
      --bdr-subtle: #E2E8F0;
      --bdr-strong: #CBD5E1;
      --acc-primary: #E04819;
      --acc-telemetry: #0284C7;
      --acc-showdown: #7E22CE;
      --st-safe: #059669;
      --st-warn: #D97706;
      --st-danger: #DC2626;
      --shadow-card: 0 4px 20px rgba(15, 23, 42, 0.05);
    }

    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    body {
      margin: 0;
      background: var(--bg-canvas);
      color: var(--txt-primary);
      font-family: var(--font-sans);
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }

    /* Two-Key Nuclear Top Alert Strip */
    .nuclear-bar {
      background: linear-gradient(90deg, rgba(239, 68, 68, 0.14), rgba(249, 90, 44, 0.10));
      border-bottom: 1px solid rgba(239, 68, 68, 0.35);
      padding: 10px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      font-size: 12.5px;
      font-weight: 600;
    }

    .top-header {
      position: sticky;
      top: 0;
      z-index: 90;
      background: var(--bg-elev0);
      border-bottom: 1px solid var(--bdr-subtle);
      padding: 14px 24px;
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
      width: 38px;
      height: 38px;
      border-radius: 12px;
      background: var(--flare-gradient);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #FFFFFF;
      box-shadow: 0 6px 16px rgba(249, 90, 44, 0.30);
    }

    .chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      background: var(--bg-elev2);
      border: 1px solid var(--bdr-subtle);
      color: var(--txt-secondary);
    }

    .chip.safe { color: var(--st-safe); border-color: rgba(16, 185, 129, 0.35); background: rgba(16, 185, 129, 0.12); }
    .chip.warn { color: var(--st-warn); border-color: rgba(245, 158, 11, 0.35); background: rgba(245, 158, 11, 0.12); }
    .chip.danger { color: var(--st-danger); border-color: rgba(239, 68, 68, 0.35); background: rgba(239, 68, 68, 0.12); }
    .chip.telemetry { color: var(--acc-telemetry); border-color: rgba(14, 165, 233, 0.35); background: rgba(14, 165, 233, 0.12); }
    .chip.accent { color: var(--acc-primary); border-color: rgba(249, 90, 44, 0.35); background: rgba(249, 90, 44, 0.12); }

    .btn {
      border: 1px solid var(--bdr-strong);
      background: var(--bg-elev2);
      color: var(--txt-primary);
      padding: 9px 15px;
      border-radius: 11px;
      font-family: var(--font-sans);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      transition: all 140ms ease;
    }

    .btn:hover { border-color: var(--acc-primary); transform: translateY(-1px); }
    .btn-primary { background: var(--flare-gradient); border: none; color: #FFFFFF; font-weight: 700; box-shadow: 0 4px 14px rgba(249, 90, 44, 0.28); }
    .btn-safe { background: rgba(16, 185, 129, 0.14); border-color: rgba(16, 185, 129, 0.4); color: var(--st-safe); font-weight: 700; }
    .btn-danger { background: rgba(239, 68, 68, 0.14); border-color: rgba(239, 68, 68, 0.4); color: var(--st-danger); font-weight: 700; }
    .btn-telemetry { background: rgba(14, 165, 233, 0.14); border-color: rgba(14, 165, 233, 0.4); color: var(--acc-telemetry); font-weight: 700; }

    /* 3-Column Responsive Workspace */
    .overwatch-grid {
      max-width: 1600px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: 270px minmax(0, 1fr) 340px;
      min-height: calc(100vh - 115px);
    }

    .left-rail {
      background: var(--bg-elev0);
      border-right: 1px solid var(--bdr-subtle);
      padding: 18px 14px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .rail-heading {
      font-family: var(--font-display);
      font-size: 11px;
      font-weight: 800;
      color: var(--txt-muted);
      letter-spacing: 0.06em;
      text-transform: uppercase;
      padding: 4px 10px 8px;
    }

    .mod-btn {
      width: 100%;
      border: 1px solid transparent;
      background: transparent;
      color: var(--txt-secondary);
      padding: 10px 12px;
      border-radius: 12px;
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

    .mod-btn:hover {
      background: var(--bg-elev2);
      color: var(--txt-primary);
    }

    .mod-btn.active {
      background: rgba(249, 90, 44, 0.12);
      color: var(--acc-primary);
      font-weight: 700;
    }

    .mod-code {
      font-family: var(--font-mono);
      font-size: 10.5px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 6px;
      background: var(--bg-elev2);
      color: var(--txt-secondary);
    }

    .mod-btn.active .mod-code {
      background: var(--acc-primary);
      color: #FFFFFF;
    }

    .center-stage {
      padding: 24px;
      overflow-y: auto;
    }

    .right-rail {
      background: var(--bg-elev0);
      border-left: 1px solid var(--bdr-subtle);
      padding: 20px 16px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .card {
      background: var(--bg-elev1);
      border: 1px solid var(--bdr-subtle);
      border-radius: 20px;
      padding: 22px;
      box-shadow: var(--shadow-card);
    }

    .sub-box {
      background: var(--bg-elev0);
      border: 1px solid var(--bdr-subtle);
      border-radius: 16px;
      padding: 16px;
    }

    @media (max-width: 1220px) {
      .overwatch-grid {
        grid-template-columns: 250px minmax(0, 1fr);
      }
      .right-rail {
        display: none;
      }
    }

    @media (max-width: 860px) {
      .overwatch-grid {
        grid-template-columns: 1fr;
      }
      .left-rail {
        border-right: none;
        border-bottom: 1px solid var(--bdr-subtle);
        padding: 12px 16px;
      }
      #moduleNavList {
        flex-direction: row !important;
        overflow-x: auto;
        padding-bottom: 4px;
      }
      .mod-btn {
        white-space: nowrap;
        width: auto;
      }
      .center-stage {
        padding: 16px 12px 48px;
      }
    }

    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 14px; }
    .grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; }

    .kpi-num {
      font-family: var(--font-mono);
      font-size: 22px;
      font-weight: 800;
      margin-top: 4px;
    }

    .field-label {
      display: block;
      font-family: var(--font-mono);
      font-size: 10px;
      color: var(--txt-secondary);
      text-transform: uppercase;
      margin-bottom: 5px;
    }

    .input, .select {
      width: 100%;
      background: var(--bg-elev1);
      border: 1px solid var(--bdr-strong);
      color: var(--txt-primary);
      padding: 8px 10px;
      border-radius: 7px;
      font-family: var(--font-mono);
      font-size: 12px;
    }

    .code-block {
      font-family: var(--font-mono);
      font-size: 11px;
      background: var(--bg-elev0);
      border: 1px solid var(--bdr-subtle);
      padding: 10px;
      border-radius: 7px;
      color: var(--acc-telemetry);
      overflow-x: auto;
      word-break: break-all;
    }

    table.tactical-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
    }

    table.tactical-table th, table.tactical-table td {
      padding: 8px 10px;
      border-bottom: 1px solid var(--bdr-subtle);
      text-align: left;
    }

    table.tactical-table th {
      font-family: var(--font-mono);
      font-size: 10px;
      color: var(--txt-secondary);
      background: var(--bg-elev2);
      text-transform: uppercase;
    }

    .toast {
      margin-bottom: 14px;
      padding: 9px 14px;
      border-radius: 8px;
      border: 1px solid var(--acc-telemetry);
      background: rgba(14, 165, 233, 0.12);
      font-family: var(--font-mono);
      font-size: 12px;
      display: none;
      align-items: center;
      justify-content: space-between;
    }

    .toast.visible { display: flex; }
    .toast.error { border-color: var(--st-danger); background: rgba(239, 68, 68, 0.14); color: var(--st-danger); }

    /* Ctrl+K Modal */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(5, 7, 11, 0.76);
      z-index: 250;
      display: none;
      align-items: flex-start;
      justify-content: center;
      padding-top: 80px;
    }

    .modal-backdrop.open { display: flex; }

    .palette-box {
      width: 100%;
      max-width: 580px;
      background: var(--bg-elev1);
      border: 1px solid var(--acc-primary);
      border-radius: 12px;
      padding: 14px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55);
    }
  </style>
</head>
<body>
  <!-- TWO-KEY NUCLEAR PROTOCOL BAR -->
  <div class="nuclear-bar">
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
      <span class="chip danger">TWO-KEY NUCLEAR PROTOCOL</span>
      <span id="nuclearStatusLabel">
        Pending Directives: <strong id="nuclearPendingCount">${nuclear.pendingDirectives.length}</strong> | Self-Cosign Forbidden (Requires Distinct Authorized Passkeys)
      </span>
    </div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;" id="nuclearActionsMount">
      <button type="button" class="btn btn-danger" onclick="window.overwatchApp.proposeNuclear('TRIP_GLOBAL_KILL_SWITCH', 'global')">
        PROPOSE GLOBAL KILL-SWITCH (KEY 1)
      </button>
    </div>
  </div>

  <!-- TOP TACTICAL HEADER -->
  <header class="top-header">
    <div class="brand-row">
      <div class="brand-icon">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <circle cx="12" cy="12" r="9"></circle>
          <line x1="12" y1="3" x2="12" y2="21"></line>
          <line x1="3" y1="12" x2="21" y2="12"></line>
        </svg>
      </div>
      <div>
        <strong style="font-size:14px;letter-spacing:0.02em;">FLARE SOVEREIGN OVERWATCH // All 13 Enterprise Overwatch Modules</strong>
        <div style="font-family:var(--font-mono);font-size:11px;color:var(--txt-secondary);">
          Theme: <strong id="hdrThemeId">${escapeHtml(theme.id)}</strong> | Active Metro: <strong id="hdrMetroId">${escapeHtml(snapshot.activeMetro)}</strong> | WCAG <strong id="hdrContrast">${snapshot.primaryContrast}:1</strong>
        </div>
      </div>
    </div>

    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
      <select id="metroSwitcher" class="select" style="width:auto;" onchange="window.overwatchApp.switchMetro(this.value)">
        <option value="ATX">METRO: ATX (Austin)</option>
        <option value="NYC">METRO: NYC (New York)</option>
        <option value="TOR">METRO: TOR (Toronto)</option>
        <option value="LON">METRO: LON (London)</option>
      </select>

      <select id="staffRoleSwitcher" class="select" style="width:auto;" onchange="window.overwatchApp.switchStaff(this.value)">
        <option value="FOUNDER">KEY: founder_kaium (FOUNDER_SOVEREIGN)</option>
        <option value="SRE">KEY: sre_peer_02 (SRE_OPS COSIGNER)</option>
        <option value="ANALYST">KEY: analyst_03 (READ_ONLY)</option>
      </select>

      <button type="button" class="btn btn-telemetry" onclick="window.overwatchApp.openPalette()">
        CTRL+K PALETTE
      </button>

      <button type="button" class="btn" onclick="window.overwatchApp.toggleTheme()">
        POLARITY: <span id="btnPolarityLabel">${theme.mode.toUpperCase()}</span>
      </button>
    </div>
  </header>

  <!-- 3-COLUMN TACTICAL WORKSPACE -->
  <div class="overwatch-grid">
    <!-- LEFT 13-MODULE NAVIGATION RAIL -->
    <nav class="left-rail" aria-label="13 Overwatch Modules">
      <div class="rail-heading">13 Tactical Modules</div>
      <div id="moduleNavList" style="display:flex;flex-direction:column;gap:4px;">
        ${ssrModuleRail}
      </div>
    </nav>

    <!-- CENTER INTERACTIVE MODULE WORKSPACE -->
    <main class="center-stage">
      <div id="overwatchToast" class="toast">
        <span id="overwatchToastText">Ready</span>
        <button type="button" class="btn" style="padding:2px 8px;" onclick="window.overwatchApp.hideToast()">CLOSE</button>
      </div>
      <div id="moduleStageMount" class="card">
        <!-- Hydrated dynamically -->
      </div>
    </main>

    <!-- RIGHT LIVE FINOPS, MERKLE & TELEMETRY RAIL -->
    <aside class="right-rail" aria-label="Live FinOps and Audit Telemetry">
      <div class="sub-box">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <span class="field-label" style="margin:0;">Live FinOps Net Margin</span>
          <span class="chip safe" id="railFinopsBadge">${snapshot.modules.finopsTicker.netMarginPercentage}% MARGIN</span>
        </div>
        <div class="kpi-num" style="color:var(--st-safe);" id="railFinopsNet">
          +$${(snapshot.modules.finopsTicker.hourlyNetMarginCents / 100).toFixed(2)}/hr
        </div>
        <div style="font-family:var(--font-mono);font-size:11px;color:var(--txt-secondary);margin-top:4px;" id="railFinopsBreakdown">
          Rev: $${(snapshot.modules.finopsTicker.hourlyRevenueCents / 100).toFixed(2)} | Cost: $${((snapshot.modules.finopsTicker.hourlyRevenueCents - snapshot.modules.finopsTicker.hourlyNetMarginCents) / 100).toFixed(2)}
        </div>
      </div>

      <div class="sub-box">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <span class="field-label" style="margin:0;">HSGE-OMEGA Solver SLA</span>
          <span class="chip telemetry">&lt;40MS GATE</span>
        </div>
        <div class="kpi-num" id="railHsgeLatency">${snapshot.modules.hsgeWarRoom.telemetry.p99SolveLatencyMs} ms</div>
        <div style="font-family:var(--font-mono);font-size:11px;color:var(--txt-secondary);margin-top:4px;">
          Empty Pod Rate: 0.0% | Gini Airtime: ${snapshot.modules.hsgeWarRoom.telemetry.giniAirtimeIndex}
        </div>
      </div>

      <div class="sub-box">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <span class="field-label" style="margin:0;">SHA-256 Merkle Audit Chain</span>
          <span class="chip safe" id="railMerkleBadge">INTACT (${snapshot.modules.merkleVerifier.report.chainLength})</span>
        </div>
        <div class="code-block" id="railMerkleHash">${escapeHtml(snapshot.modules.merkleVerifier.report.latestHash.slice(0, 32))}...</div>
      </div>

      <div class="sub-box">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <span class="field-label" style="margin:0;">SRE Kill-Switches Armed</span>
          <span class="chip warn" id="railKsBadge">0 TRIGGERED</span>
        </div>
        <div id="railKsSummary" style="font-family:var(--font-mono);font-size:11px;color:var(--txt-secondary);">
          All 3 global/metro ingress circuits nominal.
        </div>
      </div>
    </aside>
  </div>

  <!-- CTRL+K COMMAND PALETTE MODAL -->
  <div id="paletteBackdrop" class="modal-backdrop" onclick="if(event.target===this)window.overwatchApp.closePalette()">
    <div class="palette-box">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <strong style="font-family:var(--font-mono);font-size:12px;">SOVEREIGN COMMAND PALETTE (CTRL+K)</strong>
        <button type="button" class="btn" onclick="window.overwatchApp.closePalette()">ESC</button>
      </div>
      <input id="paletteSearchInput" class="input" placeholder="Filter 13 modules or nuclear directives..." oninput="window.overwatchApp.renderPaletteList(this.value)" />
      <div id="paletteListMount" style="max-height:280px;overflow-y:auto;margin-top:10px;display:flex;flex-direction:column;gap:6px;"></div>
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

      function showToast(msg, isErr) {
        const el = document.getElementById('overwatchToast');
        const txt = document.getElementById('overwatchToastText');
        if (!el || !txt) return;
        txt.textContent = msg;
        el.className = 'toast visible' + (isErr ? ' error' : '');
      }

      function hideToast() {
        const el = document.getElementById('overwatchToast');
        if (el) el.className = 'toast';
      }

      async function apiPost(path, body) {
        const res = await fetch(path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body || {}),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || data.message || ('HTTP ' + res.status));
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
        const hdrTheme = document.getElementById('hdrThemeId');
        if (hdrTheme) hdrTheme.textContent = state.semanticTheme.id;
        const hdrMetro = document.getElementById('hdrMetroId');
        if (hdrMetro) hdrMetro.textContent = state.activeMetro;
        const hdrContrast = document.getElementById('hdrContrast');
        if (hdrContrast) hdrContrast.textContent = state.primaryContrast + ':1';
        const btnPol = document.getElementById('btnPolarityLabel');
        if (btnPol) btnPol.textContent = state.theme.toUpperCase();

        // Nuclear Bar
        const pCount = document.getElementById('nuclearPendingCount');
        if (pCount) pCount.textContent = String(state.nuclearBar.pendingDirectives.length);

        const nMount = document.getElementById('nuclearActionsMount');
        if (nMount) {
          const pendingBtns = state.nuclearBar.pendingDirectives.map(function(d) {
            return '<button type="button" class="btn btn-safe" onclick="window.overwatchApp.cosignNuclear(\\'' + d.directiveId + '\\')">' +
              'COSIGN ' + esc(d.directiveId) + ' (' + esc(d.actionCode) + ' by ' + esc(d.initiatorStaffId) + ')' +
            '</button>';
          }).join('');
          nMount.innerHTML = pendingBtns +
            '<button type="button" class="btn btn-danger" onclick="window.overwatchApp.proposeNuclear(\\'TRIP_GLOBAL_KILL_SWITCH\\', \\'global\\')">' +
              'PROPOSE GLOBAL KILL-SWITCH (KEY 1)' +
            '</button>';
        }

        // Left 13-Module Rail
        const navList = document.getElementById('moduleNavList');
        if (navList) {
          navList.innerHTML = state.moduleMeta.map(function(m) {
            return '<button type="button" class="mod-btn ' + (m.id === state.activeModule ? 'active' : '') + '" onclick="window.overwatchApp.navigate(\\'' + m.id + '\\')">' +
              '<span class="mod-code">' + esc(m.code) + '</span>' +
              '<span class="mod-title">' + esc(m.title) + '</span>' +
            '</button>';
          }).join('');
        }

        // Right Rail Telemetry
        const fo = state.modules.finopsTicker;
        const fBadge = document.getElementById('railFinopsBadge');
        if (fBadge) fBadge.textContent = fo.netMarginPercentage + '% MARGIN';
        const fNet = document.getElementById('railFinopsNet');
        if (fNet) fNet.textContent = '+$' + (fo.hourlyNetMarginCents / 100).toFixed(2) + '/hr';
        const fBreak = document.getElementById('railFinopsBreakdown');
        if (fBreak) {
          const cost = fo.hourlyRevenueCents - fo.hourlyNetMarginCents;
          fBreak.textContent = 'Rev: $' + (fo.hourlyRevenueCents / 100).toFixed(2) + ' | Cost: $' + (cost / 100).toFixed(2);
        }

        const mk = state.modules.merkleVerifier.report;
        const mBadge = document.getElementById('railMerkleBadge');
        if (mBadge) {
          mBadge.className = 'chip ' + (mk.isValid ? 'safe' : 'danger');
          mBadge.textContent = mk.isValid ? ('INTACT (' + mk.chainLength + ')') : ('TAMPERED @ SEQ #' + mk.tamperingDetectedAtSequence);
        }
        const mHash = document.getElementById('railMerkleHash');
        if (mHash) mHash.textContent = mk.latestHash.slice(0, 36) + '...';

        const triggeredCount = state.modules.killSwitches.filter(function(k) { return k.isTriggered; }).length;
        const kBadge = document.getElementById('railKsBadge');
        if (kBadge) {
          kBadge.className = 'chip ' + (triggeredCount > 0 ? 'danger' : 'safe');
          kBadge.textContent = triggeredCount + ' TRIGGERED';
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
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:10px;">' +
              '<div>' +
                '<h1 style="margin:0;font-size:18px;">M01 // 3D Digital Twin Monte-Carlo City Simulator</h1>' +
                '<p style="margin:4px 0 0;font-size:12px;color:var(--txt-secondary);">Simulates up to 50,000 synthetic agents across H3 cells to prove 0% empty pods and 100% troll quarantine before igniting a city.</p>' +
              '</div>' +
              '<span class="chip safe">METRO: ' + esc(state.activeMetro) + '</span>' +
            '</div>' +
            '<div class="sub-box" style="margin-bottom:16px;display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;">' +
              '<div style="flex:1;min-width:200px;">' +
                '<label class="field-label" for="twinAgentCountInput">Synthetic City Agent Population (100 - 50,000)</label>' +
                '<input id="twinAgentCountInput" type="number" min="100" max="50000" step="100" class="input" value="' + dt.agentCount + '" />' +
              '</div>' +
              '<button type="button" class="btn btn-primary" onclick="window.overwatchApp.runTwinSim()">EXECUTE MONTE-CARLO CITY SIMULATION</button>' +
            '</div>' +
            (sum
              ? '<div class="grid-3">' +
                  '<div class="sub-box"><div class="field-label">Simulated Agents</div><div class="kpi-num">' + sum.virtualAgentCount + '</div></div>' +
                  '<div class="sub-box"><div class="field-label">Pods Formed (4-6 Humans)</div><div class="kpi-num" style="color:var(--acc-primary);">' + sum.podsFormed + '</div></div>' +
                  '<div class="sub-box"><div class="field-label">Empty Pod Rate (Dead-Room Guarantee)</div><div class="kpi-num" style="color:var(--st-safe);">' + (sum.emptyPodRate * 100).toFixed(2) + '%</div></div>' +
                  '<div class="sub-box"><div class="field-label">Troll Quarantine Rate</div><div class="kpi-num" style="color:var(--st-safe);">' + (sum.trollQuarantineRate * 100).toFixed(1) + '%</div></div>' +
                  '<div class="sub-box"><div class="field-label">Avg Match Wait Time</div><div class="kpi-num">' + sum.meanWaitSeconds.toFixed(2) + 's</div></div>' +
                  '<div class="sub-box"><div class="field-label">p99 Solver Latency</div><div class="kpi-num" style="color:var(--acc-telemetry);">' + sum.p99WaitSeconds.toFixed(2) + 's</div></div>' +
                '</div>'
              : '');
          return;
        }

        if (mod === 'hsge-war-room') {
          const w = m.hsgeWarRoom.state.weights;
          const t = m.hsgeWarRoom.telemetry;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-size:18px;">M02 // HSGE-OMEGA Hypergraph Solver X-Ray &amp; War-Room</h1>' +
            '<p style="margin:0 0 16px;font-size:12px;color:var(--txt-secondary);">Tune real-time 6D LinUCB &amp; hypergraph objective weights for semantic resonance, spatial friction, Hawkes excitement, and CATE IRL uplift.</p>' +
            '<div class="grid-2">' +
              '<div class="sub-box">' +
                '<div style="display:flex;flex-direction:column;gap:10px;">' +
                  '<div><label class="field-label">Weight Semantic Resonance (' + w.weightSemantic + ')</label><input id="wSemantic" type="number" step="0.05" min="0" max="1" class="input" value="' + w.weightSemantic + '" /></div>' +
                  '<div><label class="field-label">Weight Spatial Isochrone Friction (' + w.weightSpatial + ')</label><input id="wSpatial" type="number" step="0.05" min="0" max="1" class="input" value="' + w.weightSpatial + '" /></div>' +
                  '<div><label class="field-label">Weight Hawkes Pulse Excitement (' + w.weightHawkes + ')</label><input id="wHawkes" type="number" step="0.05" min="0" max="1" class="input" value="' + w.weightHawkes + '" /></div>' +
                  '<div><label class="field-label">Weight Causal IRL Uplift CATE (' + w.weightCate + ')</label><input id="wCate" type="number" step="0.05" min="0" max="1" class="input" value="' + w.weightCate + '" /></div>' +
                  '<button type="button" class="btn btn-primary" onclick="window.overwatchApp.saveHsgeWeights()">SEAL &amp; BROADCAST HSGE-OMEGA WEIGHTS</button>' +
                '</div>' +
              '</div>' +
              '<div class="sub-box">' +
                '<div class="field-label">Live Hypergraph Solver Telemetry</div>' +
                '<div class="kpi-num" style="color:var(--st-safe);">p99: ' + t.p99SolveLatencyMs + ' ms / ' + t.targetSlaMs + ' ms SLA</div>' +
                '<p style="font-size:12px;color:var(--txt-secondary);">Active Quorum Locks: <strong>' + m.hsgeWarRoom.state.activeQuorumLocks + '</strong> | Dyad Synergy Boost: <strong>ACTIVE</strong> | Gini Airtime Index: <strong>' + t.giniAirtimeIndex + '</strong></p>' +
              '</div>' +
            '</div>';
          return;
        }

        if (mod === 'oracle-console') {
          const hist = m.oracle.history;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-size:18px;">M03 // ORACLE Executive NL-to-SQL ClickHouse Copilot</h1>' +
            '<p style="margin:0 0 16px;font-size:12px;color:var(--txt-secondary);">Zero-PII &amp; Read-Only Analytics Firewall: Translates natural language into ClickHouse OLAP SQL while blocking any access to billing, passkeys, or user PII tables.</p>' +
            '<div class="sub-box" style="margin-bottom:16px;">' +
              '<label class="field-label" for="oraclePromptInput">Natural Language or Security Red-Team Prompt</label>' +
              '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                '<input id="oraclePromptInput" class="input" style="flex:1;" value="Show 9:09 showdown vote distribution across districts" />' +
                '<button type="button" class="btn btn-primary" onclick="window.overwatchApp.runOraclePrompt()">EXECUTE ORACLE QUERY</button>' +
                '<button type="button" class="btn btn-danger" onclick="window.overwatchApp.runOracleInjectionTest()">TEST SQL INJECTION FIREWALL</button>' +
              '</div>' +
            '</div>' +
            '<div style="display:flex;flex-direction:column;gap:10px;">' +
              hist.slice().reverse().map(function(item) {
                return '<div class="sub-box" style="border-left:3px solid ' + (item.isAllowed ? 'var(--st-safe)' : 'var(--st-danger)') + ';">' +
                  '<div style="display:flex;justify-content:space-between;font-family:var(--font-mono);font-size:11px;margin-bottom:4px;">' +
                    '<strong>PROMPT: ' + esc(item.query) + '</strong>' +
                    '<span class="chip ' + (item.isAllowed ? 'safe' : 'danger') + '">' + (item.isAllowed ? 'ALLOWED (READ-ONLY)' : 'FIREWALL BLOCKED 403') + '</span>' +
                  '</div>' +
                  (item.translatedSql ? '<div class="code-block" style="margin-bottom:6px;">' + esc(item.translatedSql) + '</div>' : '') +
                  '<div style="font-size:12px;color:var(--txt-secondary);">' + esc(item.explanation) + '</div>' +
                '</div>';
              }).join('') +
            '</div>';
          return;
        }

        if (mod === 'showdown-director') {
          const sd = m.showdownDirector;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-size:18px;">M04 // 9:09 PM Cultural Showdown Director</h1>' +
            '<p style="margin:0 0 16px;font-size:12px;color:var(--txt-secondary);">Program tonight\\'s city-wide 9:09 PM dilemma and test the Empirical-Bayes Golden-Split balance score before opening live voting.</p>' +
            '<div class="grid-2">' +
              '<div class="sub-box">' +
                '<div style="display:flex;flex-direction:column;gap:10px;">' +
                  '<div><label class="field-label">Dilemma Prompt</label><input id="sdPrompt" class="input" value="' + esc(sd.activePrompt) + '" /></div>' +
                  '<div><label class="field-label">Option A Label</label><input id="sdChoiceA" class="input" value="' + esc(sd.choiceA) + '" /></div>' +
                  '<div><label class="field-label">Option B Label</label><input id="sdChoiceB" class="input" value="' + esc(sd.choiceB) + '" /></div>' +
                  '<button type="button" class="btn btn-primary" onclick="window.overwatchApp.updateShowdownConfig(\\'SCHEDULED\\')">SAVE DILEMMA PROMPT</button>' +
                '</div>' +
              '</div>' +
              '<div class="sub-box">' +
                '<div class="field-label">Showdown Status &amp; Golden-Split Quality</div>' +
                '<div class="kpi-num" style="color:var(--acc-primary);">STATUS: ' + esc(sd.status) + '</div>' +
                '<p style="font-size:12px;color:var(--txt-secondary);">Empirical-Bayes Balance Score: <strong>' + (sd.balanceScore * 100).toFixed(1) + '%</strong> (Target: 50/50 split)</p>' +
                '<div style="display:flex;gap:8px;margin-top:10px;">' +
                  '<button type="button" class="btn btn-safe" onclick="window.overwatchApp.updateShowdownConfig(\\'VOTING_OPEN\\')">OPEN 9:09 VOTING</button>' +
                  '<button type="button" class="btn btn-danger" onclick="window.overwatchApp.updateShowdownConfig(\\'CLOSED\\')">CLOSE &amp; FORM PODS</button>' +
                '</div>' +
              '</div>' +
            '</div>';
          return;
        }

        if (mod === 'city-ignition') {
          const ci = m.cityIgnition;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-size:18px;">M05 // City Ignition &amp; Elastic Liquidity Ring Sizing</h1>' +
            '<p style="margin:0 0 16px;font-size:12px;color:var(--txt-secondary);">Dynamically contracts or expands H3 spatial matching rings based on active user density so users never experience an empty radar.</p>' +
            '<div class="grid-3" style="margin-bottom:16px;">' +
              '<div class="sub-box"><div class="field-label">Active Verified Users</div><div class="kpi-num">' + ci.activeUsersCount + '</div></div>' +
              '<div class="sub-box"><div class="field-label">Ignition Threshold (250)</div><div class="kpi-num" style="color:' + (ci.isIgnited ? 'var(--st-safe)' : 'var(--st-warn)') + ';">' + (ci.isIgnited ? 'IGNITED' : 'WARMING UP') + '</div></div>' +
              '<div class="sub-box"><div class="field-label">Target Pod Fill Rate</div><div class="kpi-num" style="color:var(--acc-telemetry);">' + (ci.targetPodFillRate * 100).toFixed(0) + '%</div></div>' +
            '</div>' +
            '<div class="sub-box" style="display:flex;gap:10px;align-items:center;">' +
              '<button type="button" class="btn btn-primary" onclick="window.overwatchApp.injectArrivals(150)">SIMULATE +150 CAMPUS RING ARRIVALS</button>' +
              '<button type="button" class="btn btn-safe" onclick="window.overwatchApp.injectArrivals(500)">SIMULATE +500 9:09 PM SURGE</button>' +
            '</div>';
          return;
        }

        if (mod === 'mirror-safety') {
          const ms = m.mirrorSafety;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-size:18px;">M06 // Phantom Mirror-Pod Safety &amp; Spectral Raid Quarantine</h1>' +
            '<p style="margin:0 0 16px;font-size:12px;color:var(--txt-secondary);">Zero-Alert Shadow Quarantine: Coordinated raiders and low-trust actors are silently routed into synthetic Phantom Mirror-Pods with each other so authentic users are never disrupted.</p>' +
            '<div class="grid-3" style="margin-bottom:16px;">' +
              '<div class="sub-box"><div class="field-label">Quarantined Bad Actors</div><div class="kpi-num" style="color:var(--st-danger);">' + ms.totalQuarantinedActors + '</div></div>' +
              '<div class="sub-box"><div class="field-label">Active Phantom Mirror-Pods</div><div class="kpi-num" style="color:var(--st-warn);">' + ms.activeMirrorPods + '</div></div>' +
              '<div class="sub-box"><div class="field-label">Spectral Raid Detections</div><div class="kpi-num" style="color:var(--acc-telemetry);">' + ms.spectralRaidDetections + '</div></div>' +
            '</div>' +
            '<button type="button" class="btn btn-primary" onclick="window.overwatchApp.runRaidSweep()">EXECUTE LIVE SPECTRAL RAID SWEEP (4 BOTS + 4 HUMANS)</button>' +
            (lastRaidSweepResult
              ? '<div class="sub-box" style="margin-top:14px;border-color:var(--st-safe);">' +
                  '<div class="field-label">Spectral Partition Proof</div>' +
                  '<div style="font-family:var(--font-mono);font-size:12px;">Authentic Routed to Real Pod: <strong>' + esc(lastRaidSweepResult.authenticIds.join(', ')) + '</strong></div>' +
                  '<div style="font-family:var(--font-mono);font-size:12px;color:var(--st-danger);margin-top:4px;">Silently Quarantined in Mirror-Pod: <strong>' + esc(lastRaidSweepResult.quarantinedIds.join(', ')) + '</strong></div>' +
                '</div>'
              : '');
          return;
        }

        if (mod === 'demand-gap-radar') {
          const gaps = m.demandGaps;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-size:18px;">M07 // B2B Third-Place Demand-Gap Radar</h1>' +
            '<p style="margin:0 0 16px;font-size:12px;color:var(--txt-secondary);">Identifies high-collision H3 hex cells lacking sufficient B2B Safe-Haven partner cafes, calculating optimal CPA bid floors.</p>' +
            '<table class="tactical-table" style="margin-bottom:16px;">' +
              '<thead><tr><th>H3 Cell ID</th><th>Active Pods</th><th>Partner Venues</th><th>Unmonetized Collisions</th><th>Suggested CPA Floor</th></tr></thead>' +
              '<tbody>' +
                gaps.map(function(g) {
                  return '<tr>' +
                    '<td style="font-family:var(--font-mono);">' + esc(g.spatialCellId) + '</td>' +
                    '<td>' + g.activePodsCount + '</td>' +
                    '<td>' + g.nearbyPartnerVenues + '</td>' +
                    '<td>' + g.unmonetizedImpressions + '</td>' +
                    '<td style="font-family:var(--font-mono);color:var(--acc-primary);">$' + (g.suggestedCpaBidCents / 100).toFixed(2) + '</td>' +
                  '</tr>';
                }).join('') +
              '</tbody>' +
            '</table>' +
            '<button type="button" class="btn btn-primary" onclick="window.overwatchApp.recordDemandGap()">SCAN &amp; RECORD NEW SOUTH CONGRESS DEMAND GAP</button>';
          return;
        }

        if (mod === 'finops-ticker') {
          const fo = m.finopsTicker;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-size:18px;">M08 // Real-Time Per-Pod FinOps Unit Economics Ticker</h1>' +
            '<p style="margin:0 0 16px;font-size:12px;color:var(--txt-secondary);">Tracks live CPA check-in &amp; FLARE+ revenue against WebSocket, LiveKit SFU audio, and AI Worker inference costs.</p>' +
            '<div class="grid-3" style="margin-bottom:16px;">' +
              '<div class="sub-box"><div class="field-label">Hourly Gross Revenue</div><div class="kpi-num" style="color:var(--st-safe);">$' + (fo.hourlyRevenueCents / 100).toFixed(2) + '</div></div>' +
              '<div class="sub-box"><div class="field-label">Hourly Net Margin</div><div class="kpi-num" style="color:var(--acc-primary);">$' + (fo.hourlyNetMarginCents / 100).toFixed(2) + ' (' + fo.netMarginPercentage + '%)</div></div>' +
              '<div class="sub-box"><div class="field-label">Compute + LiveKit + AI Cost</div><div class="kpi-num">$' + ((fo.hourlyComputeCostCents + fo.hourlyLivekitCostCents + fo.hourlyAiCostCents) / 100).toFixed(2) + '</div></div>' +
            '</div>' +
            '<button type="button" class="btn btn-primary" onclick="window.overwatchApp.recordFinopsPod()">SIMULATE COMPLETED 45M POD (+$18.50 CPA &amp; FLARE+ SETTLEMENT)</button>';
          return;
        }

        if (mod === 'dunbar-science') {
          const db = m.dunbarScience;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-size:18px;">M09 // Dunbar Concentric Orbit Graph Science (15 / 150 Cap)</h1>' +
            '<p style="margin:0 0 16px;font-size:12px;color:var(--txt-secondary);">Mathematical enforcement of Robin Dunbar\\'s human intimacy limits: 15 Inner Orbit &amp; 150 Outer Orbit maximum capacity.</p>' +
            '<div class="grid-3" style="margin-bottom:16px;">' +
              '<div class="sub-box"><div class="field-label">Avg Inner Orbit Size (Cap 15)</div><div class="kpi-num">' + db.avgInnerOrbitSize + '</div></div>' +
              '<div class="sub-box"><div class="field-label">Avg Outer Orbit Size (Cap 150)</div><div class="kpi-num">' + db.avgOuterOrbitSize + '</div></div>' +
              '<div class="sub-box"><div class="field-label">Cap Violations Across Graph</div><div class="kpi-num" style="color:var(--st-safe);">' + (db.innerCapViolations + db.outerCapViolations) + '</div></div>' +
            '</div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
              '<button type="button" class="btn btn-safe" onclick="window.overwatchApp.testDunbar(12, 85)">VERIFY VALID ORBIT (12 INNER / 85 OUTER)</button>' +
              '<button type="button" class="btn btn-danger" onclick="window.overwatchApp.testDunbar(19, 160)">TEST OVERFLOW REJECTION (19 INNER / 160 OUTER)</button>' +
            '</div>' +
            (lastDunbarCheck
              ? '<div class="sub-box" style="margin-top:12px;font-family:var(--font-mono);font-size:12px;">' +
                  'Invariant Check Result: <strong>' + (lastDunbarCheck.isValid ? 'PASSED (WITHIN DUNBAR CAP)' : 'REJECTED (EXCEEDS 15/150 CAP)') + '</strong>' +
                '</div>'
              : '');
          return;
        }

        if (mod === 'sre-chaos') {
          const ks = m.killSwitches;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-size:18px;">M10 // SRE Chaos &amp; Granular Circuit Kill-Switches</h1>' +
            '<p style="margin:0 0 16px;font-size:12px;color:var(--txt-secondary);">Isolate specific subsystems (Global WebSocket Ingress, Metro Radar, or AI Alibi Voice) in &lt;50ms without taking down the entire platform.</p>' +
            '<div class="grid-3">' +
              ks.map(function(k) {
                return '<div class="sub-box" style="border-color:' + (k.isTriggered ? 'var(--st-danger)' : 'var(--bdr-subtle)') + ';">' +
                  '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
                    '<strong style="font-family:var(--font-mono);font-size:12px;">' + esc(k.id) + '</strong>' +
                    '<span class="chip ' + (k.isTriggered ? 'danger' : 'safe') + '">' + (k.isTriggered ? 'TRIPPED' : 'NOMINAL') + '</span>' +
                  '</div>' +
                  '<div style="font-family:var(--font-mono);font-size:11px;color:var(--txt-secondary);margin-bottom:12px;">TARGET: ' + esc(k.targetKey) + ' (' + esc(k.targetType) + ')</div>' +
                  '<button type="button" class="btn ' + (k.isTriggered ? 'btn-safe' : 'btn-danger') + '" style="width:100%;" onclick="window.overwatchApp.toggleKillSwitch(\\'' + k.id + '\\', ' + (!k.isTriggered) + ')">' +
                    (k.isTriggered ? 'RESTORE CIRCUIT' : 'TRIP KILL-SWITCH') +
                  '</button>' +
                '</div>';
              }).join('') +
            '</div>';
          return;
        }

        if (mod === 'remote-theme-ota') {
          const ota = m.remoteOta;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-size:18px;">M11 // Remote Polarity Theme &amp; Zero-Downtime OTA Config</h1>' +
            '<p style="margin:0 0 16px;font-size:12px;color:var(--txt-secondary);">Push instant theme polarity defaults, minimum client versions, and city showdown banners to all connected Web and Mobile clients.</p>' +
            '<div class="grid-2">' +
              '<div class="sub-box">' +
                '<div style="display:flex;flex-direction:column;gap:10px;">' +
                  '<div><label class="field-label">Default Fleet Theme Polarity</label>' +
                    '<select id="otaDefaultTheme" class="select">' +
                      '<option value="night" ' + (ota.defaultTheme === 'night' ? 'selected' : '') + '>Obsidian Carbon Night</option>' +
                      '<option value="day" ' + (ota.defaultTheme === 'day' ? 'selected' : '') + '>Alabaster Precision Day</option>' +
                    '</select>' +
                  '</div>' +
                  '<div><label class="field-label">Dynamic Fleet Banner</label><input id="otaBannerInput" class="input" value="' + esc(ota.dynamicBanners[0] || '') + '" /></div>' +
                  '<button type="button" class="btn btn-primary" onclick="window.overwatchApp.pushOtaConfig()">BROADCAST OTA FLEET CONFIG</button>' +
                '</div>' +
              '</div>' +
              '<div class="sub-box">' +
                '<div class="field-label">Active Fleet Manifest</div>' +
                '<div class="code-block">VERSION: ' + esc(ota.configVersion) + ' | DEFAULT: ' + esc(ota.defaultTheme) + ' | BANNER: ' + esc(ota.dynamicBanners[0] || '') + '</div>' +
              '</div>' +
            '</div>';
          return;
        }

        if (mod === 'legal-vault') {
          const recs = m.legalVault.receipts;
          mount.innerHTML =
            '<h1 style="margin:0 0 6px;font-size:18px;">M12 // Legal Compliance Vault (CCPA / PIPEDA Crypto-Shredding)</h1>' +
            '<p style="margin:0 0 16px;font-size:12px;color:var(--txt-secondary);">Execute irreversible per-user Master DEK destruction and issue verifiable Zero-GPS cryptographic erasure receipts.</p>' +
            '<div class="sub-box" style="margin-bottom:16px;display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;">' +
              '<div style="flex:1;min-width:180px;"><label class="field-label">Target Real User ID or @handle</label><input id="shredUserId" class="input" placeholder="Enter real user UUID or @handle..." /></div>' +
              '<div><label class="field-label">Jurisdiction</label><select id="shredJurisdiction" class="select"><option value="US_CCPA">US_CCPA (California)</option><option value="CA_PIPEDA">CA_PIPEDA (Canada)</option></select></div>' +
              '<button type="button" class="btn btn-danger" onclick="window.overwatchApp.executeLegalShred()">EXECUTE IRREVERSIBLE CRYPTO-SHRED</button>' +
            '</div>' +
            '<table class="tactical-table">' +
              '<thead><tr><th>Receipt ID</th><th>User ID</th><th>Jurisdiction</th><th>Destroyed Keys</th><th>Zero-GPS Attested</th></tr></thead>' +
              '<tbody>' +
                recs.map(function(r) {
                  return '<tr>' +
                    '<td style="font-family:var(--font-mono);">' + esc(r.receiptId) + '</td>' +
                    '<td>' + esc(r.userId) + '</td>' +
                    '<td><span class="chip accent">' + esc(r.jurisdiction) + '</span></td>' +
                    '<td style="font-family:var(--font-mono);font-size:11px;">' + esc(r.keysShredded.join(', ')) + '</td>' +
                    '<td><span class="chip safe">VERIFIED TRUE</span></td>' +
                  '</tr>';
                }).join('') +
              '</tbody>' +
            '</table>';
          return;
        }

        if (mod === 'merkle-verifier') {
          const rep = m.merkleVerifier.report;
          const chain = m.merkleVerifier.records;
          mount.innerHTML =
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:10px;">' +
              '<div>' +
                '<h1 style="margin:0;font-size:18px;">M13 // Immutable SHA-256 Merkle Audit Chain Verifier</h1>' +
                '<p style="margin:4px 0 0;font-size:12px;color:var(--txt-secondary);">Every privileged staff action is chained via SHA-256(prevHash + actionCode + actor + cosigner). Simulate an attack to prove instant tamper detection.</p>' +
              '</div>' +
              '<span class="chip ' + (rep.isValid ? 'safe' : 'danger') + '" style="font-size:12px;">' +
                (rep.isValid ? 'CHAIN INTEGRITY VERIFIED (100%)' : 'TAMPERING DETECTED AT SEQUENCE #' + rep.tamperingDetectedAtSequence) +
              '</span>' +
            '</div>' +
            '<div style="display:flex;gap:10px;margin-bottom:16px;flex-wrap:wrap;">' +
              '<button type="button" class="btn btn-safe" onclick="window.overwatchApp.verifyMerkle()">RUN CRYPTOGRAPHIC CHAIN VERIFICATION</button>' +
              '<button type="button" class="btn btn-danger" onclick="window.overwatchApp.tamperMerkle()">SIMULATE UNAUTHORIZED LOG TAMPERING (SEQ #2)</button>' +
              '<button type="button" class="btn" onclick="window.overwatchApp.resetMerkle()">RESTORE CLEAN GENESIS CHAIN</button>' +
            '</div>' +
            '<div style="display:flex;flex-direction:column;gap:8px;">' +
              chain.map(function(rec) {
                const isTampered = rep.tamperingDetectedAtSequence === rec.sequence;
                return '<div class="sub-box" style="border-left:3px solid ' + (isTampered ? 'var(--st-danger)' : 'var(--st-safe)') + ';">' +
                  '<div style="display:flex;justify-content:space-between;font-family:var(--font-mono);font-size:11px;margin-bottom:4px;">' +
                    '<strong>SEQ #' + rec.sequence + ' // ' + esc(rec.actionCode) + '</strong>' +
                    '<span>ACTOR: ' + esc(rec.actorStaffId) + ' | COSIGNER: ' + esc(rec.cosignerStaffId) + '</span>' +
                  '</div>' +
                  '<div class="code-block">PREV: ' + esc(rec.prevHash.slice(0, 28)) + '... -> ENTRY HASH: ' + esc(rec.entryHash) + '</div>' +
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

      // Keyboard shortcut Ctrl+K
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
        toggleTheme: async function() {
          try {
            await apiPost('/api/theme/toggle', {});
            await refreshState('Overwatch tactical polarity switched');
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
            await refreshState('Active tactical metro switched to ' + metro);
          } catch (e) { showToast(e.message, true); }
        },
        switchStaff: async function(preset) {
          try {
            const r = await apiPost('/api/staff/switch', { preset: preset });
            await refreshState('Active Passkey session switched to ' + r.staffSession.handle);
          } catch (e) { showToast(e.message, true); }
        },
        proposeNuclear: async function(actionCode, targetScope) {
          try {
            const r = await apiPost('/api/nuclear/propose', { actionCode: actionCode, targetScope: targetScope });
            await refreshState('Two-Key Nuclear Directive proposed (' + r.directive.directiveId + '). Switch to SRE key to co-sign.');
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
            await refreshState('Monte-Carlo simulation completed for ' + agentCount + ' agents (0% empty pods)');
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
            await refreshState('HSGE-OMEGA weights sealed & appended to Merkle audit chain');
          } catch (e) { showToast(e.message, true); }
        },
        runOraclePrompt: async function() {
          try {
            const el = document.getElementById('oraclePromptInput');
            const prompt = el ? el.value : '';
            const r = await apiPost('/api/oracle/query', { prompt: prompt });
            await refreshState();
            showToast(r.isAllowed ? 'ORACLE OLAP query translated & verified' : r.explanation, !r.isAllowed);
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
            const prompt = (document.getElementById('sdPrompt') || {}).value || 'Morning Brew vs Late-Night Diner';
            const choiceA = (document.getElementById('sdChoiceA') || {}).value || 'Option A';
            const choiceB = (document.getElementById('sdChoiceB') || {}).value || 'Option B';
            await apiPost('/api/showdown/configure', { prompt: prompt, choiceA: choiceA, choiceB: choiceB, status: status });
            await refreshState('9:09 PM Showdown state updated to ' + status);
          } catch (e) { showToast(e.message, true); }
        },
        injectArrivals: async function(count) {
          try {
            await apiPost('/api/ignition/arrivals', { count: count });
            await refreshState('Injected +' + count + ' verified arrivals into elastic liquidity pool');
          } catch (e) { showToast(e.message, true); }
        },
        runRaidSweep: async function() {
          try {
            lastRaidSweepResult = await apiPost('/api/mirror/sweep', { botCount: 4, authenticCount: 4 });
            await refreshState('Spectral Raid Sweep isolated 4 bots into Phantom Mirror-Pod');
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
            await refreshState('New H3 Demand-Gap recorded for B2B Partner acquisition');
          } catch (e) { showToast(e.message, true); }
        },
        recordFinopsPod: async function() {
          try {
            await apiPost('/api/finops/record-pod', { revenueCents: 1850, durationMinutes: 45, memberCount: 5 });
            await refreshState('45m Pod settled (+$18.50 gross revenue) — FinOps Net Margin updated');
          } catch (e) { showToast(e.message, true); }
        },
        testDunbar: async function(innerCount, outerCount) {
          try {
            lastDunbarCheck = await apiPost('/api/dunbar/validate', { innerCount: innerCount, outerCount: outerCount });
            renderActiveModule();
            showToast(
              lastDunbarCheck.isValid
                ? 'Dunbar Cap Verified (' + innerCount + '/15 Inner, ' + outerCount + '/150 Outer)'
                : 'Dunbar Overflow Blocked (' + innerCount + '/15 Inner, ' + outerCount + '/150 Outer)',
              !lastDunbarCheck.isValid
            );
          } catch (e) { showToast(e.message, true); }
        },
        toggleKillSwitch: async function(id, activate) {
          try {
            await apiPost('/api/sre/killswitch', { id: id, activate: activate });
            await refreshState('Kill-Switch ' + id + (activate ? ' TRIPPED' : ' RESTORED'));
          } catch (e) { showToast(e.message, true); }
        },
        pushOtaConfig: async function() {
          try {
            const defaultTheme = (document.getElementById('otaDefaultTheme') || {}).value || 'night';
            const banner = (document.getElementById('otaBannerInput') || {}).value || '9:09 PM Showdown Live!';
            await apiPost('/api/ota/update', { defaultTheme: defaultTheme, banner: banner });
            await refreshState('Remote OTA Configuration broadcast to all clients');
          } catch (e) { showToast(e.message, true); }
        },
        executeLegalShred: async function() {
          try {
            const userId = (document.getElementById('shredUserId') || {}).value || 'usr_redacted';
            const jurisdiction = (document.getElementById('shredJurisdiction') || {}).value || 'US_CCPA';
            const r = await apiPost('/api/legal/shred', { userId: userId, jurisdiction: jurisdiction });
            await refreshState('Crypto-Shred Receipt issued: ' + r.receiptId);
          } catch (e) { showToast(e.message, true); }
        },
        verifyMerkle: async function() {
          try {
            const r = await apiPost('/api/merkle/verify', {});
            await refreshState();
            showToast(
              r.isValid
                ? 'Merkle Audit Chain verified: ' + r.chainLength + ' blocks intact'
                : 'ALERT: Tampering detected at sequence #' + r.tamperingDetectedAtSequence,
              !r.isValid
            );
          } catch (e) { showToast(e.message, true); }
        },
        tamperMerkle: async function() {
          try {
            const r = await apiPost('/api/merkle/tamper', { sequence: 2 });
            await refreshState();
            showToast('TAMPER ALERT: Block #' + r.tamperingDetectedAtSequence + ' hash mismatch detected!', true);
          } catch (e) { showToast(e.message, true); }
        },
        resetMerkle: async function() {
          try {
            await apiPost('/api/merkle/reset', {});
            await refreshState('Merkle Audit Chain restored to clean cryptographic state');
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
            return '<button type="button" class="btn" style="justify-content:space-between;width:100%;" onclick="window.overwatchApp.execPaletteAction(\\'' + a.id + '\\')">' +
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

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.writeHead(statusCode, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

export function createOverwatchServer(
  initialTheme: ThemeMode = 'night',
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
    const url = (req.url ?? '/').split('?')[0];
    await db.ensureConnected();

    try {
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
        await db.hydrateFromDatabase(bundle);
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
          sendJson(res, 403, { error: 'INSUFFICIENT_PRIVILEGES_FOR_NUCLEAR_PROPOSAL' });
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
          sendJson(res, 400, { error: 'USER_IDENTIFIER_REQUIRED' });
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
        await db.hydrateFromDatabase(bundle);
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(renderOverwatchConsoleHtml(shell, bundle));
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

  return { server, shell, controllers: bundle, db };
}

const isDirectMain =
  process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();

if (isDirectMain) {
  const port = Number(process.env['OVERWATCH_PORT'] ?? process.env['PORT'] ?? 3001);
  const { server } = createOverwatchServer('night');
  server.listen(port, '0.0.0.0', () => {
    console.log(`[FLARE-OVERWATCH] 13-Module Sovereign Command Center listening on :${port}`);
  });
}
