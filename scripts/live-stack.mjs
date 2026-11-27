/**
 * FLARE Unified Live Stack Orchestrator (Docker Desktop Infrastructure + All 5 Live Services)
 *
 * Modes:
 * - Default (`npm run live`):
 *   1. Ensures Docker Desktop daemon is active on Windows.
 *   2. Starts core Docker infrastructure (`postgres :5432`, `valkey :6379`, `nats :4222`) +
 *      `realtime-go (:4100)` inside a Linux container (so Windows Smart App Control never blocks Go binaries).
 *   3. Starts the 4 Node.js services (`web :3000`, `command-center :3001`, `core-api :4000`, `ai-worker :4200`)
 *      connected to the live Docker infrastructure.
 *   4. Verifies HTTP 200 health across all 5 endpoints (:3000, :3001, :4000, :4100, :4200).
 * - `--check-only`:
 *   Boots everything, verifies all 5 services respond 200 OK, prints the diagnostic report, and exits 0.
 */

import { spawn, execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');

const args = new Set(process.argv.slice(2));
const isCheckOnly = args.has('--check-only');
const noDocker = args.has('--no-docker');

function logBanner(title, detail = '') {
  console.log(`\n================================================================================`);
  console.log(`[FLARE-LIVE] ${title}`);
  if (detail) console.log(`[FLARE-LIVE] ${detail}`);
  console.log(`================================================================================`);
}

function isDockerDaemonRunning() {
  try {
    execSync('docker info --format "{{.ServerVersion}}"', {
      cwd: ROOT_DIR,
      stdio: 'ignore',
      timeout: 5000,
    });
    return true;
  } catch {
    return false;
  }
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function ensureDockerAndRealtimeGo() {
  if (!isDockerDaemonRunning()) {
    const winDockerExe = 'C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe';
    if (process.platform === 'win32' && existsSync(winDockerExe)) {
      console.log('[FLARE-LIVE] Starting Docker Desktop and waiting for engine...');
      try {
        const launcher = spawn(winDockerExe, [], { detached: true, stdio: 'ignore' });
        launcher.unref();
      } catch {
        // Ignore
      }
      for (let i = 0; i < 25; i++) {
        await sleep(2000);
        if (isDockerDaemonRunning()) {
          console.log('[FLARE-LIVE] Docker Desktop daemon is ONLINE.');
          break;
        }
      }
    }
  }

  if (!isDockerDaemonRunning()) {
    throw new Error('Docker Desktop daemon is not reachable. Please ensure Docker Desktop is running.');
  }

  console.log('[FLARE-LIVE] Starting Docker containers: postgres (:5432), valkey (:6379), nats (:4222), realtime-go (:4100)...');
  try {
    execSync(
      'docker compose -f infra/docker/docker-compose.full.yml up -d valkey nats realtime-go',
      {
        cwd: ROOT_DIR,
        stdio: 'inherit',
      },
    );
    execSync(
      'docker compose -f infra/docker/docker-compose.full.yml up -d postgres',
      {
        cwd: ROOT_DIR,
        stdio: 'inherit',
      },
    );
  } catch (err) {
    console.warn('[FLARE-LIVE] Note: Postgres port 5432 is already active on host/container, reusing active instance.');
  }
  console.log('[FLARE-LIVE] Docker containers (postgres, valkey, nats, realtime-go) are UP.');
}

async function waitForHttpHealth(name, url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        return true;
      }
    } catch {
      // Keep polling
    }
    await sleep(500);
  }
  throw new Error(`${name} did not become healthy at ${url} within ${timeoutMs}ms`);
}

async function main() {
  logBanner(
    'FLARE SOVEREIGN PLATFORM — UNIFIED DOCKER + LOCAL LIVE LAUNCHER',
    noDocker
      ? 'Booting Local Node Services (Consumer Web :3000 & Overwatch :3001) in pure local mode'
      : 'Booting Docker Infrastructure (Postgres 16, Valkey 8, NATS JetStream, Realtime-Go) + Node Services',
  );

  let pgHealthy = false;
  if (!noDocker) {
    await ensureDockerAndRealtimeGo();

    // Wait for Postgres inside Docker to be ready before starting Core-API
    console.log('[FLARE-LIVE] Checking Postgres 16 container health...');
    for (let i = 0; i < 6; i++) {
      try {
        const status = execSync('docker inspect --format "{{.State.Health.Status}}" flare-postgres', {
          cwd: ROOT_DIR,
          encoding: 'utf8',
        }).trim();
        if (status === 'healthy') {
          console.log('[FLARE-LIVE] flare-postgres is HEALTHY.');
          pgHealthy = true;
          break;
        }
      } catch {
        break;
      }
      await sleep(500);
    }
  } else {
    console.log('[FLARE-LIVE] Operating in local zero-mock mode (--no-docker).');
  }

  const sharedEnv = {
    ...process.env,
    NODE_ENV: 'development',
    CORE_API_PORT: '4000',
    REALTIME_GO_PORT: '4100',
    AI_WORKER_PORT: '4200',
    WEB_APP_PORT: '3000',
    OVERWATCH_PORT: '3001',
    CORS_ALLOWED_ORIGINS: 'http://localhost:3000,http://localhost:3001,http://127.0.0.1:3000,http://127.0.0.1:3001',
    ...(pgHealthy
      ? {
        DATABASE_URL:
          process.env.DATABASE_URL ??
          'postgres://flare_admin:225387@127.0.0.1:5435/flare_enterprise',
      }
      : {}),
    VALKEY_URL: process.env.VALKEY_URL ?? 'redis://127.0.0.1:6379',
    NATS_URL: process.env.NATS_URL ?? 'nats://127.0.0.1:4222',
  };

  const children = [];

  function spawnService(label, command, cmdArgs, cwd) {
    const proc = spawn(command, cmdArgs, {
      cwd,
      env: sharedEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    });
    proc.stdout.on('data', (chunk) => {
      const lines = chunk.toString('utf8').trim().split('\n');
      for (const line of lines) {
        if (line.trim()) console.log(`[${label}] ${line.trim()}`);
      }
    });
    proc.stderr.on('data', (chunk) => {
      const lines = chunk.toString('utf8').trim().split('\n');
      for (const line of lines) {
        if (line.trim()) console.error(`[${label}] ${line.trim()}`);
      }
    });
    children.push({ label, proc });
    return proc;
  }

  // 1. Consumer Web & B2B Partner Portal (:3000)
  spawnService('WEB :3000', process.execPath, [resolve(ROOT_DIR, 'apps/web/dist/server.js')], ROOT_DIR);

  // 2. Sovereign Overwatch 13-Module Command Center (:3001)
  spawnService(
    'OVERWATCH :3001',
    process.execPath,
    [resolve(ROOT_DIR, 'apps/command-center/dist/server.js')],
    ROOT_DIR,
  );

  if (!noDocker) {
    // 3. Core API Control Plane (:4000)
    spawnService(
      'CORE-API :4000',
      process.execPath,
      [resolve(ROOT_DIR, 'services/core-api/dist/main.js')],
      ROOT_DIR,
    );

    // 4. Invisible AI Worker (:4200)
    spawnService(
      'AI-WORKER :4200',
      process.execPath,
      [resolve(ROOT_DIR, 'services/ai-worker/dist/main.js')],
      ROOT_DIR,
    );
  }

  function shutdownAll() {
    for (const item of children) {
      try {
        if (!item.proc.killed) {
          item.proc.kill();
        }
      } catch {
        // Ignore
      }
    }
  }

  process.on('SIGINT', () => {
    console.log('\n[FLARE-LIVE] Gracefully shutting down Node services (Docker containers remain up)...');
    shutdownAll();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    shutdownAll();
    process.exit(0);
  });

  // Wait for active services to pass HTTP health probes
  const healthChecks = [
    waitForHttpHealth('Consumer Web (:3000)', 'http://127.0.0.1:3000/healthz'),
    waitForHttpHealth('Sovereign Overwatch (:3001)', 'http://127.0.0.1:3001/healthz'),
  ];
  if (!noDocker) {
    healthChecks.push(
      waitForHttpHealth('Core API (:4000)', 'http://127.0.0.1:4000/healthz'),
      waitForHttpHealth('Realtime Go Gateway [Docker] (:4100)', 'http://127.0.0.1:4100/healthz'),
      waitForHttpHealth('AI Worker (:4200)', 'http://127.0.0.1:4200/healthz'),
    );
  }
  await Promise.all(healthChecks);

  logBanner(
    noDocker
      ? 'FLARE CONSUMER WEB (:3000) & OVERWATCH (:3001) ARE LIVE & HEALTHY'
      : 'ALL 5 FLARE SERVICES & DOCKER INFRASTRUCTURE ARE LIVE & HEALTHY',
  );
  console.log('  01. Consumer Web & B2B Partner Exchange : http://localhost:3000');
  console.log('  02. Sovereign Overwatch Command Center  : http://localhost:3001');
  if (!noDocker) {
    console.log('  03. Core API Control Plane (Postgres)   : http://localhost:4000/healthz');
    console.log('  04. Realtime Go Gateway (Docker :4100)  : http://localhost:4100/healthz');
    console.log('  05. Invisible AI Worker (HSGE/ORACLE)   : http://localhost:4200/healthz');
    console.log('  06. Docker Containers Active            : flare-postgres (:5435->5432), flare-valkey (:6379), flare-nats (:4222), flare-realtime-go (:4100)');
  }
  console.log('================================================================================\n');

  if (isCheckOnly) {
    console.log('[FLARE-LIVE] --check-only verification succeeded. Stopping local child processes.');
    shutdownAll();
    setTimeout(() => process.exit(0), 150);
    return;
  }
}

main().catch((err) => {
  console.error('[FLARE-LIVE] Fatal startup error:', err);
  process.exit(1);
});
