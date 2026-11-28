import { createHash, randomBytes } from 'node:crypto';

export interface HexCell {
  readonly cellId: string;
  readonly resolution: number;
  readonly q: number;
  readonly r: number;
  readonly hash64Hex: string;
}

export interface GeoPoint {
  readonly lat: number;
  readonly lng: number;
}

export function roundHalfUp(x: number): number {
  return Math.floor(x + 0.5);
}

export function edgeMetersForResolution(resolution: number): number {
  if (!Number.isInteger(resolution) || resolution < 4 || resolution > 12) {
    throw new RangeError('Hex resolution must be an integer between 4 and 12');
  }
  return 25000.0 / Math.pow(2.0, resolution - 5);
}

export function formatHexCellId(resolution: number, q: number, r: number): string {
  return `fh3:r${resolution}:${q}:${r}`;
}

export function cellIdToHash64Hex(cellId: string): string {
  const digest: any = createHash('sha256').update(cellId, 'utf8').digest();
  if (typeof digest === 'string') {
    return digest.slice(0, 16);
  }
  if (digest && typeof digest.subarray === 'function') {
    return digest.subarray(0, 8).toString('hex');
  }
  if (digest && typeof digest.slice === 'function') {
    const s = digest.slice(0, 8);
    return typeof s.toString === 'function' ? s.toString('hex') : String(s);
  }
  return Buffer.from(digest).subarray(0, 8).toString('hex');
}

export function parseHexCellId(cellId: string): HexCell {
  const match = /^fh3:r(\d+):(-?\d+):(-?\d+)$/.exec(cellId.trim());
  if (!match) {
    throw new Error(`Malformed FH3 cell identifier: ${cellId}`);
  }
  const resolution = Number(match[1]);
  const q = Number(match[2]);
  const r = Number(match[3]);
  edgeMetersForResolution(resolution);
  const canonical = formatHexCellId(resolution, q === 0 ? 0 : q, r === 0 ? 0 : r);
  return {
    cellId: canonical,
    resolution,
    q: q === 0 ? 0 : q,
    r: r === 0 ? 0 : r,
    hash64Hex: cellIdToHash64Hex(canonical),
  };
}

/**
 * Projects WGS84 coordinates onto FLARE's axial hexagonal grid.
 * Identical output to Go corecrypto.LatLngToHexCell.
 */
export function latLngToHexCell(lat: number, lng: number, resolution: number): HexCell {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -85.0 || lat > 85.0 || lng < -180.0 || lng > 180.0) {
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
 * Inverse projection: recovers geographic center (lat, lng) from an FH3 HexCell or cellId.
 */
export function hexCellToCenterLatLng(cellOrId: HexCell | string): GeoPoint {
  const cell = typeof cellOrId === 'string' ? parseHexCellId(cellOrId) : cellOrId;
  const edgeMeters = edgeMetersForResolution(cell.resolution);

  const yMeters = 1.5 * edgeMeters * cell.r;
  const xMeters = Math.sqrt(3.0) * edgeMeters * (cell.q + 0.5 * cell.r);

  const lat = Math.max(-85.0, Math.min(85.0, yMeters / 111320.0));
  const cosLat = Math.max(0.05, Math.cos((lat * Math.PI) / 180.0));
  const lng = Math.max(-180.0, Math.min(180.0, xMeters / (111320.0 * cosLat)));

  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
  };
}

/**
 * Computes the 6 polygon corner coordinates of an FH3 hexagon for 3D Skia / Deck.gl map rendering.
 */
export function hexCellBoundaryVertices(cellOrId: HexCell | string): readonly GeoPoint[] {
  const cell = typeof cellOrId === 'string' ? parseHexCellId(cellOrId) : cellOrId;
  const edgeMeters = edgeMetersForResolution(cell.resolution);
  const center = hexCellToCenterLatLng(cell);
  const cosLat = Math.max(0.05, Math.cos((center.lat * Math.PI) / 180.0));

  const vertices: GeoPoint[] = [];
  for (let corner = 0; corner < 6; corner++) {
    const angleRad = ((60 * corner - 30) * Math.PI) / 180.0;
    const dxMeters = edgeMeters * Math.cos(angleRad);
    const dyMeters = edgeMeters * Math.sin(angleRad);
    vertices.push({
      lat: Number((center.lat + dyMeters / 111320.0).toFixed(6)),
      lng: Number((center.lng + dxMeters / (111320.0 * cosLat)).toFixed(6)),
    });
  }
  return vertices;
}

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

export function fuzzCoordinates(
  lat: number,
  lng: number,
  maxJitterMeters: number,
): { readonly fuzzedLat: number; readonly fuzzedLng: number } {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -85.0 || lat > 85.0 || lng < -180.0 || lng > 180.0) {
    throw new RangeError('Coordinates out of valid spatial bounds');
  }
  if (!Number.isFinite(maxJitterMeters) || maxJitterMeters <= 0) {
    return { fuzzedLat: lat, fuzzedLng: lng };
  }
  const buf = randomBytes(16);
  const u1 = Number(buf.readBigUInt64BE(0)) / 18446744073709551615;
  const u2 = Number(buf.readBigUInt64BE(8)) / 18446744073709551615;

  const radius = maxJitterMeters * Math.sqrt(u1);
  const theta = 2.0 * Math.PI * u2;
  const dLat = (radius * math.SinSafe(theta)) / 111320.0;
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180.0));
  const dLng = (radius * Math.cos(theta)) / (111320.0 * cosLat);

  const clampedLat = Math.max(-84.9999, Math.min(84.9999, lat + dLat));
  let wrappedLng = lng + dLng;
  while (wrappedLng > 180.0) wrappedLng -= 360.0;
  while (wrappedLng < -180.0) wrappedLng += 360.0;

  return {
    fuzzedLat: Number(clampedLat.toFixed(6)),
    fuzzedLng: Number(wrappedLng.toFixed(6)),
  };
}

export function deriveMetroCodeFromLatLng(lat: number, lng: number): string {
  if (haversineDistanceMeters(lat, lng, 30.2672, -97.7431) <= 85_000) return 'us-atx';
  if (haversineDistanceMeters(lat, lng, 43.6532, -79.3832) <= 85_000) return 'ca-tor';
  if (haversineDistanceMeters(lat, lng, 40.7128, -74.006) <= 85_000) return 'us-nyc';
  if (haversineDistanceMeters(lat, lng, 49.2827, -123.1207) <= 85_000) return 'ca-van';
  if (haversineDistanceMeters(lat, lng, 34.0522, -118.2437) <= 85_000) return 'us-lax';
  if (haversineDistanceMeters(lat, lng, 45.5017, -73.5673) <= 85_000) return 'ca-mtl';
  return latLngToHexCell(lat, lng, 5).cellId;
}

const math = {
  SinSafe: (t: number): number => Math.sin(t),
};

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
