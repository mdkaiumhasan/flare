import {
  BadRequestException,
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
import { TelemetryService } from '../../common/telemetry.js';
import {
  CORE_CONTROL_STORE,
  type AttestationPlatform,
  type CoreControlStore,
  type PasskeyAlgorithm,
  type UserEntity,
} from '../../store/core-store.interface.js';

export const CORE_API_CONFIG = Symbol('CORE_API_CONFIG');

export interface AccessTokenClaims {
  readonly sub: string;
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

  constructor(
    @Inject(CORE_CONTROL_STORE) private readonly store: CoreControlStore,
    @Inject(CORE_API_CONFIG) private readonly config: CoreApiConfig,
    private readonly telemetry: TelemetryService,
  ) {}

  issueWebAuthnChallenge(nowUnixMs = Date.now()): {
    readonly challenge: string;
    readonly rpId: string;
    readonly expiresAtUnixMs: number;
  } {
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

  private consumeChallenge(challenge: string, nowUnixMs: number): void {
    const entry = this.pendingChallenges.get(challenge);
    this.pendingChallenges.delete(challenge);
    if (!entry || nowUnixMs > entry.expiresAtUnixMs) {
      throw new UnauthorizedException('WEBAUTHN_CHALLENGE_INVALID_OR_EXPIRED');
    }
  }

  verifyAsymmetricSignature(params: {
    algorithm: PasskeyAlgorithm;
    publicKeyPem: string;
    message: string;
    signatureBase64Url: string;
  }): boolean {
    try {
      const pubKey = createPublicKey(params.publicKeyPem);
      const data = Buffer.from(params.message, 'utf8');
      const sig = Buffer.from(params.signatureBase64Url, 'base64url');
      if (params.algorithm === 'Ed25519') {
        return cryptoVerify(null, data, pubKey, sig);
      }
      return cryptoVerify('sha256', data, pubKey, sig);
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

    // Verify hardware enclave signature over challenge:deviceEnclaveId:platform
    const enclaveMsg = `enclave:v1:${params.challenge}:${params.attestation.deviceEnclaveId}:${params.attestation.platform}`;
    const enclaveOk = this.verifyAsymmetricSignature({
      algorithm: 'Ed25519',
      publicKeyPem: params.attestation.enclavePublicKeyPem,
      message: enclaveMsg,
      signatureBase64Url: params.attestation.enclaveSignatureBase64Url,
    });
    if (!enclaveOk) {
      throw new UnauthorizedException('DEVICE_ATTESTATION_SIGNATURE_INVALID');
    }

    // Verify WebAuthn Passkey registration signature over challenge:rpId:credentialId
    const passkeyMsg = `passkey-reg:v1:${params.challenge}:${this.config.WEBAUTHN_RP_ID}:${params.credentialId}`;
    const passkeyOk = this.verifyAsymmetricSignature({
      algorithm: params.algorithm,
      publicKeyPem: params.publicKeyPem,
      message: passkeyMsg,
      signatureBase64Url: params.signatureBase64Url,
    });
    if (!passkeyOk) {
      throw new UnauthorizedException('PASSKEY_REGISTRATION_SIGNATURE_INVALID');
    }

    // Convert coordinates immediately to coarse Resolution-5 Metro Hex Cell (discarding raw GPS!)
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

    const user = await this.store.getUserById(cred.userId);
    if (!user || user.isCryptoShredded) {
      throw new UnauthorizedException('ACCOUNT_NOT_AVAILABLE');
    }

    const authMsg = `passkey-assert:v1:${params.challenge}:${this.config.WEBAUTHN_RP_ID}:${params.credentialId}:${params.signCount}`;
    const sigOk = this.verifyAsymmetricSignature({
      algorithm: cred.algorithm,
      publicKeyPem: cred.publicKeyPem,
      message: authMsg,
      signatureBase64Url: params.signatureBase64Url,
    });
    if (!sigOk) {
      throw new UnauthorizedException('PASSKEY_ASSERTION_SIGNATURE_INVALID');
    }

    // Monotonic signCount check: detects cloned hardware authenticators
    if (params.signCount <= cred.signCount) {
      await this.store.revokeAllUserPasskeys(user.userId);
      await this.store.revokeAllUserSessions(user.userId);
      this.telemetry.increment('flare_cloned_authenticator_traps_total');
      throw new UnauthorizedException('CLONED_AUTHENTICATOR_DETECTED');
    }

    await this.store.updatePasskeySignCount(cred.credentialId, params.signCount, nowUnixMs);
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

    // OAuth 2.1 Reuse Detection: if a previously rotated token is replayed, nuke the entire family!
    if (session.isRotated) {
      await this.store.revokeSessionFamily(session.familyId);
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

    await this.store.markSessionRotated(session.sessionId);
    return this.mintSessionBundle(user, session.deviceEnclaveId, session.familyId, nowUnixMs);
  }

  async exchangeVerifiedOidcToken(
    params: {
      provider: 'apple' | 'google';
      oidcSubject: string;
      providerAttestationHmac: string;
      displayName: string;
      approxLat: number;
      approxLng: number;
      deviceEnclaveId: string;
    },
    nowUnixMs = Date.now(),
  ): Promise<AuthBundleResponse> {
    const expectedHmac = createHmac('sha256', Buffer.from(this.config.JWT_ACCESS_SECRET, 'hex'))
      .update(`oidc:v1:${params.provider}:${params.oidcSubject}:${params.deviceEnclaveId}`, 'utf8')
      .digest('hex');
    if (!constantTimeTokenEqual(expectedHmac, params.providerAttestationHmac)) {
      throw new UnauthorizedException('OIDC_ATTESTATION_INVALID');
    }

    const enclave = await this.store.getDeviceAttestation(params.deviceEnclaveId);
    if (enclave?.isHardwareBanned) {
      throw new ForbiddenException('HARDWARE_ENCLAVE_BANNED');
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

    return this.mintSessionBundle(user, params.deviceEnclaveId, randomUUID(), nowUnixMs);
  }

  signAccessToken(user: UserEntity, deviceEnclaveId: string, nowUnixMs = Date.now()): string {
    const exp = Math.floor(nowUnixMs / 1000) + 900; // 15 minutes
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const claims: AccessTokenClaims = {
      sub: user.userId,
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
    const claims = JSON.parse(Buffer.from(p, 'base64url').toString('utf8')) as AccessTokenClaims;
    if (Math.floor(nowUnixMs / 1000) >= claims.exp) {
      throw new UnauthorizedException('ACCESS_TOKEN_EXPIRED');
    }
    return claims;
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
    const rawRefreshToken = `flr_rt_${randomBytes(32).toString('base64url')}`;
    const refreshTokenSha256 = createHash('sha256').update(rawRefreshToken, 'utf8').digest('hex');

    await this.store.createSession({
      sessionId: randomUUID(),
      familyId,
      userId: user.userId,
      deviceEnclaveId,
      refreshTokenSha256,
      isRotated: false,
      isRevoked: false,
      expiresAtUnixMs: nowUnixMs + 30 * 24 * 3600 * 1000,
      createdAtUnixMs: nowUnixMs,
    });

    const accessToken = this.signAccessToken(user, deviceEnclaveId, nowUnixMs);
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
