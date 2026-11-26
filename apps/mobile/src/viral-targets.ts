/**
 * Native Viral Targets (iOS Instant App Clip & Dynamic Island Live Activities)
 *
 * Implements:
 * - iOS Instant App Clip binary packaging guard (<15MB hard boundary constraint)
 * - 60-second single-use cryptographic Pod Pass generation & redemption without full app install
 * - Dynamic Island & Lock Screen Live Activities state machine using canonical @flare/ui-tokens icons
 */

import type { FlareIconName } from '@flare/ui-tokens';
import {
  createEphemeralPodPass,
  verifyPodPassRedemption,
  type EphemeralPodPassData,
} from '@flare/shared';

export interface AppClipMetadata {
  readonly bundleId: string;
  readonly binarySizeBytes: number;
  readonly maxAllowedSizeBytes: 15728640; // 15MB = 15 * 1024 * 1024 bytes
  readonly isWithinInstantAppClipLimit: boolean;
  readonly ephemeralPassSupported: boolean;
}

export class IosInstantAppClipController {
  private readonly redeemedPasses = new Set<string>();

  public validateClipPackage(binarySizeBytes: number): AppClipMetadata {
    const maxLimit: 15728640 = 15728640;
    return {
      bundleId: 'app.flare.instantclip',
      binarySizeBytes,
      maxAllowedSizeBytes: maxLimit,
      isWithinInstantAppClipLimit: binarySizeBytes > 0 && binarySizeBytes <= maxLimit,
      ephemeralPassSupported: true,
    };
  }

  public parseAppClipInvocationUrl(url: string): { podId: string | null; passToken: string | null } {
    try {
      const parsed = new URL(url);
      const podId = parsed.searchParams.get('pod');
      const passToken = parsed.searchParams.get('pass');
      return { podId, passToken };
    } catch {
      return { podId: null, passToken: null };
    }
  }

  public mintClipInvitationPass(issuerUserId: string, podId: string, nowMs = Date.now()): {
    readonly pass: EphemeralPodPassData;
    readonly invocationUrl: string;
  } {
    const pass = createEphemeralPodPass(issuerUserId, podId, 60_000, nowMs);
    const invocationUrl = `https://flare.app/clip?pod=${encodeURIComponent(podId)}&pass=${encodeURIComponent(pass.passToken)}`;
    return { pass, invocationUrl };
  }

  public redeemClipInvitationPass(
    submittedPassToken: string,
    passRecord: Pick<EphemeralPodPassData, 'passId' | 'passTokenHash' | 'expiresAtUnixMs'>,
    nowMs = Date.now(),
  ): { readonly isValid: boolean; readonly reason?: string } {
    const alreadyRedeemed = this.redeemedPasses.has(passRecord.passId);
    const check = verifyPodPassRedemption(
      submittedPassToken,
      passRecord.passTokenHash,
      passRecord.expiresAtUnixMs,
      alreadyRedeemed,
      nowMs,
    );
    if (check.isValid) {
      this.redeemedPasses.add(passRecord.passId);
    }
    return check;
  }
}

export type DynamicIslandState =
  | 'STANDBY'
  | 'POD_ACTIVE'
  | 'QUORUM_LOCKED'
  | 'SHOWDOWN_COUNTDOWN'
  | 'RESCUE_ALIBI_INCOMING';

export interface DynamicIslandAttributes {
  readonly state: DynamicIslandState;
  readonly title: string;
  readonly subtitle: string;
  readonly remainingSeconds: number;
  readonly progressPercent: number;
  readonly leadingIcon: FlareIconName;
  readonly trailingIcon: FlareIconName;
}

export class IosDynamicIslandController {
  public createPodActivity(_podId: string, remainingSeconds: number): DynamicIslandAttributes {
    const totalPodSeconds = 2700; // 45 minutes
    const progress = Math.max(
      0,
      Math.min(100, Math.round(((totalPodSeconds - remainingSeconds) / totalPodSeconds) * 100)),
    );
    return {
      state: 'POD_ACTIVE',
      title: 'Collision Pod Active',
      subtitle: `${Math.ceil(remainingSeconds / 60)}m remaining`,
      remainingSeconds,
      progressPercent: progress,
      leadingIcon: 'pod-campfire',
      trailingIcon: 'heartbeat-quorum',
    };
  }

  public applyQuorumResonanceLock(currentRemainingSeconds: number): DynamicIslandAttributes {
    const extendedSeconds = currentRemainingSeconds + 900; // +15m Group Resonance Lock
    return {
      state: 'QUORUM_LOCKED',
      title: 'Group Resonance Locked (+15m)',
      subtitle: `${Math.ceil(extendedSeconds / 60)}m remaining`,
      remainingSeconds: extendedSeconds,
      progressPercent: 100,
      leadingIcon: 'heartbeat-quorum',
      trailingIcon: 'resonate-bolt',
    };
  }

  public createShowdownCountdown(remainingSeconds: number): DynamicIslandAttributes {
    return {
      state: 'SHOWDOWN_COUNTDOWN',
      title: '9:09 Showdown Approaching',
      subtitle: `${Math.ceil(remainingSeconds / 60)}m to voting lock`,
      remainingSeconds,
      progressPercent: Math.max(0, Math.min(100, Math.round((remainingSeconds / 3600) * 100))),
      leadingIcon: 'showdown-pulse',
      trailingIcon: 'flare-emit',
    };
  }

  public createAlibiIncomingActivity(callerLabel: string): DynamicIslandAttributes {
    return {
      state: 'RESCUE_ALIBI_INCOMING',
      title: callerLabel,
      subtitle: 'Incoming Audio Call',
      remainingSeconds: 30,
      progressPercent: 100,
      leadingIcon: 'alibi-rescue-call',
      trailingIcon: 'human-attested-shield',
    };
  }
}
