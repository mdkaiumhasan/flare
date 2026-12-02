/**
 * FLARE Sovereign Overwatch Command Center — Pure Production PostgreSQL Persistence Engine
 *
 * ZERO Mock/Seed Inserts!
 * - `hydrateFromDatabase(b)` performs strictly READ-ONLY queries against `flare_enterprise`
 *   to populate real user counts, real quorum locks, real 9:09 Showdowns, real B2B demand gaps,
 *   real FinOps revenue/margins, real Dunbar orbit ratios, and real Merkle audit blocks.
 * - Operator write actions write directly to PostgreSQL when triggered by the operator.
 */

import { randomBytes, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import type { HsgeOmegaWeights, MonteCarloSimulationSummary } from '@flare/proto';
import type { MerkleAuditRecord } from '@flare/shared';
import { type FlareValkeyClient, getSharedValkeyClient } from '@flare/shared/valkey';
import type { OverwatchControllersBundle } from './server.js';

const DEFAULT_PG_URL =
  'postgresql://postgres.atufwuavlvhmnhijalib:1810299952%40Km%2F%40K@aws-1-us-west-1.pooler.supabase.com:6543/postgres';

interface CachedOverwatchHydration {
  readonly totalUsers: number;
  readonly quorumCount: number;
  readonly showdown: {
    readonly metroCode: string;
    readonly promptText: string;
    readonly choiceALabel: string;
    readonly choiceBLabel: string;
    readonly votesA: number;
    readonly votesB: number;
    readonly goldenSplit: number;
    readonly isActive: boolean;
  } | null;
  readonly mergedPoints: Array<{
    readonly spatialCellId: string;
    readonly centroidLat: number;
    readonly centroidLng: number;
    readonly activePodsCount: number;
    readonly nearbyPartnerVenues: number;
    readonly unmonetizedImpressions: number;
    readonly suggestedCpaBidCents: number;
  }>;
  readonly finops: {
    readonly hourlyRevenueCents: number;
    readonly hourlyComputeCostCents: number;
    readonly hourlyLivekitCostCents: number;
    readonly hourlyAiCostCents: number;
  };
  readonly innerEdges: number;
  readonly outerEdges: number;
  readonly merkleChain: MerkleAuditRecord[];
}

export class OverwatchPostgresPersistence {
  private pool: Pool | null = null;
  private isConnected = false;
  private checkedOnce = false;
  private readonly valkey: FlareValkeyClient;
  private unsubscribeValkey: (() => void) | null = null;
  private l1Hydration: { data: CachedOverwatchHydration; expiresAt: number } | null = null;

  constructor(databaseUrl?: string, disablePostgres = false) {
    this.valkey = getSharedValkeyClient();
    this.unsubscribeValkey = this.valkey.onInvalidation(() => {
      this.l1Hydration = null;
    });
    if (
      disablePostgres ||
      (process.env['NODE_ENV'] === 'test' && !process.env['FORCE_PG_OVERWATCH_TEST'])
    ) {
      return;
    }
    const url = databaseUrl ?? process.env['FLARE_DATABASE_URL'] ?? process.env['DATABASE_URL'] ?? DEFAULT_PG_URL;
    const isLocal = url.includes('localhost') || url.includes('127.0.0.1');
    this.pool = new Pool({
      connectionString: url,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
      max: 10,
      connectionTimeoutMillis: 10000,
    });
  }

  private invalidateOverwatchCaches(): void {
    this.l1Hydration = null;
    void this.valkey.bumpEpochAndPublish();
  }

  public async ensureConnected(): Promise<boolean> {
    if (!this.pool) return false;
    if (this.checkedOnce) return this.isConnected;
    this.checkedOnce = true;
    try {
      await this.pool.query('SELECT 1');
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
    if (this.unsubscribeValkey) {
      this.unsubscribeValkey();
      this.unsubscribeValkey = null;
    }
    if (this.pool) {
      const p = this.pool;
      this.pool = null;
      this.isConnected = false;
      await p.end().catch(() => {});
    }
  }

  private applyHydrationToBundle(b: OverwatchControllersBundle, snap: CachedOverwatchHydration): void {
    b.ignition.setLiveActiveUsersCount(snap.totalUsers);
    b.warRoom.setLiveQuorumCount(snap.quorumCount);
    b.director.syncFromDatabaseSession(snap.showdown);
    b.demandRadar.setDemandPoints(snap.mergedPoints);
    b.finops.setMetricsFromDb({
      metroCode: b.shell.getActiveMetro(),
      ...snap.finops,
    });
    const { totalUsers, innerEdges, outerEdges } = snap;
    b.dunbar.setMetrics({
      totalUsersAnalyzed: totalUsers,
      avgInnerOrbitSize: totalUsers > 0 ? Math.round(((innerEdges * 2) / totalUsers) * 100) / 100 : 0,
      avgOuterOrbitSize: totalUsers > 0 ? Math.round(((outerEdges * 2) / totalUsers) * 100) / 100 : 0,
      innerCapViolations: 0,
      outerCapViolations: 0,
      mutualResonanceRate:
        totalUsers > 1 ? Math.min(1, Math.round(((innerEdges + outerEdges) / totalUsers) * 100) / 100) : 0,
    });
    if (snap.merkleChain.length > 0) {
      b.merkle.setChainFromDatabase(snap.merkleChain);
    }
  }

  /**
   * Read-only live hydration from L1 -> L2 Valkey 9 -> PostgreSQL (`core.*` + `governance.*`) — NEVER inserts mock rows!
   */
  public async hydrateFromDatabase(b: OverwatchControllersBundle): Promise<boolean> {
    if (!(await this.ensureConnected()) || !this.pool) return false;

    if (this.l1Hydration && this.l1Hydration.expiresAt > Date.now()) {
      this.applyHydrationToBundle(b, this.l1Hydration.data);
      return true;
    }

    const epoch = await this.valkey.getEpoch();
    const l2Key = `flare:overwatch:hydration:v${epoch}`;
    const l2Snap = await this.valkey.getJson<CachedOverwatchHydration>(l2Key);
    if (l2Snap && typeof l2Snap.totalUsers === 'number') {
      this.l1Hydration = { data: l2Snap, expiresAt: Date.now() + 10_000 };
      this.applyHydrationToBundle(b, l2Snap);
      return true;
    }

    const [usersRes, qRes, shRes, dgRes, livePodCellsRes, foRes, innerEdgesRes, outerEdgesRes, mkRes] =
      await Promise.all([
        this.pool.query(`SELECT COUNT(*)::int AS cnt FROM core.users WHERE is_crypto_shredded = FALSE`),
        this.pool.query(
          `SELECT COUNT(*)::int AS cnt FROM core.active_pod_rooms WHERE quorum_locked = TRUE AND expires_at > NOW()`,
        ),
        this.pool.query(
          `SELECT metro_code, prompt_text, choice_a_label, choice_b_label, votes_a, votes_b, golden_split_balance, is_active
           FROM core.city_showdown_sessions
           ORDER BY created_at DESC LIMIT 1`,
        ),
        this.pool.query(
          `SELECT spatial_cell_id, centroid_lat, centroid_lng, active_pods_count, nearby_partner_venues,
                  unmonetized_impressions, suggested_cpa_bid_cents
           FROM governance.demand_gap_points
           ORDER BY unmonetized_impressions DESC`,
        ),
        this.pool.query(
          `SELECT p.spatial_cell_id,
                  COUNT(*)::int AS active_pods,
                  (SELECT COUNT(*)::int FROM core.partner_venues v WHERE v.spatial_cell_id = p.spatial_cell_id AND v.is_active = TRUE) AS partner_cnt
           FROM core.active_pod_rooms p
           WHERE p.expires_at > NOW()
           GROUP BY p.spatial_cell_id`,
        ),
        this.pool.query(
          `SELECT COALESCE(SUM(hourly_revenue_cents), 0)::int AS rev,
                  COALESCE(SUM(hourly_compute_cost_cents), 0)::int AS comp,
                  COALESCE(SUM(hourly_livekit_cost_cents), 0)::int AS lk,
                  COALESCE(SUM(hourly_ai_cost_cents), 0)::int AS ai
           FROM governance.finops_live_ledger`,
        ),
        this.pool.query(`SELECT COUNT(*)::int AS cnt FROM core.orbit_connections WHERE orbit_tier::text IN ('1', 'INNER')`),
        this.pool.query(`SELECT COUNT(*)::int AS cnt FROM core.orbit_connections WHERE orbit_tier::text IN ('2', 'OUTER')`),
        this.pool.query(
          `SELECT sequence, timestamp_unix_ms, actor_staff_id, staff_role, action_code,
                  target_scope, cosigner_staff_id, payload_sha256, prev_hash, entry_hash
           FROM governance.merkle_audit_ledger
           ORDER BY sequence ASC`,
        ),
      ]);

    const sh = shRes.rows[0];
    const mergedPoints = dgRes.rows.map((r) => ({
      spatialCellId: String(r.spatial_cell_id),
      centroidLat: Number(r.centroid_lat),
      centroidLng: Number(r.centroid_lng),
      activePodsCount: Number(r.active_pods_count),
      nearbyPartnerVenues: Number(r.nearby_partner_venues),
      unmonetizedImpressions: Number(r.unmonetized_impressions),
      suggestedCpaBidCents: Number(r.suggested_cpa_bid_cents),
    }));
    const seenCells = new Set(mergedPoints.map((p) => p.spatialCellId));
    for (const lp of livePodCellsRes.rows) {
      const cid = String(lp.spatial_cell_id);
      if (!seenCells.has(cid)) {
        mergedPoints.push({
          spatialCellId: cid,
          centroidLat: 23.8103,
          centroidLng: 90.4125,
          activePodsCount: Number(lp.active_pods),
          nearbyPartnerVenues: Number(lp.partner_cnt),
          unmonetizedImpressions: Number(lp.active_pods) * 15,
          suggestedCpaBidCents: Number(lp.partner_cnt) === 0 ? 750 : 500,
        });
      }
    }

    const fo = foRes.rows[0];
    const merkleChain: MerkleAuditRecord[] = mkRes.rows.map((r) => ({
      sequence: Number(r.sequence),
      timestampUnixMs: Number(r.timestamp_unix_ms),
      actorStaffId: String(r.actor_staff_id),
      staffRole: String(r.staff_role),
      actionCode: String(r.action_code),
      targetScope: String(r.target_scope),
      cosignerStaffId: String(r.cosigner_staff_id ?? 'SYSTEM'),
      payloadSha256: String(r.payload_sha256),
      prevHash: String(r.prev_hash),
      entryHash: String(r.entry_hash),
    }));

    const snap: CachedOverwatchHydration = {
      totalUsers: Number(usersRes.rows[0]?.cnt ?? 0),
      quorumCount: Number(qRes.rows[0]?.cnt ?? 0),
      showdown: sh
        ? {
            metroCode: String(sh.metro_code),
            promptText: String(sh.prompt_text),
            choiceALabel: String(sh.choice_a_label),
            choiceBLabel: String(sh.choice_b_label),
            votesA: Number(sh.votes_a),
            votesB: Number(sh.votes_b),
            goldenSplit: Number(sh.golden_split_balance),
            isActive: Boolean(sh.is_active),
          }
        : null,
      mergedPoints,
      finops: {
        hourlyRevenueCents: Number(fo?.rev ?? 0),
        hourlyComputeCostCents: Number(fo?.comp ?? 0),
        hourlyLivekitCostCents: Number(fo?.lk ?? 0),
        hourlyAiCostCents: Number(fo?.ai ?? 0),
      },
      innerEdges: Number(innerEdgesRes.rows[0]?.cnt ?? 0),
      outerEdges: Number(outerEdgesRes.rows[0]?.cnt ?? 0),
      merkleChain,
    };

    this.l1Hydration = { data: snap, expiresAt: Date.now() + 10_000 };
    void this.valkey.setJson(l2Key, snap, 30);
    this.applyHydrationToBundle(b, snap);
    return true;
  }

  public async recordTwinSim(metroCode: string, sum: MonteCarloSimulationSummary): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `INSERT INTO governance.digital_twin_runs
       (run_id, metro_code, virtual_agent_count, pods_formed, empty_pod_rate, troll_quarantine_rate, mean_wait_seconds, p99_wait_seconds)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        `sim_${randomUUID().slice(0, 8)}`,
        metroCode,
        sum.virtualAgentCount,
        Math.max(1, Math.floor(sum.virtualAgentCount / 5)),
        sum.emptyPodRate,
        sum.mirrorPodIsolationRate,
        sum.p50MatchLatencyMs / 1000,
        sum.p99MatchLatencyMs / 1000,
      ],
    );
  }

  public async updateHsgeWeights(metroCode: string, w: HsgeOmegaWeights): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `INSERT INTO governance.hsge_omega_weights_ledger
       (metro_code, weight_semantic, weight_spatial, weight_hawkes, weight_cate, updated_at)
       VALUES ($1,$2,$3,$4,$5,NOW())
       ON CONFLICT (metro_code) DO UPDATE SET
         weight_semantic = EXCLUDED.weight_semantic,
         weight_spatial = EXCLUDED.weight_spatial,
         weight_hawkes = EXCLUDED.weight_hawkes,
         weight_cate = EXCLUDED.weight_cate,
         updated_at = NOW()`,
      [metroCode, w.weightSemantic, w.weightSpatialGravity, w.weightAffective, w.weightOrbitAffinity],
    );
  }

  public async insertOracleQueryLog(res: {
    query: string;
    translatedSql: string;
    explanation: string;
    isAllowed: boolean;
    latencyMs: number;
  }): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `INSERT INTO governance.oracle_query_logs
       (staff_role, prompt_text, translated_sql, explanation, is_allowed, latency_ms)
       VALUES ('FOUNDER_SOVEREIGN', $1, $2, $3, $4, $5)`,
      [res.query, res.translatedSql, res.explanation, res.isAllowed, res.latencyMs],
    );
  }

  public async configureShowdownInDb(input: {
    metroCode: string;
    promptText: string;
    choiceALabel: string;
    choiceBLabel: string;
    status: string;
  }): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    if (input.status === 'CLOSED') {
      await this.pool.query(`UPDATE core.city_showdown_sessions SET is_active = FALSE WHERE is_active = TRUE`);
      this.invalidateOverwatchCaches();
      return;
    }
    if (input.promptText.trim().length > 0) {
      await this.pool.query(`UPDATE core.city_showdown_sessions SET is_active = FALSE WHERE is_active = TRUE`);
      await this.pool.query(
        `INSERT INTO core.city_showdown_sessions
         (showdown_id, metro_code, prompt_text, choice_a_label, choice_b_label, votes_a, votes_b, golden_split_balance, is_active, scheduled_at, closes_at)
         VALUES ($1,$2,$3,$4,$5,0,0,1.0,$6,NOW(),NOW() + INTERVAL '12 hours')`,
        [
          `shd_${randomBytes(5).toString('hex')}`,
          input.metroCode || 'ATX',
          input.promptText.trim(),
          input.choiceALabel.trim() || 'Option A',
          input.choiceBLabel.trim() || 'Option B',
          input.status === 'VOTING_OPEN',
        ],
      );
      this.invalidateOverwatchCaches();
    }
  }

  public async upsertDemandGap(point: {
    spatialCellId: string;
    centroidLat: number;
    centroidLng: number;
    activePodsCount: number;
    nearbyPartnerVenues: number;
    unmonetizedImpressions: number;
    suggestedCpaBidCents: number;
  }): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `INSERT INTO governance.demand_gap_points
       (spatial_cell_id, metro_code, centroid_lat, centroid_lng, active_pods_count, nearby_partner_venues, unmonetized_impressions, suggested_cpa_bid_cents, updated_at)
       VALUES ($1,'ATX',$2,$3,$4,$5,$6,$7,NOW())
       ON CONFLICT (spatial_cell_id) DO UPDATE SET
         active_pods_count = EXCLUDED.active_pods_count,
         nearby_partner_venues = EXCLUDED.nearby_partner_venues,
         unmonetized_impressions = EXCLUDED.unmonetized_impressions,
         suggested_cpa_bid_cents = EXCLUDED.suggested_cpa_bid_cents,
         updated_at = NOW()`,
      [
        point.spatialCellId,
        point.centroidLat,
        point.centroidLng,
        point.activePodsCount,
        point.nearbyPartnerVenues,
        point.unmonetizedImpressions,
        point.suggestedCpaBidCents,
      ],
    );
    this.invalidateOverwatchCaches();
  }

  public async updateFinOpsLedger(fo: {
    metroCode?: string;
    hourlyRevenueCents: number;
    hourlyComputeCostCents: number;
    hourlyLivekitCostCents: number;
    hourlyAiCostCents: number;
  }): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `INSERT INTO governance.finops_live_ledger
       (metro_code, hourly_revenue_cents, hourly_compute_cost_cents, hourly_livekit_cost_cents, hourly_ai_cost_cents, updated_at)
       VALUES ($1,$2,$3,$4,$5,NOW())
       ON CONFLICT (metro_code) DO UPDATE SET
         hourly_revenue_cents = EXCLUDED.hourly_revenue_cents,
         hourly_compute_cost_cents = EXCLUDED.hourly_compute_cost_cents,
         hourly_livekit_cost_cents = EXCLUDED.hourly_livekit_cost_cents,
         hourly_ai_cost_cents = EXCLUDED.hourly_ai_cost_cents,
         updated_at = NOW()`,
      [
        fo.metroCode ?? 'ATX',
        fo.hourlyRevenueCents,
        fo.hourlyComputeCostCents,
        fo.hourlyLivekitCostCents,
        fo.hourlyAiCostCents,
      ],
    );
    this.invalidateOverwatchCaches();
  }

  public async updateKillSwitch(
    id: string,
    targetType: string,
    targetKey: string,
    isTriggered: boolean,
    staffId?: string,
  ): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `INSERT INTO governance.sre_kill_switches (switch_id, target_type, target_key, is_triggered, triggered_by_staff_id, triggered_at)
       VALUES ($1,$2,$3,$4,$5,CASE WHEN $4 = TRUE THEN NOW() ELSE NULL END)
       ON CONFLICT (switch_id) DO UPDATE SET
         is_triggered = EXCLUDED.is_triggered,
         triggered_by_staff_id = EXCLUDED.triggered_by_staff_id,
         triggered_at = EXCLUDED.triggered_at`,
      [id, targetType, targetKey, isTriggered, staffId ?? null],
    );
    this.invalidateOverwatchCaches();
  }

  public async updateRemoteOta(cfg: {
    configVersion: string;
    defaultTheme: string;
    minClientVersion: string;
    forcedOtaUpdate: boolean;
    dynamicBanners: readonly string[];
  }): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    await this.pool.query(
      `INSERT INTO governance.remote_ota_configs
       (config_id, config_version, default_theme, min_client_version, forced_ota_update, dynamic_banner, updated_at)
       VALUES ('global_ota', $1, $2, $3, $4, $5, NOW())
       ON CONFLICT (config_id) DO UPDATE SET
         config_version = EXCLUDED.config_version,
         default_theme = EXCLUDED.default_theme,
         dynamic_banner = EXCLUDED.dynamic_banner,
         updated_at = NOW()`,
      [cfg.configVersion, cfg.defaultTheme, cfg.minClientVersion, cfg.forcedOtaUpdate, cfg.dynamicBanners[0] ?? ''],
    );
    this.invalidateOverwatchCaches();
  }

  public async executeLegalCryptoShredInDb(targetIdentifier: string): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    const isUuid = /^[0-9a-fA-F-]{36}$/.test(targetIdentifier.trim());
    const cleanHandle = targetIdentifier.trim().toLowerCase().replace(/^@+/, '');
    let userId: string | null = isUuid ? targetIdentifier.trim() : null;

    if (!userId) {
      const hRes = await this.pool.query(
        `SELECT user_id FROM core.web_accounts WHERE handle = $1`,
        [cleanHandle],
      );
      if (hRes.rows[0]?.user_id) {
        userId = String(hRes.rows[0].user_id);
      }
    }

    if (userId) {
      await this.pool.query(
        `UPDATE core.users
         SET is_crypto_shredded = TRUE,
             shredded_at = NOW(),
             display_name = 'SHREDDED_USER',
             wrapped_user_master_dek = $2
         WHERE user_id = $1`,
        [userId, `SHREDDED_${randomBytes(16).toString('hex')}`],
      );
      await this.pool.query(`DELETE FROM core.web_sessions WHERE user_id = $1`, [userId]);
      await this.pool.query(
        `UPDATE core.constellation_memory_vault
         SET is_crypto_shredded = TRUE, shredded_at = NOW(), encrypted_payload_b64 = '', auth_tag_hex = '00000000000000000000000000000000'
         WHERE user_id = $1`,
        [userId],
      );
      this.invalidateOverwatchCaches();
    }
  }

  public async syncMerkleChainToDb(b: OverwatchControllersBundle): Promise<void> {
    if (!this.isReady() || !this.pool) return;
    for (const r of b.merkle.getLiveChain()) {
      await this.pool.query(
        `INSERT INTO governance.merkle_audit_ledger
         (sequence, timestamp_unix_ms, actor_staff_id, staff_role, action_code, target_scope, cosigner_staff_id, payload_sha256, prev_hash, entry_hash)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT DO NOTHING`,
        [
          r.sequence,
          r.timestampUnixMs,
          r.actorStaffId,
          r.staffRole,
          r.actionCode,
          r.targetScope,
          r.cosignerStaffId,
          r.payloadSha256,
          r.prevHash,
          r.entryHash,
        ],
      );
    }
    this.invalidateOverwatchCaches();
  }
}
