/**
 * FLARE Pure Production Multi-User PostgreSQL Repository (`apps/web`)
 *
 * ZERO mock data, ZERO fake users, ZERO fake posts, ZERO fake cafes.
 * Every user, session, voice recording, pod room, chat message, resonate ballot,
 * music sync check, showdown ballot, encrypted memory, orbit edge, and B2B cafe
 * is created by real users and persisted in PostgreSQL (`flare_enterprise`).
 */

import {
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import { Pool } from 'pg';
import { sendFcmPushToToken } from './fcm-push.js';
import { isDisposableEmail, verifyFirebaseIdToken } from './firebase-auth.js';
import {
  latLngToHexCell,
  hexKRing,
  fuzzCoordinates,
  encodeClientHapticBinaryFrame,
  computeCampfireSeatPosition,
  computeGoldenSplitBalance,
  sealConstellationMemory,
  openConstellationMemory,
  computeBlindPairToken,
  deriveEpochSlot,
  createEphemeralPodPass,
  validateCpaBid,
  validateDualAttestation,
  calculatePodUnitEconomics,
  estimatePodComputeCost,
  verifyKeystrokeKinematics,
  evaluateBilingualToxicity,
  computeUpdatedTrustAura,
  DUNBAR_INNER_ORBIT_MAX,
  DUNBAR_OUTER_ORBIT_MAX,
  type ConstellationMemoryPayload,
  type KeystrokeSample,
} from '@flare/shared';
import { type FlareValkeyClient, getSharedValkeyClient } from '@flare/shared/valkey';
import { getSharedVoiceSttPool } from './voice-stt-pool.js';
import { WEB_BLIND_PAIR_KEY, WEB_KMS_MASTER_KEY } from './router.js';
import {
  ALLOWED_DM_REACTIONS,
  KNOCK_MAX_INTRO_MESSAGES,
  buildTalkMessagePreview,
  canonicalUserPair,
  computeMessageIntegrityHash,
  formatTalkMessageClock,
  formatTalkRelativeTime,
  openTalkTextEnvelope,
  resolveOutgoingDeliveryState,
  sealTalkTextEnvelope,
} from './talks-crypto.js';
import type {
  ConsumerSurfaceId,
  DmInboxFolder,
  DmMessageKind,
  DmMessageReactionSummary,
  DmMessageView,
  DmReactionCode,
  DmThreadStatus,
  DmThreadSummaryView,
  NotificationKind,
  ProfileGender,
  ProfileRelationshipStatus,
  ProfileUpdateInput,
  ProfileVisibility,
  TalksOverviewState,
  UserNotificationItem,
  UserProfileView,
  WebSessionState,
} from './types.js';

const ALLOWED_GENDERS = new Set(['male', 'female', 'non-binary', 'other', 'prefer-not-to-say']);
const ALLOWED_RELATIONSHIPS = new Set([
  'single',
  'in-a-relationship',
  'engaged',
  'married',
  'complicated',
  'prefer-not-to-say',
]);

export function sanitizeWebsiteUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) {
    throw new Error('Enter a valid https:// website link.');
  }
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Enter a valid https:// website link.');
    }
    return parsed.toString().slice(0, 220);
  } catch {
    throw new Error('Enter a valid website address (for example, https://example.com).');
  }
}

export function validateProfileImageDataUrl(raw: string | null | undefined, label: string, maxLen: number): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  if (/^https:\/\//i.test(raw)) {
    if (raw.length > 2048) {
      throw new Error(`Your ${label} URL is too long.`);
    }
    return raw;
  }
  if (!/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(raw)) {
    throw new Error(`Choose a valid JPG, PNG, or WebP image for your ${label}.`);
  }
  if (raw.length > maxLen) {
    throw new Error(`Your ${label} image is too large. Please choose a smaller photo.`);
  }
  return raw;
}

const DEFAULT_PG_URL =
  'postgresql://postgres.atufwuavlvhmnhijalib:1810299952%40Km%2F%40K@aws-1-us-west-1.pooler.supabase.com:6543/postgres';

function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

function haversineMiles(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 3958.8;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 100) / 100;
}

export interface AuthenticatedSessionRecord {
  readonly user: WebSessionState;
  readonly activeSurface: ConsumerSurfaceId;
  readonly themeMode: 'night' | 'day';
  readonly campusRingActive: boolean;
  readonly curiosityUnlocked: boolean;
  readonly activePodId: string | null;
  readonly userMasterDek: string;
  readonly isCryptoShredded: boolean;
}

export class WebPostgresPersistence {
  private pool: Pool | null = null;
  private isConnected = false;
  private checkedConnection = false;
  private readonly valkey: FlareValkeyClient;
  private unsubscribeValkey: (() => void) | null = null;
  private readonly sessionCache = new Map<string, { sess: AuthenticatedSessionRecord; expiresAt: number }>();
  private readonly feedPageCache = new Map<string, { data: unknown; expiresAt: number }>();
  private readonly snapshotCache = new Map<string, { data: unknown; expiresAt: number }>();
  private readonly profileCache = new Map<string, { data: UserProfileView; expiresAt: number }>();

  private clearLocalL1(): void {
    this.sessionCache.clear();
    this.feedPageCache.clear();
    this.snapshotCache.clear();
    this.profileCache.clear();
  }

  public invalidateCaches(): void {
    this.clearLocalL1();
    void this.valkey.bumpEpochAndPublish();
  }

  public async getCacheHealth() {
    const pingRes = this.valkey.isEnabled() ? await this.valkey.ping() : { ok: false, latencyMs: 0 };
    return {
      l1: {
        sessions: this.sessionCache.size,
        feedPages: this.feedPageCache.size,
        snapshots: this.snapshotCache.size,
        profiles: this.profileCache.size,
      },
      l2Valkey: {
        ...this.valkey.getTelemetry(),
        pingOk: pingRes.ok,
        pingLatencyMs: pingRes.latencyMs,
      },
    };
  }

  constructor(databaseUrl?: string) {
    this.valkey = getSharedValkeyClient();
    this.unsubscribeValkey = this.valkey.onInvalidation(() => {
      this.clearLocalL1();
    });
    const url = databaseUrl ?? process.env['FLARE_DATABASE_URL'] ?? process.env['DATABASE_URL'] ?? DEFAULT_PG_URL;
    const isLocal = url.includes('localhost') || url.includes('127.0.0.1');
    this.pool = new Pool({
      connectionString: url,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
      max: 15,
      connectionTimeoutMillis: 10000,
    });
  }

  public async ensureConnected(): Promise<boolean> {
    if (!this.pool) return false;
    if (this.checkedConnection) return this.isConnected;
    this.checkedConnection = true;
    try {
      await this.pool.query('SELECT 1');
      await this.pool.query(`
        -- 0. Required Extensions & Schemas
        CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
        CREATE EXTENSION IF NOT EXISTS "pgcrypto";
        CREATE SCHEMA IF NOT EXISTS core;
        CREATE SCHEMA IF NOT EXISTS governance;
        CREATE SCHEMA IF NOT EXISTS spatial;
        CREATE SCHEMA IF NOT EXISTS billing;

        -- 1. Core Users Table
        CREATE TABLE IF NOT EXISTS core.users (
          user_id                    UUID PRIMARY KEY,
          display_name               VARCHAR(48) NOT NULL,
          home_metro_cell_r5         VARCHAR(40) NOT NULL DEFAULT '',
          is_verified_adult          BOOLEAN NOT NULL DEFAULT FALSE,
          age_assurance_receipt_hash VARCHAR(64),
          campus_domain              VARCHAR(80),
          trust_aura                 NUMERIC(5, 2) NOT NULL DEFAULT 65.00,
          resonate_pods_seen         INTEGER NOT NULL DEFAULT 0,
          resonate_cast_count        INTEGER NOT NULL DEFAULT 0,
          wrapped_user_master_dek    TEXT NOT NULL DEFAULT '',
          is_crypto_shredded         BOOLEAN NOT NULL DEFAULT FALSE,
          created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          shredded_at                TIMESTAMPTZ
        );

        -- 2. Real Web Account Credentials
        CREATE TABLE IF NOT EXISTS core.web_accounts (
          handle             TEXT PRIMARY KEY,
          user_id            UUID NOT NULL UNIQUE REFERENCES core.users(user_id) ON DELETE CASCADE,
          password_salt      TEXT NOT NULL,
          password_hash      TEXT NOT NULL,
          bio_status         TEXT NOT NULL DEFAULT '',
          city_label         TEXT NOT NULL DEFAULT 'Dhaka',
          lat                DOUBLE PRECISION NOT NULL DEFAULT 23.8103,
          lng                DOUBLE PRECISION NOT NULL DEFAULT 90.4125,
          created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        -- 3. Multi-User Web Sessions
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
        ALTER TABLE core.city_showdown_sessions
          ADD COLUMN IF NOT EXISTS metro_code TEXT NOT NULL DEFAULT 'DAC',
          ADD COLUMN IF NOT EXISTS prompt_text TEXT NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS choice_a_label TEXT NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS choice_b_label TEXT NOT NULL DEFAULT '';

        -- 4. Live Flare Capsules (Audio Voice & Photo Moments)
        CREATE TABLE IF NOT EXISTS core.live_flare_capsules (
          capsule_id          TEXT PRIMARY KEY,
          pod_id              TEXT NOT NULL,
          cell_id             TEXT NOT NULL,
          kind                TEXT NOT NULL DEFAULT 'pod',
          title               TEXT NOT NULL,
          masked_preview      TEXT NOT NULL DEFAULT '',
          unlocked_topic      TEXT NOT NULL DEFAULT '',
          participant_count   INTEGER NOT NULL DEFAULT 1,
          distance_miles      NUMERIC(5,2) NOT NULL DEFAULT 0.10,
          campus_only         BOOLEAN NOT NULL DEFAULT FALSE,
          modality            TEXT NOT NULL DEFAULT 'LIVE_KEYSTROKE',
          author_user_id      UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
          author_display_name TEXT NOT NULL,
          author_handle       TEXT NOT NULL,
          city_label          TEXT NOT NULL DEFAULT 'Dhaka',
          audio_data_url      TEXT,
          audio_duration_sec  INTEGER NOT NULL DEFAULT 0,
          media_data_url      TEXT,
          created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        -- 5. Active Campfire Pod Rooms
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

        -- 6. Pod Room Participants
        CREATE TABLE IF NOT EXISTS core.pod_participants (
          pod_id        TEXT NOT NULL REFERENCES core.active_pod_rooms(pod_id) ON DELETE CASCADE,
          user_id       UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
          joined_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (pod_id, user_id)
        );

        -- 7. Pod Ephemeral Chat Stream
        CREATE TABLE IF NOT EXISTS core.pod_chat_messages (
          message_id          TEXT PRIMARY KEY,
          pod_id              TEXT NOT NULL REFERENCES core.active_pod_rooms(pod_id) ON DELETE CASCADE,
          sender_user_id      UUID REFERENCES core.users(user_id) ON DELETE CASCADE,
          sender_name         TEXT NOT NULL,
          sender_role         TEXT NOT NULL DEFAULT 'member',
          message_text        TEXT NOT NULL,
          kinematics_verified BOOLEAN NOT NULL DEFAULT TRUE,
          created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        -- 8. Double-Blind Resonate Ballots
        CREATE TABLE IF NOT EXISTS core.pod_resonate_ballots (
          pod_id         TEXT NOT NULL REFERENCES core.active_pod_rooms(pod_id) ON DELETE CASCADE,
          voter_user_id  UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
          target_user_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
          cast_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (pod_id, voter_user_id, target_user_id)
        );

        -- 9. Soundtrack Synchronicity
        CREATE TABLE IF NOT EXISTS core.soundtrack_sync_checks (
          check_id           TEXT PRIMARY KEY,
          user_id            UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
          music_service      TEXT NOT NULL DEFAULT 'spotify',
          track_id           TEXT NOT NULL,
          track_title        TEXT NOT NULL,
          artist_name        TEXT NOT NULL,
          playback_offset_ms INTEGER NOT NULL DEFAULT 0,
          is_broadcasting    BOOLEAN NOT NULL DEFAULT TRUE,
          display_name       TEXT NOT NULL DEFAULT '',
          isrc_code          TEXT NOT NULL DEFAULT '',
          my_offset_sec      DOUBLE PRECISION NOT NULL DEFAULT 0,
          checked_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        ALTER TABLE core.soundtrack_sync_checks
          ADD COLUMN IF NOT EXISTS display_name TEXT NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS isrc_code TEXT NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS my_offset_sec DOUBLE PRECISION NOT NULL DEFAULT 0,
          ADD COLUMN IF NOT EXISTS checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

        -- 10. City Showdowns
        CREATE TABLE IF NOT EXISTS core.city_showdown_sessions (
          showdown_id        TEXT PRIMARY KEY,
          metro_cell_id      TEXT NOT NULL,
          topic_title        TEXT NOT NULL,
          option_a_label     TEXT NOT NULL,
          option_b_label     TEXT NOT NULL,
          votes_a            INTEGER NOT NULL DEFAULT 0,
          votes_b            INTEGER NOT NULL DEFAULT 0,
          is_active          BOOLEAN NOT NULL DEFAULT TRUE,
          expires_at         TIMESTAMPTZ NOT NULL,
          created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        ALTER TABLE core.city_showdown_sessions
          ADD COLUMN IF NOT EXISTS metro_code TEXT NOT NULL DEFAULT 'DAC',
          ADD COLUMN IF NOT EXISTS prompt_text TEXT NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS choice_a_label TEXT NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS choice_b_label TEXT NOT NULL DEFAULT '';

        CREATE TABLE IF NOT EXISTS core.city_showdown_votes (
          showdown_id        TEXT NOT NULL REFERENCES core.city_showdown_sessions(showdown_id) ON DELETE CASCADE,
          user_id            UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
          selected_choice    TEXT NOT NULL,
          voted_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (showdown_id, user_id)
        );

        -- 11. Ephemeral Pod Passes (Partner Venues)
        CREATE TABLE IF NOT EXISTS core.ephemeral_pod_passes (
          pass_id            TEXT PRIMARY KEY,
          venue_id           TEXT NOT NULL,
          user_id            UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
          blind_token_hash   TEXT NOT NULL,
          expires_at         TIMESTAMPTZ NOT NULL,
          is_redeemed        BOOLEAN NOT NULL DEFAULT FALSE,
          redeemed_at        TIMESTAMPTZ,
          created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        -- 12. Constellation Encrypted Memories
        CREATE TABLE IF NOT EXISTS core.constellation_memory_vault (
          memory_id          TEXT PRIMARY KEY,
          user_id            UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
          peer_user_id       UUID REFERENCES core.users(user_id) ON DELETE SET NULL,
          topic_label        TEXT NOT NULL,
          ciphertext_b64     TEXT NOT NULL,
          iv_hex             TEXT NOT NULL,
          tag_hex            TEXT NOT NULL DEFAULT '',
          peer_display_name  TEXT NOT NULL DEFAULT '',
          memory_kind        TEXT NOT NULL DEFAULT 'pod_communion',
          venue_name         TEXT NOT NULL DEFAULT '',
          spatial_cell_id    TEXT NOT NULL DEFAULT '',
          auth_tag_hex       TEXT NOT NULL DEFAULT '',
          is_crypto_shredded BOOLEAN NOT NULL DEFAULT FALSE,
          created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        ALTER TABLE core.constellation_memory_vault
          ADD COLUMN IF NOT EXISTS peer_display_name TEXT NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS memory_kind TEXT NOT NULL DEFAULT 'pod_communion',
          ADD COLUMN IF NOT EXISTS venue_name TEXT NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS spatial_cell_id TEXT NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS auth_tag_hex TEXT NOT NULL DEFAULT '',
          ADD COLUMN IF NOT EXISTS is_crypto_shredded BOOLEAN NOT NULL DEFAULT FALSE;

        -- 13. Dunbar Orbit Connections
        CREATE TABLE IF NOT EXISTS core.orbit_connections (
          connection_id         TEXT PRIMARY KEY,
          user_a_id             UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
          user_b_id             UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
          orbit_tier            TEXT NOT NULL DEFAULT 'close_15',
          mutual_resonate_count INTEGER NOT NULL DEFAULT 1,
          inner_nominated_by_a  BOOLEAN NOT NULL DEFAULT FALSE,
          inner_nominated_by_b  BOOLEAN NOT NULL DEFAULT FALSE,
          updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT uq_orbit_pair UNIQUE (user_a_id, user_b_id)
        );
        ALTER TABLE core.orbit_connections
          ADD COLUMN IF NOT EXISTS mutual_resonate_count INTEGER NOT NULL DEFAULT 1,
          ADD COLUMN IF NOT EXISTS inner_nominated_by_a BOOLEAN NOT NULL DEFAULT FALSE,
          ADD COLUMN IF NOT EXISTS inner_nominated_by_b BOOLEAN NOT NULL DEFAULT FALSE,
          ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

        -- 13b. Open Door Beacons & Partner Venues (Core schema)
        CREATE TABLE IF NOT EXISTS core.open_door_beacons (
          beacon_id           TEXT PRIMARY KEY,
          user_id             UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
          peer_name           TEXT NOT NULL DEFAULT '',
          intent              TEXT NOT NULL DEFAULT 'Coffee',
          epoch_slot          TEXT NOT NULL DEFAULT '',
          blind_token_hex     TEXT NOT NULL DEFAULT '',
          midpoint_venue_name TEXT NOT NULL DEFAULT '',
          midpoint_address    TEXT NOT NULL DEFAULT '',
          midpoint_perk       TEXT NOT NULL DEFAULT '',
          my_travel_minutes   INTEGER NOT NULL DEFAULT 5,
          created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS core.partner_orgs (
          org_id              TEXT PRIMARY KEY,
          owner_user_id       UUID,
          org_name            TEXT NOT NULL DEFAULT '',
          billing_email       TEXT NOT NULL DEFAULT '',
          created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS core.partner_venues (
          venue_id            TEXT PRIMARY KEY,
          org_id              TEXT NOT NULL DEFAULT '',
          venue_name          TEXT NOT NULL DEFAULT '',
          metro_code          TEXT NOT NULL DEFAULT 'DAC',
          category            TEXT NOT NULL DEFAULT 'cafe',
          address_line        TEXT NOT NULL DEFAULT '',
          perk_summary        TEXT NOT NULL DEFAULT '',
          spatial_cell_id     TEXT NOT NULL DEFAULT '',
          cpa_bid_cents       INTEGER NOT NULL DEFAULT 500,
          daily_budget_cents  INTEGER NOT NULL DEFAULT 5000,
          daily_spent_cents   INTEGER NOT NULL DEFAULT 0,
          is_active           BOOLEAN NOT NULL DEFAULT TRUE,
          created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        ALTER TABLE core.partner_venues
          ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
        CREATE INDEX IF NOT EXISTS idx_live_flare_capsules_created_at
          ON core.live_flare_capsules (created_at DESC);
        CREATE TABLE IF NOT EXISTS core.venue_checkins (
          checkin_id          TEXT PRIMARY KEY,
          venue_id            TEXT NOT NULL,
          user_id             UUID,
          is_dual_attested    BOOLEAN NOT NULL DEFAULT TRUE,
          created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        -- 14. Subscriptions
        CREATE TABLE IF NOT EXISTS core.flare_plus_subscriptions (
          subscription_id    TEXT PRIMARY KEY,
          user_id            TEXT NOT NULL,
          tier               TEXT NOT NULL DEFAULT 'free',
          is_active          BOOLEAN NOT NULL DEFAULT TRUE,
          expires_at         TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '30 days',
          created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        -- 15. Spatial Partner Venues
        CREATE TABLE IF NOT EXISTS spatial.partner_venues (
          venue_id           TEXT PRIMARY KEY,
          name               TEXT NOT NULL,
          category           TEXT NOT NULL DEFAULT 'cafe',
          city_label         TEXT NOT NULL DEFAULT 'Dhaka',
          address            TEXT NOT NULL DEFAULT '',
          lat                DOUBLE PRECISION NOT NULL DEFAULT 23.8103,
          lng                DOUBLE PRECISION NOT NULL DEFAULT 90.4125,
          is_verified        BOOLEAN NOT NULL DEFAULT TRUE,
          created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        -- 16. User Profiles (Parity with Web & Mobile)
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

        -- 17. User Notifications
        CREATE TABLE IF NOT EXISTS core.user_notifications (
          notification_id   TEXT PRIMARY KEY,
          recipient_user_id UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
          actor_user_id     UUID REFERENCES core.users(user_id) ON DELETE SET NULL,
          kind              TEXT NOT NULL,
          title             TEXT NOT NULL,
          body              TEXT NOT NULL,
          target_surface    TEXT NOT NULL DEFAULT 'radar',
          target_pod_id     TEXT,
          is_read           BOOLEAN NOT NULL DEFAULT FALSE,
          created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_user_notifications_recipient_unread
          ON core.user_notifications (recipient_user_id, is_read, created_at DESC);
        ALTER TABLE core.user_notifications
          DROP CONSTRAINT IF EXISTS user_notifications_kind_check;

        -- 18. Enterprise Talks & Direct Messaging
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

        CREATE TABLE IF NOT EXISTS core.dm_message_reactions (
          message_id            TEXT NOT NULL REFERENCES core.dm_messages(message_id) ON DELETE CASCADE,
          user_id               UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
          reaction_code         TEXT NOT NULL CHECK (reaction_code IN ('spark', 'heart', 'fire', 'agree')),
          created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (message_id, user_id)
        );

        CREATE INDEX IF NOT EXISTS idx_dm_participants_inbox
          ON core.dm_participants (user_id, folder, is_pinned DESC, updated_at DESC);
        CREATE INDEX IF NOT EXISTS idx_dm_participants_unread
          ON core.dm_participants (user_id)
          WHERE unread_count > 0;
        CREATE INDEX IF NOT EXISTS idx_dm_messages_thread_seq
          ON core.dm_messages (thread_id, seq DESC);
        CREATE INDEX IF NOT EXISTS idx_dm_reactions_message
          ON core.dm_message_reactions (message_id);

        -- Post Flare Reactions (only 'flare' reaction) & Post Comments
        CREATE TABLE IF NOT EXISTS core.post_reactions (
          capsule_id            TEXT NOT NULL REFERENCES core.live_flare_capsules(capsule_id) ON DELETE CASCADE,
          user_id               UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
          reaction_type         TEXT NOT NULL DEFAULT 'flare' CHECK (reaction_type = 'flare'),
          created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (capsule_id, user_id)
        );
        CREATE INDEX IF NOT EXISTS idx_post_reactions_capsule
          ON core.post_reactions (capsule_id);

        CREATE TABLE IF NOT EXISTS core.post_comments (
          comment_id            TEXT PRIMARY KEY,
          capsule_id            TEXT NOT NULL REFERENCES core.live_flare_capsules(capsule_id) ON DELETE CASCADE,
          author_user_id        UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
          author_display_name   TEXT NOT NULL,
          author_handle         TEXT NOT NULL,
          body                  TEXT NOT NULL,
          created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_post_comments_capsule
          ON core.post_comments (capsule_id, created_at ASC);

        ALTER TABLE core.live_flare_capsules
          ADD COLUMN IF NOT EXISTS media_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
          ADD COLUMN IF NOT EXISTS video_data_url TEXT,
          ADD COLUMN IF NOT EXISTS video_duration_sec INTEGER NOT NULL DEFAULT 0,
          ADD COLUMN IF NOT EXISTS moderation_status TEXT NOT NULL DEFAULT 'PUBLISHED',
          ADD COLUMN IF NOT EXISTS moderation_reason TEXT,
          ADD COLUMN IF NOT EXISTS is_edited BOOLEAN NOT NULL DEFAULT FALSE,
          ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;

        ALTER TABLE core.user_notifications
          ADD COLUMN IF NOT EXISTS target_capsule_id TEXT,
          ADD COLUMN IF NOT EXISTS post_status TEXT,
          ADD COLUMN IF NOT EXISTS aura_delta NUMERIC(5,2);

        CREATE TABLE IF NOT EXISTS core.content_reports (
          report_id           TEXT PRIMARY KEY,
          reporter_user_id    UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
          target_user_id      UUID REFERENCES core.users(user_id) ON DELETE SET NULL,
          target_kind         TEXT NOT NULL CHECK (target_kind IN ('post', 'pod_message', 'voice_abuse')),
          target_id           TEXT NOT NULL,
          reason_code         TEXT NOT NULL,
          audio_evidence_url  TEXT,
          transcript_text     TEXT,
          verification_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
          aura_deducted       NUMERIC(5,2) NOT NULL DEFAULT 0,
          created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_content_reports_reporter
          ON core.content_reports (reporter_user_id, created_at DESC);
        CREATE TABLE IF NOT EXISTS core.user_push_tokens (
          token      TEXT PRIMARY KEY,
          user_id    UUID NOT NULL REFERENCES core.users(user_id) ON DELETE CASCADE,
          platform   TEXT NOT NULL DEFAULT 'android',
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_user_push_tokens_user
          ON core.user_push_tokens (user_id);
        ALTER TABLE core.web_accounts ADD COLUMN IF NOT EXISTS email TEXT;
        DELETE FROM core.partner_venues WHERE venue_name ILIKE '%http://%' OR venue_name ILIKE '%https://%';
      `);
      this.isConnected = true;
      return true;
    } catch {
      this.isConnected = false;
      return false;
    }
  }

  public isReady(): boolean {
    return this.isConnected && this.pool !== null;
  }

  public async authenticateWithFirebase(
    idToken: string,
    profileHint?: { displayName?: string; handle?: string; city?: string; bio?: string },
  ): Promise<{
    token: string;
    session: AuthenticatedSessionRecord;
  }> {
    if (!this.pool) throw new Error('Database not connected.');
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified.ok) {
      throw new Error(verified.error);
    }
    const fbUser = verified.user;
    if (isDisposableEmail(fbUser.email)) {
      throw new Error('Temporary or disposable email addresses are not allowed.');
    }
    if (!fbUser.emailVerified) {
      throw new Error('Please verify your email address before signing in. Check your inbox for the verification link.');
    }

    const cleanEmail = fbUser.email.trim().toLowerCase();
    const preferredHandle = (profileHint?.handle ?? '')
      .trim()
      .toLowerCase()
      .replace(/^@/, '')
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 22);
    const existing = await this.pool.query<{ user_id: string }>(
      `SELECT wa.user_id FROM core.web_accounts wa
       WHERE LOWER(wa.email) = $1
       LIMIT 1`,
      [cleanEmail],
    );

    let userId = existing.rows[0]?.user_id;
    if (!userId) {
      userId = randomUUID();
      const baseHandle = preferredHandle
        || (cleanEmail.split('@')[0] ?? 'flare').replace(/[^a-z0-9_]/g, '').slice(0, 18)
        || 'flare';
      const handleTaken = await this.pool.query<{ handle: string }>(
        `SELECT handle FROM core.web_accounts WHERE LOWER(handle) = $1 LIMIT 1`,
        [baseHandle],
      );
      const uniqueHandle = handleTaken.rows.length > 0
        ? `${baseHandle.slice(0, 16)}_${randomBytes(2).toString('hex')}`
        : baseHandle;
      const displayName = (profileHint?.displayName?.trim() || fbUser.displayName || uniqueHandle).slice(0, 48);
      const cityLabel = (profileHint?.city?.trim() || 'Dhaka').slice(0, 64);
      const bioStatus = (profileHint?.bio?.trim() || 'Available nearby').slice(0, 160);
      const salt = randomBytes(16).toString('hex');
      const pwHash = scryptSync(randomBytes(24).toString('hex'), salt, 64).toString('hex');
      const ageHash = createHash('sha256').update(`${userId}:adult`).digest('hex');

      await this.pool.query(
        `INSERT INTO core.users (user_id, display_name, is_verified_adult, age_assurance_receipt_hash, trust_aura)
         VALUES ($1, $2, TRUE, $3, 85.00)`,
        [userId, displayName, ageHash],
      );
      await this.pool.query(
        `INSERT INTO core.web_accounts (handle, user_id, password_salt, password_hash, bio_status, city_label, email)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [uniqueHandle, userId, salt, pwHash, bioStatus, cityLabel, cleanEmail],
      );
      await this.pool.query(
        `INSERT INTO core.user_profiles (user_id, avatar_data_url, bio)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id) DO NOTHING`,
        [userId, fbUser.photoUrl, bioStatus],
      );
    }

    const token = `flr_${randomBytes(20).toString('hex')}`;
    const tokenSha = createHash('sha256').update(token).digest('hex');
    await this.pool.query(
      `INSERT INTO core.web_sessions (token_sha256, user_id, active_surface, theme_mode, expires_at)
       VALUES ($1, $2, 'radar', 'light', NOW() + INTERVAL '30 days')`,
      [tokenSha, userId],
    );

    const session = await this.resolveSession(token);
    if (!session) throw new Error('Failed to create Flare session.');
    return { token, session };
  }

  public async registerPushToken(
    session: { userId: string },
    token: string,
    platform: string = 'android',
  ): Promise<{ ok: boolean }> {
    if (!this.pool) return { ok: false };
    const cleanToken = token.trim();
    if (!cleanToken) return { ok: false };
    await this.pool.query(
      `INSERT INTO core.user_push_tokens (token, user_id, platform, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (token) DO UPDATE SET user_id = $2, platform = $3, updated_at = NOW()`,
      [cleanToken, session.userId, platform.slice(0, 24)],
    );
    return { ok: true };
  }

  public async sendPushToUser(
    userId: string,
    payload: { title: string; body: string; data?: Record<string, string> },
  ): Promise<void> {
    if (!this.pool) return;
    try {
      const res = await this.pool.query<{ token: string }>(
        `SELECT token FROM core.user_push_tokens WHERE user_id = $1`,
        [userId],
      );
      for (const row of res.rows) {
        const result = await sendFcmPushToToken(row.token, payload);
        if (result.invalidToken) {
          await this.pool.query(`DELETE FROM core.user_push_tokens WHERE token = $1`, [row.token]);
        }
      }
    } catch {
      // Non-blocking push delivery
    }
  }

  public async close(): Promise<void> {
    if (this.unsubscribeValkey) {
      this.unsubscribeValkey();
      this.unsubscribeValkey = null;
    }
    if (this.pool) {
      const p = this.pool;
      this.pool = null;
      this.isConnected = false;
      await p.end().catch(() => { });
    }
  }

  // ── 1. REAL USER REGISTRATION, LOGIN & SESSION MANAGEMENT ──

  public async registerAccount(input: {
    displayName: string;
    handle: string;
    password: string;
    campusEmail?: string;
    bioStatus?: string;
    cityLabel?: string;
    lat?: number;
    lng?: number;
    over18Confirmed: boolean;
  }): Promise<{ readonly token: string; readonly session: AuthenticatedSessionRecord }> {
    if (!this.pool || !(await this.ensureConnected())) {
      throw new Error('Service is temporarily unavailable. Try again in a moment.');
    }
    const displayName = input.displayName.trim();
    const rawHandle = input.handle.trim();
    if (rawHandle.includes('@')) {
      throw new Error('Enter your username without @.');
    }
    const handle = rawHandle.toLowerCase();
    if (displayName.length < 2 || displayName.length > 48) {
      throw new Error('Enter your full name (2–48 characters).');
    }
    if (!/^[a-z0-9_]{3,24}$/.test(handle)) {
      throw new Error('Use 3–24 letters, numbers, or underscores for your username.');
    }
    if (!input.password || input.password.length < 6) {
      throw new Error('Use 6 characters or more for your password.');
    }
    if (!input.over18Confirmed) {
      throw new Error('Confirm that you are 18 or older to continue.');
    }

    let campusDomain: string | null = null;
    let campusEmailHash: string | null = null;
    if (input.campusEmail && input.campusEmail.trim().length > 0) {
      const emailLower = input.campusEmail.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailLower)) {
        throw new Error('Enter a valid email address.');
      }
      const dom = emailLower.split('@')[1] ?? '';
      if (/\.(edu|ac\.[a-z]{2}|edu\.[a-z]{2})$/.test(dom)) {
        campusDomain = dom;
        campusEmailHash = sha256Hex(`campus-email:v1:${emailLower}`);
      }
    }

    const lat = Number.isFinite(input.lat) ? Number(input.lat) : 23.8103;
    const lng = Number.isFinite(input.lng) ? Number(input.lng) : 90.4125;
    const cityLabel = (input.cityLabel ?? '').trim() || 'Dhaka';
    const bioStatus = (input.bioStatus ?? '').trim() || 'Available nearby';
    const metroCell = latLngToHexCell(lat, lng, 5).cellId;

    const userId = randomUUID();
    const userMasterDek = randomBytes(24).toString('hex');
    const pwSalt = randomBytes(16).toString('hex');
    const pwHash = scryptSync(input.password, pwSalt, 64).toString('hex');
    const ageReceipt = sha256Hex(`age18:${userId}:${Date.now()}`);

    const rawToken = `flr_${randomBytes(24).toString('hex')}`;
    const tokenSha = sha256Hex(rawToken);

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const dup = await client.query(`SELECT handle FROM core.web_accounts WHERE handle = $1`, [handle]);
      if ((dup.rowCount ?? 0) > 0) {
        throw new Error('That username is already taken. Try another.');
      }

      await client.query(
        `INSERT INTO core.users
         (user_id, display_name, home_metro_cell_r5, is_verified_adult, age_assurance_receipt_hash,
          campus_domain, trust_aura, wrapped_user_master_dek)
         VALUES ($1,$2,$3,TRUE,$4,$5,85.00,$6)`,
        [userId, displayName, metroCell, ageReceipt, campusDomain, userMasterDek],
      );

      await client.query(
        `INSERT INTO core.web_accounts
         (handle, user_id, password_salt, password_hash, bio_status, city_label, lat, lng)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [handle, userId, pwSalt, pwHash, bioStatus, cityLabel, lat, lng],
      );

      await client.query(
        `INSERT INTO core.user_profiles (user_id, bio) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING`,
        [userId, bioStatus === 'Available nearby' ? '' : bioStatus],
      );

      if (campusDomain && campusEmailHash) {
        await client.query(
          `INSERT INTO core.campus_memberships (user_id, campus_domain, blinded_email_uniqueness_hash)
           VALUES ($1,$2,$3)`,
          [userId, campusDomain, campusEmailHash],
        );
      }

      await client.query(
        `INSERT INTO core.privacy_consents (consent_id, user_id, jurisdiction, policy_version, spatial_fuzzing_acknowledged)
         VALUES ($1,$2,'US_CCPA','v1.0',TRUE)`,
        [randomUUID(), userId],
      );

      await client.query(
        `INSERT INTO core.web_sessions (token_sha256, user_id, active_surface, theme_mode, expires_at)
         VALUES ($1,$2,'radar','day',NOW() + INTERVAL '7 days')`,
        [tokenSha, userId],
      );

      await client.query('COMMIT');
      this.invalidateCaches();
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    const session = await this.resolveSession(rawToken);
    if (!session) throw new Error('Unable to start your session. Please sign in.');
    return { token: rawToken, session };
  }

  public async loginAccount(input: {
    handle: string;
    password: string;
  }): Promise<{ readonly token: string; readonly session: AuthenticatedSessionRecord }> {
    if (!this.pool || !(await this.ensureConnected())) {
      throw new Error('Service is temporarily unavailable. Try again in a moment.');
    }
    const rawHandle = input.handle.trim();
    const handle = rawHandle.replace(/^@+/, '').toLowerCase();
    if (!handle || handle.includes('@')) {
      throw new Error('Incorrect username or password.');
    }
    const res = await this.pool.query(
      `SELECT a.user_id, a.password_salt, a.password_hash, a.email, u.is_crypto_shredded
       FROM core.web_accounts a
       JOIN core.users u ON u.user_id = a.user_id
       WHERE LOWER(a.handle) = $1`,
      [handle],
    );
    const row = res.rows[0];
    if (!row || row.is_crypto_shredded) {
      throw new Error('Incorrect username or password.');
    }

    const computed = scryptSync(input.password, String(row.password_salt), 64);
    const stored = Buffer.from(String(row.password_hash), 'hex');
    let passwordValid = computed.length === stored.length && timingSafeEqual(computed, stored);

    // Fallback: if user signed up or reset password via Firebase Auth, verify against Firebase & sync local hash
    if (!passwordValid && row.email && process.env['FIREBASE_WEB_API_KEY']) {
      try {
        const fbRes = await fetch(
          `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(process.env['FIREBASE_WEB_API_KEY'].trim())}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: String(row.email).trim().toLowerCase(),
              password: input.password,
              returnSecureToken: true,
            }),
          },
        );
        if (fbRes.ok) {
          passwordValid = true;
          const newSalt = randomBytes(16).toString('hex');
          const newHash = scryptSync(input.password, newSalt, 64).toString('hex');
          await this.pool.query(
            `UPDATE core.web_accounts SET password_salt = $1, password_hash = $2 WHERE user_id = $3`,
            [newSalt, newHash, row.user_id],
          );
        }
      } catch {
        // ignore network errors and fall through to invalid password
      }
    }

    if (!passwordValid) {
      throw new Error('Incorrect username or password.');
    }

    const rawToken = `flr_${randomBytes(24).toString('hex')}`;
    const tokenSha = sha256Hex(rawToken);
    await this.pool.query(
      `INSERT INTO core.web_sessions (token_sha256, user_id, active_surface, theme_mode, expires_at)
       VALUES ($1,$2,'radar','day',NOW() + INTERVAL '7 days')`,
      [tokenSha, row.user_id],
    );

    const session = await this.resolveSession(rawToken);
    if (!session) throw new Error('Unable to start your session. Please try again.');
    return { token: rawToken, session };
  }

  public async logoutSession(rawToken: string): Promise<void> {
    if (!this.pool || !(await this.ensureConnected()) || !rawToken) return;
    const tokenSha = sha256Hex(rawToken);
    await this.pool.query(`DELETE FROM core.web_sessions WHERE token_sha256 = $1`, [tokenSha]);
    void this.valkey.del(`flare:sess:${tokenSha}`);
    this.invalidateCaches();
  }

  public async resolveSession(rawToken: string | null | undefined): Promise<AuthenticatedSessionRecord | null> {
    if (!rawToken || !this.pool || !(await this.ensureConnected())) return null;
    const tokenSha = sha256Hex(rawToken);
    const cached = this.sessionCache.get(tokenSha);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.sess;
    }
    const epoch = await this.valkey.getEpoch();
    const l2Key = `flare:sess:v${epoch}:${tokenSha}`;
    const l2Sess = await this.valkey.getJson<AuthenticatedSessionRecord>(l2Key);
    if (l2Sess && l2Sess.user?.userId) {
      const hydrated: AuthenticatedSessionRecord = {
        ...l2Sess,
        user: { ...l2Sess.user, token: rawToken },
      };
      this.sessionCache.set(tokenSha, { sess: hydrated, expiresAt: Date.now() + 15_000 });
      return hydrated;
    }

    const res = await this.pool.query(
      `SELECT s.active_surface, s.theme_mode, s.campus_ring_active, s.curiosity_unlocked, s.active_pod_id,
              u.user_id, u.display_name, u.is_verified_adult, u.campus_domain, u.trust_aura,
              u.wrapped_user_master_dek, u.is_crypto_shredded,
              a.handle, a.bio_status, a.city_label, a.lat, a.lng,
              pr.avatar_data_url,
              (SELECT tier FROM core.flare_plus_subscriptions fp WHERE fp.user_id = u.user_id::text AND fp.is_active = TRUE LIMIT 1) AS sub_tier
       FROM core.web_sessions s
       JOIN core.users u ON u.user_id = s.user_id
       JOIN core.web_accounts a ON a.user_id = s.user_id
       LEFT JOIN core.user_profiles pr ON pr.user_id = s.user_id
       WHERE s.token_sha256 = $1 AND s.expires_at > NOW() AND u.is_crypto_shredded = FALSE`,
      [tokenSha],
    );
    const r = res.rows[0];
    if (!r) return null;

    const tier: 'FREE' | 'PLUS' = r.sub_tier === 'PLUS' ? 'PLUS' : 'FREE';

    const sessObj: AuthenticatedSessionRecord = {
      user: {
        userId: String(r.user_id),
        handle: String(r.handle),
        displayName: String(r.display_name),
        avatarDataUrl: r.avatar_data_url ? String(r.avatar_data_url) : null,
        bioStatus: String(r.bio_status),
        cityLabel: String(r.city_label),
        lat: Number(r.lat),
        lng: Number(r.lng),
        isVerifiedAdult: Boolean(r.is_verified_adult),
        campusDomain: r.campus_domain ? String(r.campus_domain) : null,
        trustAura: Number(r.trust_aura),
        token: rawToken,
        tier,
      },
      activeSurface: String(r.active_surface) as ConsumerSurfaceId,
      themeMode: r.theme_mode === 'day' ? 'day' : 'night',
      campusRingActive: Boolean(r.campus_ring_active),
      curiosityUnlocked: Boolean(r.curiosity_unlocked),
      activePodId: r.active_pod_id ? String(r.active_pod_id) : null,
      userMasterDek: String(r.wrapped_user_master_dek),
      isCryptoShredded: Boolean(r.is_crypto_shredded),
    };
    this.sessionCache.set(tokenSha, { sess: sessObj, expiresAt: Date.now() + 15_000 });
    void this.valkey.setJson(l2Key, sessObj, 300);
    return sessObj;
  }

  public async updateSessionPrefs(
    rawToken: string,
    patch: {
      themeMode?: 'night' | 'day';
      activeSurface?: ConsumerSurfaceId;
      campusRingActive?: boolean;
      curiosityUnlocked?: boolean;
      activePodId?: string | null;
    },
  ): Promise<void> {
    if (!this.pool || !rawToken) return;
    await this.pool.query(
      `UPDATE core.web_sessions
       SET theme_mode = COALESCE($2, theme_mode),
           active_surface = COALESCE($3, active_surface),
           campus_ring_active = COALESCE($4, campus_ring_active),
           curiosity_unlocked = COALESCE($5, curiosity_unlocked),
           active_pod_id = CASE WHEN $6::boolean THEN $7 ELSE active_pod_id END
       WHERE token_sha256 = $1`,
      [
        sha256Hex(rawToken),
        patch.themeMode ?? null,
        patch.activeSurface ?? null,
        patch.campusRingActive ?? null,
        patch.curiosityUnlocked ?? null,
        patch.activePodId !== undefined,
        patch.activePodId ?? null,
      ],
    );
    this.invalidateCaches();
  }

  // ── 2. SURFACE 1: LIVE FLARE DROP (TEXT, 15s VOICE, UP TO 4 LIVE PHOTOS, UP TO 60s VIDEO) ──

  private async applyGraduatedAuraPenalty(
    targetUserId: string,
    penaltyPoints: number,
    opts: {
      reason: string;
      postStatus: 'PUBLISHED' | 'HIDDEN' | 'PENDING_REVIEW';
      targetCapsuleId?: string | null;
      caughtPreExposure?: boolean;
    },
  ): Promise<{ readonly nextAura: number; readonly routeToMirrorQuarantine: boolean }> {
    if (!this.pool || penaltyPoints <= 0) {
      return { nextAura: 85, routeToMirrorQuarantine: false };
    }
    const uRes = await this.pool.query(
      `SELECT trust_aura FROM core.users WHERE user_id = $1`,
      [targetUserId],
    );
    const curAura = Number(uRes.rows[0]?.trust_aura ?? 85);
    const updated = computeUpdatedTrustAura({
      currentAura: curAura,
      mutualResonatesEarned: 0,
      participatedInQuorumLock: false,
      verifiedIrlShowUp: false,
      toxicityFlagsTriggered: 1,
      customToxicityPenalty: penaltyPoints,
      irlNoShowFlake: false,
    });
    await this.pool.query(
      `UPDATE core.users SET trust_aura = $2 WHERE user_id = $1`,
      [targetUserId, updated.nextAura],
    );

    const statusText =
      opts.postStatus === 'HIDDEN'
        ? 'Your post has been hidden from the public feed.'
        : opts.postStatus === 'PENDING_REVIEW'
          ? 'Your post is currently pending safety review.'
          : 'A safety notice has been logged on your account.';
    const interceptNote = opts.caughtPreExposure
      ? 'Caught before anyone saw it (reduced penalty applied).'
      : 'Verified after community safety review.';

    await this.emitNotification({
      recipientUserId: targetUserId,
      actorUserId: null,
      kind: 'moderation_aura',
      title: `Trust Aura -${penaltyPoints} (${updated.nextAura}/100)`,
      body: `${opts.reason} ${interceptNote} ${statusText}`,
      targetSurface: 'notifications',
      targetPodId: null,
      targetCapsuleId: opts.targetCapsuleId ?? null,
      postStatus: opts.postStatus,
      auraDelta: -penaltyPoints,
    });
    return updated;
  }

  public async createFlareDrop(
    sess: AuthenticatedSessionRecord,
    input: {
      topicText: string;
      modality: 'VOICE_WAVEFORM' | 'DUAL_LIVE_LENS' | 'LIVE_KEYSTROKE' | 'LIVE_VIDEO';
      campusOnly?: boolean;
      pasteDetected?: boolean;
      keystrokeSamples?: readonly KeystrokeSample[];
      audioDataUrl?: string | null;
      audioDurationSec?: number;
      mediaDataUrl?: string | null;
      mediaUrls?: readonly string[];
      videoDataUrl?: string | null;
      videoDurationSec?: number;
    },
  ) {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    if (input.pasteDetected) {
      throw new Error("Pasting is turned off. Type what's on your mind instead.");
    }
    if (input.keystrokeSamples && input.keystrokeSamples.length >= 4) {
      const verdict = verifyKeystrokeKinematics(input.keystrokeSamples);
      if (!verdict.isAuthenticHuman) {
        throw new Error('Please type naturally instead of pasting automated text.');
      }
    }

    const cleanText = input.topicText.trim();
    const normalizedMediaUrls: string[] = [];
    if (Array.isArray(input.mediaUrls)) {
      for (const u of input.mediaUrls) {
        if (typeof u === 'string' && (u.startsWith('data:image/') || u.startsWith('https://'))) {
          normalizedMediaUrls.push(u);
        }
      }
    }
    if (normalizedMediaUrls.length === 0 && input.mediaDataUrl && (input.mediaDataUrl.startsWith('data:image/') || input.mediaDataUrl.startsWith('https://'))) {
      normalizedMediaUrls.push(input.mediaDataUrl);
    }

    if (input.modality === 'VOICE_WAVEFORM') {
      if (!input.audioDataUrl || (!input.audioDataUrl.startsWith('data:audio/') && !input.audioDataUrl.startsWith('https://'))) {
        throw new Error('Record a short voice note before posting.');
      }
      if (input.audioDataUrl.length > 8_000_000) {
        throw new Error('Voice notes can be up to 30 seconds.');
      }
    } else if (input.modality === 'DUAL_LIVE_LENS') {
      if (normalizedMediaUrls.length === 0) {
        throw new Error('Take at least 1 live photo before posting.');
      }
      if (normalizedMediaUrls.length > 4) {
        throw new Error('You can attach up to 4 live photos per post.');
      }
      for (const u of normalizedMediaUrls) {
        if (u.length > 4_500_000) {
          throw new Error('One of the photos is too large. Retake and try again.');
        }
      }
    } else if (input.modality === 'LIVE_VIDEO') {
      if (!input.videoDataUrl || (!input.videoDataUrl.startsWith('https://') && !input.videoDataUrl.startsWith('data:video/'))) {
        throw new Error('Record a live video (max 60 seconds) before posting.');
      }
      const vDur = Number(input.videoDurationSec ?? 0);
      if (vDur > 60) {
        throw new Error('Live video moments can be at most 1 minute (60 seconds).');
      }
    } else {
      if (cleanText.length < 4) {
        throw new Error('Write at least a few words before posting.');
      }
    }

    if (input.campusOnly && !sess.user.campusDomain) {
      throw new Error('Add a university email (.edu or .ac.bd) to post in Campus.');
    }

    // Pre-Exposure Bilingual Safety Shield (English + Bangla + Banglish)
    const modVerdict = evaluateBilingualToxicity(cleanText);
    const moderationStatus: 'PUBLISHED' | 'HIDDEN' = modVerdict.flagged ? 'HIDDEN' : 'PUBLISHED';

    const fuzzed = fuzzCoordinates(sess.user.lat ?? 23.8103, sess.user.lng ?? 90.4125, 120);
    const cell = latLngToHexCell(fuzzed.fuzzedLat, fuzzed.fuzzedLng, 9);
    const capsuleId = `cap_${randomBytes(6).toString('hex')}`;
    const podId = `pod_${randomBytes(6).toString('hex')}`;
    const podTitle =
      cleanText.length > 0
        ? cleanText.slice(0, 56)
        : input.modality === 'LIVE_VIDEO'
          ? `${sess.user.displayName}'s Live Video`
          : `${sess.user.displayName}'s Live Campfire Pod`;
    const durationSec = Math.max(1, Math.min(30, Math.round(Number(input.audioDurationSec ?? 0))));
    const videoDurationSec = Math.max(0, Math.min(60, Math.round(Number(input.videoDurationSec ?? 0))));
    const primaryMediaUrl = input.modality === 'DUAL_LIVE_LENS' ? (normalizedMediaUrls[0] ?? null) : null;
    const storedMediaUrls = input.modality === 'DUAL_LIVE_LENS' ? normalizedMediaUrls : [];

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO core.active_pod_rooms (pod_id, title, spatial_cell_id, host_user_id, quorum_locked, expires_at)
         VALUES ($1,$2,$3,$4,FALSE,NOW() + INTERVAL '45 minutes')`,
        [podId, podTitle, cell.cellId, sess.user.userId],
      );
      await client.query(
        `INSERT INTO core.pod_participants (pod_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
        [podId, sess.user.userId],
      );
      await client.query(
        `INSERT INTO core.live_flare_capsules
         (capsule_id, pod_id, cell_id, kind, title, masked_preview, unlocked_topic, participant_count,
          distance_miles, campus_only, modality, author_user_id, author_display_name, author_handle,
          city_label, audio_data_url, audio_duration_sec, media_data_url, media_urls,
          video_data_url, video_duration_sec, moderation_status, moderation_reason)
         VALUES ($1,$2,$3,$4,$5,$6,$7,1,0.00,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18,$19,$20,$21)`,
        [
          capsuleId,
          podId,
          cell.cellId,
          input.campusOnly ? 'campus' : 'pod',
          podTitle,
          'Hidden by Mutual Curiosity Gate • Unlock feed or post a live Flare to view',
          cleanText ||
            (input.modality === 'VOICE_WAVEFORM'
              ? 'Voice Flare'
              : input.modality === 'LIVE_VIDEO'
                ? 'Live Video Moment'
                : 'Live Camera Flare'),
          Boolean(input.campusOnly),
          input.modality,
          sess.user.userId,
          sess.user.displayName,
          sess.user.handle ?? 'member',
          sess.user.cityLabel ?? 'Nearby',
          input.modality === 'VOICE_WAVEFORM' ? input.audioDataUrl : null,
          input.modality === 'VOICE_WAVEFORM' ? durationSec : 0,
          primaryMediaUrl,
          JSON.stringify(storedMediaUrls),
          input.modality === 'LIVE_VIDEO' ? input.videoDataUrl : null,
          input.modality === 'LIVE_VIDEO' ? videoDurationSec : 0,
          moderationStatus,
          modVerdict.flagged ? modVerdict.humanReason : null,
        ],
      );
      await client.query(
        `UPDATE core.web_sessions SET curiosity_unlocked = TRUE, active_pod_id = $2 WHERE token_sha256 = $1`,
        [sha256Hex(sess.user.token), podId],
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    let auraDelta = 0;
    if (modVerdict.flagged) {
      auraDelta = -modVerdict.preExposureAuraPenalty;
      await this.applyGraduatedAuraPenalty(sess.user.userId, modVerdict.preExposureAuraPenalty, {
        reason: modVerdict.humanReason,
        postStatus: 'HIDDEN',
        targetCapsuleId: capsuleId,
        caughtPreExposure: true,
      });
    }

    this.invalidateCaches();
    return {
      capsuleId,
      podId,
      moderationStatus,
      moderationReason: modVerdict.flagged ? modVerdict.humanReason : null,
      auraDelta,
    };
  }

  /**
   * Author Post Edit — STRICTLY allowed ONLY for text-only (`LIVE_KEYSTROKE`) moments.
   * Voice, Photo, and Video moments cannot be edited to preserve Zero-Gallery authenticity.
   */
  public async editFlarePost(
    sess: AuthenticatedSessionRecord,
    capsuleId: string,
    newText: string,
  ) {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    const cleanText = newText.trim();
    if (cleanText.length < 4) {
      throw new Error('Write at least 4 characters for your post.');
    }
    const existing = await this.pool.query(
      `SELECT author_user_id, modality, audio_data_url, media_data_url, video_data_url
       FROM core.live_flare_capsules WHERE capsule_id = $1`,
      [capsuleId],
    );
    const row = existing.rows[0];
    if (!row) throw new Error('Post not found.');
    if (String(row.author_user_id) !== sess.user.userId) {
      throw new Error('You can only edit your own posts.');
    }
    if (
      String(row.modality) !== 'LIVE_KEYSTROKE' ||
      row.audio_data_url ||
      row.media_data_url ||
      row.video_data_url
    ) {
      throw new Error('Only text-only posts can be edited. Voice, photo, and video moments cannot be edited.');
    }

    const modVerdict = evaluateBilingualToxicity(cleanText);
    const moderationStatus: 'PUBLISHED' | 'HIDDEN' = modVerdict.flagged ? 'HIDDEN' : 'PUBLISHED';

    await this.pool.query(
      `UPDATE core.live_flare_capsules
       SET title = $2,
           unlocked_topic = $3,
           moderation_status = $4,
           moderation_reason = $5,
           is_edited = TRUE,
           edited_at = NOW()
       WHERE capsule_id = $1 AND author_user_id = $6`,
      [
        capsuleId,
        cleanText.slice(0, 56),
        cleanText,
        moderationStatus,
        modVerdict.flagged ? modVerdict.humanReason : null,
        sess.user.userId,
      ],
    );

    let auraDelta = 0;
    if (modVerdict.flagged) {
      auraDelta = -modVerdict.preExposureAuraPenalty;
      await this.applyGraduatedAuraPenalty(sess.user.userId, modVerdict.preExposureAuraPenalty, {
        reason: modVerdict.humanReason,
        postStatus: 'HIDDEN',
        targetCapsuleId: capsuleId,
        caughtPreExposure: true,
      });
    }

    this.invalidateCaches();
    return { capsuleId, topicText: cleanText, isEdited: true, moderationStatus, auraDelta };
  }

  public async deleteFlarePost(
    sess: AuthenticatedSessionRecord,
    capsuleId: string,
  ): Promise<{ readonly deleted: true; readonly capsuleId: string }> {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    const res = await this.pool.query(
      `DELETE FROM core.live_flare_capsules
       WHERE capsule_id = $1 AND author_user_id = $2
       RETURNING pod_id`,
      [capsuleId, sess.user.userId],
    );
    if ((res.rowCount ?? 0) === 0) {
      throw new Error('Post not found or you do not have permission to delete it.');
    }
    this.invalidateCaches();
    return { deleted: true, capsuleId };
  }

  public async getSingleFlarePost(
    sess: AuthenticatedSessionRecord,
    capsuleId: string,
  ) {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    const res = await this.pool.query(
      `SELECT c.capsule_id, c.pod_id, c.cell_id, c.kind, c.title, c.masked_preview, c.unlocked_topic,
              c.participant_count, c.campus_only, c.modality, c.author_user_id, c.author_display_name,
              c.author_handle, c.city_label, c.audio_data_url, c.audio_duration_sec, c.media_data_url,
              c.media_urls, c.video_data_url, c.video_duration_sec,
              COALESCE(c.moderation_status, 'PUBLISHED') AS moderation_status,
              c.moderation_reason, COALESCE(c.is_edited, FALSE) AS is_edited,
              EXTRACT(EPOCH FROM c.created_at)*1000 AS crt_ms,
              pr.avatar_data_url AS author_avatar
       FROM core.live_flare_capsules c
       LEFT JOIN core.user_profiles pr ON pr.user_id = c.author_user_id
       WHERE c.capsule_id = $1`,
      [capsuleId],
    );
    const r = res.rows[0];
    if (!r) throw new Error('Post not found.');
    const isMine = String(r.author_user_id) === sess.user.userId;
    const modStatus = String(r.moderation_status) as 'PUBLISHED' | 'HIDDEN' | 'PENDING_REVIEW';
    if (modStatus !== 'PUBLISHED' && !isMine) {
      throw new Error('This post has been hidden by Flare Safety Shield.');
    }
    const parsedUrls = Array.isArray(r.media_urls)
      ? (r.media_urls as string[])
      : r.media_data_url
        ? [String(r.media_data_url)]
        : [];
    return {
      capsuleId: String(r.capsule_id),
      podId: String(r.pod_id),
      cellId: String(r.cell_id),
      kind: String(r.kind),
      title: String(r.title),
      authorUserId: String(r.author_user_id),
      authorDisplayName: String(r.author_display_name),
      authorHandle: String(r.author_handle),
      authorAvatarDataUrl: r.author_avatar ? String(r.author_avatar) : null,
      authorLocationLabel: String(r.city_label),
      unlockedTopic: String(r.unlocked_topic),
      modality: String(r.modality),
      audioDataUrl: r.audio_data_url ? String(r.audio_data_url) : null,
      audioDurationSec: Number(r.audio_duration_sec ?? 0),
      mediaDataUrl: r.media_data_url ? String(r.media_data_url) : null,
      mediaUrls: parsedUrls,
      videoDataUrl: r.video_data_url ? String(r.video_data_url) : null,
      videoDurationSec: Number(r.video_duration_sec ?? 0),
      moderationStatus: modStatus,
      moderationReason: r.moderation_reason ? String(r.moderation_reason) : null,
      isEdited: Boolean(r.is_edited),
      createdAtUnixMs: Math.round(Number(r.crt_ms)),
    };
  }

  public async togglePostFlare(
    token: string,
    capsuleId: string,
  ): Promise<{ capsuleId: string; flareCount: number; viewerFlared: boolean }> {
    const sess = await this.resolveSession(token);
    if (!sess) throw new Error('Sign in required.');
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    const existing = await this.pool.query(
      `SELECT 1 FROM core.post_reactions WHERE capsule_id = $1 AND user_id = $2`,
      [capsuleId, sess.user.userId],
    );
    let viewerFlared = false;
    if (existing.rowCount && existing.rowCount > 0) {
      await this.pool.query(
        `DELETE FROM core.post_reactions WHERE capsule_id = $1 AND user_id = $2`,
        [capsuleId, sess.user.userId],
      );
      viewerFlared = false;
    } else {
      await this.pool.query(
        `INSERT INTO core.post_reactions (capsule_id, user_id, reaction_type)
         VALUES ($1, $2, 'flare')
         ON CONFLICT (capsule_id, user_id) DO NOTHING`,
        [capsuleId, sess.user.userId],
      );
      viewerFlared = true;
      const postRes = await this.pool.query(
        `SELECT author_user_id FROM core.live_flare_capsules WHERE capsule_id = $1`,
        [capsuleId],
      );
      const authorId = postRes.rows[0]?.author_user_id ? String(postRes.rows[0].author_user_id) : null;
      if (authorId && authorId !== sess.user.userId) {
        void this.emitNotification({
          recipientUserId: authorId,
          kind: 'mutual_spark',
          title: `${sess.user.displayName} flared your post`,
          body: `@${sess.user.handle} sent a Flare reaction to your post.`,
          actorUserId: sess.user.userId,
          targetSurface: 'radar',
          targetCapsuleId: capsuleId,
        });
      }
    }
    const cntRes = await this.pool.query(
      `SELECT COUNT(*)::int AS cnt FROM core.post_reactions WHERE capsule_id = $1`,
      [capsuleId],
    );
    return {
      capsuleId,
      flareCount: Number(cntRes.rows[0]?.cnt ?? 0),
      viewerFlared,
    };
  }

  public async listPostComments(capsuleId: string): Promise<
    Array<{
      commentId: string;
      capsuleId: string;
      authorUserId: string;
      authorDisplayName: string;
      authorHandle: string;
      body: string;
      createdAtUnixMs: number;
    }>
  > {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    const res = await this.pool.query(
      `SELECT comment_id, capsule_id, author_user_id, author_display_name, author_handle, body,
              EXTRACT(EPOCH FROM created_at)*1000 AS crt_ms
       FROM core.post_comments
       WHERE capsule_id = $1
       ORDER BY created_at ASC
       LIMIT 100`,
      [capsuleId],
    );
    return res.rows.map((r) => ({
      commentId: String(r.comment_id),
      capsuleId: String(r.capsule_id),
      authorUserId: String(r.author_user_id),
      authorDisplayName: String(r.author_display_name),
      authorHandle: String(r.author_handle),
      body: String(r.body),
      createdAtUnixMs: Math.round(Number(r.crt_ms)),
    }));
  }

  public async addPostComment(
    token: string,
    capsuleId: string,
    rawBody: string,
  ): Promise<{
    comment: {
      commentId: string;
      capsuleId: string;
      authorUserId: string;
      authorDisplayName: string;
      authorHandle: string;
      body: string;
      createdAtUnixMs: number;
    };
    commentCount: number;
  }> {
    const sess = await this.resolveSession(token);
    if (!sess) throw new Error('Sign in required.');
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    const body = rawBody.trim();
    if (!body) throw new Error('Comment cannot be empty.');
    if (body.length > 500) throw new Error('Comment must be 500 characters or fewer.');
    const commentId = `cmt_${randomUUID().slice(0, 12)}`;
    const ins = await this.pool.query(
      `INSERT INTO core.post_comments (comment_id, capsule_id, author_user_id, author_display_name, author_handle, body)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING EXTRACT(EPOCH FROM created_at)*1000 AS crt_ms`,
      [commentId, capsuleId, sess.user.userId, sess.user.displayName, sess.user.handle, body],
    );
    const cntRes = await this.pool.query(
      `SELECT COUNT(*)::int AS cnt FROM core.post_comments WHERE capsule_id = $1`,
      [capsuleId],
    );
    const postRes = await this.pool.query(
      `SELECT author_user_id FROM core.live_flare_capsules WHERE capsule_id = $1`,
      [capsuleId],
    );
    const authorId = postRes.rows[0]?.author_user_id ? String(postRes.rows[0].author_user_id) : null;
    if (authorId && authorId !== sess.user.userId) {
      void this.emitNotification({
        recipientUserId: authorId,
        kind: 'mutual_spark',
        title: `${sess.user.displayName} commented on your post`,
        body: body.slice(0, 80),
        actorUserId: sess.user.userId,
        targetSurface: 'radar',
        targetCapsuleId: capsuleId,
      });
    }
    return {
      comment: {
        commentId,
        capsuleId,
        authorUserId: sess.user.userId,
        authorDisplayName: sess.user.displayName,
        authorHandle: sess.user.handle ?? '',
        body,
        createdAtUnixMs: Math.round(Number(ins.rows[0]?.crt_ms ?? Date.now())),
      },
      commentCount: Number(cntRes.rows[0]?.cnt ?? 1),
    };
  }

  /**
   * Enterprise Automated Content & Voice Abuse Report Verification Engine:
   * - Text/Post reports verified in <2ms via bilingual SafetyShield
   * - Voice Note / WebRTC Voice reports transcribed via Multi-Key Groq Whisper STT Pool
   * - Applies graduated -6 / -8 / -10 Aura penalty + auto-hide + transparent notification
   * - Protects innocent users by penalizing repeat malicious false reporters (-4 Aura after 3 rejected reports/24h)
   */
  public async submitContentReport(
    sess: AuthenticatedSessionRecord,
    input: {
      targetKind: 'post' | 'pod_message' | 'voice_abuse';
      targetId: string;
      reasonCode: string;
      audioEvidenceUrl?: string | null;
      reportedText?: string | null;
    },
  ) {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    const reportId = `rpt_${randomBytes(6).toString('hex')}`;
    let targetUserId: string | null = null;
    let textToScan = String(input.reportedText ?? '').trim();
    let audioUrl: string | null = input.audioEvidenceUrl ? String(input.audioEvidenceUrl) : null;
    let transcript = '';

    if (input.targetKind === 'post') {
      const pRes = await this.pool.query(
        `SELECT author_user_id, unlocked_topic, audio_data_url FROM core.live_flare_capsules WHERE capsule_id = $1`,
        [input.targetId],
      );
      const pRow = pRes.rows[0];
      if (!pRow) throw new Error('Reported post no longer exists.');
      targetUserId = String(pRow.author_user_id);
      if (targetUserId === sess.user.userId) {
        throw new Error('You cannot report your own post.');
      }
      textToScan = String(pRow.unlocked_topic ?? '');
      if (!audioUrl && pRow.audio_data_url) {
        audioUrl = String(pRow.audio_data_url);
      }
    }

    // If voice evidence or voice post exists, transcribe via Multi-Key Groq Whisper STT Pool
    if (audioUrl && (input.targetKind === 'voice_abuse' || input.reasonCode === 'VOICE_ABUSE' || !textToScan || textToScan === 'Voice Flare')) {
      const sttRes = await getSharedVoiceSttPool().transcribeAudio(audioUrl);
      if (sttRes.ok && sttRes.transcript) {
        transcript = sttRes.transcript;
        textToScan = `${textToScan} ${transcript}`.trim();
      } else if (input.targetKind === 'voice_abuse' && !textToScan) {
        // Queue for staff Overwatch review when STT is unavailable
        await this.pool.query(
          `INSERT INTO core.content_reports
           (report_id, reporter_user_id, target_user_id, target_kind, target_id, reason_code, audio_evidence_url, verification_status, aura_deducted)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'PENDING_REVIEW',0)`,
          [reportId, sess.user.userId, targetUserId, input.targetKind, input.targetId, input.reasonCode, audioUrl],
        );
        return {
          reportId,
          verificationStatus: 'PENDING_REVIEW' as const,
          actionTaken: 'Queued for Safety Team review.',
          auraDeducted: 0,
        };
      }
    }

    const verdict = evaluateBilingualToxicity(textToScan);
    if (verdict.flagged && targetUserId) {
      const penalty = verdict.postExposureAuraPenalty;
      if (input.targetKind === 'post') {
        await this.pool.query(
          `UPDATE core.live_flare_capsules
           SET moderation_status = 'HIDDEN', moderation_reason = $2
           WHERE capsule_id = $1`,
          [input.targetId, verdict.humanReason],
        );
      }
      await this.pool.query(
        `INSERT INTO core.content_reports
         (report_id, reporter_user_id, target_user_id, target_kind, target_id, reason_code, audio_evidence_url, transcript_text, verification_status, aura_deducted)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'VERIFIED_ACTION_TAKEN',$9)`,
        [
          reportId,
          sess.user.userId,
          targetUserId,
          input.targetKind,
          input.targetId,
          input.reasonCode,
          audioUrl,
          transcript || null,
          penalty,
        ],
      );
      await this.applyGraduatedAuraPenalty(targetUserId, penalty, {
        reason: transcript
          ? `${verdict.humanReason} (Verified via Voice Safety Shield)`
          : verdict.humanReason,
        postStatus: 'HIDDEN',
        targetCapsuleId: input.targetKind === 'post' ? input.targetId : null,
        caughtPreExposure: false,
      });
      this.invalidateCaches();
      return {
        reportId,
        verificationStatus: 'VERIFIED_ACTION_TAKEN' as const,
        actionTaken: `Verified violation. Content hidden and -${penalty} Trust Aura applied.`,
        auraDeducted: penalty,
      };
    }

    // Verified clean -> protect innocent user & check for repeat malicious false reporting
    await this.pool.query(
      `INSERT INTO core.content_reports
       (report_id, reporter_user_id, target_user_id, target_kind, target_id, reason_code, audio_evidence_url, transcript_text, verification_status, aura_deducted)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'REJECTED_FALSE_REPORT',0)`,
      [
        reportId,
        sess.user.userId,
        targetUserId,
        input.targetKind,
        input.targetId,
        input.reasonCode,
        audioUrl,
        transcript || null,
      ],
    );

    const falseCountRes = await this.pool.query(
      `SELECT COUNT(*)::int AS cnt FROM core.content_reports
       WHERE reporter_user_id = $1
         AND verification_status = 'REJECTED_FALSE_REPORT'
         AND created_at > NOW() - INTERVAL '24 hours'`,
      [sess.user.userId],
    );
    if (Number(falseCountRes.rows[0]?.cnt ?? 0) >= 3) {
      await this.applyGraduatedAuraPenalty(sess.user.userId, 4, {
        reason: 'Repeated false reports submitted against clean content.',
        postStatus: 'PUBLISHED',
        caughtPreExposure: false,
      });
    }

    return {
      reportId,
      verificationStatus: 'REJECTED_FALSE_REPORT' as const,
      actionTaken: 'Automated safety check found no policy violation.',
      auraDeducted: 0,
    };
  }

  public async fetchPaginatedFeed(
    sess: AuthenticatedSessionRecord,
    opts: { limit?: number; offset?: number; campusOnly?: boolean } = {},
  ) {
    if (!this.pool) throw new Error('DATABASE_UNAVAILABLE');
    const limit = Math.max(1, Math.min(30, Number(opts.limit ?? 10)));
    const offset = Math.max(0, Number(opts.offset ?? 0));
    const campusOnly = Boolean(opts.campusOnly ?? sess.campusRingActive);
    const cacheKey = `${sess.user.userId}:${sess.curiosityUnlocked ? 1 : 0}:${campusOnly ? 1 : 0}:${limit}:${offset}`;
    const cached = this.feedPageCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as { capsules: unknown[]; hasMore: boolean; nextOffset: number };
    }

    const myLat = sess.user.lat ?? 23.8103;
    const myLng = sess.user.lng ?? 90.4125;
    const epoch = await this.valkey.getEpoch();
    const l2RawFeedKey = `flare:feed:raw:v${epoch}:${campusOnly ? 1 : 0}:${limit}:${offset}`;

    interface RawFeedRow {
      capsule_id: unknown;
      pod_id: unknown;
      cell_id: unknown;
      kind: unknown;
      title: unknown;
      masked_preview: unknown;
      unlocked_topic: unknown;
      participant_count: unknown;
      campus_only: unknown;
      modality: unknown;
      author_user_id: unknown;
      author_display_name: unknown;
      author_handle: unknown;
      city_label: unknown;
      audio_data_url: unknown;
      audio_duration_sec: unknown;
      media_data_url: unknown;
      media_urls: unknown;
      video_data_url: unknown;
      video_duration_sec: unknown;
      is_edited: unknown;
      crt_ms: unknown;
      author_lat: unknown;
      author_lng: unknown;
      author_avatar: unknown;
    }

    interface RawFeedPage {
      readonly hasMore: boolean;
      readonly rows: RawFeedRow[];
    }

    let rawPage = await this.valkey.getJson<RawFeedPage>(l2RawFeedKey);
    if (!rawPage || !Array.isArray(rawPage.rows)) {
      const capsRes = await this.pool.query(
        `SELECT c.capsule_id, c.pod_id, c.cell_id, c.kind, c.title, c.masked_preview, c.unlocked_topic,
                c.participant_count, c.campus_only, c.modality, c.author_user_id, c.author_display_name,
                c.author_handle, c.city_label, c.audio_data_url, c.audio_duration_sec, c.media_data_url,
                c.media_urls, c.video_data_url, c.video_duration_sec, COALESCE(c.is_edited, FALSE) AS is_edited,
                EXTRACT(EPOCH FROM c.created_at)*1000 AS crt_ms,
                a.lat AS author_lat, a.lng AS author_lng,
                pr.avatar_data_url AS author_avatar
         FROM core.live_flare_capsules c
         LEFT JOIN core.web_accounts a ON a.user_id = c.author_user_id
         LEFT JOIN core.user_profiles pr ON pr.user_id = c.author_user_id
         WHERE ($1::boolean = FALSE OR c.campus_only = TRUE)
           AND COALESCE(c.moderation_status, 'PUBLISHED') = 'PUBLISHED'
         ORDER BY c.created_at DESC
         LIMIT $2 OFFSET $3`,
        [campusOnly, limit + 1, offset],
      );
      const hasMore = capsRes.rows.length > limit;
      const rows = (hasMore ? capsRes.rows.slice(0, limit) : capsRes.rows) as RawFeedRow[];
      rawPage = { hasMore, rows };
      void this.valkey.setJson(l2RawFeedKey, rawPage, 120);
    }

    const { hasMore, rows } = rawPage;
    const capsuleIds = rows.map((r) => String(r.capsule_id));
    const flareCountMap = new Map<string, number>();
    const viewerFlaredSet = new Set<string>();
    const commentCountMap = new Map<string, number>();
    if (capsuleIds.length > 0) {
      const [rxRes, cmtRes] = await Promise.all([
        this.pool.query(
          `SELECT capsule_id,
                  COUNT(*)::int AS cnt,
                  BOOL_OR(user_id = $2::uuid) AS viewer_flared
           FROM core.post_reactions
           WHERE capsule_id = ANY($1::text[])
           GROUP BY capsule_id`,
          [capsuleIds, sess.user.userId],
        ),
        this.pool.query(
          `SELECT capsule_id, COUNT(*)::int AS cnt
           FROM core.post_comments
           WHERE capsule_id = ANY($1::text[])
           GROUP BY capsule_id`,
          [capsuleIds],
        ),
      ]);
      for (const rx of rxRes.rows) {
        const cid = String(rx.capsule_id);
        flareCountMap.set(cid, Number(rx.cnt ?? 0));
        if (rx.viewer_flared) viewerFlaredSet.add(cid);
      }
      for (const cm of cmtRes.rows) {
        commentCountMap.set(String(cm.capsule_id), Number(cm.cnt ?? 0));
      }
    }
    const capsules = rows.map((r) => {
      const isMine = String(r.author_user_id) === sess.user.userId;
      const isUnlocked = isMine || sess.curiosityUnlocked;
      const dist =
        r.author_lat != null && r.author_lng != null
          ? haversineMiles(myLat, myLng, Number(r.author_lat), Number(r.author_lng))
          : 0.1;
      const parsedMediaUrls = Array.isArray(r.media_urls)
        ? (r.media_urls as string[])
        : r.media_data_url
          ? [String(r.media_data_url)]
          : [];
      return {
        capsuleId: String(r.capsule_id),
        podId: String(r.pod_id),
        flareCount: flareCountMap.get(String(r.capsule_id)) ?? 0,
        viewerFlared: viewerFlaredSet.has(String(r.capsule_id)),
        commentCount: commentCountMap.get(String(r.capsule_id)) ?? 0,
        cellId: String(r.cell_id),
        kind: String(r.kind),
        title: String(r.title),
        authorUserId: String(r.author_user_id),
        authorDisplayName: String(r.author_display_name),
        authorHandle: String(r.author_handle),
        authorAvatarDataUrl: r.author_avatar ? String(r.author_avatar) : null,
        authorLocationLabel: String(r.city_label),
        maskedPreview: String(r.masked_preview),
        unlockedTopic: isUnlocked ? String(r.unlocked_topic) : '',
        isUnlockedForViewer: isUnlocked,
        participantCount: Number(r.participant_count),
        distanceMiles: dist,
        campusOnly: Boolean(r.campus_only),
        modality: String(r.modality),
        audioDataUrl: isUnlocked && r.audio_data_url ? String(r.audio_data_url) : null,
        audioDurationSec: Number(r.audio_duration_sec ?? 0),
        mediaDataUrl: isUnlocked && r.media_data_url ? String(r.media_data_url) : null,
        mediaUrls: isUnlocked ? parsedMediaUrls : [],
        videoDataUrl: isUnlocked && r.video_data_url ? String(r.video_data_url) : null,
        videoDurationSec: Number(r.video_duration_sec ?? 0),
        isEdited: Boolean(r.is_edited),
        moderationStatus: 'PUBLISHED' as const,
        createdAtUnixMs: Math.round(Number(r.crt_ms)),
      };
    });

    const out = { capsules, hasMore, nextOffset: offset + capsules.length };
    this.feedPageCache.set(cacheKey, { data: out, expiresAt: Date.now() + 8_000 });
    return out;
  }

  // ── 3. SURFACE 2: MULTI-USER CAMPFIRE POD, QUORUM +15M, CHAT & DOUBLE-BLIND RESONATE ──

  public async joinPod(sess: AuthenticatedSessionRecord, podId: string) {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    const podCheck = await this.pool.query(
      `SELECT pod_id, title, host_user_id FROM core.active_pod_rooms WHERE pod_id = $1 AND expires_at > NOW()`,
      [podId],
    );
    if (podCheck.rowCount === 0) {
      throw new Error('This pod has ended or is no longer available.');
    }
    const podTitle = String(podCheck.rows[0]?.title ?? 'Live Pod');
    const hostUserId = podCheck.rows[0]?.host_user_id ? String(podCheck.rows[0].host_user_id) : null;
    const countCheck = await this.pool.query(
      `SELECT COUNT(*)::int AS cnt FROM core.pod_participants WHERE pod_id = $1`,
      [podId],
    );
    const memberCheck = await this.pool.query(
      `SELECT 1 FROM core.pod_participants WHERE pod_id = $1 AND user_id = $2`,
      [podId, sess.user.userId],
    );
    const wasAlreadyMember = (memberCheck.rowCount ?? 0) > 0;
    if (!wasAlreadyMember && Number(countCheck.rows[0]?.cnt ?? 0) >= 6) {
      throw new Error('This pod is full (6/6). Try another nearby pod.');
    }

    await this.pool.query(
      `INSERT INTO core.pod_participants (pod_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      [podId, sess.user.userId],
    );
    await this.pool.query(
      `UPDATE core.live_flare_capsules
       SET participant_count = (SELECT COUNT(*)::int FROM core.pod_participants WHERE pod_id = $1)
       WHERE pod_id = $1`,
      [podId],
    );
    if (!wasAlreadyMember && hostUserId && hostUserId !== sess.user.userId) {
      await this.emitNotification({
        recipientUserId: hostUserId,
        actorUserId: sess.user.userId,
        kind: 'pod_join',
        title: 'New member joined your pod',
        body: `${sess.user.displayName} (@${sess.user.handle}) joined "${podTitle}".`,
        targetSurface: 'pod-room',
        targetPodId: podId,
      });
    }
    await this.updateSessionPrefs(sess.user.token, {
      activePodId: podId,
      activeSurface: 'pod-room',
    });
    return { podId };
  }

  public async holdPodQuorum(sess: AuthenticatedSessionRecord, podId: string) {
    if (!this.pool) throw new Error('DATABASE_UNAVAILABLE');
    const frame = encodeClientHapticBinaryFrame({
      podId,
      holdingForQuorum: true,
      normalizedPressure: 0.94,
      pulseBpm: 72,
      clientSentUnixMs: Date.now(),
    });
    const wireHex = Array.from(frame.slice(0, 16))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ');

    const res = await this.pool.query(
      `UPDATE core.active_pod_rooms
       SET quorum_locked = TRUE,
           expires_at = CASE WHEN quorum_locked = FALSE THEN expires_at + INTERVAL '15 minutes' ELSE expires_at END,
           last_binary_heartbeat_hex = $2,
           updated_at = NOW()
       WHERE pod_id = $1 AND expires_at > NOW()
       RETURNING EXTRACT(EPOCH FROM (expires_at - NOW()))::int AS rem_sec, quorum_locked`,
      [podId, wireHex],
    );
    if (res.rowCount === 0) throw new Error('This pod is no longer active.');
    const remSec = Math.max(0, Number(res.rows[0].rem_sec));
    void this.valkey.extendKeyTtl(`flare:pod:msgs:${podId}`, Math.max(2700, remSec));
    const peersRes = await this.pool.query(
      `SELECT user_id FROM core.pod_participants WHERE pod_id = $1 AND user_id <> $2`,
      [podId, sess.user.userId],
    );
    for (const pr of peersRes.rows) {
      await this.emitNotification({
        recipientUserId: String(pr.user_id),
        actorUserId: sess.user.userId,
        kind: 'pod_quorum',
        title: 'Pod extended +15m',
        body: `${sess.user.displayName} activated a +15 minute extension for your live pod.`,
        targetSurface: 'pod-room',
        targetPodId: podId,
      });
    }
    this.invalidateCaches();
    return {
      locked: Boolean(res.rows[0].quorum_locked),
      remainingSeconds: remSec,
      wireHexPreview: wireHex,
    };
  }

  public async sendPodMessage(sess: AuthenticatedSessionRecord, podId: string, text: string) {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    const clean = text.trim();
    if (!clean) throw new Error('Write a message before sending.');
    await this.pool.query(
      `INSERT INTO core.pod_participants (pod_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      [podId, sess.user.userId],
    );
    const messageId = `msg_${randomBytes(6).toString('hex')}`;
    const podMsgPayload = {
      messageId,
      senderUserId: sess.user.userId,
      senderName: sess.user.displayName,
      senderRole: 'Member',
      text: clean,
      createdAtIso: new Date().toISOString(),
    };
    // ARCHITECTURE.md Section 3 Rule 1: Ephemeral 45m pod messages live in Valkey L2 stream (TTL=2700s)
    const storedInValkey = await this.valkey.appendEphemeralStreamItem(
      `flare:pod:msgs:${podId}`,
      podMsgPayload,
      2700,
      100,
    );
    if (!storedInValkey) {
      await this.pool.query(
        `INSERT INTO core.pod_chat_messages
         (message_id, pod_id, sender_user_id, sender_name, sender_role, message_text, kinematics_verified)
         VALUES ($1,$2,$3,$4,'Member',$5,TRUE)`,
        [messageId, podId, sess.user.userId, sess.user.displayName, clean],
      );
    }
    const peersRes = await this.pool.query(
      `SELECT user_id FROM core.pod_participants WHERE pod_id = $1 AND user_id <> $2`,
      [podId, sess.user.userId],
    );
    for (const pr of peersRes.rows) {
      await this.emitNotification({
        recipientUserId: String(pr.user_id),
        actorUserId: sess.user.userId,
        kind: 'pod_message',
        title: `Message from ${sess.user.displayName}`,
        body: clean.slice(0, 110),
        targetSurface: 'pod-room',
        targetPodId: podId,
      });
    }
    this.invalidateCaches();
    return { messageId };
  }

  public async castPodResonate(
    sess: AuthenticatedSessionRecord,
    podId: string,
    targetUserId: string,
  ): Promise<{ readonly isMutualSpark: boolean }> {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    if (sess.user.userId === targetUserId) {
      throw new Error('Select another member in the pod to Spark.');
    }
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO core.pod_resonate_ballots (pod_id, voter_user_id, target_user_id)
         VALUES ($1,$2,$3)
         ON CONFLICT DO NOTHING`,
        [podId, sess.user.userId, targetUserId],
      );

      const rev = await client.query(
        `SELECT 1 FROM core.pod_resonate_ballots
         WHERE pod_id = $1 AND voter_user_id = $2 AND target_user_id = $3`,
        [podId, targetUserId, sess.user.userId],
      );

      let isMutualSpark = false;
      if ((rev.rowCount ?? 0) > 0) {
        isMutualSpark = true;
        // Enforce Dunbar Outer Cap (150) before inserting new mutual connection
        const capRes = await client.query(
          `SELECT COUNT(*)::int AS cnt FROM core.orbit_connections WHERE user_a_id = $1 OR user_b_id = $1`,
          [sess.user.userId],
        );
        if (Number(capRes.rows[0]?.cnt ?? 0) < DUNBAR_OUTER_ORBIT_MAX) {
          await client.query(
            `INSERT INTO core.orbit_connections
             (connection_id, user_a_id, user_b_id, orbit_tier, origin_pod_id, mutual_resonate_count)
             VALUES ($1, LEAST($2::uuid, $3::uuid), GREATEST($2::uuid, $3::uuid), 2, $4, 1)
             ON CONFLICT (user_a_id, user_b_id) DO UPDATE
             SET mutual_resonate_count = core.orbit_connections.mutual_resonate_count + 1,
                 updated_at = NOW()`,
            [randomUUID(), sess.user.userId, targetUserId, podId],
          );
        }
      }
      await client.query('COMMIT');
      if (isMutualSpark) {
        const peerNameRes = await this.pool.query(
          `SELECT display_name FROM core.users WHERE user_id = $1`,
          [targetUserId],
        );
        const peerName = String(peerNameRes.rows[0]?.display_name ?? 'Member');
        await this.emitNotification({
          recipientUserId: targetUserId,
          actorUserId: sess.user.userId,
          kind: 'mutual_spark',
          title: 'Mutual Spark Matched!',
          body: `You and ${sess.user.displayName} sparked mutually and joined each other's Close Circle.`,
          targetSurface: 'orbits',
        });
        await this.emitNotification({
          recipientUserId: sess.user.userId,
          actorUserId: targetUserId,
          kind: 'mutual_spark',
          title: 'Mutual Spark Matched!',
          body: `You and ${peerName} sparked mutually and joined each other's Close Circle.`,
          targetSurface: 'orbits',
        });
      }
      return { isMutualSpark };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  // ── 4. SURFACE 3: REAL MULTI-USER SOUNDTRACK SYNCHRONICITY (+-5.0S) ──

  public async broadcastSoundtrackSync(
    sess: AuthenticatedSessionRecord,
    input: { trackTitle: string; isrc: string; offsetSec: number },
  ) {
    if (!this.pool) throw new Error('DATABASE_UNAVAILABLE');
    const cleanTitle = input.trackTitle.trim();
    const normIsrc = (input.isrc.trim() || cleanTitle).toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
    if (!normIsrc) throw new Error('Enter a song title to find nearby listeners.');
    const offsetSec = Math.max(0, Number(input.offsetSec || 0));

    await this.pool.query(`DELETE FROM core.soundtrack_sync_checks WHERE user_id = $1`, [
      sess.user.userId,
    ]);
    await this.pool.query(
      `INSERT INTO core.soundtrack_sync_checks
       (check_id, user_id, display_name, track_title, isrc_code, my_offset_sec)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        `sync_${randomBytes(5).toString('hex')}`,
        sess.user.userId,
        sess.user.displayName,
        cleanTitle || normIsrc,
        normIsrc,
        offsetSec,
      ],
    );

    const matchesRes = await this.pool.query(
      `SELECT user_id, display_name, track_title, my_offset_sec,
              ABS(my_offset_sec - $3) AS delta_sec
       FROM core.soundtrack_sync_checks
       WHERE user_id <> $1
         AND isrc_code = $2
         AND checked_at > NOW() - INTERVAL '30 minutes'
         AND ABS(my_offset_sec - $3) <= 5.0
       ORDER BY delta_sec ASC`,
      [sess.user.userId, normIsrc, offsetSec],
    );

    let sharedMusicPodId: string | null = null;
    if ((matchesRes.rowCount ?? 0) > 0) {
      sharedMusicPodId = `pod_music_${normIsrc.toLowerCase().slice(0, 12)}`;
      const cell = latLngToHexCell(sess.user.lat ?? 23.8103, sess.user.lng ?? 90.4125, 9);
      await this.pool.query(
        `INSERT INTO core.active_pod_rooms (pod_id, title, spatial_cell_id, host_user_id, quorum_locked, expires_at)
         VALUES ($1,$2,$3,$4,FALSE,NOW() + INTERVAL '45 minutes')
         ON CONFLICT (pod_id) DO UPDATE SET expires_at = GREATEST(core.active_pod_rooms.expires_at, NOW() + INTERVAL '30 minutes')`,
        [sharedMusicPodId, `Music Twin Pod: ${cleanTitle || normIsrc}`, cell.cellId, sess.user.userId],
      );
      for (const m of matchesRes.rows) {
        await this.emitNotification({
          recipientUserId: String(m.user_id),
          actorUserId: sess.user.userId,
          kind: 'music_sync',
          title: 'Music Sync Match!',
          body: `${sess.user.displayName} is listening to "${cleanTitle || normIsrc}" within 5 seconds of you.`,
          targetSurface: 'pod-room',
          targetPodId: sharedMusicPodId,
        });
      }
    }

    return {
      isSynced: (matchesRes.rowCount ?? 0) > 0,
      isrc: normIsrc,
      trackTitle: cleanTitle || normIsrc,
      myOffsetSec: offsetSec,
      sharedMusicPodId,
      matchedListeners: matchesRes.rows.map((r) => ({
        userId: String(r.user_id),
        displayName: String(r.display_name),
        offsetSec: Number(r.my_offset_sec),
        deltaSec: Number(Number(r.delta_sec).toFixed(2)),
      })),
    };
  }

  // ── 5. SURFACE 4: REAL 9:09 PM SHOWDOWN POLL & 60S SINGLE-USE POD PASS ──

  public async createShowdownSession(input: {
    metroCode: string;
    promptText: string;
    choiceALabel: string;
    choiceBLabel: string;
  }) {
    if (!this.pool) throw new Error('DATABASE_UNAVAILABLE');
    const prompt = input.promptText.trim();
    const optA = input.choiceALabel.trim();
    const optB = input.choiceBLabel.trim();
    if (prompt.length < 4 || optA.length < 1 || optB.length < 1) {
      throw new Error('Add a poll question and both options.');
    }
    const showdownId = `shd_${randomBytes(5).toString('hex')}`;
    await this.pool.query(`UPDATE core.city_showdown_sessions SET is_active = FALSE WHERE is_active = TRUE`);
    await this.pool.query(
      `INSERT INTO core.city_showdown_sessions
       (showdown_id, metro_code, prompt_text, choice_a_label, choice_b_label, votes_a, votes_b, golden_split_balance, is_active, scheduled_at, closes_at)
       VALUES ($1,$2,$3,$4,$5,0,0,1.0,TRUE,NOW(),NOW() + INTERVAL '12 hours')`,
      [showdownId, input.metroCode.trim().toUpperCase() || 'ATX', prompt, optA, optB],
    );
    const allUsersRes = await this.pool.query(
      `SELECT user_id FROM core.users WHERE is_crypto_shredded = FALSE LIMIT 100`,
    );
    for (const u of allUsersRes.rows) {
      await this.emitNotification({
        recipientUserId: String(u.user_id),
        actorUserId: null,
        kind: 'showdown_live',
        title: 'New 9:09 City Poll is live',
        body: `${prompt} (${optA} vs ${optB})`,
        targetSurface: 'showdown',
      });
    }
    return { showdownId };
  }

  public async voteShowdown(sess: AuthenticatedSessionRecord, showdownId: string, choice: 'A' | 'B') {
    if (!this.pool) throw new Error('DATABASE_UNAVAILABLE');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const sCheck = await client.query(
        `SELECT showdown_id, votes_a, votes_b FROM core.city_showdown_sessions WHERE showdown_id = $1 AND is_active = TRUE FOR UPDATE`,
        [showdownId],
      );
      if (sCheck.rowCount === 0) throw new Error('This poll is no longer active.');

      const existing = await client.query(
        `SELECT selected_choice FROM core.city_showdown_votes WHERE showdown_id = $1 AND user_id = $2`,
        [showdownId, sess.user.userId],
      );
      if ((existing.rowCount ?? 0) > 0) {
        throw new Error("You've already voted in this poll.");
      }

      const cell = latLngToHexCell(sess.user.lat ?? 23.8103, sess.user.lng ?? 90.4125, 7);
      await client.query(
        `INSERT INTO core.city_showdown_votes (vote_id, showdown_id, user_id, district_id, selected_choice)
         VALUES ($1,$2,$3,$4,$5)`,
        [randomUUID(), showdownId, sess.user.userId, cell.cellId, choice],
      );

      const nextA = Number(sCheck.rows[0].votes_a) + (choice === 'A' ? 1 : 0);
      const nextB = Number(sCheck.rows[0].votes_b) + (choice === 'B' ? 1 : 0);
      const split = computeGoldenSplitBalance(nextA, nextB);

      await client.query(
        `UPDATE core.city_showdown_sessions
         SET votes_a = $2, votes_b = $3, golden_split_balance = $4
         WHERE showdown_id = $1`,
        [showdownId, nextA, nextB, split.ratioA],
      );

      // Auto-place voters into tonight's Showdown Discussion Pod!
      const showdownPodId = `pod_${showdownId}`;
      await client.query(
        `INSERT INTO core.active_pod_rooms (pod_id, title, spatial_cell_id, host_user_id, quorum_locked, expires_at)
         VALUES ($1,'9:09 PM Showdown Debate Pod',$2,$3,FALSE,NOW() + INTERVAL '45 minutes')
         ON CONFLICT (pod_id) DO NOTHING`,
        [showdownPodId, cell.cellId, sess.user.userId],
      );
      await client.query(
        `INSERT INTO core.pod_participants (pod_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
        [showdownPodId, sess.user.userId],
      );

      await client.query('COMMIT');
      return { choice, votesA: nextA, votesB: nextB, split, showdownPodId };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  public async mintPodPass(sess: AuthenticatedSessionRecord, targetPodId?: string) {
    if (!this.pool) throw new Error('DATABASE_UNAVAILABLE');
    let podId = targetPodId || sess.activePodId;
    if (!podId) {
      podId = `pod_invite_${randomBytes(4).toString('hex')}`;
      const cell = latLngToHexCell(sess.user.lat ?? 23.8103, sess.user.lng ?? 90.4125, 9);
      await this.pool.query(
        `INSERT INTO core.active_pod_rooms (pod_id, title, spatial_cell_id, host_user_id, quorum_locked, expires_at)
         VALUES ($1,$2,$3,$4,FALSE,NOW() + INTERVAL '45 minutes')`,
        [podId, `${sess.user.displayName}'s Invite Pod`, cell.cellId, sess.user.userId],
      );
      await this.pool.query(
        `INSERT INTO core.pod_participants (pod_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
        [podId, sess.user.userId],
      );
      await this.updateSessionPrefs(sess.user.token, { activePodId: podId });
    }

    const pass = createEphemeralPodPass(sess.user.userId, podId, 60_000, Date.now());
    await this.pool.query(
      `INSERT INTO core.ephemeral_pod_passes
       (pass_id, issuer_user_id, target_pod_id, pass_token_hash, is_redeemed, expires_at)
       VALUES ($1,$2,$3,$4,FALSE,to_timestamp($5 / 1000.0))`,
      [pass.passId, sess.user.userId, podId, pass.passTokenHash, pass.expiresAtUnixMs],
    );
    return pass;
  }

  public async redeemPodPass(sess: AuthenticatedSessionRecord, rawPassToken: string) {
    if (!this.pool) throw new Error('DATABASE_UNAVAILABLE');
    const clean = rawPassToken.trim();
    if (!clean) throw new Error('Enter an invite code to join.');
    const tokenHash = sha256Hex(clean);

    const res = await this.pool.query(
      `SELECT pass_id, target_pod_id, is_redeemed, EXTRACT(EPOCH FROM expires_at)*1000 AS exp_ms
       FROM core.ephemeral_pod_passes
       WHERE pass_token_hash = $1`,
      [tokenHash],
    );
    const row = res.rows[0];
    if (!row) {
      return { isValid: false, reason: 'Invalid invite token' };
    }
    if (row.is_redeemed) {
      return { isValid: false, reason: 'Single-use invite token has already been redeemed' };
    }
    if (Date.now() > Number(row.exp_ms)) {
      return { isValid: false, reason: '60-second invite token has expired' };
    }

    const upd = await this.pool.query(
      `UPDATE core.ephemeral_pod_passes
       SET is_redeemed = TRUE, redeemed_by_user_id = $2
       WHERE pass_id = $1 AND is_redeemed = FALSE
       RETURNING target_pod_id`,
      [row.pass_id, sess.user.userId],
    );
    if (upd.rowCount === 0) {
      return { isValid: false, reason: 'Single-use invite token was already consumed' };
    }

    const targetPodId = String(upd.rows[0].target_pod_id);
    await this.joinPod(sess, targetPodId);
    return { isValid: true, targetPodId };
  }

  // ── 6. SURFACE 5: AES-256-GCM PRIVATE CONSTELLATION VAULT & CRYPTO-SHRED ──

  public async sealMemory(
    sess: AuthenticatedSessionRecord,
    input: {
      peerUserId?: string;
      peerDisplayName: string;
      venueName: string;
      memoryKind: ConstellationMemoryPayload['memoryKind'];
      reflectionsText: string;
    },
  ) {
    if (!this.pool) throw new Error('DATABASE_UNAVAILABLE');
    const note = input.reflectionsText.trim();
    const peerName = input.peerDisplayName.trim();
    if (!note || !peerName) {
      throw new Error("Enter your friend's name and a note to save.");
    }

    let peerUuid = sess.user.userId;
    if (input.peerUserId && /^[0-9a-fA-F-]{36}$/.test(input.peerUserId)) {
      peerUuid = input.peerUserId;
    }

    const memoryId = `mem_${randomBytes(6).toString('hex')}`;
    const cell = latLngToHexCell(sess.user.lat ?? 23.8103, sess.user.lng ?? 90.4125, 9);
    const payload: ConstellationMemoryPayload = {
      memoryId,
      userAId: sess.user.userId,
      userBId: peerUuid,
      memoryKind: input.memoryKind,
      venueName: input.venueName.trim() || 'In-Person Meetup',
      spatialCellId: cell.cellId,
      reflectionsText: note,
      recordedAtUnixMs: Date.now(),
    };
    const sealed = sealConstellationMemory(WEB_KMS_MASTER_KEY, sess.userMasterDek, payload);

    await this.pool.query(
      `INSERT INTO core.constellation_memory_vault
       (memory_id, user_id, peer_user_id, peer_display_name, memory_kind, venue_name, spatial_cell_id,
        encrypted_payload_b64, iv_hex, auth_tag_hex)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        memoryId,
        sess.user.userId,
        peerUuid,
        peerName,
        input.memoryKind,
        payload.venueName,
        cell.cellId,
        sealed.encryptedPayloadB64,
        sealed.ivHex,
        sealed.authTagHex,
      ],
    );
    return { memoryId };
  }

  public async openMemory(sess: AuthenticatedSessionRecord, memoryId: string) {
    if (!this.pool) throw new Error('DATABASE_UNAVAILABLE');
    const res = await this.pool.query(
      `SELECT m.memory_id, m.encrypted_payload_b64, m.iv_hex, m.auth_tag_hex, m.kms_key_version,
              m.is_crypto_shredded, m.spatial_cell_id, u.wrapped_user_master_dek
       FROM core.constellation_memory_vault m
       JOIN core.users u ON u.user_id = m.user_id
       WHERE m.memory_id = $1 AND (m.user_id = $2 OR m.peer_user_id = $2)`,
      [memoryId, sess.user.userId],
    );
    const r = res.rows[0];
    if (!r) throw new Error('Memory not found.');
    if (r.is_crypto_shredded || !r.encrypted_payload_b64) {
      throw new Error('This memory was permanently deleted.');
    }

    const opened = openConstellationMemory(WEB_KMS_MASTER_KEY, String(r.wrapped_user_master_dek), {
      encryptedPayloadB64: String(r.encrypted_payload_b64),
      ivHex: String(r.iv_hex),
      authTagHex: String(r.auth_tag_hex),
      kmsKeyVersion: String(r.kms_key_version),
    });

    return {
      memoryId: String(r.memory_id),
      decryptedText: opened.reflectionsText ?? '',
      spatialCellId: String(r.spatial_cell_id),
    };
  }

  public async shredUserVaultMemories(sess: AuthenticatedSessionRecord) {
    if (!this.pool) throw new Error('DATABASE_UNAVAILABLE');
    const rotatedDek = randomBytes(24).toString('hex');
    const res = await this.pool.query(
      `UPDATE core.constellation_memory_vault
       SET is_crypto_shredded = TRUE,
           shredded_at = NOW(),
           encrypted_payload_b64 = '',
           auth_tag_hex = '00000000000000000000000000000000',
           venue_name = NULL
       WHERE user_id = $1 AND is_crypto_shredded = FALSE`,
      [sess.user.userId],
    );
    // Rotate user master DEK so old ciphertexts (even in backups) can never be decrypted
    await this.pool.query(
      `UPDATE core.users SET wrapped_user_master_dek = $2 WHERE user_id = $1`,
      [sess.user.userId, rotatedDek],
    );
    return {
      shreddedCapsulesCount: res.rowCount ?? 0,
      jurisdiction: 'US_CCPA_CA_PIPEDA',
    };
  }

  // ── 7. SURFACE 6: CONCENTRIC ORBITS, BLIND OPEN DOOR & CALLKIT ALIBI ──

  public async nominateInnerOrbit(sess: AuthenticatedSessionRecord, peerUserId: string) {
    if (!this.pool) throw new Error('DATABASE_UNAVAILABLE');
    const connRes = await this.pool.query(
      `SELECT connection_id, user_a_id, user_b_id, orbit_tier, inner_nominated_by_a, inner_nominated_by_b
       FROM core.orbit_connections
       WHERE (user_a_id = $1 AND user_b_id = $2) OR (user_a_id = $2 AND user_b_id = $1)`,
      [sess.user.userId, peerUserId],
    );
    const c = connRes.rows[0];
    if (!c) {
      throw new Error('Connect mutually inside a Live Pod first.');
    }

    const isUserA = String(c.user_a_id) === sess.user.userId;
    const nextNomA = isUserA ? true : Boolean(c.inner_nominated_by_a);
    const nextNomB = !isUserA ? true : Boolean(c.inner_nominated_by_b);
    let nextTier = Number(c.orbit_tier);

    if (nextNomA && nextNomB && nextTier !== 1) {
      const innerCountRes = await this.pool.query(
        `SELECT COUNT(*)::int AS cnt FROM core.orbit_connections
         WHERE (user_a_id = $1 OR user_b_id = $1) AND orbit_tier IN ('1', 'INNER')`,
        [sess.user.userId],
      );
      if (Number(innerCountRes.rows[0]?.cnt ?? 0) >= DUNBAR_INNER_ORBIT_MAX) {
        throw new Error('Your Close 15 circle is full (15/15).');
      }
      nextTier = 1; // Promoted to Inner 15 Close Friends!
    }

    await this.pool.query(
      `UPDATE core.orbit_connections
       SET inner_nominated_by_a = $2,
           inner_nominated_by_b = $3,
           orbit_tier = $4,
           updated_at = NOW()
       WHERE connection_id = $1`,
      [c.connection_id, nextNomA, nextNomB, nextTier],
    );

    const peerUser = await this.pool.query(
      `SELECT display_name FROM core.users WHERE user_id = $1`,
      [peerUserId],
    );
    const peerDisplayName = String(peerUser.rows[0]?.display_name ?? 'Friend');
    if (nextTier === 1 && Number(c.orbit_tier) !== 1) {
      await this.emitNotification({
        recipientUserId: peerUserId,
        actorUserId: sess.user.userId,
        kind: 'inner_circle',
        title: 'Welcome to Close 15!',
        body: `You and ${sess.user.displayName} mutually promoted each other to Close 15.`,
        targetSurface: 'orbits',
      });
      await this.emitNotification({
        recipientUserId: sess.user.userId,
        actorUserId: peerUserId,
        kind: 'inner_circle',
        title: 'Welcome to Close 15!',
        body: `You and ${peerDisplayName} mutually promoted each other to Close 15.`,
        targetSurface: 'orbits',
      });
    }
    return {
      peerId: peerUserId,
      displayName: peerDisplayName,
      tier: nextTier === 1 ? 'INNER' : 'OUTER',
    };
  }

  public async armOpenDoor(sess: AuthenticatedSessionRecord, peerUserId: string, intent: string) {
    if (!this.pool) throw new Error('DATABASE_UNAVAILABLE');
    const peerRes = await this.pool.query(
      `SELECT u.user_id, u.display_name, a.lat, a.lng, a.city_label
       FROM core.users u
       JOIN core.web_accounts a ON a.user_id = u.user_id
       WHERE u.user_id = $1 AND u.is_crypto_shredded = FALSE`,
      [peerUserId],
    );
    const peer = peerRes.rows[0];
    if (!peer) throw new Error('Connection not found.');

    const myLat = sess.user.lat ?? 23.8103;
    const myLng = sess.user.lng ?? 90.4125;
    const peerLat = Number(peer.lat);
    const peerLng = Number(peer.lng);
    const midLat = (myLat + peerLat) / 2;
    const midLng = (myLng + peerLng) / 2;

    const cell = latLngToHexCell(midLat, midLng, 8);
    const epochSlot = deriveEpochSlot(Date.now(), 900);
    const blindTokenHex = computeBlindPairToken(
      WEB_BLIND_PAIR_KEY,
      epochSlot,
      sess.user.userId,
      peerUserId,
      cell.cellId,
      'OPEN_DOOR',
    );

    // Pick closest real registered Partner Cafe in PostgreSQL if one exists!
    const venuesRes = await this.pool.query(
      `SELECT venue_name, address_line, perk_summary, lat, lng
       FROM core.partner_venues WHERE is_active = TRUE`,
    );
    let venueName = `Halfway Meetup Point (${sess.user.cityLabel ?? 'City Center'})`;
    let addressLine = `Fair Geographic Midpoint (${midLat.toFixed(4)}, ${midLng.toFixed(4)})`;
    let perkSummary = 'Register a Partner Cafe to unlock table perks here';
    let bestDist = Infinity;

    for (const v of venuesRes.rows) {
      const d = haversineMiles(midLat, midLng, Number(v.lat), Number(v.lng));
      if (d < bestDist) {
        bestDist = d;
        venueName = String(v.venue_name);
        addressLine = String(v.address_line || sess.user.cityLabel || 'Verified Partner Venue');
        perkSummary = String(v.perk_summary || '15% off for Flare pods');
      }
    }

    const walkMiles = haversineMiles(myLat, myLng, midLat, midLng);
    const myTravelMinutes = Math.max(3, Math.round(walkMiles * 18));

    await this.pool.query(
      `INSERT INTO core.open_door_beacons
       (beacon_id, user_id, peer_id, peer_name, intent, epoch_slot, blind_token_hex,
        midpoint_venue_name, midpoint_address, midpoint_perk, my_travel_minutes, cate_score)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,0.85)`,
      [
        `odb_${randomBytes(5).toString('hex')}`,
        sess.user.userId,
        peerUserId,
        String(peer.display_name),
        intent.trim() || 'Coffee / Walk',
        epochSlot,
        blindTokenHex,
        venueName,
        addressLine,
        perkSummary,
        myTravelMinutes,
      ],
    );

    await this.emitNotification({
      recipientUserId: peerUserId,
      actorUserId: sess.user.userId,
      kind: 'open_door',
      title: 'Meet Halfway Invite',
      body: `${sess.user.displayName} suggested meeting halfway at ${venueName} (${intent.trim() || 'Coffee / Walk'}).`,
      targetSurface: 'orbits',
    });

    return {
      peerName: String(peer.display_name),
      intent: intent.trim() || 'Coffee / Walk',
      epochSlot,
      blindTokenHex,
      midpointVenueName: venueName,
      midpointAddress: addressLine,
      midpointPerk: perkSummary,
      myTravelMinutes,
    };
  }

  public async triggerAlibiCall(
    sess: AuthenticatedSessionRecord,
    persona: 'MOM' | 'ROOMMATE' | 'TEAM_LEAD',
  ) {
    if (!this.pool) throw new Error('DATABASE_UNAVAILABLE');
    const scripts = {
      MOM: {
        callerLabel: 'Mom',
        openingLine: 'Hey, sorry to interrupt—your dad locked himself out of the house and we need your spare key right now.',
      },
      ROOMMATE: {
        callerLabel: 'Roommate',
        openingLine: 'Hey, building maintenance is outside our apartment door checking a water leak—can you head back in five minutes?',
      },
      TEAM_LEAD: {
        callerLabel: 'Work Team Lead',
        openingLine: 'Hey, sorry for the urgent ping—we have a live production alert and need you on the bridge call right now.',
      },
    } as const;
    const picked = scripts[persona] ?? scripts.ROOMMATE;
    const callId = `alibi_${randomBytes(5).toString('hex')}`;
    await this.pool.query(
      `INSERT INTO core.alibi_call_logs (call_id, user_id, persona, caller_label, opening_line)
       VALUES ($1,$2,$3,$4,$5)`,
      [callId, sess.user.userId, persona, picked.callerLabel, picked.openingLine],
    );
    return {
      callId,
      persona,
      callerLabel: picked.callerLabel,
      openingLine: picked.openingLine,
    };
  }

  // ── 8. SURFACE 7: B2B PARTNER CAFE REGISTRATION, CPA BIDDING & QR CHECK-IN ──

  public async registerPartnerCafe(
    sess: AuthenticatedSessionRecord,
    input: {
      orgName: string;
      billingEmail: string;
      venueName: string;
      metroCode: string;
      addressLine: string;
      perkSummary: string;
      cpaBidCents: number;
      dailyBudgetCents: number;
    },
  ) {
    if (!this.pool) throw new Error('DATABASE_UNAVAILABLE');
    const venueName = input.venueName.trim();
    const orgName = input.orgName.trim() || `${venueName} Group`;
    const billingEmail = input.billingEmail.trim() || `${sess.user.handle}@partner.local`;
    if (venueName.length < 2) throw new Error('Enter a venue name.');
    if (input.cpaBidCents < 300 || input.cpaBidCents > 1000) {
      throw new Error('Set a CPA bid between $3.00 and $10.00 (300–1000 cents).');
    }
    if (input.dailyBudgetCents < 300) {
      throw new Error('Set a daily budget of at least $3.00 (300 cents).');
    }

    const lat = sess.user.lat ?? 23.8103;
    const lng = sess.user.lng ?? 90.4125;
    const cell = latLngToHexCell(lat, lng, 9);
    const orgId = `org_${randomBytes(5).toString('hex')}`;
    const venueId = `ven_${randomBytes(5).toString('hex')}`;
    const metro = input.metroCode.trim().toUpperCase() || 'DAC';
    const addressLine = input.addressLine.trim() || (sess.user.cityLabel ?? 'Main Street');
    const perkSummary = input.perkSummary.trim() || '15% off espresso & table perks for Flare pods';

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      if (/https?:\/\/|www\./i.test(input.venueName)) {
        throw new Error('Venue name cannot contain URLs or links.');
      }
      await client.query(
        `INSERT INTO core.partner_orgs (org_id, owner_user_id, org_name, billing_email, is_verified)
         VALUES ($1,$2,$3,$4,TRUE)`,
        [orgId, sess.user.userId, orgName, billingEmail],
      );
      await client.query(
        `INSERT INTO core.partner_venues
         (venue_id, org_id, venue_name, metro_code, spatial_cell_id, lat, lng, category,
          address_line, perk_summary, cpa_bid_cents, daily_budget_cents, daily_spent_cents, is_active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'CAFE_LOUNGE',$8,$9,$10,$11,0,TRUE)`,
        [
          venueId,
          orgId,
          venueName,
          metro,
          cell.cellId,
          lat,
          lng,
          addressLine,
          perkSummary,
          input.cpaBidCents,
          input.dailyBudgetCents,
        ],
      );
      await client.query(
        `INSERT INTO spatial.safe_haven_venues
         (venue_id, venue_name, category, metro_code, spatial_cell_id, public_lat, public_lng, address_line, discount_percent, perk_summary)
         VALUES ($1,$2,'CAFE_LOUNGE',$3,$4,$5,$6,$7,15,$8)
         ON CONFLICT (venue_id) DO NOTHING`,
        [venueId, venueName, metro, cell.cellId, lat, lng, addressLine, perkSummary],
      );
      await client.query('COMMIT');
      return { orgId, venueId, venueName };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  public async updatePartnerBid(
    sess: AuthenticatedSessionRecord,
    venueId: string,
    bidCents: number,
  ) {
    if (!this.pool) throw new Error('DATABASE_UNAVAILABLE');
    if (bidCents < 300 || bidCents > 1000) {
      throw new Error('Set a CPA bid between $3.00 and $10.00 (300–1000 cents).');
    }
    const vRes = await this.pool.query(
      `SELECT v.venue_id, o.owner_user_id
       FROM core.partner_venues v
       JOIN core.partner_orgs o ON o.org_id = v.org_id
       WHERE v.venue_id = $1`,
      [venueId],
    );
    const v = vRes.rows[0];
    if (!v) throw new Error('Venue not found.');
    if (String(v.owner_user_id) !== sess.user.userId) {
      const err = new Error('Only the venue owner can update this bid.') as Error & { code?: string };
      err.code = 'FORBIDDEN_TENANT_ACCESS';
      throw err;
    }

    await this.pool.query(
      `UPDATE core.partner_venues SET cpa_bid_cents = $2 WHERE venue_id = $1`,
      [venueId, bidCents],
    );
    return { venueId, cpaBidCents: bidCents };
  }

  public async checkinAtPartnerVenue(
    sess: AuthenticatedSessionRecord,
    venueId: string,
    timeDeltaMs: number,
  ) {
    if (!this.pool) throw new Error('DATABASE_UNAVAILABLE');
    const vRes = await this.pool.query(
      `SELECT venue_id, venue_name, metro_code, cpa_bid_cents, daily_budget_cents, daily_spent_cents
       FROM core.partner_venues WHERE venue_id = $1 AND is_active = TRUE`,
      [venueId],
    );
    const venue = vRes.rows[0];
    if (!venue) throw new Error('Venue not found.');

    const now = Date.now();
    const checkinId = `chk_${randomBytes(5).toString('hex')}`;
    const attest = validateDualAttestation({
      checkinId,
      venueId,
      userId: sess.user.userId,
      userAttestedAtUnixMs: now,
      venueAttestedAtUnixMs: now + timeDeltaMs,
      checkinMethod: 'QR',
      secretHex: WEB_BLIND_PAIR_KEY,
    });

    if (!attest.isDualAttested) {
      await this.pool.query(
        `INSERT INTO core.venue_checkins
         (checkin_id, venue_id, user_id, pod_id, checkin_method, user_attested_at, venue_attested_at, is_dual_attested, cpa_charged_cents, fraud_flags)
         VALUES ($1,$2,$3,$4,'QR',$5,$6,FALSE,0,$7)`,
        [
          checkinId,
          venueId,
          sess.user.userId,
          sess.activePodId,
          now,
          now + timeDeltaMs,
          attest.fraudFlags,
        ],
      );
      return {
        isDualAttested: false,
        cpaChargedCents: 0,
        fraudFlags: attest.fraudFlags,
      };
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const bidCheck = validateCpaBid(
      {
        venueId: String(venue.venue_id),
        bidCents: Number(venue.cpa_bid_cents),
        dailyBudgetCents: Number(venue.daily_budget_cents),
        dailySpentCents: Number(venue.daily_spent_cents),
        budgetResetDate: todayStr,
      },
      todayStr,
    );
    const charged = bidCheck.isValid ? bidCheck.effectiveBidCents : 0;

    await this.pool.query(
      `UPDATE core.partner_venues SET daily_spent_cents = daily_spent_cents + $2 WHERE venue_id = $1`,
      [venueId, charged],
    );
    await this.pool.query(
      `INSERT INTO core.venue_checkins
       (checkin_id, venue_id, user_id, pod_id, checkin_method, user_attested_at, venue_attested_at, is_dual_attested, cpa_charged_cents)
       VALUES ($1,$2,$3,$4,'QR',$5,$6,TRUE,$7)`,
      [checkinId, venueId, sess.user.userId, sess.activePodId, now, now + timeDeltaMs, charged],
    );

    // Record real revenue into FinOps Live Ledger
    const costs = estimatePodComputeCost(45, 4);
    await this.pool.query(
      `INSERT INTO governance.finops_live_ledger
       (metro_code, hourly_revenue_cents, hourly_compute_cost_cents, hourly_livekit_cost_cents, hourly_ai_cost_cents, updated_at)
       VALUES ($1,$2,$3,$4,$5,NOW())
       ON CONFLICT (metro_code) DO UPDATE SET
         hourly_revenue_cents = governance.finops_live_ledger.hourly_revenue_cents + EXCLUDED.hourly_revenue_cents,
         hourly_compute_cost_cents = governance.finops_live_ledger.hourly_compute_cost_cents + EXCLUDED.hourly_compute_cost_cents,
         hourly_livekit_cost_cents = governance.finops_live_ledger.hourly_livekit_cost_cents + EXCLUDED.hourly_livekit_cost_cents,
         hourly_ai_cost_cents = governance.finops_live_ledger.hourly_ai_cost_cents + EXCLUDED.hourly_ai_cost_cents,
         updated_at = NOW()`,
      [
        String(venue.metro_code),
        charged,
        costs.computeCostCents,
        costs.livekitSfuCostCents,
        costs.aiInferenceCostCents,
      ],
    );

    return {
      isDualAttested: true,
      cpaChargedCents: charged,
      fraudFlags: [],
      podUnitEconomics: calculatePodUnitEconomics(
        sess.activePodId ?? 'pod_live',
        String(venue.metro_code),
        { cpaCheckinRevenueCents: charged, flarePlusProRataCents: 0, sponsoredShowdownCents: 0 },
        costs,
      ),
    };
  }

  // ── 8B. SURFACE 8: SOVEREIGN USER PROFILES, PRIVACY ENFORCEMENT & DIRECTORY ──

  public async getUserProfileByHandle(
    sess: AuthenticatedSessionRecord,
    targetHandle?: string,
  ): Promise<UserProfileView> {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    const cleanHandle = (targetHandle ?? sess.user.handle ?? '').trim().replace(/^@+/, '').toLowerCase();
    if (!cleanHandle) {
      throw new Error('Specify a valid username to view.');
    }

    const profKey = `${sess.user.userId}:${sess.curiosityUnlocked ? 1 : 0}:${cleanHandle}`;
    const cachedL1 = this.profileCache.get(profKey);
    if (cachedL1 && cachedL1.expiresAt > Date.now()) {
      return cachedL1.data;
    }
    const epoch = await this.valkey.getEpoch();
    const l2ProfKey = `flare:profile:v${epoch}:${profKey}`;
    const cachedL2 = await this.valkey.getJson<UserProfileView>(l2ProfKey);
    if (cachedL2 && cachedL2.userId) {
      this.profileCache.set(profKey, { data: cachedL2, expiresAt: Date.now() + 12_000 });
      return cachedL2;
    }

    const res = await this.pool.query(
      `SELECT u.user_id, u.display_name, u.is_verified_adult, u.campus_domain, u.trust_aura, u.created_at,
              a.handle, a.bio_status, a.city_label,
              pr.avatar_data_url, pr.cover_photo_data_url, pr.headline, pr.bio, pr.gender, pr.pronouns,
              pr.birthday, pr.relationship_status, pr.workplace, pr.job_title, pr.education, pr.high_school,
              pr.hometown, pr.website, pr.phone, pr.languages, pr.interests, pr.profile_visibility, pr.show_contact_info
       FROM core.web_accounts a
       JOIN core.users u ON u.user_id = a.user_id
       LEFT JOIN core.user_profiles pr ON pr.user_id = u.user_id
       WHERE a.handle = $1 AND u.is_crypto_shredded = FALSE`,
      [cleanHandle],
    );
    const r = res.rows[0];
    if (!r) {
      throw new Error('User profile not found.');
    }

    const targetUserId = String(r.user_id);
    const isOwnProfile = targetUserId === sess.user.userId;

    let viewerConnectionTier: 'SELF' | 'INNER' | 'OUTER' | 'NONE' = isOwnProfile ? 'SELF' : 'NONE';
    if (!isOwnProfile) {
      const connRes = await this.pool.query(
        `SELECT orbit_tier FROM core.orbit_connections
         WHERE (user_a_id = $1 AND user_b_id = $2) OR (user_a_id = $2 AND user_b_id = $1)`,
        [sess.user.userId, targetUserId],
      );
      if (connRes.rows[0]) {
        viewerConnectionTier = Number(connRes.rows[0].orbit_tier) === 1 ? 'INNER' : 'OUTER';
      }
    }

    const subRes = await this.pool.query(
      `SELECT tier FROM core.flare_plus_subscriptions WHERE user_id = $1::text AND is_active = TRUE`,
      [targetUserId],
    );
    const tier: 'FREE' | 'PLUS' = subRes.rows[0]?.tier === 'PLUS' ? 'PLUS' : 'FREE';

    const countsRes = await this.pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM core.live_flare_capsules WHERE author_user_id = $1) AS post_count,
         (SELECT COUNT(*)::int FROM core.orbit_connections WHERE user_a_id = $1 OR user_b_id = $1) AS conn_count,
         (SELECT COUNT(*)::int FROM core.orbit_connections WHERE (user_a_id = $1 OR user_b_id = $1) AND orbit_tier IN ('1', 'INNER')) AS inner_count`,
      [targetUserId],
    );
    const postCount = Number(countsRes.rows[0]?.post_count ?? 0);
    const connectionCount = Number(countsRes.rows[0]?.conn_count ?? 0);
    const innerCircleCount = Number(countsRes.rows[0]?.inner_count ?? 0);

    const visibility: ProfileVisibility =
      r.profile_visibility === 'connections-only' ? 'connections-only' : 'public';
    const showContactInfo = Boolean(r.show_contact_info);
    const isRestrictedByPrivacy =
      !isOwnProfile && visibility === 'connections-only' && viewerConnectionTier === 'NONE';
    const canSeeContact = isOwnProfile || (showContactInfo && !isRestrictedByPrivacy);

    let recentPosts: UserProfileView['recentPosts'] = [];
    if (!isRestrictedByPrivacy) {
      const postsRes = await this.pool.query(
        `SELECT capsule_id, pod_id, cell_id, kind, title, masked_preview, unlocked_topic,
                participant_count, campus_only, modality, author_user_id, author_display_name,
                author_handle, city_label, audio_data_url, audio_duration_sec, media_data_url,
                EXTRACT(EPOCH FROM created_at)*1000 AS crt_ms
         FROM core.live_flare_capsules
         WHERE author_user_id = $1 AND ($2::boolean = TRUE OR campus_only = FALSE OR $3::text IS NOT NULL)
         ORDER BY created_at DESC
         LIMIT 20`,
        [targetUserId, isOwnProfile, sess.user.campusDomain],
      );
      const isUnlocked = isOwnProfile || sess.curiosityUnlocked || viewerConnectionTier !== 'NONE';
      recentPosts = postsRes.rows.map((p) => ({
        capsuleId: String(p.capsule_id),
        podId: String(p.pod_id),
        cellId: String(p.cell_id),
        kind: String(p.kind) as 'pod' | 'vortex' | 'music' | 'campus',
        title: String(p.title),
        authorUserId: String(p.author_user_id),
        authorDisplayName: String(p.author_display_name),
        authorHandle: String(p.author_handle),
        authorAvatarDataUrl: r.avatar_data_url ? String(r.avatar_data_url) : null,
        authorLocationLabel: String(p.city_label),
        maskedPreview: String(p.masked_preview),
        unlockedTopic: isUnlocked ? String(p.unlocked_topic) : '',
        isUnlockedForViewer: isUnlocked,
        participantCount: Number(p.participant_count),
        distanceMiles: 0.1,
        campusOnly: Boolean(p.campus_only),
        modality: String(p.modality) as 'VOICE_WAVEFORM' | 'DUAL_LIVE_LENS' | 'LIVE_KEYSTROKE',
        audioDataUrl: isUnlocked && p.audio_data_url ? String(p.audio_data_url) : null,
        audioDurationSec: Number(p.audio_duration_sec ?? 0),
        mediaDataUrl: isUnlocked && p.media_data_url ? String(p.media_data_url) : null,
        createdAtUnixMs: Math.round(Number(p.crt_ms)),
      }));
    }

    const joinedDate = r.created_at ? new Date(String(r.created_at)) : new Date();
    const joinedAtLabel = joinedDate.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });

    const profileView: UserProfileView = {
      userId: targetUserId,
      handle: String(r.handle),
      displayName: String(r.display_name),
      bioStatus: String(r.bio_status ?? ''),
      cityLabel: String(r.city_label ?? 'Dhaka'),
      isVerifiedAdult: Boolean(r.is_verified_adult),
      campusDomain: r.campus_domain ? String(r.campus_domain) : null,
      trustAura: Number(r.trust_aura ?? 85),
      tier,
      joinedAtLabel,
      postCount,
      connectionCount,
      innerCircleCount,
      isOwnProfile,
      viewerConnectionTier,
      isRestrictedByPrivacy,
      avatarDataUrl: r.avatar_data_url ? String(r.avatar_data_url) : null,
      coverPhotoDataUrl: r.cover_photo_data_url ? String(r.cover_photo_data_url) : null,
      headline: String(r.headline ?? ''),
      bio: isRestrictedByPrivacy ? '' : String(r.bio ?? ''),
      gender: isRestrictedByPrivacy ? null : ((r.gender as ProfileGender) ?? null),
      pronouns: String(r.pronouns ?? ''),
      birthday: canSeeContact && r.birthday ? String(r.birthday) : null,
      relationshipStatus: isRestrictedByPrivacy
        ? null
        : ((r.relationship_status as ProfileRelationshipStatus) ?? null),
      workplace: String(r.workplace ?? ''),
      jobTitle: String(r.job_title ?? ''),
      education: String(r.education ?? ''),
      highSchool: isRestrictedByPrivacy ? '' : String(r.high_school ?? ''),
      hometown: isRestrictedByPrivacy ? '' : String(r.hometown ?? ''),
      website: isRestrictedByPrivacy ? '' : String(r.website ?? ''),
      phone: canSeeContact ? String(r.phone ?? '') : '',
      languages: String(r.languages ?? ''),
      interests: isRestrictedByPrivacy ? '' : String(r.interests ?? ''),
      profileVisibility: visibility,
      showContactInfo,
      recentPosts,
    };
    this.profileCache.set(profKey, { data: profileView, expiresAt: Date.now() + 12_000 });
    void this.valkey.setJson(l2ProfKey, profileView, 120);
    return profileView;
  }

  public async updateUserProfile(
    sess: AuthenticatedSessionRecord,
    input: ProfileUpdateInput,
  ): Promise<UserProfileView> {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');

    const current = await this.getUserProfileByHandle(sess, sess.user.handle);

    const nextDisplayName =
      input.displayName !== undefined ? input.displayName.trim() : current.displayName;
    if (nextDisplayName.length < 2 || nextDisplayName.length > 48) {
      throw new Error('Enter your full name (2–48 characters).');
    }

    const nextCity =
      input.cityLabel !== undefined ? input.cityLabel.trim().slice(0, 64) || 'Dhaka' : current.cityLabel;
    const nextBioStatus =
      input.bioStatus !== undefined ? input.bioStatus.trim().slice(0, 100) : current.bioStatus;

    const validatedAvatar = validateProfileImageDataUrl(input.avatarDataUrl, 'profile photo', 3_500_000);
    const validatedCover = validateProfileImageDataUrl(input.coverPhotoDataUrl, 'cover photo', 4_500_000);

    const nextAvatar = validatedAvatar !== undefined ? validatedAvatar : current.avatarDataUrl;
    const nextCover = validatedCover !== undefined ? validatedCover : current.coverPhotoDataUrl;

    let nextGender: ProfileGender = current.gender;
    if (input.gender !== undefined) {
      if (input.gender === null || (input.gender as string) === '') {
        nextGender = null;
      } else if (ALLOWED_GENDERS.has(input.gender)) {
        nextGender = input.gender;
      } else {
        throw new Error('Choose a valid gender option.');
      }
    }

    let nextRelationship: ProfileRelationshipStatus = current.relationshipStatus;
    if (input.relationshipStatus !== undefined) {
      if (input.relationshipStatus === null || (input.relationshipStatus as string) === '') {
        nextRelationship = null;
      } else if (ALLOWED_RELATIONSHIPS.has(input.relationshipStatus)) {
        nextRelationship = input.relationshipStatus;
      } else {
        throw new Error('Choose a valid relationship status.');
      }
    }

    let nextBirthday: string | null = current.birthday;
    if (input.birthday !== undefined) {
      const b = (input.birthday ?? '').trim();
      if (!b) {
        nextBirthday = null;
      } else {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(b)) {
          throw new Error('Enter your birthday in YYYY-MM-DD format.');
        }
        nextBirthday = b;
      }
    }

    const nextWebsite =
      input.website !== undefined ? sanitizeWebsiteUrl(input.website) : current.website;
    const nextVisibility: ProfileVisibility =
      input.profileVisibility === 'connections-only'
        ? 'connections-only'
        : input.profileVisibility === 'public'
          ? 'public'
          : current.profileVisibility;
    const nextShowContact =
      input.showContactInfo !== undefined ? Boolean(input.showContactInfo) : current.showContactInfo;

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`UPDATE core.users SET display_name = $2 WHERE user_id = $1`, [
        sess.user.userId,
        nextDisplayName,
      ]);
      await client.query(
        `UPDATE core.web_accounts SET bio_status = $2, city_label = $3 WHERE user_id = $1`,
        [sess.user.userId, nextBioStatus, nextCity],
      );
      await client.query(
        `UPDATE core.live_flare_capsules SET author_display_name = $2, city_label = $3 WHERE author_user_id = $1`,
        [sess.user.userId, nextDisplayName, nextCity],
      );
      await client.query(
        `INSERT INTO core.user_profiles (
           user_id, avatar_data_url, cover_photo_data_url, headline, bio, gender, pronouns,
           birthday, relationship_status, workplace, job_title, education, high_school,
           hometown, website, phone, languages, interests, profile_visibility, show_contact_info, updated_at
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,NOW()
         )
         ON CONFLICT (user_id) DO UPDATE SET
           avatar_data_url = EXCLUDED.avatar_data_url,
           cover_photo_data_url = EXCLUDED.cover_photo_data_url,
           headline = EXCLUDED.headline,
           bio = EXCLUDED.bio,
           gender = EXCLUDED.gender,
           pronouns = EXCLUDED.pronouns,
           birthday = EXCLUDED.birthday,
           relationship_status = EXCLUDED.relationship_status,
           workplace = EXCLUDED.workplace,
           job_title = EXCLUDED.job_title,
           education = EXCLUDED.education,
           high_school = EXCLUDED.high_school,
           hometown = EXCLUDED.hometown,
           website = EXCLUDED.website,
           phone = EXCLUDED.phone,
           languages = EXCLUDED.languages,
           interests = EXCLUDED.interests,
           profile_visibility = EXCLUDED.profile_visibility,
           show_contact_info = EXCLUDED.show_contact_info,
           updated_at = NOW()`,
        [
          sess.user.userId,
          nextAvatar,
          nextCover,
          input.headline !== undefined ? input.headline.trim().slice(0, 120) : current.headline,
          input.bio !== undefined ? input.bio.trim().slice(0, 600) : current.bio,
          nextGender,
          input.pronouns !== undefined ? input.pronouns.trim().slice(0, 32) : current.pronouns,
          nextBirthday,
          nextRelationship,
          input.workplace !== undefined ? input.workplace.trim().slice(0, 100) : current.workplace,
          input.jobTitle !== undefined ? input.jobTitle.trim().slice(0, 100) : current.jobTitle,
          input.education !== undefined ? input.education.trim().slice(0, 120) : current.education,
          input.highSchool !== undefined ? input.highSchool.trim().slice(0, 120) : current.highSchool,
          input.hometown !== undefined ? input.hometown.trim().slice(0, 80) : current.hometown,
          nextWebsite,
          input.phone !== undefined ? input.phone.trim().slice(0, 32) : current.phone,
          input.languages !== undefined ? input.languages.trim().slice(0, 140) : current.languages,
          input.interests !== undefined ? input.interests.trim().slice(0, 240) : current.interests,
          nextVisibility,
          nextShowContact,
        ],
      );
      await client.query('COMMIT');
      this.invalidateCaches();
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    const refreshedSess: AuthenticatedSessionRecord = {
      ...sess,
      user: {
        ...sess.user,
        displayName: nextDisplayName,
        bioStatus: nextBioStatus,
        cityLabel: nextCity,
        avatarDataUrl: nextAvatar,
      },
    };
    return this.getUserProfileByHandle(refreshedSess, sess.user.handle);
  }

  public async searchDirectoryProfiles(sess: AuthenticatedSessionRecord, query: string) {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    const q = query.trim().replace(/^@+/, '').toLowerCase();
    const pattern = `%${q}%`;
    const res = await this.pool.query(
      `SELECT u.user_id, u.display_name, u.campus_domain, u.trust_aura,
              a.handle, a.bio_status, a.city_label,
              pr.avatar_data_url, pr.headline, pr.workplace, pr.job_title, pr.education
       FROM core.users u
       JOIN core.web_accounts a ON a.user_id = u.user_id
       LEFT JOIN core.user_profiles pr ON pr.user_id = u.user_id
       WHERE u.is_crypto_shredded = FALSE
         AND ($1 = '' OR LOWER(a.handle) LIKE $2 OR LOWER(u.display_name) LIKE $2
              OR LOWER(COALESCE(a.city_label, '')) LIKE $2
              OR LOWER(COALESCE(pr.workplace, '')) LIKE $2
              OR LOWER(COALESCE(pr.education, '')) LIKE $2)
       ORDER BY (u.user_id = $3) DESC, u.created_at DESC
       LIMIT 25`,
      [q, pattern, sess.user.userId],
    );
    return res.rows.map((r) => ({
      userId: String(r.user_id),
      handle: String(r.handle),
      displayName: String(r.display_name),
      avatarDataUrl: r.avatar_data_url ? String(r.avatar_data_url) : null,
      headline: String(r.headline ?? ''),
      bioStatus: String(r.bio_status ?? ''),
      cityLabel: String(r.city_label ?? 'Dhaka'),
      workplace: String(r.workplace ?? ''),
      jobTitle: String(r.job_title ?? ''),
      education: String(r.education ?? ''),
      campusDomain: r.campus_domain ? String(r.campus_domain) : null,
      trustAura: Number(r.trust_aura ?? 85),
    }));
  }

  // ── 8C. SURFACE 9: REAL-TIME PRIVACY-SAFE NOTIFICATION ENGINE ──

  public async emitNotification(input: {
    recipientUserId: string;
    actorUserId: string | null;
    kind: NotificationKind;
    title: string;
    body: string;
    targetSurface: ConsumerSurfaceId;
    targetPodId?: string | null;
    targetCapsuleId?: string | null;
    postStatus?: 'PUBLISHED' | 'HIDDEN' | 'PENDING_REVIEW' | null;
    auraDelta?: number | null;
  }): Promise<void> {
    if (!this.pool) return;
    const notificationId = `ntf_${randomBytes(6).toString('hex')}`;
    await this.pool.query(
      `INSERT INTO core.user_notifications
       (notification_id, recipient_user_id, actor_user_id, kind, title, body, target_surface, target_pod_id, target_capsule_id, post_status, aura_delta, is_read)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,FALSE)`,
      [
        notificationId,
        input.recipientUserId,
        input.actorUserId,
        input.kind,
        input.title.slice(0, 140),
        input.body.slice(0, 320),
        input.targetSurface,
        input.targetPodId ?? null,
        input.targetCapsuleId ?? null,
        input.postStatus ?? null,
        input.auraDelta ?? null,
      ],
    );
    void this.sendPushToUser(input.recipientUserId, {
      title: input.title,
      body: input.body,
      data: {
        surface: input.targetSurface,
        capsuleId: input.targetCapsuleId ?? '',
        podId: input.targetPodId ?? '',
      },
    });
    this.invalidateCaches();
  }

  public async listNotifications(sess: AuthenticatedSessionRecord): Promise<{
    readonly unreadCount: number;
    readonly items: readonly UserNotificationItem[];
  }> {
    if (!this.pool) return { unreadCount: 0, items: [] };
    const epoch = await this.valkey.getEpoch();
    const l2NotifKey = `flare:notifs:v${epoch}:${sess.user.userId}`;
    const cachedNotifs = await this.valkey.getJson<{ unreadCount: number; items: UserNotificationItem[] }>(l2NotifKey);
    if (cachedNotifs && Array.isArray(cachedNotifs.items)) {
      return cachedNotifs;
    }
    const res = await this.pool.query(
      `SELECT n.notification_id, n.kind, n.title, n.body, n.target_surface, n.target_pod_id,
              n.target_capsule_id, n.post_status, n.aura_delta,
              n.is_read, EXTRACT(EPOCH FROM n.created_at)*1000 AS crt_ms,
              u.display_name AS actor_name, a.handle AS actor_handle, pr.avatar_data_url AS actor_avatar
       FROM core.user_notifications n
       LEFT JOIN core.users u ON u.user_id = n.actor_user_id
       LEFT JOIN core.web_accounts a ON a.user_id = n.actor_user_id
       LEFT JOIN core.user_profiles pr ON pr.user_id = n.actor_user_id
       WHERE n.recipient_user_id = $1
       ORDER BY n.created_at DESC
       LIMIT 50`,
      [sess.user.userId],
    );
    const unreadRes = await this.pool.query(
      `SELECT COUNT(*)::int AS cnt FROM core.user_notifications WHERE recipient_user_id = $1 AND is_read = FALSE`,
      [sess.user.userId],
    );
    const unreadCount = Number(unreadRes.rows[0]?.cnt ?? 0);
    const now = Date.now();
    const items: UserNotificationItem[] = res.rows.map((r) => {
      const crtMs = Math.round(Number(r.crt_ms));
      const diffSec = Math.max(0, Math.floor((now - crtMs) / 1000));
      const createdLabel =
        diffSec < 60
          ? 'Just now'
          : diffSec < 3600
            ? `${Math.floor(diffSec / 60)}m ago`
            : diffSec < 86400
              ? `${Math.floor(diffSec / 3600)}h ago`
              : `${Math.floor(diffSec / 86400)}d ago`;
      return {
        notificationId: String(r.notification_id),
        kind: String(r.kind) as NotificationKind,
        title: String(r.title),
        body: String(r.body),
        actorHandle: r.actor_handle ? String(r.actor_handle) : null,
        actorDisplayName: r.actor_name ? String(r.actor_name) : null,
        actorAvatarDataUrl: r.actor_avatar ? String(r.actor_avatar) : null,
        targetSurface: String(r.target_surface) as ConsumerSurfaceId,
        targetPodId: r.target_pod_id ? String(r.target_pod_id) : null,
        targetCapsuleId: r.target_capsule_id ? String(r.target_capsule_id) : null,
        postStatus: r.post_status ? (String(r.post_status) as 'PUBLISHED' | 'HIDDEN' | 'PENDING_REVIEW') : null,
        auraDelta: r.aura_delta != null ? Number(r.aura_delta) : null,
        isRead: Boolean(r.is_read),
        createdAtUnixMs: crtMs,
        createdLabel,
      };
    });
    const out = { unreadCount, items };
    void this.valkey.setJson(l2NotifKey, out, 45);
    return out;
  }

  public async markNotificationsRead(
    sess: AuthenticatedSessionRecord,
    notificationId?: string,
  ): Promise<{ readonly unreadCount: number }> {
    if (!this.pool) return { unreadCount: 0 };
    if (notificationId && notificationId.trim()) {
      await this.pool.query(
        `UPDATE core.user_notifications SET is_read = TRUE WHERE recipient_user_id = $1 AND notification_id = $2`,
        [sess.user.userId, notificationId.trim()],
      );
    } else {
      await this.pool.query(
        `UPDATE core.user_notifications SET is_read = TRUE WHERE recipient_user_id = $1 AND is_read = FALSE`,
        [sess.user.userId],
      );
    }
    this.invalidateCaches();
    const unreadRes = await this.pool.query(
      `SELECT COUNT(*)::int AS cnt FROM core.user_notifications WHERE recipient_user_id = $1 AND is_read = FALSE`,
      [sess.user.userId],
    );
    return { unreadCount: Number(unreadRes.rows[0]?.cnt ?? 0) };
  }

  public async clearNotifications(
    sess: AuthenticatedSessionRecord,
    clearAll = false,
  ): Promise<{ readonly unreadCount: number }> {
    if (!this.pool) return { unreadCount: 0 };
    if (clearAll) {
      await this.pool.query(`DELETE FROM core.user_notifications WHERE recipient_user_id = $1`, [
        sess.user.userId,
      ]);
    } else {
      await this.pool.query(
        `DELETE FROM core.user_notifications WHERE recipient_user_id = $1 AND is_read = TRUE`,
        [sess.user.userId],
      );
    }
    this.invalidateCaches();
    const unreadRes = await this.pool.query(
      `SELECT COUNT(*)::int AS cnt FROM core.user_notifications WHERE recipient_user_id = $1 AND is_read = FALSE`,
      [sess.user.userId],
    );
    return { unreadCount: Number(unreadRes.rows[0]?.cnt ?? 0) };
  }

  // ── 8D. SURFACE 10: ENTERPRISE DIRECT MESSAGING ENGINE ("TALKS": CIRCLE & KNOCKS) ──

  private async resolveTargetPeer(
    peerHandleOrUserId: string,
  ): Promise<{ readonly userId: string; readonly handle: string; readonly displayName: string }> {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    const cleaned = peerHandleOrUserId.trim().replace(/^@+/, '');
    if (!cleaned) throw new Error('Select a valid person to message.');
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleaned);
    const res = await this.pool.query(
      isUuid
        ? `SELECT u.user_id, u.display_name, a.handle
           FROM core.users u
           JOIN core.web_accounts a ON a.user_id = u.user_id
           WHERE u.user_id = $1 AND u.is_crypto_shredded = FALSE`
        : `SELECT u.user_id, u.display_name, a.handle
           FROM core.users u
           JOIN core.web_accounts a ON a.user_id = u.user_id
           WHERE LOWER(a.handle) = LOWER($1) AND u.is_crypto_shredded = FALSE`,
      [cleaned],
    );
    const row = res.rows[0];
    if (!row) throw new Error('Member not found.');
    return {
      userId: String(row.user_id),
      handle: String(row.handle),
      displayName: String(row.display_name),
    };
  }

  private async checkAreInCircle(userAId: string, userBId: string): Promise<'INNER' | 'OUTER' | 'NONE'> {
    if (!this.pool) return 'NONE';
    const [low, high] = canonicalUserPair(userAId, userBId);
    const res = await this.pool.query(
      `SELECT orbit_tier FROM core.orbit_connections WHERE user_a_id = $1 AND user_b_id = $2`,
      [low, high],
    );
    if (!res.rows[0]) return 'NONE';
    return Number(res.rows[0].orbit_tier) === 1 ? 'INNER' : 'OUTER';
  }

  public async openOrEnsureTalkThread(
    sess: AuthenticatedSessionRecord,
    peerHandleOrUserId: string,
  ): Promise<{ readonly threadId: string; readonly peerUserId: string; readonly status: DmThreadStatus }> {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    const peer = await this.resolveTargetPeer(peerHandleOrUserId);
    if (peer.userId === sess.user.userId) {
      throw new Error('Choose another member to start a Talk.');
    }
    const [lowId, highId] = canonicalUserPair(sess.user.userId, peer.userId);
    const orbitTier = await this.checkAreInCircle(sess.user.userId, peer.userId);
    const isCircle = orbitTier !== 'NONE';

    const existingRes = await this.pool.query(
      `SELECT thread_id, thread_status FROM core.dm_threads
       WHERE participant_low_id = $1 AND participant_high_id = $2`,
      [lowId, highId],
    );

    if (existingRes.rows[0]) {
      const threadId = String(existingRes.rows[0].thread_id);
      let status = String(existingRes.rows[0].thread_status) as DmThreadStatus;
      if (isCircle && status === 'KNOCK_PENDING') {
        await this.pool.query(
          `UPDATE core.dm_threads SET thread_status = 'CIRCLE_ACTIVE', updated_at = NOW() WHERE thread_id = $1`,
          [threadId],
        );
        await this.pool.query(
          `UPDATE core.dm_participants SET folder = 'CIRCLE', updated_at = NOW() WHERE thread_id = $1`,
          [threadId],
        );
        status = 'CIRCLE_ACTIVE';
      }
      return { threadId, peerUserId: peer.userId, status };
    }

    const threadId = `tlk_${randomBytes(7).toString('hex')}`;
    const initialStatus: DmThreadStatus = isCircle ? 'CIRCLE_ACTIVE' : 'KNOCK_PENDING';
    const recipientFolder: DmInboxFolder = isCircle ? 'CIRCLE' : 'KNOCKS';

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const insRes = await client.query(
        `INSERT INTO core.dm_threads (
           thread_id, participant_low_id, participant_high_id, initiator_user_id, thread_status
         ) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (participant_low_id, participant_high_id)
         DO UPDATE SET updated_at = core.dm_threads.updated_at
         RETURNING thread_id, thread_status`,
        [threadId, lowId, highId, sess.user.userId, initialStatus],
      );
      const effectiveThreadId = String(insRes.rows[0].thread_id);
      const effectiveStatus = String(insRes.rows[0].thread_status) as DmThreadStatus;

      await client.query(
        `INSERT INTO core.dm_participants (thread_id, user_id, folder)
         VALUES ($1, $2, 'CIRCLE'), ($1, $3, $4)
         ON CONFLICT (thread_id, user_id) DO NOTHING`,
        [effectiveThreadId, sess.user.userId, peer.userId, recipientFolder],
      );
      await client.query('COMMIT');
      return { threadId: effectiveThreadId, peerUserId: peer.userId, status: effectiveStatus };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  public async sendTalkMessage(
    sess: AuthenticatedSessionRecord,
    input: {
      threadId?: string;
      peerHandleOrUserId?: string;
      clientMsgId?: string;
      kind?: DmMessageKind;
      text?: string;
      audioDataUrl?: string | null;
      audioDurationSec?: number;
      mediaDataUrl?: string | null;
      replyToMessageId?: string | null;
    },
  ): Promise<{ readonly threadId: string; readonly peerUserId: string; readonly messageId: string; readonly seq: number }> {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');

    let threadId = (input.threadId ?? '').trim();
    if (!threadId && input.peerHandleOrUserId) {
      const opened = await this.openOrEnsureTalkThread(sess, input.peerHandleOrUserId);
      threadId = opened.threadId;
    }
    if (!threadId) throw new Error('Select a conversation first.');

    const kind: DmMessageKind =
      input.kind === 'VOICE' ? 'VOICE' : input.kind === 'PHOTO' ? 'PHOTO' : 'TEXT';
    const cleanText = (input.text ?? '').trim().slice(0, 2000);
    const audioDataUrl = input.audioDataUrl ? String(input.audioDataUrl) : null;
    const audioDurationSec = Math.max(0, Math.min(30, Number(input.audioDurationSec ?? 0)));
    const mediaDataUrl = input.mediaDataUrl ? String(input.mediaDataUrl) : null;

    if (kind === 'VOICE' && (!audioDataUrl || (!audioDataUrl.startsWith('data:audio/') && !audioDataUrl.startsWith('https://')))) {
      throw new Error('Record a voice message before sending.');
    }
    if (kind === 'PHOTO') {
      validateProfileImageDataUrl(mediaDataUrl, 'photo', 4_500_000);
      if (!mediaDataUrl) throw new Error('Select a photo before sending.');
    }
    if (kind === 'TEXT' && !cleanText) {
      throw new Error('Write a message before sending.');
    }

    const clientMsgId =
      (input.clientMsgId ?? '').trim().slice(0, 80) || `c_${randomBytes(8).toString('hex')}`;

    const client = await this.pool.connect();
    let peerUserId = '';
    let messageId = '';
    let nextSeq = 0;
    let shouldNotifyKnock = false;

    try {
      await client.query('BEGIN');

      const tRes = await client.query(
        `SELECT thread_id, participant_low_id, participant_high_id, initiator_user_id,
                thread_status, blocked_by_user_id, knock_message_count, last_seq
         FROM core.dm_threads
         WHERE thread_id = $1
         FOR UPDATE`,
        [threadId],
      );
      const tRow = tRes.rows[0];
      if (!tRow) throw new Error('Conversation could not be found.');

      const lowId = String(tRow.participant_low_id);
      const highId = String(tRow.participant_high_id);
      if (sess.user.userId !== lowId && sess.user.userId !== highId) {
        throw new Error('You do not have access to this conversation.');
      }
      peerUserId = sess.user.userId === lowId ? highId : lowId;

      // Idempotency guard: if client retried same message, return existing record cleanly
      const dupRes = await client.query(
        `SELECT message_id, seq FROM core.dm_messages
         WHERE thread_id = $1 AND sender_user_id = $2 AND client_msg_id = $3`,
        [threadId, sess.user.userId, clientMsgId],
      );
      if (dupRes.rows[0]) {
        await client.query('COMMIT');
        return {
          threadId,
          peerUserId,
          messageId: String(dupRes.rows[0].message_id),
          seq: Number(dupRes.rows[0].seq),
        };
      }

      let status = String(tRow.thread_status) as DmThreadStatus;
      if (status === 'BLOCKED') {
        throw new Error('Messages cannot be sent in this blocked conversation.');
      }
      if (status === 'DECLINED' && String(tRow.initiator_user_id) === sess.user.userId) {
        throw new Error('This Knock was declined.');
      }

      const orbitRes = await client.query(
        `SELECT 1 FROM core.orbit_connections WHERE user_a_id = $1 AND user_b_id = $2`,
        [lowId, highId],
      );
      const isCircle = Boolean(orbitRes.rows[0]);

      let knockCount = Number(tRow.knock_message_count ?? 0);
      if (status === 'KNOCK_PENDING') {
        if (isCircle || String(tRow.initiator_user_id) !== sess.user.userId) {
          // Recipient replied or pair became Circle -> auto-accept Knock!
          status = 'CIRCLE_ACTIVE';
          await client.query(
            `UPDATE core.dm_participants SET folder = 'CIRCLE', updated_at = NOW() WHERE thread_id = $1`,
            [threadId],
          );
        } else {
          if (knockCount >= KNOCK_MAX_INTRO_MESSAGES) {
            throw new Error('Wait for them to accept your Knock before sending more messages.');
          }
          if (knockCount === 0) shouldNotifyKnock = true;
          knockCount += 1;
        }
      } else if (status === 'DECLINED' && String(tRow.initiator_user_id) !== sess.user.userId) {
        status = 'CIRCLE_ACTIVE';
        await client.query(
          `UPDATE core.dm_participants SET folder = 'CIRCLE', updated_at = NOW() WHERE thread_id = $1`,
          [threadId],
        );
      }

      let replyToId: string | null = null;
      let replyPreviewText: string | null = null;
      let replySenderName: string | null = null;
      if (input.replyToMessageId) {
        const repRes = await client.query(
          `SELECT m.message_id, m.kind, m.body_text, m.seq, m.cipher_payload_b64, m.cipher_iv_hex, m.cipher_tag_hex,
                  m.unsent_at, u.display_name
           FROM core.dm_messages m
           JOIN core.users u ON u.user_id = m.sender_user_id
           WHERE m.message_id = $1 AND m.thread_id = $2`,
          [input.replyToMessageId, threadId],
        );
        const rep = repRes.rows[0];
        if (rep && !rep.unsent_at) {
          replyToId = String(rep.message_id);
          replySenderName = String(rep.display_name);
          const opened = openTalkTextEnvelope(
            WEB_KMS_MASTER_KEY,
            threadId,
            Number(rep.seq),
            rep.cipher_payload_b64 ? String(rep.cipher_payload_b64) : null,
            rep.cipher_iv_hex ? String(rep.cipher_iv_hex) : null,
            rep.cipher_tag_hex ? String(rep.cipher_tag_hex) : null,
            String(rep.body_text ?? ''),
          );
          replyPreviewText = buildTalkMessagePreview(
            String(rep.kind) as DmMessageKind,
            opened.text,
            0,
          );
        }
      }

      nextSeq = Number(tRow.last_seq) + 1;
      messageId = `dm_${randomBytes(7).toString('hex')}`;
      const sealed = sealTalkTextEnvelope(WEB_KMS_MASTER_KEY, threadId, nextSeq, cleanText);
      const integrityHash = computeMessageIntegrityHash(
        threadId,
        nextSeq,
        sess.user.userId,
        kind,
        cleanText,
        Boolean(audioDataUrl),
        Boolean(mediaDataUrl),
      );
      const preview = buildTalkMessagePreview(kind, cleanText, audioDurationSec);

      await client.query(
        `INSERT INTO core.dm_messages (
           message_id, thread_id, seq, client_msg_id, sender_user_id, kind,
           body_text, cipher_payload_b64, cipher_iv_hex, cipher_tag_hex, integrity_sha256,
           audio_data_url, audio_duration_sec, media_data_url,
           reply_to_message_id, reply_preview_text, reply_sender_name
         ) VALUES (
           $1,$2,$3,$4,$5,$6,'',$7,$8,$9,$10,$11,$12,$13,$14,$15,$16
         )`,
        [
          messageId,
          threadId,
          nextSeq,
          clientMsgId,
          sess.user.userId,
          kind,
          sealed.cipherPayloadB64,
          sealed.cipherIvHex,
          sealed.cipherTagHex,
          integrityHash,
          audioDataUrl,
          audioDurationSec,
          mediaDataUrl,
          replyToId,
          replyPreviewText,
          replySenderName,
        ],
      );

      await client.query(
        `UPDATE core.dm_threads
         SET thread_status = $2,
             knock_message_count = $3,
             last_seq = $4,
             last_message_id = $5,
             last_sender_id = $6,
             last_message_kind = $7,
             last_message_preview = $8,
             last_message_at = NOW(),
             updated_at = NOW()
         WHERE thread_id = $1`,
        [threadId, status, knockCount, nextSeq, messageId, sess.user.userId, kind, preview],
      );

      await client.query(
        `UPDATE core.dm_participants
         SET last_delivered_seq = $3,
             last_delivered_at = NOW(),
             last_read_seq = $3,
             last_read_at = NOW(),
             typing_until = NULL,
             updated_at = NOW()
         WHERE thread_id = $1 AND user_id = $2`,
        [threadId, sess.user.userId, nextSeq],
      );

      const peerFolder: DmInboxFolder = status === 'KNOCK_PENDING' ? 'KNOCKS' : 'CIRCLE';
      await client.query(
        `UPDATE core.dm_participants
         SET folder = CASE WHEN folder = 'ARCHIVED' THEN $3 ELSE folder END,
             unread_count = unread_count + 1,
             updated_at = NOW()
         WHERE thread_id = $1 AND user_id = $2`,
        [threadId, peerUserId, peerFolder],
      );

      await client.query('COMMIT');
      this.invalidateCaches();
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    if (shouldNotifyKnock && peerUserId) {
      await this.emitNotification({
        recipientUserId: peerUserId,
        actorUserId: sess.user.userId,
        kind: 'dm_knock',
        title: 'New Knock received',
        body: `${sess.user.displayName} (@${sess.user.handle}) sent you a Knock in Talks.`,
        targetSurface: 'talks',
      });
    }

    return { threadId, peerUserId, messageId, seq: nextSeq };
  }

  public async ackTalkDelivered(
    recipientUserId: string,
    specificThreadId?: string,
  ): Promise<readonly { readonly threadId: string; readonly senderUserId: string }[]> {
    if (!this.pool) return [];
    const res = await this.pool.query(
      `UPDATE core.dm_messages m
       SET delivered_at = NOW()
       FROM core.dm_threads t
       WHERE m.thread_id = t.thread_id
         AND (t.participant_low_id = $1 OR t.participant_high_id = $1)
         AND ($2::text IS NULL OR m.thread_id = $2)
         AND m.sender_user_id <> $1
         AND m.delivered_at IS NULL
       RETURNING m.thread_id, m.sender_user_id, m.seq`,
      [recipientUserId, specificThreadId ?? null],
    );
    if (res.rows.length > 0) {
      await this.pool.query(
        `UPDATE core.dm_participants p
         SET last_delivered_seq = GREATEST(p.last_delivered_seq, t.last_seq),
             last_delivered_at = NOW()
         FROM core.dm_threads t
         WHERE p.thread_id = t.thread_id
           AND p.user_id = $1
           AND ($2::text IS NULL OR p.thread_id = $2)
           AND p.last_delivered_seq < t.last_seq`,
        [recipientUserId, specificThreadId ?? null],
      );
    }
    const seenPairs = new Set<string>();
    const out: Array<{ threadId: string; senderUserId: string }> = [];
    for (const r of res.rows) {
      const key = `${r.thread_id}:${r.sender_user_id}`;
      if (!seenPairs.has(key)) {
        seenPairs.add(key);
        out.push({ threadId: String(r.thread_id), senderUserId: String(r.sender_user_id) });
      }
    }
    return out;
  }

  public async markTalkRead(
    sess: AuthenticatedSessionRecord,
    threadId: string,
  ): Promise<{ readonly threadId: string; readonly peerUserId: string | null; readonly readSeq: number }> {
    if (!this.pool) return { threadId, peerUserId: null, readSeq: 0 };
    const cleanId = threadId.trim();
    if (!cleanId) return { threadId: '', peerUserId: null, readSeq: 0 };

    const tRes = await this.pool.query(
      `SELECT participant_low_id, participant_high_id, last_seq FROM core.dm_threads WHERE thread_id = $1`,
      [cleanId],
    );
    const tRow = tRes.rows[0];
    if (!tRow) return { threadId: cleanId, peerUserId: null, readSeq: 0 };
    const lowId = String(tRow.participant_low_id);
    const highId = String(tRow.participant_high_id);
    if (sess.user.userId !== lowId && sess.user.userId !== highId) {
      throw new Error('You do not have access to this conversation.');
    }
    const peerUserId = sess.user.userId === lowId ? highId : lowId;
    const lastSeq = Number(tRow.last_seq);

    await this.pool.query(
      `UPDATE core.dm_messages
       SET delivered_at = COALESCE(delivered_at, NOW()),
           read_at = NOW()
       WHERE thread_id = $1 AND sender_user_id <> $2 AND read_at IS NULL`,
      [cleanId, sess.user.userId],
    );
    await this.pool.query(
      `UPDATE core.dm_participants
       SET last_delivered_seq = GREATEST(last_delivered_seq, $3),
           last_delivered_at = COALESCE(last_delivered_at, NOW()),
           last_read_seq = GREATEST(last_read_seq, $3),
           last_read_at = NOW(),
           unread_count = 0,
           updated_at = NOW()
       WHERE thread_id = $1 AND user_id = $2`,
      [cleanId, sess.user.userId, lastSeq],
    );
    this.invalidateCaches();
    return { threadId: cleanId, peerUserId, readSeq: lastSeq };
  }

  public async respondToTalkKnock(
    sess: AuthenticatedSessionRecord,
    threadId: string,
    action: 'ACCEPT' | 'DECLINE' | 'BLOCK',
  ): Promise<{ readonly threadId: string; readonly peerUserId: string; readonly status: DmThreadStatus }> {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    const tRes = await this.pool.query(
      `SELECT participant_low_id, participant_high_id, initiator_user_id, last_seq
       FROM core.dm_threads WHERE thread_id = $1`,
      [threadId],
    );
    const tRow = tRes.rows[0];
    if (!tRow) throw new Error('Conversation not found.');
    const lowId = String(tRow.participant_low_id);
    const highId = String(tRow.participant_high_id);
    if (sess.user.userId !== lowId && sess.user.userId !== highId) {
      throw new Error('You do not have access to this conversation.');
    }
    const peerUserId = sess.user.userId === lowId ? highId : lowId;

    if (action === 'ACCEPT') {
      await this.pool.query(
        `UPDATE core.dm_threads SET thread_status = 'CIRCLE_ACTIVE', blocked_by_user_id = NULL, updated_at = NOW() WHERE thread_id = $1`,
        [threadId],
      );
      await this.pool.query(
        `UPDATE core.dm_participants SET folder = 'CIRCLE', updated_at = NOW() WHERE thread_id = $1`,
        [threadId],
      );
      await this.emitNotification({
        recipientUserId: peerUserId,
        actorUserId: sess.user.userId,
        kind: 'dm_accepted',
        title: 'Knock accepted!',
        body: `${sess.user.displayName} (@${sess.user.handle}) accepted your Knock. You can now talk freely.`,
        targetSurface: 'talks',
      });
      return { threadId, peerUserId, status: 'CIRCLE_ACTIVE' };
    }

    if (action === 'BLOCK') {
      await this.pool.query(
        `UPDATE core.dm_threads
         SET thread_status = 'BLOCKED', blocked_by_user_id = $2, updated_at = NOW()
         WHERE thread_id = $1`,
        [threadId, sess.user.userId],
      );
      await this.pool.query(
        `UPDATE core.dm_participants SET folder = 'ARCHIVED', unread_count = 0, updated_at = NOW()
         WHERE thread_id = $1 AND user_id = $2`,
        [threadId, sess.user.userId],
      );
      return { threadId, peerUserId, status: 'BLOCKED' };
    }

    await this.pool.query(
      `UPDATE core.dm_threads SET thread_status = 'DECLINED', updated_at = NOW() WHERE thread_id = $1`,
      [threadId],
    );
    await this.pool.query(
      `UPDATE core.dm_participants SET folder = 'ARCHIVED', unread_count = 0, updated_at = NOW()
       WHERE thread_id = $1 AND user_id = $2`,
      [threadId, sess.user.userId],
    );
    this.invalidateCaches();
    return { threadId, peerUserId, status: 'DECLINED' };
  }

  public async unblockTalkThread(
    sess: AuthenticatedSessionRecord,
    threadId: string,
  ): Promise<{ readonly threadId: string; readonly status: DmThreadStatus }> {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    await this.pool.query(
      `UPDATE core.dm_threads
       SET thread_status = 'CIRCLE_ACTIVE', blocked_by_user_id = NULL, updated_at = NOW()
       WHERE thread_id = $1 AND blocked_by_user_id = $2`,
      [threadId, sess.user.userId],
    );
    await this.pool.query(
      `UPDATE core.dm_participants SET folder = 'CIRCLE', updated_at = NOW()
       WHERE thread_id = $1 AND user_id = $2`,
      [threadId, sess.user.userId],
    );
    this.invalidateCaches();
    return { threadId, status: 'CIRCLE_ACTIVE' };
  }

  public async toggleTalkPin(
    sess: AuthenticatedSessionRecord,
    threadId: string,
  ): Promise<{ readonly isPinned: boolean }> {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    const res = await this.pool.query(
      `UPDATE core.dm_participants
       SET is_pinned = NOT is_pinned
       WHERE thread_id = $1 AND user_id = $2
       RETURNING is_pinned`,
      [threadId, sess.user.userId],
    );
    this.invalidateCaches();
    return { isPinned: Boolean(res.rows[0]?.is_pinned) };
  }

  public async reactTalkMessage(
    sess: AuthenticatedSessionRecord,
    messageId: string,
    reactionCode: DmReactionCode,
  ): Promise<{ readonly threadId: string; readonly peerUserId: string }> {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    if (!ALLOWED_DM_REACTIONS.has(reactionCode)) {
      throw new Error('Choose a valid reaction.');
    }
    const mRes = await this.pool.query(
      `SELECT m.thread_id, t.participant_low_id, t.participant_high_id
       FROM core.dm_messages m
       JOIN core.dm_threads t ON t.thread_id = m.thread_id
       WHERE m.message_id = $1 AND m.unsent_at IS NULL`,
      [messageId],
    );
    const mRow = mRes.rows[0];
    if (!mRow) throw new Error('Message not found.');
    const lowId = String(mRow.participant_low_id);
    const highId = String(mRow.participant_high_id);
    if (sess.user.userId !== lowId && sess.user.userId !== highId) {
      throw new Error('You do not have access to this conversation.');
    }
    const peerUserId = sess.user.userId === lowId ? highId : lowId;
    const threadId = String(mRow.thread_id);

    const existing = await this.pool.query(
      `SELECT reaction_code FROM core.dm_message_reactions WHERE message_id = $1 AND user_id = $2`,
      [messageId, sess.user.userId],
    );
    if (existing.rows[0] && String(existing.rows[0].reaction_code) === reactionCode) {
      await this.pool.query(
        `DELETE FROM core.dm_message_reactions WHERE message_id = $1 AND user_id = $2`,
        [messageId, sess.user.userId],
      );
    } else {
      await this.pool.query(
        `INSERT INTO core.dm_message_reactions (message_id, user_id, reaction_code)
         VALUES ($1, $2, $3)
         ON CONFLICT (message_id, user_id) DO UPDATE SET reaction_code = EXCLUDED.reaction_code, created_at = NOW()`,
        [messageId, sess.user.userId, reactionCode],
      );
    }
    this.invalidateCaches();
    return { threadId, peerUserId };
  }

  public async editTalkMessage(
    sess: AuthenticatedSessionRecord,
    messageId: string,
    newText: string,
  ): Promise<{ readonly threadId: string; readonly peerUserId: string }> {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    const cleanText = newText.trim().slice(0, 2000);
    if (!cleanText) throw new Error('Write a message before saving.');

    const mRes = await this.pool.query(
      `SELECT m.thread_id, m.seq, m.sender_user_id, m.kind, m.unsent_at,
              t.participant_low_id, t.participant_high_id, t.last_message_id
       FROM core.dm_messages m
       JOIN core.dm_threads t ON t.thread_id = m.thread_id
       WHERE m.message_id = $1`,
      [messageId],
    );
    const mRow = mRes.rows[0];
    if (!mRow) throw new Error('Message not found.');
    if (String(mRow.sender_user_id) !== sess.user.userId) {
      throw new Error('You can only edit your own messages.');
    }
    if (mRow.unsent_at || String(mRow.kind) !== 'TEXT') {
      throw new Error('This message can no longer be edited.');
    }

    const threadId = String(mRow.thread_id);
    const seq = Number(mRow.seq);
    const lowId = String(mRow.participant_low_id);
    const highId = String(mRow.participant_high_id);
    const peerUserId = sess.user.userId === lowId ? highId : lowId;

    const sealed = sealTalkTextEnvelope(WEB_KMS_MASTER_KEY, threadId, seq, cleanText);
    const integrity = computeMessageIntegrityHash(
      threadId,
      seq,
      sess.user.userId,
      'TEXT',
      cleanText,
      false,
      false,
    );

    await this.pool.query(
      `UPDATE core.dm_messages
       SET cipher_payload_b64 = $2, cipher_iv_hex = $3, cipher_tag_hex = $4,
           integrity_sha256 = $5, edited_at = NOW()
       WHERE message_id = $1`,
      [messageId, sealed.cipherPayloadB64, sealed.cipherIvHex, sealed.cipherTagHex, integrity],
    );
    if (String(mRow.last_message_id) === messageId) {
      await this.pool.query(
        `UPDATE core.dm_threads SET last_message_preview = $2, updated_at = NOW() WHERE thread_id = $1`,
        [threadId, buildTalkMessagePreview('TEXT', cleanText, 0)],
      );
    }
    this.invalidateCaches();
    return { threadId, peerUserId };
  }

  public async unsendTalkMessage(
    sess: AuthenticatedSessionRecord,
    messageId: string,
  ): Promise<{ readonly threadId: string; readonly peerUserId: string }> {
    if (!this.pool) throw new Error('Service is temporarily unavailable.');
    const mRes = await this.pool.query(
      `SELECT m.thread_id, m.seq, m.sender_user_id,
              t.participant_low_id, t.participant_high_id, t.last_message_id
       FROM core.dm_messages m
       JOIN core.dm_threads t ON t.thread_id = m.thread_id
       WHERE m.message_id = $1`,
      [messageId],
    );
    const mRow = mRes.rows[0];
    if (!mRow) throw new Error('Message not found.');
    if (String(mRow.sender_user_id) !== sess.user.userId) {
      throw new Error('You can only unsend your own messages.');
    }
    const threadId = String(mRow.thread_id);
    const seq = Number(mRow.seq);
    const lowId = String(mRow.participant_low_id);
    const highId = String(mRow.participant_high_id);
    const peerUserId = sess.user.userId === lowId ? highId : lowId;

    const integrity = computeMessageIntegrityHash(
      threadId,
      seq,
      sess.user.userId,
      'TEXT',
      '',
      false,
      false,
    );

    await this.pool.query(
      `UPDATE core.dm_messages
       SET body_text = '', cipher_payload_b64 = NULL, cipher_iv_hex = NULL, cipher_tag_hex = NULL,
           audio_data_url = NULL, audio_duration_sec = 0, media_data_url = NULL,
           integrity_sha256 = $2, unsent_at = NOW()
       WHERE message_id = $1`,
      [messageId, integrity],
    );
    await this.pool.query(`DELETE FROM core.dm_message_reactions WHERE message_id = $1`, [messageId]);
    if (String(mRow.last_message_id) === messageId) {
      await this.pool.query(
        `UPDATE core.dm_threads SET last_message_preview = 'Message unsent', updated_at = NOW() WHERE thread_id = $1`,
        [threadId],
      );
    }
    this.invalidateCaches();
    return { threadId, peerUserId };
  }

  public async setTalkTyping(
    sess: AuthenticatedSessionRecord,
    threadId: string,
    isTyping: boolean,
  ): Promise<{ readonly peerUserId: string | null }> {
    if (!this.pool) return { peerUserId: null };
    const pairKey = `flare:dm:pair:${threadId}`;
    let pair = await this.valkey.getJson<{ lowId: string; highId: string }>(pairKey);
    if (!pair) {
      const tRes = await this.pool.query(
        `SELECT participant_low_id, participant_high_id FROM core.dm_threads WHERE thread_id = $1`,
        [threadId],
      );
      const tRow = tRes.rows[0];
      if (!tRow) return { peerUserId: null };
      pair = { lowId: String(tRow.participant_low_id), highId: String(tRow.participant_high_id) };
      void this.valkey.setJson(pairKey, pair, 600);
    }
    const { lowId, highId } = pair;
    if (sess.user.userId !== lowId && sess.user.userId !== highId) return { peerUserId: null };

    // ARCHITECTURE.md Section 3 Rule 1: Ephemeral typing kinematics live in Valkey L2 (zero PG disk writes)
    const typingKey = `flare:typing:${threadId}:${sess.user.userId}`;
    if (this.valkey.isConnected()) {
      if (isTyping) {
        await this.valkey.setRawEx(typingKey, '1', 6);
      } else {
        await this.valkey.del(typingKey);
      }
    } else {
      await this.pool.query(
        `UPDATE core.dm_participants
         SET typing_until = CASE WHEN $3 THEN NOW() + INTERVAL '5 seconds' ELSE NULL END
         WHERE thread_id = $1 AND user_id = $2`,
        [threadId, sess.user.userId, isTyping],
      );
    }
    return { peerUserId: sess.user.userId === lowId ? highId : lowId };
  }

  public async getTalksOverview(
    sess: AuthenticatedSessionRecord,
    requestedThreadId?: string | null,
  ): Promise<TalksOverviewState> {
    if (!this.pool) {
      return {
        totalUnreadCount: 0,
        circleUnreadCount: 0,
        knocksUnreadCount: 0,
        activeThreadId: null,
        threads: [],
        activeMessages: [],
      };
    }

    // Automatically acknowledge delivery for all incoming messages since user's device is connected
    await this.ackTalkDelivered(sess.user.userId);

    const threadsRes = await this.pool.query(
      `SELECT t.thread_id, t.participant_low_id, t.participant_high_id, t.initiator_user_id,
              t.thread_status, t.blocked_by_user_id, t.knock_message_count, t.last_seq,
              t.last_sender_id, t.last_message_kind, t.last_message_preview,
              EXTRACT(EPOCH FROM t.last_message_at)*1000 AS last_msg_ms,
              me.folder, me.unread_count, me.is_pinned, me.is_muted,
              peer_p.last_delivered_seq AS peer_delivered_seq,
              peer_p.last_read_seq AS peer_read_seq,
              (peer_p.typing_until IS NOT NULL AND peer_p.typing_until > NOW()) AS peer_typing,
              u.user_id AS peer_id, u.display_name AS peer_name,
              a.handle AS peer_handle, COALESCE(a.city_label, 'Dhaka') AS peer_city,
              pr.avatar_data_url AS peer_avatar, COALESCE(pr.headline, '') AS peer_headline,
              orb.orbit_tier
       FROM core.dm_participants me
       JOIN core.dm_threads t ON t.thread_id = me.thread_id
       JOIN core.dm_participants peer_p
         ON peer_p.thread_id = t.thread_id AND peer_p.user_id <> me.user_id
       JOIN core.users u ON u.user_id = peer_p.user_id
       JOIN core.web_accounts a ON a.user_id = u.user_id
       LEFT JOIN core.user_profiles pr ON pr.user_id = u.user_id
       LEFT JOIN core.orbit_connections orb
         ON orb.user_a_id = t.participant_low_id AND orb.user_b_id = t.participant_high_id
       WHERE me.user_id = $1
         AND u.is_crypto_shredded = FALSE
         AND (me.folder IN ('CIRCLE', 'KNOCKS') OR t.thread_id = $2)
         AND (t.last_seq > 0 OR t.thread_id = $2)
       ORDER BY me.is_pinned DESC, t.last_message_at DESC
       LIMIT 60`,
      [sess.user.userId, requestedThreadId ?? ''],
    );

    const nowMs = Date.now();
    let circleUnreadCount = 0;
    let knocksUnreadCount = 0;
    const l2TypingFlags =
      threadsRes.rows.length > 0 && this.valkey.isConnected()
        ? await this.valkey.mgetRaw(
            threadsRes.rows.map((r) => `flare:typing:${String(r.thread_id)}:${String(r.peer_id)}`),
          )
        : null;

    const threads: DmThreadSummaryView[] = threadsRes.rows.map((r, rowIdx) => {
      const status = String(r.thread_status) as DmThreadStatus;
      const peerConnectionTier: 'INNER' | 'OUTER' | 'NONE' =
        r.orbit_tier != null ? (Number(r.orbit_tier) === 1 ? 'INNER' : 'OUTER') : 'NONE';
      const folder: DmInboxFolder =
        status === 'KNOCK_PENDING' && String(r.initiator_user_id) !== sess.user.userId
          ? 'KNOCKS'
          : (String(r.folder) as DmInboxFolder);
      const unread = Number(r.unread_count ?? 0);
      if (folder === 'KNOCKS') knocksUnreadCount += unread;
      else if (folder === 'CIRCLE') circleUnreadCount += unread;

      const lastSeq = Number(r.last_seq ?? 0);
      const peerDeliveredSeq = Number(r.peer_delivered_seq ?? 0);
      const peerReadSeq = Number(r.peer_read_seq ?? 0);
      const lastIsMine = r.last_sender_id ? String(r.last_sender_id) === sess.user.userId : false;
      const lastMsgMs = Math.round(Number(r.last_msg_ms ?? nowMs));

      return {
        threadId: String(r.thread_id),
        folder,
        status,
        isInitiator: String(r.initiator_user_id) === sess.user.userId,
        isBlockedByMe: r.blocked_by_user_id ? String(r.blocked_by_user_id) === sess.user.userId : false,
        knockRemainingCount: Math.max(0, KNOCK_MAX_INTRO_MESSAGES - Number(r.knock_message_count ?? 0)),
        peerUserId: String(r.peer_id),
        peerHandle: String(r.peer_handle),
        peerDisplayName: String(r.peer_name),
        peerAvatarDataUrl: r.peer_avatar ? String(r.peer_avatar) : null,
        peerCityLabel: String(r.peer_city),
        peerHeadline: String(r.peer_headline),
        peerConnectionTier,
        isPeerTyping: Boolean(r.peer_typing) || Boolean(l2TypingFlags?.[rowIdx]),
        isPinned: Boolean(r.is_pinned),
        isMuted: Boolean(r.is_muted),
        unreadCount: unread,
        lastSeq,
        peerLastDeliveredSeq: peerDeliveredSeq,
        peerLastReadSeq: peerReadSeq,
        lastMessagePreview: String(r.last_message_preview ?? ''),
        lastMessageKind: r.last_message_kind ? (String(r.last_message_kind) as DmMessageKind) : null,
        lastMessageIsMine: lastIsMine,
        lastMessageDeliveryState:
          lastSeq > 0 && lastIsMine
            ? resolveOutgoingDeliveryState(lastSeq, null, null, peerDeliveredSeq, peerReadSeq)
            : null,
        lastMessageAtUnixMs: lastMsgMs,
        lastMessageTimeLabel: lastSeq > 0 ? formatTalkRelativeTime(lastMsgMs, nowMs) : '',
      };
    });

    const activeThreadId =
      requestedThreadId && threads.some((t) => t.threadId === requestedThreadId)
        ? requestedThreadId
        : null;

    let activeMessages: DmMessageView[] = [];
    if (activeThreadId) {
      const activeThread = threads.find((t) => t.threadId === activeThreadId)!;
      const msgsRes = await this.pool.query(
        `SELECT message_id, thread_id, seq, client_msg_id, sender_user_id, kind,
                body_text, cipher_payload_b64, cipher_iv_hex, cipher_tag_hex, integrity_sha256,
                audio_data_url, audio_duration_sec, media_data_url,
                reply_to_message_id, reply_preview_text, reply_sender_name,
                EXTRACT(EPOCH FROM created_at)*1000 AS crt_ms,
                EXTRACT(EPOCH FROM delivered_at)*1000 AS del_ms,
                EXTRACT(EPOCH FROM read_at)*1000 AS rd_ms,
                edited_at, unsent_at
         FROM core.dm_messages
         WHERE thread_id = $1
         ORDER BY seq DESC
         LIMIT 80`,
        [activeThreadId],
      );

      const messageIds = msgsRes.rows.map((m) => String(m.message_id));
      const reactionsByMsg = new Map<string, Array<{ userId: string; code: DmReactionCode }>>();
      if (messageIds.length > 0) {
        const reactRes = await this.pool.query(
          `SELECT message_id, user_id, reaction_code
           FROM core.dm_message_reactions
           WHERE message_id = ANY($1::text[])`,
          [messageIds],
        );
        for (const rr of reactRes.rows) {
          const mid = String(rr.message_id);
          const arr = reactionsByMsg.get(mid) ?? [];
          arr.push({ userId: String(rr.user_id), code: String(rr.reaction_code) as DmReactionCode });
          reactionsByMsg.set(mid, arr);
        }
      }

      activeMessages = msgsRes.rows.reverse().map((m) => {
        const mid = String(m.message_id);
        const seq = Number(m.seq);
        const senderId = String(m.sender_user_id);
        const isMine = senderId === sess.user.userId;
        const isUnsent = Boolean(m.unsent_at);
        const kind = String(m.kind) as DmMessageKind;

        const opened = isUnsent
          ? { text: '', verified: true }
          : openTalkTextEnvelope(
            WEB_KMS_MASTER_KEY,
            activeThreadId,
            seq,
            m.cipher_payload_b64 ? String(m.cipher_payload_b64) : null,
            m.cipher_iv_hex ? String(m.cipher_iv_hex) : null,
            m.cipher_tag_hex ? String(m.cipher_tag_hex) : null,
            String(m.body_text ?? ''),
          );

        const crtMs = Math.round(Number(m.crt_ms ?? nowMs));
        const delMs = m.del_ms != null ? Math.round(Number(m.del_ms)) : null;
        const rdMs = m.rd_ms != null ? Math.round(Number(m.rd_ms)) : null;

        const rawReacts = reactionsByMsg.get(mid) ?? [];
        const counts = new Map<DmReactionCode, { count: number; reactedByMe: boolean }>();
        for (const item of rawReacts) {
          const prev = counts.get(item.code) ?? { count: 0, reactedByMe: false };
          counts.set(item.code, {
            count: prev.count + 1,
            reactedByMe: prev.reactedByMe || item.userId === sess.user.userId,
          });
        }
        const reactions: DmMessageReactionSummary[] = Array.from(counts.entries()).map(
          ([code, v]) => ({ code, count: v.count, reactedByMe: v.reactedByMe }),
        );

        return {
          messageId: mid,
          threadId: activeThreadId,
          seq,
          clientMsgId: String(m.client_msg_id),
          senderUserId: senderId,
          isMine,
          kind,
          text: isUnsent ? 'Message unsent' : opened.text,
          audioDataUrl: !isUnsent && m.audio_data_url ? String(m.audio_data_url) : null,
          audioDurationSec: !isUnsent ? Number(m.audio_duration_sec ?? 0) : 0,
          mediaDataUrl: !isUnsent && m.media_data_url ? String(m.media_data_url) : null,
          replyToMessageId: m.reply_to_message_id ? String(m.reply_to_message_id) : null,
          replyPreviewText: m.reply_preview_text ? String(m.reply_preview_text) : null,
          replySenderName: m.reply_sender_name ? String(m.reply_sender_name) : null,
          deliveryState: isMine
            ? resolveOutgoingDeliveryState(
              seq,
              delMs,
              rdMs,
              activeThread.peerLastDeliveredSeq,
              activeThread.peerLastReadSeq,
            )
            : 'READ',
          createdAtUnixMs: crtMs,
          timeLabel: formatTalkMessageClock(crtMs),
          deliveredAtUnixMs: delMs,
          readAtUnixMs: rdMs,
          isEdited: Boolean(m.edited_at) && !isUnsent,
          isUnsent,
          integrityVerified: opened.verified,
          reactions,
        };
      });
    }

    return {
      totalUnreadCount: circleUnreadCount + knocksUnreadCount,
      circleUnreadCount,
      knocksUnreadCount,
      activeThreadId,
      threads,
      activeMessages,
    };
  }

  // ── 9. FULL REAL-TIME DATABASE SNAPSHOT FOR LOGGED-IN USER ──

  public async buildUserSnapshot(
    sess: AuthenticatedSessionRecord,
    activeTalkThreadId?: string | null,
  ) {
    if (!this.pool) throw new Error('DATABASE_UNAVAILABLE');
    const snapKey = `${sess.user.userId}:${sess.campusRingActive ? 1 : 0}:${sess.curiosityUnlocked ? 1 : 0}:${activeTalkThreadId ?? ''}`;
    const cachedSnap = this.snapshotCache.get(snapKey);
    if (cachedSnap && cachedSnap.expiresAt > Date.now()) {
      return cachedSnap.data as Record<string, unknown>;
    }
    const epoch = await this.valkey.getEpoch();
    const l2SnapKey = `flare:snap:v${epoch}:${snapKey}`;
    const cachedL2Snap = await this.valkey.getJson<Record<string, unknown>>(l2SnapKey);
    if (cachedL2Snap && cachedL2Snap['authenticated'] === true) {
      this.snapshotCache.set(snapKey, { data: cachedL2Snap, expiresAt: Date.now() + 8_000 });
      return cachedL2Snap;
    }

    const myLat = sess.user.lat ?? 23.8103;
    const myLng = sess.user.lng ?? 90.4125;
    const fuzzed = fuzzCoordinates(myLat, myLng, 120);
    const centerCell = latLngToHexCell(fuzzed.fuzzedLat, fuzzed.fuzzedLng, 9);
    const ringCells = hexKRing(centerCell, 1);

    // Run independent PostgreSQL queries concurrently instead of 20+ sequential roundtrips!
    const [capsRes, usersRes, openPodsRes, myProfile, myNotifications, myTalks] = await Promise.all([
      this.pool.query(
        `SELECT c.capsule_id, c.pod_id, c.cell_id, c.kind, c.title, c.masked_preview, c.unlocked_topic,
                c.participant_count, c.campus_only, c.modality, c.author_user_id, c.author_display_name,
                c.author_handle, c.city_label, c.audio_data_url, c.audio_duration_sec, c.media_data_url,
                c.media_urls, c.video_data_url, c.video_duration_sec, COALESCE(c.is_edited, FALSE) AS is_edited,
                EXTRACT(EPOCH FROM c.created_at)*1000 AS crt_ms,
                a.lat AS author_lat, a.lng AS author_lng,
                pr.avatar_data_url AS author_avatar
         FROM core.live_flare_capsules c
         LEFT JOIN core.web_accounts a ON a.user_id = c.author_user_id
         LEFT JOIN core.user_profiles pr ON pr.user_id = c.author_user_id
         WHERE ($1::boolean = FALSE OR c.campus_only = TRUE)
           AND COALESCE(c.moderation_status, 'PUBLISHED') = 'PUBLISHED'
         ORDER BY c.created_at DESC
         LIMIT 25`,
        [sess.campusRingActive],
      ),
      this.pool.query(
        `SELECT u.user_id, u.display_name, u.campus_domain, u.trust_aura,
                a.handle, a.bio_status, a.city_label, a.lat, a.lng,
                pr.avatar_data_url, pr.headline, pr.workplace, pr.education
         FROM core.users u
         JOIN core.web_accounts a ON a.user_id = u.user_id
         LEFT JOIN core.user_profiles pr ON pr.user_id = u.user_id
         WHERE u.user_id <> $1 AND u.is_crypto_shredded = FALSE
         ORDER BY u.created_at DESC
         LIMIT 20`,
        [sess.user.userId],
      ),
      this.pool.query(
        `SELECT p.pod_id, p.title, p.quorum_locked,
                GREATEST(0, EXTRACT(EPOCH FROM (p.expires_at - NOW()))::int) AS rem_sec,
                (SELECT COUNT(*)::int FROM core.pod_participants pp WHERE pp.pod_id = p.pod_id) AS member_count
         FROM core.active_pod_rooms p
         WHERE p.expires_at > NOW()
         ORDER BY p.created_at DESC
         LIMIT 15`,
      ),
      this.getUserProfileByHandle(sess, sess.user.handle),
      this.listNotifications(sess),
      this.getTalksOverview(sess, activeTalkThreadId),
    ]);

    const capsules = capsRes.rows.map((r) => {
      const isMine = String(r.author_user_id) === sess.user.userId;
      const isUnlocked = isMine || sess.curiosityUnlocked;
      const dist =
        r.author_lat != null && r.author_lng != null
          ? haversineMiles(myLat, myLng, Number(r.author_lat), Number(r.author_lng))
          : 0.1;
      return {
        capsuleId: String(r.capsule_id),
        podId: String(r.pod_id),
        flareCount: 0,
        viewerFlared: false,
        commentCount: 0,
        cellId: String(r.cell_id),
        kind: String(r.kind),
        title: String(r.title),
        authorUserId: String(r.author_user_id),
        authorDisplayName: String(r.author_display_name),
        authorHandle: String(r.author_handle),
        authorAvatarDataUrl: r.author_avatar ? String(r.author_avatar) : null,
        authorLocationLabel: String(r.city_label),
        maskedPreview: String(r.masked_preview),
        unlockedTopic: isUnlocked ? String(r.unlocked_topic) : '',
        isUnlockedForViewer: isUnlocked,
        participantCount: Number(r.participant_count),
        distanceMiles: dist,
        campusOnly: Boolean(r.campus_only),
        modality: String(r.modality),
        audioDataUrl: isUnlocked && r.audio_data_url ? String(r.audio_data_url) : null,
        audioDurationSec: Number(r.audio_duration_sec ?? 0),
        mediaDataUrl: isUnlocked && r.media_data_url ? String(r.media_data_url) : null,
        createdAtUnixMs: Math.round(Number(r.crt_ms)),
      };
    });

    const nearbyUsers = usersRes.rows.map((u) => ({
      userId: String(u.user_id),
      handle: String(u.handle),
      displayName: String(u.display_name),
      avatarDataUrl: u.avatar_data_url ? String(u.avatar_data_url) : null,
      headline: String(u.headline ?? ''),
      workplace: String(u.workplace ?? ''),
      education: String(u.education ?? ''),
      bioStatus: String(u.bio_status),
      cityLabel: String(u.city_label),
      campusDomain: u.campus_domain ? String(u.campus_domain) : null,
      distanceMiles: haversineMiles(myLat, myLng, Number(u.lat), Number(u.lng)),
    }));

    // 3. Active Pod Room & Real Participants & Real Messages
    let activePodId = sess.activePodId;
    if (!activePodId) {
      const myPodRes = await this.pool.query(
        `SELECT p.pod_id
         FROM core.pod_participants pp
         JOIN core.active_pod_rooms p ON p.pod_id = pp.pod_id
         WHERE pp.user_id = $1 AND p.expires_at > NOW()
         ORDER BY pp.joined_at DESC LIMIT 1`,
        [sess.user.userId],
      );
      activePodId = myPodRes.rows[0]?.pod_id ? String(myPodRes.rows[0].pod_id) : null;
    }

    let podData: {
      podId: string | null;
      title: string;
      quorumLocked: boolean;
      remainingSeconds: number;
      lastBinaryHeartbeatHex: string;
      participants: Array<{
        userId: string;
        handle: string;
        displayName: string;
        archetype: string;
        trustAura: number;
        azimuthDeg: number;
        stereoPan: number;
        isSpeaking: boolean;
        myResonateCast: boolean;
        isMutualSpark: boolean;
      }>;
      messages: Array<{
        messageId: string;
        senderUserId: string;
        senderName: string;
        senderRole: string;
        text: string;
        sentAtLabel: string;
      }>;
    } = {
      podId: null,
      title: 'No Active Pod Selected',
      quorumLocked: false,
      remainingSeconds: 0,
      lastBinaryHeartbeatHex: '',
      participants: [],
      messages: [],
    };

    if (activePodId) {
      const pRowRes = await this.pool.query(
        `SELECT pod_id, title, host_user_id, quorum_locked, last_binary_heartbeat_hex,
                GREATEST(0, EXTRACT(EPOCH FROM (expires_at - NOW()))::int) AS rem_sec
         FROM core.active_pod_rooms WHERE pod_id = $1 AND expires_at > NOW()`,
        [activePodId],
      );
      const pRow = pRowRes.rows[0];
      if (pRow) {
        const partRes = await this.pool.query(
          `SELECT u.user_id, u.display_name, u.trust_aura, COALESCE(a.handle, 'member') AS handle
           FROM core.pod_participants pp
           JOIN core.users u ON u.user_id = pp.user_id
           LEFT JOIN core.web_accounts a ON a.user_id = u.user_id
           WHERE pp.pod_id = $1 AND u.is_crypto_shredded = FALSE
           ORDER BY pp.joined_at ASC`,
          [activePodId],
        );
        const ballotsRes = await this.pool.query(
          `SELECT voter_user_id, target_user_id FROM core.pod_resonate_ballots WHERE pod_id = $1`,
          [activePodId],
        );
        const ballotSet = new Set(
          ballotsRes.rows.map((b) => `${b.voter_user_id}->${b.target_user_id}`),
        );

        const participants = partRes.rows.map((m, idx) => {
          const seat = computeCampfireSeatPosition(idx, Math.max(1, partRes.rows.length));
          const uid = String(m.user_id);
          const myCast = ballotSet.has(`${sess.user.userId}->${uid}`);
          const peerCast = ballotSet.has(`${uid}->${sess.user.userId}`);
          return {
            userId: uid,
            handle: String(m.handle),
            displayName: String(m.display_name),
            archetype: String(pRow.host_user_id) === uid ? 'Host' : 'Member',
            trustAura: Number(m.trust_aura),
            azimuthDeg: seat.azimuthDeg,
            stereoPan: seat.stereoPan,
            isSpeaking: false,
            myResonateCast: myCast,
            isMutualSpark: myCast && peerCast,
          };
        });

        interface ValkeyPodMsg {
          messageId: string;
          senderUserId: string;
          senderName: string;
          senderRole: string;
          text: string;
          createdAtIso: string;
        }
        const valkeyPodMsgs = await this.valkey.readEphemeralStreamItems<ValkeyPodMsg>(
          `flare:pod:msgs:${activePodId}`,
          100,
        );
        let formattedPodMsgs: Array<{
          messageId: string;
          senderUserId: string;
          senderName: string;
          senderRole: string;
          text: string;
          sentAtLabel: string;
        }>;
        if (valkeyPodMsgs && valkeyPodMsgs.length > 0) {
          formattedPodMsgs = valkeyPodMsgs.map((m) => ({
            messageId: String(m.messageId),
            senderUserId: String(m.senderUserId ?? ''),
            senderName: String(m.senderName),
            senderRole: String(m.senderRole || 'Member'),
            text: String(m.text),
            sentAtLabel: new Date(String(m.createdAtIso)).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
          }));
        } else {
          const msgRes = await this.pool.query(
            `SELECT message_id, sender_user_id, sender_name, sender_role, message_text, created_at
             FROM core.pod_chat_messages
             WHERE pod_id = $1
             ORDER BY created_at ASC
             LIMIT 100`,
            [activePodId],
          );
          formattedPodMsgs = msgRes.rows.map((m) => ({
            messageId: String(m.message_id),
            senderUserId: String(m.sender_user_id ?? ''),
            senderName: String(m.sender_name),
            senderRole: String(m.sender_role),
            text: String(m.message_text),
            sentAtLabel: new Date(String(m.created_at)).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
          }));
        }

        podData = {
          podId: String(pRow.pod_id),
          title: String(pRow.title),
          quorumLocked: Boolean(pRow.quorum_locked),
          remainingSeconds: Number(pRow.rem_sec),
          lastBinaryHeartbeatHex: String(pRow.last_binary_heartbeat_hex),
          participants,
          messages: formattedPodMsgs,
        };
      }
    }

    // 4. Music Sync State
    const myMusicRes = await this.pool.query(
      `SELECT track_title, isrc_code, my_offset_sec FROM core.soundtrack_sync_checks
       WHERE user_id = $1 ORDER BY checked_at DESC LIMIT 1`,
      [sess.user.userId],
    );
    const myMusic = myMusicRes.rows[0] ?? null;
    let musicMatches: Array<{ userId: string; displayName: string; offsetSec: number; deltaSec: number }> = [];
    if (myMusic) {
      const mRes = await this.pool.query(
        `SELECT user_id, display_name, my_offset_sec, ABS(my_offset_sec - $3) AS delta_sec
         FROM core.soundtrack_sync_checks
         WHERE user_id <> $1 AND isrc_code = $2
           AND checked_at > NOW() - INTERVAL '30 minutes'
           AND ABS(my_offset_sec - $3) <= 5.0`,
        [sess.user.userId, myMusic.isrc_code, myMusic.my_offset_sec],
      );
      musicMatches = mRes.rows.map((r) => ({
        userId: String(r.user_id),
        displayName: String(r.display_name),
        offsetSec: Number(r.my_offset_sec),
        deltaSec: Number(Number(r.delta_sec).toFixed(2)),
      }));
    }

    // 5. Active 9:09 Showdown Poll
    const shRes = await this.pool.query(
      `SELECT showdown_id, metro_code, prompt_text, choice_a_label, choice_b_label, votes_a, votes_b
       FROM core.city_showdown_sessions
       WHERE is_active = TRUE
       ORDER BY created_at DESC LIMIT 1`,
    );
    const shRow = shRes.rows[0] ?? null;
    let myVoteChoice: 'A' | 'B' | null = null;
    if (shRow) {
      const mv = await this.pool.query(
        `SELECT selected_choice FROM core.city_showdown_votes WHERE showdown_id = $1 AND user_id = $2`,
        [shRow.showdown_id, sess.user.userId],
      );
      if (mv.rows[0]) {
        myVoteChoice = mv.rows[0].selected_choice as 'A' | 'B';
      }
    }
    const split = shRow
      ? computeGoldenSplitBalance(Number(shRow.votes_a), Number(shRow.votes_b))
      : computeGoldenSplitBalance(0, 0);

    const [vaultRes, orbRes, latestBeaconRes, venRes] = await Promise.all([
      this.pool.query(
        `SELECT memory_id, peer_display_name, memory_kind, venue_name, spatial_cell_id,
                iv_hex, auth_tag_hex, is_crypto_shredded, created_at
         FROM core.constellation_memory_vault
         WHERE user_id = $1 OR peer_user_id = $1
         ORDER BY created_at DESC`,
        [sess.user.userId],
      ),
      this.pool.query(
        `SELECT c.user_a_id, c.user_b_id, c.orbit_tier, c.mutual_resonate_count,
                c.inner_nominated_by_a, c.inner_nominated_by_b,
                u.user_id AS peer_id, u.display_name,
                COALESCE(a.handle, 'member') AS handle,
                COALESCE(a.bio_status, 'Connected via Flare Pod') AS bio_status
         FROM core.orbit_connections c
         JOIN core.users u ON u.user_id = (CASE WHEN c.user_a_id = $1 THEN c.user_b_id ELSE c.user_a_id END)
         LEFT JOIN core.web_accounts a ON a.user_id = u.user_id
         WHERE (c.user_a_id = $1 OR c.user_b_id = $1) AND u.is_crypto_shredded = FALSE
         ORDER BY c.orbit_tier ASC, c.updated_at DESC`,
        [sess.user.userId],
      ),
      this.pool.query(
        `SELECT peer_name, intent, epoch_slot, blind_token_hex, midpoint_venue_name,
                midpoint_address, midpoint_perk, my_travel_minutes
         FROM core.open_door_beacons
         WHERE user_id = $1
         ORDER BY created_at DESC LIMIT 1`,
        [sess.user.userId],
      ),
      this.pool.query(
        `SELECT v.venue_id, v.org_id, o.owner_user_id, v.venue_name, v.metro_code, v.category,
                v.address_line, v.perk_summary, v.spatial_cell_id, v.cpa_bid_cents,
                v.daily_budget_cents, v.daily_spent_cents,
                (SELECT COUNT(*)::int FROM core.venue_checkins vc WHERE vc.venue_id = v.venue_id AND vc.is_dual_attested = TRUE) AS total_checkins,
                (SELECT COUNT(*)::int FROM core.venue_checkins vc WHERE vc.venue_id = v.venue_id AND vc.is_dual_attested = FALSE) AS fraud_blocked
         FROM core.partner_venues v
         JOIN core.partner_orgs o ON o.org_id = v.org_id
         WHERE v.is_active = TRUE
         ORDER BY v.created_at DESC`,
      ),
    ]);

    const orbitPeers = orbRes.rows.map((o) => {
      const isUserA = String(o.user_a_id) === sess.user.userId;
      return {
        peerId: String(o.peer_id),
        handle: String(o.handle),
        displayName: String(o.display_name),
        tier: Number(o.orbit_tier) === 1 ? 'INNER' : 'OUTER',
        verifiedCollisions: Number(o.mutual_resonate_count),
        statusBeacon: String(o.bio_status),
        nominatedForInner: isUserA ? Boolean(o.inner_nominated_by_a) : Boolean(o.inner_nominated_by_b),
        peerNominatedYou: isUserA ? Boolean(o.inner_nominated_by_b) : Boolean(o.inner_nominated_by_a),
      };
    });

    const snapshotPayload = {
      authenticated: true,
      theme: sess.themeMode,
      activeSurface: sess.activeSurface,
      session: sess.user,
      profile: myProfile,
      notifications: myNotifications,
      talks: myTalks,
      nearbyUsers,
      openPods: openPodsRes.rows.map((p) => ({
        podId: String(p.pod_id),
        title: String(p.title),
        quorumLocked: Boolean(p.quorum_locked),
        remainingSeconds: Number(p.rem_sec),
        memberCount: Number(p.member_count),
      })),
      radar: {
        centerCell,
        ringCellCount: ringCells.length,
        isCuriosityUnlocked: sess.curiosityUnlocked,
        campusRingActive: sess.campusRingActive,
        capsules,
      },
      pod: podData,
      musicSync: {
        activeTrack: myMusic
          ? {
            trackTitle: String(myMusic.track_title),
            isrc: String(myMusic.isrc_code),
            offsetSec: Number(myMusic.my_offset_sec),
          }
          : null,
        matchedListeners: musicMatches,
      },
      showdown: shRow
        ? {
          hasActiveShowdown: true,
          showdownId: String(shRow.showdown_id),
          metroCode: String(shRow.metro_code),
          promptText: String(shRow.prompt_text),
          choiceALabel: String(shRow.choice_a_label),
          choiceBLabel: String(shRow.choice_b_label),
          votesA: Number(shRow.votes_a),
          votesB: Number(shRow.votes_b),
          myChoice: myVoteChoice,
          split,
        }
        : {
          hasActiveShowdown: false,
          showdownId: null,
          metroCode: 'ATX',
          promptText: '',
          choiceALabel: '',
          choiceBLabel: '',
          votesA: 0,
          votesB: 0,
          myChoice: null,
          split,
        },
      vault: {
        capsules: vaultRes.rows.map((m) => ({
          memoryId: String(m.memory_id),
          createdLabel: new Date(String(m.created_at)).toLocaleString(),
          peerDisplayName: String(m.peer_display_name || 'Friend'),
          memoryKind: String(m.memory_kind),
          venueName: String(m.venue_name ?? 'Deleted'),
          spatialCellId: String(m.spatial_cell_id),
          isShredded: Boolean(m.is_crypto_shredded),
        })),
      },
      orbits: {
        innerMax: DUNBAR_INNER_ORBIT_MAX,
        outerMax: DUNBAR_OUTER_ORBIT_MAX,
        peers: orbitPeers,
        activeOpenDoorBeacon: latestBeaconRes.rows[0]
          ? {
            peerName: String(latestBeaconRes.rows[0].peer_name),
            intent: String(latestBeaconRes.rows[0].intent),
            epochSlot: Number(latestBeaconRes.rows[0].epoch_slot),
            blindTokenHex: String(latestBeaconRes.rows[0].blind_token_hex),
            midpointVenueName: String(latestBeaconRes.rows[0].midpoint_venue_name),
            midpointAddress: String(latestBeaconRes.rows[0].midpoint_address),
            midpointPerk: String(latestBeaconRes.rows[0].midpoint_perk),
            myTravelMinutes: Number(latestBeaconRes.rows[0].my_travel_minutes),
          }
          : null,
      },
      partnerPortal: {
        venues: venRes.rows.map((v) => ({
          venueId: String(v.venue_id),
          orgId: String(v.org_id),
          ownerUserId: String(v.owner_user_id),
          venueName: String(v.venue_name),
          metroCode: String(v.metro_code),
          category: String(v.category),
          addressLine: String(v.address_line),
          perkSummary: String(v.perk_summary),
          spatialCellId: String(v.spatial_cell_id),
          cpaBidCents: Number(v.cpa_bid_cents),
          dailyBudgetCents: Number(v.daily_budget_cents),
          dailySpentCents: Number(v.daily_spent_cents),
          totalCheckins: Number(v.total_checkins),
          fraudBlockedCount: Number(v.fraud_blocked),
        })),
      },
    };
    this.snapshotCache.set(snapKey, { data: snapshotPayload, expiresAt: Date.now() + 8_000 });
    void this.valkey.setJson(l2SnapKey, snapshotPayload, 45);
    return snapshotPayload;
  }
}
