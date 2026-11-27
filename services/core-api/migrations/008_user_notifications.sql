-- =============================================================================
-- FLARE Phase 15: Real-Time Privacy-Safe Notification Center Schema
-- Strictly zero unilateral double-blind leaks and zero mock seed data.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS core.user_notifications (
  notification_id   TEXT PRIMARY KEY,
  recipient_user_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
  actor_user_id     UUID REFERENCES core.users(user_id) ON DELETE SET NULL,
  kind              TEXT NOT NULL CHECK (kind IN (
    'mutual_spark',
    'pod_join',
    'pod_quorum',
    'pod_message',
    'open_door',
    'inner_circle',
    'music_sync',
    'showdown_live'
  )),
  title             TEXT NOT NULL,
  body              TEXT NOT NULL,
  target_surface    TEXT NOT NULL DEFAULT 'radar',
  target_pod_id     TEXT,
  is_read           BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_notifications_recipient_unread
  ON core.user_notifications (recipient_user_id, is_read, created_at DESC);

COMMIT;
