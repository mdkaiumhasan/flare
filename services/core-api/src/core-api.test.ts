import assert from 'node:assert/strict';
import {
  createHash,
  createHmac,
  generateKeyPairSync,
  randomBytes,
  sign as cryptoSign,
} from 'node:crypto';
import test from 'node:test';
import { NuclearApprovalStatus, StaffRole } from '@flare/proto';
import { issueAttestationChallenge } from '@flare/shared';
import {
  GovernanceService,
  NatsEventBusService,
  canonicalJsonStringify,
  createCoreApiFastifyApp,
  loadCoreApiConfig,
  parseTraceparent,
  redactSensitiveFields,
  signStripeWebhookHeader,
  signVenueTerminalAttestation,
} from './main.js';

interface TestIdentity {
  readonly publicKeyPem: string;
  sign(message: string): string;
}

function createEd25519Identity(): TestIdentity {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  return {
    publicKeyPem,
    sign(message: string): string {
      return cryptoSign(null, Buffer.from(message, 'utf8'), privateKey).toString('base64url');
    },
  };
}

function createEs256Identity(): TestIdentity {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  return {
    publicKeyPem,
    sign(message: string): string {
      return cryptoSign('sha256', Buffer.from(message, 'utf8'), privateKey).toString('base64url');
    },
  };
}

function hashPayload(payload: Record<string, unknown>): string {
  return createHash('sha256').update(canonicalJsonStringify(payload), 'utf8').digest('hex');
}

function freshNonce(): string {
  return `nce_${randomBytes(10).toString('hex')}`;
}

const TEST_CFG = loadCoreApiConfig({ NODE_ENV: 'test' });

async function bootstrapGenesisFounder(
  app: Awaited<ReturnType<typeof createCoreApiFastifyApp>>,
  staffId: string,
  handle: string,
  identity: TestIdentity,
) {
  const pubKeyHash = createHash('sha256')
    .update(identity.publicKeyPem.trim(), 'utf8')
    .digest('hex');
  const bootstrapTokenHmac = createHmac(
    'sha256',
    Buffer.from(TEST_CFG.SOVEREIGN_BOOTSTRAP_SECRET, 'hex'),
  )
    .update(`bootstrap-genesis:v1:${staffId}:${handle}:${pubKeyHash}`, 'utf8')
    .digest('hex');

  const res = await app.inject({
    method: 'POST',
    url: '/v1/governance/staff',
    payload: {
      staffId,
      handle,
      role: StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN,
      passkeyPublicKeyPem: identity.publicKeyPem,
      bootstrapTokenHmac,
    },
  });
  assert.equal(res.statusCode, 201);
}

async function appointStaffByFounder(
  app: Awaited<ReturnType<typeof createCoreApiFastifyApp>>,
  founderId: string,
  founderIdentity: TestIdentity,
  target: { staffId: string; handle: string; role: number; identity: TestIdentity },
) {
  const pubKeyHash = createHash('sha256')
    .update(target.identity.publicKeyPem.trim(), 'utf8')
    .digest('hex');
  const nonce = freshNonce();
  const signedAtUnixMs = Date.now();
  const sig = founderIdentity.sign(
    `staff-appoint:v1:${target.staffId}:${target.handle}:${target.role}:${pubKeyHash}:${nonce}:${signedAtUnixMs}`,
  );
  const res = await app.inject({
    method: 'POST',
    url: '/v1/governance/staff',
    payload: {
      staffId: target.staffId,
      handle: target.handle,
      role: target.role,
      passkeyPublicKeyPem: target.identity.publicKeyPem,
      authorizerStaffId: founderId,
      nonce,
      signedAtUnixMs,
      authorizerPasskeySig: sig,
    },
  });
  assert.equal(res.statusCode, 201);
}

test('2.1 healthz, prometheus metrics, deep canonical JSON, and zero-PII log redaction', async () => {
  const app = await createCoreApiFastifyApp({ config: TEST_CFG });
  try {
    const health = await app.inject({ method: 'GET', url: '/healthz' });
    assert.equal(health.statusCode, 200);
    assert.equal(health.json().service, 'flare-core-api');

    // Deep nested key-order invariance
    const h1 = hashPayload({ outer: { z: 9, a: [1, { y: 2, x: 1 }] }, b: true });
    const h2 = hashPayload({ b: true, outer: { a: [1, { x: 1, y: 2 }], z: 9 } });
    assert.equal(h1, h2);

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

    // W3C Trace Context: continue incoming trace-id with a fresh span-id
    const inboundTrace = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
    const traced = await app.inject({
      method: 'GET',
      url: '/healthz',
      headers: { traceparent: inboundTrace },
    });
    const outbound = parseTraceparent(traced.headers['traceparent']);
    assert.ok(outbound);
    assert.equal(outbound.traceId, '4bf92f3577b34da6a3ce929d0e0e4736');
    assert.notEqual(outbound.spanId, '00f067aa0ba902b7');

    const untraced = await app.inject({ method: 'GET', url: '/healthz' });
    assert.ok(parseTraceparent(untraced.headers['traceparent']));

    assert.equal(parseTraceparent('garbage'), null);
    assert.equal(parseTraceparent(`00-${'0'.repeat(32)}-00f067aa0ba902b7-01`), null);
    assert.equal(parseTraceparent(`00-4bf92f3577b34da6a3ce929d0e0e4736-${'0'.repeat(16)}-01`), null);

    // CORS allowlist: hostile origin is never echoed, allowed origin is
    const evilPreflight = await app.inject({
      method: 'OPTIONS',
      url: '/healthz',
      headers: { origin: 'http://evil.example', 'access-control-request-method': 'GET' },
    });
    assert.notEqual(evilPreflight.headers['access-control-allow-origin'], 'http://evil.example');
    const okPreflight = await app.inject({
      method: 'OPTIONS',
      url: '/healthz',
      headers: { origin: 'http://localhost:3000', 'access-control-request-method': 'GET' },
    });
    assert.equal(okPreflight.headers['access-control-allow-origin'], 'http://localhost:3000');
  } finally {
    await app.close();
  }
});

test('2.2 WebAuthn Ed25519 + ES256 Passkeys, cloned-key trap, and OAuth 2.1 refresh reuse trap', async () => {
  const app = await createCoreApiFastifyApp({ config: TEST_CFG });
  try {
    const passkey = createEs256Identity(); // Apple Secure Enclave P-256
    const enclave = createEs256Identity();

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
        algorithm: 'ES256',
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

    const rot1 = await app.inject({
      method: 'POST',
      url: '/v1/auth/session/refresh',
      payload: { refreshToken: bundle1.refreshToken },
    });
    assert.equal(rot1.statusCode, 200);
    const bundle2 = rot1.json();

    // Replay stolen RT_1 -> revokes entire session family
    const replayRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/session/refresh',
      payload: { refreshToken: bundle1.refreshToken },
    });
    assert.equal(replayRes.statusCode, 401);

    const afterCompromise = await app.inject({
      method: 'POST',
      url: '/v1/auth/session/refresh',
      payload: { refreshToken: bundle2.refreshToken },
    });
    assert.equal(afterCompromise.statusCode, 401);

    // 0ms Bearer JWT revocation on Refresh Token Reuse Compromise!
    const bearerAfterCompromise = await app.inject({
      method: 'GET',
      url: '/v1/privacy/export',
      headers: { authorization: `Bearer ${bundle2.accessToken}` },
    });
    assert.equal(bearerAfterCompromise.statusCode, 401);
    assert.match(bearerAfterCompromise.body, /SESSION_REVOKED_OR_COMPROMISED/);

    // Cross-plane NATS flare.auth.session.revoked event emitted for realtime-go 0ms socket kill!
    const natsAuth = app.get(NatsEventBusService);
    assert.ok(
      natsAuth.drainOutboxSnapshot().some((ev) => ev.subject === 'flare.auth.session.revoked'),
    );

    // Duplicate credentialId registration returns clean 409 Conflict (no 500 or orphan user)
    const chDup = (await app.inject({ method: 'POST', url: '/v1/auth/passkey/challenge' })).json();
    const dupReg = await app.inject({
      method: 'POST',
      url: '/v1/auth/passkey/register',
      payload: {
        displayName: 'Impersonator',
        approxLat: 30.26,
        approxLng: -97.74,
        challenge: chDup.challenge,
        credentialId: credId,
        publicKeyPem: passkey.publicKeyPem,
        algorithm: 'ES256',
        signatureBase64Url: passkey.sign(`passkey-reg:v1:${chDup.challenge}:${TEST_CFG.WEBAUTHN_RP_ID}:${credId}`),
        deviceLabel: 'Clone',
        attestation: {
          deviceEnclaveId: enclaveId,
          platform: 'ios_app_attest',
          enclavePublicKeyPem: enclave.publicKeyPem,
          enclaveSignatureBase64Url: enclave.sign(`enclave:v1:${chDup.challenge}:${enclaveId}:ios_app_attest`),
        },
      },
    });
    assert.equal(dupReg.statusCode, 409);

    // Unattested deviceEnclaveId on Passkey authentication is rejected with 401
    const chFakeEnc = (await app.inject({ method: 'POST', url: '/v1/auth/passkey/challenge' })).json();
    const fakeEncAttempt = await app.inject({
      method: 'POST',
      url: '/v1/auth/passkey/authenticate',
      payload: {
        challenge: chFakeEnc.challenge,
        credentialId: credId,
        signCount: 2,
        signatureBase64Url: passkey.sign(`passkey-assert:v1:${chFakeEnc.challenge}:${TEST_CFG.WEBAUTHN_RP_ID}:${credId}:2`),
        deviceEnclaveId: 'enclave_never_attested_999',
      },
    });
    assert.equal(fakeEncAttempt.statusCode, 401);
    assert.match(fakeEncAttempt.body, /UNATTESTED_OR_MISMATCHED_DEVICE_ENCLAVE/);

    // Monotonic signCount = 2 succeeds, replay of signCount = 2 triggers cloned key trap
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

    const rawPiiAttempt = await app.inject({
      method: 'POST',
      url: '/v1/eligibility/age-assurance',
      headers: { authorization: authHeader1 },
      payload: { over18Claim: true, livenessPassed: true, passportNumber: 'A12345678' },
    });
    assert.equal(rawPiiAttempt.statusCode, 400);
    assert.match(rawPiiAttempt.body, /RAW_PII_DOCUMENT_FORBIDDEN/);

    // Nested snake_case raw ID PII smuggling is ALSO blocked recursively!
    const nestedPiiAttempt = await app.inject({
      method: 'POST',
      url: '/v1/eligibility/age-assurance',
      headers: { authorization: authHeader1 },
      payload: {
        over18Claim: true,
        livenessPassed: true,
        vendorMeta: { nested: { passport_number: 'CA998877' } },
      },
    });
    assert.equal(nestedPiiAttempt.statusCode, 400);
    assert.match(nestedPiiAttempt.body, /RAW_PII_DOCUMENT_FORBIDDEN/);

    const nowMs = Date.now();
    const zkSig = createHmac('sha256', Buffer.from(TEST_CFG.AGE_PROVIDER_SIGNING_SECRET, 'hex'))
      .update(`zk-age:v1:${u1.user.userId}:over18=true:liveness=true:${nowMs}`, 'utf8')
      .digest('hex');

    const adultOk = await app.inject({
      method: 'POST',
      url: '/v1/eligibility/age-assurance',
      headers: { authorization: authHeader1 },
      payload: { over18Claim: true, livenessPassed: true, issuedAtUnixMs: nowMs, providerAttestationSig: zkSig },
    });
    assert.equal(adultOk.statusCode, 200);

    const campChal = await app.inject({
      method: 'POST',
      url: '/v1/eligibility/campus/challenge',
      headers: { authorization: authHeader1 },
      payload: { studentEmail: 'liam@mail.utoronto.ca' },
    });
    const { challengeTicket, devPreviewOtp } = campChal.json();

    const campVerify = await app.inject({
      method: 'POST',
      url: '/v1/eligibility/campus/verify',
      headers: { authorization: authHeader1 },
      payload: { challengeTicket, otpCode: devPreviewOtp },
    });
    assert.equal(campVerify.statusCode, 200);
    assert.equal(campVerify.json().campusDomain, 'utoronto.ca');

    // Online OTP brute-force: 5 wrong guesses -> 401, 6th attempt (even correct) -> 429
    const bfChal = (
      await app.inject({
        method: 'POST',
        url: '/v1/eligibility/campus/challenge',
        headers: { authorization: authHeader1 },
        payload: { studentEmail: 'liam@mail.utoronto.ca' },
      })
    ).json();
    const wrongOtp = bfChal.devPreviewOtp === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i += 1) {
      const wrong = await app.inject({
        method: 'POST',
        url: '/v1/eligibility/campus/verify',
        headers: { authorization: authHeader1 },
        payload: { challengeTicket: bfChal.challengeTicket, otpCode: wrongOtp },
      });
      assert.equal(wrong.statusCode, 401);
    }
    const exhausted = await app.inject({
      method: 'POST',
      url: '/v1/eligibility/campus/verify',
      headers: { authorization: authHeader1 },
      payload: { challengeTicket: bfChal.challengeTicket, otpCode: bfChal.devPreviewOtp },
    });
    assert.equal(exhausted.statusCode, 429);
    assert.match(exhausted.body, /CAMPUS_OTP_ATTEMPTS_EXHAUSTED/);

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

test('2.4 Red-Team Governance: blocks unauth staff, blocks replay, supports ES256 staff, enforces Two-Key & 410 expiry', async () => {
  const app = await createCoreApiFastifyApp({ config: TEST_CFG });
  try {
    const rogueKey = createEd25519Identity();
    // 1. Unauthenticated attacker trying to register themselves as FOUNDER_SOVEREIGN -> 401 BLOCKED!
    const rogueAttempt = await app.inject({
      method: 'POST',
      url: '/v1/governance/staff',
      payload: {
        staffId: 'stf_hacker',
        handle: 'evil.root',
        role: StaffRole.STAFF_ROLE_FOUNDER_SOVEREIGN,
        passkeyPublicKeyPem: rogueKey.publicKeyPem,
      },
    });
    assert.equal(rogueAttempt.statusCode, 401);

    // 2. Legitimate Genesis Founder bootstrap + appointing ES256 Apple/YubiKey staff
    const founderKey = createEs256Identity();
    const algoKey = createEs256Identity();
    const safetyKey = createEd25519Identity();

    await bootstrapGenesisFounder(app, 'stf_founder', 'rifat.sovereign', founderKey);
    await appointStaffByFounder(app, 'stf_founder', founderKey, {
      staffId: 'stf_algo',
      handle: 'dr.chen.hsge',
      role: StaffRole.STAFF_ROLE_ALGO_SCIENTIST,
      identity: algoKey,
    });
    await appointStaffByFounder(app, 'stf_founder', founderKey, {
      staffId: 'stf_safety',
      handle: 'sara.guardian',
      role: StaffRole.STAFF_ROLE_TRUST_SAFETY,
      identity: safetyKey,
    });

    // 3. Non-Founder (ALGO_SCIENTIST) trying to appoint staff -> 403 BLOCKED!
    const rogueHash = createHash('sha256').update(rogueKey.publicKeyPem.trim(), 'utf8').digest('hex');
    const n1 = freshNonce();
    const ts1 = Date.now();
    const nonFounderAppoint = await app.inject({
      method: 'POST',
      url: '/v1/governance/staff',
      payload: {
        staffId: 'stf_illegal',
        handle: 'backdoor',
        role: StaffRole.STAFF_ROLE_SRE_OPS,
        passkeyPublicKeyPem: rogueKey.publicKeyPem,
        authorizerStaffId: 'stf_algo',
        nonce: n1,
        signedAtUnixMs: ts1,
        authorizerPasskeySig: algoKey.sign(`staff-appoint:v1:stf_illegal:backdoor:6:${rogueHash}:${n1}:${ts1}`),
      },
    });
    assert.equal(nonFounderAppoint.statusCode, 403);

    // 4. Propose Nuclear Directive + Verify Signature Replay Attack is 409 BLOCKED!
    const weightsPayload = { nested: { weightRoleEntropy: 0.28, weightSemantic: 0.42 } };
    const pHash = hashPayload(weightsPayload);
    const propNonce = freshNonce();
    const propTs = Date.now();
    const propPayload = {
      actionCode: 'UPDATE_HSGE_WEIGHTS',
      targetScope: 'metro:us-atx',
      payload: weightsPayload,
      initiatorStaffId: 'stf_algo',
      nonce: propNonce,
      signedAtUnixMs: propTs,
      initiatorPasskeySig: algoKey.sign(
        `nuclear-propose:v1:UPDATE_HSGE_WEIGHTS:metro:us-atx:${pHash}:${propNonce}:${propTs}`,
      ),
    };

    const propRes = await app.inject({
      method: 'POST',
      url: '/v1/governance/nuclear/propose',
      payload: propPayload,
    });
    assert.equal(propRes.statusCode, 202);
    const directive = propRes.json();

    const replayProp = await app.inject({
      method: 'POST',
      url: '/v1/governance/nuclear/propose',
      payload: propPayload,
    });
    assert.equal(replayProp.statusCode, 409);
    assert.match(replayProp.body, /STAFF_SIGNATURE_REPLAY_DETECTED/);

    // 5. Self-cosign blocked with 403; Founder ES256 cosign executes cleanly!
    const selfNonce = freshNonce();
    const selfTs = Date.now();
    const selfCosign = await app.inject({
      method: 'POST',
      url: `/v1/governance/nuclear/${directive.directiveId}/cosign`,
      payload: {
        cosignerStaffId: 'stf_algo',
        nonce: selfNonce,
        signedAtUnixMs: selfTs,
        cosignerPasskeySig: algoKey.sign(
          `nuclear-cosign:v1:${directive.directiveId}:UPDATE_HSGE_WEIGHTS:metro:us-atx:${pHash}:${selfNonce}:${selfTs}`,
        ),
      },
    });
    assert.equal(selfCosign.statusCode, 403);

    const coNonce = freshNonce();
    const coTs = Date.now();
    const cosignOk = await app.inject({
      method: 'POST',
      url: `/v1/governance/nuclear/${directive.directiveId}/cosign`,
      payload: {
        cosignerStaffId: 'stf_founder',
        nonce: coNonce,
        signedAtUnixMs: coTs,
        cosignerPasskeySig: founderKey.sign(
          `nuclear-cosign:v1:${directive.directiveId}:UPDATE_HSGE_WEIGHTS:metro:us-atx:${pHash}:${coNonce}:${coTs}`,
        ),
      },
    });
    assert.equal(cosignOk.statusCode, 200);
    assert.equal(cosignOk.json().directive.status, NuclearApprovalStatus.NUCLEAR_APPROVAL_STATUS_EXECUTED);

    // 6. Verify 5-minute window expiration throws 410 Gone
    const govSvc = app.get(GovernanceService);
    const expNonce = freshNonce();
    const t0 = 1_764_100_000_000;
    const expiringDir = await govSvc.proposeNuclearDirective(
      {
        actionCode: 'UPDATE_HSGE_WEIGHTS',
        targetScope: 'metro:ca-tor',
        payload: weightsPayload,
        initiatorStaffId: 'stf_algo',
        nonce: expNonce,
        signedAtUnixMs: t0,
        initiatorPasskeySig: algoKey.sign(
          `nuclear-propose:v1:UPDATE_HSGE_WEIGHTS:metro:ca-tor:${pHash}:${expNonce}:${t0}`,
        ),
      },
      t0,
    );
    const lateTs = t0 + 301_000;
    const lateNonce = freshNonce();
    await assert.rejects(
      () =>
        govSvc.cosignNuclearDirective(
          {
            directiveId: expiringDir.directiveId,
            cosignerStaffId: 'stf_founder',
            nonce: lateNonce,
            signedAtUnixMs: lateTs,
            cosignerPasskeySig: founderKey.sign(
              `nuclear-cosign:v1:${expiringDir.directiveId}:UPDATE_HSGE_WEIGHTS:metro:ca-tor:${pHash}:${lateNonce}:${lateTs}`,
            ),
          },
          lateTs,
        ),
      /NUCLEAR_DIRECTIVE_WINDOW_EXPIRED/,
    );

    // 7. Public /audit/verify exposes 0 internal records; signed /audit/records returns full chain
    const pubAudit = (await app.inject({ method: 'GET', url: '/v1/governance/audit/verify' })).json();
    assert.equal(pubAudit.valid, true);
    assert.equal('records' in pubAudit, false);

    const readNonce = freshNonce();
    const readTs = Date.now();
    const fullAudit = await app.inject({
      method: 'GET',
      url: '/v1/governance/audit/records',
      headers: {
        'x-staff-id': 'stf_founder',
        'x-staff-nonce': readNonce,
        'x-staff-timestamp': String(readTs),
        'x-staff-signature': founderKey.sign(`audit-read:v1:stf_founder:${readNonce}:${readTs}`),
      },
    });
    assert.equal(fullAudit.statusCode, 200);
    assert.equal(fullAudit.json().records.length, pubAudit.entryCount);

    const nats = app.get(NatsEventBusService);
    assert.ok(nats.drainOutboxSnapshot().some((e) => e.subject === 'flare.governance.nuclear.executed'));
  } finally {
    await app.close();
  }
});

test('2.5 OIDC deduplication + 0ms instant Bearer token revocation on Enclave Ban & Crypto-Shredding', async () => {
  const app = await createCoreApiFastifyApp({ config: TEST_CFG });
  try {
    // 1. OIDC repeat login returns identical userId & blocks nonce replay
    const ts1 = Date.now();
    const oidcNonce1 = freshNonce();
    const mac1 = createHmac('sha256', Buffer.from(TEST_CFG.OIDC_PROVIDER_ATTESTATION_SECRET, 'hex'))
      .update(`oidc:v1:apple:apple_sub_777:enclave_apple_1:${oidcNonce1}:${ts1}`, 'utf8')
      .digest('hex');

    const oidcLogin1 = await app.inject({
      method: 'POST',
      url: '/v1/auth/oidc/exchange',
      payload: {
        provider: 'apple',
        oidcSubject: 'apple_sub_777',
        nonce: oidcNonce1,
        issuedAtUnixMs: ts1,
        providerAttestationHmac: mac1,
        displayName: 'Chloe Martin',
        approxLat: 45.5017,
        approxLng: -73.5673,
        deviceEnclaveId: 'enclave_apple_1',
      },
    });
    assert.equal(oidcLogin1.statusCode, 200);
    const firstUserId = oidcLogin1.json().user.userId;

    // Replay exact OIDC payload -> 401 OIDC_NONCE_REPLAY_DETECTED
    const oidcReplay = await app.inject({
      method: 'POST',
      url: '/v1/auth/oidc/exchange',
      payload: {
        provider: 'apple',
        oidcSubject: 'apple_sub_777',
        nonce: oidcNonce1,
        issuedAtUnixMs: ts1,
        providerAttestationHmac: mac1,
        displayName: 'Chloe Martin',
        approxLat: 45.5017,
        approxLng: -73.5673,
        deviceEnclaveId: 'enclave_apple_1',
      },
    });
    assert.equal(oidcReplay.statusCode, 401);

    // Fresh OIDC login for same Apple user -> returns identical userId (zero duplicate account!)
    const oidcNonce2 = freshNonce();
    const mac2 = createHmac('sha256', Buffer.from(TEST_CFG.OIDC_PROVIDER_ATTESTATION_SECRET, 'hex'))
      .update(`oidc:v1:apple:apple_sub_777:enclave_apple_1:${oidcNonce2}:${ts1}`, 'utf8')
      .digest('hex');
    const oidcLogin2 = await app.inject({
      method: 'POST',
      url: '/v1/auth/oidc/exchange',
      payload: {
        provider: 'apple',
        oidcSubject: 'apple_sub_777',
        nonce: oidcNonce2,
        issuedAtUnixMs: ts1,
        providerAttestationHmac: mac2,
        displayName: 'Chloe Martin',
        approxLat: 45.5017,
        approxLng: -73.5673,
        deviceEnclaveId: 'enclave_apple_1',
      },
    });
    assert.equal(oidcLogin2.statusCode, 200);
    assert.equal(oidcLogin2.json().user.userId, firstUserId);

    // 2. 0ms Crypto-Shredding blocks unexpired JWT immediately with 401
    const authHeader = `Bearer ${oidcLogin2.json().accessToken}`;
    await app.inject({
      method: 'POST',
      url: '/v1/privacy/consents',
      headers: { authorization: authHeader },
      payload: { jurisdiction: 'CA_PIPEDA', policyVersion: '2026.11', spatialFuzzingAcknowledged: true },
    });

    const shredRes = await app.inject({
      method: 'POST',
      url: '/v1/privacy/crypto-shred',
      headers: { authorization: authHeader },
      payload: { jurisdiction: 'CA_PIPEDA', confirmIrreversibleErasure: true },
    });
    assert.equal(shredRes.statusCode, 200);

    const exportAfterShred = await app.inject({
      method: 'GET',
      url: '/v1/privacy/export',
      headers: { authorization: authHeader },
    });
    assert.equal(exportAfterShred.statusCode, 401);

    // 3. 0ms Enclave Ban blocks another user's unexpired JWT immediately with 403
    const founderKey = createEd25519Identity();
    await bootstrapGenesisFounder(app, 'stf_founder_ban', 'founder.sec', founderKey);

    const trollNonce = freshNonce();
    const trollMac = createHmac('sha256', Buffer.from(TEST_CFG.OIDC_PROVIDER_ATTESTATION_SECRET, 'hex'))
      .update(`oidc:v1:google:google_troll_9:enclave_bad_9:${trollNonce}:${ts1}`, 'utf8')
      .digest('hex');
    const trollLogin = (
      await app.inject({
        method: 'POST',
        url: '/v1/auth/oidc/exchange',
        payload: {
          provider: 'google',
          oidcSubject: 'google_troll_9',
          nonce: trollNonce,
          issuedAtUnixMs: ts1,
          providerAttestationHmac: trollMac,
          displayName: 'Raid Bot',
          approxLat: 30.26,
          approxLng: -97.74,
          deviceEnclaveId: 'enclave_bad_9',
        },
      })
    ).json();

    const banNonce = freshNonce();
    const banTs = Date.now();
    await app.inject({
      method: 'POST',
      url: '/v1/governance/safety/enclave-ban',
      payload: {
        actorStaffId: 'stf_founder_ban',
        deviceEnclaveId: 'enclave_bad_9',
        reason: 'RAID_BOTNET',
        nonce: banNonce,
        signedAtUnixMs: banTs,
        staffPasskeySig: founderKey.sign(`enclave-ban:v1:enclave_bad_9:RAID_BOTNET:${banNonce}:${banTs}`),
      },
    });

    const blockedImmediately = await app.inject({
      method: 'GET',
      url: '/v1/privacy/export',
      headers: { authorization: `Bearer ${trollLogin.accessToken}` },
    });
    assert.equal(blockedImmediately.statusCode, 403);
    assert.match(blockedImmediately.body, /HARDWARE_ENCLAVE_BANNED/);
  } finally {
    await app.close();
  }
});

test('6.4 Double-Blind Pod Endgame Spark Ledger: zero-chat/zero-unilateral firewall, idempotency, Mirror-Pod isolation & Shred cascade', async () => {
  const app = await createCoreApiFastifyApp({ config: TEST_CFG });
  try {
    const ts = Date.now();
    const loginOidc = async (sub: string, name: string, enclave: string) => {
      const nce = freshNonce();
      const mac = createHmac('sha256', Buffer.from(TEST_CFG.OIDC_PROVIDER_ATTESTATION_SECRET, 'hex'))
        .update(`oidc:v1:apple:${sub}:${enclave}:${nce}:${ts}`, 'utf8')
        .digest('hex');
      const res = await app.inject({
        method: 'POST',
        url: '/v1/auth/oidc/exchange',
        payload: {
          provider: 'apple',
          oidcSubject: sub,
          nonce: nce,
          issuedAtUnixMs: ts,
          providerAttestationHmac: mac,
          displayName: name,
          approxLat: 30.2672,
          approxLng: -97.7431,
          deviceEnclaveId: enclave,
        },
      });
      assert.equal(res.statusCode, 200);
      return res.json() as { user: { userId: string }; accessToken: string };
    };

    const alice = await loginOidc('sub_p6_alice', 'Alice Chen', 'enc_p6_1');
    const bob = await loginOidc('sub_p6_bob', 'Bob Patel', 'enc_p6_2');
    const charlie = await loginOidc('sub_p6_charlie', 'Charlie Roy', 'enc_p6_3');

    // 1. Reject unauthenticated internal commit (401)
    const unauth = await app.inject({
      method: 'POST',
      url: '/v1/pods/endgame/commit',
      payload: { podId: 'pod_unauth_1' },
    });
    assert.equal(unauth.statusCode, 401);

    // 2. Zero-Chat & Zero-Unilateral Storage Firewall blocks forbidden ephemeral fields (422)
    const smuggled = await app.inject({
      method: 'POST',
      url: '/v1/pods/endgame/commit',
      headers: { 'x-flare-service-token': TEST_CFG.INTERNAL_SERVICE_AUTH_SECRET },
      payload: {
        podId: 'pod_smuggled_chat',
        chatMessages: ['secretcampfiretext'],
      },
    });
    assert.equal(smuggled.statusCode, 422);

    // 3. Commit authentic pod endgame: Alice <-> Bob mutual Spark; Charlie had 0 mutuals
    const commit1 = await app.inject({
      method: 'POST',
      url: '/v1/pods/endgame/commit',
      headers: { 'x-flare-service-token': TEST_CFG.INTERNAL_SERVICE_AUTH_SECRET },
      payload: {
        podId: 'pod_authentic_01',
        isPhantomMirrorPod: false,
        quorumExtended: true,
        mutualSparkPairs: [{ userAId: alice.user.userId, userBId: bob.user.userId }],
        participantDeltas: [
          { userId: alice.user.userId, podsParticipatedInc: 1, resonatesCastCount: 2, mutualResonatesCount: 1, participatedQuorum: true, toxicityFlagsCount: 0 },
          { userId: bob.user.userId, podsParticipatedInc: 1, resonatesCastCount: 1, mutualResonatesCount: 1, participatedQuorum: true, toxicityFlagsCount: 0 },
          { userId: charlie.user.userId, podsParticipatedInc: 1, resonatesCastCount: 0, mutualResonatesCount: 0, participatedQuorum: true, toxicityFlagsCount: 0 },
        ],
      },
    });
    assert.equal(commit1.statusCode, 200);
    assert.equal(commit1.json().alreadyCommitted, false);
    assert.equal(commit1.json().createdOrUpdatedSparks.length, 1);

    // Duplicate NATS redelivery is 100% idempotent!
    const dupCommit = await app.inject({
      method: 'POST',
      url: '/v1/pods/endgame/commit',
      headers: { 'x-flare-service-token': TEST_CFG.INTERNAL_SERVICE_AUTH_SECRET },
      payload: {
        podId: 'pod_authentic_01',
        isPhantomMirrorPod: false,
        quorumExtended: true,
        mutualSparkPairs: [{ userAId: alice.user.userId, userBId: bob.user.userId }],
        participantDeltas: [],
      },
    });
    assert.equal(dupCommit.json().alreadyCommitted, true);

    // 4. Phantom Mirror-Pod endgame NEVER mints Sparks into Orbit graph!
    const mirrorCommit = await app.inject({
      method: 'POST',
      url: '/v1/pods/endgame/commit',
      headers: { 'x-flare-service-token': TEST_CFG.INTERNAL_SERVICE_AUTH_SECRET },
      payload: {
        podId: 'pod_mirror_sandbox_99',
        isPhantomMirrorPod: true,
        quorumExtended: false,
        mutualSparkPairs: [{ userAId: alice.user.userId, userBId: charlie.user.userId }],
        participantDeltas: [],
      },
    });
    assert.equal(mirrorCommit.json().createdOrUpdatedSparks.length, 0);

    // 5. Verify Alice sees Bob, Charlie sees 0 Sparks (zero unilateral exposure!)
    const aliceSparks = await app.inject({
      method: 'GET',
      url: '/v1/pods/sparks',
      headers: { authorization: `Bearer ${alice.accessToken}` },
    });
    assert.equal(aliceSparks.statusCode, 200);
    assert.equal(aliceSparks.json().connections.length, 1);
    assert.equal(aliceSparks.json().connections[0].peerUserId, bob.user.userId);

    const charlieSparks = await app.inject({
      method: 'GET',
      url: '/v1/pods/sparks',
      headers: { authorization: `Bearer ${charlie.accessToken}` },
    });
    assert.equal(charlieSparks.json().connections.length, 0);

    // 6. When Bob executes CCPA/PIPEDA Crypto-Shredding, Alice's Spark list scrubs Bob immediately!
    await app.inject({
      method: 'POST',
      url: '/v1/privacy/crypto-shred',
      headers: { authorization: `Bearer ${bob.accessToken}` },
      payload: { jurisdiction: 'US_CCPA', confirmIrreversibleErasure: true },
    });
    const aliceSparksAfterShred = await app.inject({
      method: 'GET',
      url: '/v1/pods/sparks',
      headers: { authorization: `Bearer ${alice.accessToken}` },
    });
    assert.equal(aliceSparksAfterShred.json().connections.length, 0);
  } finally {
    await app.close();
  }
});

test('2.X Subatomic Audit: enclave hijacking 409 block, multi-ticket Campus OTP brute-force 429 block & production default-secret guard', async () => {
  assert.throws(() => loadCoreApiConfig({ NODE_ENV: 'production' }), /FATAL_PRODUCTION_CONFIG/);
  assert.throws(() => loadCoreApiConfig({ NODE_ENV: 'test', JWT_ACCESS_SECRET: 'g'.repeat(64) }));

  const app = await createCoreApiFastifyApp({ config: TEST_CFG });
  try {
    const ownerKey = createEs256Identity();
    const attackerKey = createEs256Identity();
    const sharedEnclaveKey = createEs256Identity();
    const sharedEnclaveId = 'enc_bound_unique_hw_01';

    const chOwner = (await app.inject({ method: 'POST', url: '/v1/auth/passkey/challenge' })).json();
    const ownerReg = await app.inject({
      method: 'POST',
      url: '/v1/auth/passkey/register',
      payload: {
        displayName: 'EnclaveOwner',
        approxLat: 30.2672,
        approxLng: -97.7431,
        challenge: chOwner.challenge,
        credentialId: 'cred_enclave_owner_01',
        publicKeyPem: ownerKey.publicKeyPem,
        algorithm: 'ES256',
        signatureBase64Url: ownerKey.sign(`passkey-reg:v1:${chOwner.challenge}:${TEST_CFG.WEBAUTHN_RP_ID}:cred_enclave_owner_01`),
        deviceLabel: 'iPhone 16 Pro',
        attestation: {
          deviceEnclaveId: sharedEnclaveId,
          platform: 'ios_app_attest',
          enclavePublicKeyPem: sharedEnclaveKey.publicKeyPem,
          enclaveSignatureBase64Url: sharedEnclaveKey.sign(`enclave:v1:${chOwner.challenge}:${sharedEnclaveId}:ios_app_attest`),
        },
      },
    });
    assert.equal(ownerReg.statusCode, 201);

    // Second user attempting to bind the SAME hardware enclave ID -> 409 CONFLICT!
    const chThief = (await app.inject({ method: 'POST', url: '/v1/auth/passkey/challenge' })).json();
    const hijackAttempt = await app.inject({
      method: 'POST',
      url: '/v1/auth/passkey/register',
      payload: {
        displayName: 'EnclaveThief',
        approxLat: 30.2672,
        approxLng: -97.7431,
        challenge: chThief.challenge,
        credentialId: 'cred_enclave_thief_01',
        publicKeyPem: attackerKey.publicKeyPem,
        algorithm: 'ES256',
        signatureBase64Url: attackerKey.sign(`passkey-reg:v1:${chThief.challenge}:${TEST_CFG.WEBAUTHN_RP_ID}:cred_enclave_thief_01`),
        deviceLabel: 'Cloned Enclave',
        attestation: {
          deviceEnclaveId: sharedEnclaveId,
          platform: 'ios_app_attest',
          enclavePublicKeyPem: sharedEnclaveKey.publicKeyPem,
          enclaveSignatureBase64Url: sharedEnclaveKey.sign(`enclave:v1:${chThief.challenge}:${sharedEnclaveId}:ios_app_attest`),
        },
      },
    });
    assert.equal(hijackAttempt.statusCode, 409);

    // Multi-ticket Campus OTP brute-force across fresh tickets for the same user/email -> 429 BLOCKED!
    const ownerTok = ownerReg.json().accessToken as string;
    const nowMs = Date.now();
    const zkSig = createHmac('sha256', Buffer.from(TEST_CFG.AGE_PROVIDER_SIGNING_SECRET, 'hex'))
      .update(`zk-age:v1:${ownerReg.json().user.userId}:over18=true:liveness=true:${nowMs}`, 'utf8')
      .digest('hex');
    await app.inject({
      method: 'POST',
      url: '/v1/eligibility/age-assurance',
      headers: { authorization: `Bearer ${ownerTok}` },
      payload: { over18Claim: true, livenessPassed: true, issuedAtUnixMs: nowMs, providerAttestationSig: zkSig },
    });

    let saw429 = false;
    for (let attempt = 0; attempt < 9; attempt += 1) {
      const startRes = await app.inject({
        method: 'POST',
        url: '/v1/eligibility/campus/challenge',
        headers: { authorization: `Bearer ${ownerTok}` },
        payload: { studentEmail: 'maya@utexas.edu' },
      });
      if (startRes.statusCode === 429) {
        saw429 = true;
        break;
      }
      const cBody = startRes.json();
      const wrongCode = cBody.devPreviewOtp === '000000' ? '111111' : '000000';
      const verifyRes = await app.inject({
        method: 'POST',
        url: '/v1/eligibility/campus/verify',
        headers: { authorization: `Bearer ${ownerTok}` },
        payload: { challengeTicket: cBody.challengeTicket, otpCode: wrongCode },
      });
      if (verifyRes.statusCode === 429) {
        saw429 = true;
        break;
      }
    }
    assert.equal(saw429, true, 'Expected multi-ticket Campus OTP brute-force to trigger 429 rate limit');
  } finally {
    await app.close();
  }
});

test('Phase 07: Concentric Orbits, Double-Blind Open Door, Safe Haven Midpoints, and CallKit Alibi Guardian Switch', async () => {
  const app = await createCoreApiFastifyApp({ config: TEST_CFG });

  async function registerUser(name: string, suffix: string, lat: number, lng: number) {
    const pk = createEd25519Identity();
    const enc = createEd25519Identity();
    const ch = (await app.inject({ method: 'POST', url: '/v1/auth/passkey/challenge' })).json();
    const cid = `cred_${suffix}`;
    const eid = `enclave_${suffix}`;
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/passkey/register',
      payload: {
        displayName: name,
        approxLat: lat,
        approxLng: lng,
        challenge: ch.challenge,
        credentialId: cid,
        publicKeyPem: pk.publicKeyPem,
        algorithm: 'Ed25519',
        signatureBase64Url: pk.sign(`passkey-reg:v1:${ch.challenge}:${TEST_CFG.WEBAUTHN_RP_ID}:${cid}`),
        deviceLabel: 'Test Phone',
        attestation: {
          deviceEnclaveId: eid,
          platform: 'android_play_integrity',
          enclavePublicKeyPem: enc.publicKeyPem,
          enclaveSignatureBase64Url: enc.sign(`enclave:v1:${ch.challenge}:${eid}:android_play_integrity`),
        },
      },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    const token = body.accessToken as string;
    const nowMs = Date.now();
    const zkSig = createHmac('sha256', Buffer.from(TEST_CFG.AGE_PROVIDER_SIGNING_SECRET, 'hex'))
      .update(`zk-age:v1:${body.user.userId}:over18=true:liveness=true:${nowMs}`, 'utf8')
      .digest('hex');
    await app.inject({
      method: 'POST',
      url: '/v1/eligibility/age-assurance',
      headers: { authorization: `Bearer ${token}` },
      payload: { over18Claim: true, livenessPassed: true, issuedAtUnixMs: nowMs, providerAttestationSig: zkSig },
    });
    return { user: body.user, token, authHdr: `Bearer ${token}` };
  }

  try {
    const alice = await registerUser('Alice Vance', 'alice_p7', 30.2672, -97.7431); // Austin
    const bob = await registerUser('Bob Stone', 'bob_p7', 30.2700, -97.7400); // Austin nearby
    const charlie = await registerUser('Charlie Day', 'charlie_p7', 30.2800, -97.7300);

    // 1. Alice nominates Bob for Inner Orbit -> Creates outer connection and marks Alice's nomination pending (Double-blind: zero leak to Bob)
    const aliceNominate = await app.inject({
      method: 'POST',
      url: `/v1/orbits/connections/${bob.user.userId}/nominate-inner`,
      headers: { authorization: alice.authHdr },
    });
    assert.equal(aliceNominate.statusCode, 200);
    const nomBody = aliceNominate.json();
    assert.equal(nomBody.promotedToInnerOrbit, false);
    assert.equal(nomBody.awaitingMutualConsent, true);
    assert.equal(nomBody.orbitTier, 2);

    // Bob inspects his graph: nomination must NOT be leaked
    const bobGraph = await app.inject({
      method: 'GET',
      url: '/v1/orbits/graph',
      headers: { authorization: bob.authHdr },
    });
    assert.equal(bobGraph.statusCode, 200);
    const bobConnections = bobGraph.json().outerOrbit;
    const aliceConnFromBob = bobConnections.find((c: any) => c.peerUserId === alice.user.userId);
    assert.ok(aliceConnFromBob);
    assert.equal(aliceConnFromBob.orbitTier, 2);
    assert.equal(aliceConnFromBob.myInnerNominationActive, false, 'Double-blind guarantee: peer must not see nomination before reciprocating');

    // 2. Bob independently nominates Alice -> Mutual consent triggers automatic Inner Orbit promotion
    const bobNominate = await app.inject({
      method: 'POST',
      url: `/v1/orbits/connections/${alice.user.userId}/nominate-inner`,
      headers: { authorization: bob.authHdr },
    });
    assert.equal(bobNominate.statusCode, 200);
    const bobNomBody = bobNominate.json();
    assert.equal(bobNomBody.promotedToInnerOrbit, true);
    assert.equal(bobNomBody.awaitingMutualConsent, false);
    assert.equal(bobNomBody.orbitTier, 3);

    // 3. Safe Haven Venues & Midpoint Resolution
    const venuesRes = await app.inject({
      method: 'GET',
      url: '/v1/orbits/safe-haven/venues?metroCode=austin',
      headers: { authorization: alice.authHdr },
    });
    assert.equal(venuesRes.statusCode, 200);
    const venues = venuesRes.json().venues;
    assert.ok(venues.length > 0);
    const austinVenue = venues[0];

    const midpointRes = await app.inject({
      method: 'POST',
      url: '/v1/orbits/safe-haven/midpoint',
      headers: { 'x-flare-service-token': TEST_CFG.INTERNAL_SERVICE_AUTH_SECRET },
      payload: {
        userAId: alice.user.userId,
        userALat: 30.2672,
        userALng: -97.7431,
        userBId: bob.user.userId,
        userBLat: 30.2700,
        userBLng: -97.7400,
        localHour24: 14,
      },
    });
    assert.equal(midpointRes.statusCode, 200);
    const midpointBody = midpointRes.json();
    assert.ok(midpointBody.offerForUserA);
    assert.ok(midpointBody.offerForUserA.venueId);
    assert.equal(typeof midpointBody.offerForUserA.estimatedTravelMinutes, 'number');
    assert.ok(midpointBody.causalIrlUpliftCate > 0);
    assert.ok(midpointBody.travelAsymmetryMinutes >= 0);

    // 4. Dual-Attested Physical Arrival at Safe Haven Storefront
    const arrivalVenueId = austinVenue.venueId;
    const snapLat = austinVenue.publicLat;
    const snapLng = austinVenue.publicLng;
    const meetupKey = [alice.user.userId, bob.user.userId].sort().join(':') + ':' + arrivalVenueId;
    const arrTime = Date.now();
    const aliceNonce = issueAttestationChallenge(TEST_CFG.ATTESTATION_CHALLENGE_SECRET, alice.user.userId, arrTime);
    const bobNonce = issueAttestationChallenge(TEST_CFG.ATTESTATION_CHALLENGE_SECRET, bob.user.userId, arrTime + 1000);

    // Alice checks in (<350m storefront snap)
    const aliceArrival = await app.inject({
      method: 'POST',
      url: '/v1/orbits/safe-haven/arrive',
      headers: { authorization: alice.authHdr },
      payload: {
        meetupKey,
        venueId: arrivalVenueId,
        peerUserId: bob.user.userId,
        attestedLat: snapLat,
        attestedLng: snapLng,
        challengeNonce: aliceNonce,
        capturedAtUnixMs: arrTime,
      },
    });
    assert.equal(aliceArrival.statusCode, 200);
    assert.equal(aliceArrival.json().bothArrived, false);

    // Bob checks in at same venue within 30 minutes -> Dual attestation verified!
    const bobArrival = await app.inject({
      method: 'POST',
      url: '/v1/orbits/safe-haven/arrive',
      headers: { authorization: bob.authHdr },
      payload: {
        meetupKey,
        venueId: arrivalVenueId,
        peerUserId: alice.user.userId,
        attestedLat: snapLat,
        attestedLng: snapLng,
        challengeNonce: bobNonce,
        capturedAtUnixMs: arrTime + 1000,
      },
    });
    assert.equal(bobArrival.statusCode, 200);
    const bobArrivalBody = bobArrival.json();
    assert.equal(bobArrivalBody.bothArrived, true);
    assert.ok(typeof bobArrivalBody.updatedTrustAuraByUser[alice.user.userId] === 'number');

    // 5. CallKit Alibi Rescue Call Dispatch
    const alibiRes = await app.inject({
      method: 'POST',
      url: '/v1/orbits/safety/alibi/trigger',
      headers: { authorization: alice.authHdr },
      payload: {
        persona: 1, // ALIBI_PERSONA_CONCERNED_MOM
        delaySeconds: 15,
      },
    });
    assert.equal(alibiRes.statusCode, 201);
    const alibiBody = alibiRes.json();
    assert.ok(alibiBody.sessionId);
    assert.equal(alibiBody.callerDisplayLabel, 'Mom');
    assert.equal(alibiBody.delaySeconds, 15);
    assert.ok(alibiBody.callkitTriggerToken);

    // 6. Guardian Dead-Man's Switch
    // Attempt to arm Guardian with non-inner peer Charlie -> 403 REJECTED!
    const badArm = await app.inject({
      method: 'POST',
      url: '/v1/orbits/safety/guardian/arm',
      headers: { authorization: alice.authHdr },
      payload: {
        safeHavenVenueId: arrivalVenueId,
        guardianUserIds: [charlie.user.userId],
        checkinIntervalMinutes: 45,
        alibiPersona: 1,
      },
    });
    assert.equal(badArm.statusCode, 403);
    assert.match(badArm.body, /GUARDIAN_MUST_BE_INNER_ORBIT_PEER/);

    // Arm Guardian with verified Inner Orbit peer Bob
    const goodArm = await app.inject({
      method: 'POST',
      url: '/v1/orbits/safety/guardian/arm',
      headers: { authorization: alice.authHdr },
      payload: {
        safeHavenVenueId: arrivalVenueId,
        guardianUserIds: [bob.user.userId],
        checkinIntervalMinutes: 30,
        alibiPersona: 1,
      },
    });
    assert.equal(goodArm.statusCode, 201);
    const session = goodArm.json();
    assert.equal(session.status, 'ARMED');
    assert.deepEqual(session.guardianUserIds, [bob.user.userId]);

    // Check-in extends deadline
    const checkinRes = await app.inject({
      method: 'POST',
      url: `/v1/orbits/safety/guardian/${session.guardianSessionId}/checkin`,
      headers: { authorization: alice.authHdr },
    });
    assert.equal(checkinRes.statusCode, 200);
    assert.equal(checkinRes.json().status, 'ARMED');

    // Disarm session cleanly
    const disarmRes = await app.inject({
      method: 'POST',
      url: `/v1/orbits/safety/guardian/${session.guardianSessionId}/disarm`,
      headers: { authorization: alice.authHdr },
    });
    assert.equal(disarmRes.statusCode, 200);
    assert.equal(disarmRes.json().status, 'DISARMED_SAFE');

    // 7. Automatic Escalation Sweep
    // Arm a new session with Bob as guardian
    const sweepArm = await app.inject({
      method: 'POST',
      url: '/v1/orbits/safety/guardian/arm',
      headers: { authorization: alice.authHdr },
      payload: {
        safeHavenVenueId: arrivalVenueId,
        guardianUserIds: [bob.user.userId],
        checkinIntervalMinutes: 10,
        alibiPersona: 1,
      },
    });
    assert.equal(sweepArm.statusCode, 201);
    const sweepSession = sweepArm.json();

    // Trigger escalation sweep simulate 15 minutes later (deadline exceeded)
    const sweepRes = await app.inject({
      method: 'POST',
      url: '/v1/orbits/safety/guardian/evaluate-escalations',
      headers: { 'x-flare-service-token': TEST_CFG.INTERNAL_SERVICE_AUTH_SECRET },
      payload: {
        overrideNowUnixMs: Date.now() + 15 * 60 * 1000,
      },
    });
    assert.equal(sweepRes.statusCode, 200);
    const sweepBody = sweepRes.json();
    assert.ok(sweepBody.escalatedCount >= 1);
    const escalated = sweepBody.alerts.find((s: any) => s.guardianSessionId === sweepSession.guardianSessionId);
    assert.ok(escalated);
    assert.ok(escalated.rescueCallSessionId);

    // 8. Demote connection back to OUTER_ORBIT via /manage
    const demoteRes = await app.inject({
      method: 'POST',
      url: `/v1/orbits/connections/${bob.user.userId}/manage`,
      headers: { authorization: alice.authHdr },
      payload: { mode: 'DEMOTE_TO_OUTER' },
    });
    assert.equal(demoteRes.statusCode, 200);
    assert.equal(demoteRes.json().updated, true);
  } finally {
    await app.close();
  }
});

test('Phase 08 E2E: Serendipity, Cosmic Glitch, 9:09 PM Showdown, Constellation Vault & Pod Pass', async () => {
  const app = await createCoreApiFastifyApp({ config: TEST_CFG });

  async function registerUser(name: string, suffix: string, lat: number, lng: number) {
    const pk = createEd25519Identity();
    const enc = createEd25519Identity();
    const ch = (await app.inject({ method: 'POST', url: '/v1/auth/passkey/challenge' })).json();
    const cid = `cred_${suffix}`;
    const eid = `enclave_${suffix}`;
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/passkey/register',
      payload: {
        displayName: name,
        approxLat: lat,
        approxLng: lng,
        challenge: ch.challenge,
        credentialId: cid,
        publicKeyPem: pk.publicKeyPem,
        algorithm: 'Ed25519',
        signatureBase64Url: pk.sign(`passkey-reg:v1:${ch.challenge}:${TEST_CFG.WEBAUTHN_RP_ID}:${cid}`),
        deviceLabel: 'Test Phone',
        attestation: {
          deviceEnclaveId: eid,
          platform: 'android_play_integrity',
          enclavePublicKeyPem: enc.publicKeyPem,
          enclaveSignatureBase64Url: enc.sign(`enclave:v1:${ch.challenge}:${eid}:android_play_integrity`),
        },
      },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    const token = body.accessToken as string;
    const nowMs = Date.now();
    const zkSig = createHmac('sha256', Buffer.from(TEST_CFG.AGE_PROVIDER_SIGNING_SECRET, 'hex'))
      .update(`zk-age:v1:${body.user.userId}:over18=true:liveness=true:${nowMs}`, 'utf8')
      .digest('hex');
    await app.inject({
      method: 'POST',
      url: '/v1/eligibility/age-assurance',
      headers: { authorization: `Bearer ${token}` },
      payload: { over18Claim: true, livenessPassed: true, issuedAtUnixMs: nowMs, providerAttestationSig: zkSig },
    });
    return { user: body.user, token, authHdr: `Bearer ${token}` };
  }

  try {
    const alice = await registerUser('Alice Eight', 'p8_alice', 30.2672, -97.7431);
    const bob = await registerUser('Bob Eight', 'p8_bob', 30.2673, -97.7430);

    // 1. Cosmic Glitch Micro-Hex Beacon Crossing Detector (<15ft, r10)
    const nowMs = Date.now();
    const aliceNonce = issueAttestationChallenge(TEST_CFG.ATTESTATION_CHALLENGE_SECRET, alice.user.userId, nowMs);

    // Alice reports beacon at Downtown Austin coffee spot
    const aliceBeacon = await app.inject({
      method: 'POST',
      url: '/v1/serendipity/glitches/report',
      headers: { authorization: alice.authHdr },
      payload: {
        lat: 30.267200,
        lng: -97.743100,
        challengeNonce: aliceNonce,
        capturedAtUnixMs: nowMs,
      },
    });
    assert.equal(aliceBeacon.statusCode, 200);
    assert.equal(aliceBeacon.json().recorded, true);
    assert.equal(aliceBeacon.json().glitchDiscovered, null);

    // Bob crosses the exact same micro-hex (~1.5m away) within the 12h epoch
    const bobNonce = issueAttestationChallenge(TEST_CFG.ATTESTATION_CHALLENGE_SECRET, bob.user.userId, nowMs + 1000);
    const bobBeacon = await app.inject({
      method: 'POST',
      url: '/v1/serendipity/glitches/report',
      headers: { authorization: bob.authHdr },
      payload: {
        lat: 30.267208,
        lng: -97.743105,
        challengeNonce: bobNonce,
        capturedAtUnixMs: nowMs + 1000,
      },
    });
    assert.equal(bobBeacon.statusCode, 200);
    assert.equal(bobBeacon.json().recorded, true);
    const glitch = bobBeacon.json().glitchDiscovered;
    assert.ok(glitch);
    assert.ok(glitch.glitchId);

    // Alice queries her discovered glitches
    const aliceGlitches = await app.inject({
      method: 'GET',
      url: '/v1/serendipity/glitches',
      headers: { authorization: alice.authHdr },
    });
    assert.equal(aliceGlitches.statusCode, 200);
    const glitchList = aliceGlitches.json().glitches;
    assert.ok(glitchList.length >= 1);
    assert.equal(glitchList[0].glitchId, glitch.glitchId);

    // 2. 9:09 PM City Showdown & Beta-Binomial Golden Split
    const showdownRes = await app.inject({
      method: 'GET',
      url: '/v1/serendipity/showdown/active?metro=us-atx',
    });
    assert.equal(showdownRes.statusCode, 200);
    const showdown = showdownRes.json();
    assert.ok(showdown.showdownId);
    assert.equal(showdown.metroCode, 'us-atx');

    // Alice votes for Choice A in District 1
    const voteAlice = await app.inject({
      method: 'POST',
      url: '/v1/serendipity/showdown/vote',
      headers: { authorization: alice.authHdr },
      payload: {
        showdownId: showdown.showdownId,
        districtId: 'dist_downtown',
        selectedChoice: 'A',
      },
    });
    assert.equal(voteAlice.statusCode, 200);
    assert.equal(voteAlice.json().showdown.votesA, 1);

    // Bob votes for Choice B in District 1
    const voteBob = await app.inject({
      method: 'POST',
      url: '/v1/serendipity/showdown/vote',
      headers: { authorization: bob.authHdr },
      payload: {
        showdownId: showdown.showdownId,
        districtId: 'dist_downtown',
        selectedChoice: 'B',
      },
    });
    assert.equal(voteBob.statusCode, 200);
    assert.equal(voteBob.json().showdown.votesB, 1);
    assert.ok(voteBob.json().goldenBalanceScore >= 0.9); // Balanced split!

    // Heatmap query
    const heatmapRes = await app.inject({
      method: 'GET',
      url: `/v1/serendipity/showdown/${showdown.showdownId}/heatmap`,
    });
    assert.equal(heatmapRes.statusCode, 200);
    const heatmap = heatmapRes.json();
    assert.ok(heatmap.districts.length >= 1);
    assert.equal(heatmap.districts[0].districtId, 'dist_downtown');

    // 3. Private Constellation Memory Vault (AES-256-GCM Envelope & Instant Crypto-Shredding)
    const sealRes = await app.inject({
      method: 'POST',
      url: '/v1/serendipity/memories/seal',
      headers: { authorization: alice.authHdr },
      payload: {
        peerUserId: bob.user.userId,
        memoryKind: 'cosmic_glitch',
        venueName: 'Epoch Coffee - North Loop',
        spatialCellId: glitch.spatialCellId,
        reflectionsText: 'Midnight epiphany under the neon glow',
      },
    });
    assert.equal(sealRes.statusCode, 201);
    const memory = sealRes.json();
    assert.ok(memory.memoryId);
    assert.ok(memory.encryptedPayloadB64);
    assert.ok(memory.ivHex);
    assert.ok(memory.authTagHex);

    // Alice queries memories
    const listMemRes = await app.inject({
      method: 'GET',
      url: '/v1/serendipity/memories',
      headers: { authorization: alice.authHdr },
    });
    assert.equal(listMemRes.statusCode, 200);
    assert.ok(listMemRes.json().memories.length >= 1);

    // Instant CCPA/PIPEDA Crypto-Shredding
    const shredRes = await app.inject({
      method: 'POST',
      url: '/v1/serendipity/memories/shred',
      headers: { authorization: alice.authHdr },
    });
    assert.equal(shredRes.statusCode, 200);
    assert.ok(shredRes.json().shreddedCount >= 1);

    // Memories are instantly wiped
    const postShredList = await app.inject({
      method: 'GET',
      url: '/v1/serendipity/memories',
      headers: { authorization: alice.authHdr },
    });
    assert.equal(postShredList.statusCode, 200);
    assert.equal(postShredList.json().memories.length, 0);

    // 4. Ephemeral 60-Second Pod Pass
    const passRes = await app.inject({
      method: 'POST',
      url: '/v1/serendipity/pod-pass/create',
      headers: { authorization: alice.authHdr },
      payload: { targetPodId: 'pod_omega_77' },
    });
    assert.equal(passRes.statusCode, 201);
    const passData = passRes.json();
    assert.ok(passData.passId);
    assert.ok(passData.passToken);

    // Bob redeems pass
    const redeemRes = await app.inject({
      method: 'POST',
      url: '/v1/serendipity/pod-pass/redeem',
      headers: { authorization: bob.authHdr },
      payload: { passToken: passData.passToken },
    });
    assert.equal(redeemRes.statusCode, 200);
    assert.equal(redeemRes.json().success, true);

    // Double redemption fails with 400
    const doubleRedeem = await app.inject({
      method: 'POST',
      url: '/v1/serendipity/pod-pass/redeem',
      headers: { authorization: bob.authHdr },
      payload: { passToken: passData.passToken },
    });
    assert.equal(doubleRedeem.statusCode, 400);

    // 5. Campus Waitlist Unlock Status
    const waitlistRes = await app.inject({
      method: 'GET',
      url: '/v1/serendipity/waitlist/status?campusDomain=utexas.edu',
    });
    assert.equal(waitlistRes.statusCode, 200);
    assert.equal(waitlistRes.json().campusDomain, 'utexas.edu');

    const incRes = await app.inject({
      method: 'POST',
      url: '/v1/serendipity/waitlist/increment',
      payload: { campusDomain: 'utexas.edu' },
    });
    assert.equal(incRes.statusCode, 200);
    assert.ok(incRes.json().verifiedStudentCount >= 1);
  } finally {
    await app.close();
  }
});

test('Phase 09: B2B Partner Venue Portal, Dynamic CPA Bidding, Dual-Attestation Checkin, FLARE+ & FinOps', async () => {
  const app = await createCoreApiFastifyApp({ config: TEST_CFG });

  async function registerUser(name: string, suffix: string, lat: number, lng: number) {
    const pk = createEd25519Identity();
    const enc = createEd25519Identity();
    const ch = (await app.inject({ method: 'POST', url: '/v1/auth/passkey/challenge' })).json();
    const cid = `cred_${suffix}`;
    const eid = `enclave_${suffix}`;
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/passkey/register',
      payload: {
        displayName: name,
        approxLat: lat,
        approxLng: lng,
        challenge: ch.challenge,
        credentialId: cid,
        publicKeyPem: pk.publicKeyPem,
        algorithm: 'Ed25519',
        signatureBase64Url: pk.sign(`passkey-reg:v1:${ch.challenge}:${TEST_CFG.WEBAUTHN_RP_ID}:${cid}`),
        deviceLabel: 'Test Phone',
        attestation: {
          deviceEnclaveId: eid,
          platform: 'android_play_integrity',
          enclavePublicKeyPem: enc.publicKeyPem,
          enclaveSignatureBase64Url: enc.sign(`enclave:v1:${ch.challenge}:${eid}:android_play_integrity`),
        },
      },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    const token = body.accessToken as string;
    const nowMs = Date.now();
    const zkSig = createHmac('sha256', Buffer.from(TEST_CFG.AGE_PROVIDER_SIGNING_SECRET, 'hex'))
      .update(`zk-age:v1:${body.user.userId}:over18=true:liveness=true:${nowMs}`, 'utf8')
      .digest('hex');
    await app.inject({
      method: 'POST',
      url: '/v1/eligibility/age-assurance',
      headers: { authorization: `Bearer ${token}` },
      payload: { over18Claim: true, livenessPassed: true, issuedAtUnixMs: nowMs, providerAttestationSig: zkSig },
    });
    return { user: body.user, token, authHdr: `Bearer ${token}` };
  }

  try {
    const ownerA = await registerUser('Rainey Owner A', 'owner_a_p9', 30.2672, -97.7431);
    const ownerB = await registerUser('Rival Owner B', 'owner_b_p9', 30.2701, -97.7401);
    const patron = await registerUser('Patron User', 'patron_p9', 30.2672, -97.7431);

    // 1. Partner Org Creation (Requires authenticated owner session)
    const unauthOrgRes = await app.inject({
      method: 'POST',
      url: '/v1/partners/orgs',
      payload: { orgName: 'Unauth Org', billingEmail: 'x@example.com' },
    });
    assert.equal(unauthOrgRes.statusCode, 401);

    const orgRes = await app.inject({
      method: 'POST',
      url: '/v1/partners/orgs',
      headers: { authorization: ownerA.authHdr },
      payload: { orgName: 'Rainey Hospitality Group', billingEmail: 'finance@raineygroup.com' },
    });
    assert.equal(orgRes.statusCode, 201);
    const org = orgRes.json();
    assert.ok(org.orgId.startsWith('org_'));
    assert.equal(org.ownerUserId, ownerA.user.userId);
    assert.equal(org.orgName, 'Rainey Hospitality Group');

    // Cross-tenant venue creation attempt by Owner B under Owner A's org -> 403 FORBIDDEN_TENANT_ACCESS
    const crossTenantVenueRes = await app.inject({
      method: 'POST',
      url: '/v1/partners/venues',
      headers: { authorization: ownerB.authHdr },
      payload: {
        orgId: org.orgId,
        venueName: 'Hijacked Lounge',
        metroCode: 'ATX',
        spatialCellId: 'fh3:r9:-4191:1437',
        lat: 30.2672,
        lng: -97.7431,
      },
    });
    assert.equal(crossTenantVenueRes.statusCode, 403);

    // 2. Partner Venue Creation by legitimate Owner A
    const venueRes = await app.inject({
      method: 'POST',
      url: '/v1/partners/venues',
      headers: { authorization: ownerA.authHdr },
      payload: {
        orgId: org.orgId,
        venueName: 'The Alibi Lounge',
        metroCode: 'ATX',
        spatialCellId: 'fh3:r9:-4191:1437',
        lat: 30.2672,
        lng: -97.7431,
        category: 'bar_lounge',
        cpaBidCents: 650,
        dailyBudgetCents: 15000,
      },
    });
    assert.equal(venueRes.statusCode, 201);
    const venue = venueRes.json();
    assert.ok(venue.venueId.startsWith('venue_'));
    assert.equal(venue.cpaBidCents, 650);

    // Cross-tenant CPA bid manipulation by Owner B -> 403 FORBIDDEN_TENANT_ACCESS
    const crossTenantBidRes = await app.inject({
      method: 'POST',
      url: `/v1/partners/venues/${venue.venueId}/cpa-bid`,
      headers: { authorization: ownerB.authHdr },
      payload: { bidCents: 1000 },
    });
    assert.equal(crossTenantBidRes.statusCode, 403);

    // Update CPA bid within allowed bounds ($3-$10) by Owner A
    const bidUpdateRes = await app.inject({
      method: 'POST',
      url: `/v1/partners/venues/${venue.venueId}/cpa-bid`,
      headers: { authorization: ownerA.authHdr },
      payload: { bidCents: 750 },
    });
    assert.equal(bidUpdateRes.statusCode, 201);
    assert.equal(bidUpdateRes.json().cpaBidCents, 750);

    // List venues by metro
    const venuesListRes = await app.inject({
      method: 'GET',
      url: '/v1/partners/venues?metroCode=ATX',
    });
    assert.equal(venuesListRes.statusCode, 200);
    assert.ok(venuesListRes.json().length >= 1);

    // 3. Dual-Attestation Anti-Fraud Check-in Flow
    const initiateCheckinRes = await app.inject({
      method: 'POST',
      url: `/v1/partners/venues/${venue.venueId}/checkin`,
      headers: { authorization: patron.authHdr },
      payload: { checkinMethod: 'QR', podId: 'pod_atx_44' },
    });
    assert.equal(initiateCheckinRes.statusCode, 201);
    const checkin = initiateCheckinRes.json();
    assert.ok(checkin.checkinId.startsWith('chk_'));
    assert.equal(checkin.isDualAttested, false);

    // Patron attempts self-attestation of own QR scan -> 403 PATRON_SELF_ATTESTATION_FORBIDDEN
    const selfAttestRes = await app.inject({
      method: 'POST',
      url: `/v1/partners/checkins/${checkin.checkinId}/attest`,
      headers: { authorization: patron.authHdr },
      payload: { venueAttestedAtUnixMs: checkin.userAttestedAtUnixMs + 1500 },
    });
    assert.equal(selfAttestRes.statusCode, 403);

    // Venue terminal attests checkin within 60s via cryptographic HMAC
    const venueAttestTs = checkin.userAttestedAtUnixMs + 1500;
    const venueSig = signVenueTerminalAttestation(
      TEST_CFG.ATTESTATION_CHALLENGE_SECRET,
      checkin.checkinId,
      venueAttestTs,
    );
    const attestRes = await app.inject({
      method: 'POST',
      url: `/v1/partners/checkins/${checkin.checkinId}/attest`,
      headers: { 'x-flare-venue-sig': venueSig },
      payload: { venueAttestedAtUnixMs: venueAttestTs },
    });
    assert.equal(attestRes.statusCode, 201);
    const attested = attestRes.json();
    assert.equal(attested.isDualAttested, true);
    assert.equal(attested.cpaChargedCents, 750);

    // Sub-500ms automated bot QR scan trap -> isDualAttested: false, cpaChargedCents: 0
    const botCheckin = (
      await app.inject({
        method: 'POST',
        url: `/v1/partners/venues/${venue.venueId}/checkin`,
        headers: { authorization: patron.authHdr },
        payload: { checkinMethod: 'QR', podId: 'pod_atx_bot' },
      })
    ).json();
    const botAttestTs = botCheckin.userAttestedAtUnixMs + 100; // 100ms < 500ms human floor!
    const botAttestRes = await app.inject({
      method: 'POST',
      url: `/v1/partners/checkins/${botCheckin.checkinId}/attest`,
      headers: { authorization: ownerA.authHdr },
      payload: { venueAttestedAtUnixMs: botAttestTs },
    });
    assert.equal(botAttestRes.statusCode, 201);
    assert.equal(botAttestRes.json().isDualAttested, false);
    assert.equal(botAttestRes.json().cpaChargedCents, 0);
    assert.ok(botAttestRes.json().fraudFlags.length >= 1);

    // 4. Sponsored Showdown (Owner A authorized)
    const showdownRes = await app.inject({
      method: 'POST',
      url: '/v1/partners/showdowns/sponsor',
      headers: { authorization: ownerA.authHdr },
      payload: {
        showdownId: 'showdown_atx_today',
        sponsorOrgId: org.orgId,
        sponsorBranding: 'Sponsored by The Alibi Lounge',
        cpaPerVoteCents: 15,
        totalBudgetCents: 50000,
      },
    });
    assert.equal(showdownRes.statusCode, 201);
    assert.ok(showdownRes.json().campaignId.startsWith('camp_'));

    // 5. FLARE+ Subscription Lifecycle (HMAC-verified + Idempotent Stripe Webhook)
    // Normal patron cannot self-activate PLUS via internal endpoint -> 401
    const unauthActivate = await app.inject({
      method: 'POST',
      url: '/v1/billing/activate',
      headers: { authorization: patron.authHdr },
      payload: { tier: 'PLUS', durationDays: 365 },
    });
    assert.equal(unauthActivate.statusCode, 401);

    const checkoutRes = await app.inject({
      method: 'POST',
      url: '/v1/billing/checkout',
      headers: { authorization: patron.authHdr },
    });
    assert.equal(checkoutRes.statusCode, 201);
    assert.ok(checkoutRes.json().checkoutUrl.includes('stripe.com'));

    const subFreeRes = await app.inject({
      method: 'GET',
      url: '/v1/billing/subscription',
      headers: { authorization: patron.authHdr },
    });
    assert.equal(subFreeRes.statusCode, 200);
    assert.equal(subFreeRes.json().tier, 'FREE');
    assert.equal(subFreeRes.json().features.globalTeleport, false);

    // Unsigned Stripe webhook rejected -> 401
    const unsignedWebhook = await app.inject({
      method: 'POST',
      url: '/v1/billing/webhook',
      payload: {
        eventId: 'evt_unsigned_01',
        eventType: 'checkout.session.completed',
        payload: { userId: patron.user.userId, stripeSubscriptionId: 'sub_fake' },
      },
    });
    assert.equal(unsignedWebhook.statusCode, 401);

    // Signed Stripe webhook activates PLUS, and replay is 100% idempotent
    const webhookEventId = 'evt_stripe_checkout_909';
    const webhookEventType = 'checkout.session.completed';
    const stripeSig = signStripeWebhookHeader(
      TEST_CFG.STRIPE_WEBHOOK_SECRET,
      Math.floor(Date.now() / 1000),
      webhookEventId,
      webhookEventType,
    );
    const webhookRes = await app.inject({
      method: 'POST',
      url: '/v1/billing/webhook',
      headers: { 'stripe-signature': stripeSig },
      payload: {
        eventId: webhookEventId,
        eventType: webhookEventType,
        payload: {
          userId: patron.user.userId,
          stripeSubscriptionId: 'sub_stripe_12345',
        },
      },
    });
    assert.equal(webhookRes.statusCode, 201);
    assert.equal(webhookRes.json().received, true);
    assert.equal(webhookRes.json().alreadyProcessed, false);

    // Duplicate Stripe webhook delivery -> idempotent no-op!
    const dupWebhookRes = await app.inject({
      method: 'POST',
      url: '/v1/billing/webhook',
      headers: { 'stripe-signature': stripeSig },
      payload: {
        eventId: webhookEventId,
        eventType: webhookEventType,
        payload: {
          userId: patron.user.userId,
          stripeSubscriptionId: 'sub_stripe_12345',
        },
      },
    });
    assert.equal(dupWebhookRes.statusCode, 201);
    assert.equal(dupWebhookRes.json().alreadyProcessed, true);

    const subPlusRes = await app.inject({
      method: 'GET',
      url: '/v1/billing/subscription',
      headers: { authorization: patron.authHdr },
    });
    assert.equal(subPlusRes.statusCode, 200);
    assert.equal(subPlusRes.json().tier, 'PLUS');
    assert.equal(subPlusRes.json().isActive, true);
    assert.equal(subPlusRes.json().features.globalTeleport, true);
    assert.equal(subPlusRes.json().features.rewind24h, true);

    // 6. FinOps Pod Unit Economics & Metro Snapshot (Internal Service Auth Enforced)
    const unauthFinOps = await app.inject({
      method: 'POST',
      url: '/v1/partners/finops/record',
      payload: { podId: 'pod_spoof', metroCode: 'ATX' },
    });
    assert.equal(unauthFinOps.statusCode, 401);

    const finOpsRecordRes = await app.inject({
      method: 'POST',
      url: '/v1/partners/finops/record',
      headers: { 'x-flare-service-token': TEST_CFG.INTERNAL_SERVICE_AUTH_SECRET },
      payload: {
        podId: 'pod_atx_44',
        metroCode: 'ATX',
        cpaCheckinRevenue: 750,
        flarePlusRevenue: 100,
        showdownRevenue: 50,
        durationMinutes: 45,
        memberCount: 5,
      },
    });
    assert.equal(finOpsRecordRes.statusCode, 201);
    const finOpsData = finOpsRecordRes.json();
    assert.equal(finOpsData.podId, 'pod_atx_44');
    assert.equal(finOpsData.totalRevenueCents, 900);
    assert.ok(finOpsData.totalCostCents > 0);
    assert.equal(finOpsData.netMarginCents, 900 - finOpsData.totalCostCents);

    const metroFinOpsRes = await app.inject({
      method: 'GET',
      url: '/v1/partners/finops/metro?metroCode=ATX',
      headers: { 'x-flare-service-token': TEST_CFG.INTERNAL_SERVICE_AUTH_SECRET },
    });
    assert.equal(metroFinOpsRes.statusCode, 200);
    const metroSummary = metroFinOpsRes.json();
    assert.equal(metroSummary.metroCode, 'ATX');
    assert.ok(metroSummary.podCount >= 1);
    assert.ok(metroSummary.totalRevenueCents >= 900);
  } finally {
    await app.close();
  }
});



