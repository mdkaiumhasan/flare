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
    rec.cosignerStaffId.includes('|')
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
    const computed = computeMerkleAuditHash(rec);
    if (!constantTimeTokenEqual(computed, rec.entryHash)) {
      return { valid: false, tamperedIndex: idx };
    }
    expectedPrev = rec.entryHash;
  }
  return { valid: true, tamperedIndex: -1 };
}

const ACCREDITED_CANADIAN_CAMPUS_DOMAINS = new Set([
  'utoronto.ca',
  'mail.utoronto.ca',
  'mcgill.ca',
  'mail.mcgill.ca',
  'ubc.ca',
  'student.ubc.ca',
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
]);

/**
 * Validates accredited US (.edu) and Canadian university email domains for Campus Ring unlock.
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
  const domain = trimmed.slice(atIdx + 1);
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) {
    return { eligible: false, campusDomain: null };
  }

  if (domain.endsWith('.edu')) {
    const parts = domain.split('.');
    const rootEdu = parts.slice(-2).join('.');
    return { eligible: true, campusDomain: rootEdu };
  }

  if (ACCREDITED_CANADIAN_CAMPUS_DOMAINS.has(domain)) {
    const parts = domain.split('.');
    const rootCa = parts.slice(-2).join('.');
    return { eligible: true, campusDomain: rootCa };
  }

  return { eligible: false, campusDomain: null };
}
