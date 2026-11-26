/**
 * FLARE Sovereign Overwatch Command Center Live HTTP Server (:3001)
 *
 * Serves:
 * - GET  /healthz           -> 200 JSON health check
 * - GET  /api/state         -> 200 JSON 13-module tactical state, nuclear bar & FinOps ticker
 * - POST /api/theme/toggle  -> 200 JSON toggles Overwatch Tactical Night <-> Tactical Day
 * - GET  /                  -> 200 HTML Zero-Emoji 13-Module Sovereign Overwatch Console
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import type { ThemeMode } from '@flare/ui-tokens';
import { SovereignOverwatchShell } from './shell.js';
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

export function renderOverwatchConsoleHtml(shell: SovereignOverwatchShell): string {
  const theme = shell.getSemanticTheme();
  const actions = shell.getActions();
  const nuclear = shell.getNuclearBarState();

  const modulesHtml = actions
    .filter((a) => a.category === 'navigation')
    .map(
      (a) => `<div style="padding:10px 14px;border-radius:8px;border:1px solid ${theme.colors.borderSubtle};background:${theme.colors.surface1};">
        <strong style="font-size:13px;">${a.label}</strong>
        <div style="font-size:11px;color:${theme.colors.textSecondary};margin-top:4px;">${a.id}</div>
      </div>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en" data-theme="${theme.mode}" data-surface="overwatch">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>FLARE SOVEREIGN OVERWATCH — 13-Module Tactical Command Center</title>
</head>
<body style="margin:0;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;background:${theme.colors.canvasBase};color:${theme.colors.textPrimary};padding:24px;">
  <header style="display:flex;justify-content:space-between;align-items:center;padding-bottom:14px;border-bottom:1px solid ${theme.colors.borderStrong};">
    <div style="display:flex;align-items:center;gap:10px;">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="${theme.colors.accentPrimary}" stroke-width="1.75">
        <circle cx="12" cy="12" r="9"></circle>
        <line x1="12" y1="3" x2="12" y2="21"></line>
        <line x1="3" y1="12" x2="21" y2="12"></line>
      </svg>
      <strong>FLARE SOVEREIGN OVERWATCH // 13-MODULE NERVE CENTER</strong>
    </div>
    <div style="font-size:12px;color:${theme.colors.textSecondary};">
      Theme: <strong>${theme.id}</strong> | Active Metro: <strong>${shell.getActiveMetro()}</strong> | Pending Nuclear: <strong>${nuclear.pendingDirectives.length}</strong>
    </div>
  </header>
  <section style="margin-top:20px;">
    <h2 style="font-size:14px;text-transform:uppercase;letter-spacing:0.06em;">All 13 Enterprise Overwatch Modules</h2>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;">${modulesHtml}</div>
  </section>
</body>
</html>`;
}

export function createOverwatchServer(initialTheme: ThemeMode = 'night'): {
  readonly server: Server;
  readonly shell: SovereignOverwatchShell;
} {
  const shell = new SovereignOverwatchShell(initialTheme);
  const twin = new DigitalTwinController();
  const warRoom = new HsgeWarRoomController('ATX');
  const oracle = new OracleConsoleController();
  const director = new ShowdownDirectorController('ATX');
  const ignition = new CityIgnitionController('ATX', 400);
  const mirror = new MirrorSafetyController();
  const demandRadar = new DemandGapRadarController();
  const finops = new FinOpsTickerController('ATX');
  const dunbar = new DunbarScienceController();
  const sre = new SreChaosController();
  const ota = new RemoteThemeOtaController();
  const legal = new LegalVaultController();
  const merkle = new MerkleAuditVerifierController();

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = (req.url ?? '/').split('?')[0];
    if (req.method === 'GET' && url === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          status: 'ok',
          service: 'flare-command-center',
          activeModule: shell.getActiveModule(),
          theme: shell.getTheme(),
          surface: shell.getSemanticTheme().surface,
        }),
      );
      return;
    }

    if (req.method === 'GET' && url === '/api/state') {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          theme: shell.getTheme(),
          activeModule: shell.getActiveModule(),
          activeMetro: shell.getActiveMetro(),
          nuclearBar: shell.getNuclearBarState(),
          modules: {
            digitalTwin: twin.getState(),
            hsgeWarRoom: warRoom.getHypergraphTelemetry(),
            oracleHistoryCount: oracle.getHistory().length,
            showdownDirector: director.getState(),
            cityIgnition: ignition.getState(),
            mirrorSafety: mirror.getState(),
            demandGaps: demandRadar.getDemandGaps('ATX'),
            finopsTicker: finops.getMetrics(),
            dunbarScience: dunbar.getMetrics(),
            killSwitches: sre.getKillSwitches(),
            remoteOta: ota.getConfig(),
            legalVaultReady: Boolean(legal),
            merkleVerifierReady: Boolean(merkle),
          },
        }),
      );
      return;
    }

    if (req.method === 'POST' && url === '/api/theme/toggle') {
      const mode = shell.toggleTheme();
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ theme: mode, surface: shell.getSemanticTheme().surface }));
      return;
    }

    if (req.method === 'GET' && url === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(renderOverwatchConsoleHtml(shell));
      return;
    }

    res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'NOT_FOUND' }));
  });

  return { server, shell };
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
