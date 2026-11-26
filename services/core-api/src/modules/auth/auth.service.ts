import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import {
  createHash,
  createHmac,
  createPublicKey,
  randomBytes,
  randomUUID,
  verify as cryptoVerify,
} from 'node:crypto';
import {
  constantTimeTokenEqual,
  latLngToHexCell,
  sealConstellationEnvelope,
} from '@flare/shared';
import type { CoreApiConfig } from '../../common/config.js';
import { NatsEventBusService } from '../../common/nats-bus.service.js';
import { TelemetryService } from '../../common/telemetry.js';
import {
  CORE_CONTROL_STORE,
  type AttestationPlatform,
  type CoreControlStore,
  type PasskeyAlgorithm,
  type UserEntity,
} from '../../store/core-store.interface.js';

export const CORE_API_CONFIG = Symbol('CORE_API_CONFIG');

const MAX_BOUNDED_CHALLENGES = 10_000;

export interface AccessTokenClaims {
  readonly sub: string;
  readonly sid: string;
  readonly deviceEnclaveId: string;
  readonly adult: boolean;
  readonly campus: string | null;
  readonly exp: number;
}

export interface AuthBundleResponse {
  readonly user: {
    readonly userId: string;
    readonly displayName: string;
    readonly homeMetroCellR5: string;
    readonly isVerifiedAdult: boolean;
    readonly campusDomain: string | null;
    readonly trustAura: number;
  };
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresInSeconds: number;
}

@Injectable()
export class AuthService {
  private readonly pendingChallenges = new Map<
    string,
    { readonly rpId: string; readonly expiresAtUnixMs: number }
  >();
  private readonly consumedOidcNonces = new Map<string, number>();

  constructor(
    @Inject(CORE_CONTROL_STORE) private readonly store: CoreControlStore,
    @Inject(CORE_API_CONFIG) private readonly config: CoreApiConfig,
    private readonly telemetry: TelemetryService,
    private readonly nats: NatsEventBusService,
  ) {}

  issueWebAuthnChallenge(nowUnixMs = Date.now()): {
    readonly challenge: string;
    readonly rpId: string;
    readonly expiresAtUnixMs: number;
  } {
    this.sweepBoundedMap(this.pendingChallenges, nowUnixMs, (v) => v.expiresAtUnixMs);
    const challenge = randomBytes(32).toString('base64url');
    const expiresAtUnixMs = nowUnixMs + 60_000;
    this.pendingChallenges.set(challenge, {
      rpId: this.config.WEBAUTHN_RP_ID,
      expiresAtUnixMs,
    });
    return {
      challenge,
      rpId: this.config.WEBAUTHN_RP_ID,
      expiresAtUnixMs,
    };
  }

  private sweepBoundedMap<T>(
    map: Map<string, T>,
    nowUnixMs: number,
    getExp: (val: T) => number,
  ): void {
    if (map.size < MAX_BOUNDED_CHALLENGES) return;
    for (const [k, v] of map.entries()) {
      if (nowUnixMs > getExp(v)) {
        map.delete(k);
      }
    }
    while (map.size >= MAX_BOUNDED_CHALLENGES) {
      const oldestKey = map.keys().next().value;
      if (oldestKey === undefined) break;
      map.delete(oldestKey);
    }
  }

  private consumeChallenge(challenge: string, nowUnixMs: number): void {
    const entry = this.pendingChallenges.get(challenge);
    this.pendingChallenges.delete(challenge);
    if (!entry || nowUnixMs > entry.expiresAtUnixMs) {
      throw new UnauthorizedException('WEBAUTHN_CHALLENGE_INVALID_OR_EXPIRED');
    }
  }

  verifyAsymmetricSignature(params: {
    publicKeyPem: string;
    message: string;
    signatureBase64Url: string;
    expectedAlgorithm?: PasskeyAlgorithm;
  }): boolean {
    try {
      const pubKey = createPublicKey(params.publicKeyPem);
      const keyType = pubKey.asymmetricKeyType;
      if (params.expectedAlgorithm === 'Ed25519' && keyType !== 'ed25519') return false;
      if (params.expectedAlgorithm === 'ES256' && keyType !== 'ec') return false;
      if (keyType === 'ec' && pubKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
        return false;
      }

      const data = Buffer.from(params.message, 'utf8');
      const sig = Buffer.from(params.signatureBase64Url, 'base64url');
      if (keyType === 'ed25519') {
        return cryptoVerify(null, data, pubKey, sig);
      }
      if (keyType === 'ec') {
        return cryptoVerify('sha256', data, pubKey, sig);
      }
      return false;
    } catch {
      return false;
    }
  }

  async registerWithPasskey(
    params: {
      displayName: string;
      approxLat: number;
      approxLng: number;
      challenge: string;
      credentialId: string;
      publicKeyPem: string;
      algorithm: PasskeyAlgorithm;
      signatureBase64Url: string;
      deviceLabel: string;
      attestation: {
        deviceEnclaveId: string;
        platform: AttestationPlatform;
        enclavePublicKeyPem: string;
        enclaveSignatureBase64Url: string;
      };
    },
    nowUnixMs = Date.now(),
  ): Promise<AuthBundleResponse> {
    this.consumeChallenge(params.challenge, nowUnixMs);

    const existingEnclave = await this.store.getDeviceAttestation(
      params.attestation.deviceEnclaveId,
    );
    if (existingEnclave?.isHardwareBanned) {
      this.telemetry.increment('flare_blocked_enclave_attempts_total');
      throw new ForbiddenException('HARDWARE_ENCLAVE_BANNED');
    }
    if (existingEnclave?.userId) {
      throw new ConflictException('DEVICE_ENCLAVE_ALREADY_BOUND');
    }

    const existingCred = await this.store.getPasskeyById(params.credentialId);
    if (existingCred) {
      throw new ConflictException('CREDENTIAL_ALREADY_REGISTERED');
    }

    // Supports both Ed25519 and Apple Secure Enclave ES256 P-256 hardware attestation keys
    const enclaveMsg = `enclave:v1:${params.challenge}:${params.attestation.deviceEnclaveId}:${params.attestation.platform}`;
    const enclaveOk = this.verifyAsymmetricSignature({
      publicKeyPem: params.attestation.enclavePublicKeyPem,
      message: enclaveMsg,
      signatureBase64Url: params.attestation.enclaveSignatureBase64Url,
    });
    if (!enclaveOk) {
      throw new UnauthorizedException('DEVICE_ATTESTATION_SIGNATURE_INVALID');
    }

    const passkeyMsg = `passkey-reg:v1:${params.challenge}:${this.config.WEBAUTHN_RP_ID}:${params.credentialId}`;
    const passkeyOk = this.verifyAsymmetricSignature({
      expectedAlgorithm: params.algorithm,
      publicKeyPem: params.publicKeyPem,
      message: passkeyMsg,
      signatureBase64Url: params.signatureBase64Url,
    });
    if (!passkeyOk) {
      throw new UnauthorizedException('PASSKEY_REGISTRATION_SIGNATURE_INVALID');
    }

    const metroCell = latLngToHexCell(params.approxLat, params.approxLng, 5);
    const userId = randomUUID();
    const rawUserMasterKey = randomBytes(32).toString('hex');
    const wrappedDek = JSON.stringify(
      sealConstellationEnvelope(this.config.CONSTELLATION_KMS_MASTER_KEY, rawUserMasterKey, userId),
    );

    const user = await this.store.createUser({
      userId,
      displayName: params.displayName.trim(),
      homeMetroCellR5: metroCell.cellId,
      isVerifiedAdult: false,
      ageAssuranceReceiptHash: null,
      campusDomain: null,
      trustAura: 65.0,
      resonatePodsSeen: 0,
      resonateCastCount: 0,
      wrappedUserMasterDek: wrappedDek,
      isCryptoShredded: false,
      createdAtUnixMs: nowUnixMs,
      shreddedAtUnixMs: null,
    });

    await this.store.upsertDeviceAttestation({
      deviceEnclaveId: params.attestation.deviceEnclaveId,
      userId,
      platform: params.attestation.platform,
      enclavePublicKeyPem: params.attestation.enclavePublicKeyPem,
      assertionCounter: 1,
      isHardwareBanned: false,
      banReason: null,
      verifiedAtUnixMs: nowUnixMs,
    });

    await this.store.savePasskey({
      credentialId: params.credentialId,
      userId,
      publicKeyPem: params.publicKeyPem,
      algorithm: params.algorithm,
      signCount: 1,
      deviceLabel: params.deviceLabel,
      isRevoked: false,
      createdAtUnixMs: nowUnixMs,
      lastUsedAtUnixMs: nowUnixMs,
    });

    this.telemetry.increment('flare_passkey_registrations_total');
    return this.mintSessionBundle(user, params.attestation.deviceEnclaveId, randomUUID(), nowUnixMs);
  }

  async authenticateWithPasskey(
    params: {
      challenge: string;
      credentialId: string;
      signCount: number;
      signatureBase64Url: string;
      deviceEnclaveId: string;
    },
    nowUnixMs = Date.now(),
  ): Promise<AuthBundleResponse> {
    this.consumeChallenge(params.challenge, nowUnixMs);

    const enclave = await this.store.getDeviceAttestation(params.deviceEnclaveId);
    if (enclave?.isHardwareBanned) {
      this.telemetry.increment('flare_blocked_enclave_attempts_total');
      throw new ForbiddenException('HARDWARE_ENCLAVE_BANNED');
    }

    const cred = await this.store.getPasskeyById(params.credentialId);
    if (!cred || cred.isRevoked) {
      throw new UnauthorizedException('PASSKEY_NOT_FOUND_OR_REVOKED');
    }

    if (!enclave || (enclave.userId !== null && enclave.userId !== cred.userId)) {
      throw new UnauthorizedException('UNATTESTED_OR_MISMATCHED_DEVICE_ENCLAVE');
    }

    const user = await this.store.getUserById(cred.userId);
    if (!user || user.isCryptoShredded) {
      throw new UnauthorizedException('ACCOUNT_NOT_AVAILABLE');
    }

    const authMsg = `passkey-assert:v1:${params.challenge}:${this.config.WEBAUTHN_RP_ID}:${params.credentialId}:${params.signCount}`;
    const sigOk = this.verifyAsymmetricSignature({
      expectedAlgorithm: cred.algorithm,
      publicKeyPem: cred.publicKeyPem,
      message: authMsg,
      signatureBase64Url: params.signatureBase64Url,
    });
    if (!sigOk) {
      throw new UnauthorizedException('PASSKEY_ASSERTION_SIGNATURE_INVALID');
    }

    if (params.signCount <= cred.signCount) {
      await this.store.revokeAllUserPasskeys(user.userId);
      const revokedSids = await this.store.revokeAllUserSessions(user.userId);
      if (revokedSids.length > 0) {
        await this.nats.publish(
          'flare.auth.session.revoked',
          randomUUID(),
          { userId: user.userId, sessionIds: revokedSids, reason: 'CLONED_AUTHENTICATOR_DETECTED' },
          nowUnixMs,
        );
      }
      this.telemetry.increment('flare_cloned_authenticator_traps_total');
      throw new UnauthorizedException('CLONED_AUTHENTICATOR_DETECTED');
    }

    const advanced = await this.store.updatePasskeySignCount(cred.credentialId, params.signCount, nowUnixMs);
    if (!advanced) {
      await this.store.revokeAllUserPasskeys(user.userId);
      const revokedSids = await this.store.revokeAllUserSessions(user.userId);
      if (revokedSids.length > 0) {
        await this.nats.publish(
          'flare.auth.session.revoked',
          randomUUID(),
          { userId: user.userId, sessionIds: revokedSids, reason: 'CLONED_AUTHENTICATOR_DETECTED' },
          nowUnixMs,
        );
      }
      this.telemetry.increment('flare_cloned_authenticator_traps_total');
      throw new UnauthorizedException('CLONED_AUTHENTICATOR_DETECTED');
    }
    this.telemetry.increment('flare_passkey_logins_total');
    return this.mintSessionBundle(user, params.deviceEnclaveId, randomUUID(), nowUnixMs);
  }

  async rotateSessionRefreshToken(
    rawRefreshToken: string,
    nowUnixMs = Date.now(),
  ): Promise<AuthBundleResponse> {
    const tokenHash = createHash('sha256').update(rawRefreshToken, 'utf8').digest('hex');
    const session = await this.store.getSessionByRefreshHash(tokenHash);
    if (!session) {
      throw new UnauthorizedException('REFRESH_TOKEN_INVALID');
    }

    if (session.isRotated) {
      const revokedSids = await this.store.revokeSessionFamily(session.familyId);
      if (revokedSids.length > 0) {
        await this.nats.publish(
          'flare.auth.session.revoked',
          randomUUID(),
          { userId: session.userId, sessionIds: revokedSids, reason: 'REFRESH_TOKEN_REUSE_COMPROMISE' },
          nowUnixMs,
        );
      }
      this.telemetry.increment('flare_refresh_token_reuse_compromises_total');
      throw new UnauthorizedException('REFRESH_TOKEN_REUSE_COMPROMISE');
    }

    if (session.isRevoked || nowUnixMs > session.expiresAtUnixMs) {
      throw new UnauthorizedException('SESSION_REVOKED_OR_EXPIRED');
    }

    const enclave = await this.store.getDeviceAttestation(session.deviceEnclaveId);
    if (enclave?.isHardwareBanned) {
      await this.store.revokeSessionFamily(session.familyId);
      throw new ForbiddenException('HARDWARE_ENCLAVE_BANNED');
    }

    const user = await this.store.getUserById(session.userId);
    if (!user || user.isCryptoShredded) {
      throw new UnauthorizedException('ACCOUNT_NOT_AVAILABLE');
    }

    const rotated = await this.store.markSessionRotated(session.sessionId);
    if (!rotated) {
      const revokedSids = await this.store.revokeSessionFamily(session.familyId);
      if (revokedSids.length > 0) {
        await this.nats.publish(
          'flare.auth.session.revoked',
          randomUUID(),
          { userId: session.userId, sessionIds: revokedSids, reason: 'REFRESH_TOKEN_REUSE_COMPROMISE' },
          nowUnixMs,
        );
      }
      this.telemetry.increment('flare_refresh_token_reuse_compromises_total');
      throw new UnauthorizedException('REFRESH_TOKEN_REUSE_COMPROMISE');
    }
    return this.mintSessionBundle(user, session.deviceEnclaveId, session.familyId, nowUnixMs);
  }

  async exchangeVerifiedOidcToken(
    params: {
      provider: 'apple' | 'google';
      oidcSubject: string;
      nonce: string;
      issuedAtUnixMs: number;
      providerAttestationHmac: string;
      displayName: string;
      approxLat: number;
      approxLng: number;
      deviceEnclaveId: string;
    },
    nowUnixMs = Date.now(),
  ): Promise<AuthBundleResponse> {
    if (Math.abs(nowUnixMs - params.issuedAtUnixMs) > 60_000) {
      throw new UnauthorizedException('OIDC_ATTESTATION_EXPIRED');
    }
    this.sweepBoundedMap(this.consumedOidcNonces, nowUnixMs, (exp) => exp);
    if (this.consumedOidcNonces.has(params.nonce)) {
      throw new UnauthorizedException('OIDC_NONCE_REPLAY_DETECTED');
    }

    const expectedHmac = createHmac(
      'sha256',
      Buffer.from(this.config.OIDC_PROVIDER_ATTESTATION_SECRET, 'hex'),
    )
      .update(
        `oidc:v1:${params.provider}:${params.oidcSubject}:${params.deviceEnclaveId}:${params.nonce}:${params.issuedAtUnixMs}`,
        'utf8',
      )
      .digest('hex');
    if (!constantTimeTokenEqual(expectedHmac, params.providerAttestationHmac)) {
      throw new UnauthorizedException('OIDC_ATTESTATION_INVALID');
    }
    this.consumedOidcNonces.set(params.nonce, nowUnixMs + 120_000);

    const enclave = await this.store.getDeviceAttestation(params.deviceEnclaveId);
    if (enclave?.isHardwareBanned) {
      throw new ForbiddenException('HARDWARE_ENCLAVE_BANNED');
    }

    const providerSubjectHash = createHmac(
      'sha256',
      Buffer.from(this.config.BLIND_HMAC_EPOCH_MASTER_KEY, 'hex'),
    )
      .update(`oidc-subject:v1:${params.provider}:${params.oidcSubject}`, 'utf8')
      .digest('hex');

    const existingIdentity = await this.store.findOidcIdentity(providerSubjectHash);
    if (existingIdentity) {
      if (enclave?.userId && enclave.userId !== existingIdentity.userId) {
        throw new UnauthorizedException('UNATTESTED_OR_MISMATCHED_DEVICE_ENCLAVE');
      }
      const existingUser = await this.store.getUserById(existingIdentity.userId);
      if (!existingUser || existingUser.isCryptoShredded) {
        throw new UnauthorizedException('ACCOUNT_NOT_AVAILABLE');
      }
      return this.mintSessionBundle(existingUser, params.deviceEnclaveId, randomUUID(), nowUnixMs);
    }

    if (enclave?.userId) {
      throw new ConflictException('DEVICE_ENCLAVE_ALREADY_BOUND');
    }

    const metroCell = latLngToHexCell(params.approxLat, params.approxLng, 5);
    const userId = randomUUID();
    const rawUserMasterKey = randomBytes(32).toString('hex');
    const wrappedDek = JSON.stringify(
      sealConstellationEnvelope(this.config.CONSTELLATION_KMS_MASTER_KEY, rawUserMasterKey, userId),
    );

    const user = await this.store.createUser({
      userId,
      displayName: params.displayName.trim(),
      homeMetroCellR5: metroCell.cellId,
      isVerifiedAdult: false,
      ageAssuranceReceiptHash: null,
      campusDomain: null,
      trustAura: 65.0,
      resonatePodsSeen: 0,
      resonateCastCount: 0,
      wrappedUserMasterDek: wrappedDek,
      isCryptoShredded: false,
      createdAtUnixMs: nowUnixMs,
      shreddedAtUnixMs: null,
    });

    await this.store.linkOidcIdentity({
      providerSubjectHash,
      provider: params.provider,
      userId,
      linkedAtUnixMs: nowUnixMs,
    });
    await this.store.upsertDeviceAttestation({
      deviceEnclaveId: params.deviceEnclaveId,
      userId,
      platform: params.provider === 'apple' ? 'ios_app_attest' : 'android_play_integrity',
      enclavePublicKeyPem: '',
      assertionCounter: 1,
      isHardwareBanned: false,
      banReason: null,
      verifiedAtUnixMs: nowUnixMs,
    });

    return this.mintSessionBundle(user, params.deviceEnclaveId, randomUUID(), nowUnixMs);
  }

  signAccessToken(
    user: UserEntity,
    sessionId: string,
    deviceEnclaveId: string,
    nowUnixMs = Date.now(),
  ): string {
    const exp = Math.floor(nowUnixMs / 1000) + 900;
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const claims: AccessTokenClaims = {
      sub: user.userId,
      sid: sessionId,
      deviceEnclaveId,
      adult: user.isVerifiedAdult,
      campus: user.campusDomain,
      exp,
    };
    const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
    const sig = createHmac('sha256', Buffer.from(this.config.JWT_ACCESS_SECRET, 'hex'))
      .update(`${header}.${payload}`, 'utf8')
      .digest('base64url');
    return `${header}.${payload}.${sig}`;
  }

  verifyAccessToken(bearerHeader: string | undefined, nowUnixMs = Date.now()): AccessTokenClaims {
    if (!bearerHeader || !bearerHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('MISSING_BEARER_TOKEN');
    }
    const token = bearerHeader.slice('Bearer '.length).trim();
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new UnauthorizedException('MALFORMED_ACCESS_TOKEN');
    }
    const [h, p, s] = parts;
    if (!h || !p || !s) {
      throw new UnauthorizedException('MALFORMED_ACCESS_TOKEN');
    }
    const expectedSig = createHmac('sha256', Buffer.from(this.config.JWT_ACCESS_SECRET, 'hex'))
      .update(`${h}.${p}`, 'utf8')
      .digest('base64url');
    if (!constantTimeTokenEqual(expectedSig, s)) {
      throw new UnauthorizedException('INVALID_TOKEN_SIGNATURE');
    }

    let headerObj: { alg?: unknown; typ?: unknown };
    let claims: AccessTokenClaims;
    try {
      headerObj = JSON.parse(Buffer.from(h, 'base64url').toString('utf8')) as {
        alg?: unknown;
        typ?: unknown;
      };
      claims = JSON.parse(Buffer.from(p, 'base64url').toString('utf8')) as AccessTokenClaims;
    } catch {
      throw new UnauthorizedException('MALFORMED_ACCESS_TOKEN');
    }

    if (headerObj.alg !== 'HS256' || headerObj.typ !== 'JWT') {
      throw new UnauthorizedException('UNSUPPORTED_JWT_HEADER');
    }
    if (
      typeof claims.sub !== 'string' ||
      typeof claims.sid !== 'string' ||
      typeof claims.deviceEnclaveId !== 'string' ||
      typeof claims.exp !== 'number'
    ) {
      throw new UnauthorizedException('MALFORMED_TOKEN_CLAIMS');
    }
    if (Math.floor(nowUnixMs / 1000) >= claims.exp) {
      throw new UnauthorizedException('ACCESS_TOKEN_EXPIRED');
    }
    return claims;
  }

  /**
   * Zero-Latency Perimeter Session Guard:
   * Verifies JWT signature AND enforces immediate 0ms revocation on Session Family Compromise,
   * Cloned Authenticator Trap, Crypto-Shredding, or Enclave Ban.
   */
  async verifyActiveSessionPrincipal(
    bearerHeader: string | undefined,
    nowUnixMs = Date.now(),
  ): Promise<AccessTokenClaims> {
    const claims = this.verifyAccessToken(bearerHeader, nowUnixMs);
    const enclave = await this.store.getDeviceAttestation(claims.deviceEnclaveId);
    if (enclave?.isHardwareBanned) {
      this.telemetry.increment('flare_blocked_enclave_attempts_total');
      throw new ForbiddenException('HARDWARE_ENCLAVE_BANNED');
    }
    const session = await this.store.getSessionById(claims.sid);
    if (
      !session ||
      session.isRevoked ||
      nowUnixMs > session.expiresAtUnixMs ||
      session.userId !== claims.sub ||
      session.deviceEnclaveId !== claims.deviceEnclaveId
    ) {
      throw new UnauthorizedException('SESSION_REVOKED_OR_COMPROMISED');
    }
    const user = await this.store.getUserById(claims.sub);
    if (!user || user.isCryptoShredded) {
      throw new UnauthorizedException('ACCOUNT_REVOKED_OR_SHREDDED');
    }
    return {
      ...claims,
      adult: user.isVerifiedAdult,
      campus: user.campusDomain,
    };
  }

  private async mintSessionBundle(
    user: UserEntity,
    deviceEnclaveId: string,
    familyId: string,
    nowUnixMs: number,
  ): Promise<AuthBundleResponse> {
    if (!user.displayName || user.displayName.length < 2) {
      throw new BadRequestException('DISPLAY_NAME_TOO_SHORT');
    }
    const sessionId = randomUUID();
    const rawRefreshToken = `flr_rt_${randomBytes(32).toString('base64url')}`;
    const refreshTokenSha256 = createHash('sha256').update(rawRefreshToken, 'utf8').digest('hex');

    await this.store.createSession({
      sessionId,
      familyId,
      userId: user.userId,
      deviceEnclaveId,
      refreshTokenSha256,
      isRotated: false,
      isRevoked: false,
      expiresAtUnixMs: nowUnixMs + 30 * 24 * 3600 * 1000,
      createdAtUnixMs: nowUnixMs,
    });

    const accessToken = this.signAccessToken(user, sessionId, deviceEnclaveId, nowUnixMs);
    return {
      user: {
        userId: user.userId,
        displayName: user.displayName,
        homeMetroCellR5: user.homeMetroCellR5,
        isVerifiedAdult: user.isVerifiedAdult,
        campusDomain: user.campusDomain,
        trustAura: user.trustAura,
      },
      accessToken,
      refreshToken: rawRefreshToken,
      expiresInSeconds: 900,
    };
  }
}
