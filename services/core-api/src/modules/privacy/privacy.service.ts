import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import type { CoreApiConfig } from '../../common/config.js';
import { NatsEventBusService } from '../../common/nats-bus.service.js';
import { TelemetryService } from '../../common/telemetry.js';
import {
  CORE_CONTROL_STORE,
  type CoreControlStore,
  type PrivacyJurisdiction,
} from '../../store/core-store.interface.js';
import { CORE_API_CONFIG } from '../auth/auth.service.js';

@Injectable()
export class PrivacyService {
  constructor(
    @Inject(CORE_CONTROL_STORE) private readonly store: CoreControlStore,
    @Inject(CORE_API_CONFIG) private readonly config: CoreApiConfig,
    private readonly nats: NatsEventBusService,
    private readonly telemetry: TelemetryService,
  ) {}

  async recordConsent(
    userId: string,
    params: {
      jurisdiction: PrivacyJurisdiction;
      policyVersion: string;
      spatialFuzzingAcknowledged: boolean;
    },
    nowUnixMs = Date.now(),
  ) {
    const user = await this.store.getUserById(userId);
    if (!user || user.isCryptoShredded) {
      throw new NotFoundException('USER_NOT_FOUND');
    }
    return this.store.recordPrivacyConsent({
      consentId: randomUUID(),
      userId,
      jurisdiction: params.jurisdiction,
      policyVersion: params.policyVersion,
      spatialFuzzingAcknowledged: params.spatialFuzzingAcknowledged,
      grantedAtUnixMs: nowUnixMs,
    });
  }

  async exportTransparencyDossier(userId: string, nowUnixMs = Date.now()) {
    const user = await this.store.getUserById(userId);
    if (!user || user.isCryptoShredded) {
      throw new NotFoundException('USER_NOT_FOUND_OR_ALREADY_SHREDDED');
    }
    const consents = await this.store.listPrivacyConsents(userId);
    return {
      exportedAtUnixMs: nowUnixMs,
      dataMinimizationGuarantees: {
        rawGpsCoordinatesStored: false,
        plaintextStudentEmailStored: false,
        governmentIdDocumentsStored: false,
        ephemeralPodChatStoredOnDisk: false,
      },
      profile: {
        userId: user.userId,
        displayName: user.displayName,
        homeMetroCellR5: user.homeMetroCellR5,
        isVerifiedAdult: user.isVerifiedAdult,
        campusDomain: user.campusDomain,
        createdAtUnixMs: user.createdAtUnixMs,
      },
      consents,
    };
  }

  /**
   * CCPA / PIPEDA 1-Click Crypto-Shredding:
   * Permanently destroys the user's master encryption key, revokes all credentials & sessions,
   * emits async NATS purge across Valkey/Qdrant/R2, and issues a signed cryptographic erasure receipt.
   */
  async executeRightToErasure(
    userId: string,
    jurisdiction: PrivacyJurisdiction,
    nowUnixMs = Date.now(),
  ) {
    const existingReceipt = await this.store.getCryptoShredReceipt(userId);
    if (existingReceipt) {
      throw new ConflictException('USER_ALREADY_CRYPTO_SHREDDED');
    }

    const user = await this.store.getUserById(userId);
    if (!user) {
      throw new NotFoundException('USER_NOT_FOUND');
    }

    const shreddedKeyFingerprint = createHash('sha256')
      .update(user.wrappedUserMasterDek, 'utf8')
      .digest('hex');

    const receiptId = randomUUID();
    const receiptSignature = createHmac(
      'sha256',
      Buffer.from(this.config.CONSTELLATION_KMS_MASTER_KEY, 'hex'),
    )
      .update(`crypto-shred:v1:${receiptId}:${userId}:${jurisdiction}:${shreddedKeyFingerprint}:${nowUnixMs}`, 'utf8')
      .digest('hex');

    const receipt = await this.store.executeCryptoShred({
      receiptId,
      userId,
      jurisdiction,
      shreddedKeyFingerprint,
      receiptSignature,
      executedAtUnixMs: nowUnixMs,
    });

    await this.nats.publish(
      'flare.privacy.user.shredded',
      receiptId,
      {
        userId,
        jurisdiction,
        shreddedKeyFingerprint,
        purgeTargets: ['valkey_ephemeral', 'qdrant_vectors', 'r2_constellation_vault'],
      },
      nowUnixMs,
    );

    this.telemetry.increment('flare_crypto_shred_executions_total');
    return receipt;
  }
}
