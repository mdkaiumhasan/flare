-- =============================================================================
-- FLARE Phase 14: Sovereign Rich User Profiles, Privacy Controls & Media Assets
-- Zero mock seed data. Full Facebook-grade identity, work, education & privacy.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS core.user_profiles (
  user_id               UUID PRIMARY KEY REFERENCES core.users(user_id) ON DELETE CASCADE,
  avatar_data_url       TEXT,
  cover_photo_data_url  TEXT,
  headline              TEXT NOT NULL DEFAULT '',
  bio                   TEXT NOT NULL DEFAULT '',
  gender                TEXT CHECK (gender IS NULL OR gender IN ('male', 'female', 'non-binary', 'other', 'prefer-not-to-say')),
  pronouns              TEXT NOT NULL DEFAULT '',
  birthday              TEXT,
  relationship_status   TEXT CHECK (relationship_status IS NULL OR relationship_status IN ('single', 'in-a-relationship', 'engaged', 'married', 'complicated', 'prefer-not-to-say')),
  workplace             TEXT NOT NULL DEFAULT '',
  job_title             TEXT NOT NULL DEFAULT '',
  education             TEXT NOT NULL DEFAULT '',
  high_school           TEXT NOT NULL DEFAULT '',
  hometown              TEXT NOT NULL DEFAULT '',
  website               TEXT NOT NULL DEFAULT '',
  phone                 TEXT NOT NULL DEFAULT '',
  languages             TEXT NOT NULL DEFAULT '',
  interests             TEXT NOT NULL DEFAULT '',
  profile_visibility    TEXT NOT NULL DEFAULT 'public' CHECK (profile_visibility IN ('public', 'connections-only')),
  show_contact_info     BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_profiles_visibility
  ON core.user_profiles (profile_visibility);

COMMIT;
