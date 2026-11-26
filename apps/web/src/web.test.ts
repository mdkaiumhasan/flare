import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { FlareWebRouter, createFlareWebServer, renderWebDashboardHtml } from './index.js';

const TEST_KMS_KEY = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
const TEST_BLIND_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

test('11.1 apps/web: Day/Night WCAG parity, Lucide/Phosphor icons, all 6 consumer surfaces + Tenant-Safe B2B Portal', () => {
  const router = new FlareWebRouter('night');
  assert.equal(router.getTheme(), 'night');
  assert.equal(router.getActiveSurface(), 'radar');

  // WCAG AA/AAA accessibility verified in BOTH Night and Day modes
  const nightA11y = router.verifyThemeAccessibility();
  assert.equal(nightA11y.passesWcagAa, true);
  assert.ok(nightA11y.primaryTextContrast >= 12.0);
  assert.ok('--flare-canvas-base' in router.getCssVariables());

  router.toggleTheme();
  assert.equal(router.getTheme(), 'day');
  assert.equal(router.getSemanticTheme().mode, 'day');
  const dayA11y = router.verifyThemeAccessibility();
  assert.equal(dayA11y.passesWcagAa, true);
  assert.ok(dayA11y.primaryTextContrast >= 12.0);

  router.toggleTheme();
  assert.equal(router.getTheme(), 'night');

  // Strict canonical @flare/ui-tokens SVG icon binding across all 7 routes (0 emojis)
  const navItems = router.getResolvedNavigation();
  assert.equal(navItems.length, 7);
  const activeRadarNav = navItems.find((n) => n.id === 'radar');
  assert.ok(activeRadarNav);
  assert.equal(activeRadarNav.iconPlan.library, 'phosphor');
  const inactivePodNav = navItems.find((n) => n.id === 'pod-room');
  assert.ok(inactivePodNav);
  assert.equal(inactivePodNav.iconPlan.library, 'lucide');

  // Surface 1: H3 Hex Radar + 3s Mutual Curiosity Gate
  const lockedRadar = router.computeRadarNeighborhood(30.2672, -97.7431, 1800);
  assert.equal(lockedRadar.isCuriosityUnlocked, false);
  assert.equal(lockedRadar.ringCellCount, 7);
  const unlockedRadar = router.computeRadarNeighborhood(30.2672, -97.7431, 3100);
  assert.equal(unlockedRadar.isCuriosityUnlocked, true);

  // Surface 2: 45m Campfire Pod + Binary Quorum Heartbeat + Double-Blind Resonate
  router.navigate('pod-room');
  assert.equal(router.getActiveSurface(), 'pod-room');
  const podState = router.buildCampfirePodState('pod_web_01', ['u_1', 'u_2', 'u_3', 'u_4'], true);
  assert.equal(podState.seats.length, 4);
  assert.equal(podState.heartbeatFrame[0], 0x46); // 'F'
  assert.equal(podState.heartbeatFrame[1], 0x48); // 'H'

  const unilateral = router.castDoubleBlindResonate('pod_web_01', 'u_1', 'u_2');
  assert.equal(unilateral.isMutualSpark, false); // Zero unilateral leak
  const mutual = router.castDoubleBlindResonate('pod_web_01', 'u_2', 'u_1');
  assert.equal(mutual.isMutualSpark, true);

  // Surface 3: +-5s Soundtrack Synchronicity
  const syncMatch = router.checkSoundtrackTwin('USRC17607839', 42.1, 'usrc17607839', 45.9);
  assert.equal(syncMatch.isSynced, true);

  // Surface 4: 9:09 PM Showdown Arena
  const showdown = router.computeShowdownView(-6, 4850, 5150);
  assert.equal(showdown.split.isGoldenSplit, true);

  // Surface 5: AES-256-GCM Constellation Memory Vault
  const sealed = router.sealVaultMemory(TEST_KMS_KEY, 'salt_user_1', {
    memoryId: 'mem_web_01',
    userAId: 'u_1',
    userBId: 'u_2',
    memoryKind: 'pod_communion',
    spatialCellId: unlockedRadar.centerCell.cellId,
    reflectionsText: 'Met around the Rainey campfire pod.',
    recordedAtUnixMs: Date.now(),
  });
  const opened = router.openVaultMemory(TEST_KMS_KEY, 'salt_user_1', sealed);
  assert.equal(opened.memoryId, 'mem_web_01');
  assert.throws(() => router.openVaultMemory(TEST_KMS_KEY, 'shredded_salt', sealed));

  // Surface 6: Concentric Orbits & Blind Open Door
  const beaconA = router.emitOpenDoorBlindBeacon(TEST_BLIND_KEY, 'u_1', 'u_2', 'fh3:r8:10:20', 6, 40, 1700000000000);
  const beaconB = router.emitOpenDoorBlindBeacon(TEST_BLIND_KEY, 'u_2', 'u_1', 'fh3:r8:10:20', 4, 30, 1700000005000);
  assert.equal(beaconA.blindBeaconToken, beaconB.blindBeaconToken);
  assert.throws(() =>
    router.emitOpenDoorBlindBeacon(TEST_BLIND_KEY, 'u_1', 'u_2', 'fh3:r8:10:20', 16, 40, 1700000000000),
  );

  // Session & Surface 7: B2B Partner Portal Venue Management + Tenant Guard
  router.setSession({
    userId: 'usr_patron_01',
    displayName: 'Patron Vance',
    isVerifiedAdult: true,
    campusDomain: 'utexas.edu',
    trustAura: 88,
    token: 'jwt_mock_token',
    tier: 'PLUS',
  });
  assert.equal(router.getSession()?.tier, 'PLUS');

  const updated = router.updateVenueBid('venue_alibi_atx', 800, 'usr_patron_01');
  assert.equal(updated.cpaBidCents, 800);
  const pacing = router.getVenueBudgetPacing('venue_alibi_atx', 20);
  assert.ok(pacing.suggestedBidCents >= 300);

  assert.throws(() => router.updateVenueBid('venue_alibi_atx', 800, 'usr_intruder_99'), /FORBIDDEN_TENANT_ACCESS/);
  assert.throws(() => router.updateVenueBid('venue_alibi_atx', 200), /between 300 and 1000/);
  assert.throws(() => router.updateVenueBid('venue_alibi_atx', 1200), /between 300 and 1000/);

  // Zero-Emoji Dual-Polarity SVG HTML Render verification (Night & Day)
  const nightHtml = renderWebDashboardHtml(router);
  assert.ok(nightHtml.includes('data-theme="night"'));
  assert.ok(nightHtml.includes('<svg'));
  router.toggleTheme();
  const dayHtml = renderWebDashboardHtml(router);
  assert.ok(dayHtml.includes('data-theme="day"'));
});

test('11.2 apps/web live HTTP server: full interactive E2E workflow across all 7 surfaces', async () => {
  const { server } = createFlareWebServer('night');
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  async function postJson(path: string, body: Record<string, unknown> = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json()) as Record<string, unknown>;
    return { status: res.status, data };
  }

  try {
    // 1. Health & HTML Shell
    const healthRes = await fetch(`${baseUrl}/healthz`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { status: string; activeSurface: string; theme: string };
    assert.equal(healthJson.status, 'ok');
    assert.equal(healthJson.activeSurface, 'radar');
    assert.equal(healthJson.theme, 'night');

    const rootHtml = await (await fetch(`${baseUrl}/`)).text();
    assert.ok(rootHtml.includes('FLARE CONSUMER WEB &amp; B2B EXCHANGE'));
    assert.ok(rootHtml.includes('window.__FLARE_INITIAL_STATE__'));

    // 2. Theme toggle & set
    const daySet = await postJson('/api/theme/set', { mode: 'day' });
    assert.equal(daySet.status, 200);
    assert.equal(daySet.data['theme'], 'day');
    const nightToggle = await postJson('/api/theme/toggle');
    assert.equal(nightToggle.status, 200);
    assert.equal(nightToggle.data['theme'], 'night');

    // 3. Surface 01: Radar (.edu Campus Ring, Curiosity Gate, Zero-Slop Flare Drop)
    const campusRing = await postJson('/api/radar/campus-ring');
    assert.equal(campusRing.status, 200);
    assert.equal(campusRing.data['campusRingActive'], true);
    await postJson('/api/radar/campus-ring'); // back to full metro

    const curiosity = await postJson('/api/radar/curiosity-gate', { unlocked: true });
    assert.equal(curiosity.status, 200);
    assert.equal(curiosity.data['isCuriosityUnlocked'], true);

    const slopReject = await postJson('/api/radar/drop-flare', { topicText: 'hi', modality: 'VOICE_WAVEFORM' });
    assert.equal(slopReject.status, 400);

    const dropOk = await postJson('/api/radar/drop-flare', {
      topicText: 'Late espresso & Rust systems chat at Halcyon 4th St',
      modality: 'VOICE_WAVEFORM',
      campusOnly: false,
    });
    assert.equal(dropOk.status, 200);
    assert.equal(dropOk.data['isCuriosityUnlocked'], true);

    // 4. Surface 02: 45m Campfire Pod (Quorum Hold +15m, Message, Double-Blind Resonate)
    await postJson('/api/navigate', { surfaceId: 'pod-room' });
    const quorum = await postJson('/api/pod/quorum-hold');
    assert.equal(quorum.status, 200);
    assert.equal(quorum.data['locked'], true);
    assert.equal(quorum.data['remainingSeconds'], 3552); // 2652 + 900s
    assert.ok(String(quorum.data['wireHexPreview']).startsWith('46 48'));

    const msgRes = await postJson('/api/pod/message', { text: 'Walking over to Halcyon in 5 mins!' });
    assert.equal(msgRes.status, 200);

    // Maya pre-voted for usr_patron_01 -> Mutual Spark! Leo did not -> Zero-leak unilateral ballot
    const resonateLeo = await postJson('/api/pod/resonate', { targetUserId: 'usr_leo_02' });
    assert.equal(resonateLeo.status, 200);
    assert.equal(resonateLeo.data['isMutualSpark'], false);

    const resonateMaya = await postJson('/api/pod/resonate', { targetUserId: 'usr_maya_01' });
    assert.equal(resonateMaya.status, 200);
    assert.equal(resonateMaya.data['isMutualSpark'], true);

    // 5. Surface 03: +-5s Soundtrack Synchronicity
    const syncInWindow = await postJson('/api/sync/evaluate', {
      myIsrc: 'USRC17607839',
      myOffsetSec: 120.0,
      peerIsrc: 'USRC17607839',
      peerOffsetSec: 123.5,
    });
    assert.equal(syncInWindow.status, 200);
    assert.equal(syncInWindow.data['isSynced'], true);

    const syncOutWindow = await postJson('/api/sync/evaluate', {
      myIsrc: 'USRC17607839',
      myOffsetSec: 120.0,
      peerIsrc: 'USRC17607839',
      peerOffsetSec: 145.0,
    });
    assert.equal(syncOutWindow.status, 200);
    assert.equal(syncOutWindow.data['isSynced'], false);

    // 6. Surface 04: 9:09 PM Showdown & 60s Single-Use Pod Pass
    const voteA = await postJson('/api/showdown/vote', { choice: 'A' });
    assert.equal(voteA.status, 200);
    assert.equal(voteA.data['choice'], 'A');

    const mintPass = await postJson('/api/showdown/pod-pass/mint');
    assert.equal(mintPass.status, 200);
    assert.ok(typeof mintPass.data['passToken'] === 'string');

    const firstRedeem = await postJson('/api/showdown/pod-pass/redeem');
    assert.equal(firstRedeem.status, 200);
    assert.equal(firstRedeem.data['isValid'], true);

    const replayRedeem = await postJson('/api/showdown/pod-pass/redeem');
    assert.equal(replayRedeem.status, 200);
    assert.equal(replayRedeem.data['isValid'], false);

    // 7. Surface 05: AES-256-GCM Constellation Memory Vault & 1-Click Crypto-Shred
    const sealedCap = await postJson('/api/vault/seal', {
      peerDisplayName: 'Maya Lin',
      venueName: 'Halcyon Coffee & Lounge (4th St)',
      memoryKind: 'pod_communion',
      reflectionsText: 'Top secret campfire synthesis note',
    });
    assert.equal(sealedCap.status, 200);
    const createdMemId = String(sealedCap.data['memoryId']);

    const openedCap = await postJson('/api/vault/open', { memoryId: createdMemId });
    assert.equal(openedCap.status, 200);
    assert.equal(openedCap.data['decryptedText'], 'Top secret campfire synthesis note');

    const shredRes = await postJson('/api/vault/shred');
    assert.equal(shredRes.status, 200);
    assert.equal(shredRes.data['jurisdiction'], 'US_CCPA_CA_PIPEDA');

    const openAfterShred = await postJson('/api/vault/open', { memoryId: createdMemId });
    assert.equal(openAfterShred.status, 400);
    assert.ok(String(openAfterShred.data['error']).includes('CRYPTO_SHREDDED_UNRECOVERABLE'));

    // 8. Surface 06: Concentric Orbits, Blind Open Door & CallKit Alibi
    const nomLeo = await postJson('/api/orbits/nominate', { peerId: 'usr_leo_02' });
    assert.equal(nomLeo.status, 200);
    assert.equal(nomLeo.data['tier'], 'INNER');

    const openDoor = await postJson('/api/orbits/open-door', {
      peerId: 'usr_maya_01',
      intent: 'Late espresso @ Guadalupe',
    });
    assert.equal(openDoor.status, 200);
    assert.equal(String(openDoor.data['blindTokenHex']).length, 64);

    const alibi = await postJson('/api/orbits/alibi', { persona: 'TEAM_LEAD' });
    assert.equal(alibi.status, 200);
    assert.equal(alibi.data['persona'], 'TEAM_LEAD');

    // 9. Surface 07: B2B Partner Portal (CPA Bid, Intruder 403, Valid Check-In vs <500ms Bot Trap)
    const bidOk = await postJson('/api/partner/bid', {
      venueId: 'venue_alibi_atx',
      bidCents: 750,
      callerUserId: 'usr_patron_01',
    });
    assert.equal(bidOk.status, 200);
    assert.equal(bidOk.data['cpaBidCents'], 750);

    const bidIntruder = await postJson('/api/partner/bid', {
      venueId: 'venue_alibi_atx',
      bidCents: 900,
      callerUserId: 'usr_intruder_99',
    });
    assert.equal(bidIntruder.status, 403);

    const validCheckin = await postJson('/api/partner/checkin', {
      venueId: 'venue_alibi_atx',
      timeDeltaMs: 1800,
    });
    assert.equal(validCheckin.status, 200);
    assert.equal(validCheckin.data['isDualAttested'], true);
    assert.equal(validCheckin.data['cpaChargedCents'], 750);

    const botCheckin = await postJson('/api/partner/checkin', {
      venueId: 'venue_alibi_atx',
      timeDeltaMs: 120,
    });
    assert.equal(botCheckin.status, 200);
    assert.equal(botCheckin.data['isDualAttested'], false);
    assert.equal(botCheckin.data['cpaChargedCents'], 0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
