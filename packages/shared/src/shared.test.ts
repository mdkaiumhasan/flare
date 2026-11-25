import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { OrbitTier, PragmaticTone, SocialRoleArchetype, SpatialRing } from '@flare/proto';
import {
  GENESIS_AUDIT_HASH,
  computeBlindPairToken,
  computeCausalIrlUpliftCate,
  computeCoxSilenceHazard,
  computeMerkleAuditHash,
  computeScarcityResonateWeight,
  computeUpdatedTrustAura,
  defaultHsgeOmegaWeights,
  deriveEpochSlot,
  evaluatePodHypergraph,
  fuzzCoordinates,
  haversineDistanceMeters,
  hexCellBoundaryVertices,
  hexCellToCenterLatLng,
  hexKRing,
  issueAttestationChallenge,
  latLngToHexCell,
  openConstellationEnvelope,
  parseHexCellId,
  predictHawkesReceptivity,
  runMonteCarloCitySimulation,
  sanitizeHsgeOmegaWeights,
  scoreGoldenSplitPrompt,
  sealConstellationEnvelope,
  selectElasticLiquidityPool,
  solveOptimalHypergraphPod,
  validateNorthAmericanCampusEmail,
  verifyAttestationChallenge,
  verifyKeystrokeKinematics,
  verifyMerkleAuditChain,
} from './index.js';

const MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

// Cross-language Golden Test Vectors (must match Go corecrypto_test.go bit-for-bit)
const GOLDEN_AUSTIN_CELL_R9 = 'fh3:r9:-4191:1437';
const GOLDEN_BLIND_HMAC = '03720f0b1e8bfc4350a1a036c155090b0be0565e06bd3221fb049bf62f73ca07';
const GOLDEN_MERKLE_R1_HASH = '6a0ca3858e9c3bd7710a056703bd9bae7c7ced5d43a273d2137544063ffed062';

test('hex spatial grid matches cross-language golden cell ID, inverse center, and 6 vertices', () => {
  const austin = latLngToHexCell(30.2672, -97.7431, 9);
  assert.equal(austin.cellId, GOLDEN_AUSTIN_CELL_R9);

  const parsed = parseHexCellId(austin.cellId);
  assert.deepEqual(parsed, austin);

  const center = hexCellToCenterLatLng(austin);
  const centerErrorMeters = haversineDistanceMeters(30.2672, -97.7431, center.lat, center.lng);
  assert.ok(centerErrorMeters < 2000, `Expected inverse center within 2km, got ${centerErrorMeters}m`);

  const vertices = hexCellBoundaryVertices(austin);
  assert.equal(vertices.length, 6);

  assert.equal(hexKRing(austin, 1).length, 7);
  assert.equal(hexKRing(austin, 2).length, 19);

  const fuzzed = fuzzCoordinates(30.2672, -97.7431, 450);
  const dist = haversineDistanceMeters(30.2672, -97.7431, fuzzed.fuzzedLat, fuzzed.fuzzedLng);
  assert.ok(dist <= 460, `Expected jitter <= 460m, got ${dist}m`);
});

test('blind pair HMAC matches cross-language golden digest and envelope encryption authenticates AAD', () => {
  assert.equal(deriveEpochSlot(1_764_100_000_000, 900), 1960111);

  const t1 = computeBlindPairToken(MASTER_KEY, 492001, 'usr_alice', 'usr_bob', 'fh3:r8:-3005:719', 'COFFEE_90M');
  const t2 = computeBlindPairToken(MASTER_KEY, 492001, 'usr_bob', 'usr_alice', 'fh3:r8:-3005:719', 'COFFEE_90M');
  assert.equal(t1, t2);
  assert.equal(t1, GOLDEN_BLIND_HMAC);
  assert.throws(() =>
    computeBlindPairToken(MASTER_KEY, 492001, 'usr|alice', 'usr_bob', 'fh3:r8:-3005:719', 'COFFEE_90M'),
  );

  const secretPayload = JSON.stringify({ weather: 'Rain 52F', track: 'White Ferrari' });
  const env = sealConstellationEnvelope(MASTER_KEY, secretPayload, 'pod_atx_991');
  const opened = openConstellationEnvelope(MASTER_KEY, env, 'pod_atx_991');
  assert.equal(opened, secretPayload);

  assert.throws(() => openConstellationEnvelope(MASTER_KEY, env, 'pod_wrong_aad'));
});

test('keystroke kinematics blocks paste and bots while attestation challenge enforces expiry', () => {
  const paste = verifyKeystrokeKinematics([
    { deltaMs: 100, charsInserted: 1 },
    { deltaMs: 30, charsInserted: 18 },
    { deltaMs: 90, charsInserted: 1 },
    { deltaMs: 110, charsInserted: 1 },
  ]);
  assert.equal(paste.isAuthenticHuman, false);
  assert.equal(paste.reason, 'CLIPBOARD_PASTE_DETECTED');

  const human = verifyKeystrokeKinematics([
    { deltaMs: 112, charsInserted: 1 },
    { deltaMs: 78, charsInserted: 1 },
    { deltaMs: 164, charsInserted: 1 },
    { deltaMs: 91, charsInserted: 1 },
    { deltaMs: 138, charsInserted: 1 },
  ]);
  assert.equal(human.isAuthenticHuman, true);

  const challenge = issueAttestationChallenge(MASTER_KEY, 'usr_1', 1_700_000_000_000);
  assert.equal(verifyAttestationChallenge(MASTER_KEY, challenge, 'usr_1', 15000, 1_700_000_005_000), true);
  assert.equal(verifyAttestationChallenge(MASTER_KEY, challenge, 'usr_1', 15000, 1_700_000_020_000), false);
});

test('scarcity game theory matches golden vector and quarantines low trust aura', () => {
  assert.equal(computeScarcityResonateWeight(30, 7), 1.0);
  assert.equal(computeScarcityResonateWeight(100, 100), 0.0824);

  const aura = computeUpdatedTrustAura({
    currentAura: 38,
    mutualResonatesEarned: 0,
    participatedInQuorumLock: false,
    verifiedIrlShowUp: false,
    toxicityFlagsTriggered: 1,
    irlNoShowFlake: false,
  });
  assert.equal(aura.nextAura, 20);
  assert.equal(aura.routeToMirrorQuarantine, true);
});

test('merkle audit chain matches golden hash and detects tampering', () => {
  const r1Base = {
    sequence: 1,
    timestampUnixMs: 1764100000000,
    actorStaffId: 'stf_founder_1',
    staffRole: 'FOUNDER_SOVEREIGN',
    actionCode: 'UNLOCK_METRO_AUSTIN',
    targetScope: 'metro:us-atx',
    cosignerStaffId: 'stf_sre_lead_2',
    payloadSha256: 'aaaa1111',
    prevHash: GENESIS_AUDIT_HASH,
  };
  const r1 = { ...r1Base, entryHash: computeMerkleAuditHash(r1Base) };
  assert.equal(r1.entryHash, GOLDEN_MERKLE_R1_HASH);
  assert.throws(() => computeMerkleAuditHash({ ...r1Base, targetScope: 'metro:us-atx|injected' }));
  assert.deepEqual(verifyMerkleAuditChain([r1]), { valid: true, tamperedIndex: -1 });
  assert.deepEqual(
    verifyMerkleAuditChain([{ ...r1, targetScope: 'metro:us-nyc' }]),
    { valid: false, tamperedIndex: 0 },
  );

  assert.deepEqual(validateNorthAmericanCampusEmail('maya@utexas.edu'), {
    eligible: true,
    campusDomain: 'utexas.edu',
  });
  assert.deepEqual(validateNorthAmericanCampusEmail('liam@mail.utoronto.ca'), {
    eligible: true,
    campusDomain: 'utoronto.ca',
  });
  assert.deepEqual(validateNorthAmericanCampusEmail('fake@gmail.com'), {
    eligible: false,
    campusDomain: null,
  });
});

test('Gate 05 HSGE-OMEGA: <40ms Hypergraph Solver, Cox Survival, Hawkes/CATE/GoldenSplit, and 10,000-Agent City Twin (0% empty pods & 100% troll isolation)', () => {
  // 1. Hawkes Self-Exciting Receptivity + CATE + Golden-Split
  const baseLambda = predictHawkesReceptivity(21, []);
  const excitedLambda = predictHawkesReceptivity(21, [{ alpha: 0.42, betaPerSec: 1 / 2700, ageSec: 30 }]);
  assert.ok(excitedLambda > baseLambda);

  const cateInner = computeCausalIrlUpliftCate({
    orbitTier: OrbitTier.ORBIT_TIER_INNER_ORBIT,
    mutualResonates: 3,
    travelMinutes: 8,
    venueDiscountPct: 15,
    userTrustAura: 88,
  });
  const cateFlaky = computeCausalIrlUpliftCate({
    orbitTier: OrbitTier.ORBIT_TIER_SPARK_PENDING,
    mutualResonates: 0,
    travelMinutes: 45,
    venueDiscountPct: 0,
    userTrustAura: 40,
  });
  assert.ok(cateInner > cateFlaky + 0.35);

  assert.ok(scoreGoldenSplitPrompt(0.48, 0.3) > scoreGoldenSplitPrompt(0.92, 0.3));

  // 2. <40ms Simplicial Hypergraph Pod Solver with Spark Catalyst + Warm Listener selection
  const weights = defaultHsgeOmegaWeights('us-atx');
  const pool = Array.from({ length: 24 }, (_, idx) => ({
    userId: `usr_hg_${idx}`,
    cellIdR8: 'fh3:r8:-3005:719',
    q: -3005,
    r: 719,
    metroCellR5: 'fh3:r5:-262:90',
    regionalCellR4: 'fh3:r4:-131:45',
    timezoneBelt: 'NA_CENTRAL',
    requestedRing: SpatialRing.SPATIAL_RING_NEIGHBORHOOD,
    campusDomain: '',
    enqueuedAtUnixMs: 1_764_100_000_000,
    trustAura: 78,
    recentAirtimeShare: 0.2,
    semanticEmbedding: [0.8, 0.6, 0, 0, 0, 0, 0, 0],
    valence: 0.35,
    arousal: 0.2,
    vulnerabilityDepth: 0.4,
    pragmaticTone: PragmaticTone.PRAGMATIC_TONE_SINCERE,
    roleArchetype:
      idx === 4
        ? SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_SPARK_CATALYST
        : idx === 9
          ? SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_WARM_LISTENER
          : SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_BALANCED_PEER,
  }));

  const t0 = performance.now();
  const solved = solveOptimalHypergraphPod(pool[0]!, pool, weights, 5);
  const solveMs = performance.now() - t0;
  assert.ok(solved);
  assert.equal(solved.members.length, 5);
  assert.ok(solveMs < 40, `Expected <40ms Hypergraph solve SLA, got ${solveMs.toFixed(3)}ms`);
  assert.equal(solved.explainability.hasSparkCatalyst, true);
  assert.equal(solved.explainability.hasWarmListener, true);

  // 2b. Core 5 Blind-Swiper Penalty inside Hypergraph Evaluator
  const selectiveScore = evaluatePodHypergraph(solved.members, weights).totalChemistryScore;
  const blindSwipers = solved.members.map((m) => ({
    ...m,
    podsParticipated: 100,
    resonatesCast: 100,
  }));
  const blindEval = evaluatePodHypergraph(blindSwipers, weights);
  assert.equal(blindEval.scarcitySignalFactor, 0.0824);
  assert.ok(
    selectiveScore > blindEval.totalChemistryScore + 0.1,
    `Expected selective pod chemistry (${selectiveScore}) >> blind-swiper pod (${blindEval.totalChemistryScore})`,
  );

  // 2c. Inner-First Elastic Liquidity Ring: prefers NEIGHBORHOOD over TIMEZONE even when waitMs >= 2800ms!
  const distantPeer = {
    ...pool[0]!,
    userId: 'usr_distant_tz',
    cellIdR8: 'fh3:r8:-1200:950',
    metroCellR5: 'fh3:r5:-100:80',
  };
  const { matchedRing } = selectElasticLiquidityPool(
    pool[0]!,
    [...pool.slice(0, 5), distantPeer],
    1_764_100_002_800,
  );
  assert.equal(matchedRing, SpatialRing.SPATIAL_RING_NEIGHBORHOOD);

  // 2d. Weight Sanitizer repairs NaN / negative weights cleanly
  const repaired = sanitizeHsgeOmegaWeights({
    ...weights,
    weightSemantic: Number.NaN,
    weightAffective: -4,
    basePodTtlSeconds: -10,
  });
  assert.ok(repaired.weightSemantic > 0 && repaired.basePodTtlSeconds === 2700);

  // 3. Cox Proportional-Hazards Silence-Death Autopilot
  const highSilenceHazard = computeCoxSilenceHazard({
    silenceSeconds: 26,
    activeSpeakerCount: 0,
    elapsedPodSeconds: 90,
    airtimeShares: [0.75, 0.1, 0.05, 0.05, 0.05],
    hasSparkCatalyst: false,
  });
  const healthyFlowHazard = computeCoxSilenceHazard({
    silenceSeconds: 1.5,
    activeSpeakerCount: 3,
    elapsedPodSeconds: 400,
    airtimeShares: [0.22, 0.2, 0.2, 0.19, 0.19],
    hasSparkCatalyst: true,
  });
  assert.ok(highSilenceHazard >= 0.7);
  assert.ok(healthyFlowHazard < 0.25);

  // 4. Live 10,000-Agent Monte-Carlo City Digital Twin Execution
  const sim = runMonteCarloCitySimulation('sim_gate05_10k', 10_000, weights, 20261126);
  assert.equal(sim.virtualAgentCount, 10_000);
  assert.equal(sim.emptyPodRate, 0);
  assert.equal(sim.mirrorPodIsolationRate, 1);
  assert.ok(sim.p99MatchLatencyMs < 2500);
  assert.equal(sim.approvedForProduction, true);
});
