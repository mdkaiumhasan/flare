import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

/**
 * Computes rotating 15-minute epoch slot from Unix timestamp (ms).
 */
export function deriveEpochSlot(unixMs: number, windowSeconds = 900): number {
  const safeWindow = !Number.isFinite(windowSeconds) || windowSeconds <= 0 ? 900 : Math.trunc(windowSeconds);
  const safeMs = Number.isFinite(unixMs) ? Math.trunc(unixMs) : 0;
  return Math.trunc(safeMs / (safeWindow * 1000));
}

function decodeStrictHexKey(hexKey: string, minBytes: number): Buffer {
  const trimmed = hexKey.trim();
  if (trimmed.length < minBytes * 2 || trimmed.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(trimmed)) {
    throw new Error(`Hex key must be valid hex of at least ${minBytes} bytes`);
  }
  return Buffer.from(trimmed, 'hex');
}

/**
 * Produces bit-for-bit identical blind intersection tokens to Go corecrypto.ComputeBlindPairToken.
 */
export function computeBlindPairToken(
  masterKeyHex: string,
  epochSlot: number,
  userA: string,
  userB: string,
  spatialCellId: string,
  intentCode: string,
): string {
  const masterKey = decodeStrictHexKey(masterKeyHex, 32);
  if (
    userA.includes('|') ||
    userB.includes('|') ||
    spatialCellId.includes('|') ||
    intentCode.includes('|')
  ) {
    throw new Error('Delimiter character "|" is forbidden in blind pair token fields');
  }
  const [first, second] = userB < userA ? [userB, userA] : [userA, userB];

  const epochKey = createHmac('sha256', masterKey)
    .update(`flare-blind-epoch:v1:${epochSlot}`, 'utf8')
    .digest();

  return createHmac('sha256', epochKey)
    .update(`${first}|${second}|${spatialCellId}|${intentCode}`, 'utf8')
    .digest('hex');
}

export function constantTimeTokenEqual(tokenA: string, tokenB: string): boolean {
  const bufA = Buffer.from(tokenA, 'utf8');
  const bufB = Buffer.from(tokenB, 'utf8');
  if (bufA.byteLength !== bufB.byteLength) return false;
  return timingSafeEqual(bufA, bufB);
}

export interface EncryptedConstellationEnvelope {
  readonly version: 'v1';
  readonly ivHex: string;
  readonly authTagHex: string;
  readonly ciphertextHex: string;
  readonly wrappedDataKeyHex: string;
  readonly keyIvHex: string;
  readonly keyAuthTagHex: string;
}

/**
 * AES-256-GCM Envelope Encryption for Private Constellation Memory Vault capsules.
 * Generates a unique per-capsule Data Encryption Key (DEK) wrapped by the KMS Master Key.
 */
export function sealConstellationEnvelope(
  kmsMasterKeyHex: string,
  plaintextJson: string,
  associatedPodId: string,
): EncryptedConstellationEnvelope {
  const masterKey = Buffer.from(kmsMasterKeyHex, 'hex');
  if (masterKey.byteLength !== 32) {
    throw new Error('kmsMasterKeyHex must be an exact 32-byte key');
  }

  const dek = randomBytes(32);
  const dataIv = randomBytes(12);
  const dataCipher = createCipheriv('aes-256-gcm', dek, dataIv);
  dataCipher.setAAD(Buffer.from(associatedPodId, 'utf8'));
  const ciphertext = Buffer.concat([
    dataCipher.update(plaintextJson, 'utf8'),
    dataCipher.final(),
  ]);
  const dataTag = dataCipher.getAuthTag();

  const keyIv = randomBytes(12);
  const keyCipher = createCipheriv('aes-256-gcm', masterKey, keyIv);
  keyCipher.setAAD(Buffer.from(associatedPodId, 'utf8'));
  const wrappedDek = Buffer.concat([keyCipher.update(dek), keyCipher.final()]);
  const keyTag = keyCipher.getAuthTag();

  return {
    version: 'v1',
    ivHex: dataIv.toString('hex'),
    authTagHex: dataTag.toString('hex'),
    ciphertextHex: ciphertext.toString('hex'),
    wrappedDataKeyHex: wrappedDek.toString('hex'),
    keyIvHex: keyIv.toString('hex'),
    keyAuthTagHex: keyTag.toString('hex'),
  };
}

export function openConstellationEnvelope(
  kmsMasterKeyHex: string,
  envelope: EncryptedConstellationEnvelope,
  associatedPodId: string,
): string {
  const masterKey = Buffer.from(kmsMasterKeyHex, 'hex');
  if (masterKey.byteLength !== 32) {
    throw new Error('kmsMasterKeyHex must be an exact 32-byte key');
  }

  const keyDecipher = createDecipheriv(
    'aes-256-gcm',
    masterKey,
    Buffer.from(envelope.keyIvHex, 'hex'),
  );
  keyDecipher.setAAD(Buffer.from(associatedPodId, 'utf8'));
  keyDecipher.setAuthTag(Buffer.from(envelope.keyAuthTagHex, 'hex'));
  const dek = Buffer.concat([
    keyDecipher.update(Buffer.from(envelope.wrappedDataKeyHex, 'hex')),
    keyDecipher.final(),
  ]);

  const dataDecipher = createDecipheriv(
    'aes-256-gcm',
    dek,
    Buffer.from(envelope.ivHex, 'hex'),
  );
  dataDecipher.setAAD(Buffer.from(associatedPodId, 'utf8'));
  dataDecipher.setAuthTag(Buffer.from(envelope.authTagHex, 'hex'));
  const plain = Buffer.concat([
    dataDecipher.update(Buffer.from(envelope.ciphertextHex, 'hex')),
    dataDecipher.final(),
  ]);

  return plain.toString('utf8');
}
