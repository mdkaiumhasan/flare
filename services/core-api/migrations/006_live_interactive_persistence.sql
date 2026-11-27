-- =============================================================================
-- FLARE Phase 13: 100% Database-Driven Interactive Persistence Schema
-- Binds every button in apps/web (:3000) and apps/command-center (:3001)
-- directly to PostgreSQL tables inspectable in pgAdmin 4.
-- =============================================================================

BEGIN;

-- 1. Live Flare Capsules on H3 Spatial Radar
CREATE TABLE IF NOT EXISTS core.live_flare_capsules (
  capsule_id          TEXT PRIMARY KEY,
  cell_id             TEXT NOT NULL,
  kind                TEXT NOT NULL CHECK (kind IN ('pod', 'vortex', 'music', 'campus')),
  title               TEXT NOT NULL,
  masked_preview      TEXT NOT NULL,
  unlocked_topic      TEXT NOT NULL,
  participant_count   INTEGER NOT NULL DEFAULT 4,
  distance_miles      NUMERIC(5,2) NOT NULL DEFAULT 0.30,
  campus_only         BOOLEAN NOT NULL DEFAULT FALSE,
  modality            TEXT NOT NULL CHECK (modality IN ('VOICE_WAVEFORM', 'DUAL_LIVE_LENS', 'LIVE_KEYSTROKE')),
  author_user_id      TEXT NOT NULL DEFAULT 'usr_patron_01',
  author_display_name TEXT NOT NULL DEFAULT 'Patron Vance',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Active Campfire Pod Rooms & Quorum Heartbeat State
CREATE TABLE IF NOT EXISTS core.active_pod_rooms (
  pod_id                    TEXT PRIMARY KEY,
  title                     TEXT NOT NULL,
  spatial_cell_id           TEXT NOT NULL,
  quorum_locked             BOOLEAN NOT NULL DEFAULT FALSE,
  remaining_seconds         INTEGER NOT NULL DEFAULT 2652,
  last_binary_heartbeat_hex TEXT NOT NULL DEFAULT '46 48 01 01 1f 40 00 4a',
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Campfire Pod Ephemeral Chat Stream (persisted in Postgres for pgAdmin 4 inspection & shredded on TTL)
CREATE TABLE IF NOT EXISTS core.pod_chat_messages (
  message_id          TEXT PRIMARY KEY,
  pod_id              TEXT NOT NULL REFERENCES core.active_pod_rooms(pod_id) ON DELETE CASCADE,
  sender_name         TEXT NOT NULL,
  sender_role         TEXT NOT NULL,
  message_text        TEXT NOT NULL,
  kinematics_verified BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Double-Blind Resonate Ballots
CREATE TABLE IF NOT EXISTS core.pod_resonate_ballots (
  pod_id         TEXT NOT NULL,
  voter_user_id  TEXT NOT NULL,
  target_user_id TEXT NOT NULL,
  cast_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (pod_id, voter_user_id, target_user_id)
);

-- 5. Soundtrack Synchronicity Evaluations
CREATE TABLE IF NOT EXISTS core.soundtrack_sync_checks (
  check_id          TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL,
  isrc_code         TEXT NOT NULL,
  my_offset_sec     NUMERIC(8,2) NOT NULL,
  peer_offset_sec   NUMERIC(8,2) NOT NULL,
  offset_delta_sec  NUMERIC(8,2) NOT NULL,
  is_synced         BOOLEAN NOT NULL,
  checked_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Concentric Orbit Roster & Double-Blind Inner Nominations
CREATE TABLE IF NOT EXISTS core.orbit_roster (
  peer_id             TEXT PRIMARY KEY,
  owner_user_id       TEXT NOT NULL DEFAULT 'usr_patron_01',
  display_name        TEXT NOT NULL,
  tier                TEXT NOT NULL CHECK (tier IN ('INNER', 'OUTER', 'SPARK')),
  verified_collisions INTEGER NOT NULL DEFAULT 1,
  status_beacon       TEXT NOT NULL,
  nominated_for_inner BOOLEAN NOT NULL DEFAULT FALSE,
  peer_nominated_you  BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Blind Open Door Beacons & Isochrone Safe-Haven Midpoints
CREATE TABLE IF NOT EXISTS core.open_door_beacons (
  beacon_id           TEXT PRIMARY KEY,
  user_id             TEXT NOT NULL,
  peer_id             TEXT NOT NULL,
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

-- 8. Guardian Alibi Rescue Call Audit Log
CREATE TABLE IF NOT EXISTS core.alibi_call_logs (
  call_id        TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL,
  persona        TEXT NOT NULL,
  caller_label   TEXT NOT NULL,
  opening_line   TEXT NOT NULL,
  triggered_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Interactive UI Preferences & Session State
CREATE TABLE IF NOT EXISTS core.ui_preferences (
  app_key                 TEXT PRIMARY KEY,
  theme_mode              TEXT NOT NULL DEFAULT 'night',
  active_surface          TEXT NOT NULL DEFAULT 'radar',
  active_metro            TEXT NOT NULL DEFAULT 'ATX',
  campus_ring_active      BOOLEAN NOT NULL DEFAULT FALSE,
  curiosity_gate_unlocked BOOLEAN NOT NULL DEFAULT FALSE,
  user_master_salt        TEXT NOT NULL DEFAULT 'dek_salt_patron_vance_live_01',
  is_vault_shredded       BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Overwatch Governance Interactive Tables (Modules 1 to 13)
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
  config_version     TEXT NOT NULL DEFAULT '1.4.0',
  default_theme      TEXT NOT NULL DEFAULT 'night',
  min_client_version TEXT NOT NULL DEFAULT '1.0.0',
  forced_ota_update  BOOLEAN NOT NULL DEFAULT FALSE,
  dynamic_banner     TEXT NOT NULL DEFAULT '9:09 PM City Showdown Tonight!',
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
  metro_code               TEXT PRIMARY KEY,
  hourly_revenue_cents     INTEGER NOT NULL DEFAULT 14500,
  hourly_compute_cost_cents INTEGER NOT NULL DEFAULT 1200,
  hourly_livekit_cost_cents INTEGER NOT NULL DEFAULT 2100,
  hourly_ai_cost_cents      INTEGER NOT NULL DEFAULT 950,
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;
