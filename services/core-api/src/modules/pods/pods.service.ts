import {
  Inject,
  Injectable,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { constantTimeTokenEqual } from '@flare/shared';
import type { CoreApiConfig } from '../../common/config.js';
import { NatsEventBusService } from '../../common/nats-bus.service.js';
import { TelemetryService } from '../../common/telemetry.js';
import {
  CORE_CONTROL_STORE,
  type CoreControlStore,
  type PodEndgameCommitInput,
  type PodEndgameCommitResult,
} from '../../store/core-store.interface.js';
import { CORE_API_CONFIG } from '../auth/auth.service.js';

const FORBIDDEN_EPHEMERAL_KEYS = new Set([
  'chatmessages',
  'ephemeralstream',
  'transcript',
  'audiotranscript',
  'livetext',
  'unilateralvotes',
  'rawvotes',
  'targetuserids',
]);

function containsForbiddenEphemeralData(value: unknown, depth = 0): boolean {
  if (depth > 8 || value === null || typeof value !== 'object') {
    return false;
  }
  if (Array.isArray(value)) {
    return value.some((item) => containsForbiddenEphemeralData(item, depth + 1));
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const normalized = k.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (FORBIDDEN_EPHEMERAL_KEYS.has(normalized)) {
      return true;
    }
    if (containsForbiddenEphemeralData(v, depth + 1)) {
      return true;
    }
  }
  return false;
}

@Injectable()
export class PodsService {
  constructor(
    @Inject(CORE_CONTROL_STORE) private readonly store: CoreControlStore,
    @Inject(CORE_API_CONFIG) private readonly config: CoreApiConfig,
    private readonly telemetry: TelemetryService,
    private readonly nats: NatsEventBusService,
  ) {}

  verifyInternalServiceToken(providedToken: string | undefined): void {
    const trimmed = (providedToken ?? '').trim();
    if (!trimmed || !constantTimeTokenEqual(this.config.INTERNAL_SERVICE_AUTH_SECRET, trimmed)) {
      throw new UnauthorizedException('INTERNAL_SERVICE_AUTH_REQUIRED');
    }
  }

  assertZeroChatAndZeroUnilateralPayload(rawBody: unknown): void {
    if (containsForbiddenEphemeralData(rawBody)) {
      throw new UnprocessableEntityException(
        'ZERO_CHAT_AND_ZERO_UNILATERAL_STORAGE_FIREWALL_BLOCKED',
      );
    }
  }

  async commitPodEndgameSummary(
    input: PodEndgameCommitInput,
    nowUnixMs = Date.now(),
  ): Promise<PodEndgameCommitResult> {
    const result = await this.store.commitPodEndgame({
      ...input,
      committedAtUnixMs: input.committedAtUnixMs || nowUnixMs,
    });

    if (!result.alreadyCommitted) {
      this.telemetry.increment('flare_pods_endgame_committed_total');
      if (result.createdOrUpdatedSparks.length > 0) {
        await this.nats.publish(
          'flare.orbit.sparks.minted',
          input.podId,
          {
            podId: input.podId,
            sparkCount: result.createdOrUpdatedSparks.length,
            sparks: result.createdOrUpdatedSparks,
          },
          nowUnixMs,
        );
      }
    }
    return result;
  }

  async listMyMutualSparks(userId: string) {
    const connections = await this.store.listUserOrbitConnections(userId);
    const enriched = [];
    for (const conn of connections) {
      const peerId = conn.userAId === userId ? conn.userBId : conn.userAId;
      const peer = await this.store.getUserById(peerId);
      if (!peer || peer.isCryptoShredded) continue;
      enriched.push({
        connectionId: conn.connectionId,
        peerUserId: peer.userId,
        peerDisplayName: peer.displayName,
        orbitTier: conn.orbitTier,
        originPodId: conn.originPodId,
        mutualResonateCount: conn.mutualResonateCount,
        updatedAtUnixMs: conn.updatedAtUnixMs,
      });
    }
    return {
      zeroUnilateralExposureGuaranteed: true,
      connections: enriched,
    };
  }
}
