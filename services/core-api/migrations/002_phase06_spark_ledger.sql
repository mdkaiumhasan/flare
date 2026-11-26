-- =============================================================================
-- FLARE Phase 06 Production Migration (002_phase06_spark_ledger.sql)
-- Zero-Chat-Storage Endgame Ledger:
--   1. Canonical Mutual-Only Spark / Orbit Connections (ZERO unilateral votes!)
--   2. Idempotent Pod Endgame Scarcity & TrustAura Commit Guard
-- =============================================================================

BEGIN;

-- 1. Canonical Mutual-Only Orbit Connections (user_a_id < user_b_id)
-- Unilateral one-sided Resonates are NEVER persisted to disk anywhere in FLARE.
CREATE TABLE IF NOT EXISTS core.orbit_connections (
    connection_id UUID PRIMARY KEY,
    user_a_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
    user_b_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
    orbit_tier INTEGER NOT NULL DEFAULT 1 CHECK (orbit_tier IN (1, 2, 3)),
    origin_pod_id VARCHAR(64) NOT NULL,
    mutual_resonate_count INTEGER NOT NULL DEFAULT 1 CHECK (mutual_resonate_count >= 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_canonical_mutual_pair CHECK (user_a_id < user_b_id),
    UNIQUE (user_a_id, user_b_id)
);

CREATE INDEX IF NOT EXISTS idx_orbit_connections_user_a ON core.orbit_connections (user_a_id);
CREATE INDEX IF NOT EXISTS idx_orbit_connections_user_b ON core.orbit_connections (user_b_id);

-- 2. Idempotency Ledger for Pod Endgame Scarcity & TrustAura Commits (Zero Chat / Zero Media Columns!)
CREATE TABLE IF NOT EXISTS core.pod_endgame_commits (
    pod_id VARCHAR(64) PRIMARY KEY,
    is_phantom_mirror_pod BOOLEAN NOT NULL DEFAULT FALSE,
    quorum_extended BOOLEAN NOT NULL DEFAULT FALSE,
    mutual_spark_count INTEGER NOT NULL DEFAULT 0 CHECK (mutual_spark_count >= 0),
    committed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;
