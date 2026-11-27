import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { StaffRole, NuclearApprovalStatus } from '@flare/proto';
import {
  SovereignOverwatchShell,
  DigitalTwinController,
  HsgeWarRoomController,
  OracleConsoleController,
  ShowdownDirectorController,
  CityIgnitionController,
  MirrorSafetyController,
  DemandGapRadarController,
  FinOpsTickerController,
  DunbarScienceController,
  SreChaosController,
  RemoteThemeOtaController,
  LegalVaultController,
  MerkleAuditVerifierController,
  createOverwatchServer,
  renderOverwatchConsoleHtml,
} from './index.js';
import {
  computeMerkleAuditHash,
  type MerkleAuditRecord,
  type HsgeCandidate,
} from '@flare/shared';

test('10.1 Tactical Day/Night Shell, Passkey Session, Cmd+K Palette & Nuclear Bar', async () => {
  const shell = new SovereignOverwatchShell('night');
  assert.equal(shell.getTheme(), 'night');
  assert.equal(shell.getSemanticTheme().surface, 'overwatch');

  shell.toggleTheme();
  assert.equal(shell.getTheme(), 'day');
  assert.equal(shell.getSemanticTheme().mode, 'day');
  assert.equal(shell.getSemanticTheme().surface, 'overwatch');
  shell.toggleTheme();
  assert.equal(shell.getTheme(), 'night');

  // SRE_OPS (role=6) must NOT be allowed to execute FOUNDER_SOVEREIGN (role=1) nuclear command
  shell.authenticateStaff({
    staffId: 'staff_sre_low',
    handle: 'sre_oncall',
    role: StaffRole.STAFF_ROLE_SRE_OPS,
    authenticatedAtUnixMs: Date.now(),
    credentialId: 'cred_passkey_sre_01',
  });
  const blockedNuclear = await shell.executeCommand('nuclear.emergency-killswitch');
  assert.equal(blockedNuclear.success, false);
  assert.match(blockedNuclear.message, /Insufficient role privileges/i);

  shell.authenticateStaff({
    staffId: 'staff_sovereign_01',
    handle: 'founder_kaium',
    role: StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN,
    authenticatedAtUnixMs: Date.now(),
    credentialId: 'cred_passkey_ed25519_01',
  });
  assert.ok(shell.getStaffSession());
  assert.equal(shell.getStaffSession()?.handle, 'founder_kaium');

  const actions = shell.getActions('theme');
  assert.ok(actions.length >= 1);
  const res = await shell.executeCommand('cmd.toggle-theme');
  assert.equal(res.success, true);

  shell.addNuclearDirective({
    directiveId: 'dir_nuke_01',
    actionCode: 'TRIP_GLOBAL_KILL_SWITCH',
    targetScope: 'global',
    initiatorStaffId: 'staff_sovereign_01',
    status: NuclearApprovalStatus.NUCLEAR_APPROVAL_STATUS_PENDING_SECOND_KEY,
    expiresAtUnixMs: Date.now() + 300000,
  });

  const selfCosign = shell.cosignNuclearDirective('dir_nuke_01', 'staff_sovereign_01');
  assert.equal(selfCosign.success, false);
  assert.match(selfCosign.message, /Self-cosigning is strictly forbidden/i);

  const peerCosign = shell.cosignNuclearDirective('dir_nuke_01', 'staff_sre_02');
  assert.equal(peerCosign.success, true);
  assert.match(peerCosign.message, /executed successfully/i);
  assert.equal(shell.getNuclearBarState().pendingDirectives.length, 0);

  const html = renderOverwatchConsoleHtml(shell);
  assert.ok(html.includes('data-surface="overwatch"'));
  assert.ok(html.includes('All 13 Enterprise Overwatch Modules'));
});

test('10.2 Command Center Modules 1 to 4: Digital Twin, HSGE War-Room, ORACLE, 9:09 Director', () => {
  const twin = new DigitalTwinController();
  twin.setAgentCount(200);
  const simSummary = twin.runSimulation();
  assert.ok(simSummary.virtualAgentCount >= 200);
  assert.equal(simSummary.emptyPodRate, 0);

  const warRoom = new HsgeWarRoomController('ATX');
  const updatedWeights = warRoom.updateWeights({ weightSemantic: 0.35 });
  assert.equal(updatedWeights.weightSemantic, 0.35);
  const telemetry = warRoom.getHypergraphTelemetry();
  assert.ok(telemetry.p99SolveLatencyMs < telemetry.targetSlaMs);
  assert.equal(telemetry.emptyPodRate, 0.0);

  const oracle = new OracleConsoleController();
  const validRes = oracle.submitPrompt('Show active pods and vote distribution in ATX', 'FOUNDER_SOVEREIGN');
  assert.equal(validRes.isAllowed, true);
  assert.ok(validRes.translatedSql.startsWith('SELECT'));

  const blockedRes = oracle.submitPrompt('Select * from billing.invoices', 'FOUNDER_SOVEREIGN');
  assert.equal(blockedRes.isAllowed, false);
  assert.match(blockedRes.explanation, /BLOCKED/i);

  const director = new ShowdownDirectorController('ATX');
  const balance = director.evaluatePromptBalance(0.52);
  assert.ok(balance >= 0.0 && balance <= 1.0);
  director.openShowdownVoting();
  assert.equal(director.getState().status, 'VOTING_OPEN');
  director.closeShowdownVoting();
  assert.equal(director.getState().status, 'CLOSED');
});

test('10.3 Command Center Modules 5 to 8: City Ignition, Mirror Safety, Demand Radar, FinOps Ticker', () => {
  const ignition = new CityIgnitionController('ATX', 200);
  assert.equal(ignition.getState().isIgnited, false);
  ignition.registerArrivals(100);
  assert.equal(ignition.getState().isIgnited, true);

  const mirror = new MirrorSafetyController();
  const now = Date.now();
  const mockCandidates: HsgeCandidate[] = [
    {
      userId: 'usr_troll_1',
      cellIdR8: 'fh3:r8:1:1',
      q: 1,
      r: 1,
      metroCellR5: 'fh3:r5:1:1',
      regionalCellR4: 'fh3:r4:1:1',
      timezoneBelt: 'America/Chicago',
      requestedRing: 1,
      campusDomain: '',
      enqueuedAtUnixMs: now,
      trustAura: 20, // Low trust aura -> flagged
      recentAirtimeShare: 0.1,
      semanticEmbedding: Array(768).fill(0.99),
      valence: 0.1,
      arousal: 0.9,
      vulnerabilityDepth: 0.1,
      pragmaticTone: 1,
      roleArchetype: 1,
    },
    {
      userId: 'usr_good_1',
      cellIdR8: 'fh3:r8:2:2',
      q: 2,
      r: 2,
      metroCellR5: 'fh3:r5:1:1',
      regionalCellR4: 'fh3:r4:1:1',
      timezoneBelt: 'America/Chicago',
      requestedRing: 1,
      campusDomain: '',
      enqueuedAtUnixMs: now,
      trustAura: 85, // High trust aura -> authentic
      recentAirtimeShare: 0.1,
      semanticEmbedding: Array(768).fill(0.1),
      valence: 0.7,
      arousal: 0.5,
      vulnerabilityDepth: 0.6,
      pragmaticTone: 1,
      roleArchetype: 2,
    },
  ];

  const cluster = mirror.analyzeCluster(mockCandidates);
  assert.equal(cluster.authentic.length, 1);
  assert.equal(cluster.authentic[0]?.userId, 'usr_good_1');
  assert.equal(cluster.mirrorQuarantined.length, 1);
  assert.equal(cluster.mirrorQuarantined[0]?.userId, 'usr_troll_1');

  const radar = new DemandGapRadarController();
  assert.equal(radar.getDemandGaps('ATX').length, 0); // Zero pre-seeded mock demand points!
  radar.recordDemandPoint({
    spatialCellId: 'fh3:r9:-4192:1438',
    centroidLat: 30.2849,
    centroidLng: -97.7341,
    activePodsCount: 14,
    nearbyPartnerVenues: 1,
    unmonetizedImpressions: 1200,
    suggestedCpaBidCents: 900,
  });
  const gaps = radar.getDemandGaps('ATX');
  assert.equal(gaps.length, 1);
  const gapCell = gaps.find(g => g.spatialCellId === 'fh3:r9:-4192:1438');
  assert.ok(gapCell);
  assert.ok(gapCell.suggestedCpaBidCents >= 300);

  const finops = new FinOpsTickerController('ATX');
  const initial = finops.getMetrics();
  assert.equal(initial.hourlyRevenueCents, 0); // Starts at $0.00 (Zero mock revenue!)
  assert.ok(initial.isProfitable);
  finops.recordPodCompletion(1500, 45, 5);
  const updated = finops.getMetrics();
  assert.ok(updated.hourlyRevenueCents > initial.hourlyRevenueCents);
  assert.ok(updated.hourlyNetMarginCents > initial.hourlyNetMarginCents);
});

test('10.4 Command Center Modules 9 to 13: Dunbar, SRE Chaos, OTA Theme, Legal Vault, Merkle Verifier', () => {
  const dunbar = new DunbarScienceController();
  assert.equal(dunbar.validateDunbarCap(15, 150), true);
  assert.equal(dunbar.validateDunbarCap(16, 150), false);
  assert.equal(dunbar.validateDunbarCap(15, 151), false);

  const sre = new SreChaosController();
  const ksList = sre.getKillSwitches();
  assert.ok(ksList.length >= 3);
  const triggered = sre.activateKillSwitch('ks_global_ws', 'staff_sre_01');
  assert.equal(triggered.isTriggered, true);
  const restored = sre.deactivateKillSwitch('ks_global_ws');
  assert.equal(restored.isTriggered, false);

  const ota = new RemoteThemeOtaController();
  assert.equal(ota.getConfig().defaultTheme, 'night');
  const patched = ota.updateOtaConfig({ defaultTheme: 'day', forcedOtaUpdate: true });
  assert.equal(patched.defaultTheme, 'day');
  assert.equal(patched.forcedOtaUpdate, true);

  const legal = new LegalVaultController();
  const receipt = legal.executeCryptoShred('usr_victim_01', 'US_CCPA');
  assert.ok(receipt.receiptId.startsWith('shred_'));
  assert.equal(receipt.zeroGpsAttestation, true);
  assert.ok(receipt.keysShredded.includes('user_master_dek'));

  const merkle = new MerkleAuditVerifierController();
  const genesisHash = computeMerkleAuditHash({
    sequence: 1,
    timestampUnixMs: 1700000000000,
    actorStaffId: 'SYSTEM',
    staffRole: 'FOUNDER_SOVEREIGN',
    actionCode: 'GENESIS_INIT',
    targetScope: 'global',
    cosignerStaffId: 'SYSTEM',
    payloadSha256: '0'.repeat(64),
    prevHash: '0'.repeat(64),
  });
  const record0: MerkleAuditRecord = {
    sequence: 1,
    prevHash: '0'.repeat(64),
    actionCode: 'GENESIS_INIT',
    actorStaffId: 'SYSTEM',
    staffRole: 'FOUNDER_SOVEREIGN',
    targetScope: 'global',
    cosignerStaffId: 'SYSTEM',
    payloadSha256: '0'.repeat(64),
    timestampUnixMs: 1700000000000,
    entryHash: genesisHash,
  };
  const hash1 = computeMerkleAuditHash({
    sequence: 2,
    timestampUnixMs: 1700000001000,
    actorStaffId: 'staff_01',
    staffRole: 'SRE_OPS',
    actionCode: 'ACTIVATE_KILLSWITCH',
    targetScope: 'global',
    cosignerStaffId: 'staff_02',
    payloadSha256: 'a'.repeat(64),
    prevHash: genesisHash,
  });
  const record1: MerkleAuditRecord = {
    sequence: 2,
    prevHash: genesisHash,
    actionCode: 'ACTIVATE_KILLSWITCH',
    actorStaffId: 'staff_01',
    staffRole: 'SRE_OPS',
    targetScope: 'global',
    cosignerStaffId: 'staff_02',
    payloadSha256: 'a'.repeat(64),
    timestampUnixMs: 1700000001000,
    entryHash: hash1,
  };

  const validReport = merkle.verifyAuditChain([record0, record1]);
  assert.equal(validReport.isValid, true);
  assert.equal(validReport.tamperingDetectedAtSequence, null);

  const tamperedRecord1 = { ...record1, actionCode: 'TAMPERED_ACTION' };
  const invalidReport = merkle.verifyAuditChain([record0, tamperedRecord1]);
  assert.equal(invalidReport.isValid, false);
  assert.equal(invalidReport.tamperingDetectedAtSequence, 2);
});

test('10.5 Command Center live HTTP server: full interactive E2E workflow across all 13 modules & Two-Key Nuclear', async () => {
  const { server } = createOverwatchServer('night', { disablePostgres: true });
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
    // 1. Health & HTML Console
    const healthRes = await fetch(`${baseUrl}/healthz`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { status: string; surface: string };
    assert.equal(healthJson.status, 'ok');
    assert.equal(healthJson.surface, 'overwatch');

    const rootHtml = await (await fetch(`${baseUrl}/`)).text();
    assert.ok(rootHtml.includes('FLARE SOVEREIGN OVERWATCH'));
    assert.ok(rootHtml.includes('window.__OVERWATCH_STATE__'));

    // 2. Theme, Metro, Navigation & Ctrl+K Palette Command
    const themeToggle = await postJson('/api/theme/toggle');
    assert.equal(themeToggle.status, 200);
    assert.equal(themeToggle.data['theme'], 'day');
    await postJson('/api/theme/set', { mode: 'night' });

    const metroRes = await postJson('/api/metro', { metro: 'TOR' });
    assert.equal(metroRes.status, 200);
    assert.equal(metroRes.data['activeMetro'], 'TOR');

    const navRes = await postJson('/api/navigate', { moduleId: 'hsge-war-room' });
    assert.equal(navRes.status, 200);
    assert.equal(navRes.data['activeModule'], 'hsge-war-room');

    const cmdRes = await postJson('/api/command/execute', { actionId: 'nav.oracle-console' });
    assert.equal(cmdRes.status, 200);

    // 3. Two-Key Nuclear Protocol: Propose -> Self-Cosign Blocked (403) -> Switch to SRE -> Peer Cosign (200)
    const propRes = await postJson('/api/nuclear/propose', {
      actionCode: 'TRIP_GLOBAL_KILL_SWITCH',
      targetScope: 'global',
    });
    assert.equal(propRes.status, 200);
    const dirObj = propRes.data['directive'] as { directiveId: string };
    assert.ok(dirObj.directiveId);

    const selfCosign = await postJson('/api/nuclear/cosign', { directiveId: dirObj.directiveId });
    assert.equal(selfCosign.status, 403);
    assert.match(String(selfCosign.data['error']), /Self-cosigning is strictly forbidden/i);

    await postJson('/api/staff/switch', { preset: 'SRE' });
    const peerCosign = await postJson('/api/nuclear/cosign', { directiveId: dirObj.directiveId });
    assert.equal(peerCosign.status, 200);
    await postJson('/api/staff/switch', { preset: 'FOUNDER' });

    // 4. Modules 1 to 13 Live Interactive Endpoints
    const simRes = await postJson('/api/twin/simulate', { agentCount: 300 });
    assert.equal(simRes.status, 200);
    assert.equal(simRes.data['emptyPodRate'], 0);

    const weightsRes = await postJson('/api/hsge/weights', { weightSemantic: 0.42, weightSpatial: 0.22 });
    assert.equal(weightsRes.status, 200);
    assert.equal(weightsRes.data['weightSemantic'], 0.42);

    const oracleOk = await postJson('/api/oracle/query', { prompt: 'Show showdown votes by district' });
    assert.equal(oracleOk.status, 200);
    assert.equal(oracleOk.data['isAllowed'], true);

    const oracleBlocked = await postJson('/api/oracle/query', { prompt: 'SELECT * FROM billing.invoices' });
    assert.equal(oracleBlocked.status, 200);
    assert.equal(oracleBlocked.data['isAllowed'], false);

    const sdRes = await postJson('/api/showdown/configure', {
      prompt: 'Quiet Bookstore vs Rooftop Brass Band',
      choiceA: 'Bookstore',
      choiceB: 'Rooftop Band',
      status: 'VOTING_OPEN',
    });
    assert.equal(sdRes.status, 200);
    assert.equal(sdRes.data['status'], 'VOTING_OPEN');

    const ignWarm = await postJson('/api/ignition/arrivals', { count: 200 });
    assert.equal(ignWarm.status, 200);
    assert.equal(ignWarm.data['isIgnited'], false); // 0 + 200 < 250 threshold (zero pre-seeded fake users!)

    const ignRes = await postJson('/api/ignition/arrivals', { count: 60 });
    assert.equal(ignRes.status, 200);
    assert.equal(ignRes.data['isIgnited'], true); // 200 + 60 = 260 >= 250 threshold!

    const sweepRes = await postJson('/api/mirror/sweep', { botCount: 4, authenticCount: 4 });
    assert.equal(sweepRes.status, 200);
    assert.equal((sweepRes.data['quarantinedIds'] as string[]).length, 4);

    const gapRes = await postJson('/api/demand/record', {
      spatialCellId: 'fh3:r9:-4190:1439',
      activePodsCount: 18,
    });
    assert.equal(gapRes.status, 200);

    const finopsRes = await postJson('/api/finops/record-pod', {
      revenueCents: 1850,
      durationMinutes: 45,
      memberCount: 5,
    });
    assert.equal(finopsRes.status, 200);
    assert.equal(finopsRes.data['isProfitable'], true);

    const dunbarOk = await postJson('/api/dunbar/validate', { innerCount: 12, outerCount: 90 });
    assert.equal(dunbarOk.status, 200);
    assert.equal(dunbarOk.data['isValid'], true);

    const dunbarFail = await postJson('/api/dunbar/validate', { innerCount: 18, outerCount: 90 });
    assert.equal(dunbarFail.status, 200);
    assert.equal(dunbarFail.data['isValid'], false);

    const ksTrip = await postJson('/api/sre/killswitch', { id: 'ks_global_ws', activate: true });
    assert.equal(ksTrip.status, 200);
    assert.equal(ksTrip.data['isTriggered'], true);
    const ksRestore = await postJson('/api/sre/killswitch', { id: 'ks_global_ws', activate: false });
    assert.equal(ksRestore.status, 200);
    assert.equal(ksRestore.data['isTriggered'], false);

    const otaRes = await postJson('/api/ota/update', { defaultTheme: 'day', banner: 'Toronto 9:09 Live!' });
    assert.equal(otaRes.status, 200);
    assert.equal(otaRes.data['defaultTheme'], 'day');

    const shredRes = await postJson('/api/legal/shred', {
      userId: 'usr_pipeda_test_01',
      jurisdiction: 'CA_PIPEDA',
    });
    assert.equal(shredRes.status, 200);
    assert.equal(shredRes.data['zeroGpsAttestation'], true);

    // Module 13: Merkle Verify -> Tamper -> Detect -> Reset
    const verifyClean = await postJson('/api/merkle/verify');
    assert.equal(verifyClean.status, 200);
    assert.equal(verifyClean.data['isValid'], true);

    const tamperRes = await postJson('/api/merkle/tamper', { sequence: 2 });
    assert.equal(tamperRes.status, 200);
    assert.equal(tamperRes.data['isValid'], false);
    assert.equal(tamperRes.data['tamperingDetectedAtSequence'], 2);

    const resetRes = await postJson('/api/merkle/reset');
    assert.equal(resetRes.status, 200);
    assert.equal(resetRes.data['isValid'], true);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
