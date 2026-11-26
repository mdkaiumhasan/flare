import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from 'node:crypto';

export interface SealedConstellationMemory {
  readonly encryptedPayloadB64: string;
  readonly ivHex: string;
  readonly authTagHex: string;
  readonly kmsKeyVersion: string;
}

export interface ConstellationMemoryPayload {
  readonly memoryId: string;
  readonly userAId: string;
  readonly userBId: string;
  readonly memoryKind: 'cosmic_glitch' | 'soundtrack_sync' | 'safe_haven_meetup' | 'pod_communion';
  readonly venueName?: string;
  readonly spatialCellId: string;
  readonly reflectionsText?: string;
  readonly recordedAtUnixMs: number;
}

/**
 * Derives a 32-byte AES-256 key using HKDF-style HMAC with salt.
 */
function deriveMemoryVaultKey(kmsMasterKeyHex: string, userSecretSalt: string): Buffer {
  const masterKey = Buffer.from(kmsMasterKeyHex.trim(), 'hex');
  if (masterKey.byteLength < 32) {
    throw new Error('KMS master key must be at least 32 bytes hex');
  }
  return createHmac('sha256', masterKey)
    .update(`flare:constellation:v1:${userSecretSalt}`, 'utf8')
    .digest();
}

/**
 * Seals an episodic memory payload with AES-256-GCM envelope encryption.
 * Zero plaintext persists on the server.
 */
export function sealConstellationMemory(
  kmsMasterKeyHex: string,
  userSecretSalt: string,
  payload: ConstellationMemoryPayload,
  kmsKeyVersion = 'v1',
): SealedConstellationMemory {
  const derivedKey = deriveMemoryVaultKey(kmsMasterKeyHex, userSecretSalt);
  const iv = randomBytes(12); // Standard 96-bit GCM IV
  const serialized = JSON.stringify(payload);

  const cipher = createCipheriv('aes-256-gcm', derivedKey, iv);
  const ciphertext = Buffer.concat([
    cipher.update(serialized, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedPayloadB64: ciphertext.toString('base64'),
    ivHex: iv.toString('hex'),
    authTagHex: authTag.toString('hex'),
    kmsKeyVersion,
  };
}

/**
 * Opens and decrypts a sealed episodic memory.
 * If salt or master key has been crypto-shredded, GCM authentication fails immediately.
 */
export function openConstellationMemory(
  kmsMasterKeyHex: string,
  userSecretSalt: string,
  sealed: SealedConstellationMemory,
): ConstellationMemoryPayload {
  const derivedKey = deriveMemoryVaultKey(kmsMasterKeyHex, userSecretSalt);
  const iv = Buffer.from(sealed.ivHex, 'hex');
  const authTag = Buffer.from(sealed.authTagHex, 'hex');
  const ciphertext = Buffer.from(sealed.encryptedPayloadB64, 'base64');

  const decipher = createDecipheriv('aes-256-gcm', derivedKey, iv);
  decipher.setAuthTag(authTag);

  const plaintext = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString('utf8');

  return JSON.parse(plaintext) as ConstellationMemoryPayload;
}
