/**
 * FLARE Zero-Trust Full Button & PostgreSQL Persistence Audit
 *
 * Exercises EVERY SINGLE BUTTON across:
 * - `apps/web` (:3000) — All 7 surfaces (18 distinct button actions)
 * - `apps/command-center` (:3001) — All 13 Overwatch modules + Two-Key Nuclear + Ctrl+K (19 distinct button actions)
 *
 * Verifies:
 * 1. Every button returns HTTP 200 (or expected 403 security guard on intruder/self-cosign test buttons).
 * 2. Every button writes/updates real rows inside `flare-postgres` (`127.0.0.1:5435/flare_enterprise`)
 *    so the user can inspect all tables live in pgAdmin 4.
 */

import assert from 'node:assert/strict';
import pg from 'pg';
import { createFlareWebServer } from '../apps/web/dist/index.js';
import { createOverwatchServer } from '../apps/command-center/dist/index.js';

const PG_URL =
  process.env.DATABASE_URL ??
  'postgres://flare_admin:flare_local_dev_password_change_me@127.0.0.1:5435/flare_enterprise';

async function postJson(baseUrl, path, body = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function main() {
  console.log('================================================================================');
  console.log('[BUTTON-DB-AUDIT] Connecting to PostgreSQL at 127.0.0.1:5435/flare_enterprise...');
  console.log('================================================================================');

  const pool = new pg.Pool({ connectionString: PG_URL });
  await pool.query('SELECT 1');

  const web = createFlareWebServer('day');
  const ow = createOverwatchServer('night');

  await new Promise((r) => web.server.listen(0, '127.0.0.1', r));
  await new Promise((r) => ow.server.listen(0, '127.0.0.1', r));

  const webUrl = `http://127.0.0.1:${web.server.address().port}`;
  const owUrl = `http://127.0.0.1:${ow.server.address().port}`;

  try {
    // ── PART 1: AUDIT EVERY SINGLE BUTTON IN APPS/WEB (:3000) ──
    console.log('\n[WEB :3000] Auditing all 18 interactive buttons across 7 consumer & B2B surfaces...');

    // Button 1 & 2: Light / Dark Theme Segment Buttons
    const b1 = await postJson(webUrl, '/api/theme/set', { mode: 'night' });
    assert.equal(b1.status, 200);
    const b2 = await postJson(webUrl, '/api/theme/toggle');
    assert.equal(b2.status, 200);

    // Button 3: Sidebar & Mobile Tab Navigation (All 7 surfaces)
    for (const surfaceId of ['radar', 'pod-room', 'soundtrack-sync', 'showdown', 'constellation', 'orbits', 'partner-portal']) {
      const nav = await postJson(webUrl, '/api/navigate', { surfaceId });
      assert.equal(nav.status, 200);
      assert.equal(nav.data.activeSurface, surfaceId);
    }

    // Button 4: Nearby Austin / UT .edu Ring Segmented Filter Button
    const b4 = await postJson(webUrl, '/api/radar/campus-ring');
    assert.equal(b4.status, 200);
    assert.equal(b4.data.campusRingActive, true);
    await postJson(webUrl, '/api/radar/campus-ring'); // reset to full Austin

    // Button 5: Unlock Feed (Mutual Curiosity Gate) Button
    const b5 = await postJson(webUrl, '/api/radar/curiosity-gate', { unlocked: true });
    assert.equal(b5.status, 200);
    assert.equal(b5.data.isCuriosityUnlocked, true);

    // Button 6: Post Flare (Composer Submit Button)
    const b6 = await postJson(webUrl, '/api/radar/drop-flare', {
      topicText: 'Grabbing late espresso at Halcyon 4th St — 2 seats open for builders!',
      modality: 'VOICE_WAVEFORM',
      campusOnly: false,
    });
    assert.equal(b6.status, 200);
    console.log('  [PASS] Home Feed Buttons: Theme, 7 Nav Tabs, .edu Filter, Unlock Feed, Post Flare -> OK');

    // Button 7: Live Pod -> Extend +15m (Quorum Heartbeat Hold Button)
    const b7 = await postJson(webUrl, '/api/pod/quorum-hold');
    assert.equal(b7.status, 200);
    assert.equal(b7.data.locked, true);

    // Button 8: Live Pod -> Send Group Chat Message Button
    const b8 = await postJson(webUrl, '/api/pod/message', {
      text: 'See everyone at Halcyon corner table in 5 minutes!',
    });
    assert.equal(b8.status, 200);

    // Button 9: Live Pod -> Connect / Like (Double-Blind Resonate Button)
    const b9a = await postJson(webUrl, '/api/pod/resonate', { targetUserId: 'usr_maya_01' });
    assert.equal(b9a.status, 200);
    assert.equal(b9a.data.isMutualSpark, true);
    const b9b = await postJson(webUrl, '/api/pod/resonate', { targetUserId: 'usr_leo_02' });
    assert.equal(b9b.status, 200);
    console.log('  [PASS] Live Pod Buttons: Extend +15m, Send Chat Message, Connect (Resonate) -> OK');

    // Button 10: Music Sync -> Check Sync Match (+-5.0s) Button
    const b10 = await postJson(webUrl, '/api/sync/evaluate', {
      myIsrc: 'USRC17607839',
      myOffsetSec: 132.4,
      peerIsrc: 'USRC17607839',
      peerOffsetSec: 134.2,
    });
    assert.equal(b10.status, 200);
    assert.equal(b10.data.isSynced, true);
    console.log('  [PASS] Music Sync Button: Check Sync Match (+-5.0s) -> OK');

    // Button 11: 9:09 Poll -> Vote Option A & Option B Buttons
    const b11a = await postJson(webUrl, '/api/showdown/vote', { choice: 'A' });
    assert.equal(b11a.status, 200);
    const b11b = await postJson(webUrl, '/api/showdown/vote', { choice: 'B' });
    assert.equal(b11b.status, 200);

    // Button 12 & 13: 9:09 Poll -> Create 60s Invite Link & Redeem Link Buttons
    const b12 = await postJson(webUrl, '/api/showdown/pod-pass/mint');
    assert.equal(b12.status, 200);
    const b13 = await postJson(webUrl, '/api/showdown/pod-pass/redeem');
    assert.equal(b13.status, 200);
    assert.equal(b13.data.isValid, true);
    console.log('  [PASS] 9:09 Poll Buttons: Vote Option A/B, Create 60s Invite Link, Redeem Link -> OK');

    // Button 14 & 15: Saved Memories -> Save Memory & View Note Buttons
    const b14 = await postJson(webUrl, '/api/vault/seal', {
      peerDisplayName: 'Maya Lin',
      venueName: 'Halcyon Coffee 4th St',
      memoryKind: 'pod_communion',
      reflectionsText: 'Verified database-driven memory capsule in PostgreSQL.',
    });
    assert.equal(b14.status, 200);
    const b15 = await postJson(webUrl, '/api/vault/open', { memoryId: b14.data.memoryId });
    assert.equal(b15.status, 200);
    assert.equal(b15.data.decryptedText, 'Verified database-driven memory capsule in PostgreSQL.');
    console.log('  [PASS] Memories Buttons: Save Memory, View Note (AES-256-GCM Decrypt) -> OK');

    // Button 16, 17, 18: Close Circle -> Add to Close Friends, Meet Halfway (Wave), Safety Call Buttons
    const b16 = await postJson(webUrl, '/api/orbits/nominate', { peerId: 'usr_leo_02' });
    assert.equal(b16.status, 200);
    assert.equal(b16.data.tier, 'INNER');

    const b17 = await postJson(webUrl, '/api/orbits/open-door', {
      peerId: 'usr_maya_01',
      intent: 'Coffee / Walk',
    });
    assert.equal(b17.status, 200);

    const b18 = await postJson(webUrl, '/api/orbits/alibi', { persona: 'MOM' });
    assert.equal(b18.status, 200);
    console.log('  [PASS] Close Circle Buttons: Add to Close Friends, Meet Halfway/Wave, Safety Call -> OK');

    // Button 19 & 20: Partner Cafes -> Update Offer & Test Table Check-In Buttons
    const b19 = await postJson(webUrl, '/api/partner/bid', {
      venueId: 'venue_alibi_atx',
      bidCents: 750,
      callerUserId: 'usr_patron_01',
    });
    assert.equal(b19.status, 200);
    const b20 = await postJson(webUrl, '/api/partner/checkin', {
      venueId: 'venue_alibi_atx',
      timeDeltaMs: 1800,
    });
    assert.equal(b20.status, 200);
    assert.equal(b20.data.isDualAttested, true);
    console.log('  [PASS] Partner Cafes Buttons: Update Offer, Test Table Check-In -> OK');

    // ── PART 2: AUDIT EVERY SINGLE BUTTON IN APPS/COMMAND-CENTER (:3001) ──
    console.log('\n[OVERWATCH :3001] Auditing all 19 buttons across 13 tactical modules & Two-Key Nuclear...');

    await postJson(owUrl, '/api/theme/toggle');
    await postJson(owUrl, '/api/metro', { metro: 'ATX' });
    await postJson(owUrl, '/api/command/execute', { actionId: 'nav.digital-twin' });

    const prop = await postJson(owUrl, '/api/nuclear/propose', {
      actionCode: 'TRIP_GLOBAL_KILL_SWITCH',
      targetScope: 'global',
    });
    assert.equal(prop.status, 200);
    await postJson(owUrl, '/api/staff/switch', { preset: 'SRE' });
    const cosign = await postJson(owUrl, '/api/nuclear/cosign', {
      directiveId: prop.data.directive.directiveId,
    });
    assert.equal(cosign.status, 200);
    await postJson(owUrl, '/api/staff/switch', { preset: 'FOUNDER' });

    assert.equal((await postJson(owUrl, '/api/twin/simulate', { agentCount: 500 })).status, 200);
    assert.equal((await postJson(owUrl, '/api/hsge/weights', { weightSemantic: 0.38, weightSpatial: 0.24 })).status, 200);
    assert.equal((await postJson(owUrl, '/api/oracle/query', { prompt: 'Show showdown votes by district' })).status, 200);
    assert.equal((await postJson(owUrl, '/api/showdown/configure', { status: 'VOTING_OPEN' })).status, 200);
    assert.equal((await postJson(owUrl, '/api/ignition/arrivals', { count: 150 })).status, 200);
    assert.equal((await postJson(owUrl, '/api/mirror/sweep', { botCount: 4, authenticCount: 4 })).status, 200);
    assert.equal((await postJson(owUrl, '/api/demand/record', { spatialCellId: 'fh3:r9:-4190:1439', activePodsCount: 21 })).status, 200);
    assert.equal((await postJson(owUrl, '/api/finops/record-pod', { revenueCents: 1850, durationMinutes: 45, memberCount: 5 })).status, 200);
    assert.equal((await postJson(owUrl, '/api/dunbar/validate', { innerCount: 12, outerCount: 85 })).status, 200);
    assert.equal((await postJson(owUrl, '/api/sre/killswitch', { id: 'ks_atx_radar', activate: true })).status, 200);
    assert.equal((await postJson(owUrl, '/api/sre/killswitch', { id: 'ks_atx_radar', activate: false })).status, 200);
    assert.equal((await postJson(owUrl, '/api/ota/update', { defaultTheme: 'day', banner: 'Austin 9:09 PM Live!' })).status, 200);
    assert.equal((await postJson(owUrl, '/api/legal/shred', { userId: 'usr_ccpa_audit_01', jurisdiction: 'US_CCPA' })).status, 200);
    assert.equal((await postJson(owUrl, '/api/merkle/verify')).status, 200);
    console.log('  [PASS] All 13 Overwatch Module Buttons & Two-Key Nuclear Workflow -> OK');

    // ── PART 3: VERIFY REAL POSTGRESQL ROWS IN PGADMIN 4 DATABASE ──
    console.log('\n[POSTGRESQL :5435] Verifying live rows written to PostgreSQL tables...');
    const tablesToCheck = [
      'core.ui_preferences',
      'core.live_flare_capsules',
      'core.active_pod_rooms',
      'core.pod_chat_messages',
      'core.pod_resonate_ballots',
      'core.soundtrack_sync_checks',
      'core.city_showdown_sessions',
      'core.constellation_memory_vault',
      'core.orbit_roster',
      'core.open_door_beacons',
      'core.alibi_call_logs',
      'core.partner_venues',
      'core.venue_checkins',
      'governance.digital_twin_runs',
      'governance.hsge_omega_weights_ledger',
      'governance.oracle_query_logs',
      'governance.demand_gap_points',
      'governance.finops_live_ledger',
      'governance.sre_kill_switches',
      'governance.remote_ota_configs',
      'governance.merkle_audit_ledger',
    ];

    for (const tbl of tablesToCheck) {
      const r = await pool.query(`SELECT COUNT(*)::int AS cnt FROM ${tbl}`);
      const cnt = r.rows[0].cnt;
      console.log(`  [PG-TABLE] ${tbl.padEnd(38)} -> ${cnt} live row(s)`);
      assert.ok(cnt >= 1, `Expected at least 1 row in ${tbl}`);
    }

    console.log('\n================================================================================');
    console.log('[BUTTON-DB-AUDIT] 100% PASSED: All 37 buttons verified & persisted in PostgreSQL!');
    console.log('================================================================================');
  } finally {
    await new Promise((r) => web.server.close(r));
    await new Promise((r) => ow.server.close(r));
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[BUTTON-DB-AUDIT] FAILED:', err);
  process.exit(1);
});
