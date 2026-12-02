/**
 * FLARE Enterprise L2 Distributed Valkey 9 / Redis RESP2 Client (TLS & TCP)
 *
 * Zero external dependencies — built directly on Node.js `node:tls` and `node:net`.
 * Features:
 * - Pipelined multiplexed command queue over persistent TLS (`rediss://`) or TCP (`redis://`)
 * - Automatic `AUTH <username> <password>` handshake & exponential reconnect
 * - Built-in 90s `PING` heartbeat (`unref()`) preventing Aiven Free-Tier inactivity sleep
 * - Cross-instance `PUBLISH / SUBSCRIBE` L1 invalidation + atomic `epoch` generation counter
 * - Non-blocking circuit-breaker fallback (never crashes callers if cache is unreachable)
 */

import * as net from 'node:net';
import * as tls from 'node:tls';

export const DEFAULT_FLARE_VALKEY_URL = '';

export const FLARE_CACHE_INVALIDATE_CHANNEL = 'flare:cache:invalidate';
export const FLARE_CACHE_EPOCH_KEY = 'flare:cache:epoch';

interface PendingCommand {
  readonly resolve: (val: RespValue) => void;
  readonly reject: (err: Error) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

export type RespValue = string | number | null | RespValue[];

function encodeRespCommand(args: readonly (string | number)[]): Buffer {
  const chunks: Buffer[] = [Buffer.from(`*${args.length}\r\n`, 'utf8')];
  for (const arg of args) {
    const body = Buffer.from(String(arg), 'utf8');
    chunks.push(Buffer.from(`$${body.length}\r\n`, 'utf8'), body, Buffer.from('\r\n', 'utf8'));
  }
  return Buffer.concat(chunks);
}

/**
 * Incremental streaming RESP2 parser supporting Simple Strings (+), Errors (-),
 * Integers (:), Bulk Strings ($), and Arrays (*).
 */
function tryParseRespFrame(buf: Buffer, offset = 0): { value: RespValue; nextOffset: number; isError?: boolean } | null {
  if (offset >= buf.length) return null;
  const prefix = buf[offset];
  const lineEnd = buf.indexOf('\r\n', offset);
  if (lineEnd === -1) return null;

  const header = buf.subarray(offset + 1, lineEnd).toString('utf8');
  const afterLine = lineEnd + 2;

  // '+' Simple String
  if (prefix === 0x2b) {
    return { value: header, nextOffset: afterLine };
  }
  // '-' Error
  if (prefix === 0x2d) {
    return { value: header, nextOffset: afterLine, isError: true };
  }
  // ':' Integer
  if (prefix === 0x3a) {
    return { value: Number(header), nextOffset: afterLine };
  }
  // '$' Bulk String
  if (prefix === 0x24) {
    const byteLen = Number(header);
    if (byteLen < 0) {
      return { value: null, nextOffset: afterLine };
    }
    const endBulk = afterLine + byteLen;
    if (buf.length < endBulk + 2) return null;
    const str = buf.subarray(afterLine, endBulk).toString('utf8');
    return { value: str, nextOffset: endBulk + 2 };
  }
  // '*' Array
  if (prefix === 0x2a) {
    const count = Number(header);
    if (count < 0) {
      return { value: null, nextOffset: afterLine };
    }
    const items: RespValue[] = [];
    let cursor = afterLine;
    for (let i = 0; i < count; i++) {
      const parsed = tryParseRespFrame(buf, cursor);
      if (!parsed) return null;
      items.push(parsed.value);
      cursor = parsed.nextOffset;
    }
    return { value: items, nextOffset: cursor };
  }

  return { value: header, nextOffset: afterLine };
}

interface ParsedValkeyEndpoint {
  readonly useTls: boolean;
  readonly host: string;
  readonly port: number;
  readonly username: string;
  readonly password: string;
}

function parseValkeyUrl(rawUrl: string): ParsedValkeyEndpoint | null {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'rediss:' && u.protocol !== 'redis:' && u.protocol !== 'valkey:' && u.protocol !== 'valkeys:') {
      return null;
    }
    const useTls = u.protocol === 'rediss:' || u.protocol === 'valkeys:';
    const host = u.hostname;
    const port = u.port ? Number(u.port) : 6379;
    if (!host || !Number.isFinite(port)) return null;
    return {
      useTls,
      host,
      port,
      username: decodeURIComponent(u.username || 'default'),
      password: decodeURIComponent(u.password || ''),
    };
  } catch {
    return null;
  }
}

export class FlareValkeyClient {
  private readonly endpoint: ParsedValkeyEndpoint | null;
  private readonly enabled: boolean;
  private cmdSocket: net.Socket | null = null;
  private subSocket: net.Socket | null = null;
  private cmdReady = false;
  private connectingPromise: Promise<boolean> | null = null;
  private rxBuffer: Buffer = Buffer.alloc(0);
  private subBuffer: Buffer = Buffer.alloc(0);
  private readonly pendingQueue: PendingCommand[] = [];
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectCooldownUntil = 0;
  private closed = false;
  private readonly invalidationListeners = new Set<(epoch: number) => void>();
  private cachedEpoch = 1;
  private cachedEpochExpiresAt = 0;

  // Live telemetry counters
  private hits = 0;
  private misses = 0;
  private writes = 0;
  private errors = 0;
  private lastPingMs = 0;

  constructor(urlOverride?: string, forceDisable = false) {
    const isTestEnv =
      (process.env['NODE_ENV'] === 'test' || Boolean(process.env['NODE_TEST_CONTEXT'])) &&
      !process.env['FORCE_VALKEY_L2_TEST'];
    const rawUrl =
      urlOverride ??
      process.env['FLARE_VALKEY_URL'] ??
      process.env['VALKEY_URL'] ??
      process.env['REDIS_URL'] ??
      DEFAULT_FLARE_VALKEY_URL;

    if (forceDisable || isTestEnv || !rawUrl || rawUrl === 'disabled' || rawUrl === 'memory') {
      this.endpoint = null;
      this.enabled = false;
      return;
    }

    this.endpoint = parseValkeyUrl(rawUrl);
    this.enabled = this.endpoint !== null;
    if (this.enabled) {
      this.startHeartbeatLoop();
      void this.ensureConnected();
    }
  }

  public isEnabled(): boolean {
    return this.enabled && !this.closed;
  }

  public isConnected(): boolean {
    return this.cmdReady && this.cmdSocket !== null && !this.closed;
  }

  public onInvalidation(listener: (epoch: number) => void): () => void {
    this.invalidationListeners.add(listener);
    if (this.enabled && !this.subSocket && !this.closed) {
      void this.startSubscriberSocket();
    }
    return () => {
      this.invalidationListeners.delete(listener);
    };
  }

  public getTelemetry() {
    return {
      enabled: this.enabled,
      connected: this.isConnected(),
      host: this.endpoint?.host ?? null,
      port: this.endpoint?.port ?? null,
      tls: this.endpoint?.useTls ?? false,
      hits: this.hits,
      misses: this.misses,
      writes: this.writes,
      errors: this.errors,
      lastPingMs: Number(this.lastPingMs.toFixed(2)),
      epoch: this.cachedEpoch,
    };
  }

  private createRawSocket(ep: ParsedValkeyEndpoint): Promise<net.Socket> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        sock.destroy();
        reject(new Error('VALKEY_CONNECT_TIMEOUT'));
      }, 4500);
      timeout.unref?.();

      const onConnect = () => {
        clearTimeout(timeout);
        sock.setKeepAlive(true, 30_000);
        sock.setNoDelay(true);
        resolve(sock);
      };

      const sock: net.Socket = ep.useTls
        ? tls.connect(
            {
              host: ep.host,
              port: ep.port,
              servername: ep.host,
              rejectUnauthorized: false,
            },
            onConnect,
          )
        : net.createConnection({ host: ep.host, port: ep.port }, onConnect);

      sock.once('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });
  }

  public async ensureConnected(): Promise<boolean> {
    if (!this.enabled || !this.endpoint || this.closed) return false;
    if (this.cmdReady && this.cmdSocket && !this.cmdSocket.destroyed) return true;
    if (Date.now() < this.reconnectCooldownUntil) return false;
    if (this.connectingPromise) return this.connectingPromise;

    this.connectingPromise = (async () => {
      try {
        const ep = this.endpoint!;
        const sock = await this.createRawSocket(ep);
        this.cmdSocket = sock;
        this.rxBuffer = Buffer.alloc(0);

        sock.on('data', (chunk: Buffer) => {
          this.rxBuffer = this.rxBuffer.length === 0 ? chunk : Buffer.concat([this.rxBuffer, chunk]);
          while (this.pendingQueue.length > 0) {
            const frame = tryParseRespFrame(this.rxBuffer, 0);
            if (!frame) break;
            this.rxBuffer = this.rxBuffer.subarray(frame.nextOffset);
            const pending = this.pendingQueue.shift()!;
            clearTimeout(pending.timer);
            if (frame.isError) {
              pending.reject(new Error(String(frame.value)));
            } else {
              pending.resolve(frame.value);
            }
          }
        });

        const handleClose = () => {
          this.cmdReady = false;
          this.cmdSocket = null;
          while (this.pendingQueue.length > 0) {
            const pending = this.pendingQueue.shift()!;
            clearTimeout(pending.timer);
            pending.reject(new Error('VALKEY_SOCKET_CLOSED'));
          }
        };

        sock.on('close', handleClose);
        sock.on('error', () => {
          this.errors++;
          handleClose();
        });

        if (ep.password) {
          const authArgs = ep.username ? ['AUTH', ep.username, ep.password] : ['AUTH', ep.password];
          await this.sendOnSocket(sock, authArgs, 3500);
        }

        this.cmdReady = true;
        if (this.invalidationListeners.size > 0 && !this.subSocket) {
          void this.startSubscriberSocket();
        }
        return true;
      } catch {
        this.errors++;
        this.cmdReady = false;
        this.cmdSocket = null;
        this.reconnectCooldownUntil = Date.now() + 3_000;
        return false;
      } finally {
        this.connectingPromise = null;
      }
    })();

    return this.connectingPromise;
  }

  private sendOnSocket(sock: net.Socket, args: readonly (string | number)[], timeoutMs = 2500): Promise<RespValue> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.pendingQueue.findIndex((p) => p.timer === timer);
        if (idx !== -1) this.pendingQueue.splice(idx, 1);
        reject(new Error('VALKEY_CMD_TIMEOUT'));
      }, timeoutMs);
      timer.unref?.();

      this.pendingQueue.push({ resolve, reject, timer });
      try {
        sock.write(encodeRespCommand(args));
      } catch (err) {
        const idx = this.pendingQueue.findIndex((p) => p.timer === timer);
        if (idx !== -1) this.pendingQueue.splice(idx, 1);
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error('VALKEY_WRITE_ERROR'));
      }
    });
  }

  public async exec(args: readonly (string | number)[], timeoutMs = 2500): Promise<RespValue> {
    if (!(await this.ensureConnected()) || !this.cmdSocket) {
      return null;
    }
    try {
      return await this.sendOnSocket(this.cmdSocket, args, timeoutMs);
    } catch {
      this.errors++;
      return null;
    }
  }

  private async startSubscriberSocket(): Promise<void> {
    if (!this.enabled || !this.endpoint || this.closed || this.subSocket) return;
    try {
      const ep = this.endpoint;
      const sock = await this.createRawSocket(ep);
      this.subSocket = sock;
      this.subBuffer = Buffer.alloc(0);

      if (ep.password) {
        const authPayload = ep.username
          ? encodeRespCommand(['AUTH', ep.username, ep.password])
          : encodeRespCommand(['AUTH', ep.password]);
        sock.write(authPayload);
      }
      sock.write(encodeRespCommand(['SUBSCRIBE', FLARE_CACHE_INVALIDATE_CHANNEL]));

      sock.on('data', (chunk: Buffer) => {
        this.subBuffer = this.subBuffer.length === 0 ? chunk : Buffer.concat([this.subBuffer, chunk]);
        while (true) {
          const parsed = tryParseRespFrame(this.subBuffer, 0);
          if (!parsed) break;
          this.subBuffer = this.subBuffer.subarray(parsed.nextOffset);
          if (Array.isArray(parsed.value) && parsed.value[0] === 'message' && parsed.value[1] === FLARE_CACHE_INVALIDATE_CHANNEL) {
            const nextEpoch = Number(parsed.value[2] ?? 0);
            if (Number.isFinite(nextEpoch) && nextEpoch > 0) {
              this.cachedEpoch = nextEpoch;
              this.cachedEpochExpiresAt = Date.now() + 5_000;
            } else {
              this.cachedEpoch++;
            }
            for (const fn of this.invalidationListeners) {
              try {
                fn(this.cachedEpoch);
              } catch {
                // ignore listener error
              }
            }
          }
        }
      });

      const cleanupSub = () => {
        this.subSocket = null;
        if (!this.closed && this.invalidationListeners.size > 0) {
          const t = setTimeout(() => void this.startSubscriberSocket(), 5_000);
          t.unref?.();
        }
      };

      sock.on('close', cleanupSub);
      sock.on('error', cleanupSub);
    } catch {
      this.subSocket = null;
    }
  }

  /**
   * Keeps Aiven for Valkey Free Tier warm & active 24/7 so it never powers off from inactivity.
   */
  private startHeartbeatLoop(): void {
    if (this.heartbeatTimer) return;
    this.heartbeatTimer = setInterval(async () => {
      if (this.closed || !this.enabled) return;
      const t0 = performance.now();
      const pong = await this.exec(['PING']);
      if (pong === 'PONG') {
        this.lastPingMs = performance.now() - t0;
        await this.exec(['SET', 'flare:keepalive:heartbeat', String(Date.now()), 'EX', 300]);
      }
    }, 90_000);
    this.heartbeatTimer.unref?.();
  }

  public async ping(): Promise<{ ok: boolean; latencyMs: number }> {
    const t0 = performance.now();
    const res = await this.exec(['PING']);
    const latencyMs = Number((performance.now() - t0).toFixed(2));
    if (res === 'PONG') {
      this.lastPingMs = latencyMs;
      return { ok: true, latencyMs };
    }
    return { ok: false, latencyMs };
  }

  public async getEpoch(): Promise<number> {
    if (!this.enabled) return this.cachedEpoch;
    if (this.cachedEpochExpiresAt > Date.now()) {
      return this.cachedEpoch;
    }
    const raw = await this.exec(['GET', FLARE_CACHE_EPOCH_KEY]);
    if (typeof raw === 'string' && raw.length > 0) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed > 0) {
        this.cachedEpoch = parsed;
      }
    } else if (raw === null && this.isConnected()) {
      const init = await this.exec(['INCR', FLARE_CACHE_EPOCH_KEY]);
      if (typeof init === 'number' && init > 0) {
        this.cachedEpoch = init;
      }
    }
    this.cachedEpochExpiresAt = Date.now() + 4_000;
    return this.cachedEpoch;
  }

  public async bumpEpochAndPublish(): Promise<number> {
    this.cachedEpoch++;
    this.cachedEpochExpiresAt = Date.now() + 4_000;
    if (!this.enabled) return this.cachedEpoch;
    const next = await this.exec(['INCR', FLARE_CACHE_EPOCH_KEY]);
    if (typeof next === 'number' && next > 0) {
      this.cachedEpoch = next;
    }
    this.writes++;
    await this.exec(['PUBLISH', FLARE_CACHE_INVALIDATE_CHANNEL, String(this.cachedEpoch)]);
    return this.cachedEpoch;
  }

  public async getJson<T>(key: string): Promise<T | null> {
    if (!this.enabled) return null;
    const raw = await this.exec(['GET', key]);
    if (typeof raw !== 'string' || raw.length === 0) {
      this.misses++;
      return null;
    }
    try {
      this.hits++;
      return JSON.parse(raw) as T;
    } catch {
      this.misses++;
      return null;
    }
  }

  public async setJson(key: string, value: unknown, ttlSeconds: number): Promise<boolean> {
    if (!this.enabled) return false;
    const sec = Math.max(1, Math.round(ttlSeconds));
    const res = await this.exec(['SET', key, JSON.stringify(value), 'EX', sec]);
    if (res === 'OK') {
      this.writes++;
      return true;
    }
    return false;
  }

  public async getRaw(key: string): Promise<string | null> {
    if (!this.enabled) return null;
    const raw = await this.exec(['GET', key]);
    if (typeof raw === 'string') {
      this.hits++;
      return raw;
    }
    this.misses++;
    return null;
  }

  public async mgetRaw(keys: readonly string[]): Promise<(string | null)[]> {
    if (!this.enabled || keys.length === 0) return keys.map(() => null);
    const res = await this.exec(['MGET', ...keys]);
    if (!Array.isArray(res)) return keys.map(() => null);
    return res.map((item) => (typeof item === 'string' ? item : null));
  }

  public async setRawEx(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    if (!this.enabled) return false;
    const res = await this.exec(['SET', key, value, 'EX', Math.max(1, Math.round(ttlSeconds))]);
    if (res === 'OK') {
      this.writes++;
      return true;
    }
    return false;
  }

  public async setNxEx(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    if (!this.enabled) return false;
    const res = await this.exec(['SET', key, value, 'EX', Math.max(1, Math.round(ttlSeconds)), 'NX']);
    if (res === 'OK') {
      this.writes++;
      return true;
    }
    return false;
  }

  public async del(...keys: string[]): Promise<number> {
    if (!this.enabled || keys.length === 0) return 0;
    const res = await this.exec(['DEL', ...keys]);
    return typeof res === 'number' ? res : 0;
  }

  /**
   * Appends an ephemeral JSON item (e.g. 45m Campfire Pod message) to a bounded list with hard TTL.
   * Implements ARCHITECTURE.md Section 3 Rule 1: Zero Ephemeral Disk Bloat Mandate.
   */
  public async appendEphemeralStreamItem(key: string, item: unknown, ttlSeconds = 2700, maxItems = 100): Promise<boolean> {
    if (!this.enabled) return false;
    const r1 = await this.exec(['RPUSH', key, JSON.stringify(item)]);
    if (typeof r1 !== 'number') return false;
    await this.exec(['LTRIM', key, -maxItems, -1]);
    await this.exec(['EXPIRE', key, Math.max(60, Math.round(ttlSeconds))]);
    this.writes++;
    return true;
  }

  public async readEphemeralStreamItems<T>(key: string, maxItems = 100): Promise<T[] | null> {
    if (!this.enabled || !this.isConnected()) return null;
    const res = await this.exec(['LRANGE', key, -maxItems, -1]);
    if (!Array.isArray(res)) return null;
    const items: T[] = [];
    for (const raw of res) {
      if (typeof raw === 'string') {
        try {
          items.push(JSON.parse(raw) as T);
        } catch {
          // ignore malformed entry
        }
      }
    }
    return items;
  }

  public async extendKeyTtl(key: string, ttlSeconds: number): Promise<void> {
    if (!this.enabled) return;
    await this.exec(['EXPIRE', key, Math.max(60, Math.round(ttlSeconds))]);
  }

  public async close(): Promise<void> {
    this.closed = true;
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.cmdSocket) {
      this.cmdSocket.destroy();
      this.cmdSocket = null;
    }
    if (this.subSocket) {
      this.subSocket.destroy();
      this.subSocket = null;
    }
    this.cmdReady = false;
  }
}

let sharedSingleton: FlareValkeyClient | null = null;

export function getSharedValkeyClient(): FlareValkeyClient {
  if (!sharedSingleton) {
    sharedSingleton = new FlareValkeyClient();
  }
  return sharedSingleton;
}
