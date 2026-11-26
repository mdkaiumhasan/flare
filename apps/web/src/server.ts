/**
 * FLARE Flagship Consumer Web & B2B Partner Portal Live HTTP Server (:3000)
 *
 * Serves:
 * - GET  /healthz           -> 200 JSON health check
 * - GET  /api/state         -> 200 JSON router state, active surface, Day/Night theme & venues
 * - POST /api/navigate      -> 200 JSON switches active consumer surface
 * - POST /api/theme/toggle  -> 200 JSON toggles Obsidian Carbon Night <-> Alabaster Precision Day
 * - GET  /                  -> 200 HTML Zero-Emoji Dual-Polarity SVG Interactive Web App
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import type { ThemeMode } from '@flare/ui-tokens';
import { FlareWebRouter } from './router.js';
import type { ConsumerSurfaceId } from './types.js';

export function renderWebDashboardHtml(router: FlareWebRouter): string {
  const theme = router.getThemeTokens();
  const nav = router.getResolvedNavigation();
  const venues = router.listPartnerVenues();
  const a11y = router.verifyThemeAccessibility();

  const navCardsHtml = nav
    .map(
      (item) => `<div style="padding:12px 16px;border-radius:10px;border:1px solid ${
        item.isActive ? theme.colors.accentPrimary : theme.colors.borderSubtle
      };background:${item.isActive ? theme.colors.surface2 : theme.colors.surface1};display:flex;justify-content:space-between;align-items:center;">
        <span style="font-weight:600;">${item.label}</span>
        <code style="font-size:12px;color:${theme.colors.textSecondary};">${item.iconPlan.library}:${item.iconPlan.componentName} (${item.iconPlan.strokeWidth}px)</code>
      </div>`,
    )
    .join('');

  const venueRowsHtml = venues
    .map(
      (v) => `<tr>
        <td style="padding:8px;border-bottom:1px solid ${theme.colors.borderSubtle};">${v.venueName}</td>
        <td style="padding:8px;border-bottom:1px solid ${theme.colors.borderSubtle};">${v.metroCode}</td>
        <td style="padding:8px;border-bottom:1px solid ${theme.colors.borderSubtle};">$${(v.cpaBidCents / 100).toFixed(2)}</td>
        <td style="padding:8px;border-bottom:1px solid ${theme.colors.borderSubtle};">$${(v.dailySpentCents / 100).toFixed(2)} / $${(v.dailyBudgetCents / 100).toFixed(2)}</td>
      </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en" data-theme="${theme.mode}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>FLARE — Real-Time Human Synchronicity & B2B Partner Portal</title>
</head>
<body style="margin:0;font-family:system-ui,-apple-system,sans-serif;background:${theme.colors.canvasBase};color:${theme.colors.textPrimary};padding:24px;">
  <header style="display:flex;justify-content:space-between;align-items:center;padding-bottom:16px;border-bottom:1px solid ${theme.colors.borderStrong};">
    <div style="display:flex;align-items:center;gap:12px;">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${theme.colors.accentPrimary}" stroke-width="1.75">
        <polygon points="12 2 21 7 21 17 12 22 3 17 3 7 12 2"></polygon>
      </svg>
      <strong>FLARE CONSUMER WEB &amp; B2B EXCHANGE</strong>
    </div>
    <div style="font-size:13px;color:${theme.colors.textSecondary};">
      Theme: <strong>${theme.id}</strong> | WCAG Primary Contrast: <strong>${a11y.primaryTextContrast}:1</strong>
    </div>
  </header>
  <main style="display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:24px;">
    <section>
      <h2 style="font-size:16px;margin-top:0;">Consumer &amp; Partner Surfaces (Zero-Emoji SVG System)</h2>
      <div style="display:grid;gap:10px;">${navCardsHtml}</div>
    </section>
    <section>
      <h2 style="font-size:16px;margin-top:0;">B2B Third-Place Safe-Haven CPA Exchange ($3.00 - $10.00)</h2>
      <table style="width:100%;border-collapse:collapse;background:${theme.colors.surface1};border-radius:10px;overflow:hidden;">
        <thead>
          <tr style="text-align:left;background:${theme.colors.surface2};">
            <th style="padding:8px;">Venue</th>
            <th style="padding:8px;">Metro</th>
            <th style="padding:8px;">CPA Bid</th>
            <th style="padding:8px;">Daily Spend</th>
          </tr>
        </thead>
        <tbody>${venueRowsHtml}</tbody>
      </table>
    </section>
  </main>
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
    if (req.method === 'GET' && url === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          status: 'ok',
          service: 'flare-web',
          activeSurface: router.getActiveSurface(),
          theme: router.getTheme(),
        }),
      );
      return;
    }

    if (req.method === 'GET' && url === '/api/state') {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          theme: router.getTheme(),
          activeSurface: router.getActiveSurface(),
          navigation: router.getResolvedNavigation(),
          venues: router.listPartnerVenues(),
          accessibility: router.verifyThemeAccessibility(),
        }),
      );
      return;
    }

    if (req.method === 'POST' && url === '/api/theme/toggle') {
      const nextMode = router.toggleTheme();
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ theme: nextMode, accessibility: router.verifyThemeAccessibility() }));
      return;
    }

    if (req.method === 'POST' && url === '/api/navigate') {
      try {
        const body = await readJsonBody(req);
        const surfaceId = String(body['surfaceId'] ?? 'radar') as ConsumerSurfaceId;
        router.navigate(surfaceId);
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ activeSurface: router.getActiveSurface() }));
      } catch {
        res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'MALFORMED_JSON' }));
      }
      return;
    }

    if (req.method === 'GET' && url === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(renderWebDashboardHtml(router));
      return;
    }

    res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'NOT_FOUND' }));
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
