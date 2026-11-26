-- =============================================================================
-- FLARE Phase 07 Production Migration (003_phase07_orbits_safehaven_guardian.sql)
-- Concentric Orbits (Dunbar-15 Inner Cap, Double-Blind Promotion),
-- Verified Safe-Haven Third-Place Partner Venues & Guardian Dead-Man's Switch
-- =============================================================================

BEGIN;

-- 1. Extend Canonical Mutual Orbit Connections with Double-Blind Inner-Orbit Nominations
--    and Verified IRL Safe-Haven Meetup Counters (zero public follower counts!).
ALTER TABLE core.orbit_connections
    ADD COLUMN IF NOT EXISTS inner_nominated_by_a BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS inner_nominated_by_b BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS verified_irl_meetups INTEGER NOT NULL DEFAULT 0 CHECK (verified_irl_meetups >= 0),
    ADD COLUMN IF NOT EXISTS last_irl_meetup_at TIMESTAMPTZ;

-- 2. Verified Safe-Haven Third-Place Partner Venues (Commercial Public Coordinates Only)
CREATE SCHEMA IF NOT EXISTS spatial;

CREATE TABLE IF NOT EXISTS spatial.safe_haven_venues (
    venue_id VARCHAR(64) PRIMARY KEY,
    venue_name VARCHAR(160) NOT NULL,
    category VARCHAR(48) NOT NULL,
    metro_code VARCHAR(32) NOT NULL,
    spatial_cell_id VARCHAR(48) NOT NULL,
    public_lat DOUBLE PRECISION NOT NULL CHECK (public_lat BETWEEN -90.0 AND 90.0),
    public_lng DOUBLE PRECISION NOT NULL CHECK (public_lng BETWEEN -180.0 AND 180.0),
    address_line VARCHAR(200) NOT NULL,
    discount_percent INTEGER NOT NULL DEFAULT 15 CHECK (discount_percent BETWEEN 0 AND 100),
    perk_summary VARCHAR(240) NOT NULL,
    open_hour_24 INTEGER NOT NULL DEFAULT 7 CHECK (open_hour_24 BETWEEN 0 AND 24),
    close_hour_24 INTEGER NOT NULL DEFAULT 23 CHECK (close_hour_24 BETWEEN 0 AND 24),
    is_24_hours BOOLEAN NOT NULL DEFAULT FALSE,
    staff_verified_safe BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_safe_haven_metro ON spatial.safe_haven_venues (metro_code, staff_verified_safe);

-- 3. Guardian Dead-Man's Switch Check-In Sessions (Zero Raw Home/Live GPS Stored!)
CREATE TABLE IF NOT EXISTS core.guardian_checkin_sessions (
    guardian_session_id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
    safe_haven_venue_id VARCHAR(64) NOT NULL,
    safe_haven_venue_name VARCHAR(160) NOT NULL,
    safe_haven_cell_id VARCHAR(48) NOT NULL,
    guardian_user_ids UUID[] NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'ARMED' CHECK (status IN ('ARMED', 'DISARMED_SAFE', 'ESCALATED_ALERT')),
    checkin_interval_sec INTEGER NOT NULL CHECK (checkin_interval_sec BETWEEN 300 AND 7200),
    alibi_persona INTEGER NOT NULL DEFAULT 2 CHECK (alibi_persona IN (1, 2, 3)),
    next_deadline_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_checked_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_guardian_active_deadline
    ON core.guardian_checkin_sessions (status, next_deadline_at)
    WHERE status = 'ARMED';

-- 4. Dual-Attested Safe-Haven IRL Arrival Idempotency Guard
CREATE TABLE IF NOT EXISTS core.safe_haven_irl_arrivals (
    meetup_key VARCHAR(128) PRIMARY KEY,
    user_a_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
    user_b_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
    venue_id VARCHAR(64) NOT NULL,
    user_a_attested_at TIMESTAMPTZ,
    user_b_attested_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    CONSTRAINT chk_arrival_canonical_pair CHECK (user_a_id < user_b_id)
);

COMMIT;
