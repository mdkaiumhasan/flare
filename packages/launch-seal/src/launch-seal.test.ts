import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TsunamiLoadSimulator,
  ChaosRecoverySimulator,
  PenetrationAuditor,
} from './index.js';

test('12.2 Phase 12: REAL 50,000-User 9:09 Tsunami Spike, Binary Heartbeat & Collision Benchmark', () => {
  const simulator = new TsunamiLoadSimulator();
  const report = simulator.runTsunamiSimulation({
    participantCount: 50000,
    targetSplitRatio: 0.48,
    seed: 909,
  });

  assert.equal(report.totalParticipants, 50000);
  assert.equal(report.successfulVotes, 50000);
  assert.equal(report.failedVotes, 0);

  // Gate 12 SLA 1: Collision wave p99 latency < 2.5s (2500ms) & 0% empty pods
  assert.ok(
    report.voteLatencyPercentiles.p99Ms < 2500,
    `p99 latency ${report.voteLatencyPercentiles.p99Ms}ms exceeded 2500ms`,
  );
  assert.equal(report.collisionEmptyPodRate, 0);
  assert.equal(report.passesCollisionLatencySla, true);

  // Gate 12 SLA 2: Quorum Heartbeat binary codec p99 < 40ms
  assert.ok(
    report.hapticLatencyPercentiles.p99Ms < 40,
    `p99 haptic latency ${report.hapticLatencyPercentiles.p99Ms}ms exceeded 40ms`,
  );
  assert.equal(report.passesHapticSyncSla, true);

  // Gate 12 SLA 3: Global Error Rate < 0.01% (0.0001)
  assert.ok(report.errorRate < 0.0001, `Error rate ${report.errorRate} exceeded 0.01%`);
  assert.equal(report.passesErrorRateSla, true);

  // Gate 12 SLA 4: Beta-Binomial Golden Split Convergence & District JSD computed
  assert.equal(report.passesGoldenSplitConvergence, true);
  assert.ok(report.finalOptionAShare >= 0.45 && report.finalOptionAShare <= 0.51);
  assert.ok(report.finalOptionBShare >= 0.49 && report.finalOptionBShare <= 0.55);
  assert.ok(report.districtJsdDivergence >= 0 && report.districtJsdDivergence <= 1);
});

test('12.2 Phase 12: REAL Stateful 12-Shard Chaos Pod-Kill, Valkey Failover & NATS Dedup Suite', () => {
  const chaos = new ChaosRecoverySimulator();
  const report = chaos.runFullChaosSuite();

  assert.equal(report.totalScenariosExecuted, 4);
  assert.equal(report.allScenariosSelfHealed, true);
  assert.equal(report.zeroDataLossVerified, true);
  assert.equal(report.totalSessionsPreserved, 25000);

  for (const s of report.scenarios) {
    assert.equal(s.selfHealed, true);
    assert.equal(s.stateCorrupted, false);
    assert.equal(s.sessionLossCount, 0);
    assert.equal(s.messageLossCount, 0);
    assert.equal(s.duplicateDeliveries, 0);
  }
});

test('12.2 Phase 12: LIVE-SERVER Red-Team Security Pentest & Cross-Platform <3s Pod Collision', async () => {
  const auditor = new PenetrationAuditor();
  const report = await auditor.runFullPenetrationAudit();

  assert.equal(report.totalVectorsTested, 6);
  assert.equal(report.totalVectorsBlocked, 6);
  assert.equal(report.isPlatformSealed, true);

  for (const check of report.results) {
    assert.equal(check.status, 'SEALED', `Vector ${check.vectorName} failed with status ${check.observedHttpStatus}`);
    assert.equal(check.wasBlocked, true);
  }

  // Gate 11 + Gate 12 Cross-Platform Web <-> Mobile <3s Pod Collision & App Clip Proof
  assert.ok(report.crossPlatformProof.collisionLatencyMs < 3000);
  assert.equal(report.crossPlatformProof.sameHexCellMatched, true);
  assert.equal(report.crossPlatformProof.binaryHeartbeatVerified, true);
  assert.equal(report.crossPlatformProof.mutualDoubleBlindSpark, true);
  assert.equal(report.crossPlatformProof.appClipSingleUseVerified, true);
});
