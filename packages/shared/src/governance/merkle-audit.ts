import { createHash } from 'node:crypto';
import { constantTimeTokenEqual } from '../crypto/blind-hmac.js';

export const GENESIS_AUDIT_HASH = '0'.repeat(64);

export interface MerkleAuditRecord {
  readonly sequence: number;
  readonly timestampUnixMs: number;
  readonly actorStaffId: string;
  readonly staffRole: string;
  readonly actionCode: string;
  readonly targetScope: string;
  readonly cosignerStaffId: string;
  readonly payloadSha256: string;
  readonly prevHash: string;
  readonly entryHash: string;
}

/**
 * Produces bit-for-bit identical SHA-256 entry hashes to Go corecrypto.ComputeMerkleAuditHash.
 */
export function computeMerkleAuditHash(
  rec: Omit<MerkleAuditRecord, 'entryHash'>,
): string {
  if (
    rec.actorStaffId.includes('|') ||
    rec.staffRole.includes('|') ||
    rec.actionCode.includes('|') ||
    rec.targetScope.includes('|') ||
    rec.cosignerStaffId.includes('|') ||
    rec.payloadSha256.includes('|') ||
    rec.prevHash.includes('|')
  ) {
    throw new Error('Delimiter character "|" is forbidden in Merkle audit fields');
  }
  const canonical = `v1|${rec.sequence}|${rec.timestampUnixMs}|${rec.actorStaffId}|${rec.staffRole}|${rec.actionCode}|${rec.targetScope}|${rec.cosignerStaffId}|${rec.payloadSha256}|${rec.prevHash}`;
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function verifyMerkleAuditChain(chain: readonly MerkleAuditRecord[]): {
  readonly valid: boolean;
  readonly tamperedIndex: number;
} {
  let expectedPrev = GENESIS_AUDIT_HASH;
  for (let idx = 0; idx < chain.length; idx++) {
    const rec = chain[idx];
    if (!rec) return { valid: false, tamperedIndex: idx };
    if (rec.sequence !== idx + 1) return { valid: false, tamperedIndex: idx };
    if (rec.prevHash !== expectedPrev) return { valid: false, tamperedIndex: idx };
    let computed: string;
    try {
      computed = computeMerkleAuditHash(rec);
    } catch {
      return { valid: false, tamperedIndex: idx };
    }
    if (!computed || !constantTimeTokenEqual(computed, rec.entryHash)) {
      return { valid: false, tamperedIndex: idx };
    }
    expectedPrev = rec.entryHash;
  }
  return { valid: true, tamperedIndex: -1 };
}

const ACCREDITED_CANADIAN_CAMPUS_ROOTS = new Set([
  'utoronto.ca',
  'mcgill.ca',
  'ubc.ca',
  'uwaterloo.ca',
  'ualberta.ca',
  'umontreal.ca',
  'queensu.ca',
  'uwo.ca',
  'mcmaster.ca',
  'ucalgary.ca',
  'sfu.ca',
  'yorku.ca',
  'concordia.ca',
  'uottawa.ca',
  'dal.ca',
  'uvic.ca',
  'carleton.ca',
  'ulaval.ca',
  'umanitoba.ca',
  'usask.ca',
]);

const RFC1123_DOMAIN_REGEX =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/**
 * Validates accredited US (.edu) and Canadian university email domains for Campus Ring unlock.
 * Identical logic to Go corecrypto.ValidateNorthAmericanCampusEmail.
 */
export function validateNorthAmericanCampusEmail(email: string): {
  readonly eligible: boolean;
  readonly campusDomain: string | null;
} {
  const trimmed = email.trim().toLowerCase();
  const atIdx = trimmed.lastIndexOf('@');
  if (atIdx <= 0 || atIdx === trimmed.length - 1) {
    return { eligible: false, campusDomain: null };
  }
  const localPart = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  if (!localPart || localPart.includes('@') || !RFC1123_DOMAIN_REGEX.test(domain)) {
    return { eligible: false, campusDomain: null };
  }

  const parts = domain.split('.');
  if (parts.length < 2) {
    return { eligible: false, campusDomain: null };
  }
  const rootDomain = `${parts[parts.length - 2]!}.${parts[parts.length - 1]!}`;

  if (parts[parts.length - 1] === 'edu' && parts[parts.length - 2]!.length >= 2) {
    return { eligible: true, campusDomain: rootDomain };
  }

  if (ACCREDITED_CANADIAN_CAMPUS_ROOTS.has(rootDomain)) {
    return { eligible: true, campusDomain: rootDomain };
  }

  return { eligible: false, campusDomain: null };
}
