import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { OrbitTier, type AlibiPersonaCode, type OrbitTierCode } from '@flare/proto';
import {
  DEFAULT_NORTH_AMERICA_SAFE_HAVENS,
  DUNBAR_INNER_ORBIT_MAX,
  DUNBAR_OUTER_ORBIT_MAX,
  GENESIS_AUDIT_HASH,
  computeGoldenSplitBalance,
  computeMerkleAuditHash,
  computeUpdatedTrustAura,
  type MerkleAuditRecord,
  type SafeHavenVenueRecord,
} from '@flare/shared';
import { type FlareValkeyClient, getSharedValkeyClient } from '@flare/shared/valkey';
import type {
  AuthSessionEntity,
  CampusMembershipEntity,
  CampusWaitlistEntity,
  CityShowdownSessionEntity,
  CityShowdownVoteInput,
  ConstellationMemoryEntity,
  CoreControlStore,
  CosmicGlitchEntity,
  CryptoShreddingReceiptEntity,
  DeviceAttestationEntity,
  DistrictShowdownSummary,
  EphemeralPodPassEntity,
  FinOpsPodSummaryEntity,
  FlarePlusSubscriptionEntity,
  GuardianCheckinSessionEntity,
  GuardianSessionStatus,
  InnerOrbitNominationResult,
  NuclearDirectiveEntity,
  OidcIdentityEntity,
  OrbitConnectionEntity,
  PartnerOrgEntity,
  PartnerVenueEntity,
  PasskeyCredentialEntity,
  PodEndgameCommitInput,
  PodEndgameCommitResult,
  PrivacyConsentEntity,
  SafeHavenArrivalResult,
  SponsoredShowdownEntity,
  StaffPrincipalEntity,
  UserEntity,
  VenueCheckinEntity,
} from './core-store.interface.js';

export class PostgresCoreStore implements CoreControlStore {
  private readonly valkey: FlareValkeyClient;

  constructor(private readonly pool: Pool) {
    this.valkey = getSharedValkeyClient();
  }

  private invalidateL2(): void {
    void this.valkey.bumpEpochAndPublish();
  }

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
    const epoch = await this.valkey.getEpoch();
    const l2Key = `flare:core:user:v${epoch}:${userId}`;
    const cached = await this.valkey.getJson<UserEntity>(l2Key);
    if (cached && cached.userId) return cached;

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
    const entity: UserEntity = {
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
    void this.valkey.setJson(l2Key, entity, 120);
    return entity;
  }

  async markUserVerifiedAdult(userId: string, receiptHash: string): Promise<UserEntity> {
    const res = await this.pool.query(
      `UPDATE core.users SET is_verified_adult = TRUE, age_assurance_receipt_hash = $2
       WHERE user_id = $1 AND is_crypto_shredded = FALSE
       RETURNING user_id`,
      [userId, receiptHash],
    );
    if (res.rowCount === 0) throw new Error('USER_NOT_FOUND_OR_SHREDDED');
    this.invalidateL2();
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
      this.invalidateL2();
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
    const epoch = await this.valkey.getEpoch();
    const l2Key = `flare:core:enclave:v${epoch}:${deviceEnclaveId}`;
    const cached = await this.valkey.getJson<DeviceAttestationEntity>(l2Key);
    if (cached && cached.deviceEnclaveId) return cached;

    const res = await this.pool.query(
      `SELECT device_enclave_id, user_id, platform, enclave_public_key_pem, assertion_counter,
              is_hardware_banned, ban_reason, EXTRACT(EPOCH FROM verified_at)*1000 AS verified_ms
       FROM core.device_attestations WHERE device_enclave_id = $1`,
      [deviceEnclaveId],
    );
    const r = res.rows[0];
    if (!r) return null;
    const entity: DeviceAttestationEntity = {
      deviceEnclaveId: String(r.device_enclave_id),
      userId: r.user_id ? String(r.user_id) : null,
      platform: r.platform as DeviceAttestationEntity['platform'],
      enclavePublicKeyPem: String(r.enclave_public_key_pem),
      assertionCounter: Number(r.assertion_counter),
      isHardwareBanned: Boolean(r.is_hardware_banned),
      banReason: r.ban_reason ? String(r.ban_reason) : null,
      verifiedAtUnixMs: Math.round(Number(r.verified_ms)),
    };
    void this.valkey.setJson(l2Key, entity, 120);
    return entity;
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
      this.invalidateL2();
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
    const epoch = await this.valkey.getEpoch();
    const l2Key = `flare:core:sess:v${epoch}:${sessionId}`;
    const cached = await this.valkey.getJson<AuthSessionEntity>(l2Key);
    if (cached && cached.sessionId) return cached;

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
    const entity: AuthSessionEntity = {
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
    void this.valkey.setJson(l2Key, entity, 120);
    return entity;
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
    if ((res.rowCount ?? 0) > 0) this.invalidateL2();
    return (res.rowCount ?? 0) > 0;
  }

  async revokeSessionFamily(familyId: string): Promise<readonly string[]> {
    const res = await this.pool.query(
      `UPDATE core.auth_sessions SET is_revoked = TRUE WHERE family_id = $1 RETURNING session_id`,
      [familyId],
    );
    this.invalidateL2();
    return res.rows.map((r) => String(r.session_id));
  }

  async revokeAllUserSessions(userId: string): Promise<readonly string[]> {
    const res = await this.pool.query(
      `UPDATE core.auth_sessions SET is_revoked = TRUE WHERE user_id = $1 RETURNING session_id`,
      [userId],
    );
    this.invalidateL2();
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
      await client.query(`DELETE FROM core.guardian_checkin_sessions WHERE user_id = $1`, [
        receipt.userId,
      ]);
      await client.query(
        `UPDATE core.guardian_checkin_sessions
         SET guardian_user_ids = array_remove(guardian_user_ids, $1::uuid)
         WHERE $1::uuid = ANY(guardian_user_ids)`,
        [receipt.userId],
      );
      await client.query(
        `DELETE FROM core.safe_haven_irl_arrivals WHERE user_a_id = $1 OR user_b_id = $1`,
        [receipt.userId],
      );
      await client.query(
        `UPDATE core.device_attestations SET user_id = NULL WHERE user_id = $1 AND is_hardware_banned = FALSE`,
        [receipt.userId],
      );
      await client.query(
        `DELETE FROM core.cosmic_glitches WHERE user_a_id = $1 OR user_b_id = $1`,
        [receipt.userId],
      );
      await client.query(`DELETE FROM core.city_showdown_votes WHERE user_id = $1`, [
        receipt.userId,
      ]);
      await client.query(
        `UPDATE core.constellation_memory_vault
         SET is_crypto_shredded = TRUE, shredded_at = to_timestamp($2 / 1000.0),
             encrypted_payload_b64 = '', auth_tag_hex = '', venue_name = NULL
         WHERE (user_id = $1 OR peer_user_id = $1) AND is_crypto_shredded = FALSE`,
        [receipt.userId, receipt.executedAtUnixMs],
      );
      await client.query(`DELETE FROM core.ephemeral_pod_passes WHERE issuer_user_id = $1`, [
        receipt.userId,
      ]);
      await client.query(
        `UPDATE core.ephemeral_pod_passes SET redeemed_by_user_id = NULL WHERE redeemed_by_user_id = $1`,
        [receipt.userId],
      );
      await client.query(`DELETE FROM core.venue_checkins WHERE user_id = $1::text`, [
        receipt.userId,
      ]);
      await client.query(`DELETE FROM core.flare_plus_subscriptions WHERE user_id = $1::text`, [
        receipt.userId,
      ]);
      await client.query(
        `UPDATE core.partner_orgs
         SET billing_email = '[SHREDDED]', stripe_customer_id = NULL, is_verified = FALSE
         WHERE owner_user_id = $1::text`,
        [receipt.userId],
      );
      await client.query(
        `UPDATE core.webauthn_passkeys SET is_revoked = TRUE, device_label = '[SHREDDED]' WHERE user_id = $1`,
        [receipt.userId],
      );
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
      this.invalidateL2();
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
              inner_nominated_by_a, inner_nominated_by_b, verified_irl_meetups,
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
      innerNominatedByA: Boolean(r.inner_nominated_by_a),
      innerNominatedByB: Boolean(r.inner_nominated_by_b),
      verifiedIrlMeetups: Number(r.verified_irl_meetups ?? 0),
      createdAtUnixMs: Math.round(Number(r.crt_ms)),
      updatedAtUnixMs: Math.round(Number(r.upd_ms)),
    }));
  }

  async nominateInnerOrbit(
    callerUserId: string,
    peerUserId: string,
    nowUnixMs: number,
  ): Promise<InnerOrbitNominationResult> {
    if (!callerUserId || !peerUserId || callerUserId === peerUserId) {
      throw new Error('ORBIT_SELF_CONNECTION_FORBIDDEN');
    }
    const [uA, uB] = callerUserId < peerUserId ? [callerUserId, peerUserId] : [peerUserId, callerUserId];
    const callerIsA = callerUserId === uA;
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const connRes = await client.query(
        `SELECT connection_id, orbit_tier, inner_nominated_by_a, inner_nominated_by_b
         FROM core.orbit_connections
         WHERE user_a_id = $1 AND user_b_id = $2
         FOR UPDATE`,
        [uA, uB],
      );
      const row = connRes.rows[0];
      if (!row) throw new Error('ORBIT_CONNECTION_NOT_FOUND');

      const curTier = Number(row.orbit_tier) as OrbitTierCode;
      if (curTier === OrbitTier.ORBIT_TIER_INNER_ORBIT) {
        await client.query('COMMIT');
        return {
          connectionId: String(row.connection_id),
          orbitTier: curTier,
          promotedToInnerOrbit: true,
          awaitingMutualConsent: false,
        };
      }

      const callerInnerRes = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM core.orbit_connections
         WHERE (user_a_id = $1 OR user_b_id = $1) AND orbit_tier = $2`,
        [callerUserId, OrbitTier.ORBIT_TIER_INNER_ORBIT],
      );
      if (Number(callerInnerRes.rows[0]?.cnt ?? 0) >= DUNBAR_INNER_ORBIT_MAX) {
        throw new Error('DUNBAR_INNER_ORBIT_CAP_REACHED');
      }

      const nextNomA = callerIsA ? true : Boolean(row.inner_nominated_by_a);
      const nextNomB = callerIsA ? Boolean(row.inner_nominated_by_b) : true;

      let nextTier: OrbitTierCode = curTier;
      let promoted = false;
      if (nextNomA && nextNomB) {
        const peerInnerRes = await client.query(
          `SELECT COUNT(*)::int AS cnt FROM core.orbit_connections
           WHERE (user_a_id = $1 OR user_b_id = $1) AND orbit_tier = $2`,
          [peerUserId, OrbitTier.ORBIT_TIER_INNER_ORBIT],
        );
        if (Number(peerInnerRes.rows[0]?.cnt ?? 0) < DUNBAR_INNER_ORBIT_MAX) {
          nextTier = OrbitTier.ORBIT_TIER_INNER_ORBIT;
          promoted = true;
        }
      }

      await client.query(
        `UPDATE core.orbit_connections
         SET orbit_tier = $3, inner_nominated_by_a = $4, inner_nominated_by_b = $5,
             updated_at = to_timestamp($6 / 1000.0)
         WHERE user_a_id = $1 AND user_b_id = $2`,
        [uA, uB, nextTier, nextNomA, nextNomB, nowUnixMs],
      );
      await client.query('COMMIT');
      return {
        connectionId: String(row.connection_id),
        orbitTier: nextTier,
        promotedToInnerOrbit: promoted,
        awaitingMutualConsent: !promoted,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async demoteOrRemoveOrbitConnection(
    callerUserId: string,
    peerUserId: string,
    mode: 'DEMOTE_TO_OUTER' | 'REMOVE',
    nowUnixMs: number,
  ): Promise<boolean> {
    if (!callerUserId || !peerUserId || callerUserId === peerUserId) return false;
    const [uA, uB] = callerUserId < peerUserId ? [callerUserId, peerUserId] : [peerUserId, callerUserId];
    if (mode === 'REMOVE') {
      const del = await this.pool.query(
        `DELETE FROM core.orbit_connections WHERE user_a_id = $1 AND user_b_id = $2`,
        [uA, uB],
      );
      return (del.rowCount ?? 0) > 0;
    }
    const outerCnt = await this.pool.query(
      `SELECT COUNT(*)::int AS cnt FROM core.orbit_connections
       WHERE (user_a_id = $1 OR user_b_id = $1) AND orbit_tier = $2`,
      [callerUserId, OrbitTier.ORBIT_TIER_OUTER_ORBIT],
    );
    const nextTier =
      Number(outerCnt.rows[0]?.cnt ?? 0) < DUNBAR_OUTER_ORBIT_MAX
        ? OrbitTier.ORBIT_TIER_OUTER_ORBIT
        : OrbitTier.ORBIT_TIER_SPARK_PENDING;
    const upd = await this.pool.query(
      `UPDATE core.orbit_connections
       SET orbit_tier = $3, inner_nominated_by_a = FALSE, inner_nominated_by_b = FALSE,
           updated_at = to_timestamp($4 / 1000.0)
       WHERE user_a_id = $1 AND user_b_id = $2`,
      [uA, uB, nextTier, nowUnixMs],
    );
    return (upd.rowCount ?? 0) > 0;
  }

  async upsertSafeHavenVenue(venue: SafeHavenVenueRecord): Promise<SafeHavenVenueRecord> {
    await this.pool.query(
      `INSERT INTO spatial.safe_haven_venues
       (venue_id, venue_name, category, metro_code, spatial_cell_id, public_lat, public_lng,
        address_line, discount_percent, perk_summary, open_hour_24, close_hour_24, is_24_hours, staff_verified_safe)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (venue_id) DO UPDATE SET
         venue_name = EXCLUDED.venue_name,
         discount_percent = EXCLUDED.discount_percent,
         perk_summary = EXCLUDED.perk_summary,
         staff_verified_safe = EXCLUDED.staff_verified_safe`,
      [
        venue.venueId,
        venue.venueName,
        venue.category,
        venue.metroCode,
        venue.spatialCellId,
        venue.publicLat,
        venue.publicLng,
        venue.addressLine,
        venue.discountPercent,
        venue.perkSummary,
        venue.openHour24,
        venue.closeHour24,
        venue.is24Hours,
        venue.staffVerifiedSafe,
      ],
    );
    return venue;
  }

  async listSafeHavenVenues(metroCode?: string): Promise<readonly SafeHavenVenueRecord[]> {
    const clean = metroCode?.trim().toLowerCase();
    const res = clean
      ? await this.pool.query(
          `SELECT * FROM spatial.safe_haven_venues WHERE staff_verified_safe = TRUE AND metro_code = $1`,
          [clean],
        )
      : await this.pool.query(`SELECT * FROM spatial.safe_haven_venues WHERE staff_verified_safe = TRUE`);
    if (res.rows.length === 0) {
      return clean
        ? DEFAULT_NORTH_AMERICA_SAFE_HAVENS.filter((v: SafeHavenVenueRecord) => v.metroCode === clean)
        : DEFAULT_NORTH_AMERICA_SAFE_HAVENS;
    }
    return res.rows.map((r: Record<string, unknown>) => ({
      venueId: String(r['venue_id']),
      venueName: String(r['venue_name']),
      category: r['category'] as SafeHavenVenueRecord['category'],
      metroCode: String(r['metro_code']),
      spatialCellId: String(r['spatial_cell_id']),
      publicLat: Number(r['public_lat']),
      publicLng: Number(r['public_lng']),
      addressLine: String(r['address_line']),
      discountPercent: Number(r['discount_percent']),
      perkSummary: String(r['perk_summary']),
      openHour24: Number(r['open_hour_24']),
      closeHour24: Number(r['close_hour_24']),
      is24Hours: Boolean(r['is_24_hours']),
      staffVerifiedSafe: Boolean(r['staff_verified_safe']),
    }));
  }

  async getSafeHavenVenueById(venueId: string): Promise<SafeHavenVenueRecord | null> {
    const res = await this.pool.query(
      `SELECT * FROM spatial.safe_haven_venues WHERE venue_id = $1`,
      [venueId],
    );
    const r = res.rows[0];
    if (!r) {
      return DEFAULT_NORTH_AMERICA_SAFE_HAVENS.find((v: SafeHavenVenueRecord) => v.venueId === venueId) ?? null;
    }
    return {
      venueId: String(r['venue_id']),
      venueName: String(r['venue_name']),
      category: r['category'] as SafeHavenVenueRecord['category'],
      metroCode: String(r['metro_code']),
      spatialCellId: String(r['spatial_cell_id']),
      publicLat: Number(r['public_lat']),
      publicLng: Number(r['public_lng']),
      addressLine: String(r['address_line']),
      discountPercent: Number(r['discount_percent']),
      perkSummary: String(r['perk_summary']),
      openHour24: Number(r['open_hour_24']),
      closeHour24: Number(r['close_hour_24']),
      is24Hours: Boolean(r['is_24_hours']),
      staffVerifiedSafe: Boolean(r['staff_verified_safe']),
    };
  }

  async recordSafeHavenArrival(params: {
    meetupKey: string;
    callerUserId: string;
    peerUserId: string;
    venueId: string;
    nowUnixMs: number;
  }): Promise<SafeHavenArrivalResult> {
    const [uA, uB] =
      params.callerUserId < params.peerUserId
        ? [params.callerUserId, params.peerUserId]
        : [params.peerUserId, params.callerUserId];
    const callerIsA = params.callerUserId === uA;

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const connRes = await client.query(
        `SELECT orbit_tier FROM core.orbit_connections WHERE user_a_id = $1 AND user_b_id = $2 FOR UPDATE`,
        [uA, uB],
      );
      if (connRes.rowCount === 0) throw new Error('ORBIT_CONNECTION_NOT_FOUND');

      await client.query(
        `INSERT INTO core.safe_haven_irl_arrivals (meetup_key, user_a_id, user_b_id, venue_id, user_a_attested_at, user_b_attested_at)
         VALUES ($1, $2, $3, $4,
                 CASE WHEN $5 THEN to_timestamp($6 / 1000.0) ELSE NULL END,
                 CASE WHEN NOT $5 THEN to_timestamp($6 / 1000.0) ELSE NULL END)
         ON CONFLICT (meetup_key) DO UPDATE SET
           user_a_attested_at = COALESCE(core.safe_haven_irl_arrivals.user_a_attested_at, EXCLUDED.user_a_attested_at),
           user_b_attested_at = COALESCE(core.safe_haven_irl_arrivals.user_b_attested_at, EXCLUDED.user_b_attested_at)`,
        [params.meetupKey, uA, uB, params.venueId, callerIsA, params.nowUnixMs],
      );

      const arrRes = await client.query(
        `SELECT user_a_id, user_b_id, venue_id, user_a_attested_at, user_b_attested_at, completed_at
         FROM core.safe_haven_irl_arrivals WHERE meetup_key = $1 FOR UPDATE`,
        [params.meetupKey],
      );
      const arr = arrRes.rows[0];
      if (!arr || String(arr.user_a_id) !== uA || String(arr.user_b_id) !== uB || String(arr.venue_id) !== params.venueId) {
        throw new Error('MEETUP_KEY_CONFLICT');
      }

      const updatedAura: Record<string, number> = {};
      let promoted = false;
      const bothPresent = Boolean(arr.user_a_attested_at) && Boolean(arr.user_b_attested_at);

      if (bothPresent && !arr.completed_at) {
        await client.query(
          `UPDATE core.safe_haven_irl_arrivals SET completed_at = to_timestamp($2 / 1000.0) WHERE meetup_key = $1`,
          [params.meetupKey, params.nowUnixMs],
        );
        const curTier = Number(connRes.rows[0]?.orbit_tier ?? 1) as OrbitTierCode;
        const nextTier = curTier === OrbitTier.ORBIT_TIER_SPARK_PENDING ? OrbitTier.ORBIT_TIER_OUTER_ORBIT : curTier;
        promoted = nextTier !== curTier;

        await client.query(
          `UPDATE core.orbit_connections
           SET orbit_tier = $3, verified_irl_meetups = verified_irl_meetups + 1,
               last_irl_meetup_at = to_timestamp($4 / 1000.0), updated_at = to_timestamp($4 / 1000.0)
           WHERE user_a_id = $1 AND user_b_id = $2`,
          [uA, uB, nextTier, params.nowUnixMs],
        );

        for (const uid of [uA, uB]) {
          const uRes = await client.query(
            `SELECT trust_aura FROM core.users WHERE user_id = $1 AND is_crypto_shredded = FALSE FOR UPDATE`,
            [uid],
          );
          if (uRes.rows[0]) {
            const auraRes = computeUpdatedTrustAura({
              currentAura: Number(uRes.rows[0].trust_aura),
              mutualResonatesEarned: 0,
              participatedInQuorumLock: false,
              verifiedIrlShowUp: true,
              toxicityFlagsTriggered: 0,
              irlNoShowFlake: false,
            });
            await client.query(`UPDATE core.users SET trust_aura = $2 WHERE user_id = $1`, [uid, auraRes.nextAura]);
            updatedAura[uid] = auraRes.nextAura;
          }
        }
      }

      await client.query('COMMIT');
      return {
        meetupKey: params.meetupKey,
        bothArrived: bothPresent,
        promotedToOuterOrbit: promoted,
        updatedTrustAuraByUser: updatedAura,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  private mapGuardianRow(r: Record<string, unknown>): GuardianCheckinSessionEntity {
    const gIds = r['guardian_user_ids'];
    return {
      guardianSessionId: String(r['guardian_session_id']),
      userId: String(r['user_id']),
      safeHavenVenueId: String(r['safe_haven_venue_id']),
      safeHavenVenueName: String(r['safe_haven_venue_name']),
      safeHavenCellId: String(r['safe_haven_cell_id']),
      guardianUserIds: Array.isArray(gIds) ? (gIds as unknown[]).map(String) : [],
      status: String(r['status']) as GuardianSessionStatus,
      checkinIntervalSec: Number(r['checkin_interval_sec']),
      alibiPersona: Number(r['alibi_persona']) as AlibiPersonaCode,
      nextDeadlineUnixMs: Math.round(Number(r['deadline_ms'])),
      createdAtUnixMs: Math.round(Number(r['crt_ms'])),
      lastCheckedInUnixMs: Math.round(Number(r['chk_ms'])),
      resolvedAtUnixMs: r['res_ms'] ? Math.round(Number(r['res_ms'])) : null,
    };
  }

  async createGuardianSession(
    session: GuardianCheckinSessionEntity,
  ): Promise<GuardianCheckinSessionEntity> {
    await this.pool.query(
      `INSERT INTO core.guardian_checkin_sessions
       (guardian_session_id, user_id, safe_haven_venue_id, safe_haven_venue_name, safe_haven_cell_id,
        guardian_user_ids, status, checkin_interval_sec, alibi_persona, next_deadline_at, created_at, last_checked_in_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,to_timestamp($10/1000.0),to_timestamp($11/1000.0),to_timestamp($12/1000.0))`,
      [
        session.guardianSessionId,
        session.userId,
        session.safeHavenVenueId,
        session.safeHavenVenueName,
        session.safeHavenCellId,
        session.guardianUserIds,
        session.status,
        session.checkinIntervalSec,
        session.alibiPersona,
        session.nextDeadlineUnixMs,
        session.createdAtUnixMs,
        session.lastCheckedInUnixMs,
      ],
    );
    return session;
  }

  async getGuardianSession(guardianSessionId: string): Promise<GuardianCheckinSessionEntity | null> {
    const res = await this.pool.query(
      `SELECT guardian_session_id, user_id, safe_haven_venue_id, safe_haven_venue_name, safe_haven_cell_id,
              guardian_user_ids, status, checkin_interval_sec, alibi_persona,
              EXTRACT(EPOCH FROM next_deadline_at)*1000 AS deadline_ms,
              EXTRACT(EPOCH FROM created_at)*1000 AS crt_ms,
              EXTRACT(EPOCH FROM last_checked_in_at)*1000 AS chk_ms,
              EXTRACT(EPOCH FROM resolved_at)*1000 AS res_ms
       FROM core.guardian_checkin_sessions WHERE guardian_session_id = $1`,
      [guardianSessionId],
    );
    return res.rows[0] ? this.mapGuardianRow(res.rows[0]) : null;
  }

  async checkinGuardianSession(
    guardianSessionId: string,
    userId: string,
    nowUnixMs: number,
  ): Promise<GuardianCheckinSessionEntity> {
    const res = await this.pool.query(
      `UPDATE core.guardian_checkin_sessions
       SET last_checked_in_at = to_timestamp($3 / 1000.0),
           next_deadline_at = to_timestamp($3 / 1000.0) + (checkin_interval_sec || ' seconds')::interval
       WHERE guardian_session_id = $1 AND user_id = $2 AND status = 'ARMED'
       RETURNING guardian_session_id`,
      [guardianSessionId, userId, nowUnixMs],
    );
    if (res.rowCount === 0) throw new Error('GUARDIAN_SESSION_NOT_ARMED');
    const updated = await this.getGuardianSession(guardianSessionId);
    if (!updated) throw new Error('GUARDIAN_SESSION_NOT_FOUND');
    return updated;
  }

  async disarmGuardianSession(
    guardianSessionId: string,
    userId: string,
    nowUnixMs: number,
  ): Promise<GuardianCheckinSessionEntity> {
    const res = await this.pool.query(
      `UPDATE core.guardian_checkin_sessions
       SET status = 'DISARMED_SAFE', resolved_at = to_timestamp($3 / 1000.0)
       WHERE guardian_session_id = $1 AND user_id = $2
       RETURNING guardian_session_id`,
      [guardianSessionId, userId, nowUnixMs],
    );
    if (res.rowCount === 0) throw new Error('GUARDIAN_SESSION_NOT_FOUND');
    const updated = await this.getGuardianSession(guardianSessionId);
    if (!updated) throw new Error('GUARDIAN_SESSION_NOT_FOUND');
    return updated;
  }

  async escalateExpiredGuardianSessions(
    nowUnixMs: number,
  ): Promise<readonly GuardianCheckinSessionEntity[]> {
    const res = await this.pool.query(
      `UPDATE core.guardian_checkin_sessions
       SET status = 'ESCALATED_ALERT', resolved_at = to_timestamp($1 / 1000.0)
       WHERE status = 'ARMED' AND next_deadline_at <= to_timestamp($1 / 1000.0)
       RETURNING guardian_session_id, user_id, safe_haven_venue_id, safe_haven_venue_name, safe_haven_cell_id,
                 guardian_user_ids, status, checkin_interval_sec, alibi_persona,
                 EXTRACT(EPOCH FROM next_deadline_at)*1000 AS deadline_ms,
                 EXTRACT(EPOCH FROM created_at)*1000 AS crt_ms,
                 EXTRACT(EPOCH FROM last_checked_in_at)*1000 AS chk_ms,
                 EXTRACT(EPOCH FROM resolved_at)*1000 AS res_ms`,
      [nowUnixMs],
    );
    return res.rows.map((r) => this.mapGuardianRow(r));
  }

  async recordCosmicGlitch(glitch: CosmicGlitchEntity): Promise<CosmicGlitchEntity> {
    const [uA, uB] = glitch.userAId < glitch.userBId ? [glitch.userAId, glitch.userBId] : [glitch.userBId, glitch.userAId];
    await this.pool.query(
      `INSERT INTO core.cosmic_glitches (
        glitch_id, user_a_id, user_b_id, spatial_cell_id, epoch_slot, time_delta_ms, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, to_timestamp($7 / 1000.0))
      ON CONFLICT (user_a_id, user_b_id, epoch_slot) DO NOTHING`,
      [glitch.glitchId, uA, uB, glitch.spatialCellId, glitch.epochSlot, glitch.timeDeltaMs, glitch.createdAtUnixMs],
    );
    return glitch;
  }

  async getCosmicGlitchesForUser(userId: string): Promise<readonly CosmicGlitchEntity[]> {
    const res = await this.pool.query(
      `SELECT glitch_id, user_a_id, user_b_id, spatial_cell_id, epoch_slot, time_delta_ms,
              EXTRACT(EPOCH FROM revealed_at)*1000 AS rev_ms,
              EXTRACT(EPOCH FROM created_at)*1000 AS crt_ms
       FROM core.cosmic_glitches
       WHERE user_a_id = $1 OR user_b_id = $1
       ORDER BY created_at DESC`,
      [userId],
    );
    return res.rows.map((r: Record<string, unknown>) => ({
      glitchId: String(r['glitch_id']),
      userAId: String(r['user_a_id']),
      userBId: String(r['user_b_id']),
      spatialCellId: String(r['spatial_cell_id']),
      epochSlot: Number(r['epoch_slot']),
      timeDeltaMs: Number(r['time_delta_ms']),
      revealedAtUnixMs: r['rev_ms'] != null ? Number(r['rev_ms']) : null,
      createdAtUnixMs: Number(r['crt_ms']),
    }));
  }

  async createCityShowdownSession(session: CityShowdownSessionEntity): Promise<CityShowdownSessionEntity> {
    await this.pool.query(
      `INSERT INTO core.city_showdown_sessions (
        showdown_id, metro_code, prompt_text, choice_a_label, choice_b_label,
        scheduled_at, closes_at, votes_a, votes_b, golden_split_balance, is_active, created_at
      ) VALUES ($1, $2, $3, $4, $5, to_timestamp($6 / 1000.0), to_timestamp($7 / 1000.0), $8, $9, $10, $11, to_timestamp($12 / 1000.0))`,
      [
        session.showdownId,
        session.metroCode,
        session.promptText,
        session.choiceALabel,
        session.choiceBLabel,
        session.scheduledAtUnixMs,
        session.closesAtUnixMs,
        session.votesA,
        session.votesB,
        session.goldenSplitBalance,
        session.isActive,
        session.createdAtUnixMs,
      ],
    );
    return session;
  }

  async getActiveCityShowdown(metroCode: string, nowUnixMs: number): Promise<CityShowdownSessionEntity | null> {
    const res = await this.pool.query(
      `SELECT showdown_id, metro_code, prompt_text, choice_a_label, choice_b_label,
              EXTRACT(EPOCH FROM scheduled_at)*1000 AS sched_ms,
              EXTRACT(EPOCH FROM closes_at)*1000 AS close_ms,
              votes_a, votes_b, golden_split_balance, is_active,
              EXTRACT(EPOCH FROM created_at)*1000 AS crt_ms
       FROM core.city_showdown_sessions
       WHERE LOWER(metro_code) = LOWER($1) AND is_active = TRUE
       ORDER BY scheduled_at DESC
       LIMIT 1`,
      [metroCode.trim()],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      showdownId: String(r['showdown_id']),
      metroCode: String(r['metro_code']),
      promptText: String(r['prompt_text']),
      choiceALabel: String(r['choice_a_label']),
      choiceBLabel: String(r['choice_b_label']),
      scheduledAtUnixMs: Number(r['sched_ms']),
      closesAtUnixMs: Number(r['close_ms']),
      votesA: Number(r['votes_a']),
      votesB: Number(r['votes_b']),
      goldenSplitBalance: Number(r['golden_split_balance']),
      isActive: Boolean(r['is_active']),
      createdAtUnixMs: Number(r['crt_ms']),
    };
  }

  async castCityShowdownVote(input: CityShowdownVoteInput): Promise<{ showdown: CityShowdownSessionEntity; goldenBalanceScore: number }> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const curRes = await client.query(
        `SELECT showdown_id, metro_code, prompt_text, choice_a_label, choice_b_label,
                EXTRACT(EPOCH FROM scheduled_at)*1000 AS sched_ms,
                EXTRACT(EPOCH FROM closes_at)*1000 AS close_ms,
                votes_a, votes_b, is_active,
                EXTRACT(EPOCH FROM created_at)*1000 AS crt_ms
         FROM core.city_showdown_sessions WHERE showdown_id = $1 FOR UPDATE`,
        [input.showdownId],
      );
      const cur = curRes.rows[0];
      if (!cur) throw new Error('SHOWDOWN_NOT_FOUND');

      await client.query(
        `INSERT INTO core.city_showdown_votes (vote_id, showdown_id, user_id, district_id, selected_choice, voted_at)
         VALUES ($1, $2, $3, $4, $5, to_timestamp($6 / 1000.0))`,
        [input.voteId, input.showdownId, input.userId, input.districtId, input.selectedChoice, input.nowUnixMs],
      );

      const nextVotesA = input.selectedChoice === 'A' ? Number(cur['votes_a']) + 1 : Number(cur['votes_a']);
      const nextVotesB = input.selectedChoice === 'B' ? Number(cur['votes_b']) + 1 : Number(cur['votes_b']);
      const balance = computeGoldenSplitBalance(nextVotesA, nextVotesB);

      await client.query(
        `UPDATE core.city_showdown_sessions
         SET votes_a = $2, votes_b = $3, golden_split_balance = $4
         WHERE showdown_id = $1`,
        [input.showdownId, nextVotesA, nextVotesB, balance.goldenBalanceScore],
      );
      await client.query('COMMIT');

      return {
        showdown: {
          showdownId: String(cur['showdown_id']),
          metroCode: String(cur['metro_code']),
          promptText: String(cur['prompt_text']),
          choiceALabel: String(cur['choice_a_label']),
          choiceBLabel: String(cur['choice_b_label']),
          scheduledAtUnixMs: Number(cur['sched_ms']),
          closesAtUnixMs: Number(cur['close_ms']),
          votesA: nextVotesA,
          votesB: nextVotesB,
          goldenSplitBalance: balance.goldenBalanceScore,
          isActive: Boolean(cur['is_active']),
          createdAtUnixMs: Number(cur['crt_ms']),
        },
        goldenBalanceScore: balance.goldenBalanceScore,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async getCityShowdownHeatmap(showdownId: string): Promise<readonly DistrictShowdownSummary[]> {
    const res = await this.pool.query(
      `SELECT district_id,
              COUNT(*) FILTER (WHERE selected_choice = 'A') AS votes_a,
              COUNT(*) FILTER (WHERE selected_choice = 'B') AS votes_b
       FROM core.city_showdown_votes
       WHERE showdown_id = $1
       GROUP BY district_id`,
      [showdownId],
    );
    return res.rows.map((r: Record<string, unknown>) => {
      const vA = Number(r['votes_a']);
      const vB = Number(r['votes_b']);
      const tot = vA + vB;
      return {
        districtId: String(r['district_id']),
        votesA: vA,
        votesB: vB,
        ratioA: tot > 0 ? Math.round((vA / tot) * 1000) / 1000 : 0.5,
      };
    });
  }

  async saveConstellationMemory(memory: ConstellationMemoryEntity): Promise<ConstellationMemoryEntity> {
    await this.pool.query(
      `INSERT INTO core.constellation_memory_vault (
        memory_id, user_id, peer_user_id, memory_kind, venue_name, spatial_cell_id,
        encrypted_payload_b64, kms_key_version, iv_hex, auth_tag_hex, is_crypto_shredded, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, to_timestamp($12 / 1000.0))`,
      [
        memory.memoryId,
        memory.userId,
        memory.peerUserId,
        memory.memoryKind,
        memory.venueName ?? null,
        memory.spatialCellId,
        memory.encryptedPayloadB64,
        memory.kmsKeyVersion,
        memory.ivHex,
        memory.authTagHex,
        memory.isCryptoShredded,
        memory.createdAtUnixMs,
      ],
    );
    return memory;
  }

  async getConstellationMemoriesForUser(userId: string): Promise<readonly ConstellationMemoryEntity[]> {
    const res = await this.pool.query(
      `SELECT memory_id, user_id, peer_user_id, memory_kind, venue_name, spatial_cell_id,
              encrypted_payload_b64, kms_key_version, iv_hex, auth_tag_hex, is_crypto_shredded,
              EXTRACT(EPOCH FROM shredded_at)*1000 AS shred_ms,
              EXTRACT(EPOCH FROM created_at)*1000 AS crt_ms
       FROM core.constellation_memory_vault
       WHERE (user_id = $1 OR peer_user_id = $1) AND is_crypto_shredded = FALSE
       ORDER BY created_at DESC`,
      [userId],
    );
    return res.rows.map((r: Record<string, unknown>) => ({
      memoryId: String(r['memory_id']),
      userId: String(r['user_id']),
      peerUserId: String(r['peer_user_id']),
      memoryKind: r['memory_kind'] as ConstellationMemoryEntity['memoryKind'],
      venueName: r['venue_name'] ? String(r['venue_name']) : null,
      spatialCellId: String(r['spatial_cell_id']),
      encryptedPayloadB64: String(r['encrypted_payload_b64']),
      kmsKeyVersion: String(r['kms_key_version']),
      ivHex: String(r['iv_hex']),
      authTagHex: String(r['auth_tag_hex']),
      isCryptoShredded: Boolean(r['is_crypto_shredded']),
      shreddedAtUnixMs: r['shred_ms'] != null ? Number(r['shred_ms']) : null,
      createdAtUnixMs: Number(r['crt_ms']),
    }));
  }

  async shredConstellationMemories(userId: string, nowUnixMs: number): Promise<number> {
    const res = await this.pool.query(
      `UPDATE core.constellation_memory_vault
       SET is_crypto_shredded = TRUE,
           shredded_at = to_timestamp($2 / 1000.0),
           encrypted_payload_b64 = '',
           auth_tag_hex = ''
       WHERE user_id = $1 AND is_crypto_shredded = FALSE`,
      [userId, nowUnixMs],
    );
    return res.rowCount ?? 0;
  }

  async createEphemeralPodPass(pass: EphemeralPodPassEntity): Promise<EphemeralPodPassEntity> {
    await this.pool.query(
      `INSERT INTO core.ephemeral_pod_passes (
        pass_id, issuer_user_id, target_pod_id, pass_token_hash, is_redeemed, expires_at, created_at
      ) VALUES ($1, $2, $3, $4, $5, to_timestamp($6 / 1000.0), to_timestamp($7 / 1000.0))`,
      [
        pass.passId,
        pass.issuerUserId,
        pass.targetPodId,
        pass.passTokenHash,
        pass.isRedeemed,
        pass.expiresAtUnixMs,
        pass.createdAtUnixMs,
      ],
    );
    return pass;
  }

  async redeemEphemeralPodPass(
    passTokenHash: string,
    redeemerUserId: string,
    nowUnixMs: number,
  ): Promise<{ pass: EphemeralPodPassEntity | null; success: boolean; reason?: string }> {
    const res = await this.pool.query(
      `SELECT pass_id, issuer_user_id, target_pod_id, pass_token_hash, redeemed_by_user_id, is_redeemed,
              EXTRACT(EPOCH FROM expires_at)*1000 AS exp_ms,
              EXTRACT(EPOCH FROM created_at)*1000 AS crt_ms
       FROM core.ephemeral_pod_passes WHERE pass_token_hash = $1`,
      [passTokenHash],
    );
    const r = res.rows[0];
    if (!r) return { pass: null, success: false, reason: 'Pass not found' };

    const entity: EphemeralPodPassEntity = {
      passId: String(r['pass_id']),
      issuerUserId: String(r['issuer_user_id']),
      targetPodId: String(r['target_pod_id']),
      passTokenHash: String(r['pass_token_hash']),
      redeemedByUserId: r['redeemed_by_user_id'] ? String(r['redeemed_by_user_id']) : null,
      isRedeemed: Boolean(r['is_redeemed']),
      expiresAtUnixMs: Number(r['exp_ms']),
      createdAtUnixMs: Number(r['crt_ms']),
    };

    if (entity.isRedeemed) {
      return { pass: entity, success: false, reason: 'Pass has already been redeemed' };
    }
    if (nowUnixMs > entity.expiresAtUnixMs) {
      return { pass: entity, success: false, reason: 'Pass has expired' };
    }

    await this.pool.query(
      `UPDATE core.ephemeral_pod_passes SET is_redeemed = TRUE, redeemed_by_user_id = $2 WHERE pass_token_hash = $1`,
      [passTokenHash, redeemerUserId],
    );

    return {
      pass: { ...entity, isRedeemed: true, redeemedByUserId: redeemerUserId },
      success: true,
    };
  }

  async getCampusWaitlistStatus(campusDomain: string): Promise<CampusWaitlistEntity> {
    const clean = campusDomain.trim().toLowerCase();
    const res = await this.pool.query(
      `SELECT campus_domain, verified_student_count, unlock_threshold, is_unlocked,
              EXTRACT(EPOCH FROM unlocked_at)*1000 AS unl_ms,
              EXTRACT(EPOCH FROM updated_at)*1000 AS upd_ms
       FROM core.campus_waitlist_unlocks WHERE LOWER(campus_domain) = LOWER($1)`,
      [clean],
    );
    const r = res.rows[0];
    if (!r) {
      return {
        campusDomain: clean,
        verifiedStudentCount: 0,
        unlockThreshold: 500,
        isUnlocked: false,
        updatedAtUnixMs: Date.now(),
      };
    }
    return {
      campusDomain: String(r['campus_domain']),
      verifiedStudentCount: Number(r['verified_student_count']),
      unlockThreshold: Number(r['unlock_threshold']),
      isUnlocked: Boolean(r['is_unlocked']),
      unlockedAtUnixMs: r['unl_ms'] != null ? Number(r['unl_ms']) : null,
      updatedAtUnixMs: Number(r['upd_ms']),
    };
  }

  async incrementCampusWaitlist(campusDomain: string, unlockThreshold = 500): Promise<CampusWaitlistEntity> {
    const clean = campusDomain.trim().toLowerCase();
    const threshold = unlockThreshold || 500;
    const res = await this.pool.query(
      `INSERT INTO core.campus_waitlist_unlocks (campus_domain, verified_student_count, unlock_threshold, is_unlocked, updated_at)
       VALUES ($1, 1, $2, (1 >= $2), NOW())
       ON CONFLICT (campus_domain) DO UPDATE
       SET verified_student_count = core.campus_waitlist_unlocks.verified_student_count + 1,
           is_unlocked = (core.campus_waitlist_unlocks.verified_student_count + 1 >= core.campus_waitlist_unlocks.unlock_threshold),
           unlocked_at = CASE WHEN core.campus_waitlist_unlocks.is_unlocked = FALSE AND (core.campus_waitlist_unlocks.verified_student_count + 1 >= core.campus_waitlist_unlocks.unlock_threshold) THEN NOW() ELSE core.campus_waitlist_unlocks.unlocked_at END,
           updated_at = NOW()
       RETURNING campus_domain, verified_student_count, unlock_threshold, is_unlocked,
                 EXTRACT(EPOCH FROM unlocked_at)*1000 AS unl_ms,
                 EXTRACT(EPOCH FROM updated_at)*1000 AS upd_ms`,
      [clean, threshold],
    );
    const r = res.rows[0];
    if (!r) {
      throw new Error(`Failed to increment campus waitlist for domain ${clean}`);
    }
    return {
      campusDomain: String(r['campus_domain']),
      verifiedStudentCount: Number(r['verified_student_count']),
      unlockThreshold: Number(r['unlock_threshold']),
      isUnlocked: Boolean(r['is_unlocked']),
      unlockedAtUnixMs: r['unl_ms'] != null ? Number(r['unl_ms']) : null,
      updatedAtUnixMs: Number(r['upd_ms']),
    };
  }

  // ── Phase 09: B2B Partner Venue Exchange, FLARE+ Subscriptions & FinOps ──

  async createPartnerOrg(org: PartnerOrgEntity): Promise<PartnerOrgEntity> {
    await this.pool.query(
      `INSERT INTO core.partner_orgs (org_id, owner_user_id, org_name, billing_email, stripe_customer_id, is_verified, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,to_timestamp($7/1000.0))`,
      [org.orgId, org.ownerUserId, org.orgName, org.billingEmail, org.stripeCustomerId, org.isVerified, org.createdAtUnixMs],
    );
    return org;
  }

  async getPartnerOrg(orgId: string): Promise<PartnerOrgEntity | null> {
    const res = await this.pool.query(
      `SELECT org_id, owner_user_id, org_name, billing_email, stripe_customer_id, is_verified,
              EXTRACT(EPOCH FROM created_at)*1000 AS created_ms
       FROM core.partner_orgs WHERE org_id=$1`, [orgId]);
    const r = res.rows[0];
    if (!r) return null;
    return {
      orgId: String(r['org_id']),
      ownerUserId: String(r['owner_user_id']),
      orgName: String(r['org_name']),
      billingEmail: String(r['billing_email']),
      stripeCustomerId: r['stripe_customer_id'] ? String(r['stripe_customer_id']) : null,
      isVerified: Boolean(r['is_verified']),
      createdAtUnixMs: Number(r['created_ms']),
    };
  }

  async createPartnerVenue(venue: PartnerVenueEntity): Promise<PartnerVenueEntity> {
    await this.pool.query(
      `INSERT INTO core.partner_venues (venue_id, org_id, venue_name, metro_code, spatial_cell_id, lat, lng, category, cpa_bid_cents, daily_budget_cents, daily_spent_cents, budget_reset_date, is_active, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,to_timestamp($14/1000.0))`,
      [venue.venueId, venue.orgId, venue.venueName, venue.metroCode, venue.spatialCellId, venue.lat, venue.lng, venue.category, venue.cpaBidCents, venue.dailyBudgetCents, venue.dailySpentCents, venue.budgetResetDate, venue.isActive, venue.createdAtUnixMs],
    );
    return venue;
  }

  async getPartnerVenue(venueId: string): Promise<PartnerVenueEntity | null> {
    const res = await this.pool.query(
      `SELECT venue_id, org_id, venue_name, metro_code, spatial_cell_id, lat, lng, category, cpa_bid_cents, daily_budget_cents, daily_spent_cents, budget_reset_date::TEXT, is_active,
              EXTRACT(EPOCH FROM created_at)*1000 AS created_ms
       FROM core.partner_venues WHERE venue_id=$1`, [venueId]);
    const r = res.rows[0];
    if (!r) return null;
    return this.mapVenueRow(r);
  }

  async listPartnerVenuesByMetro(metroCode: string): Promise<readonly PartnerVenueEntity[]> {
    const res = await this.pool.query(
      `SELECT venue_id, org_id, venue_name, metro_code, spatial_cell_id, lat, lng, category, cpa_bid_cents, daily_budget_cents, daily_spent_cents, budget_reset_date::TEXT, is_active,
              EXTRACT(EPOCH FROM created_at)*1000 AS created_ms
       FROM core.partner_venues WHERE metro_code=$1 AND is_active=TRUE`, [metroCode]);
    return res.rows.map(r => this.mapVenueRow(r));
  }

  async updateVenueCpaBid(venueId: string, bidCents: number): Promise<PartnerVenueEntity> {
    const res = await this.pool.query(
      `UPDATE core.partner_venues SET cpa_bid_cents=$2 WHERE venue_id=$1
       RETURNING venue_id, org_id, venue_name, metro_code, spatial_cell_id, lat, lng, category, cpa_bid_cents, daily_budget_cents, daily_spent_cents, budget_reset_date::TEXT, is_active, EXTRACT(EPOCH FROM created_at)*1000 AS created_ms`,
      [venueId, bidCents]);
    const r = res.rows[0];
    if (!r) throw new Error(`VENUE_NOT_FOUND:${venueId}`);
    return this.mapVenueRow(r);
  }

  async chargeVenueCpa(venueId: string, amountCents: number): Promise<PartnerVenueEntity> {
    const res = await this.pool.query(
      `UPDATE core.partner_venues SET daily_spent_cents = CASE WHEN budget_reset_date = CURRENT_DATE THEN daily_spent_cents + $2 ELSE $2 END, budget_reset_date = CURRENT_DATE WHERE venue_id=$1
       RETURNING venue_id, org_id, venue_name, metro_code, spatial_cell_id, lat, lng, category, cpa_bid_cents, daily_budget_cents, daily_spent_cents, budget_reset_date::TEXT, is_active, EXTRACT(EPOCH FROM created_at)*1000 AS created_ms`,
      [venueId, amountCents]);
    const r = res.rows[0];
    if (!r) throw new Error(`VENUE_NOT_FOUND:${venueId}`);
    return this.mapVenueRow(r);
  }

  private mapVenueRow(r: Record<string, unknown>): PartnerVenueEntity {
    return {
      venueId: String(r['venue_id']),
      orgId: String(r['org_id']),
      venueName: String(r['venue_name']),
      metroCode: String(r['metro_code']),
      spatialCellId: String(r['spatial_cell_id']),
      lat: Number(r['lat']),
      lng: Number(r['lng']),
      category: String(r['category']),
      cpaBidCents: Number(r['cpa_bid_cents']),
      dailyBudgetCents: Number(r['daily_budget_cents']),
      dailySpentCents: Number(r['daily_spent_cents']),
      budgetResetDate: String(r['budget_reset_date']),
      isActive: Boolean(r['is_active']),
      createdAtUnixMs: Number(r['created_ms']),
    };
  }

  async recordVenueCheckin(checkin: VenueCheckinEntity): Promise<VenueCheckinEntity> {
    await this.pool.query(
      `INSERT INTO core.venue_checkins (checkin_id, venue_id, user_id, pod_id, checkin_method, user_attested_at, venue_attested_at, is_dual_attested, cpa_charged_cents, fraud_flags, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,to_timestamp($11/1000.0))`,
      [checkin.checkinId, checkin.venueId, checkin.userId, checkin.podId, checkin.checkinMethod, checkin.userAttestedAtUnixMs, checkin.venueAttestedAtUnixMs, checkin.isDualAttested, checkin.cpaChargedCents, checkin.fraudFlags, checkin.createdAtUnixMs],
    );
    return checkin;
  }

  async attestVenueCheckin(
    checkinId: string,
    params: {
      venueAttestedAtUnixMs: number;
      isDualAttested: boolean;
      cpaChargedCents: number;
      fraudFlags: readonly string[];
    },
  ): Promise<VenueCheckinEntity> {
    const res = await this.pool.query(
      `UPDATE core.venue_checkins
       SET venue_attested_at=$2, is_dual_attested=$3, cpa_charged_cents=$4, fraud_flags=$5
       WHERE checkin_id=$1
       RETURNING checkin_id, venue_id, user_id, pod_id, checkin_method, user_attested_at, venue_attested_at, is_dual_attested, cpa_charged_cents, fraud_flags, EXTRACT(EPOCH FROM created_at)*1000 AS created_ms`,
      [checkinId, params.venueAttestedAtUnixMs, params.isDualAttested, params.cpaChargedCents, params.fraudFlags]);
    const r = res.rows[0];
    if (!r) throw new Error(`CHECKIN_NOT_FOUND:${checkinId}`);
    return this.mapCheckinRow(r);
  }

  async getVenueCheckin(checkinId: string): Promise<VenueCheckinEntity | null> {
    const res = await this.pool.query(
      `SELECT checkin_id, venue_id, user_id, pod_id, checkin_method, user_attested_at, venue_attested_at, is_dual_attested, cpa_charged_cents, fraud_flags, EXTRACT(EPOCH FROM created_at)*1000 AS created_ms
       FROM core.venue_checkins WHERE checkin_id=$1`, [checkinId]);
    const r = res.rows[0];
    if (!r) return null;
    return this.mapCheckinRow(r);
  }

  async listVenueCheckins(venueId: string, limit = 50): Promise<readonly VenueCheckinEntity[]> {
    const res = await this.pool.query(
      `SELECT checkin_id, venue_id, user_id, pod_id, checkin_method, user_attested_at, venue_attested_at, is_dual_attested, cpa_charged_cents, fraud_flags, EXTRACT(EPOCH FROM created_at)*1000 AS created_ms
       FROM core.venue_checkins WHERE venue_id=$1 ORDER BY created_at DESC LIMIT $2`, [venueId, limit]);
    return res.rows.map(r => this.mapCheckinRow(r));
  }

  private mapCheckinRow(r: Record<string, unknown>): VenueCheckinEntity {
    return {
      checkinId: String(r['checkin_id']),
      venueId: String(r['venue_id']),
      userId: String(r['user_id']),
      podId: r['pod_id'] ? String(r['pod_id']) : null,
      checkinMethod: String(r['checkin_method']) as 'QR' | 'NFC',
      userAttestedAtUnixMs: Number(r['user_attested_at']),
      venueAttestedAtUnixMs: r['venue_attested_at'] != null ? Number(r['venue_attested_at']) : null,
      isDualAttested: Boolean(r['is_dual_attested']),
      cpaChargedCents: Number(r['cpa_charged_cents']),
      fraudFlags: Array.isArray(r['fraud_flags']) ? (r['fraud_flags'] as string[]) : [],
      createdAtUnixMs: Number(r['created_ms']),
    };
  }

  async claimBillingWebhookEvent(eventId: string, eventType: string, nowUnixMs: number): Promise<boolean> {
    const res = await this.pool.query(
      `INSERT INTO core.billing_webhook_events (event_id, event_type, processed_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (event_id) DO NOTHING
       RETURNING event_id`,
      [eventId, eventType, nowUnixMs],
    );
    return (res.rowCount ?? 0) > 0;
  }

  async upsertSubscription(sub: FlarePlusSubscriptionEntity): Promise<FlarePlusSubscriptionEntity> {
    await this.pool.query(
      `INSERT INTO core.flare_plus_subscriptions (sub_id, user_id, tier, stripe_sub_id, revcat_entitlement_id, started_at, expires_at, is_active, cancelled_at, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,to_timestamp($10/1000.0))
       ON CONFLICT (user_id) DO UPDATE SET tier=$3, stripe_sub_id=$4, revcat_entitlement_id=$5, started_at=$6, expires_at=$7, is_active=$8, cancelled_at=$9`,
      [sub.subId, sub.userId, sub.tier, sub.stripeSubId, sub.revcatEntitlementId, sub.startedAtUnixMs, sub.expiresAtUnixMs, sub.isActive, sub.cancelledAtUnixMs, sub.createdAtUnixMs],
    );
    return sub;
  }

  async getSubscriptionByUser(userId: string): Promise<FlarePlusSubscriptionEntity | null> {
    const res = await this.pool.query(
      `SELECT sub_id, user_id, tier, stripe_sub_id, revcat_entitlement_id, started_at, expires_at, is_active, cancelled_at, EXTRACT(EPOCH FROM created_at)*1000 AS created_ms
       FROM core.flare_plus_subscriptions WHERE user_id=$1`, [userId]);
    const r = res.rows[0];
    if (!r) return null;
    return this.mapSubRow(r);
  }

  async cancelSubscription(userId: string, cancelledAtUnixMs: number): Promise<FlarePlusSubscriptionEntity> {
    const res = await this.pool.query(
      `UPDATE core.flare_plus_subscriptions SET is_active=FALSE, cancelled_at=$2 WHERE user_id=$1
       RETURNING sub_id, user_id, tier, stripe_sub_id, revcat_entitlement_id, started_at, expires_at, is_active, cancelled_at, EXTRACT(EPOCH FROM created_at)*1000 AS created_ms`,
      [userId, cancelledAtUnixMs]);
    const r = res.rows[0];
    if (!r) throw new Error(`SUBSCRIPTION_NOT_FOUND:${userId}`);
    return this.mapSubRow(r);
  }

  private mapSubRow(r: Record<string, unknown>): FlarePlusSubscriptionEntity {
    return {
      subId: String(r['sub_id']),
      userId: String(r['user_id']),
      tier: String(r['tier']) as 'FREE' | 'PLUS',
      stripeSubId: r['stripe_sub_id'] ? String(r['stripe_sub_id']) : null,
      revcatEntitlementId: r['revcat_entitlement_id'] ? String(r['revcat_entitlement_id']) : null,
      startedAtUnixMs: Number(r['started_at']),
      expiresAtUnixMs: r['expires_at'] != null ? Number(r['expires_at']) : null,
      isActive: Boolean(r['is_active']),
      cancelledAtUnixMs: r['cancelled_at'] != null ? Number(r['cancelled_at']) : null,
      createdAtUnixMs: Number(r['created_ms']),
    };
  }

  async createSponsoredShowdown(campaign: SponsoredShowdownEntity): Promise<SponsoredShowdownEntity> {
    await this.pool.query(
      `INSERT INTO core.sponsored_showdowns (campaign_id, showdown_id, sponsor_org_id, sponsor_branding, cpa_per_vote_cents, total_budget_cents, spent_cents, is_active, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,to_timestamp($9/1000.0))`,
      [campaign.campaignId, campaign.showdownId, campaign.sponsorOrgId, campaign.sponsorBranding, campaign.cpaPerVoteCents, campaign.totalBudgetCents, campaign.spentCents, campaign.isActive, campaign.createdAtUnixMs],
    );
    return campaign;
  }

  async getSponsoredShowdown(campaignId: string): Promise<SponsoredShowdownEntity | null> {
    const res = await this.pool.query(
      `SELECT campaign_id, showdown_id, sponsor_org_id, sponsor_branding, cpa_per_vote_cents, total_budget_cents, spent_cents, is_active, EXTRACT(EPOCH FROM created_at)*1000 AS created_ms
       FROM core.sponsored_showdowns WHERE campaign_id=$1`, [campaignId]);
    const r = res.rows[0];
    if (!r) return null;
    return this.mapSponsoredRow(r);
  }

  async chargeSponsoredShowdownVote(campaignId: string): Promise<SponsoredShowdownEntity> {
    const res = await this.pool.query(
      `UPDATE core.sponsored_showdowns SET spent_cents = spent_cents + cpa_per_vote_cents, is_active = (spent_cents + cpa_per_vote_cents < total_budget_cents) WHERE campaign_id=$1 AND is_active=TRUE
       RETURNING campaign_id, showdown_id, sponsor_org_id, sponsor_branding, cpa_per_vote_cents, total_budget_cents, spent_cents, is_active, EXTRACT(EPOCH FROM created_at)*1000 AS created_ms`,
      [campaignId]);
    const r = res.rows[0];
    if (!r) throw new Error(`CAMPAIGN_NOT_FOUND_OR_INACTIVE:${campaignId}`);
    return this.mapSponsoredRow(r);
  }

  private mapSponsoredRow(r: Record<string, unknown>): SponsoredShowdownEntity {
    return {
      campaignId: String(r['campaign_id']),
      showdownId: String(r['showdown_id']),
      sponsorOrgId: String(r['sponsor_org_id']),
      sponsorBranding: String(r['sponsor_branding']),
      cpaPerVoteCents: Number(r['cpa_per_vote_cents']),
      totalBudgetCents: Number(r['total_budget_cents']),
      spentCents: Number(r['spent_cents']),
      isActive: Boolean(r['is_active']),
      createdAtUnixMs: Number(r['created_ms']),
    };
  }

  async upsertFinOpsPodSummary(summary: FinOpsPodSummaryEntity): Promise<FinOpsPodSummaryEntity> {
    await this.pool.query(
      `INSERT INTO core.finops_pod_summary (pod_id, metro_code, total_revenue_cents, total_cost_cents, net_margin_cents, cpa_checkin_revenue, flare_plus_revenue, showdown_revenue, compute_cost, livekit_cost, ai_inference_cost, recorded_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,to_timestamp($12/1000.0))
       ON CONFLICT (pod_id) DO UPDATE SET total_revenue_cents=$3, total_cost_cents=$4, net_margin_cents=$5, cpa_checkin_revenue=$6, flare_plus_revenue=$7, showdown_revenue=$8, compute_cost=$9, livekit_cost=$10, ai_inference_cost=$11, recorded_at=to_timestamp($12/1000.0)`,
      [summary.podId, summary.metroCode, summary.totalRevenueCents, summary.totalCostCents, summary.netMarginCents, summary.cpaCheckinRevenue, summary.flarePlusRevenue, summary.showdownRevenue, summary.computeCost, summary.livekitCost, summary.aiInferenceCost, summary.recordedAtUnixMs],
    );
    return summary;
  }

  async getFinOpsPodSummary(podId: string): Promise<FinOpsPodSummaryEntity | null> {
    const res = await this.pool.query(
      `SELECT pod_id, metro_code, total_revenue_cents, total_cost_cents, net_margin_cents, cpa_checkin_revenue, flare_plus_revenue, showdown_revenue, compute_cost, livekit_cost, ai_inference_cost, EXTRACT(EPOCH FROM recorded_at)*1000 AS rec_ms
       FROM core.finops_pod_summary WHERE pod_id=$1`, [podId]);
    const r = res.rows[0];
    if (!r) return null;
    return this.mapFinOpsRow(r);
  }

  async listFinOpsSnapshots(metroCode: string, limit = 50): Promise<readonly FinOpsPodSummaryEntity[]> {
    const res = await this.pool.query(
      `SELECT pod_id, metro_code, total_revenue_cents, total_cost_cents, net_margin_cents, cpa_checkin_revenue, flare_plus_revenue, showdown_revenue, compute_cost, livekit_cost, ai_inference_cost, EXTRACT(EPOCH FROM recorded_at)*1000 AS rec_ms
       FROM core.finops_pod_summary WHERE metro_code=$1 ORDER BY recorded_at DESC LIMIT $2`, [metroCode, limit]);
    return res.rows.map(r => this.mapFinOpsRow(r));
  }

  private mapFinOpsRow(r: Record<string, unknown>): FinOpsPodSummaryEntity {
    return {
      podId: String(r['pod_id']),
      metroCode: String(r['metro_code']),
      totalRevenueCents: Number(r['total_revenue_cents']),
      totalCostCents: Number(r['total_cost_cents']),
      netMarginCents: Number(r['net_margin_cents']),
      cpaCheckinRevenue: Number(r['cpa_checkin_revenue']),
      flarePlusRevenue: Number(r['flare_plus_revenue']),
      showdownRevenue: Number(r['showdown_revenue']),
      computeCost: Number(r['compute_cost']),
      livekitCost: Number(r['livekit_cost']),
      aiInferenceCost: Number(r['ai_inference_cost']),
      recordedAtUnixMs: Number(r['rec_ms']),
    };
  }
}
