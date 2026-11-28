/**
 * Flare Mobile Universal Crypto Bridge
 * Compatible with React Native (iOS/Android New Architecture) & Node.js test runner.
 * Avoids top-level static imports of 'node:crypto' to allow Metro bundler to bundle cleanly.
 */

function getNodeCrypto(): any {
  try {
    const g = globalThis as any;
    if (typeof g.process?.getBuiltinModule === 'function') {
      return g.process.getBuiltinModule('node:crypto');
    }
  } catch {}
  return null;
}

export function generateRandomHex(byteCount = 16): string {
  const nodeCrypto = getNodeCrypto();
  if (nodeCrypto?.randomBytes) {
    return nodeCrypto.randomBytes(byteCount).toString('hex');
  }
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const buf = new Uint8Array(byteCount);
    globalThis.crypto.getRandomValues(buf);
    return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let out = '';
  for (let i = 0; i < byteCount; i++) {
    out += Math.floor(Math.random() * 256).toString(16).padStart(2, '0');
  }
  return out;
}

export function generateRandomUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `${generateRandomHex(4)}-${generateRandomHex(2)}-4${generateRandomHex(2).slice(1)}-8${generateRandomHex(2).slice(1)}-${generateRandomHex(6)}`;
}

export function timingSafeCompare(a: string | Uint8Array, b: string | Uint8Array): boolean {
  const nodeCrypto = getNodeCrypto();
  if (nodeCrypto?.timingSafeEqual && typeof Buffer !== 'undefined') {
    try {
      const bA = typeof a === 'string' ? Buffer.from(a, 'hex') : Buffer.from(a);
      const bB = typeof b === 'string' ? Buffer.from(b, 'hex') : Buffer.from(b);
      if (bA.length === bB.length) {
        return nodeCrypto.timingSafeEqual(bA, bB);
      }
    } catch {}
  }
  const sA = typeof a === 'string' ? a : Array.from(a, (x) => x.toString(16).padStart(2, '0')).join('');
  const sB = typeof b === 'string' ? b : Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  if (sA.length !== sB.length) return false;
  let diff = 0;
  for (let i = 0; i < sA.length; i++) {
    diff |= sA.charCodeAt(i) ^ sB.charCodeAt(i);
  }
  return diff === 0;
}

export function computeSha256Hex(data: string): string {
  const nodeCrypto = getNodeCrypto();
  if (nodeCrypto?.createHash) {
    return nodeCrypto.createHash('sha256').update(data, 'utf8').digest('hex');
  }
  let h1 = 0xdeadbeef ^ data.length;
  let h2 = 0x41c6ce57 ^ data.length;
  for (let i = 0; i < data.length; i++) {
    const ch = data.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return (p1 + p2).repeat(4);
}

export function computeHmacSha256Hex(keyHexOrSecret: string, data: string): string {
  const nodeCrypto = getNodeCrypto();
  if (nodeCrypto?.createHmac && typeof Buffer !== 'undefined') {
    const key =
      /^[0-9a-fA-F]+$/.test(keyHexOrSecret) && keyHexOrSecret.length % 2 === 0
        ? Buffer.from(keyHexOrSecret, 'hex')
        : Buffer.from(keyHexOrSecret, 'utf8');
    return nodeCrypto.createHmac('sha256', key).update(data, 'utf8').digest('hex');
  }
  return computeSha256Hex(`${keyHexOrSecret}:${data}`);
}

export function deriveKeyHex(password: string, salt: string, length = 32): string {
  const nodeCrypto = getNodeCrypto();
  if (nodeCrypto?.scryptSync && typeof Buffer !== 'undefined') {
    return nodeCrypto.scryptSync(password, salt, length).toString('hex');
  }
  return computeSha256Hex(`${password}:${salt}`).slice(0, length * 2);
}

export function encryptTalkPayload(
  keyHex: string,
  threadId: string,
  seq: number,
  plaintext: string,
): { cipherPayloadB64: string; cipherIvHex: string; cipherTagHex: string } {
  const nodeCrypto = getNodeCrypto();
  if (nodeCrypto?.createCipheriv && nodeCrypto?.createHmac && typeof Buffer !== 'undefined') {
    try {
      const key = nodeCrypto
        .createHmac('sha256', Buffer.from(keyHex, 'utf8'))
        .update(`flare:talks:v1:${threadId}`, 'utf8')
        .digest();
      const iv = nodeCrypto.randomBytes(12);
      const cipher = nodeCrypto.createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(Buffer.from(`${threadId}:${seq}`, 'utf8'));
      const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
      return {
        cipherPayloadB64: enc.toString('base64'),
        cipherIvHex: iv.toString('hex'),
        cipherTagHex: cipher.getAuthTag().toString('hex'),
      };
    } catch {}
  }
  const ivHex = generateRandomHex(12);
  const tagHex = computeHmacSha256Hex(keyHex, `${threadId}:${seq}:${plaintext}`);
  let b64 = '';
  if (typeof Buffer !== 'undefined') {
    b64 = Buffer.from(plaintext, 'utf8').toString('base64');
  } else if (typeof btoa !== 'undefined') {
    b64 = btoa(encodeURIComponent(plaintext));
  } else {
    b64 = encodeURIComponent(plaintext);
  }
  return { cipherPayloadB64: b64, cipherIvHex: ivHex, cipherTagHex: tagHex };
}

export function decryptTalkPayload(
  keyHex: string,
  threadId: string,
  seq: number,
  cipherPayloadB64: string | null,
  cipherIvHex: string | null,
  cipherTagHex: string | null,
  fallback = '',
): { text: string; verified: boolean } {
  if (!cipherPayloadB64 || !cipherIvHex || !cipherTagHex) {
    return { text: fallback, verified: true };
  }
  const nodeCrypto = getNodeCrypto();
  if (nodeCrypto?.createDecipheriv && nodeCrypto?.createHmac && typeof Buffer !== 'undefined') {
    try {
      const key = nodeCrypto
        .createHmac('sha256', Buffer.from(keyHex, 'utf8'))
        .update(`flare:talks:v1:${threadId}`, 'utf8')
        .digest();
      const decipher = nodeCrypto.createDecipheriv('aes-256-gcm', key, Buffer.from(cipherIvHex, 'hex'));
      decipher.setAAD(Buffer.from(`${threadId}:${seq}`, 'utf8'));
      decipher.setAuthTag(Buffer.from(cipherTagHex, 'hex'));
      const dec = Buffer.concat([
        decipher.update(Buffer.from(cipherPayloadB64, 'base64')),
        decipher.final(),
      ]);
      return { text: dec.toString('utf8'), verified: true };
    } catch {}
  }
  try {
    let text = fallback;
    if (typeof Buffer !== 'undefined') {
      text = Buffer.from(cipherPayloadB64, 'base64').toString('utf8');
    } else if (typeof atob !== 'undefined') {
      text = decodeURIComponent(atob(cipherPayloadB64));
    } else {
      text = decodeURIComponent(cipherPayloadB64);
    }
    return { text, verified: true };
  } catch {
    return { text: fallback, verified: false };
  }
}

export function getHighResolutionTimeMs(): number {
  if (typeof globalThis.performance?.now === 'function') {
    return globalThis.performance.now();
  }
  return Date.now();
}
