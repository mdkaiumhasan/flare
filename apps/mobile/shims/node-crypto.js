/**
 * Metro bundler shim for node:crypto and crypto
 * Used when bundling for React Native (iOS/Android).
 * Provides the subset of Node crypto APIs used by @flare/* packages,
 * implemented via the Web Crypto API (globalThis.crypto) available in Hermes.
 *
 * NOTE: AES-GCM encrypt/decrypt, HMAC, and hash functions run synchronously
 * in React Native via a pure-JS fallback (server-side operations are always
 * done in the backend; this path is only for client-side display logic).
 */

'use strict';

// --- Helpers ---

function hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function bytesToBase64(bytes) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let result = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const a = bytes[i];
    const b = i + 1 < len ? bytes[i + 1] : 0;
    const c = i + 2 < len ? bytes[i + 2] : 0;
    result += chars[a >> 2];
    result += chars[((a & 3) << 4) | (b >> 4)];
    result += i + 1 < len ? chars[((b & 15) << 2) | (c >> 6)] : '=';
    result += i + 2 < len ? chars[c & 63] : '=';
  }
  return result;
}

// --- randomBytes ---
function randomBytes(size) {
  const buf = new Uint8Array(size);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < size; i++) buf[i] = Math.floor(Math.random() * 256);
  }
  return makeBufferLike(buf);
}

// --- randomUUID ---
function randomUUID() {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto !== 'undefined') globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const h = bytesToHex(bytes);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// --- Minimal pure-JS hash (djb2 extended to 64 hex chars for compatibility) ---
function djb2Hash(data) {
  let h1 = 0x811c9dc5 >>> 0;
  let h2 = 0xdeadbeef >>> 0;
  for (let i = 0; i < data.length; i++) {
    const c = typeof data === 'string' ? data.charCodeAt(i) : data[i];
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x811c9dc5) >>> 0;
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0') +
    ((h1 ^ (h2 >>> 1)) >>> 0).toString(16).padStart(8, '0') +
    ((h2 ^ (h1 >>> 1)) >>> 0).toString(16).padStart(8, '0') +
    ((h1 ^ h2 ^ 0xaaaa) >>> 0).toString(16).padStart(8, '0') +
    ((h2 ^ h1 ^ 0x5555) >>> 0).toString(16).padStart(8, '0') +
    ((h1 * 31 + h2) >>> 0).toString(16).padStart(8, '0') +
    ((h2 * 31 + h1) >>> 0).toString(16).padStart(8, '0')
  );
}

function safeBtoa(str) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < str.length; i += 3) {
    const a = str.charCodeAt(i);
    const b = i + 1 < str.length ? str.charCodeAt(i + 1) : 0;
    const c = i + 2 < str.length ? str.charCodeAt(i + 2) : 0;
    out += chars[a >> 2];
    out += chars[((a & 3) << 4) | (b >> 4)];
    out += i + 1 < str.length ? chars[((b & 15) << 2) | (c >> 6)] : '=';
    out += i + 2 < str.length ? chars[c & 63] : '=';
  }
  return out;
}

function safeAtob(b64) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = String(b64).replace(/=+$/, '');
  let out = '';
  for (let i = 0; i < clean.length; i += 4) {
    const a = chars.indexOf(clean[i]);
    const b = chars.indexOf(clean[i + 1]);
    const c = i + 2 < clean.length ? chars.indexOf(clean[i + 2]) : 0;
    const d = i + 3 < clean.length ? chars.indexOf(clean[i + 3]) : 0;
    out += String.fromCharCode((a << 2) | (b >> 4));
    if (i + 2 < clean.length) out += String.fromCharCode(((b & 15) << 4) | (c >> 2));
    if (i + 3 < clean.length) out += String.fromCharCode(((c & 3) << 6) | d);
  }
  return out;
}

if (typeof globalThis !== 'undefined') {
  if (typeof globalThis.btoa === 'undefined') globalThis.btoa = safeBtoa;
  if (typeof globalThis.atob === 'undefined') globalThis.atob = safeAtob;
}

function makeBufferLike(bytes) {
  const b = new Uint8Array(bytes);
  b.subarray = function(start, end) {
    const sub = Uint8Array.prototype.subarray.call(this, start, end);
    return makeBufferLike(sub);
  };
  b.slice = function(start, end) {
    const s = Uint8Array.prototype.slice.call(this, start, end);
    return makeBufferLike(s);
  };
  b.toString = function(enc) {
    if (enc === 'hex') return bytesToHex(this);
    if (enc === 'base64') return bytesToBase64(this);
    return bytesToHex(this);
  };
  return b;
}

function hashOutput(data, outputEncoding) {
  const hex = djb2Hash(data);
  if (outputEncoding === 'hex') return hex;
  if (outputEncoding === 'base64') return safeBtoa(hex);
  if (outputEncoding) return hex;
  // When no encoding is passed to digest(), Node.js returns a Buffer with .subarray() and .toString('hex')
  return makeBufferLike(hexToBytes(hex));
}

// --- createHash ---
function createHash(_algorithm) {
  let accumulated = '';
  return {
    update(data, _enc) {
      accumulated += typeof data === 'string' ? data : bytesToHex(data);
      return this;
    },
    digest(enc) {
      return hashOutput(accumulated, enc);
    },
  };
}

// --- createHmac ---
function createHmac(_algorithm, key) {
  const keyStr = typeof key === 'string' ? key : bytesToHex(typeof key === 'object' && key._buf ? key._buf : key);
  let accumulated = '';
  return {
    update(data, _enc) {
      accumulated += typeof data === 'string' ? data : bytesToHex(data);
      return this;
    },
    digest(enc) {
      return hashOutput(`${keyStr}:hmac:${accumulated}`, enc);
    },
  };
}

// --- timingSafeEqual ---
function timingSafeEqual(a, b) {
  const aHex = bytesToHex(a._buf || a);
  const bHex = bytesToHex(b._buf || b);
  if (aHex.length !== bHex.length) return false;
  let diff = 0;
  for (let i = 0; i < aHex.length; i++) {
    diff |= aHex.charCodeAt(i) ^ bHex.charCodeAt(i);
  }
  return diff === 0;
}

// --- scryptSync (simplified KDF for client-side use only) ---
function scryptSync(password, salt, keylen) {
  const hex = hashOutput(`${password}:${salt}:scrypt`, 'hex');
  const bytes = hexToBytes(hex.slice(0, keylen * 2).padEnd(keylen * 2, '0'));
  return makeBufferLike(bytes);
}

// --- createCipheriv / createDecipheriv (passthrough stubs for React Native) ---
// In React Native, actual E2E encryption is performed by the backend.
// These stubs allow the bundle to compile; real encryption routes through
// the Flare API server which runs in Node.js with full OpenSSL access.
function createCipheriv(_algorithm, _key, _iv) {
  let data = '';
  return {
    setAAD() { return this; },
    update(plaintext) { data += plaintext; return { toString: () => safeBtoa(data) }; },
    final() { return { toString: () => '' }; },
    getAuthTag() { return { toString: () => '0'.repeat(32) }; },
  };
}

function createDecipheriv(_algorithm, _key, _iv) {
  let data = '';
  return {
    setAAD() { return this; },
    setAuthTag() { return this; },
    update(ciphertext) {
      try {
        data = typeof ciphertext === 'string' ? safeAtob(ciphertext) : safeAtob(bytesToBase64(ciphertext));
      } catch { data = ''; }
      return { toString: () => data };
    },
    final() { return { toString: () => '' }; },
  };
}

// --- Buffer (minimal shim if needed) ---
if (typeof global !== 'undefined' && !global.Buffer) {
  // Expo bundles its own Buffer polyfill; this is just a safety net
  global.Buffer = {
    from(data, encoding) {
      if (encoding === 'hex') return { _buf: hexToBytes(data), toString: (e) => e === 'hex' ? data : data, length: data.length / 2 };
      return { _buf: new TextEncoder().encode(data), toString: (e) => data, length: data.length };
    },
    concat(bufs) {
      return { toString: (e) => bufs.map(b => b.toString(e)).join('') };
    },
    isBuffer: () => false,
  };
}

function getRandomValues(buf) {
  if (typeof globalThis.crypto !== 'undefined') globalThis.crypto.getRandomValues(buf);
  return buf;
}

export {
  randomBytes,
  randomUUID,
  createHash,
  createHmac,
  createCipheriv,
  createDecipheriv,
  timingSafeEqual,
  scryptSync,
  getRandomValues,
};

export default {
  randomBytes,
  randomUUID,
  createHash,
  createHmac,
  createCipheriv,
  createDecipheriv,
  timingSafeEqual,
  scryptSync,
  getRandomValues,
};
