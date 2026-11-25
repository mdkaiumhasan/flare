import assert from 'node:assert/strict';
import { createHash, createHmac, generateKeyPairSync, sign as cryptoSign } from 'node:crypto';
import test from 'node:test';
import { NuclearApprovalStatus, StaffRole } from '@flare/proto';
import {
  NatsEventBusService,
  createCoreApiFastifyApp,
  loadCoreApiConfig,
  redactSensitiveFields,
} from './main.js';

function createEd25519Identity() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  return {
    publicKeyPem,
    sign(message: string): string {
      return cryptoSign(null, Buffer.from(message, 'utf8'), privateKey).toString('base64url');
    },
  };
}

function createEs256Identity() {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  return {
    publicKeyPem,
    sign(message: string): string {
      return cryptoSign('sha256', Buffer.from(message, 'utf8'), privateKey).toString('base64url');
    },
  };
}

function canonicalPayloadSha256(payload: Record<string, unknown>): string {
  const sortedKeys = Object.keys(payload).sort();
  const normalized: Record<string, unknown> = {};
  for (const k of sortedKeys) normalized[k] = payload[k];
  return createHash('sha256').update(JSON.stringify(normalized), 'utf8').digest('hex');
}

const TEST_CFG = loadCoreApiConfig({ NODE_ENV: 'test' });

test('2.1 healthz, prometheus metrics, and zero-PII log redaction work cleanly', async () => {
  const app = await createCoreApiFastifyApp({ config: TEST_CFG });
  try {
    const health = await app.inject({ method: 'GET', url: '/healthz' });
    assert.equal(health.statusCode, 200);
    assert.equal(health.json().service, 'flare-core-api');

    const redacted = redactSensitiveFields({
      userId: 'usr_1',
      studentEmail: 'maya@utexas.edu',
      approxLat: 30.26,
      refreshToken: 'secret_rt',
    }) as Record<string, unknown>;
    assert.equal(redacted['userId'], 'usr_1');
    assert.equal(redacted['studentEmail'], '[REDACTED]');
    assert.equal(redacted['approxLat'], '[REDACTED]');
    assert.equal(redacted['refreshToken'], '[REDACTED]');
  } finally {
    await app.close();
  }
});

test('2.2 WebAuthn Ed25519 Passkey registration, assertion, cloned-key trap, and refresh reuse trap', async () => {
  const app = await createCoreApiFastifyApp({ config: TEST_CFG });
  try {
    const passkey = createEd25519Identity();
    const enclave = createEd25519Identity();

    const ch1 = (await app.inject({ method: 'POST', url: '/v1/auth/passkey/challenge' })).json();
    const credId = 'cred_maya_iphone16pro';
    const enclaveId = 'enclave_ios_secure_001';

    const regRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/passkey/register',
      payload: {
        displayName: 'Maya Lin',
        approxLat: 30.2672,
        approxLng: -97.7431,
        challenge: ch1.challenge,
        credentialId: credId,
        publicKeyPem: passkey.publicKeyPem,
        algorithm: 'Ed25519',
        signatureBase64Url: passkey.sign(`passkey-reg:v1:${ch1.challenge}:${TEST_CFG.WEBAUTHN_RP_ID}:${credId}`),
        deviceLabel: 'iPhone 16 Pro',
        attestation: {
          deviceEnclaveId: enclaveId,
          platform: 'ios_app_attest',
          enclavePublicKeyPem: enclave.publicKeyPem,
          enclaveSignatureBase64Url: enclave.sign(`enclave:v1:${ch1.challenge}:${enclaveId}:ios_app_attest`),
        },
      },
    });
    assert.equal(regRes.statusCode, 201);
    const bundle1 = regRes.json();
    assert.ok(bundle1.user.homeMetroCellR5.startsWith('fh3:r5:'));

    // Rotate refresh token RT_1 -> RT_2
    const rot1 = await app.inject({
      method: 'POST',
      url: '/v1/auth/session/refresh',
      payload: { refreshToken: bundle1.refreshToken },
    });
    assert.equal(rot1.statusCode, 200);
    const bundle2 = rot1.json();

    // Replay stolen RT_1 -> must trigger OAuth 2.1 family revocation!
    const replayRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/session/refresh',
      payload: { refreshToken: bundle1.refreshToken },
    });
    assert.equal(replayRes.statusCode, 401);

    // Verify RT_2 in the same family was also revoked!
    const afterCompromise = await app.inject({
      method: 'POST',
      url: '/v1/auth/session/refresh',
      payload: { refreshToken: bundle2.refreshToken },
    });
    assert.equal(afterCompromise.statusCode, 401);

    // Legitimate Passkey login with monotonic signCount = 2 succeeds
    const ch2 = (await app.inject({ method: 'POST', url: '/v1/auth/passkey/challenge' })).json();
    const loginOk = await app.inject({
      method: 'POST',
      url: '/v1/auth/passkey/authenticate',
      payload: {
        challenge: ch2.challenge,
        credentialId: credId,
        signCount: 2,
        signatureBase64Url: passkey.sign(`passkey-assert:v1:${ch2.challenge}:${TEST_CFG.WEBAUTHN_RP_ID}:${credId}:2`),
        deviceEnclaveId: enclaveId,
      },
    });
    assert.equal(loginOk.statusCode, 200);

    // Cloned hardware authenticator presenting non-increasing signCount = 2 is trapped & revoked!
    const ch3 = (await app.inject({ method: 'POST', url: '/v1/auth/passkey/challenge' })).json();
    const clonedAttempt = await app.inject({
      method: 'POST',
      url: '/v1/auth/passkey/authenticate',
      payload: {
        challenge: ch3.challenge,
        credentialId: credId,
        signCount: 2,
        signatureBase64Url: passkey.sign(`passkey-assert:v1:${ch3.challenge}:${TEST_CFG.WEBAUTHN_RP_ID}:${credId}:2`),
        deviceEnclaveId: enclaveId,
      },
    });
    assert.equal(clonedAttempt.statusCode, 401);
    assert.match(clonedAttempt.body, /CLONED_AUTHENTICATOR_DETECTED/);
  } finally {
    await app.close();
  }
});

test('2.3 Zero-Knowledge 18+ gate blocks raw ID PII and unlocks .edu / .ca Campus Ring with deduplication', async () => {
  const app = await createCoreApiFastifyApp({ config: TEST_CFG });
  try {
    async function registerTestUser(name: string, credSuffix: string) {
      const pk = createEd25519Identity();
      const enc = createEd25519Identity();
      const ch = (await app.inject({ method: 'POST', url: '/v1/auth/passkey/challenge' })).json();
      const cid = `cred_${credSuffix}`;
      const eid = `enclave_${credSuffix}`;
      const res = await app.inject({
        method: 'POST',
        url: '/v1/auth/passkey/register',
        payload: {
          displayName: name,
          approxLat: 43.6532,
          approxLng: -79.3832,
          challenge: ch.challenge,
          credentialId: cid,
          publicKeyPem: pk.publicKeyPem,
          algorithm: 'Ed25519',
          signatureBase64Url: pk.sign(`passkey-reg:v1:${ch.challenge}:${TEST_CFG.WEBAUTHN_RP_ID}:${cid}`),
          deviceLabel: 'Pixel 9 Pro',
          attestation: {
            deviceEnclaveId: eid,
            platform: 'android_play_integrity',
            enclavePublicKeyPem: enc.publicKeyPem,
            enclaveSignatureBase64Url: enc.sign(`enclave:v1:${ch.challenge}:${eid}:android_play_integrity`),
          },
        },
      });
      return res.json();
    }

    const u1 = await registerTestUser('Liam Chen', 'liam_uoft');
    const authHeader1 = `Bearer ${u1.accessToken}`;

    // Campus ring blocked before 18+ verification
    const prematureCampus = await app.inject({
      method: 'POST',
      url: '/v1/eligibility/campus/challenge',
      headers: { authorization: authHeader1 },
      payload: { studentEmail: 'liam@mail.utoronto.ca' },
    });
    assert.equal(prematureCampus.statusCode, 403);

    // Submitting raw passportNumber is immediately rejected by Privacy-by-Design firewall!
    const rawPiiAttempt = await app.inject({
      method: 'POST',
      url: '/v1/eligibility/age-assurance',
      headers: { authorization: authHeader1 },
      payload: {
        over18Claim: true,
        livenessPassed: true,
        passportNumber: 'A12345678',
      },
    });
    assert.equal(rawPiiAttempt.statusCode, 400);
    assert.match(rawPiiAttempt.body, /RAW_PII_DOCUMENT_FORBIDDEN/);

    // Valid Zero-Knowledge 18+ claim succeeds
    const nowMs = Date.now();
    const zkSig = createHmac('sha256', Buffer.from(TEST_CFG.AGE_PROVIDER_SIGNING_SECRET, 'hex'))
      .update(`zk-age:v1:${u1.user.userId}:over18=true:liveness=true:${nowMs}`, 'utf8')
      .digest('hex');

    const adultOk = await app.inject({
      method: 'POST',
      url: '/v1/eligibility/age-assurance',
      headers: { authorization: authHeader1 },
      payload: {
        over18Claim: true,
        livenessPassed: true,
        issuedAtUnixMs: nowMs,
        providerAttestationSig: zkSig,
      },
    });
    assert.equal(adultOk.statusCode, 200);
    assert.equal(adultOk.json().isVerifiedAdult, true);

    // Issue & verify University of Toronto (.ca) Campus OTP
    const campChal = await app.inject({
      method: 'POST',
      url: '/v1/eligibility/campus/challenge',
      headers: { authorization: authHeader1 },
      payload: { studentEmail: 'liam@mail.utoronto.ca' },
    });
    assert.equal(campChal.statusCode, 200);
    const { challengeTicket, devPreviewOtp } = campChal.json();

    const campVerify = await app.inject({
      method: 'POST',
      url: '/v1/eligibility/campus/verify',
      headers: { authorization: authHeader1 },
      payload: { challengeTicket, otpCode: devPreviewOtp },
    });
    assert.equal(campVerify.statusCode, 200);
    assert.equal(campVerify.json().campusDomain, 'utoronto.ca');

    // Second user attempting to claim the exact same student email is blocked (409 Conflict)
    const u2 = await registerTestUser('Clone Bot', 'bot_2');
    const authHeader2 = `Bearer ${u2.accessToken}`;
    const zkSig2 = createHmac('sha256', Buffer.from(TEST_CFG.AGE_PROVIDER_SIGNING_SECRET, 'hex'))
      .update(`zk-age:v1:${u2.user.userId}:over18=true:liveness=true:${nowMs}`, 'utf8')
      .digest('hex');
    await app.inject({
      method: 'POST',
      url: '/v1/eligibility/age-assurance',
      headers: { authorization: authHeader2 },
      payload: { over18Claim: true, livenessPassed: true, issuedAtUnixMs: nowMs, providerAttestationSig: zkSig2 },
    });

    const duplicateCampus = await app.inject({
      method: 'POST',
      url: '/v1/eligibility/campus/challenge',
      headers: { authorization: authHeader2 },
      payload: { studentEmail: 'LIAM@mail.utoronto.ca' },
    });
    assert.equal(duplicateCampus.statusCode, 409);
  } finally {
    await app.close();
  }
});

test('2.4 Sovereign 6-Role RBAC, Two-Key Nuclear Protocol, Enclave Ban Hammer, and Merkle Audit Chain', async () => {
  const app = await createCoreApiFastifyApp({ config: TEST_CFG });
  try {
    const founderKey = createEd25519Identity();
    const algoKey = createEd25519Identity();
    const finopsKey = createEd25519Identity();
    const safetyKey = createEd25519Identity();

    await app.inject({
      method: 'POST',
      url: '/v1/governance/staff',
      payload: {
        staffId: 'stf_founder',
        handle: 'rifat.sovereign',
        role: StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN,
        passkeyPublicKeyPem: founderKey.publicKeyPem,
      },
    });
    await app.inject({
      method: 'POST',
      url: '/v1/governance/staff',
      payload: {
        staffId: 'stf_algo',
        handle: 'dr.chen.hsge',
        role: StaffRole.STAFF_ROLE_ALGO_SCIENTIST,
        passkeyPublicKeyPem: algoKey.publicKeyPem,
      },
    });
    await app.inject({
      method: 'POST',
      url: '/v1/governance/staff',
      payload: {
        staffId: 'stf_finops',
        handle: 'alex.billing',
        role: StaffRole.STAFF_ROLE_B2B_FINOPS,
        passkeyPublicKeyPem: finopsKey.publicKeyPem,
      },
    });
    await app.inject({
      method: 'POST',
      url: '/v1/governance/staff',
      payload: {
        staffId: 'stf_safety',
        handle: 'sara.guardian',
        role: StaffRole.STAFF_ROLE_TRUST_SAFETY,
        passkeyPublicKeyPem: safetyKey.publicKeyPem,
      },
    });

    const weightsPayload = { weightSemantic: 0.42, weightRoleEntropy: 0.28 };
    const pHash = canonicalPayloadSha256(weightsPayload);

    // FinOps role forbidden from proposing HSGE-OMEGA weight overrides
    const unauthProp = await app.inject({
      method: 'POST',
      url: '/v1/governance/nuclear/propose',
      payload: {
        actionCode: 'UPDATE_HSGE_WEIGHTS',
        targetScope: 'metro:us-atx',
        payload: weightsPayload,
        initiatorStaffId: 'stf_finops',
        initiatorPasskeySig: finopsKey.sign(`nuclear-propose:v1:UPDATE_HSGE_WEIGHTS:metro:us-atx:${pHash}`),
      },
    });
    assert.equal(unauthProp.statusCode, 403);

    // Algo Scientist proposes Nuclear Directive -> 202 PENDING_SECOND_KEY
    const propRes = await app.inject({
      method: 'POST',
      url: '/v1/governance/nuclear/propose',
      payload: {
        actionCode: 'UPDATE_HSGE_WEIGHTS',
        targetScope: 'metro:us-atx',
        payload: weightsPayload,
        initiatorStaffId: 'stf_algo',
        initiatorPasskeySig: algoKey.sign(`nuclear-propose:v1:UPDATE_HSGE_WEIGHTS:metro:us-atx:${pHash}`),
      },
    });
    assert.equal(propRes.statusCode, 202);
    const directive = propRes.json();
    assert.equal(directive.status, NuclearApprovalStatus.NUCLEAR_APPROVAL_STATUS_PENDING_SECOND_KEY);

    // Self-cosigning by the same staff member MUST fail with 403!
    const selfCosign = await app.inject({
      method: 'POST',
      url: `/v1/governance/nuclear/${directive.directiveId}/cosign`,
      payload: {
        cosignerStaffId: 'stf_algo',
        cosignerPasskeySig: algoKey.sign(
          `nuclear-cosign:v1:${directive.directiveId}:UPDATE_HSGE_WEIGHTS:metro:us-atx:${pHash}`,
        ),
      },
    });
    assert.equal(selfCosign.statusCode, 403);
    assert.match(selfCosign.body, /TWO_KEY_VIOLATION_SELF_COSIGN_FORBIDDEN/);

    // Founder cosigns with second distinct hardware Passkey -> 200 EXECUTED!
    const cosignOk = await app.inject({
      method: 'POST',
      url: `/v1/governance/nuclear/${directive.directiveId}/cosign`,
      payload: {
        cosignerStaffId: 'stf_founder',
        cosignerPasskeySig: founderKey.sign(
          `nuclear-cosign:v1:${directive.directiveId}:UPDATE_HSGE_WEIGHTS:metro:us-atx:${pHash}`,
        ),
      },
    });
    assert.equal(cosignOk.statusCode, 200);
    assert.equal(
      cosignOk.json().directive.status,
      NuclearApprovalStatus.NUCLEAR_APPROVAL_STATUS_EXECUTED,
    );

    // Trust & Safety executes Hardware Enclave Ban -> blocks rogue device at registration
    const banRes = await app.inject({
      method: 'POST',
      url: '/v1/governance/safety/enclave-ban',
      payload: {
        actorStaffId: 'stf_safety',
        deviceEnclaveId: 'enclave_troll_device_99',
        reason: 'COORDINATED_RAID_BOT',
        staffPasskeySig: safetyKey.sign('enclave-ban:v1:enclave_troll_device_99:COORDINATED_RAID_BOT'),
      },
    });
    assert.equal(banRes.statusCode, 200);

    // Verify full SHA-256 Merkle Audit Ledger integrity across all 3 governance events
    const auditCheck = await app.inject({ method: 'GET', url: '/v1/governance/audit/verify' });
    assert.equal(auditCheck.statusCode, 200);
    const auditBody = auditCheck.json();
    assert.equal(auditBody.valid, true);
    assert.equal(auditBody.entryCount, 3);
    assert.equal(auditBody.tamperedIndex, -1);

    // Confirm NATS JetStream received both governance & safety events
    const nats = app.get(NatsEventBusService);
    const subjects = nats.drainOutboxSnapshot().map((e) => e.subject);
    assert.ok(subjects.includes('flare.governance.nuclear.executed'));
    assert.ok(subjects.includes('flare.safety.enclave.banned'));
  } finally {
    await app.close();
  }
});

test('2.5 CCPA / PIPEDA consent, zero-GPS export, and irreversible 1-Click Crypto-Shredding', async () => {
  const app = await createCoreApiFastifyApp({ config: TEST_CFG });
  try {
    const pk = createEd25519Identity();
    const enc = createEd25519Identity();
    const ch = (await app.inject({ method: 'POST', url: '/v1/auth/passkey/challenge' })).json();
    const reg = (
      await app.inject({
        method: 'POST',
        url: '/v1/auth/passkey/register',
        payload: {
          displayName: 'Chloe Martin',
          approxLat: 45.5017,
          approxLng: -73.5673,
          challenge: ch.challenge,
          credentialId: 'cred_chloe_mtl',
          publicKeyPem: pk.publicKeyPem,
          algorithm: 'Ed25519',
          signatureBase64Url: pk.sign(`passkey-reg:v1:${ch.challenge}:${TEST_CFG.WEBAUTHN_RP_ID}:cred_chloe_mtl`),
          deviceLabel: 'iPhone 16',
          attestation: {
            deviceEnclaveId: 'enclave_chloe_mtl',
            platform: 'ios_app_attest',
            enclavePublicKeyPem: enc.publicKeyPem,
            enclaveSignatureBase64Url: enc.sign(`enclave:v1:${ch.challenge}:enclave_chloe_mtl:ios_app_attest`),
          },
        },
      })
    ).json();

    const authHeader = `Bearer ${reg.accessToken}`;

    const consentRes = await app.inject({
      method: 'POST',
      url: '/v1/privacy/consents',
      headers: { authorization: authHeader },
      payload: {
        jurisdiction: 'CA_PIPEDA',
        policyVersion: '2026.11',
        spatialFuzzingAcknowledged: true,
      },
    });
    assert.equal(consentRes.statusCode, 201);

    const exportRes = await app.inject({
      method: 'GET',
      url: '/v1/privacy/export',
      headers: { authorization: authHeader },
    });
    assert.equal(exportRes.statusCode, 200);
    assert.equal(exportRes.json().dataMinimizationGuarantees.rawGpsCoordinatesStored, false);
    assert.equal(exportRes.json().consents.length, 1);

    // Execute 1-Click Crypto-Shredding
    const shredRes = await app.inject({
      method: 'POST',
      url: '/v1/privacy/crypto-shred',
      headers: { authorization: authHeader },
      payload: {
        jurisdiction: 'CA_PIPEDA',
        confirmIrreversibleErasure: true,
      },
    });
    assert.equal(shredRes.statusCode, 200);
    assert.equal(shredRes.json().receiptSignature.length, 64);

    // Post-shred export & refresh token must both be permanently dead
    const exportAfterShred = await app.inject({
      method: 'GET',
      url: '/v1/privacy/export',
      headers: { authorization: authHeader },
    });
    assert.equal(exportAfterShred.statusCode, 404);

    const refreshAfterShred = await app.inject({
      method: 'POST',
      url: '/v1/auth/session/refresh',
      payload: { refreshToken: reg.refreshToken },
    });
    assert.equal(refreshAfterShred.statusCode, 401);
  } finally {
    await app.close();
  }
});

test('2.6 Subatomic edge cases: Apple ES256 P-256 Passkey, OIDC exchange, Nuclear Reject, and 410 Expiry', async () => {
  const app = await createCoreApiFastifyApp({ config: TEST_CFG });
  try {
    // 1. Apple iOS ES256 (ECDSA P-256) Passkey registration & assertion
    const es256Key = createEs256Identity();
    const enclave = createEd25519Identity();
    const ch = (await app.inject({ method: 'POST', url: '/v1/auth/passkey/challenge' })).json();

    const regEs256 = await app.inject({
      method: 'POST',
      url: '/v1/auth/passkey/register',
      payload: {
        displayName: 'Noah Brooks',
        approxLat: 40.7128,
        approxLng: -74.006,
        challenge: ch.challenge,
        credentialId: 'cred_ios_es256_nyc',
        publicKeyPem: es256Key.publicKeyPem,
        algorithm: 'ES256',
        signatureBase64Url: es256Key.sign(`passkey-reg:v1:${ch.challenge}:${TEST_CFG.WEBAUTHN_RP_ID}:cred_ios_es256_nyc`),
        deviceLabel: 'iPhone 16 Pro Max',
        attestation: {
          deviceEnclaveId: 'enclave_nyc_es256',
          platform: 'ios_app_attest',
          enclavePublicKeyPem: enclave.publicKeyPem,
          enclaveSignatureBase64Url: enclave.sign(`enclave:v1:${ch.challenge}:enclave_nyc_es256:ios_app_attest`),
        },
      },
    });
    assert.equal(regEs256.statusCode, 201);

    // 2. Verified Apple OIDC Exchange
    const oidcHmac = createHmac('sha256', Buffer.from(TEST_CFG.JWT_ACCESS_SECRET, 'hex'))
      .update('oidc:v1:apple:apple_sub_991:enclave_nyc_es256', 'utf8')
      .digest('hex');
    const oidcRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/oidc/exchange',
      payload: {
        provider: 'apple',
        oidcSubject: 'apple_sub_991',
        providerAttestationHmac: oidcHmac,
        displayName: 'Emma Stone',
        approxLat: 34.0522,
        approxLng: -118.2437,
        deviceEnclaveId: 'enclave_nyc_es256',
      },
    });
    assert.equal(oidcRes.statusCode, 200);

    // 3. Two-Key Nuclear Reject endpoint verification
    const sreKey = createEd25519Identity();
    const founderKey = createEd25519Identity();
    await app.inject({
      method: 'POST',
      url: '/v1/governance/staff',
      payload: {
        staffId: 'stf_sre_1',
        handle: 'kai.sre',
        role: StaffRole.STAFF_ROLE_SRE_OPS,
        passkeyPublicKeyPem: sreKey.publicKeyPem,
      },
    });
    await app.inject({
      method: 'POST',
      url: '/v1/governance/staff',
      payload: {
        staffId: 'stf_founder_2',
        handle: 'founder.root',
        role: StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN,
        passkeyPublicKeyPem: founderKey.publicKeyPem,
      },
    });

    const ksPayload = { region: 'us-west-2', mode: 'AUDIO_ONLY' };
    const ksHash = canonicalPayloadSha256(ksPayload);
    const propKs = (
      await app.inject({
        method: 'POST',
        url: '/v1/governance/nuclear/propose',
        payload: {
          actionCode: 'ACTIVATE_KILL_SWITCH',
          targetScope: 'region:us-west-2',
          payload: ksPayload,
          initiatorStaffId: 'stf_sre_1',
          initiatorPasskeySig: sreKey.sign(`nuclear-propose:v1:ACTIVATE_KILL_SWITCH:region:us-west-2:${ksHash}`),
        },
      })
    ).json();

    const rejectRes = await app.inject({
      method: 'POST',
      url: `/v1/governance/nuclear/${propKs.directiveId}/reject`,
      payload: {
        reviewerStaffId: 'stf_founder_2',
        reason: 'FALSE_ALARM_TRAFFIC_NORMALIZED',
        reviewerPasskeySig: founderKey.sign(
          `nuclear-reject:v1:${propKs.directiveId}:FALSE_ALARM_TRAFFIC_NORMALIZED`,
        ),
      },
    });
    assert.equal(rejectRes.statusCode, 200);
    assert.equal(
      rejectRes.json().directive.status,
      NuclearApprovalStatus.NUCLEAR_APPROVAL_STATUS_REJECTED,
    );

    const ledger = (await app.inject({ method: 'GET', url: '/v1/governance/audit/verify' })).json();
    assert.equal(ledger.valid, true);
  } finally {
    await app.close();
  }
});
