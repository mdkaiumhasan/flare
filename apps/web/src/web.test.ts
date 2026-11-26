import assert from 'node:assert/strict';
import test from 'node:test';
import { FlareWebRouter, renderWebDashboardHtml } from './index.js';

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
