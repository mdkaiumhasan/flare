-- =============================================================================
-- FLARE Phase 08 Production Migration (004_phase08_serendipity_memories.sql)
-- Serendipity & Cultural Viral Engines: Cosmic Glitch, 9:09 PM City Showdown,
-- Private Constellation Memory Vault (AES-256-GCM Envelope Encryption & Instant Crypto-Shredding),
-- Ephemeral 60s Pod Passes & Campus Waitlist Unlock Race
-- =============================================================================

BEGIN;

-- 1. Cosmic Glitches (<15ft micro-hex path crossings within 12h epoch)
CREATE TABLE IF NOT EXISTS core.cosmic_glitches (
    glitch_id VARCHAR(128) PRIMARY KEY,
    user_a_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
    user_b_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
    spatial_cell_id VARCHAR(48) NOT NULL,
    epoch_slot BIGINT NOT NULL,
    time_delta_ms BIGINT NOT NULL,
    revealed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_glitch_canonical_pair CHECK (user_a_id < user_b_id),
    CONSTRAINT uq_glitch_pair_epoch UNIQUE (user_a_id, user_b_id, epoch_slot)
);

CREATE INDEX IF NOT EXISTS idx_cosmic_glitches_user_a ON core.cosmic_glitches (user_a_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cosmic_glitches_user_b ON core.cosmic_glitches (user_b_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cosmic_glitches_cell_epoch ON core.cosmic_glitches (spatial_cell_id, epoch_slot);

-- 2. 9:09 PM City Showdown Sessions & Votes (Empirical-Bayes Beta-Binomial Golden Split)
CREATE TABLE IF NOT EXISTS core.city_showdown_sessions (
    showdown_id VARCHAR(64) PRIMARY KEY,
    metro_code VARCHAR(32) NOT NULL,
    prompt_text TEXT NOT NULL,
    choice_a_label VARCHAR(96) NOT NULL,
    choice_b_label VARCHAR(96) NOT NULL,
    scheduled_at TIMESTAMPTZ NOT NULL,
    closes_at TIMESTAMPTZ NOT NULL,
    votes_a INTEGER NOT NULL DEFAULT 0 CHECK (votes_a >= 0),
    votes_b INTEGER NOT NULL DEFAULT 0 CHECK (votes_b >= 0),
    golden_split_balance DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_showdown_metro_active
    ON core.city_showdown_sessions (metro_code, is_active, scheduled_at);

CREATE TABLE IF NOT EXISTS core.city_showdown_votes (
    vote_id UUID PRIMARY KEY,
    showdown_id VARCHAR(64) NOT NULL REFERENCES core.city_showdown_sessions(showdown_id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
    district_id VARCHAR(48) NOT NULL,
    selected_choice VARCHAR(1) NOT NULL CHECK (selected_choice IN ('A', 'B')),
    voted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_showdown_user_vote UNIQUE (showdown_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_showdown_votes_district
    ON core.city_showdown_votes (showdown_id, district_id);

-- 3. Private Constellation Memory Vault (AES-256-GCM Envelope Encryption)
CREATE TABLE IF NOT EXISTS core.constellation_memory_vault (
    memory_id VARCHAR(64) PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
    peer_user_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
    memory_kind VARCHAR(32) NOT NULL CHECK (memory_kind IN ('cosmic_glitch', 'soundtrack_sync', 'safe_haven_meetup', 'pod_communion')),
    venue_name VARCHAR(160),
    spatial_cell_id VARCHAR(48) NOT NULL,
    encrypted_payload_b64 TEXT NOT NULL,
    kms_key_version VARCHAR(16) NOT NULL DEFAULT 'v1',
    iv_hex VARCHAR(32) NOT NULL,
    auth_tag_hex VARCHAR(32) NOT NULL,
    is_crypto_shredded BOOLEAN NOT NULL DEFAULT FALSE,
    shredded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_constellation_user_active
    ON core.constellation_memory_vault (user_id, is_crypto_shredded, created_at DESC);

-- 4. Ephemeral 60-Second Self-Destructing Pod Passes
CREATE TABLE IF NOT EXISTS core.ephemeral_pod_passes (
    pass_id VARCHAR(64) PRIMARY KEY,
    issuer_user_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
    target_pod_id VARCHAR(64) NOT NULL,
    pass_token_hash VARCHAR(64) NOT NULL UNIQUE,
    redeemed_by_user_id UUID REFERENCES core.users(user_id) ON DELETE SET NULL,
    is_redeemed BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pod_passes_token_active
    ON core.ephemeral_pod_passes (pass_token_hash, is_redeemed, expires_at);

-- 5. Campus Waitlist Unlock Race
CREATE TABLE IF NOT EXISTS core.campus_waitlist_unlocks (
    campus_domain VARCHAR(96) PRIMARY KEY,
    verified_student_count INTEGER NOT NULL DEFAULT 0 CHECK (verified_student_count >= 0),
    unlock_threshold INTEGER NOT NULL DEFAULT 500 CHECK (unlock_threshold > 0),
    is_unlocked BOOLEAN NOT NULL DEFAULT FALSE,
    unlocked_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;
