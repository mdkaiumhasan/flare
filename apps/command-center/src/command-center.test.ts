import assert from 'node:assert/strict';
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
  const gaps = radar.getDemandGaps('ATX');
  assert.ok(gaps.length >= 2);
  const gapCell = gaps.find(g => g.spatialCellId === 'fh3:r9:-4192:1438');
  assert.ok(gapCell);
  assert.ok(gapCell.suggestedCpaBidCents >= 300);

  const finops = new FinOpsTickerController('ATX');
  const initial = finops.getMetrics();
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
