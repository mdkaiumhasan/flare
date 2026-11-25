-- =============================================================================
-- FLARE Phase 02 Production Migration (001_phase02_core_governance_privacy.sql)
-- PostgreSQL 17 + PostGIS + pgvector
-- Enforces: Zero Raw GPS, Zero Password Storage, Immutable Merkle Audit Trigger
-- =============================================================================

BEGIN;

-- 1. Core Users (Zero password column, Zero raw GPS column, Zero raw ID document)
CREATE TABLE IF NOT EXISTS core.users (
    user_id UUID PRIMARY KEY,
    display_name VARCHAR(48) NOT NULL,
    home_metro_cell_r5 VARCHAR(40) NOT NULL,
    is_verified_adult BOOLEAN NOT NULL DEFAULT FALSE,
    age_assurance_receipt_hash CHAR(64),
    campus_domain VARCHAR(80),
    trust_aura NUMERIC(5, 2) NOT NULL DEFAULT 65.00 CHECK (trust_aura >= 0 AND trust_aura <= 100),
    resonate_pods_seen INTEGER NOT NULL DEFAULT 0 CHECK (resonate_pods_seen >= 0),
    resonate_cast_count INTEGER NOT NULL DEFAULT 0 CHECK (resonate_cast_count >= 0),
    wrapped_user_master_dek TEXT NOT NULL,
    is_crypto_shredded BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    shredded_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_users_metro_cell ON core.users (home_metro_cell_r5) WHERE is_crypto_shredded = FALSE;
CREATE INDEX IF NOT EXISTS idx_users_campus_domain ON core.users (campus_domain) WHERE campus_domain IS NOT NULL AND is_crypto_shredded = FALSE;

-- 2. WebAuthn FIDO2 Hardware Passkeys (Monotonic sign_count protects against cloned keys)
CREATE TABLE IF NOT EXISTS core.webauthn_passkeys (
    credential_id VARCHAR(256) PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
    public_key_pem TEXT NOT NULL,
    algorithm VARCHAR(24) NOT NULL CHECK (algorithm IN ('Ed25519', 'ES256')),
    sign_count BIGINT NOT NULL DEFAULT 0 CHECK (sign_count >= 0),
    device_label VARCHAR(64) NOT NULL,
    is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_used_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_passkeys_user_id ON core.webauthn_passkeys (user_id) WHERE is_revoked = FALSE;

-- 3. Hardware Binary Attestations (Apple App Attest / Google Play Integrity + Enclave Ban Hammer)
CREATE TABLE IF NOT EXISTS core.device_attestations (
    device_enclave_id VARCHAR(128) PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
    platform VARCHAR(32) NOT NULL CHECK (platform IN ('ios_app_attest', 'android_play_integrity', 'web_attested')),
    enclave_public_key_pem TEXT NOT NULL,
    assertion_counter BIGINT NOT NULL DEFAULT 0,
    is_hardware_banned BOOLEAN NOT NULL DEFAULT FALSE,
    ban_reason VARCHAR(120),
    verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Rotating Refresh Token Families (OAuth 2.1 Reuse Theft Detection)
CREATE TABLE IF NOT EXISTS core.auth_sessions (
    session_id UUID PRIMARY KEY,
    family_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
    device_enclave_id VARCHAR(128) NOT NULL,
    refresh_token_sha256 CHAR(64) NOT NULL UNIQUE,
    is_rotated BOOLEAN NOT NULL DEFAULT FALSE,
    is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_family ON core.auth_sessions (family_id);

-- 5. Accredited North American Campus Memberships (Salted email digest only — zero raw student email list)
CREATE TABLE IF NOT EXISTS core.campus_memberships (
    user_id UUID PRIMARY KEY REFERENCES core.users(user_id) ON DELETE CASCADE,
    campus_domain VARCHAR(80) NOT NULL,
    blinded_email_uniqueness_hash CHAR(64) NOT NULL UNIQUE,
    verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. CCPA (USA) & PIPEDA (Canada) Consent & Crypto-Shredding Receipts
CREATE TABLE IF NOT EXISTS core.privacy_consents (
    consent_id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
    jurisdiction VARCHAR(16) NOT NULL CHECK (jurisdiction IN ('US_CCPA', 'CA_PIPEDA', 'GLOBAL_GDPR')),
    policy_version VARCHAR(24) NOT NULL,
    spatial_fuzzing_acknowledged BOOLEAN NOT NULL DEFAULT TRUE,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS core.crypto_shredding_receipts (
    receipt_id UUID PRIMARY KEY,
    user_id UUID NOT NULL UNIQUE,
    jurisdiction VARCHAR(16) NOT NULL,
    shredded_key_fingerprint CHAR(64) NOT NULL,
    receipt_signature CHAR(64) NOT NULL,
    executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Sovereign Overwatch Staff Principals (Hardware Passkey Mandatory)
CREATE TABLE IF NOT EXISTS governance.staff_principals (
    staff_id VARCHAR(64) PRIMARY KEY,
    handle VARCHAR(64) NOT NULL UNIQUE,
    role INTEGER NOT NULL CHECK (role BETWEEN 1 AND 6),
    passkey_public_key_pem TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Two-Key Nuclear Directives (Strict 5-Minute Dual-Signature Window)
CREATE TABLE IF NOT EXISTS governance.nuclear_directives (
    directive_id UUID PRIMARY KEY,
    action_code VARCHAR(80) NOT NULL,
    target_scope VARCHAR(120) NOT NULL,
    payload_json JSONB NOT NULL,
    payload_sha256 CHAR(64) NOT NULL,
    initiator_staff_id VARCHAR(64) NOT NULL REFERENCES governance.staff_principals(staff_id),
    initiator_role INTEGER NOT NULL,
    initiator_sig TEXT NOT NULL,
    cosigner_staff_id VARCHAR(64) REFERENCES governance.staff_principals(staff_id),
    cosigner_role INTEGER,
    cosigner_sig TEXT,
    status INTEGER NOT NULL CHECK (status IN (1, 2, 3, 4)),
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ,
    CONSTRAINT chk_distinct_two_keys CHECK (cosigner_staff_id IS NULL OR cosigner_staff_id <> initiator_staff_id)
);

-- 9. Tamper-Evident SHA-256 Merkle Audit Ledger (Append-Only Enforced via DB Trigger)
CREATE TABLE IF NOT EXISTS governance.merkle_audit_ledger (
    sequence BIGSERIAL PRIMARY KEY,
    timestamp_unix_ms BIGINT NOT NULL,
    actor_staff_id VARCHAR(64) NOT NULL,
    staff_role VARCHAR(48) NOT NULL,
    action_code VARCHAR(80) NOT NULL,
    target_scope VARCHAR(120) NOT NULL,
    cosigner_staff_id VARCHAR(64) NOT NULL DEFAULT '',
    payload_sha256 CHAR(64) NOT NULL,
    prev_hash CHAR(64) NOT NULL,
    entry_hash CHAR(64) NOT NULL UNIQUE
);

CREATE OR REPLACE FUNCTION governance.prevent_merkle_ledger_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'IMMUTABLE_MERKLE_LEDGER: UPDATE and DELETE operations are strictly prohibited on governance.merkle_audit_ledger';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_immutable_merkle_ledger ON governance.merkle_audit_ledger;
CREATE TRIGGER trg_immutable_merkle_ledger
BEFORE UPDATE OR DELETE ON governance.merkle_audit_ledger
FOR EACH ROW EXECUTE FUNCTION governance.prevent_merkle_ledger_mutation();

COMMIT;
