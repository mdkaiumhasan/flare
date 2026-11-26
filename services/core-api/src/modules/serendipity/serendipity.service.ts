import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  calculateNextShowdownTime,
  computeCampusUnlockStatus,
  computeGlitchBeaconToken,
  computeGlitchCell,
  computeGoldenSplitBalance,
  createEphemeralPodPass,
  deriveGlitchEpochSlot,
  sealConstellationMemory,
  verifyAttestationChallenge,
} from '@flare/shared';
import type { CoreApiConfig } from '../../common/config.js';
import { NatsEventBusService } from '../../common/nats-bus.service.js';
import { TelemetryService } from '../../common/telemetry.js';
import {
  CORE_CONTROL_STORE,
  type CampusWaitlistEntity,
  type CityShowdownSessionEntity,
  type ConstellationMemoryEntity,
  type CoreControlStore,
  type CosmicGlitchEntity,
  type DistrictShowdownSummary,
  type EphemeralPodPassEntity,
} from '../../store/core-store.interface.js';
import { CORE_API_CONFIG } from '../auth/auth.service.js';

interface BeaconCacheEntry {
  readonly userId: string;
  readonly glitchToken: string;
  readonly cellId: string;
  readonly epochSlot: number;
  readonly recordedAtUnixMs: number;
}

@Injectable()
export class SerendipityService {
  // In-memory 12h beacon cache for real-time crossing detection
  private readonly recentBeaconsByToken = new Map<string, BeaconCacheEntry[]>();
  private readonly consumedGlitchNonces = new Map<string, number>();
  private static readonly MAX_BEACON_TOKENS = 4_096;

  constructor(
    @Inject(CORE_CONTROL_STORE) private readonly store: CoreControlStore,
    @Inject(CORE_API_CONFIG) private readonly config: CoreApiConfig,
    private readonly natsBus: NatsEventBusService,
    private readonly telemetry: TelemetryService,
  ) {}

  /**
   * Reports a blinded micro-hex beacon (r10, <15ft) with attestation verification.
   * If two users cross paths within the 12-hour epoch window, a Cosmic Glitch is born.
   */
  async reportGlitchBeacon(params: {
    readonly userId: string;
    readonly lat: number;
    readonly lng: number;
    readonly challengeNonce: string;
    readonly capturedAtUnixMs: number;
  }): Promise<{ recorded: boolean; glitchDiscovered: CosmicGlitchEntity | null }> {
    const nowMs = Date.now();
    const nonceValid = verifyAttestationChallenge(
      this.config.ATTESTATION_CHALLENGE_SECRET,
      params.challengeNonce,
      params.userId,
      15000,
      nowMs,
    );
    if (!nonceValid) {
      throw new ForbiddenException('INVALID_OR_EXPIRED_ATTESTATION_CHALLENGE');
    }
    if (this.consumedGlitchNonces.has(params.challengeNonce)) {
      throw new ConflictException('CHALLENGE_NONCE_ALREADY_CONSUMED');
    }
    if (this.consumedGlitchNonces.size >= SerendipityService.MAX_BEACON_TOKENS) {
      const oldest = this.consumedGlitchNonces.keys().next().value;
      if (oldest) this.consumedGlitchNonces.delete(oldest);
    }
    this.consumedGlitchNonces.set(params.challengeNonce, nowMs);

    const epochSlot = deriveGlitchEpochSlot(nowMs);
    const cell = computeGlitchCell(params.lat, params.lng);
    const token = computeGlitchBeaconToken(
      this.config.BLIND_HMAC_EPOCH_MASTER_KEY,
      epochSlot,
      cell.cellId,
    );

    const entry: BeaconCacheEntry = {
      userId: params.userId,
      glitchToken: token,
      cellId: cell.cellId,
      epochSlot,
      recordedAtUnixMs: nowMs,
    };

    const existingList = (this.recentBeaconsByToken.get(token) ?? []).filter(
      (b) => b.epochSlot === epochSlot,
    );
    let discoveredGlitch: CosmicGlitchEntity | null = null;

    // Check for prior visitors in this micro-hex in this 12h epoch
    for (const prior of existingList) {
      if (prior.userId !== params.userId && prior.epochSlot === epochSlot) {
        const [uA, uB] =
          prior.userId.toLowerCase() < params.userId.toLowerCase()
            ? [prior.userId, params.userId]
            : [params.userId, prior.userId];
        const glitchId = `glitch:${token.slice(0, 16)}:${uA}:${uB}`;
        const timeDelta = Math.abs(nowMs - prior.recordedAtUnixMs);

        const entity: CosmicGlitchEntity = {
          glitchId,
          userAId: uA,
          userBId: uB,
          spatialCellId: cell.cellId,
          epochSlot,
          timeDeltaMs: timeDelta,
          createdAtUnixMs: nowMs,
        };

        discoveredGlitch = await this.store.recordCosmicGlitch(entity);

        await this.natsBus.publish(
          'flare.orbit.glitch.discovered',
          randomUUID(),
          {
            glitchId: entity.glitchId,
            userAId: entity.userAId,
            userBId: entity.userBId,
            spatialCellId: entity.spatialCellId,
            timeDeltaMs: entity.timeDeltaMs,
            discoveredAtUnixMs: nowMs,
          },
          nowMs,
        );

        this.telemetry.increment('cosmic_glitches_discovered_total');
        break;
      }
    }

    if (this.recentBeaconsByToken.size >= SerendipityService.MAX_BEACON_TOKENS && !this.recentBeaconsByToken.has(token)) {
      const oldestToken = this.recentBeaconsByToken.keys().next().value;
      if (oldestToken) this.recentBeaconsByToken.delete(oldestToken);
    }
    existingList.push(entry);
    this.recentBeaconsByToken.set(token, existingList);

    return {
      recorded: true,
      glitchDiscovered: discoveredGlitch,
    };
  }

  async getGlitchesForUser(userId: string): Promise<readonly CosmicGlitchEntity[]> {
    return this.store.getCosmicGlitchesForUser(userId);
  }

  /**
   * Retrieves or initializes tonight's 9:09 PM City Showdown for a given metro code.
   */
  async getOrScheduleShowdown(metroCode: string): Promise<CityShowdownSessionEntity> {
    const cleanMetro = metroCode.trim().toLowerCase();
    const nowMs = Date.now();
    const existing = await this.store.getActiveCityShowdown(cleanMetro, nowMs);
    if (existing) return existing;

    // Default UTC offset for US Central (Austin) = -6
    const utcOffset = cleanMetro === 'ca-tor' || cleanMetro === 'us-nyc' ? -5 : cleanMetro === 'us-lax' || cleanMetro === 'ca-van' ? -8 : -6;
    const sched = calculateNextShowdownTime(utcOffset, nowMs);

    const newSession: CityShowdownSessionEntity = {
      showdownId: `shw_${cleanMetro}_${sched.scheduledAtUnixMs}`,
      metroCode: cleanMetro,
      promptText: 'Late-night diner coffee or 6 AM espresso bar?',
      choiceALabel: 'Late-Night Diner Coffee',
      choiceBLabel: '6 AM Espresso Bar',
      scheduledAtUnixMs: sched.scheduledAtUnixMs,
      closesAtUnixMs: sched.closesAtUnixMs,
      votesA: 0,
      votesB: 0,
      goldenSplitBalance: 1.0,
      isActive: true,
      createdAtUnixMs: nowMs,
    };

    return this.store.createCityShowdownSession(newSession);
  }

  async castShowdownVote(
    userId: string,
    showdownId: string,
    districtId: string,
    selectedChoice: 'A' | 'B',
  ): Promise<{ showdown: CityShowdownSessionEntity; goldenBalanceScore: number }> {
    const nowMs = Date.now();
    let result: { showdown: CityShowdownSessionEntity; goldenBalanceScore: number };
    try {
      result = await this.store.castCityShowdownVote({
        voteId: randomUUID(),
        showdownId,
        userId,
        districtId,
        selectedChoice,
        nowUnixMs: nowMs,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('SHOWDOWN_NOT_FOUND')) {
        throw new NotFoundException('SHOWDOWN_NOT_FOUND');
      }
      if (msg.includes('ALREADY_VOTED') || msg.includes('uq_showdown_user_vote')) {
        throw new ConflictException('ALREADY_VOTED');
      }
      throw err;
    }

    await this.natsBus.publish(
      'flare.showdown.countdown',
      randomUUID(),
      {
        showdownId,
        votesA: result.showdown.votesA,
        votesB: result.showdown.votesB,
        goldenBalanceScore: result.goldenBalanceScore,
        timestampUnixMs: nowMs,
      },
      nowMs,
    );

    this.telemetry.increment('city_showdown_votes_total');
    return result;
  }

  async getShowdownHeatmap(showdownId: string): Promise<readonly DistrictShowdownSummary[]> {
    return this.store.getCityShowdownHeatmap(showdownId);
  }

  /**
   * Seals episodic memory into the user's private Constellation vault using AES-256-GCM.
   */
  async sealMemory(
    userId: string,
    peerUserId: string,
    memoryKind: 'cosmic_glitch' | 'soundtrack_sync' | 'safe_haven_meetup' | 'pod_communion',
    venueName: string | undefined,
    spatialCellId: string,
    reflectionsText: string | undefined,
  ): Promise<ConstellationMemoryEntity> {
    const memoryId = `mem_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const nowMs = Date.now();

    // Derive per-user vault key using the user's shreddable wrappedUserMasterDek
    const owner = await this.store.getUserById(userId);
    if (!owner || owner.isCryptoShredded) {
      throw new ForbiddenException('USER_CRYPTO_SHREDDED_OR_NOT_FOUND');
    }
    const userSalt = `${userId}:${owner.wrappedUserMasterDek}`;
    const sealed = sealConstellationMemory(
      this.config.CONSTELLATION_KMS_MASTER_KEY,
      userSalt,
      {
        memoryId,
        userAId: userId,
        userBId: peerUserId,
        memoryKind,
        venueName,
        spatialCellId,
        reflectionsText,
        recordedAtUnixMs: nowMs,
      },
    );

    const entity: ConstellationMemoryEntity = {
      memoryId,
      userId,
      peerUserId,
      memoryKind,
      venueName: venueName ?? null,
      spatialCellId,
      encryptedPayloadB64: sealed.encryptedPayloadB64,
      kmsKeyVersion: sealed.kmsKeyVersion,
      ivHex: sealed.ivHex,
      authTagHex: sealed.authTagHex,
      isCryptoShredded: false,
      createdAtUnixMs: nowMs,
    };

    const saved = await this.store.saveConstellationMemory(entity);
    this.telemetry.increment('constellation_memories_sealed_total');
    return saved;
  }

  async getMemoriesForUser(userId: string): Promise<readonly ConstellationMemoryEntity[]> {
    return this.store.getConstellationMemoriesForUser(userId);
  }

  async shredMemories(userId: string): Promise<{ shreddedCount: number }> {
    const count = await this.store.shredConstellationMemories(userId, Date.now());
    this.telemetry.increment('constellation_memories_shredded_total', count);
    return { shreddedCount: count };
  }

  /**
   * Generates a 60-second single-use Ephemeral Pod Pass.
   */
  async createPodPass(
    issuerUserId: string,
    targetPodId: string,
  ): Promise<{ passId: string; passToken: string; expiresAtUnixMs: number }> {
    const nowMs = Date.now();
    const passData = createEphemeralPodPass(issuerUserId, targetPodId, 60000, nowMs);

    const entity: EphemeralPodPassEntity = {
      passId: passData.passId,
      issuerUserId,
      targetPodId,
      passTokenHash: passData.passTokenHash,
      isRedeemed: false,
      expiresAtUnixMs: passData.expiresAtUnixMs,
      createdAtUnixMs: nowMs,
    };

    await this.store.createEphemeralPodPass(entity);
    this.telemetry.increment('ephemeral_pod_passes_created_total');
    return {
      passId: entity.passId,
      passToken: passData.passToken,
      expiresAtUnixMs: entity.expiresAtUnixMs,
    };
  }

  async redeemPodPass(
    redeemerUserId: string,
    submittedPassToken: string,
  ): Promise<{ success: boolean; pass: EphemeralPodPassEntity | null; reason?: string }> {
    const { createHash } = await import('node:crypto');
    const hash = createHash('sha256').update(submittedPassToken.trim(), 'utf8').digest('hex');
    const nowMs = Date.now();
    const result = await this.store.redeemEphemeralPodPass(hash, redeemerUserId, nowMs);
    if (!result.success) {
      throw new BadRequestException(result.reason ?? 'PASS_REDEMPTION_FAILED');
    }
    this.telemetry.increment('ephemeral_pod_passes_redeemed_total');
    return result;
  }

  async getCampusWaitlistStatus(campusDomain: string): Promise<CampusWaitlistEntity & { unlockRatio: number }> {
    const status = await this.store.getCampusWaitlistStatus(campusDomain);
    const progress = computeCampusUnlockStatus(
      status.campusDomain,
      status.verifiedStudentCount,
      status.unlockThreshold,
    );
    return {
      ...status,
      unlockRatio: progress.unlockRatio,
    };
  }

  async incrementCampusWaitlist(campusDomain: string): Promise<CampusWaitlistEntity & { unlockRatio: number }> {
    const updated = await this.store.incrementCampusWaitlist(campusDomain);
    const progress = computeCampusUnlockStatus(
      updated.campusDomain,
      updated.verifiedStudentCount,
      updated.unlockThreshold,
    );
    return {
      ...updated,
      unlockRatio: progress.unlockRatio,
    };
  }
}
