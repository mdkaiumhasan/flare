import { createHmac } from 'node:crypto';
import type { HexCell } from '../spatial/hex-grid.js';
import { latLngToHexCell, parseHexCellId } from '../spatial/hex-grid.js';

export const GLITCH_HEX_RESOLUTION = 10; // ~4.5m micro-hex (<15ft precision)
export const GLITCH_EPOCH_SECONDS = 12 * 3600; // 12-hour rotating window

export interface CosmicGlitchRecord {
  readonly userId: string;
  readonly glitchToken: string;
  readonly cellId: string;
  readonly epochSlot: number;
  readonly recordedAtUnixMs: number;
}

export interface CosmicGlitchMatch {
  readonly glitchId: string;
  readonly userAId: string;
  readonly userBId: string;
  readonly cellId: string;
  readonly epochSlot: number;
  readonly timeDeltaMs: number;
  readonly matchedAtUnixMs: number;
}

/**
 * Computes 12-hour rotating epoch slot from Unix timestamp (ms).
 */
export function deriveGlitchEpochSlot(unixMs: number, windowSeconds = GLITCH_EPOCH_SECONDS): number {
  const safeWindow = !Number.isFinite(windowSeconds) || windowSeconds <= 0 ? GLITCH_EPOCH_SECONDS : Math.trunc(windowSeconds);
  const safeMs = Number.isFinite(unixMs) ? Math.trunc(unixMs) : 0;
  return Math.trunc(safeMs / (safeWindow * 1000));
}

/**
 * Computes high-precision micro-hex cell (r10) for path crossing.
 */
export function computeGlitchCell(lat: number, lng: number, resolution = GLITCH_HEX_RESOLUTION): HexCell {
  return latLngToHexCell(lat, lng, resolution);
}

/**
 * Generates HMAC-blinded beacon token for a spatial micro-hex within an epoch window.
 * Trajectory invariant: Neither raw coordinates nor user identity are exposed.
 */
export function computeGlitchBeaconToken(
  masterKeyHex: string,
  epochSlot: number,
  cellId: string,
): string {
  const trimmed = masterKeyHex.trim();
  if (trimmed.length < 64 || trimmed.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(trimmed)) {
    throw new Error('Master key must be valid hex of at least 32 bytes');
  }
  const parsed = parseHexCellId(cellId);
  const key = Buffer.from(trimmed, 'hex');

  const epochKey = createHmac('sha256', key)
    .update(`flare-glitch-epoch:v1:${epochSlot}`, 'utf8')
    .digest();

  return createHmac('sha256', epochKey)
    .update(`cell:${parsed.cellId}`, 'utf8')
    .digest('hex');
}

/**
 * Evaluates pairs of blinded records to detect cosmic path crossings within 12h epoch.
 */
export function evaluateGlitchCrossings(
  records: readonly CosmicGlitchRecord[],
  maxTimeDeltaMs = 12 * 3600 * 1000,
): CosmicGlitchMatch[] {
  const matches: CosmicGlitchMatch[] = [];
  const tokenMap = new Map<string, CosmicGlitchRecord[]>();

  for (const rec of records) {
    const list = tokenMap.get(rec.glitchToken);
    if (!list) {
      tokenMap.set(rec.glitchToken, [rec]);
    } else {
      list.push(rec);
    }
  }

  for (const [token, list] of tokenMap.entries()) {
    if (list.length < 2) continue;

    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (!a || !b || a.userId === b.userId) continue;

        const timeDelta = Math.abs(a.recordedAtUnixMs - b.recordedAtUnixMs);
        if (timeDelta <= maxTimeDeltaMs && a.epochSlot === b.epochSlot) {
          const [u1, u2] = a.userId < b.userId ? [a.userId, b.userId] : [b.userId, a.userId];
          const glitchId = `glitch:${token.slice(0, 16)}:${u1}:${u2}`;
          matches.push({
            glitchId,
            userAId: u1,
            userBId: u2,
            cellId: a.cellId,
            epochSlot: a.epochSlot,
            timeDeltaMs: timeDelta,
            matchedAtUnixMs: Math.max(a.recordedAtUnixMs, b.recordedAtUnixMs),
          });
        }
      }
    }
  }

  return matches;
}
