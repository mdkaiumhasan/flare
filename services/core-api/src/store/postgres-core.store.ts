import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { OrbitTier, type OrbitTierCode } from '@flare/proto';
import {
  GENESIS_AUDIT_HASH,
  computeMerkleAuditHash,
  computeUpdatedTrustAura,
  type MerkleAuditRecord,
} from '@flare/shared';
import type {
  AuthSessionEntity,
  CampusMembershipEntity,
  CoreControlStore,
  CryptoShreddingReceiptEntity,
  DeviceAttestationEntity,
  NuclearDirectiveEntity,
  OidcIdentityEntity,
  OrbitConnectionEntity,
  PasskeyCredentialEntity,
  PodEndgameCommitInput,
  PodEndgameCommitResult,
  PrivacyConsentEntity,
  StaffPrincipalEntity,
  UserEntity,
} from './core-store.interface.js';

export class PostgresCoreStore implements CoreControlStore {
  constructor(private readonly pool: Pool) {}

  async createUser(user: UserEntity): Promise<UserEntity> {
    await this.pool.query(
      `INSERT INTO core.users (
        user_id, display_name, home_metro_cell_r5, is_verified_adult, age_assurance_receipt_hash,
        campus_domain, trust_aura, resonate_pods_seen, resonate_cast_count,
        wrapped_user_master_dek, is_crypto_shredded, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,to_timestamp($12 / 1000.0))`,
      [
        user.userId,
        user.displayName,
        user.homeMetroCellR5,
        user.isVerifiedAdult,
        user.ageAssuranceReceiptHash,
        user.campusDomain,
        user.trustAura,
        user.resonatePodsSeen,
        user.resonateCastCount,
        user.wrappedUserMasterDek,
        user.isCryptoShredded,
        user.createdAtUnixMs,
      ],
    );
    return user;
  }

  async getUserById(userId: string): Promise<UserEntity | null> {
    const res = await this.pool.query(
      `SELECT user_id, display_name, home_metro_cell_r5, is_verified_adult, age_assurance_receipt_hash,
              campus_domain, trust_aura, resonate_pods_seen, resonate_cast_count,
              wrapped_user_master_dek, is_crypto_shredded,
              EXTRACT(EPOCH FROM created_at)*1000 AS created_ms,
              EXTRACT(EPOCH FROM shredded_at)*1000 AS shredded_ms
       FROM core.users WHERE user_id = $1`,
      [userId],
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      userId: String(row.user_id),
      displayName: String(row.display_name),
      homeMetroCellR5: String(row.home_metro_cell_r5),
      isVerifiedAdult: Boolean(row.is_verified_adult),
      ageAssuranceReceiptHash: row.age_assurance_receipt_hash ? String(row.age_assurance_receipt_hash) : null,
      campusDomain: row.campus_domain ? String(row.campus_domain) : null,
      trustAura: Number(row.trust_aura),
      resonatePodsSeen: Number(row.resonate_pods_seen),
      resonateCastCount: Number(row.resonate_cast_count),
      wrappedUserMasterDek: String(row.wrapped_user_master_dek),
      isCryptoShredded: Boolean(row.is_crypto_shredded),
      createdAtUnixMs: Math.round(Number(row.created_ms)),
      shreddedAtUnixMs: row.shredded_ms ? Math.round(Number(row.shredded_ms)) : null,
    };
  }

  async markUserVerifiedAdult(userId: string, receiptHash: string): Promise<UserEntity> {
    const res = await this.pool.query(
      `UPDATE core.users SET is_verified_adult = TRUE, age_assurance_receipt_hash = $2
       WHERE user_id = $1 AND is_crypto_shredded = FALSE
       RETURNING user_id`,
      [userId, receiptHash],
    );
    if (res.rowCount === 0) throw new Error('USER_NOT_FOUND_OR_SHREDDED');
    const updated = await this.getUserById(userId);
    if (!updated) throw new Error('USER_NOT_FOUND_OR_SHREDDED');
    return updated;
  }

  async assignUserCampusDomain(membership: CampusMembershipEntity): Promise<UserEntity> {
    const existingClaim = await this.findCampusByEmailHash(membership.blindedEmailUniquenessHash);
    if (existingClaim && existingClaim.userId !== membership.userId) {
      throw new Error('CAMPUS_EMAIL_ALREADY_CLAIMED');
    }
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const uCheck = await client.query(
        `UPDATE core.users SET campus_domain = $2
         WHERE user_id = $1 AND is_crypto_shredded = FALSE
         RETURNING user_id`,
        [membership.userId, membership.campusDomain],
      );
      if (uCheck.rowCount === 0) {
        throw new Error('USER_NOT_FOUND_OR_SHREDDED');
      }
      await client.query(
        `INSERT INTO core.campus_memberships (user_id, campus_domain, blinded_email_uniqueness_hash, verified_at)
         VALUES ($1, $2, $3, to_timestamp($4 / 1000.0))
         ON CONFLICT (user_id) DO UPDATE SET campus_domain = EXCLUDED.campus_domain,
         blinded_email_uniqueness_hash = EXCLUDED.blinded_email_uniqueness_hash`,
        [
          membership.userId,
          membership.campusDomain,
          membership.blindedEmailUniquenessHash,
          membership.verifiedAtUnixMs,
        ],
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    const updated = await this.getUserById(membership.userId);
    if (!updated) throw new Error('USER_NOT_FOUND_OR_SHREDDED');
    return updated;
  }

  async findCampusByEmailHash(blindedHash: string): Promise<CampusMembershipEntity | null> {
    const res = await this.pool.query(
      `SELECT user_id, campus_domain, blinded_email_uniqueness_hash,
              EXTRACT(EPOCH FROM verified_at)*1000 AS verified_ms
       FROM core.campus_memberships WHERE blinded_email_uniqueness_hash = $1`,
      [blindedHash],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      userId: String(r.user_id),
      campusDomain: String(r.campus_domain),
      blindedEmailUniquenessHash: String(r.blinded_email_uniqueness_hash),
      verifiedAtUnixMs: Math.round(Number(r.verified_ms)),
    };
  }

  async findOidcIdentity(providerSubjectHash: string): Promise<OidcIdentityEntity | null> {
    const res = await this.pool.query(
      `SELECT provider_subject_hash, provider, user_id, EXTRACT(EPOCH FROM linked_at)*1000 AS lnk_ms
       FROM core.oidc_identities WHERE provider_subject_hash = $1`,
      [providerSubjectHash],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      providerSubjectHash: String(r.provider_subject_hash),
      provider: r.provider as 'apple' | 'google',
      userId: String(r.user_id),
      linkedAtUnixMs: Math.round(Number(r.lnk_ms)),
    };
  }

  async linkOidcIdentity(identity: OidcIdentityEntity): Promise<void> {
    await this.pool.query(
      `INSERT INTO core.oidc_identities (provider_subject_hash, provider, user_id, linked_at)
       VALUES ($1,$2,$3,to_timestamp($4 / 1000.0))`,
      [
        identity.providerSubjectHash,
        identity.provider,
        identity.userId,
        identity.linkedAtUnixMs,
      ],
    );
  }

  async savePasskey(cred: PasskeyCredentialEntity): Promise<void> {
    await this.pool.query(
      `INSERT INTO core.webauthn_passkeys
       (credential_id, user_id, public_key_pem, algorithm, sign_count, device_label, is_revoked, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,to_timestamp($8 / 1000.0))`,
      [
        cred.credentialId,
        cred.userId,
        cred.publicKeyPem,
        cred.algorithm,
        cred.signCount,
        cred.deviceLabel,
        cred.isRevoked,
        cred.createdAtUnixMs,
      ],
    );
  }

  async getPasskeyById(credentialId: string): Promise<PasskeyCredentialEntity | null> {
    const res = await this.pool.query(
      `SELECT credential_id, user_id, public_key_pem, algorithm, sign_count, device_label, is_revoked,
              EXTRACT(EPOCH FROM created_at)*1000 AS created_ms,
              EXTRACT(EPOCH FROM last_used_at)*1000 AS used_ms
       FROM core.webauthn_passkeys WHERE credential_id = $1`,
      [credentialId],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      credentialId: String(r.credential_id),
      userId: String(r.user_id),
      publicKeyPem: String(r.public_key_pem),
      algorithm: r.algorithm as PasskeyCredentialEntity['algorithm'],
      signCount: Number(r.sign_count),
      deviceLabel: String(r.device_label),
      isRevoked: Boolean(r.is_revoked),
      createdAtUnixMs: Math.round(Number(r.created_ms)),
      lastUsedAtUnixMs: r.used_ms ? Math.round(Number(r.used_ms)) : null,
    };
  }

  async updatePasskeySignCount(
    credentialId: string,
    nextSignCount: number,
    usedAtUnixMs: number,
  ): Promise<boolean> {
    const res = await this.pool.query(
      `UPDATE core.webauthn_passkeys SET sign_count = $2, last_used_at = to_timestamp($3 / 1000.0)
       WHERE credential_id = $1 AND sign_count < $2
       RETURNING credential_id`,
      [credentialId, nextSignCount, usedAtUnixMs],
    );
    return (res.rowCount ?? 0) > 0;
  }

  async revokeAllUserPasskeys(userId: string): Promise<void> {
    await this.pool.query(`UPDATE core.webauthn_passkeys SET is_revoked = TRUE WHERE user_id = $1`, [
      userId,
    ]);
  }

  async upsertDeviceAttestation(att: DeviceAttestationEntity): Promise<void> {
    const existing = await this.getDeviceAttestation(att.deviceEnclaveId);
    if (existing?.isHardwareBanned) {
      throw new Error('HARDWARE_ENCLAVE_BANNED');
    }
    if (existing?.userId && att.userId && existing.userId !== att.userId) {
      throw new Error('DEVICE_ENCLAVE_ALREADY_BOUND');
    }
    await this.pool.query(
      `INSERT INTO core.device_attestations
       (device_enclave_id, user_id, platform, enclave_public_key_pem, assertion_counter, is_hardware_banned, ban_reason, verified_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,to_timestamp($8 / 1000.0))
       ON CONFLICT (device_enclave_id) DO UPDATE SET
         user_id = COALESCE(core.device_attestations.user_id, EXCLUDED.user_id),
         platform = EXCLUDED.platform,
         enclave_public_key_pem = CASE WHEN core.device_attestations.enclave_public_key_pem = '' THEN EXCLUDED.enclave_public_key_pem ELSE core.device_attestations.enclave_public_key_pem END,
         assertion_counter = EXCLUDED.assertion_counter,
         verified_at = EXCLUDED.verified_at`,
      [
        att.deviceEnclaveId,
        att.userId,
        att.platform,
        att.enclavePublicKeyPem,
        att.assertionCounter,
        att.isHardwareBanned,
        att.banReason,
        att.verifiedAtUnixMs,
      ],
    );
  }

  async getDeviceAttestation(deviceEnclaveId: string): Promise<DeviceAttestationEntity | null> {
    const res = await this.pool.query(
      `SELECT device_enclave_id, user_id, platform, enclave_public_key_pem, assertion_counter,
              is_hardware_banned, ban_reason, EXTRACT(EPOCH FROM verified_at)*1000 AS verified_ms
       FROM core.device_attestations WHERE device_enclave_id = $1`,
      [deviceEnclaveId],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      deviceEnclaveId: String(r.device_enclave_id),
      userId: r.user_id ? String(r.user_id) : null,
      platform: r.platform as DeviceAttestationEntity['platform'],
      enclavePublicKeyPem: String(r.enclave_public_key_pem),
      assertionCounter: Number(r.assertion_counter),
      isHardwareBanned: Boolean(r.is_hardware_banned),
      banReason: r.ban_reason ? String(r.ban_reason) : null,
      verifiedAtUnixMs: Math.round(Number(r.verified_ms)),
    };
  }

  async banHardwareEnclave(deviceEnclaveId: string, reason: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const devRes = await client.query(
        `INSERT INTO core.device_attestations
         (device_enclave_id, user_id, platform, enclave_public_key_pem, assertion_counter, is_hardware_banned, ban_reason)
         VALUES ($1, NULL, 'ios_app_attest', '', 0, TRUE, $2)
         ON CONFLICT (device_enclave_id) DO UPDATE
         SET is_hardware_banned = TRUE, ban_reason = EXCLUDED.ban_reason
         RETURNING user_id`,
        [deviceEnclaveId, reason],
      );
      const boundUserId = devRes.rows[0]?.user_id ? String(devRes.rows[0].user_id) : null;
      await client.query(
        `UPDATE core.auth_sessions SET is_revoked = TRUE
         WHERE device_enclave_id = $1 OR ($2::uuid IS NOT NULL AND user_id = $2::uuid)`,
        [deviceEnclaveId, boundUserId],
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async createSession(session: AuthSessionEntity): Promise<void> {
    await this.pool.query(
      `INSERT INTO core.auth_sessions
       (session_id, family_id, user_id, device_enclave_id, refresh_token_sha256, is_rotated, is_revoked, expires_at, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,to_timestamp($8 / 1000.0),to_timestamp($9 / 1000.0))`,
      [
        session.sessionId,
        session.familyId,
        session.userId,
        session.deviceEnclaveId,
        session.refreshTokenSha256,
        session.isRotated,
        session.isRevoked,
        session.expiresAtUnixMs,
        session.createdAtUnixMs,
      ],
    );
  }

  async getSessionById(sessionId: string): Promise<AuthSessionEntity | null> {
    const res = await this.pool.query(
      `SELECT session_id, family_id, user_id, device_enclave_id, refresh_token_sha256,
              is_rotated, is_revoked,
              EXTRACT(EPOCH FROM expires_at)*1000 AS exp_ms,
              EXTRACT(EPOCH FROM created_at)*1000 AS crt_ms
       FROM core.auth_sessions WHERE session_id = $1`,
      [sessionId],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      sessionId: String(r.session_id),
      familyId: String(r.family_id),
      userId: String(r.user_id),
      deviceEnclaveId: String(r.device_enclave_id),
      refreshTokenSha256: String(r.refresh_token_sha256),
      isRotated: Boolean(r.is_rotated),
      isRevoked: Boolean(r.is_revoked),
      expiresAtUnixMs: Math.round(Number(r.exp_ms)),
      createdAtUnixMs: Math.round(Number(r.crt_ms)),
    };
  }

  async getSessionByRefreshHash(refreshTokenSha256: string): Promise<AuthSessionEntity | null> {
    const res = await this.pool.query(
      `SELECT session_id, family_id, user_id, device_enclave_id, refresh_token_sha256,
              is_rotated, is_revoked,
              EXTRACT(EPOCH FROM expires_at)*1000 AS exp_ms,
              EXTRACT(EPOCH FROM created_at)*1000 AS crt_ms
       FROM core.auth_sessions WHERE refresh_token_sha256 = $1`,
      [refreshTokenSha256],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      sessionId: String(r.session_id),
      familyId: String(r.family_id),
      userId: String(r.user_id),
      deviceEnclaveId: String(r.device_enclave_id),
      refreshTokenSha256: String(r.refresh_token_sha256),
      isRotated: Boolean(r.is_rotated),
      isRevoked: Boolean(r.is_revoked),
      expiresAtUnixMs: Math.round(Number(r.exp_ms)),
      createdAtUnixMs: Math.round(Number(r.crt_ms)),
    };
  }

  async markSessionRotated(sessionId: string): Promise<boolean> {
    const res = await this.pool.query(
      `UPDATE core.auth_sessions
       SET is_rotated = TRUE
       WHERE session_id = $1 AND is_rotated = FALSE AND is_revoked = FALSE
       RETURNING session_id`,
      [sessionId],
    );
    return (res.rowCount ?? 0) > 0;
  }

  async revokeSessionFamily(familyId: string): Promise<readonly string[]> {
    const res = await this.pool.query(
      `UPDATE core.auth_sessions SET is_revoked = TRUE WHERE family_id = $1 RETURNING session_id`,
      [familyId],
    );
    return res.rows.map((r) => String(r.session_id));
  }

  async revokeAllUserSessions(userId: string): Promise<readonly string[]> {
    const res = await this.pool.query(
      `UPDATE core.auth_sessions SET is_revoked = TRUE WHERE user_id = $1 RETURNING session_id`,
      [userId],
    );
    return res.rows.map((r) => String(r.session_id));
  }

  async recordPrivacyConsent(consent: PrivacyConsentEntity): Promise<PrivacyConsentEntity> {
    await this.pool.query(
      `INSERT INTO core.privacy_consents
       (consent_id, user_id, jurisdiction, policy_version, spatial_fuzzing_acknowledged, granted_at)
       VALUES ($1,$2,$3,$4,$5,to_timestamp($6 / 1000.0))`,
      [
        consent.consentId,
        consent.userId,
        consent.jurisdiction,
        consent.policyVersion,
        consent.spatialFuzzingAcknowledged,
        consent.grantedAtUnixMs,
      ],
    );
    return consent;
  }

  async listPrivacyConsents(userId: string): Promise<readonly PrivacyConsentEntity[]> {
    const res = await this.pool.query(
      `SELECT consent_id, user_id, jurisdiction, policy_version, spatial_fuzzing_acknowledged,
              EXTRACT(EPOCH FROM granted_at)*1000 AS granted_ms
       FROM core.privacy_consents WHERE user_id = $1 ORDER BY granted_at ASC`,
      [userId],
    );
    return res.rows.map((r) => ({
      consentId: String(r.consent_id),
      userId: String(r.user_id),
      jurisdiction: r.jurisdiction as PrivacyConsentEntity['jurisdiction'],
      policyVersion: String(r.policy_version),
      spatialFuzzingAcknowledged: Boolean(r.spatial_fuzzing_acknowledged),
      grantedAtUnixMs: Math.round(Number(r.granted_ms)),
    }));
  }

  async executeCryptoShred(
    receipt: CryptoShreddingReceiptEntity,
  ): Promise<CryptoShreddingReceiptEntity> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE core.users
         SET display_name = '[SHREDDED]', campus_domain = NULL, age_assurance_receipt_hash = NULL,
             wrapped_user_master_dek = 'SHREDDED_ZEROED_KEY_00000000000000000000000000000000',
             is_crypto_shredded = TRUE, shredded_at = to_timestamp($2 / 1000.0)
         WHERE user_id = $1`,
        [receipt.userId, receipt.executedAtUnixMs],
      );
      await client.query(`DELETE FROM core.oidc_identities WHERE user_id = $1`, [receipt.userId]);
      await client.query(`DELETE FROM core.campus_memberships WHERE user_id = $1`, [receipt.userId]);
      await client.query(`DELETE FROM core.privacy_consents WHERE user_id = $1`, [receipt.userId]);
      await client.query(
        `DELETE FROM core.orbit_connections WHERE user_a_id = $1 OR user_b_id = $1`,
        [receipt.userId],
      );
      await client.query(`UPDATE core.webauthn_passkeys SET is_revoked = TRUE WHERE user_id = $1`, [
        receipt.userId,
      ]);
      await client.query(`UPDATE core.auth_sessions SET is_revoked = TRUE WHERE user_id = $1`, [
        receipt.userId,
      ]);
      await client.query(
        `INSERT INTO core.crypto_shredding_receipts
         (receipt_id, user_id, jurisdiction, shredded_key_fingerprint, receipt_signature, executed_at)
         VALUES ($1,$2,$3,$4,$5,to_timestamp($6 / 1000.0))`,
        [
          receipt.receiptId,
          receipt.userId,
          receipt.jurisdiction,
          receipt.shreddedKeyFingerprint,
          receipt.receiptSignature,
          receipt.executedAtUnixMs,
        ],
      );
      await client.query('COMMIT');
      return receipt;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async getCryptoShredReceipt(userId: string): Promise<CryptoShreddingReceiptEntity | null> {
    const res = await this.pool.query(
      `SELECT receipt_id, user_id, jurisdiction, shredded_key_fingerprint, receipt_signature,
              EXTRACT(EPOCH FROM executed_at)*1000 AS exec_ms
       FROM core.crypto_shredding_receipts WHERE user_id = $1`,
      [userId],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      receiptId: String(r.receipt_id),
      userId: String(r.user_id),
      jurisdiction: r.jurisdiction as CryptoShreddingReceiptEntity['jurisdiction'],
      shreddedKeyFingerprint: String(r.shredded_key_fingerprint),
      receiptSignature: String(r.receipt_signature),
      executedAtUnixMs: Math.round(Number(r.exec_ms)),
    };
  }

  async countStaffPrincipals(): Promise<number> {
    const res = await this.pool.query(`SELECT COUNT(*)::int AS cnt FROM governance.staff_principals`);
    return Number(res.rows[0]?.cnt ?? 0);
  }

  async upsertStaffPrincipal(staff: StaffPrincipalEntity): Promise<StaffPrincipalEntity> {
    await this.pool.query(
      `INSERT INTO governance.staff_principals (staff_id, handle, role, passkey_public_key_pem, is_active, created_at)
       VALUES ($1,$2,$3,$4,$5,to_timestamp($6 / 1000.0))
       ON CONFLICT (staff_id) DO UPDATE SET role = EXCLUDED.role, passkey_public_key_pem = EXCLUDED.passkey_public_key_pem, is_active = EXCLUDED.is_active`,
      [
        staff.staffId,
        staff.handle,
        staff.role,
        staff.passkeyPublicKeyPem,
        staff.isActive,
        staff.createdAtUnixMs,
      ],
    );
    return staff;
  }

  async getStaffPrincipal(staffId: string): Promise<StaffPrincipalEntity | null> {
    const res = await this.pool.query(
      `SELECT staff_id, handle, role, passkey_public_key_pem, is_active,
              EXTRACT(EPOCH FROM created_at)*1000 AS crt_ms
       FROM governance.staff_principals WHERE staff_id = $1`,
      [staffId],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      staffId: String(r.staff_id),
      handle: String(r.handle),
      role: Number(r.role) as StaffPrincipalEntity['role'],
      passkeyPublicKeyPem: String(r.passkey_public_key_pem),
      isActive: Boolean(r.is_active),
      createdAtUnixMs: Math.round(Number(r.crt_ms)),
    };
  }

  async createNuclearDirective(directive: NuclearDirectiveEntity): Promise<NuclearDirectiveEntity> {
    await this.pool.query(
      `INSERT INTO governance.nuclear_directives
       (directive_id, action_code, target_scope, payload_json, payload_sha256, initiator_staff_id,
        initiator_role, initiator_sig, status, expires_at, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,to_timestamp($10 / 1000.0),to_timestamp($11 / 1000.0))`,
      [
        directive.directiveId,
        directive.actionCode,
        directive.targetScope,
        JSON.stringify(directive.payloadJson),
        directive.payloadSha256,
        directive.initiatorStaffId,
        directive.initiatorRole,
        directive.initiatorSig,
        directive.status,
        directive.expiresAtUnixMs,
        directive.createdAtUnixMs,
      ],
    );
    return directive;
  }

  async getNuclearDirective(directiveId: string): Promise<NuclearDirectiveEntity | null> {
    const res = await this.pool.query(
      `SELECT directive_id, action_code, target_scope, payload_json, payload_sha256,
              initiator_staff_id, initiator_role, initiator_sig, cosigner_staff_id, cosigner_role, cosigner_sig,
              status, EXTRACT(EPOCH FROM expires_at)*1000 AS exp_ms,
              EXTRACT(EPOCH FROM created_at)*1000 AS crt_ms,
              EXTRACT(EPOCH FROM resolved_at)*1000 AS res_ms
       FROM governance.nuclear_directives WHERE directive_id = $1`,
      [directiveId],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      directiveId: String(r.directive_id),
      actionCode: String(r.action_code),
      targetScope: String(r.target_scope),
      payloadJson: r.payload_json as Record<string, unknown>,
      payloadSha256: String(r.payload_sha256),
      initiatorStaffId: String(r.initiator_staff_id),
      initiatorRole: Number(r.initiator_role) as NuclearDirectiveEntity['initiatorRole'],
      initiatorSig: String(r.initiator_sig),
      cosignerStaffId: r.cosigner_staff_id ? String(r.cosigner_staff_id) : null,
      cosignerRole: r.cosigner_role ? (Number(r.cosigner_role) as NuclearDirectiveEntity['initiatorRole']) : null,
      cosignerSig: r.cosigner_sig ? String(r.cosigner_sig) : null,
      status: Number(r.status) as NuclearDirectiveEntity['status'],
      expiresAtUnixMs: Math.round(Number(r.exp_ms)),
      createdAtUnixMs: Math.round(Number(r.crt_ms)),
      resolvedAtUnixMs: r.res_ms ? Math.round(Number(r.res_ms)) : null,
    };
  }

  async finalizeNuclearDirective(params: {
    directiveId: string;
    status: NuclearDirectiveEntity['status'];
    cosignerStaffId?: string;
    cosignerRole?: NuclearDirectiveEntity['initiatorRole'];
    cosignerSig?: string;
    resolvedAtUnixMs: number;
  }): Promise<NuclearDirectiveEntity> {
    const res = await this.pool.query(
      `UPDATE governance.nuclear_directives
       SET status = $2, cosigner_staff_id = COALESCE($3, cosigner_staff_id),
           cosigner_role = COALESCE($4, cosigner_role), cosigner_sig = COALESCE($5, cosigner_sig),
           resolved_at = to_timestamp($6 / 1000.0)
       WHERE directive_id = $1 AND status = 1
       RETURNING directive_id`,
      [
        params.directiveId,
        params.status,
        params.cosignerStaffId ?? null,
        params.cosignerRole ?? null,
        params.cosignerSig ?? null,
        params.resolvedAtUnixMs,
      ],
    );
    if (res.rowCount === 0) {
      throw new Error('DIRECTIVE_ALREADY_RESOLVED');
    }
    const updated = await this.getNuclearDirective(params.directiveId);
    if (!updated) throw new Error('DIRECTIVE_NOT_FOUND');
    return updated;
  }

  async appendMerkleAuditRecord(
    record: Omit<MerkleAuditRecord, 'sequence' | 'prevHash' | 'entryHash'>,
  ): Promise<MerkleAuditRecord> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('LOCK TABLE governance.merkle_audit_ledger IN EXCLUSIVE MODE');
      const lastRes = await client.query(
        `SELECT sequence, entry_hash FROM governance.merkle_audit_ledger ORDER BY sequence DESC LIMIT 1`,
      );
      const prevRow = lastRes.rows[0];
      const sequence = prevRow ? Number(prevRow.sequence) + 1 : 1;
      const prevHash = prevRow ? String(prevRow.entry_hash) : GENESIS_AUDIT_HASH;

      const base = { ...record, sequence, prevHash };
      const entryHash = computeMerkleAuditHash(base);

      await client.query(
        `INSERT INTO governance.merkle_audit_ledger
         (sequence, timestamp_unix_ms, actor_staff_id, staff_role, action_code, target_scope,
          cosigner_staff_id, payload_sha256, prev_hash, entry_hash)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          sequence,
          base.timestampUnixMs,
          base.actorStaffId,
          base.staffRole,
          base.actionCode,
          base.targetScope,
          base.cosignerStaffId,
          base.payloadSha256,
          prevHash,
          entryHash,
        ],
      );
      await client.query('COMMIT');
      return { ...base, entryHash };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async getMerkleAuditChain(): Promise<readonly MerkleAuditRecord[]> {
    const res = await this.pool.query(
      `SELECT sequence, timestamp_unix_ms, actor_staff_id, staff_role, action_code,
              target_scope, cosigner_staff_id, payload_sha256, prev_hash, entry_hash
       FROM governance.merkle_audit_ledger ORDER BY sequence ASC`,
    );
    return res.rows.map((r) => ({
      sequence: Number(r.sequence),
      timestampUnixMs: Number(r.timestamp_unix_ms),
      actorStaffId: String(r.actor_staff_id),
      staffRole: String(r.staff_role),
      actionCode: String(r.action_code),
      targetScope: String(r.target_scope),
      cosignerStaffId: String(r.cosigner_staff_id),
      payloadSha256: String(r.payload_sha256),
      prevHash: String(r.prev_hash),
      entryHash: String(r.entry_hash),
    }));
  }

  async commitPodEndgame(input: PodEndgameCommitInput): Promise<PodEndgameCommitResult> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const idemRes = await client.query(
        `INSERT INTO core.pod_endgame_commits
         (pod_id, is_phantom_mirror_pod, quorum_extended, mutual_spark_count, committed_at)
         VALUES ($1, $2, $3, $4, to_timestamp($5 / 1000.0))
         ON CONFLICT (pod_id) DO NOTHING
         RETURNING pod_id`,
        [
          input.podId,
          input.isPhantomMirrorPod,
          input.quorumExtended,
          input.mutualSparkPairs.length,
          input.committedAtUnixMs,
        ],
      );
      if (idemRes.rowCount === 0) {
        await client.query('COMMIT');
        return {
          podId: input.podId,
          alreadyCommitted: true,
          createdOrUpdatedSparks: [],
          updatedUsers: [],
        };
      }

      const updatedUsers: {
        readonly userId: string;
        readonly nextTrustAura: number;
        readonly routeToMirrorQuarantine: boolean;
      }[] = [];

      // Deduplicate and sort by userId ascending to guarantee 0% AB-BA row-lock deadlocks!
      const seenIds = new Set<string>();
      const sortedDeltas = [...input.participantDeltas]
        .filter((d) => {
          if (!d.userId || seenIds.has(d.userId)) return false;
          seenIds.add(d.userId);
          return true;
        })
        .sort((a, b) => a.userId.localeCompare(b.userId));

      for (const delta of sortedDeltas) {
        const uRes = await client.query(
          `SELECT trust_aura FROM core.users WHERE user_id = $1 AND is_crypto_shredded = FALSE FOR UPDATE`,
          [delta.userId],
        );
        const uRow = uRes.rows[0];
        if (!uRow) continue;
        const auraRes = computeUpdatedTrustAura({
          currentAura: Number(uRow.trust_aura),
          mutualResonatesEarned: input.isPhantomMirrorPod ? 0 : delta.mutualResonatesCount,
          participatedInQuorumLock: input.isPhantomMirrorPod ? false : delta.participatedQuorum,
          verifiedIrlShowUp: false,
          toxicityFlagsTriggered: delta.toxicityFlagsCount,
          irlNoShowFlake: false,
        });
        await client.query(
          `UPDATE core.users
           SET trust_aura = $2,
               resonate_pods_seen = resonate_pods_seen + $3,
               resonate_cast_count = resonate_cast_count + $4
           WHERE user_id = $1`,
          [
            delta.userId,
            auraRes.nextAura,
            Math.max(0, delta.podsParticipatedInc),
            Math.max(0, delta.resonatesCastCount),
          ],
        );
        updatedUsers.push({
          userId: delta.userId,
          nextTrustAura: auraRes.nextAura,
          routeToMirrorQuarantine: auraRes.routeToMirrorQuarantine,
        });
      }

      const createdOrUpdatedSparks: OrbitConnectionEntity[] = [];
      if (!input.isPhantomMirrorPod) {
        for (const pair of input.mutualSparkPairs) {
          if (!pair.userAId || !pair.userBId || pair.userAId === pair.userBId) continue;
          const [uA, uB] =
            pair.userAId < pair.userBId
              ? [pair.userAId, pair.userBId]
              : [pair.userBId, pair.userAId];
          const activeCheck = await client.query(
            `SELECT COUNT(*)::int AS cnt FROM core.users
             WHERE user_id IN ($1, $2) AND is_crypto_shredded = FALSE`,
            [uA, uB],
          );
          if (Number(activeCheck.rows[0]?.cnt ?? 0) !== 2) {
            continue;
          }
          const sparkRes = await client.query(
            `INSERT INTO core.orbit_connections
             (connection_id, user_a_id, user_b_id, orbit_tier, origin_pod_id, mutual_resonate_count, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, 1, to_timestamp($6 / 1000.0), to_timestamp($6 / 1000.0))
             ON CONFLICT (user_a_id, user_b_id) DO UPDATE SET
               mutual_resonate_count = core.orbit_connections.mutual_resonate_count + 1,
               orbit_tier = CASE
                 WHEN core.orbit_connections.orbit_tier = 1 AND core.orbit_connections.mutual_resonate_count + 1 >= 2 THEN 2
                 ELSE core.orbit_connections.orbit_tier
               END,
               updated_at = to_timestamp($6 / 1000.0)
             RETURNING connection_id, user_a_id, user_b_id, orbit_tier, origin_pod_id, mutual_resonate_count,
                       EXTRACT(EPOCH FROM created_at)*1000 AS crt_ms,
                       EXTRACT(EPOCH FROM updated_at)*1000 AS upd_ms`,
            [
              randomUUID(),
              uA,
              uB,
              OrbitTier.ORBIT_TIER_SPARK_PENDING,
              input.podId,
              input.committedAtUnixMs,
            ],
          );
          const sRow = sparkRes.rows[0];
          if (sRow) {
            createdOrUpdatedSparks.push({
              connectionId: String(sRow.connection_id),
              userAId: String(sRow.user_a_id),
              userBId: String(sRow.user_b_id),
              orbitTier: Number(sRow.orbit_tier) as OrbitTierCode,
              originPodId: String(sRow.origin_pod_id),
              mutualResonateCount: Number(sRow.mutual_resonate_count),
              createdAtUnixMs: Math.round(Number(sRow.crt_ms)),
              updatedAtUnixMs: Math.round(Number(sRow.upd_ms)),
            });
          }
        }
      }

      await client.query('COMMIT');
      return {
        podId: input.podId,
        alreadyCommitted: false,
        createdOrUpdatedSparks,
        updatedUsers,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async listUserOrbitConnections(userId: string): Promise<readonly OrbitConnectionEntity[]> {
    const res = await this.pool.query(
      `SELECT connection_id, user_a_id, user_b_id, orbit_tier, origin_pod_id, mutual_resonate_count,
              EXTRACT(EPOCH FROM created_at)*1000 AS crt_ms,
              EXTRACT(EPOCH FROM updated_at)*1000 AS upd_ms
       FROM core.orbit_connections
       WHERE user_a_id = $1 OR user_b_id = $1
       ORDER BY updated_at DESC`,
      [userId],
    );
    return res.rows.map((r) => ({
      connectionId: String(r.connection_id),
      userAId: String(r.user_a_id),
      userBId: String(r.user_b_id),
      orbitTier: Number(r.orbit_tier) as OrbitTierCode,
      originPodId: String(r.origin_pod_id),
      mutualResonateCount: Number(r.mutual_resonate_count),
      createdAtUnixMs: Math.round(Number(r.crt_ms)),
      updatedAtUnixMs: Math.round(Number(r.upd_ms)),
    }));
  }
}
