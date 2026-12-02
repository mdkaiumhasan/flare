import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { OrbitTier, PragmaticTone, SocialRoleArchetype, SpatialRing } from '@flare/proto';
import {
  DisjointLinUcbBandit,
  GENESIS_AUDIT_HASH,
  circadianFourierBaseline,
  computeBlindPairToken,
  computeCampfireSeatPosition,
  computeCausalIrlUpliftCate,
  computeCoxSilenceHazard,
  computeMerkleAuditHash,
  computeScarcityResonateWeight,
  computeUpdatedTrustAura,
  decodeClientHapticBinaryFrame,
  decodeServerHapticBroadcastFrame,
  defaultHsgeOmegaWeights,
  deriveEpochSlot,
  encodeClientHapticBinaryFrame,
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
  partitionSpectralRaidCluster,
  predictHawkesReceptivity,
  runMonteCarloCitySimulation,
  sanitizeHsgeOmegaWeights,
  scoreGoldenSplitPrompt,
  sealConstellationEnvelope,
  selectElasticLiquidityPool,
  selectOptimalMidFlightCatalyst,
  selectIsochroneSafeHavenMidpoint,
  DEFAULT_NORTH_AMERICA_SAFE_HAVENS,
  isSafeHavenOpenAtHour,
  solveOptimalHypergraphPod,
  validateNorthAmericanCampusEmail,
  verifyAttestationChallenge,
  verifyKeystrokeKinematics,
  verifyMerkleAuditChain,
  deriveGlitchEpochSlot,
  computeGlitchCell,
  computeGlitchBeaconToken,
  evaluateGlitchCrossings,
  normalizeIsrc,
  evaluateSoundtrackSync,
  findSoundtrackClusters,
  calculateNextShowdownTime,
  computeGoldenSplitBalance,
  computeJensenShannonDivergence,
  sealConstellationMemory,
  openConstellationMemory,
  computeCampusUnlockStatus,
  createEphemeralPodPass,
  verifyPodPassRedemption,
  getFeatureGates,
  isFeatureUnlocked,
  evaluateSubscriptionStatus,
  getVaultLimit,
  validateCpaBid,
  validateDualAttestation,
  computeCheckinHmac,
  calculateBudgetPacing,
  calculatePodUnitEconomics,
  estimateFlarePlusProRata,
  estimatePodComputeCost,
  aggregateMetroFinOps,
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
    currentAura: 30,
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

  // 4. Live 10,000-Agent Monte-Carlo City Digital Twin Execution (incl. LLM-paraphrased Spectral Raids!)
  const sim = runMonteCarloCitySimulation('sim_gate05_10k', 10_000, weights, 20261126);
  assert.equal(sim.virtualAgentCount, 10_000);
  assert.equal(sim.emptyPodRate, 0);
  assert.equal(sim.mirrorPodIsolationRate, 1);
  assert.ok(sim.catalystCoverageRate >= 0.85, `Expected >=85% catalyst coverage, got ${sim.catalystCoverageRate}`);
  assert.ok(sim.p99MatchLatencyMs < 2500);
  assert.equal(sim.approvedForProduction, true);
});

test('Frontier HSGE-OMEGA v2.0 Proofs: Fourier+Orbit Hawkes, Empathic Dyad, Music Sync, Anti-Outcast Floor, Asymmetric CATE, Bayesian JSD Golden-Split, Paraphrased Spectral Raid & 6D LinUCB', () => {
  const weights = defaultHsgeOmegaWeights('us-atx');

  // 1. Continuous 2-Harmonic Fourier Circadian Baseline peaks around 21:09 (9:09 PM) >> 04:30 AM trough + Orbit Cross-Excitation
  assert.ok(circadianFourierBaseline(21.15) > circadianFourierBaseline(4.5) + 0.22);
  const selfOnly = predictHawkesReceptivity(21, []);
  const orbitExcited = predictHawkesReceptivity(21, [
    { alpha: 0.42, betaPerSec: 1 / 2700, ageSec: 15, orbitScale: 0.55 },
  ]);
  assert.ok(orbitExcited > selfOnly + 0.1);

  // 2. Empathic Dyad Synergy (VULNERABLE_VENT + WARM_LISTENER) >> Harsh Hype Clash, plus +-5s Music Sync Bonus
  const baseCand = {
    userId: 'u_vent',
    cellIdR8: 'fh3:r8:-3005:719',
    q: -3005,
    r: 719,
    metroCellR5: 'fh3:r5:-262:90',
    regionalCellR4: 'fh3:r4:-131:45',
    timezoneBelt: 'NA_CENTRAL',
    requestedRing: SpatialRing.SPATIAL_RING_NEIGHBORHOOD,
    campusDomain: '',
    enqueuedAtUnixMs: 1_764_100_000_000,
    trustAura: 82,
    recentAirtimeShare: 0.2,
    semanticEmbedding: [0.7, 0.71, 0, 0],
    valence: -0.45,
    arousal: -0.2,
    vulnerabilityDepth: 0.82,
    pragmaticTone: PragmaticTone.PRAGMATIC_TONE_VULNERABLE_VENT,
    roleArchetype: SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_BALANCED_PEER,
  };
  const listenerPeer = {
    ...baseCand,
    userId: 'u_listener',
    valence: 0.3,
    pragmaticTone: PragmaticTone.PRAGMATIC_TONE_SINCERE,
    roleArchetype: SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_WARM_LISTENER,
  };
  const hypePeer = {
    ...baseCand,
    userId: 'u_hype',
    valence: 0.85,
    arousal: 0.9,
    pragmaticTone: PragmaticTone.PRAGMATIC_TONE_HIGH_ENERGY_HYPE,
    roleArchetype: SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_SPARK_CATALYST,
  };
  const empathicEval = evaluatePodHypergraph([baseCand, listenerPeer], weights);
  const clashEval = evaluatePodHypergraph([baseCand, hypePeer], weights);
  assert.ok(
    empathicEval.affectiveComplement > clashEval.affectiveComplement + 0.45,
    `Expected empathic dyad (${empathicEval.affectiveComplement}) >> hype clash (${clashEval.affectiveComplement})`,
  );

  const musicSyncEval = evaluatePodHypergraph(
    [
      { ...listenerPeer, userId: 'm1', activeTrackIsrc: 'USUM71604759', activeTrackOffsetSec: 84 },
      { ...listenerPeer, userId: 'm2', activeTrackIsrc: 'USUM71604759', activeTrackOffsetSec: 87 },
    ],
    weights,
  );
  assert.ok(musicSyncEval.synchronicityBonus >= 0.08);

  // 3. Simplicial Min-Cut Anti-Outcast ("Zero-Fifth-Wheel") Guarantee
  const tightClique4 = [0, 1, 2, 3].map((i) => ({
    ...listenerPeer,
    userId: `clique_${i}`,
    semanticEmbedding: [0.95, 0.31, 0.02 * i, 0],
    roleArchetype:
      i === 0
        ? SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_SPARK_CATALYST
        : i === 1
          ? SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_WARM_LISTENER
          : SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_BALANCED_PEER,
  }));
  const awkwardOutcast = {
    ...hypePeer,
    userId: 'fifth_wheel_outcast',
    semanticEmbedding: [-0.95, -0.31, 0, 0],
    prosody: { pitchVariance: 0.95, speechRateWps: 6.2, vocalWarmth: 0.1, energyDb: -3 },
  };
  const harmoniousFifth = {
    ...listenerPeer,
    userId: 'harmonious_fifth',
    semanticEmbedding: [0.92, 0.38, 0.05, 0],
    prosody: { pitchVariance: 0.4, speechRateWps: 2.7, vocalWarmth: 0.85, energyDb: -16 },
  };
  const solvedAntiOutcast = solveOptimalHypergraphPod(
    tightClique4[0]!,
    [...tightClique4, awkwardOutcast, harmoniousFifth],
    weights,
    5,
  );
  assert.ok(solvedAntiOutcast);
  assert.equal(
    solvedAntiOutcast.members.some((m) => m.userId === 'fifth_wheel_outcast'),
    false,
    'Anti-outcast solver must reject the isolated 5th-wheel candidate!',
  );
  assert.ok(solvedAntiOutcast.explainability.minMemberInclusion > 0.65);

  // 4. Mid-Flight Centroid-Matched Catalyst Selection
  const chosenCat = selectOptimalMidFlightCatalyst(tightClique4, [
    { ...awkwardOutcast, userId: 'cat_incompatible', roleArchetype: SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_SPARK_CATALYST },
    { ...harmoniousFifth, userId: 'cat_compatible', roleArchetype: SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_SPARK_CATALYST },
  ]);
  assert.equal(chosenCat, 'cat_compatible');

  // 5. Doubly-Robust CATE Travel Asymmetry Penalty (12m/12m balanced midpoint >> 2m/36m lopsided midpoint!)
  const balancedMidpointCate = computeCausalIrlUpliftCate({
    orbitTier: OrbitTier.ORBIT_TIER_OUTER_ORBIT,
    mutualResonates: 2,
    travelMinutesA: 12,
    travelMinutesB: 12,
    venueDiscountPct: 15,
    userTrustAura: 80,
  });
  const lopsidedMidpointCate = computeCausalIrlUpliftCate({
    orbitTier: OrbitTier.ORBIT_TIER_OUTER_ORBIT,
    mutualResonates: 2,
    travelMinutesA: 2,
    travelMinutesB: 36,
    venueDiscountPct: 15,
    userTrustAura: 80,
  });
  assert.ok(balancedMidpointCate > lopsidedMidpointCate + 0.12);

  // 6. Empirical-Bayes Beta-Binomial + Cross-District JSD Golden-Split Scorer
  const provenDistrictSplit = scoreGoldenSplitPrompt(0.49, 0.35, {
    observedVotesA: 490,
    observedVotesB: 510,
    districtOptionARates: [0.68, 0.31, 0.64, 0.35],
  });
  const noisyTinySampleUniform = scoreGoldenSplitPrompt(0.49, 0.35, {
    observedVotesA: 1,
    observedVotesB: 1,
    districtOptionARates: [0.5, 0.5, 0.5, 0.5],
  });
  assert.ok(provenDistrictSplit > noisyTinySampleUniform + 0.08);

  // 7. Spectral Power-Iteration catches LLM-Paraphrased Coordinated Raid Swarm (cosine ~ 0.91) with 0% FP on humans
  const paraphrasedRaiders = [0, 1, 2, 3].map((i) => ({
    ...listenerPeer,
    userId: `llm_raider_${i}`,
    enqueuedAtUnixMs: 1_764_100_000_000 + i * 400,
    arousal: 0.22,
    semanticEmbedding: [0.96, 0.25 + i * 0.03, (i % 2) * 0.05, -0.04 * i],
  }));
  const organicHumans = [0, 1, 2, 3].map((i) => ({
    ...listenerPeer,
    userId: `organic_${i}`,
    enqueuedAtUnixMs: 1_764_100_000_000 + i * 2500,
    arousal: 0.1 + i * 0.22,
    semanticEmbedding: [i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0, i === 3 ? 1 : 0],
  }));
  const partitioned = partitionSpectralRaidCluster([...paraphrasedRaiders, ...organicHumans]);
  assert.equal(partitioned.mirrorQuarantined.length, 4);
  assert.equal(partitioned.authentic.length, 4);

  // 8. 6D Disjoint LinUCB Contextual Bandit learns distinct optimal arms for distinct city contexts
  const bandit = new DisjointLinUcbBandit(0.2);
  const silentCrisisCtx = {
    liquidityDensity: 0.3,
    eveningPeakFlag: 0,
    campusEduShare: 0.1,
    weatherFriction: 0.2,
    silenceHazardStress: 0.95,
  };
  const denseEveningCtx = {
    liquidityDensity: 0.95,
    eveningPeakFlag: 1,
    campusEduShare: 0.6,
    weatherFriction: 0.8,
    silenceHazardStress: 0.1,
  };
  for (let step = 0; step < 18; step += 1) {
    bandit.recordReward('HIGH_CATALYST_ENTROPY', silentCrisisCtx, 0.92);
    bandit.recordReward('DEEP_SEMANTIC_EMPATHY', silentCrisisCtx, 0.25);
    bandit.recordReward('DEEP_SEMANTIC_EMPATHY', denseEveningCtx, 0.94);
    bandit.recordReward('HIGH_CATALYST_ENTROPY', denseEveningCtx, 0.3);
  }
  assert.equal(bandit.recommend('us-atx', silentCrisisCtx).armId, 'HIGH_CATALYST_ENTROPY');
  assert.equal(bandit.recommend('us-atx', denseEveningCtx).armId, 'DEEP_SEMANTIC_EMPATHY');
});

test('Gate 06 Binary Quorum Heartbeat Wire Codec & Campfire Spatial Audio Seating', () => {
  const rawClient = encodeClientHapticBinaryFrame({
    podId: 'pod_atx_45m',
    normalizedPressure: 0.875,
    pulseBpm: 84,
    holdingForQuorum: true,
    clientSentUnixMs: 1_764_100_000_000,
  });
  // Exact 17 + 11 = 28 bytes zero-JSON binary payload
  assert.equal(rawClient.byteLength, 28);
  const decodedClient = decodeClientHapticBinaryFrame(rawClient);
  assert.equal(decodedClient.podId, 'pod_atx_45m');
  assert.equal(decodedClient.normalizedPressure, 0.875);
  assert.equal(decodedClient.pulseBpm, 84);
  assert.equal(decodedClient.holdingForQuorum, true);
  assert.equal(decodedClient.clientSentUnixMs, 1_764_100_000_000);

  // Construct canonical server FB v1 broadcast frame and verify exact decode
  const podBytes = Buffer.from('pod_1', 'utf8');
  const senderBytes = Buffer.from('usr_a', 'utf8');
  const srvBuf = Buffer.alloc(38 + podBytes.length + senderBytes.length);
  srvBuf[0] = 0x46; // 'F'
  srvBuf[1] = 0x42; // 'B'
  srvBuf[2] = 0x01;
  srvBuf[3] = 0x07; // holding + allHoldingSync + quorumJustLocked
  srvBuf.writeUInt16BE(9250, 4);
  srvBuf.writeUInt16BE(78, 6);
  srvBuf[8] = 5;
  srvBuf[9] = 5;
  srvBuf.writeUInt16BE(5020, 10);
  srvBuf.writeBigInt64BE(1764100000000n, 12);
  srvBuf.writeBigInt64BE(1764100000008n, 20);
  srvBuf.writeBigInt64BE(1764103600000n, 28);
  srvBuf[36] = podBytes.length;
  podBytes.copy(srvBuf, 37);
  srvBuf[37 + podBytes.length] = senderBytes.length;
  senderBytes.copy(srvBuf, 38 + podBytes.length);

  const decodedSrv = decodeServerHapticBroadcastFrame(srvBuf);
  assert.equal(decodedSrv.podId, 'pod_1');
  assert.equal(decodedSrv.senderUserId, 'usr_a');
  assert.equal(decodedSrv.normalizedPressure, 0.925);
  assert.equal(decodedSrv.quorumJustLocked, true);
  assert.equal(decodedSrv.continuousAllHoldMs, 5020);
  assert.equal(decodedSrv.serverRelayUnixMs - decodedSrv.clientSentUnixMs, 8);

  const leftSeat = computeCampfireSeatPosition(0, 5);
  const centerSeat = computeCampfireSeatPosition(2, 5);
  const rightSeat = computeCampfireSeatPosition(4, 5);
  assert.ok(leftSeat.stereoPan < -0.9);
  assert.equal(centerSeat.stereoPan, 0);
  assert.ok(rightSeat.stereoPan > 0.9);
});

test('Subatomic Audit: NaN spatial/kinematics guards, non-hex HMAC rejection, Canadian campus subdomains & multi-hex spectral raids', () => {
  assert.throws(() => latLngToHexCell(Number.NaN, -97.74, 8));
  assert.throws(() => fuzzCoordinates(Number.POSITIVE_INFINITY, -97.74, 250));
  assert.throws(() =>
    computeBlindPairToken('z'.repeat(64), 100, 'usr_a', 'usr_b', GOLDEN_AUSTIN_CELL_R9, 'cosmic-glitch'),
  );
  assert.throws(() => issueAttestationChallenge(MASTER_KEY, 'usr:colon', 1_764_100_000_000));

  const nanKin = verifyKeystrokeKinematics([
    { deltaMs: Number.NaN, charsInserted: 1 },
    { deltaMs: 90, charsInserted: 1 },
    { deltaMs: 120, charsInserted: 1 },
    { deltaMs: 80, charsInserted: 1 },
  ]);
  assert.equal(nanKin.isAuthenticHuman, false);

  // Valid Canadian faculty subdomain vs invalid empty-label domain smuggling
  assert.equal(validateNorthAmericanCampusEmail('student@mail.utoronto.ca').eligible, true);
  assert.equal(validateNorthAmericanCampusEmail('student@cs.utexas.edu').eligible, true);
  assert.equal(validateNorthAmericanCampusEmail('attacker@..edu').eligible, false);
  assert.equal(validateNorthAmericanCampusEmail('attacker@-bad.edu').eligible, false);

  // Merkle audit hash rejects pipe delimiter injection in payloadSha256 / prevHash
  assert.throws(() =>
    computeMerkleAuditHash({
      sequence: 1,
      timestampUnixMs: 1_764_100_000_000,
      actorStaffId: 'stf_1',
      staffRole: 'FOUNDER',
      actionCode: 'TEST',
      targetScope: 'global',
      cosignerStaffId: 'stf_2',
      payloadSha256: 'abc|injected',
      prevHash: GENESIS_AUDIT_HASH,
    }),
  );

  // Spectral Raid Detector catches raiders scattered across adjacent kRing(1) hexes (axial dist <= 2)
  const scatterRaiders = [0, 1, 2, 3].map((i) => ({
    userId: `scatter_raid_${i}`,
    cellIdR8: `fh3:r8:${-3005 + (i % 2)}:${719 + Math.floor(i / 2)}`,
    q: -3005 + (i % 2),
    r: 719 + Math.floor(i / 2),
    metroCellR5: 'fh3:r5:-262:90',
    regionalCellR4: 'fh3:r4:-131:45',
    timezoneBelt: 'NA_CENTRAL',
    requestedRing: SpatialRing.SPATIAL_RING_NEIGHBORHOOD,
    campusDomain: '',
    enqueuedAtUnixMs: 1_764_100_000_000 + i * 300,
    trustAura: 62,
    recentAirtimeShare: 0.2,
    semanticEmbedding: [0.97, 0.24, 0, 0],
    valence: 0.1,
    arousal: 0.22,
    vulnerabilityDepth: 0.2,
    pragmaticTone: PragmaticTone.PRAGMATIC_TONE_SINCERE,
    roleArchetype: SocialRoleArchetype.SOCIAL_ROLE_ARCHETYPE_BALANCED_PEER,
  }));
  const partScatter = partitionSpectralRaidCluster(scatterRaiders);
  assert.equal(partScatter.mirrorQuarantined.length, 4);
});

test('Phase 07: Safe-Haven Isochrone Fair Midpoints, Anti-Triangulation Shield, and Operating Hours', () => {
  // 1. Curated North American Safe-Haven Catalog contains Austin, Toronto, NYC, Vancouver, LA, Montreal
  assert.ok(DEFAULT_NORTH_AMERICA_SAFE_HAVENS.length >= 10);
  const metros = new Set(DEFAULT_NORTH_AMERICA_SAFE_HAVENS.map((v) => v.metroCode));
  assert.ok(metros.has('us-atx'));
  assert.ok(metros.has('ca-tor'));
  assert.ok(metros.has('us-nyc'));
  assert.ok(metros.has('ca-van'));
  assert.ok(metros.has('us-lax'));
  assert.ok(metros.has('ca-mtl'));

  // 2. Operating Hours Validator (24h vs standard cafe)
  const epoch24h = DEFAULT_NORTH_AMERICA_SAFE_HAVENS.find((v) => v.venueId === 'shv_atx_epoch_northloop')!;
  assert.equal(epoch24h.is24Hours, true);
  assert.equal(isSafeHavenOpenAtHour(epoch24h, 3), true);
  assert.equal(isSafeHavenOpenAtHour(epoch24h, 15), true);

  const daytimeCafe = DEFAULT_NORTH_AMERICA_SAFE_HAVENS.find((v) => v.venueId === 'shv_atx_medici_guadalupe')!;
  assert.equal(isSafeHavenOpenAtHour(daytimeCafe, 14), true);
  assert.equal(isSafeHavenOpenAtHour(daytimeCafe, 4), false);

  // 3. Isochrone Fair Midpoint Solver & Anti-Triangulation Guarantee
  const solved = selectIsochroneSafeHavenMidpoint({
    userALat: 30.2672,
    userALng: -97.7431, // Downtown Austin
    userBLat: 30.2849,
    userBLng: -97.7341, // UT Austin edge
    orbitTier: OrbitTier.ORBIT_TIER_INNER_ORBIT,
    mutualResonates: 4,
    minTrustAura: 85,
    localHour24: 14,
    adverseWeatherSeverity: 0,
  });

  assert.ok(solved);
  assert.ok(solved.venue);
  assert.equal(solved.venue.metroCode, 'us-atx');
  assert.ok(solved.causalIrlUpliftCate > 0);
  assert.ok(solved.travelAsymmetryMinutes >= 0);

  // Anti-triangulation guarantee: offerForUserA does not expose User B's travel minutes
  assert.ok(typeof solved.offerForUserA.estimatedTravelMinutes === 'number');
  assert.ok(typeof solved.offerForUserB.estimatedTravelMinutes === 'number');
  assert.equal('estimatedTravelMinutesB' in (solved.offerForUserA as any), false);
  assert.equal('userBLat' in (solved.offerForUserA as any), false);

  // 4. Closed hours filter (4 AM for standard venue returns only 24h venues)
  const lateNightSolved = selectIsochroneSafeHavenMidpoint({
    userALat: 30.2672,
    userALng: -97.7431,
    userBLat: 30.2849,
    userBLng: -97.7341,
    orbitTier: OrbitTier.ORBIT_TIER_INNER_ORBIT,
    mutualResonates: 4,
    minTrustAura: 85,
    localHour24: 4, // 4 AM: only 24-hour venue open
  });
  assert.ok(lateNightSolved);
  assert.equal(lateNightSolved.venue.is24Hours, true);
});

test('Phase 08: Cosmic Glitch (<15ft micro-hex path crossing detector)', () => {
  const epochSlot = deriveGlitchEpochSlot(1700000000000);
  assert.ok(epochSlot > 0);

  // Micro-hex resolution 10 (~4.5m)
  const cellAustin1 = computeGlitchCell(30.267200, -97.743100);
  const cellAustinClose = computeGlitchCell(30.267205, -97.743103); // within 1 meter
  const cellAustinFar = computeGlitchCell(30.284900, -97.734100); // 2km away

  assert.equal(cellAustin1.resolution, 10);
  assert.equal(cellAustin1.cellId, cellAustinClose.cellId);
  assert.notEqual(cellAustin1.cellId, cellAustinFar.cellId);

  // HMAC blind token generation
  const tokenA = computeGlitchBeaconToken(MASTER_KEY, epochSlot, cellAustin1.cellId);
  const tokenB = computeGlitchBeaconToken(MASTER_KEY, epochSlot, cellAustinClose.cellId);
  const tokenFar = computeGlitchBeaconToken(MASTER_KEY, epochSlot, cellAustinFar.cellId);

  assert.equal(tokenA, tokenB);
  assert.notEqual(tokenA, tokenFar);

  // Trajectory invariance & Crossing detector
  const records = [
    { userId: 'user_alpha', glitchToken: tokenA, cellId: cellAustin1.cellId, epochSlot, recordedAtUnixMs: 1700000000000 },
    { userId: 'user_bravo', glitchToken: tokenB, cellId: cellAustinClose.cellId, epochSlot, recordedAtUnixMs: 1700000060000 },
    { userId: 'user_charlie', glitchToken: tokenFar, cellId: cellAustinFar.cellId, epochSlot, recordedAtUnixMs: 1700000070000 },
  ];

  const matches = evaluateGlitchCrossings(records);
  assert.equal(matches.length, 1);
  const m0 = matches[0];
  assert.ok(m0);
  assert.equal(m0.userAId, 'user_alpha');
  assert.equal(m0.userBId, 'user_bravo');
  assert.equal(m0.timeDeltaMs, 60000);
});

test('Phase 08: Soundtrack Synchronicity (±5s playback alignment & pods)', () => {
  const isrc = 'USAT29900010';
  assert.equal(normalizeIsrc(' us-at2-9900010 '), isrc);

  // Exact sync within ±5s
  const syncMatch = evaluateSoundtrackSync(
    { isrc, offsetSec: 42.0 },
    { isrc, offsetSec: 45.5 },
  );
  assert.equal(syncMatch.isSynced, true);
  assert.equal(syncMatch.offsetDiffSec, 3.5);

  // Out of sync (> 5s delta)
  const unsyncedMatch = evaluateSoundtrackSync(
    { isrc, offsetSec: 42.0 },
    { isrc, offsetSec: 50.0 },
  );
  assert.equal(unsyncedMatch.isSynced, false);
  assert.equal(unsyncedMatch.offsetDiffSec, 8.0);

  // Music pod clustering
  const listeners = [
    { userId: 'u1', isrc, offsetSec: 10, reportedAtUnixMs: 1000 },
    { userId: 'u2', isrc, offsetSec: 13, reportedAtUnixMs: 1000 },
    { userId: 'u3', isrc, offsetSec: 75, reportedAtUnixMs: 1000 },
    { userId: 'u4', isrc: 'GBAYE0601477', offsetSec: 12, reportedAtUnixMs: 1000 },
  ];
  const clusters = findSoundtrackClusters(listeners);
  assert.equal(clusters.length, 1);
  const c0 = clusters[0];
  assert.ok(c0);
  assert.equal(c0.isrc, isrc);
  assert.deepEqual(c0.userIds, ['u1', 'u2']);
});

test('Phase 08: 9:09 PM City Showdown & Beta-Binomial Golden-Split Optimizer', () => {
  // Showdown scheduler
  const schedule = calculateNextShowdownTime(-6); // US Central Time (UTC-6)
  assert.ok(schedule.scheduledAtUnixMs > 0);
  assert.ok(schedule.closesAtUnixMs > schedule.scheduledAtUnixMs);

  // Empirical-Bayes Beta-Binomial Golden Split (close to 48%/52% zone)
  const balanced = computeGoldenSplitBalance(480, 520);
  assert.equal(balanced.isGoldenSplit, true);
  assert.ok(balanced.goldenBalanceScore >= 0.9);

  // Unbalanced showdown (e.g. 900 vs 100)
  const landslide = computeGoldenSplitBalance(900, 100);
  assert.equal(landslide.isGoldenSplit, false);
  assert.ok(landslide.goldenBalanceScore < 0.5);

  // Jensen-Shannon Divergence
  const distP = [0.5, 0.5];
  const distQ = [0.5, 0.5];
  assert.equal(computeJensenShannonDivergence(distP, distQ), 0);

  const divergent = computeJensenShannonDivergence([0.9, 0.1], [0.1, 0.9]);
  assert.ok(divergent > 0.5);
});

test('Phase 08: Private Constellation Memory Vault (AES-256-GCM & Crypto-Shredding)', () => {
  const userSalt = 'user_salt_987654321_alpha';
  const memoryPayload = {
    memoryId: 'mem_12345',
    userAId: 'user_alpha',
    userBId: 'user_bravo',
    memoryKind: 'cosmic_glitch' as const,
    venueName: 'Epoch Coffee - North Loop',
    spatialCellId: 'fh3:r10:123:456',
    reflectionsText: 'Late night serendipity under the neon flare',
    recordedAtUnixMs: 1700000000000,
  };

  // Seal envelope
  const sealed = sealConstellationMemory(MASTER_KEY, userSalt, memoryPayload);
  assert.ok(sealed.encryptedPayloadB64);
  assert.ok(sealed.ivHex);
  assert.ok(sealed.authTagHex);

  // Open envelope with matching keys
  const opened = openConstellationMemory(MASTER_KEY, userSalt, sealed);
  assert.equal(opened.memoryId, memoryPayload.memoryId);
  assert.equal(opened.reflectionsText, memoryPayload.reflectionsText);

  // Instant crypto-shredding verification: shredded salt permanently prevents decryption
  assert.throws(() => {
    openConstellationMemory(MASTER_KEY, 'shredded_salt_zeroed', sealed);
  });
});

test('Phase 08: Campus/City Waitlist Unlock Race & 60-Second Ephemeral Pod Pass', () => {
  // Campus unlock ratio
  const lockedCampus = computeCampusUnlockStatus('utexas.edu', 250, 500);
  assert.equal(lockedCampus.isUnlocked, false);
  assert.equal(lockedCampus.unlockRatio, 0.5);

  const unlockedCampus = computeCampusUnlockStatus('utexas.edu', 520, 500);
  assert.equal(unlockedCampus.isUnlocked, true);
  assert.equal(unlockedCampus.unlockRatio, 1.0);

  // 60-Second Ephemeral Pod Pass creation
  const nowMs = 1700000000000;
  const pass = createEphemeralPodPass('user_issuer', 'pod_omega_77', 60000, nowMs);
  assert.ok(pass.passToken.startsWith('flare_pass_'));
  assert.equal(pass.expiresAtUnixMs, nowMs + 60000);

  // Valid redemption
  const validCheck = verifyPodPassRedemption(pass.passToken, pass.passTokenHash, pass.expiresAtUnixMs, false, nowMs + 10000);
  assert.equal(validCheck.isValid, true);

  // Expired redemption (> 60s)
  const expiredCheck = verifyPodPassRedemption(pass.passToken, pass.passTokenHash, pass.expiresAtUnixMs, false, nowMs + 65000);
  assert.equal(expiredCheck.isValid, false);
  assert.match(expiredCheck.reason!, /expired/i);

  // Double redemption check
  const alreadyRedeemed = verifyPodPassRedemption(pass.passToken, pass.passTokenHash, pass.expiresAtUnixMs, true, nowMs + 10000);
  assert.equal(alreadyRedeemed.isValid, false);
  assert.match(alreadyRedeemed.reason!, /already been redeemed/i);

  // Invalid token check
  const badToken = verifyPodPassRedemption('flare_pass_wrong', pass.passTokenHash, pass.expiresAtUnixMs, false, nowMs + 10000);
  assert.equal(badToken.isValid, false);
  assert.match(badToken.reason!, /invalid/i);
});

test('Phase 09: FLARE+ Subscriptions, Feature Gates & Vault Limits', () => {
  const freeGates = getFeatureGates('FREE');
  assert.equal(freeGates.globalTeleport, false);
  assert.equal(freeGates.rewind24h, false);
  assert.equal(freeGates.customAccents, false);
  assert.equal(getVaultLimit('FREE'), 25);

  const plusGates = getFeatureGates('PLUS');
  assert.equal(plusGates.globalTeleport, true);
  assert.equal(plusGates.rewind24h, true);
  assert.equal(plusGates.customAccents, true);
  assert.equal(getVaultLimit('PLUS'), 100);

  assert.equal(isFeatureUnlocked('FREE', 'globalTeleport'), false);
  assert.equal(isFeatureUnlocked('PLUS', 'globalTeleport'), true);

  const nowMs = 1700000000000;
  // Active PLUS subscription
  const activePlus = evaluateSubscriptionStatus('PLUS', true, nowMs + 86400000, nowMs);
  assert.equal(activePlus.tier, 'PLUS');
  assert.equal(activePlus.isActive, true);
  assert.equal(activePlus.features.globalTeleport, true);

  // Expired PLUS subscription degrades to FREE
  const expiredPlus = evaluateSubscriptionStatus('PLUS', true, nowMs - 1000, nowMs);
  assert.equal(expiredPlus.tier, 'FREE');
  assert.equal(expiredPlus.isActive, false);
  assert.equal(expiredPlus.features.globalTeleport, false);

  // Cancelled/inactive PLUS subscription degrades to FREE
  const inactivePlus = evaluateSubscriptionStatus('PLUS', false, nowMs + 86400000, nowMs);
  assert.equal(inactivePlus.tier, 'FREE');
  assert.equal(inactivePlus.isActive, false);
});

test('Phase 09: Dynamic CPA Bidding ($3-$10) & Dual-Attestation Anti-Fraud', () => {
  const today = '2026-11-26';
  // Valid bid within range and budget
  const validBid = validateCpaBid({
    venueId: 'v_1',
    bidCents: 500,
    dailyBudgetCents: 10000,
    dailySpentCents: 2000,
    budgetResetDate: today,
  }, today);
  assert.equal(validBid.isValid, true);
  assert.equal(validBid.effectiveBidCents, 500);
  assert.equal(validBid.remainingBudgetCents, 7500);

  // Below minimum (< 300 cents)
  const lowBid = validateCpaBid({
    venueId: 'v_1',
    bidCents: 250,
    dailyBudgetCents: 10000,
    dailySpentCents: 0,
    budgetResetDate: today,
  }, today);
  assert.equal(lowBid.isValid, false);
  assert.match(lowBid.reason!, /below minimum/i);

  // Above maximum (> 1000 cents)
  const highBid = validateCpaBid({
    venueId: 'v_1',
    bidCents: 1200,
    dailyBudgetCents: 10000,
    dailySpentCents: 0,
    budgetResetDate: today,
  }, today);
  assert.equal(highBid.isValid, false);
  assert.match(highBid.reason!, /above maximum/i);

  // Insufficient budget
  const overBudget = validateCpaBid({
    venueId: 'v_1',
    bidCents: 500,
    dailyBudgetCents: 10000,
    dailySpentCents: 9800,
    budgetResetDate: today,
  }, today);
  assert.equal(overBudget.isValid, false);
  assert.match(overBudget.reason!, /insufficient daily budget/i);

  // Dual-attestation anti-fraud
  const secret = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';
  const nowMs = 1700000000000;
  // Valid dual attestation within 60s
  const validAttest = validateDualAttestation({
    checkinId: 'chk_101',
    venueId: 'v_1',
    userId: 'u_1',
    userAttestedAtUnixMs: nowMs,
    venueAttestedAtUnixMs: nowMs + 2000, // 2s delta
    checkinMethod: 'QR',
    secretHex: secret,
  });
  assert.equal(validAttest.isDualAttested, true);
  assert.equal(validAttest.fraudFlags.length, 0);

  // Too fast (< 500ms automation trap)
  const fastAttest = validateDualAttestation({
    checkinId: 'chk_102',
    venueId: 'v_1',
    userId: 'u_1',
    userAttestedAtUnixMs: nowMs,
    venueAttestedAtUnixMs: nowMs + 100, // 100ms delta
    checkinMethod: 'NFC',
    secretHex: secret,
  });
  assert.equal(fastAttest.isDualAttested, false);
  assert.ok(fastAttest.fraudFlags.includes('SUSPICIOUSLY_FAST_ATTESTATION'));

  // Too slow (> 60s window expired)
  const slowAttest = validateDualAttestation({
    checkinId: 'chk_103',
    venueId: 'v_1',
    userId: 'u_1',
    userAttestedAtUnixMs: nowMs,
    venueAttestedAtUnixMs: nowMs + 65000, // 65s delta
    checkinMethod: 'QR',
    secretHex: secret,
  });
  assert.equal(slowAttest.isDualAttested, false);
  assert.ok(slowAttest.fraudFlags.includes('ATTESTATION_TIME_GAP_EXCEEDED'));

  // HMAC generation check
  const hmac = computeCheckinHmac(secret, 'chk_101', 'v_1', 'u_1', nowMs);
  assert.equal(typeof hmac, 'string');
  assert.equal(hmac.length, 64);

  // Budget pacing
  const pacingFast = calculateBudgetPacing(10000, 8000, 6); // spent 80% by hour 6 (should be 25%)
  assert.ok(pacingFast.pacingRatio > 1.5);
  assert.equal(pacingFast.suggestedBidCents, 300); // Throttles bid to min

  const pacingSlow = calculateBudgetPacing(10000, 1000, 12); // spent 10% by hour 12 (should be 50%)
  assert.ok(pacingSlow.pacingRatio < 0.5);
  assert.equal(pacingSlow.suggestedBidCents, 1000); // Accelerates bid to max
});

test('Phase 09: Per-Pod Unit Economics & Metro FinOps Ledger', () => {
  const revenue = {
    cpaCheckinRevenueCents: 500, // $5 from 1 venue checkin
    flarePlusProRataCents: estimateFlarePlusProRata(2, 4), // 2 PLUS users in pod, 4 pods/day
    sponsoredShowdownCents: 50,
  };
  const costs = estimatePodComputeCost(45, 5); // 45m pod, 5 members
  assert.ok(costs.computeCostCents > 0);
  assert.ok(costs.livekitSfuCostCents > 0);
  assert.ok(costs.aiInferenceCostCents > 0);

  const podEcon = calculatePodUnitEconomics('pod_901', 'ATX', revenue, costs);
  assert.equal(podEcon.podId, 'pod_901');
  assert.equal(podEcon.metroCode, 'ATX');
  assert.ok(podEcon.totalRevenueCents > 0);
  assert.ok(podEcon.totalCostCents > 0);
  assert.equal(podEcon.netMarginCents, podEcon.totalRevenueCents - podEcon.totalCostCents);
  assert.equal(podEcon.isMarginPositive, podEcon.netMarginCents > 0);

  // Metro FinOps aggregation
  const pod2Costs = estimatePodComputeCost(45, 5);
  const pod2Revenue = { cpaCheckinRevenueCents: 0, flarePlusProRataCents: 0, sponsoredShowdownCents: 0 };
  const pod2Econ = calculatePodUnitEconomics('pod_902', 'ATX', pod2Revenue, pod2Costs);

  const metroSummary = aggregateMetroFinOps('ATX', [podEcon, pod2Econ]);
  assert.equal(metroSummary.metroCode, 'ATX');
  assert.equal(metroSummary.podCount, 2);
  assert.equal(metroSummary.totalRevenueCents, podEcon.totalRevenueCents);
  assert.equal(metroSummary.totalCostCents, podEcon.totalCostCents + pod2Econ.totalCostCents);
  assert.equal(metroSummary.netMarginCents, metroSummary.totalRevenueCents - metroSummary.totalCostCents);
});


