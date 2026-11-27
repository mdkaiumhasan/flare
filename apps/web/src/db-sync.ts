/**
 * FLARE Web Consumer & B2B Portal — Real PostgreSQL Persistence Engine (pgAdmin 4 Inspectable)
 *
 * Connects to `DATABASE_URL` (defaulting to `postgres://flare_admin:flare_local_dev_password_change_me@127.0.0.1:5435/flare_enterprise`)
 * and persists every single button action in `apps/web` (:3000) into real PostgreSQL tables:
 * - `core.ui_preferences`
 * - `core.live_flare_capsules`
 * - `core.active_pod_rooms`
 * - `core.pod_chat_messages`
 * - `core.pod_resonate_ballots`
 * - `core.soundtrack_sync_checks`
 * - `core.city_showdown_sessions` & `core.city_showdown_votes`
 * - `core.ephemeral_pod_passes`
 * - `core.constellation_memory_vault` & `core.crypto_shredding_receipts`
 * - `core.orbit_roster`, `core.open_door_beacons` & `core.alibi_call_logs`
 * - `core.partner_orgs`, `core.partner_venues` & `core.venue_checkins`
 */

import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import type { FlareWebRouter } from './router.js';

const DEFAULT_PG_URL =
  'postgres://flare_admin:flare_local_dev_password_change_me@127.0.0.1:5435/flare_enterprise';

export class WebPostgresPersistence {
  private pool: Pool | null = null;
  private isConnected = false;

  constructor(databaseUrl?: string) {
    const url = databaseUrl ?? process.env['DATABASE_URL'] ?? DEFAULT_PG_URL;
    if (process.env['NODE_ENV'] === 'test' && !process.env['FORCE_PG_WEB_TEST']) {
      return;
    }
    this.pool = new Pool({
      connectionString: url,
      max: 10,
      connectionTimeoutMillis: 3000,
    });
  }

  public async initAndSeed(router: FlareWebRouter): Promise<boolean> {
    if (!this.pool) return false;
    try {
      await this.pool.query('SELECT 1');
      this.isConnected = true;
    } catch {
      this.isConnected = false;
      return false;
    }

    const snap = router.getFullInteractiveSnapshot();

    // 0. Seed base UUID users in core.users for foreign-key integrity
    await this.pool.query(
      `INSERT INTO core.users
       (user_id, display_name, home_metro_cell_r5, is_verified_adult, campus_domain, trust_aura, wrapped_user_master_dek)
       VALUES
       ('00000000-0000-4000-8000-000000000001', 'Patron Vance', 'fh3:r5:1:1', TRUE, 'utexas.edu', 92, 'dek_salt_patron_vance_live_01'),
       ('00000000-0000-4000-8000-000000000002', 'Maya Lin', 'fh3:r5:1:1', TRUE, 'utexas.edu', 96, 'dek_salt_maya_lin_live_02'),
       ('00000000-0000-4000-8000-000000000003', 'Leo Patel', 'fh3:r5:1:1', TRUE, 'utexas.edu', 91, 'dek_salt_leo_patel_live_03')
       ON CONFLICT (user_id) DO NOTHING`,
    );

    // 1. Seed UI Preferences
    await this.pool.query(
      `INSERT INTO core.ui_preferences
       (app_key, theme_mode, active_surface, active_metro, campus_ring_active, curiosity_gate_unlocked, user_master_salt, is_vault_shredded)
       VALUES ('web_consumer', $1, $2, 'ATX', $3, $4, $5, $6)
       ON CONFLICT (app_key) DO NOTHING`,
      [
        snap.theme,
        snap.activeSurface,
        snap.radar.campusRingActive,
        snap.radar.isCuriosityUnlocked,
        snap.vault.saltFingerprint,
        snap.vault.isCryptoShredded,
      ],
    );

    // 2. Seed initial Radar Capsules
    for (const c of snap.radar.capsules) {
      await this.pool.query(
        `INSERT INTO core.live_flare_capsules
         (capsule_id, cell_id, kind, title, masked_preview, unlocked_topic, participant_count, distance_miles, campus_only, modality)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (capsule_id) DO NOTHING`,
        [
          c.capsuleId,
          c.cellId,
          c.kind,
          c.title,
          c.maskedPreview,
          c.unlockedTopic,
          c.participantCount,
          c.distanceMiles,
          c.campusOnly,
          c.modality,
        ],
      );
    }

    // 3. Seed Active Pod Room & Chat Messages & Resonate Ballots
    await this.pool.query(
      `INSERT INTO core.active_pod_rooms
       (pod_id, title, spatial_cell_id, quorum_locked, remaining_seconds, last_binary_heartbeat_hex)
       VALUES ($1, '4th St Espresso & Product Architecture Pod', 'fh3:r9:-4191:1437', $2, $3, $4)
       ON CONFLICT (pod_id) DO NOTHING`,
      [
        snap.pod.podId,
        snap.pod.quorumLocked,
        snap.pod.remainingSeconds,
        snap.pod.lastBinaryHeartbeatHex,
      ],
    );

    for (const m of snap.pod.messages) {
      await this.pool.query(
        `INSERT INTO core.pod_chat_messages
         (message_id, pod_id, sender_name, sender_role, message_text, kinematics_verified)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (message_id) DO NOTHING`,
        [m.messageId, snap.pod.podId, m.senderName, m.senderRole, m.text, m.kinematicsVerified],
      );
    }

    await this.pool.query(
      `INSERT INTO core.pod_resonate_ballots (pod_id, voter_user_id, target_user_id)
       VALUES ($1, 'usr_maya_01', 'usr_patron_01')
       ON CONFLICT DO NOTHING`,
      [snap.pod.podId],
    );

    // 4. Seed 9:09 Showdown Session
    await this.pool.query(
      `INSERT INTO core.city_showdown_sessions
       (showdown_id, metro_code, prompt_text, choice_a_label, choice_b_label, votes_a, votes_b, golden_split_balance, scheduled_at, closes_at)
       VALUES ('showdown_atx_909_live', 'ATX',
               'If an AI could introduce you to your most compatible weekend crew in Austin, would you take the intro or leave it to chance?',
               'Make the introduction', 'Leave it to pure serendipity', $1, $2, $3, NOW(), NOW() + INTERVAL '3 hours')
       ON CONFLICT (showdown_id) DO NOTHING`,
      [snap.showdown.votesA, snap.showdown.votesB, snap.showdown.split.ratioA],
    );

    // 4b. Seed Constellation Memory Vault Capsules
    for (const cap of snap.vault.capsules) {
      await this.pool.query(
        `INSERT INTO core.constellation_memory_vault
         (memory_id, user_id, peer_user_id, memory_kind, spatial_cell_id, venue_name, iv_hex, auth_tag_hex, encrypted_payload_b64)
         VALUES ($1, '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', $2, $3, $4, $5, $6, $7)
         ON CONFLICT (memory_id) DO NOTHING`,
        [
          cap.memoryId,
          cap.memoryKind,
          cap.spatialCellId,
          cap.venueName,
          cap.sealed.ivHex,
          cap.sealed.authTagHex,
          cap.sealed.encryptedPayloadB64,
        ],
      );
    }

    // 5. Seed Orbit Roster
    for (const p of snap.orbits.peers) {
      await this.pool.query(
        `INSERT INTO core.orbit_roster
         (peer_id, owner_user_id, display_name, tier, verified_collisions, status_beacon, nominated_for_inner, peer_nominated_you)
         VALUES ($1, 'usr_patron_01', $2, $3, $4, $5, $6, $7)
         ON CONFLICT (peer_id) DO NOTHING`,
        [
          p.peerId,
          p.displayName,
          p.tier,
          p.verifiedCollisions,
          p.statusBeacon,
          p.nominatedForInner,
          p.peerNominatedYou,
        ],
      );
    }

    // 6. Seed B2B Partner Orgs & Venues
    await this.pool.query(
      `INSERT INTO core.partner_orgs (org_id, org_name, owner_user_id, billing_email, is_verified)
       VALUES ('org_rainey_atx', 'Austin Third-Place Collective', 'usr_patron_01', 'billing@halcyon-atx.com', TRUE),
              ('org_queen_tor', 'Queen West Roasters Ltd', 'usr_partner_tor_02', 'billing@balzacs-tor.ca', TRUE)
       ON CONFLICT (org_id) DO NOTHING`,
    );

    for (const v of snap.partnerPortal.venues) {
      await this.pool.query(
        `INSERT INTO core.partner_venues
         (venue_id, org_id, venue_name, metro_code, lat, lng, spatial_cell_id, category,
          cpa_bid_cents, daily_budget_cents, daily_spent_cents, budget_reset_date, is_active)
         VALUES ($1,$2,$3,$4,30.2672,-97.7431,$5,$6,$7,$8,$9,CURRENT_DATE,TRUE)
         ON CONFLICT (venue_id) DO NOTHING`,
        [
          v.venueId,
          v.orgId,
          v.venueName,
          v.metroCode,
          v.spatialCellId,
          v.category,
          v.cpaBidCents,
          v.dailyBudgetCents,
          v.dailySpentCents,
        ],
      );
    }

    return true;
  }

  public isReady(): boolean {
    return this.isConnected && this.pool !== null;
  }

  public async close(): Promise<void> {
    if (this.pool) {
      const p = this.pool;
      this.pool = null;
      this.isConnected = false;
      await p.end().catch(() => {});
    }
  }

  public async recordUiPreference(patch: {
    themeMode?: string;
    activeSurface?: string;
    campusRingActive?: boolean;
    curiosityGateUnlocked?: boolean;
    isVaultShredded?: boolean;
    userMasterSalt?: string;
  }): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `UPDATE core.ui_preferences
       SET theme_mode = COALESCE($1, theme_mode),
           active_surface = COALESCE($2, active_surface),
           campus_ring_active = COALESCE($3, campus_ring_active),
           curiosity_gate_unlocked = COALESCE($4, curiosity_gate_unlocked),
           is_vault_shredded = COALESCE($5, is_vault_shredded),
           user_master_salt = COALESCE($6, user_master_salt),
           updated_at = NOW()
       WHERE app_key = 'web_consumer'`,
      [
        patch.themeMode ?? null,
        patch.activeSurface ?? null,
        patch.campusRingActive ?? null,
        patch.curiosityGateUnlocked ?? null,
        patch.isVaultShredded ?? null,
        patch.userMasterSalt ?? null,
      ],
    );
  }

  public async insertFlareCapsule(c: {
    capsuleId: string;
    cellId: string;
    kind: string;
    title: string;
    maskedPreview: string;
    unlockedTopic: string;
    participantCount: number;
    distanceMiles: number;
    campusOnly: boolean;
    modality: string;
  }): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `INSERT INTO core.live_flare_capsules
       (capsule_id, cell_id, kind, title, masked_preview, unlocked_topic, participant_count, distance_miles, campus_only, modality)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (capsule_id) DO NOTHING`,
      [
        c.capsuleId,
        c.cellId,
        c.kind,
        c.title,
        c.maskedPreview,
        c.unlockedTopic,
        c.participantCount,
        c.distanceMiles,
        c.campusOnly,
        c.modality,
      ],
    );
    await this.recordUiPreference({ curiosityGateUnlocked: true });
  }

  public async updatePodQuorumLock(podId: string, remainingSeconds: number, wireHex: string): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `UPDATE core.active_pod_rooms
       SET quorum_locked = TRUE, remaining_seconds = $2, last_binary_heartbeat_hex = $3, updated_at = NOW()
       WHERE pod_id = $1`,
      [podId, remainingSeconds, wireHex],
    );
  }

  public async insertPodChatMessage(podId: string, m: {
    messageId: string;
    senderName: string;
    senderRole: string;
    text: string;
    kinematicsVerified: boolean;
  }): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `INSERT INTO core.pod_chat_messages
       (message_id, pod_id, sender_name, sender_role, message_text, kinematics_verified)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [m.messageId, podId, m.senderName, m.senderRole, m.text, m.kinematicsVerified],
    );
  }

  public async insertResonateBallot(podId: string, voterId: string, targetId: string): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `INSERT INTO core.pod_resonate_ballots (pod_id, voter_user_id, target_user_id)
       VALUES ($1,$2,$3)
       ON CONFLICT DO NOTHING`,
      [podId, voterId, targetId],
    );
  }

  public async insertSoundtrackCheck(input: {
    userId: string;
    isrc: string;
    myOffsetSec: number;
    peerOffsetSec: number;
    offsetDeltaSec: number;
    isSynced: boolean;
  }): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `INSERT INTO core.soundtrack_sync_checks
       (check_id, user_id, isrc_code, my_offset_sec, peer_offset_sec, offset_delta_sec, is_synced)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        `sync_${randomUUID().slice(0, 8)}`,
        input.userId,
        input.isrc,
        input.myOffsetSec,
        input.peerOffsetSec,
        input.offsetDeltaSec,
        input.isSynced,
      ],
    );
  }

  public async updateShowdownVotes(votesA: number, votesB: number, goldenScore: number): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `UPDATE core.city_showdown_sessions
       SET votes_a = $1, votes_b = $2, golden_split_balance = $3
       WHERE showdown_id = 'showdown_atx_909_live'`,
      [votesA, votesB, goldenScore],
    );
  }

  public async insertVaultCapsuleRecord(c: {
    memoryId: string;
    venueName: string;
    spatialCellId: string;
    memoryKind: string;
    ivHex: string;
    authTagHex: string;
    encryptedPayloadB64: string;
  }): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `INSERT INTO core.constellation_memory_vault
       (memory_id, user_id, peer_user_id, memory_kind, spatial_cell_id, venue_name, iv_hex, auth_tag_hex, encrypted_payload_b64)
       VALUES ($1, '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', $2, $3, $4, $5, $6, $7)
       ON CONFLICT (memory_id) DO NOTHING`,
      [
        c.memoryId,
        c.memoryKind,
        c.spatialCellId,
        c.venueName,
        c.ivHex,
        c.authTagHex,
        c.encryptedPayloadB64,
      ],
    );
  }

  public async shredVaultInDb(saltFingerprint: string): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `UPDATE core.constellation_memory_vault
       SET is_crypto_shredded = TRUE, shredded_at = NOW(), encrypted_payload_b64 = '', auth_tag_hex = '00000000000000000000000000000000', venue_name = NULL`,
    );
    await this.recordUiPreference({ isVaultShredded: true, userMasterSalt: saltFingerprint });
  }

  public async updateOrbitNomination(peerId: string, nextTier: string): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `UPDATE core.orbit_roster
       SET nominated_for_inner = TRUE, tier = $2, updated_at = NOW()
       WHERE peer_id = $1`,
      [peerId, nextTier],
    );
  }

  public async insertOpenDoorBeacon(b: {
    userId: string;
    peerId: string;
    peerName: string;
    intent: string;
    epochSlot: number;
    blindTokenHex: string;
    midpointVenueName: string;
    midpointAddress: string;
    midpointPerk: string;
    myTravelMinutes: number;
    cateScore: number;
  }): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `INSERT INTO core.open_door_beacons
       (beacon_id, user_id, peer_id, peer_name, intent, epoch_slot, blind_token_hex, midpoint_venue_name, midpoint_address, midpoint_perk, my_travel_minutes, cate_score)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        `odb_${randomUUID().slice(0, 8)}`,
        b.userId,
        b.peerId,
        b.peerName,
        b.intent,
        b.epochSlot,
        b.blindTokenHex,
        b.midpointVenueName,
        b.midpointAddress,
        b.midpointPerk,
        b.myTravelMinutes,
        b.cateScore,
      ],
    );
  }

  public async insertAlibiCallLog(call: {
    callId: string;
    userId: string;
    persona: string;
    callerLabel: string;
    openingLine: string;
  }): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `INSERT INTO core.alibi_call_logs (call_id, user_id, persona, caller_label, opening_line)
       VALUES ($1,$2,$3,$4,$5)`,
      [call.callId, call.userId, call.persona, call.callerLabel, call.openingLine],
    );
  }

  public async updatePartnerVenueBid(venueId: string, bidCents: number): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `UPDATE core.partner_venues SET cpa_bid_cents = $2 WHERE venue_id = $1`,
      [venueId, bidCents],
    );
  }

  public async recordPartnerCheckin(input: {
    venueId: string;
    userId: string;
    isDualAttested: boolean;
    cpaChargedCents: number;
    dailySpentCents: number;
  }): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `UPDATE core.partner_venues SET daily_spent_cents = $2 WHERE venue_id = $1`,
      [input.venueId, input.dailySpentCents],
    );
    const nowMs = Date.now();
    await this.pool.query(
      `INSERT INTO core.venue_checkins
       (checkin_id, venue_id, pod_id, user_id, checkin_method, user_attested_at, venue_attested_at, is_dual_attested, cpa_charged_cents)
       VALUES ($1,$2,'pod_atx_rainey_01',$3,'QR',$4,$5,$6,$7)`,
      [
        `chk_${randomUUID().slice(0, 8)}`,
        input.venueId,
        input.userId,
        nowMs,
        nowMs + 1800,
        input.isDualAttested,
        input.cpaChargedCents,
      ],
    );
  }
}
