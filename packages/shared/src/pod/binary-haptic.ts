export const HAPTIC_CLIENT_MAGIC_0 = 0x46; // 'F'
export const HAPTIC_CLIENT_MAGIC_1 = 0x48; // 'H'
export const HAPTIC_SERVER_MAGIC_0 = 0x46; // 'F'
export const HAPTIC_SERVER_MAGIC_1 = 0x42; // 'B'
export const HAPTIC_WIRE_VERSION = 0x01;

export interface BinaryClientHapticInput {
  readonly podId: string;
  readonly normalizedPressure: number; // [0.0 .. 1.0]
  readonly pulseBpm: number; // [40 .. 220]
  readonly holdingForQuorum: boolean;
  readonly clientSentUnixMs: number;
}

export interface BinaryServerHapticBroadcast {
  readonly podId: string;
  readonly senderUserId: string;
  readonly normalizedPressure: number;
  readonly pulseBpm: number;
  readonly holdingForQuorum: boolean;
  readonly allHoldingSync: boolean;
  readonly quorumJustLocked: boolean;
  readonly activeHoldersCount: number;
  readonly requiredHoldersCount: number;
  readonly continuousAllHoldMs: number;
  readonly clientSentUnixMs: number;
  readonly serverRelayUnixMs: number;
  readonly newExpiresAtUnixMs: number;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/**
 * Encodes a client-to-server Quorum Heartbeat Orb frame into a zero-JSON compact binary payload
 * for <40ms WebSocket OpcodeBinary (0x2) transport:
 *   [0..1]   'F','H'
 *   [2]      version (1)
 *   [3]      flags (bit0 = holdingForQuorum)
 *   [4..5]   uint16 BE pressurePermille (0..10000)
 *   [6..7]   uint16 BE pulseBpm (40..220)
 *   [8..15]  int64 BE clientSentUnixMs
 *   [16]     uint8 podIdByteLen
 *   [17..]   UTF-8 podId
 */
export function encodeClientHapticBinaryFrame(input: BinaryClientHapticInput): Uint8Array {
  const podBytes = textEncoder.encode(input.podId);
  if (podBytes.length === 0 || podBytes.length > 64) {
    throw new Error('INVALID_HAPTIC_POD_ID_LENGTH');
  }
  const clampedPressure = Math.max(0, Math.min(1, Number.isFinite(input.normalizedPressure) ? input.normalizedPressure : 0));
  const permille = Math.round(clampedPressure * 10_000);
  const bpm = Math.max(40, Math.min(220, Math.round(Number.isFinite(input.pulseBpm) ? input.pulseBpm : 72)));

  const buf = new Uint8Array(17 + podBytes.length);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  buf[0] = HAPTIC_CLIENT_MAGIC_0;
  buf[1] = HAPTIC_CLIENT_MAGIC_1;
  buf[2] = HAPTIC_WIRE_VERSION;
  buf[3] = input.holdingForQuorum ? 0x01 : 0x00;
  view.setUint16(4, permille, false);
  view.setUint16(6, bpm, false);
  view.setBigInt64(8, BigInt(Math.trunc(input.clientSentUnixMs)), false);
  buf[16] = podBytes.length;
  buf.set(podBytes, 17);
  return buf;
}

export function decodeClientHapticBinaryFrame(bytes: Uint8Array): BinaryClientHapticInput {
  if (bytes.byteLength < 18) {
    throw new Error('HAPTIC_CLIENT_FRAME_TOO_SHORT');
  }
  if (
    bytes[0] !== HAPTIC_CLIENT_MAGIC_0 ||
    bytes[1] !== HAPTIC_CLIENT_MAGIC_1 ||
    bytes[2] !== HAPTIC_WIRE_VERSION
  ) {
    throw new Error('HAPTIC_CLIENT_FRAME_BAD_MAGIC');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const flags = bytes[3]!;
  const permille = view.getUint16(4, false);
  const pulseBpm = view.getUint16(6, false);
  const clientSentUnixMs = Number(view.getBigInt64(8, false));
  const podLen = bytes[16]!;
  if (podLen === 0 || podLen > 64 || bytes.byteLength !== 17 + podLen) {
    throw new Error('HAPTIC_CLIENT_FRAME_CORRUPT_LENGTH');
  }
  const podId = textDecoder.decode(bytes.subarray(17, 17 + podLen));
  return {
    podId,
    normalizedPressure: Math.min(1, permille / 10_000),
    pulseBpm: Math.max(40, Math.min(220, pulseBpm)),
    holdingForQuorum: (flags & 0x01) !== 0,
    clientSentUnixMs,
  };
}

/**
 * Decodes a server-to-client Quorum Heartbeat Orb broadcast binary payload (`FB` v1):
 *   [0..1]   'F','B'
 *   [2]      version (1)
 *   [3]      flags (bit0=holdingForQuorum, bit1=allHoldingSync, bit2=quorumJustLocked)
 *   [4..5]   uint16 BE pressurePermille
 *   [6..7]   uint16 BE pulseBpm
 *   [8]      uint8 activeHoldersCount
 *   [9]      uint8 requiredHoldersCount
 *   [10..11] uint16 BE continuousAllHoldMs
 *   [12..19] int64 BE clientSentUnixMs
 *   [20..27] int64 BE serverRelayUnixMs
 *   [28..35] int64 BE newExpiresAtUnixMs
 *   [36]     uint8 podIdLen
 *   [37..37+P] podId
 *   [37+P]   uint8 senderIdLen
 *   [38+P..] senderUserId
 */
export function decodeServerHapticBroadcastFrame(bytes: Uint8Array): BinaryServerHapticBroadcast {
  if (bytes.byteLength < 39) {
    throw new Error('HAPTIC_SERVER_FRAME_TOO_SHORT');
  }
  if (
    bytes[0] !== HAPTIC_SERVER_MAGIC_0 ||
    bytes[1] !== HAPTIC_SERVER_MAGIC_1 ||
    bytes[2] !== HAPTIC_WIRE_VERSION
  ) {
    throw new Error('HAPTIC_SERVER_FRAME_BAD_MAGIC');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const flags = bytes[3]!;
  const permille = view.getUint16(4, false);
  const pulseBpm = view.getUint16(6, false);
  const activeHoldersCount = bytes[8]!;
  const requiredHoldersCount = bytes[9]!;
  const continuousAllHoldMs = view.getUint16(10, false);
  const clientSentUnixMs = Number(view.getBigInt64(12, false));
  const serverRelayUnixMs = Number(view.getBigInt64(20, false));
  const newExpiresAtUnixMs = Number(view.getBigInt64(28, false));

  const podLen = bytes[36]!;
  const senderLenOffset = 37 + podLen;
  if (podLen === 0 || senderLenOffset >= bytes.byteLength) {
    throw new Error('HAPTIC_SERVER_FRAME_CORRUPT_POD');
  }
  const senderLen = bytes[senderLenOffset]!;
  if (senderLen === 0 || bytes.byteLength !== senderLenOffset + 1 + senderLen) {
    throw new Error('HAPTIC_SERVER_FRAME_CORRUPT_SENDER');
  }
  const podId = textDecoder.decode(bytes.subarray(37, 37 + podLen));
  const senderUserId = textDecoder.decode(bytes.subarray(senderLenOffset + 1));

  return {
    podId,
    senderUserId,
    normalizedPressure: Math.min(1, permille / 10_000),
    pulseBpm,
    holdingForQuorum: (flags & 0x01) !== 0,
    allHoldingSync: (flags & 0x02) !== 0,
    quorumJustLocked: (flags & 0x04) !== 0,
    activeHoldersCount,
    requiredHoldersCount,
    continuousAllHoldMs,
    clientSentUnixMs,
    serverRelayUnixMs,
    newExpiresAtUnixMs,
  };
}

/**
 * Computes deterministic Campfire Spatial Audio seating around a 360-degree virtual circle
 * for 4..7 pod participants: returns azimuth angle in [0, 360) and stereo pan in [-1, 1].
 */
export function computeCampfireSeatPosition(
  seatIndex: number,
  totalParticipants: number,
): { readonly azimuthDeg: number; readonly stereoPan: number } {
  const n = Math.max(1, totalParticipants);
  const normalizedIdx = ((seatIndex % n) + n) % n;
  // Distribute evenly across front-facing 240-degree campfire arc (-120 deg to +120 deg)
  const arcDeg = n === 1 ? 0 : -110 + (220 * normalizedIdx) / (n - 1);
  const azimuthDeg = Math.round(((arcDeg + 360) % 360) * 100) / 100;
  const stereoPan = Math.round(Math.sin((arcDeg * Math.PI) / 180) * 10000) / 10000;
  return { azimuthDeg, stereoPan };
}
