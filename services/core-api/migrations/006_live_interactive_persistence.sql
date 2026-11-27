-- =============================================================================
-- FLARE Phase 13: Pure Production Multi-User & Real Media Persistence Schema
-- Zero mock seed data. Every row is created solely by real users & real actions.
-- =============================================================================

BEGIN;

-- 1. Real Web Account Credentials (Scrypt KDF salted hash — zero plaintext passwords)
CREATE TABLE IF NOT EXISTS core.web_accounts (
  handle             TEXT PRIMARY KEY,
  user_id            UUID NOT NULL UNIQUE REFERENCES core.users(user_id) ON DELETE CASCADE,
  password_salt      TEXT NOT NULL,
  password_hash      TEXT NOT NULL,
  bio_status         TEXT NOT NULL DEFAULT '',
  city_label         TEXT NOT NULL DEFAULT 'Austin, TX',
  lat                DOUBLE PRECISION NOT NULL DEFAULT 30.2672,
  lng                DOUBLE PRECISION NOT NULL DEFAULT -97.7431,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Real Multi-User Web Sessions
CREATE TABLE IF NOT EXISTS core.web_sessions (
  token_sha256       TEXT PRIMARY KEY,
  user_id            UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
  active_surface     TEXT NOT NULL DEFAULT 'radar',
  theme_mode         TEXT NOT NULL DEFAULT 'night',
  campus_ring_active BOOLEAN NOT NULL DEFAULT FALSE,
  curiosity_unlocked BOOLEAN NOT NULL DEFAULT FALSE,
  active_pod_id      TEXT,
  expires_at         TIMESTAMPTZ NOT NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Live Flare Capsules on H3 Spatial Radar (with real recorded voice & camera data)
CREATE TABLE IF NOT EXISTS core.live_flare_capsules (
  capsule_id          TEXT PRIMARY KEY,
  pod_id              TEXT NOT NULL,
  cell_id             TEXT NOT NULL,
  kind                TEXT NOT NULL CHECK (kind IN ('pod', 'vortex', 'music', 'campus')),
  title               TEXT NOT NULL,
  masked_preview      TEXT NOT NULL,
  unlocked_topic      TEXT NOT NULL,
  participant_count   INTEGER NOT NULL DEFAULT 1,
  distance_miles      NUMERIC(5,2) NOT NULL DEFAULT 0.10,
  campus_only         BOOLEAN NOT NULL DEFAULT FALSE,
  modality            TEXT NOT NULL CHECK (modality IN ('VOICE_WAVEFORM', 'DUAL_LIVE_LENS', 'LIVE_KEYSTROKE')),
  author_user_id      UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
  author_display_name TEXT NOT NULL,
  author_handle       TEXT NOT NULL,
  city_label          TEXT NOT NULL DEFAULT 'Austin, TX',
  audio_data_url      TEXT,
  audio_duration_sec  INTEGER NOT NULL DEFAULT 0,
  media_data_url      TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Active Campfire Pod Rooms & Quorum Heartbeat State
CREATE TABLE IF NOT EXISTS core.active_pod_rooms (
  pod_id                    TEXT PRIMARY KEY,
  title                     TEXT NOT NULL,
  spatial_cell_id           TEXT NOT NULL,
  host_user_id              UUID REFERENCES core.users(user_id) ON DELETE SET NULL,
  quorum_locked             BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at                TIMESTAMPTZ NOT NULL,
  last_binary_heartbeat_hex TEXT NOT NULL DEFAULT '',
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Real Pod Room Participants
CREATE TABLE IF NOT EXISTS core.pod_participants (
  pod_id        TEXT NOT NULL REFERENCES core.active_pod_rooms(pod_id) ON DELETE CASCADE,
  user_id       UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
  joined_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (pod_id, user_id)
);

-- 6. Campfire Pod Ephemeral Chat Stream
CREATE TABLE IF NOT EXISTS core.pod_chat_messages (
  message_id          TEXT PRIMARY KEY,
  pod_id              TEXT NOT NULL REFERENCES core.active_pod_rooms(pod_id) ON DELETE CASCADE,
  sender_user_id      UUID REFERENCES core.users(user_id) ON DELETE CASCADE,
  sender_name         TEXT NOT NULL,
  sender_role         TEXT NOT NULL,
  message_text        TEXT NOT NULL,
  kinematics_verified BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Double-Blind Resonate Ballots (per-pod, zero unilateral leak)
CREATE TABLE IF NOT EXISTS core.pod_resonate_ballots (
  pod_id         TEXT NOT NULL REFERENCES core.active_pod_rooms(pod_id) ON DELETE CASCADE,
  voter_user_id  UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
  target_user_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
  cast_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (pod_id, voter_user_id, target_user_id)
);

-- 8. Soundtrack Synchronicity Live Presence & Checks
CREATE TABLE IF NOT EXISTS core.soundtrack_sync_checks (
  check_id          TEXT PRIMARY KEY,
  user_id           UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
  display_name      TEXT NOT NULL,
  track_title       TEXT NOT NULL,
  isrc_code         TEXT NOT NULL,
  my_offset_sec     NUMERIC(8,2) NOT NULL,
  checked_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Blind Open Door Beacons & Isochrone Safe-Haven Midpoints
CREATE TABLE IF NOT EXISTS core.open_door_beacons (
  beacon_id           TEXT PRIMARY KEY,
  user_id             UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
  peer_id             UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
  peer_name           TEXT NOT NULL,
  intent              TEXT NOT NULL,
  epoch_slot          BIGINT NOT NULL,
  blind_token_hex     TEXT NOT NULL,
  midpoint_venue_name TEXT NOT NULL,
  midpoint_address    TEXT NOT NULL,
  midpoint_perk       TEXT NOT NULL,
  my_travel_minutes   INTEGER NOT NULL,
  cate_score          NUMERIC(5,4) NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Guardian Alibi Rescue Call Audit Log
CREATE TABLE IF NOT EXISTS core.alibi_call_logs (
  call_id        TEXT PRIMARY KEY,
  user_id        UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
  persona        TEXT NOT NULL,
  caller_label   TEXT NOT NULL,
  opening_line   TEXT NOT NULL,
  triggered_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Add peer_display_name helper column to constellation_memory_vault
ALTER TABLE core.constellation_memory_vault
  ADD COLUMN IF NOT EXISTS peer_display_name TEXT NOT NULL DEFAULT '';

-- Add address_line & perk_summary to core.partner_venues for real B2B Safe-Haven Midpoints
ALTER TABLE core.partner_venues
  ADD COLUMN IF NOT EXISTS address_line TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS perk_summary TEXT NOT NULL DEFAULT '15% off for Flare pods';

-- 11. Overwatch Governance Operational Tables (Zero mock rows seeded)
CREATE TABLE IF NOT EXISTS governance.digital_twin_runs (
  run_id                TEXT PRIMARY KEY,
  metro_code            TEXT NOT NULL,
  virtual_agent_count   INTEGER NOT NULL,
  pods_formed           INTEGER NOT NULL,
  empty_pod_rate        NUMERIC(6,4) NOT NULL,
  troll_quarantine_rate NUMERIC(6,4) NOT NULL,
  mean_wait_seconds     NUMERIC(6,2) NOT NULL,
  p99_wait_seconds      NUMERIC(6,2) NOT NULL,
  executed_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS governance.hsge_omega_weights_ledger (
  metro_code      TEXT PRIMARY KEY,
  weight_semantic NUMERIC(5,4) NOT NULL DEFAULT 0.35,
  weight_spatial  NUMERIC(5,4) NOT NULL DEFAULT 0.25,
  weight_hawkes   NUMERIC(5,4) NOT NULL DEFAULT 0.20,
  weight_cate     NUMERIC(5,4) NOT NULL DEFAULT 0.20,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS governance.oracle_query_logs (
  log_id         SERIAL PRIMARY KEY,
  staff_role     TEXT NOT NULL,
  prompt_text    TEXT NOT NULL,
  translated_sql TEXT NOT NULL,
  explanation    TEXT NOT NULL,
  is_allowed     BOOLEAN NOT NULL,
  latency_ms     INTEGER NOT NULL DEFAULT 2,
  executed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS governance.sre_kill_switches (
  switch_id             TEXT PRIMARY KEY,
  target_type           TEXT NOT NULL,
  target_key            TEXT NOT NULL,
  is_triggered          BOOLEAN NOT NULL DEFAULT FALSE,
  triggered_by_staff_id TEXT,
  triggered_at          TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS governance.remote_ota_configs (
  config_id          TEXT PRIMARY KEY DEFAULT 'global_ota',
  config_version     TEXT NOT NULL DEFAULT '1.0.0',
  default_theme      TEXT NOT NULL DEFAULT 'night',
  min_client_version TEXT NOT NULL DEFAULT '1.0.0',
  forced_ota_update  BOOLEAN NOT NULL DEFAULT FALSE,
  dynamic_banner     TEXT NOT NULL DEFAULT '',
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS governance.demand_gap_points (
  spatial_cell_id         TEXT PRIMARY KEY,
  metro_code              TEXT NOT NULL DEFAULT 'ATX',
  centroid_lat            NUMERIC(9,6) NOT NULL,
  centroid_lng            NUMERIC(9,6) NOT NULL,
  active_pods_count       INTEGER NOT NULL,
  nearby_partner_venues   INTEGER NOT NULL,
  unmonetized_impressions INTEGER NOT NULL,
  suggested_cpa_bid_cents INTEGER NOT NULL,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS governance.finops_live_ledger (
  metro_code                TEXT PRIMARY KEY,
  hourly_revenue_cents      INTEGER NOT NULL DEFAULT 0,
  hourly_compute_cost_cents INTEGER NOT NULL DEFAULT 0,
  hourly_livekit_cost_cents INTEGER NOT NULL DEFAULT 0,
  hourly_ai_cost_cents      INTEGER NOT NULL DEFAULT 0,
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;
