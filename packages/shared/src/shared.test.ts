import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GENESIS_AUDIT_HASH,
  computeBlindPairToken,
  computeMerkleAuditHash,
  computeScarcityResonateWeight,
  computeUpdatedTrustAura,
  deriveEpochSlot,
  fuzzCoordinates,
  haversineDistanceMeters,
  hexCellBoundaryVertices,
  hexCellToCenterLatLng,
  hexKRing,
  issueAttestationChallenge,
  latLngToHexCell,
  openConstellationEnvelope,
  parseHexCellId,
  sealConstellationEnvelope,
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
