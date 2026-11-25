import { BadRequestException, Body, Controller, HttpCode, Post } from '@nestjs/common';
import { z } from 'zod';
import { AuthService } from './auth.service.js';

const RegisterPasskeySchema = z.object({
  displayName: z.string().min(2).max(48),
  approxLat: z.number().min(-85).max(85),
  approxLng: z.number().min(-180).max(180),
  challenge: z.string().min(16),
  credentialId: z.string().min(8).max(256),
  publicKeyPem: z.string().min(32),
  algorithm: z.enum(['Ed25519', 'ES256']),
  signatureBase64Url: z.string().min(16),
  deviceLabel: z.string().min(2).max(64),
  attestation: z.object({
    deviceEnclaveId: z.string().min(8).max(128),
    platform: z.enum(['ios_app_attest', 'android_play_integrity', 'web_attested']),
    enclavePublicKeyPem: z.string().min(32),
    enclaveSignatureBase64Url: z.string().min(16),
  }),
});

const AuthenticatePasskeySchema = z.object({
  challenge: z.string().min(16),
  credentialId: z.string().min(8).max(256),
  signCount: z.number().int().positive(),
  signatureBase64Url: z.string().min(16),
  deviceEnclaveId: z.string().min(8).max(128),
});

const RefreshSessionSchema = z.object({
  refreshToken: z.string().min(20),
});

const OidcExchangeSchema = z.object({
  provider: z.enum(['apple', 'google']),
  oidcSubject: z.string().min(4).max(128),
  nonce: z.string().min(12).max(128),
  issuedAtUnixMs: z.number().int().positive(),
  providerAttestationHmac: z.string().length(64),
  displayName: z.string().min(2).max(48),
  approxLat: z.number().min(-85).max(85),
  approxLng: z.number().min(-180).max(180),
  deviceEnclaveId: z.string().min(8).max(128),
});

@Controller('v1/auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('passkey/challenge')
  @HttpCode(200)
  createChallenge() {
    return this.auth.issueWebAuthnChallenge();
  }

  @Post('passkey/register')
  async registerPasskey(@Body() body: unknown) {
    const parsed = RegisterPasskeySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'INVALID_PASSKEY_REGISTER_PAYLOAD',
        issues: parsed.error.issues,
      });
    }
    return this.auth.registerWithPasskey(parsed.data);
  }

  @Post('passkey/authenticate')
  @HttpCode(200)
  async authenticatePasskey(@Body() body: unknown) {
    const parsed = AuthenticatePasskeySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'INVALID_PASSKEY_ASSERTION_PAYLOAD',
        issues: parsed.error.issues,
      });
    }
    return this.auth.authenticateWithPasskey(parsed.data);
  }

  @Post('session/refresh')
  @HttpCode(200)
  async refreshSession(@Body() body: unknown) {
    const parsed = RefreshSessionSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('INVALID_REFRESH_PAYLOAD');
    }
    return this.auth.rotateSessionRefreshToken(parsed.data.refreshToken);
  }

  @Post('oidc/exchange')
  @HttpCode(200)
  async exchangeOidc(@Body() body: unknown) {
    const parsed = OidcExchangeSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('INVALID_OIDC_PAYLOAD');
    }
    return this.auth.exchangeVerifiedOidcToken(parsed.data);
  }
}
