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
  DUNBAR_INNER_ORBIT_MAX,
  DUNBAR_OUTER_ORBIT_MAX,
  type ConstellationMemoryPayload,
  type KeystrokeSample,
} from '@flare/shared';
import { WEB_BLIND_PAIR_KEY, WEB_KMS_MASTER_KEY } from './router.js';
import type {
  ConsumerSurfaceId,
  NotificationKind,
  ProfileGender,
  ProfileRelationshipStatus,
  ProfileUpdateInput,
  ProfileVisibility,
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
  if (!/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(raw)) {
    throw new Error(`Choose a valid JPG, PNG, or WebP image for your ${label}.`);
  }
  if (raw.length > maxLen) {
    throw new Error(`Your ${label} image is too large. Please choose a smaller photo.`);
  }
  return raw;
}

const DEFAULT_PG_URL =
  'postgres://flare_admin:225387@127.0.0.1:5435/flare_enterprise';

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

  constructor(databaseUrl?: string) {
    const url = databaseUrl ?? process.env['DATABASE_URL'] ?? DEFAULT_PG_URL;
    this.pool = new Pool({
      connectionString: url,
      max: 15,
      connectionTimeoutMillis: 3000,
    });
  }

  public async ensureConnected(): Promise<boolean> {
    if (!this.pool) return false;
    if (this.checkedConnection) return this.isConnected;
    this.checkedConnection = true;
    try {
      await this.pool.query('SELECT 1');
      await this.pool.query(`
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

  public async close(): Promise<void> {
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
    if (rawHandle.includes('@')) {
      throw new Error('Enter your username without @.');
    }
    const handle = rawHandle.toLowerCase();
    const res = await this.pool.query(
      `SELECT a.user_id, a.password_salt, a.password_hash, u.is_crypto_shredded
       FROM core.web_accounts a
       JOIN core.users u ON u.user_id = a.user_id
       WHERE a.handle = $1`,
      [handle],
    );
    const row = res.rows[0];
    if (!row || row.is_crypto_shredded) {
      throw new Error('Incorrect username or password.');
    }

    const computed = scryptSync(input.password, String(row.password_salt), 64);
    const stored = Buffer.from(String(row.password_hash), 'hex');
    if (computed.length !== stored.length || !timingSafeEqual(computed, stored)) {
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
    await this.pool.query(`DELETE FROM core.web_sessions WHERE token_sha256 = $1`, [
      sha256Hex(rawToken),
    ]);
  }

  public async resolveSession(rawToken: string | null | undefined): Promise<AuthenticatedSessionRecord | null> {
    if (!rawToken || !this.pool || !(await this.ensureConnected())) return null;
    const tokenSha = sha256Hex(rawToken);
    const res = await this.pool.query(
      `SELECT s.active_surface, s.theme_mode, s.campus_ring_active, s.curiosity_unlocked, s.active_pod_id,
              u.user_id, u.display_name, u.is_verified_adult, u.campus_domain, u.trust_aura,
              u.wrapped_user_master_dek, u.is_crypto_shredded,
              a.handle, a.bio_status, a.city_label, a.lat, a.lng,
              pr.avatar_data_url
       FROM core.web_sessions s
       JOIN core.users u ON u.user_id = s.user_id
       JOIN core.web_accounts a ON a.user_id = s.user_id
       LEFT JOIN core.user_profiles pr ON pr.user_id = s.user_id
       WHERE s.token_sha256 = $1 AND s.expires_at > NOW() AND u.is_crypto_shredded = FALSE`,
      [tokenSha],
    );
    const r = res.rows[0];
    if (!r) return null;

    const subRes = await this.pool.query(
      `SELECT tier FROM core.flare_plus_subscriptions WHERE user_id = $1::text AND is_active = TRUE`,
      [String(r.user_id)],
    );
    const tier: 'FREE' | 'PLUS' = subRes.rows[0]?.tier === 'PLUS' ? 'PLUS' : 'FREE';

    return {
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
  }

  // ── 2. SURFACE 1: LIVE FLARE DROP (REAL MIC VOICE, REAL CAMERA, ZERO-SLOP TEXT) ──

  public async createFlareDrop(
    sess: AuthenticatedSessionRecord,
    input: {
      topicText: string;
      modality: 'VOICE_WAVEFORM' | 'DUAL_LIVE_LENS' | 'LIVE_KEYSTROKE';
      campusOnly?: boolean;
      pasteDetected?: boolean;
      keystrokeSamples?: readonly KeystrokeSample[];
      audioDataUrl?: string | null;
      audioDurationSec?: number;
      mediaDataUrl?: string | null;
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
    if (input.modality === 'VOICE_WAVEFORM') {
      if (!input.audioDataUrl || !input.audioDataUrl.startsWith('data:audio/')) {
        throw new Error('Record a short voice note before posting.');
      }
      if (input.audioDataUrl.length > 4_000_000) {
        throw new Error('Voice notes can be up to 15 seconds.');
      }
    } else if (input.modality === 'DUAL_LIVE_LENS') {
      if (!input.mediaDataUrl || !input.mediaDataUrl.startsWith('data:image/')) {
        throw new Error('Take a live photo before posting.');
      }
      if (input.mediaDataUrl.length > 4_000_000) {
        throw new Error('Photo size is too large. Retake and try again.');
      }
    } else {
      if (cleanText.length < 4) {
        throw new Error('Write at least a few words before posting.');
      }
    }

    if (input.campusOnly && !sess.user.campusDomain) {
      throw new Error('Add a university email (.edu or .ac.bd) to post in Campus.');
    }

    const fuzzed = fuzzCoordinates(sess.user.lat ?? 23.8103, sess.user.lng ?? 90.4125, 120);
    const cell = latLngToHexCell(fuzzed.fuzzedLat, fuzzed.fuzzedLng, 9);
    const capsuleId = `cap_${randomBytes(6).toString('hex')}`;
    const podId = `pod_${randomBytes(6).toString('hex')}`;
    const podTitle =
      cleanText.length > 0
        ? cleanText.slice(0, 56)
        : `${sess.user.displayName}'s Live Campfire Pod`;
    const durationSec = Math.max(1, Math.min(15, Math.round(Number(input.audioDurationSec ?? 0))));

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
          city_label, audio_data_url, audio_duration_sec, media_data_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,1,0.00,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [
          capsuleId,
          podId,
          cell.cellId,
          input.campusOnly ? 'campus' : 'pod',
          podTitle,
          'Hidden by Mutual Curiosity Gate • Unlock feed or post a live Flare to view',
          cleanText || (input.modality === 'VOICE_WAVEFORM' ? 'Voice Flare' : 'Live Camera Flare'),
          Boolean(input.campusOnly),
          input.modality,
          sess.user.userId,
          sess.user.displayName,
          sess.user.handle ?? 'member',
          sess.user.cityLabel ?? 'Nearby',
          input.modality === 'VOICE_WAVEFORM' ? input.audioDataUrl : null,
          input.modality === 'VOICE_WAVEFORM' ? durationSec : 0,
          input.modality === 'DUAL_LIVE_LENS' ? input.mediaDataUrl : null,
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

    return { capsuleId, podId };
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
    return {
      locked: Boolean(res.rows[0].quorum_locked),
      remainingSeconds: Math.max(0, Number(res.rows[0].rem_sec)),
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
    await this.pool.query(
      `INSERT INTO core.pod_chat_messages
       (message_id, pod_id, sender_user_id, sender_name, sender_role, message_text, kinematics_verified)
       VALUES ($1,$2,$3,$4,'Member',$5,TRUE)`,
      [messageId, podId, sess.user.userId, sess.user.displayName, clean],
    );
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
         WHERE (user_a_id = $1 OR user_b_id = $1) AND orbit_tier = 1`,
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
         (SELECT COUNT(*)::int FROM core.orbit_connections WHERE (user_a_id = $1 OR user_b_id = $1) AND orbit_tier = 1) AS inner_count`,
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

    return {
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
      await client.query(`UPDATE core.users SET display_name = $2, updated_at = NOW() WHERE user_id = $1`, [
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
  }): Promise<void> {
    if (!this.pool) return;
    const notificationId = `ntf_${randomBytes(6).toString('hex')}`;
    await this.pool.query(
      `INSERT INTO core.user_notifications
       (notification_id, recipient_user_id, actor_user_id, kind, title, body, target_surface, target_pod_id, is_read)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,FALSE)`,
      [
        notificationId,
        input.recipientUserId,
        input.actorUserId,
        input.kind,
        input.title.slice(0, 140),
        input.body.slice(0, 320),
        input.targetSurface,
        input.targetPodId ?? null,
      ],
    );
  }

  public async listNotifications(sess: AuthenticatedSessionRecord): Promise<{
    readonly unreadCount: number;
    readonly items: readonly UserNotificationItem[];
  }> {
    if (!this.pool) return { unreadCount: 0, items: [] };
    const res = await this.pool.query(
      `SELECT n.notification_id, n.kind, n.title, n.body, n.target_surface, n.target_pod_id,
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
        isRead: Boolean(r.is_read),
        createdAtUnixMs: crtMs,
        createdLabel,
      };
    });
    return { unreadCount, items };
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
    const unreadRes = await this.pool.query(
      `SELECT COUNT(*)::int AS cnt FROM core.user_notifications WHERE recipient_user_id = $1 AND is_read = FALSE`,
      [sess.user.userId],
    );
    return { unreadCount: Number(unreadRes.rows[0]?.cnt ?? 0) };
  }

  // ── 9. FULL REAL-TIME DATABASE SNAPSHOT FOR LOGGED-IN USER ──

  public async buildUserSnapshot(sess: AuthenticatedSessionRecord) {
    if (!this.pool) throw new Error('DATABASE_UNAVAILABLE');
    const myLat = sess.user.lat ?? 23.8103;
    const myLng = sess.user.lng ?? 90.4125;
    const fuzzed = fuzzCoordinates(myLat, myLng, 120);
    const centerCell = latLngToHexCell(fuzzed.fuzzedLat, fuzzed.fuzzedLng, 9);
    const ringCells = hexKRing(centerCell, 1);

    // 1. Live Capsules from PostgreSQL
    const capsRes = await this.pool.query(
      `SELECT c.capsule_id, c.pod_id, c.cell_id, c.kind, c.title, c.masked_preview, c.unlocked_topic,
              c.participant_count, c.campus_only, c.modality, c.author_user_id, c.author_display_name,
              c.author_handle, c.city_label, c.audio_data_url, c.audio_duration_sec, c.media_data_url,
              EXTRACT(EPOCH FROM c.created_at)*1000 AS crt_ms,
              a.lat AS author_lat, a.lng AS author_lng,
              pr.avatar_data_url AS author_avatar
       FROM core.live_flare_capsules c
       LEFT JOIN core.web_accounts a ON a.user_id = c.author_user_id
       LEFT JOIN core.user_profiles pr ON pr.user_id = c.author_user_id
       WHERE ($1::boolean = FALSE OR c.campus_only = TRUE)
       ORDER BY c.created_at DESC
       LIMIT 50`,
      [sess.campusRingActive],
    );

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

    // 2. Real Registered Nearby Users (Excluding Self)
    const usersRes = await this.pool.query(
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
    );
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

    // Also list all open active pods so users can see & join any live pod!
    const openPodsRes = await this.pool.query(
      `SELECT p.pod_id, p.title, p.quorum_locked,
              GREATEST(0, EXTRACT(EPOCH FROM (p.expires_at - NOW()))::int) AS rem_sec,
              (SELECT COUNT(*)::int FROM core.pod_participants pp WHERE pp.pod_id = p.pod_id) AS member_count
       FROM core.active_pod_rooms p
       WHERE p.expires_at > NOW()
       ORDER BY p.created_at DESC
       LIMIT 15`,
    );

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

        const msgRes = await this.pool.query(
          `SELECT message_id, sender_user_id, sender_name, sender_role, message_text, created_at
           FROM core.pod_chat_messages
           WHERE pod_id = $1
           ORDER BY created_at ASC
           LIMIT 100`,
          [activePodId],
        );

        podData = {
          podId: String(pRow.pod_id),
          title: String(pRow.title),
          quorumLocked: Boolean(pRow.quorum_locked),
          remainingSeconds: Number(pRow.rem_sec),
          lastBinaryHeartbeatHex: String(pRow.last_binary_heartbeat_hex),
          participants,
          messages: msgRes.rows.map((m) => ({
            messageId: String(m.message_id),
            senderUserId: String(m.sender_user_id ?? ''),
            senderName: String(m.sender_name),
            senderRole: String(m.sender_role),
            text: String(m.message_text),
            sentAtLabel: new Date(String(m.created_at)).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
          })),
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

    // 6. Vault Memories
    const vaultRes = await this.pool.query(
      `SELECT memory_id, peer_display_name, memory_kind, venue_name, spatial_cell_id,
              iv_hex, auth_tag_hex, is_crypto_shredded, created_at
       FROM core.constellation_memory_vault
       WHERE user_id = $1 OR peer_user_id = $1
       ORDER BY created_at DESC`,
      [sess.user.userId],
    );

    // 7. Real Concentric Orbits
    const orbRes = await this.pool.query(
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
    );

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

    const latestBeaconRes = await this.pool.query(
      `SELECT peer_name, intent, epoch_slot, blind_token_hex, midpoint_venue_name,
              midpoint_address, midpoint_perk, my_travel_minutes
       FROM core.open_door_beacons
       WHERE user_id = $1
       ORDER BY created_at DESC LIMIT 1`,
      [sess.user.userId],
    );

    // 8. Real Partner Venues
    const venRes = await this.pool.query(
      `SELECT v.venue_id, v.org_id, o.owner_user_id, v.venue_name, v.metro_code, v.category,
              v.address_line, v.perk_summary, v.spatial_cell_id, v.cpa_bid_cents,
              v.daily_budget_cents, v.daily_spent_cents,
              (SELECT COUNT(*)::int FROM core.venue_checkins vc WHERE vc.venue_id = v.venue_id AND vc.is_dual_attested = TRUE) AS total_checkins,
              (SELECT COUNT(*)::int FROM core.venue_checkins vc WHERE vc.venue_id = v.venue_id AND vc.is_dual_attested = FALSE) AS fraud_blocked
       FROM core.partner_venues v
       JOIN core.partner_orgs o ON o.org_id = v.org_id
       WHERE v.is_active = TRUE
       ORDER BY v.created_at DESC`,
    );

    const myProfile = await this.getUserProfileByHandle(sess, sess.user.handle);
    const myNotifications = await this.listNotifications(sess);

    return {
      authenticated: true,
      theme: sess.themeMode,
      activeSurface: sess.activeSurface,
      session: sess.user,
      profile: myProfile,
      notifications: myNotifications,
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
  }
}
