import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GENESIS_AUDIT_HASH,
  computeBlindPairToken,
  computeMerkleAuditHash,
  computeScarcityResonateWeight,
  computeUpdatedTrustAura,
  fuzzCoordinates,
  haversineDistanceMeters,
  hexKRing,
  issueAttestationChallenge,
  latLngToHexCell,
  openConstellationEnvelope,
  sealConstellationEnvelope,
  validateNorthAmericanCampusEmail,
  verifyAttestationChallenge,
  verifyKeystrokeKinematics,
  verifyMerkleAuditChain,
} from './index.js';

const MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

test('hex spatial grid generates exact k-ring neighbor counts and bounded jitter', () => {
  const austin = latLngToHexCell(30.2672, -97.7431, 9);
  assert.equal(hexKRing(austin, 1).length, 7);
  assert.equal(hexKRing(austin, 2).length, 19);

  const fuzzed = fuzzCoordinates(30.2672, -97.7431, 450);
  const dist = haversineDistanceMeters(30.2672, -97.7431, fuzzed.fuzzedLat, fuzzed.fuzzedLng);
  assert.ok(dist <= 460, `Expected jitter <= 460m, got ${dist}m`);
});

test('blind pair HMAC is symmetric and envelope encryption authenticates pod AAD', () => {
  const t1 = computeBlindPairToken(MASTER_KEY, 492001, 'usr_alice', 'usr_bob', 'fh3:r8:-3005:719', 'COFFEE_90M');
  const t2 = computeBlindPairToken(MASTER_KEY, 492001, 'usr_bob', 'usr_alice', 'fh3:r8:-3005:719', 'COFFEE_90M');
  assert.equal(t1, t2);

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

test('scarcity game theory penalizes blind swipers and quarantines toxic aura', () => {
  assert.equal(computeScarcityResonateWeight(30, 7), 1.0);
  assert.ok(computeScarcityResonateWeight(100, 100) < 0.1);

  const aura = computeUpdatedTrustAura({
    currentAura: 38,
    mutualResonatesEarned: 0,
    participatedInQuorumLock: false,
    verifiedIrlShowUp: false,
    toxicityFlagsTriggered: 1,
    irlNoShowFlake: false,
  });
  assert.equal(aura.routeToMirrorQuarantine, true);
});

test('merkle audit chain detects tampering and validates US/Canadian campus emails', () => {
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
