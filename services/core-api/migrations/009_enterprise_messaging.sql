-- =============================================================================
-- FLARE Phase 16: Enterprise Sovereign Direct Messaging Engine ("Talks")
-- WhatsApp / Messenger Grade Architecture:
--   1. Canonical Deterministic Pair Threads (Zero Race-Condition Duplicates)
--   2. Monotonic Per-Thread Sequence Numbers (seq) for Exact Delivery/Read Watermarks
--   3. Idempotent Client Message Keys (Zero Duplicate Retries on Flaky Networks)
--   4. AES-256-GCM Authenticated Envelope Encryption + SHA-256 Content Integrity
--   5. Circle vs Knocks Spam-Shield State Machine (3-Message Knock Cap Until Accepted)
--   6. Denormalized O(1) Inbox Covering Indexes & Keyset Cursor Pagination
-- =============================================================================

BEGIN;

-- Allow Talks notification kinds in core.user_notifications
ALTER TABLE core.user_notifications
  DROP CONSTRAINT IF EXISTS user_notifications_kind_check;

ALTER TABLE core.user_notifications
  ADD CONSTRAINT user_notifications_kind_check CHECK (kind IN (
    'mutual_spark',
    'pod_join',
    'pod_quorum',
    'pod_message',
    'open_door',
    'inner_circle',
    'music_sync',
    'showdown_live',
    'dm_knock',
    'dm_accepted'
  ));

-- 1. Canonical 1-on-1 Direct Message Threads
CREATE TABLE IF NOT EXISTS core.dm_threads (
  thread_id             TEXT PRIMARY KEY,
  participant_low_id    UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
  participant_high_id   UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
  initiator_user_id     UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
  thread_status         TEXT NOT NULL DEFAULT 'CIRCLE_ACTIVE' CHECK (
    thread_status IN ('CIRCLE_ACTIVE', 'KNOCK_PENDING', 'DECLINED', 'BLOCKED')
  ),
  blocked_by_user_id    UUID REFERENCES core.users(user_id) ON DELETE SET NULL,
  knock_message_count   INT NOT NULL DEFAULT 0 CHECK (knock_message_count >= 0),
  last_seq              BIGINT NOT NULL DEFAULT 0 CHECK (last_seq >= 0),
  last_message_id       TEXT,
  last_sender_id        UUID REFERENCES core.users(user_id) ON DELETE SET NULL,
  last_message_kind     TEXT CHECK (
    last_message_kind IS NULL OR last_message_kind IN ('TEXT', 'VOICE', 'PHOTO', 'SYSTEM')
  ),
  last_message_preview  TEXT NOT NULL DEFAULT '',
  last_message_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_dm_canonical_pair CHECK (participant_low_id < participant_high_id),
  CONSTRAINT uq_dm_canonical_pair UNIQUE (participant_low_id, participant_high_id)
);

-- 2. Per-Participant Inbox Folder, Delivery/Read Watermarks & Preferences
CREATE TABLE IF NOT EXISTS core.dm_participants (
  thread_id             TEXT NOT NULL REFERENCES core.dm_threads(thread_id) ON DELETE CASCADE,
  user_id               UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
  folder                TEXT NOT NULL DEFAULT 'CIRCLE' CHECK (folder IN ('CIRCLE', 'KNOCKS', 'ARCHIVED')),
  last_delivered_seq    BIGINT NOT NULL DEFAULT 0 CHECK (last_delivered_seq >= 0),
  last_delivered_at     TIMESTAMPTZ,
  last_read_seq         BIGINT NOT NULL DEFAULT 0 CHECK (last_read_seq >= 0),
  last_read_at          TIMESTAMPTZ,
  unread_count          INT NOT NULL DEFAULT 0 CHECK (unread_count >= 0),
  cleared_up_to_seq     BIGINT NOT NULL DEFAULT 0 CHECK (cleared_up_to_seq >= 0),
  is_pinned             BOOLEAN NOT NULL DEFAULT FALSE,
  is_muted              BOOLEAN NOT NULL DEFAULT FALSE,
  typing_until          TIMESTAMPTZ,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (thread_id, user_id)
);

-- 3. Ordered, Idempotent, AES-256-GCM Sealed Direct Messages
CREATE TABLE IF NOT EXISTS core.dm_messages (
  message_id            TEXT PRIMARY KEY,
  thread_id             TEXT NOT NULL REFERENCES core.dm_threads(thread_id) ON DELETE CASCADE,
  seq                   BIGINT NOT NULL CHECK (seq > 0),
  client_msg_id         TEXT NOT NULL,
  sender_user_id        UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
  kind                  TEXT NOT NULL DEFAULT 'TEXT' CHECK (kind IN ('TEXT', 'VOICE', 'PHOTO', 'SYSTEM')),
  body_text             TEXT NOT NULL DEFAULT '',
  cipher_payload_b64    TEXT,
  cipher_iv_hex         TEXT,
  cipher_tag_hex        TEXT,
  integrity_sha256      TEXT NOT NULL,
  audio_data_url        TEXT,
  audio_duration_sec    NUMERIC(5,2) NOT NULL DEFAULT 0,
  media_data_url        TEXT,
  reply_to_message_id   TEXT REFERENCES core.dm_messages(message_id) ON DELETE SET NULL,
  reply_preview_text    TEXT,
  reply_sender_name     TEXT,
  delivered_at          TIMESTAMPTZ,
  read_at               TIMESTAMPTZ,
  edited_at             TIMESTAMPTZ,
  unsent_at             TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_dm_thread_seq UNIQUE (thread_id, seq),
  CONSTRAINT uq_dm_client_idempotency UNIQUE (thread_id, sender_user_id, client_msg_id)
);

-- 4. Pure SVG Reaction Ledger (Zero Unicode Emojis)
CREATE TABLE IF NOT EXISTS core.dm_message_reactions (
  message_id            TEXT NOT NULL REFERENCES core.dm_messages(message_id) ON DELETE CASCADE,
  user_id               UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
  reaction_code         TEXT NOT NULL CHECK (reaction_code IN ('spark', 'heart', 'fire', 'agree')),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (message_id, user_id)
);

-- 5. High-Speed Covering & Partial Indexes (Sub-ms Inbox & Cursor Reads)
CREATE INDEX IF NOT EXISTS idx_dm_participants_inbox
  ON core.dm_participants (user_id, folder, is_pinned DESC, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_dm_participants_unread
  ON core.dm_participants (user_id)
  WHERE unread_count > 0;

CREATE INDEX IF NOT EXISTS idx_dm_messages_thread_seq
  ON core.dm_messages (thread_id, seq DESC);

CREATE INDEX IF NOT EXISTS idx_dm_reactions_message
  ON core.dm_message_reactions (message_id);

COMMIT;
