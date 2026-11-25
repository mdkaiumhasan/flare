import { createHash, randomBytes } from 'node:crypto';

export interface HexCell {
  readonly cellId: string;
  readonly resolution: number;
  readonly q: number;
  readonly r: number;
  readonly hash64Hex: string;
}

/**
 * Matches Go math.Floor(x + 0.5) for cross-language deterministic axial rounding.
 */
export function roundHalfUp(x: number): number {
  return Math.floor(x + 0.5);
}

function edgeMetersForResolution(resolution: number): number {
  if (!Number.isInteger(resolution) || resolution < 4 || resolution > 12) {
    throw new RangeError('Hex resolution must be an integer between 4 and 12');
  }
  return 25000.0 / Math.pow(2.0, resolution - 5);
}

export function formatHexCellId(resolution: number, q: number, r: number): string {
  return `fh3:r${resolution}:${q}:${r}`;
}

export function cellIdToHash64Hex(cellId: string): string {
  const digest = createHash('sha256').update(cellId, 'utf8').digest();
  return digest.subarray(0, 8).toString('hex');
}

/**
 * Deterministically projects WGS84 coordinates onto FLARE's axial hexagonal grid.
 * Produces identical cell IDs to Go corecrypto.LatLngToHexCell.
 */
export function latLngToHexCell(lat: number, lng: number, resolution: number): HexCell {
  if (lat < -85.0 || lat > 85.0 || lng < -180.0 || lng > 180.0) {
    throw new RangeError('Coordinates out of valid spatial bounds');
  }
  const edgeMeters = edgeMetersForResolution(resolution);
  const latRad = (lat * Math.PI) / 180.0;
  const xMeters = lng * 111320.0 * Math.cos(latRad);
  const yMeters = lat * 111320.0;

  const qf = (((Math.sqrt(3.0) / 3.0) * xMeters) - ((1.0 / 3.0) * yMeters)) / edgeMeters;
  const rf = ((2.0 / 3.0) * yMeters) / edgeMeters;
  const sf = -qf - rf;

  let rq = roundHalfUp(qf);
  let rr = roundHalfUp(rf);
  const rs = roundHalfUp(sf);

  const qDiff = Math.abs(rq - qf);
  const rDiff = Math.abs(rr - rf);
  const sDiff = Math.abs(rs - sf);

  if (qDiff > rDiff && qDiff > sDiff) {
    rq = -rr - rs;
  } else if (rDiff > sDiff) {
    rr = -rq - rs;
  }

  // Normalize -0 to 0
  rq = rq === 0 ? 0 : rq;
  rr = rr === 0 ? 0 : rr;

  const cellId = formatHexCellId(resolution, rq, rr);
  return {
    cellId,
    resolution,
    q: rq,
    r: rr,
    hash64Hex: cellIdToHash64Hex(cellId),
  };
}

/**
 * Generates all 1 + 3*k*(k+1) neighboring hex cells within axial distance k.
 */
export function hexKRing(center: HexCell, k: number): HexCell[] {
  if (k <= 0) return [center];
  const cells: HexCell[] = [];
  for (let dq = -k; dq <= k; dq++) {
    const minDr = Math.max(-k, -dq - k);
    const maxDr = Math.min(k, -dq + k);
    for (let dr = minDr; dr <= maxDr; dr++) {
      const nq = center.q + dq === 0 ? 0 : center.q + dq;
      const nr = center.r + dr === 0 ? 0 : center.r + dr;
      const cellId = formatHexCellId(center.resolution, nq, nr);
      cells.push({
        cellId,
        resolution: center.resolution,
        q: nq,
        r: nr,
        hash64Hex: cellIdToHash64Hex(cellId),
      });
    }
  }
  return cells;
}

/**
 * Applies bounded uniform-disk spatial fuzzing so raw user coordinates never leak.
 */
export function fuzzCoordinates(
  lat: number,
  lng: number,
  maxJitterMeters: number,
): { readonly fuzzedLat: number; readonly fuzzedLng: number } {
  if (maxJitterMeters <= 0) {
    return { fuzzedLat: lat, fuzzedLng: lng };
  }
  const buf = randomBytes(16);
  const u1 = Number(buf.readBigUInt64BE(0)) / 18446744073709551615;
  const u2 = Number(buf.readBigUInt64BE(8)) / 18446744073709551615;

  const radius = maxJitterMeters * Math.sqrt(u1);
  const theta = 2.0 * Math.PI * u2;
  const dLat = (radius * Math.sin(theta)) / 111320.0;
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180.0));
  const dLng = (radius * Math.cos(theta)) / (111320.0 * cosLat);

  return {
    fuzzedLat: Number((lat + dLat).toFixed(6)),
    fuzzedLng: Number((lng + dLng).toFixed(6)),
  };
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371000.0;
  const dLat = ((lat2 - lat1) * Math.PI) / 180.0;
  const dLng = ((lng2 - lng1) * Math.PI) / 180.0;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180.0) *
      Math.cos((lat2 * Math.PI) / 180.0) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
