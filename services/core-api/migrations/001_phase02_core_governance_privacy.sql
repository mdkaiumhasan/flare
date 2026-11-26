-- =============================================================================
-- FLARE Phase 02 Production Migration (001_phase02_core_governance_privacy.sql)
-- PostgreSQL 17 + PostGIS + pgvector (Subatomic Hardened Edition)
-- Enforces: Zero Raw GPS, Zero Password Storage, Declarative Partitioning,
--           Preemptive Hardware Enclave Banning & Immutable Merkle Trigger
-- =============================================================================

BEGIN;

-- 1. Core Users (Zero password column, Zero raw GPS column, Zero raw ID document)
CREATE TABLE IF NOT EXISTS core.users (
    user_id UUID PRIMARY KEY,
    display_name VARCHAR(48) NOT NULL,
    home_metro_cell_r5 VARCHAR(40) NOT NULL,
    is_verified_adult BOOLEAN NOT NULL DEFAULT FALSE,
    age_assurance_receipt_hash VARCHAR(64),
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

-- 2. Blinded OIDC Identities (Maps Apple/Google subject hash -> user_id without duplicate account bug)
CREATE TABLE IF NOT EXISTS core.oidc_identities (
    provider_subject_hash VARCHAR(64) PRIMARY KEY,
    provider VARCHAR(16) NOT NULL CHECK (provider IN ('apple', 'google')),
    user_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
    linked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_oidc_user_id ON core.oidc_identities (user_id);

-- 3. WebAuthn FIDO2 Hardware Passkeys (Monotonic sign_count protects against cloned keys)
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

-- 4. Hardware Binary Attestations (user_id nullable to support preemptive Enclave Ban Hammer!)
CREATE TABLE IF NOT EXISTS core.device_attestations (
    device_enclave_id VARCHAR(128) PRIMARY KEY,
    user_id UUID REFERENCES core.users(user_id) ON DELETE SET NULL,
    platform VARCHAR(32) NOT NULL CHECK (platform IN ('ios_app_attest', 'android_play_integrity', 'web_attested')),
    enclave_public_key_pem TEXT NOT NULL DEFAULT '',
    assertion_counter BIGINT NOT NULL DEFAULT 0,
    is_hardware_banned BOOLEAN NOT NULL DEFAULT FALSE,
    ban_reason VARCHAR(120),
    verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Rotating Refresh Token Families (Hash-Partitioned by family_id for high-concurrency session scale)
CREATE TABLE IF NOT EXISTS core.auth_sessions (
    session_id UUID NOT NULL,
    family_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
    device_enclave_id VARCHAR(128) NOT NULL,
    refresh_token_sha256 VARCHAR(64) NOT NULL,
    is_rotated BOOLEAN NOT NULL DEFAULT FALSE,
    is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (family_id, session_id),
    UNIQUE (family_id, refresh_token_sha256)
) PARTITION BY HASH (family_id);

CREATE TABLE IF NOT EXISTS core.auth_sessions_p0 PARTITION OF core.auth_sessions FOR VALUES WITH (MODULUS 4, REMAINDER 0);
CREATE TABLE IF NOT EXISTS core.auth_sessions_p1 PARTITION OF core.auth_sessions FOR VALUES WITH (MODULUS 4, REMAINDER 1);
CREATE TABLE IF NOT EXISTS core.auth_sessions_p2 PARTITION OF core.auth_sessions FOR VALUES WITH (MODULUS 4, REMAINDER 2);
CREATE TABLE IF NOT EXISTS core.auth_sessions_p3 PARTITION OF core.auth_sessions FOR VALUES WITH (MODULUS 4, REMAINDER 3);

CREATE INDEX IF NOT EXISTS idx_sessions_id_lookup ON core.auth_sessions (session_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON core.auth_sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_refresh_lookup ON core.auth_sessions (refresh_token_sha256);
CREATE INDEX IF NOT EXISTS idx_sessions_enclave_lookup ON core.auth_sessions (device_enclave_id);

-- 6. Accredited North American Campus Memberships (Salted email digest only)
CREATE TABLE IF NOT EXISTS core.campus_memberships (
    user_id UUID PRIMARY KEY REFERENCES core.users(user_id) ON DELETE CASCADE,
    campus_domain VARCHAR(80) NOT NULL,
    blinded_email_uniqueness_hash VARCHAR(64) NOT NULL UNIQUE,
    verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Range-Partitioned CCPA (USA) & PIPEDA (Canada) Consent Ledger + Crypto-Shredding Receipts
CREATE TABLE IF NOT EXISTS core.privacy_consents (
    consent_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
    jurisdiction VARCHAR(16) NOT NULL CHECK (jurisdiction IN ('US_CCPA', 'CA_PIPEDA', 'GLOBAL_GDPR')),
    policy_version VARCHAR(24) NOT NULL,
    spatial_fuzzing_acknowledged BOOLEAN NOT NULL DEFAULT TRUE,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (granted_at, consent_id)
) PARTITION BY RANGE (granted_at);

CREATE TABLE IF NOT EXISTS core.privacy_consents_2026 PARTITION OF core.privacy_consents
    FOR VALUES FROM ('2026-01-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS core.privacy_consents_2027 PARTITION OF core.privacy_consents
    FOR VALUES FROM ('2027-01-01 00:00:00+00') TO ('2028-01-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS core.privacy_consents_default PARTITION OF core.privacy_consents DEFAULT;

CREATE INDEX IF NOT EXISTS idx_privacy_consents_user ON core.privacy_consents (user_id, granted_at);

CREATE TABLE IF NOT EXISTS core.crypto_shredding_receipts (
    receipt_id UUID PRIMARY KEY,
    user_id UUID NOT NULL UNIQUE,
    jurisdiction VARCHAR(16) NOT NULL,
    shredded_key_fingerprint VARCHAR(64) NOT NULL,
    receipt_signature VARCHAR(64) NOT NULL,
    executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Sovereign Overwatch Staff Principals (Hardware Passkey Ed25519 or ES256 Mandatory)
CREATE TABLE IF NOT EXISTS governance.staff_principals (
    staff_id VARCHAR(64) PRIMARY KEY,
    handle VARCHAR(64) NOT NULL UNIQUE,
    role INTEGER NOT NULL CHECK (role BETWEEN 1 AND 6),
    passkey_public_key_pem TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Two-Key Nuclear Directives (Strict 5-Minute Dual-Signature Window)
CREATE TABLE IF NOT EXISTS governance.nuclear_directives (
    directive_id UUID PRIMARY KEY,
    action_code VARCHAR(80) NOT NULL,
    target_scope VARCHAR(120) NOT NULL,
    payload_json JSONB NOT NULL,
    payload_sha256 VARCHAR(64) NOT NULL,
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

-- 10. Tamper-Evident SHA-256 Merkle Audit Ledger (Append-Only Enforced via DB Trigger)
CREATE TABLE IF NOT EXISTS governance.merkle_audit_ledger (
    sequence BIGSERIAL PRIMARY KEY,
    timestamp_unix_ms BIGINT NOT NULL,
    actor_staff_id VARCHAR(64) NOT NULL,
    staff_role VARCHAR(48) NOT NULL,
    action_code VARCHAR(80) NOT NULL,
    target_scope VARCHAR(120) NOT NULL,
    cosigner_staff_id VARCHAR(64) NOT NULL DEFAULT '',
    payload_sha256 VARCHAR(64) NOT NULL,
    prev_hash VARCHAR(64) NOT NULL,
    entry_hash VARCHAR(64) NOT NULL UNIQUE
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
