import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
} from '@nestjs/common';
import { z } from 'zod';
import { AuthService } from '../auth/auth.service.js';
import { PodsService } from './pods.service.js';

const PodEndgameCommitSchema = z
  .object({
    podId: z.string().min(4).max(64),
    isPhantomMirrorPod: z.boolean().default(false),
    quorumExtended: z.boolean().default(false),
    mutualSparkPairs: z
      .array(
        z.object({
          userAId: z.string().min(1).max(64),
          userBId: z.string().min(1).max(64),
        }),
      )
      .max(28)
      .default([]),
    participantDeltas: z
      .array(
        z.object({
          userId: z.string().min(1).max(64),
          podsParticipatedInc: z.number().int().min(0).max(1).default(1),
          resonatesCastCount: z.number().int().min(0).max(7),
          mutualResonatesCount: z.number().int().min(0).max(7),
          participatedQuorum: z.boolean().default(false),
          toxicityFlagsCount: z.number().int().min(0).max(20).default(0),
        }),
      )
      .max(12)
      .default([]),
    destroyedAtUnixMs: z.number().int().positive().optional(),
    remainingPodBytesRam: z.literal(0).optional(),
  })
  .strict();

@Controller('v1/pods')
export class PodsController {
  constructor(
    private readonly auth: AuthService,
    private readonly pods: PodsService,
  ) {}

  @Post('endgame/commit')
  @HttpCode(200)
  async commitPodEndgame(
    @Headers('x-flare-service-token') serviceToken: string | undefined,
    @Body() body: unknown,
  ) {
    this.pods.verifyInternalServiceToken(serviceToken);
    this.pods.assertZeroChatAndZeroUnilateralPayload(body);

    const parsed = PodEndgameCommitSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('INVALID_POD_ENDGAME_SUMMARY');
    }
    return this.pods.commitPodEndgameSummary({
      podId: parsed.data.podId,
      isPhantomMirrorPod: parsed.data.isPhantomMirrorPod,
      quorumExtended: parsed.data.quorumExtended,
      mutualSparkPairs: parsed.data.mutualSparkPairs,
      participantDeltas: parsed.data.participantDeltas,
      committedAtUnixMs: parsed.data.destroyedAtUnixMs ?? Date.now(),
    });
  }

  @Get('sparks')
  async getMyMutualSparks(@Headers('authorization') authHeader: string | undefined) {
    const claims = await this.auth.verifyActiveSessionPrincipal(authHeader);
    return this.pods.listMyMutualSparks(claims.sub);
  }
}
