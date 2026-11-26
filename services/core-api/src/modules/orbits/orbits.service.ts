import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHmac, randomUUID } from 'node:crypto';
import { AlibiPersona, OrbitTier, type AlibiPersonaCode } from '@flare/proto';
import {
  DUNBAR_INNER_ORBIT_MAX,
  DUNBAR_OUTER_ORBIT_MAX,
  constantTimeTokenEqual,
  haversineDistanceMeters,
  selectIsochroneSafeHavenMidpoint,
  verifyAttestationChallenge,
} from '@flare/shared';
import type { CoreApiConfig } from '../../common/config.js';
import { NatsEventBusService } from '../../common/nats-bus.service.js';
import { TelemetryService } from '../../common/telemetry.js';
import {
  CORE_CONTROL_STORE,
  type CoreControlStore,
  type GuardianCheckinSessionEntity,
} from '../../store/core-store.interface.js';
import { CORE_API_CONFIG } from '../auth/auth.service.js';

const MAX_CONSUMED_ARRIVAL_NONCES = 10_000;

const ALIBI_PERSONA_OPENINGS: Readonly<
  Record<number, { readonly defaultCallerLabel: string; readonly openingLine: string }>
> = {
  [AlibiPersona.ALIBI_PERSONA_CONCERNED_MOM]: {
    defaultCallerLabel: 'Mom',
    openingLine: 'Hey sweetheart, sorry to interrupt — can you step outside and call me right now? It is urgent.',
  },
  [AlibiPersona.ALIBI_PERSONA_LOCKED_OUT_ROOMMATE]: {
    defaultCallerLabel: 'Alex (Roommate)',
    openingLine: 'Hey, I am locked outside the apartment with groceries and my phone is at 3%, can you head back now?',
  },
  [AlibiPersona.ALIBI_PERSONA_URGENT_TEAM_LEAD]: {
    defaultCallerLabel: 'Jordan (On-Call Lead)',
    openingLine: 'Hey, production paging alert just fired and we need your key to roll back — can you jump on right away?',
  },
};

export interface AlibiCallkitDispatchBundle {
  readonly sessionId: string;
  readonly userId: string;
  readonly persona: AlibiPersonaCode;
  readonly callerDisplayLabel: string;
  readonly delaySeconds: number;
  readonly callkitTriggerToken: string;
  readonly openingTranscript: string;
  readonly openingSsml: string;
  readonly expiresAtUnixMs: number;
}

@Injectable()
export class OrbitsService {
  private readonly consumedArrivalNonces = new Map<string, number>();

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

  /**
   * Phase 7.1 — Zero-Clout Concentric Orbit Graph.
   * Never exposes public follower counts or whether a peer has unilaterally nominated the caller!
   */
  async getConcentricOrbitGraph(userId: string) {
    const connections = await this.store.listUserOrbitConnections(userId);
    const innerOrbit = [];
    const outerOrbit = [];
    const pendingSparks = [];

    for (const conn of connections) {
      const callerIsA = conn.userAId === userId;
      const peerId = callerIsA ? conn.userBId : conn.userAId;
      const peer = await this.store.getUserById(peerId);
      if (!peer || peer.isCryptoShredded) continue;

      // Strictly expose ONLY caller's own nomination bit (0% unilateral leak!)
      const myInnerNominationActive = callerIsA
        ? Boolean(conn.innerNominatedByA)
        : Boolean(conn.innerNominatedByB);

      const entry = {
        connectionId: conn.connectionId,
        peerUserId: peer.userId,
        peerDisplayName: peer.displayName,
        orbitTier: conn.orbitTier,
        originPodId: conn.originPodId,
        mutualResonateCount: conn.mutualResonateCount,
        verifiedIrlMeetups: conn.verifiedIrlMeetups ?? 0,
        myInnerNominationActive,
        updatedAtUnixMs: conn.updatedAtUnixMs,
      };

      if (conn.orbitTier === OrbitTier.ORBIT_TIER_INNER_ORBIT) {
        innerOrbit.push(entry);
      } else if (conn.orbitTier === OrbitTier.ORBIT_TIER_OUTER_ORBIT) {
        outerOrbit.push(entry);
      } else {
        pendingSparks.push(entry);
      }
    }

    return {
      publicFollowerCountExposed: false,
      dunbarLimits: {
        innerUsed: innerOrbit.length,
        innerMax: DUNBAR_INNER_ORBIT_MAX,
        outerUsed: outerOrbit.length,
        outerMax: DUNBAR_OUTER_ORBIT_MAX,
      },
      innerOrbit,
      outerOrbit,
      pendingSparks,
    };
  }

  async nominatePeerForInnerOrbit(callerUserId: string, peerUserId: string, nowUnixMs = Date.now()) {
    if (callerUserId === peerUserId) {
      throw new BadRequestException('ORBIT_SELF_CONNECTION_FORBIDDEN');
    }
    try {
      const res = await this.store.nominateInnerOrbit(callerUserId, peerUserId, nowUnixMs);
      if (res.promotedToInnerOrbit) {
        this.telemetry.increment('flare_orbits_inner_promotions_total');
        await this.nats.publish(
          'flare.orbit.tier.updated',
          res.connectionId,
          {
            userAId: callerUserId < peerUserId ? callerUserId : peerUserId,
            userBId: callerUserId < peerUserId ? peerUserId : callerUserId,
            orbitTier: OrbitTier.ORBIT_TIER_INNER_ORBIT,
            updatedAtUnixMs: nowUnixMs,
          },
          nowUnixMs,
        );
      }
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'ORBIT_CONNECTION_NOT_FOUND') {
        throw new NotFoundException('ORBIT_CONNECTION_NOT_FOUND');
      }
      if (msg === 'DUNBAR_INNER_ORBIT_CAP_REACHED') {
        throw new ConflictException('DUNBAR_INNER_ORBIT_CAP_REACHED');
      }
      throw err;
    }
  }

  async manageOrbitConnection(
    callerUserId: string,
    peerUserId: string,
    mode: 'DEMOTE_TO_OUTER' | 'REMOVE',
    nowUnixMs = Date.now(),
  ) {
    const ok = await this.store.demoteOrRemoveOrbitConnection(callerUserId, peerUserId, mode, nowUnixMs);
    if (!ok) {
      throw new NotFoundException('ORBIT_CONNECTION_NOT_FOUND');
    }
    await this.nats.publish(
      'flare.orbit.tier.updated',
      `${callerUserId}:${peerUserId}`,
      {
        userAId: callerUserId < peerUserId ? callerUserId : peerUserId,
        userBId: callerUserId < peerUserId ? peerUserId : callerUserId,
        orbitTier: mode === 'REMOVE' ? OrbitTier.ORBIT_TIER_UNSPECIFIED : OrbitTier.ORBIT_TIER_OUTER_ORBIT,
        updatedAtUnixMs: nowUnixMs,
      },
      nowUnixMs,
    );
    return { updated: true, mode };
  }

  /**
   * Phase 7.3 — Verified Safe-Haven Partner Catalog & Isochrone Fair-Midpoint Solver.
   */
  async listVerifiedSafeHavens(metroCode?: string) {
    const venues = await this.store.listSafeHavenVenues(metroCode);
    return { venues };
  }

  async computePersonalizedSafeHavenMidpoint(input: {
    userAId: string;
    userALat: number;
    userALng: number;
    userBId: string;
    userBLat: number;
    userBLng: number;
    adverseWeatherSeverity?: number;
    localHour24: number;
  }) {
    const [uA, uB] = await Promise.all([
      this.store.getUserById(input.userAId),
      this.store.getUserById(input.userBId),
    ]);
    if (!uA || uA.isCryptoShredded || !uB || uB.isCryptoShredded) {
      throw new NotFoundException('ORBIT_PARTICIPANT_NOT_FOUND');
    }
    const conns = await this.store.listUserOrbitConnections(input.userAId);
    const tie = conns.find((c) => c.userAId === input.userBId || c.userBId === input.userBId);
    if (!tie) {
      throw new ForbiddenException('OPEN_DOOR_REQUIRES_MUTUAL_ORBIT_TIE');
    }

    const venues = await this.store.listSafeHavenVenues();
    const solved = selectIsochroneSafeHavenMidpoint({
      userALat: input.userALat,
      userALng: input.userALng,
      userBLat: input.userBLat,
      userBLng: input.userBLng,
      orbitTier: tie.orbitTier,
      mutualResonates: tie.mutualResonateCount,
      minTrustAura: Math.min(uA.trustAura, uB.trustAura),
      adverseWeatherSeverity: input.adverseWeatherSeverity ?? 0,
      localHour24: input.localHour24,
      venues,
    });
    if (!solved) {
      throw new NotFoundException('NO_SAFE_HAVEN_AVAILABLE_IN_METRO');
    }
    return solved;
  }

  async verifyDualSafeHavenArrival(
    callerUserId: string,
    input: {
      meetupKey: string;
      peerUserId: string;
      venueId: string;
      attestedLat: number;
      attestedLng: number;
      challengeNonce: string;
      capturedAtUnixMs: number;
    },
    nowUnixMs = Date.now(),
  ) {
    const ageMs = nowUnixMs - input.capturedAtUnixMs;
    if (!Number.isFinite(ageMs) || ageMs < -2_000 || ageMs > 10_000) {
      throw new BadRequestException('SAFE_HAVEN_CAPTURE_STALE');
    }
    if (
      !verifyAttestationChallenge(
        this.config.ATTESTATION_CHALLENGE_SECRET,
        input.challengeNonce,
        callerUserId,
        15_000,
        nowUnixMs,
      )
    ) {
      throw new UnauthorizedException('SAFE_HAVEN_ATTESTATION_INVALID');
    }
    this.consumeArrivalNonceOrThrow(input.challengeNonce, nowUnixMs);

    const venue = await this.store.getSafeHavenVenueById(input.venueId);
    if (!venue || !venue.staffVerifiedSafe) {
      throw new NotFoundException('SAFE_HAVEN_VENUE_NOT_FOUND');
    }

    // Verify physical arrival within 350m of the Safe-Haven public storefront, then discard raw GPS!
    const distMeters = haversineDistanceMeters(
      input.attestedLat,
      input.attestedLng,
      venue.publicLat,
      venue.publicLng,
    );
    if (distMeters > 350) {
      throw new ForbiddenException('SAFE_HAVEN_ARRIVAL_OUT_OF_RANGE');
    }

    try {
      const arrival = await this.store.recordSafeHavenArrival({
        meetupKey: input.meetupKey,
        callerUserId,
        peerUserId: input.peerUserId,
        venueId: venue.venueId,
        nowUnixMs,
      });
      if (arrival.bothArrived) {
        this.telemetry.increment('flare_safe_haven_verified_meetups_total');
        await this.nats.publish(
          'flare.orbit.irl.completed',
          input.meetupKey,
          {
            meetupKey: input.meetupKey,
            venueId: venue.venueId,
            userAId: callerUserId < input.peerUserId ? callerUserId : input.peerUserId,
            userBId: callerUserId < input.peerUserId ? input.peerUserId : callerUserId,
            promotedToOuterOrbit: arrival.promotedToOuterOrbit,
            completedAtUnixMs: nowUnixMs,
          },
          nowUnixMs,
        );
      }
      return arrival;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'ORBIT_CONNECTION_NOT_FOUND') {
        throw new ForbiddenException('SAFE_HAVEN_ARRIVAL_REQUIRES_ORBIT_TIE');
      }
      if (msg === 'MEETUP_KEY_CONFLICT') {
        throw new ConflictException('SAFE_HAVEN_MEETUP_KEY_CONFLICT');
      }
      throw err;
    }
  }

  /**
   * Phase 7.4a — Discreet 1-Tap `CallKit` Alibi Rescue Call Trigger.
   * Mints signed VoIP CallKit trigger token & delivers private rescue call strictly to caller's own device.
   */
  async triggerAlibiRescueCall(
    userId: string,
    input: {
      persona?: AlibiPersonaCode;
      delaySeconds?: number;
      callerDisplayLabel?: string;
    },
    nowUnixMs = Date.now(),
  ): Promise<AlibiCallkitDispatchBundle> {
    if (/[:|\s]/.test(userId)) {
      throw new BadRequestException('INVALID_USER_ID');
    }
    const persona: AlibiPersonaCode =
      input.persona && ALIBI_PERSONA_OPENINGS[input.persona]
        ? input.persona
        : AlibiPersona.ALIBI_PERSONA_LOCKED_OUT_ROOMMATE;
    const tpl = ALIBI_PERSONA_OPENINGS[persona]!;
    const delaySeconds = Math.max(0, Math.min(120, Math.trunc(input.delaySeconds ?? 8)));
    const sessionId = `alibi_${randomUUID().replace(/-/g, '')}`;
    const expiresAtUnixMs = nowUnixMs + 10 * 60 * 1000;
    const callerDisplayLabel =
      (input.callerDisplayLabel ?? '').trim().slice(0, 64) || tpl.defaultCallerLabel;

    const callkitTriggerToken = createHmac(
      'sha256',
      Buffer.from(this.config.ALIBI_CALLKIT_SIGNING_SECRET, 'hex'),
    )
      .update(
        `alibi-callkit:v1:${sessionId}:${userId}:${persona}:${delaySeconds}:${expiresAtUnixMs}`,
        'utf8',
      )
      .digest('hex');

    const escaped = tpl.openingLine
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

    const bundle: AlibiCallkitDispatchBundle = {
      sessionId,
      userId,
      persona,
      callerDisplayLabel,
      delaySeconds,
      callkitTriggerToken,
      openingTranscript: tpl.openingLine,
      openingSsml: `<speak><prosody rate="1.05" pitch="+2%">${escaped}</prosody></speak>`,
      expiresAtUnixMs,
    };

    this.telemetry.increment('flare_safety_alibi_rescue_calls_total');
    await this.nats.publish(
      'flare.safety.alibi.triggered',
      sessionId,
      bundle as unknown as Record<string, unknown>,
      nowUnixMs,
    );
    return bundle;
  }

  /**
   * Phase 7.4b — Live `Guardian` Check-In Dead-Man's Switch.
   * Strictly verifies that every designated guardian is an active `INNER_ORBIT` peer (anti-stalking!).
   */
  async armGuardianCheckin(
    userId: string,
    input: {
      safeHavenVenueId: string;
      guardianUserIds: readonly string[];
      checkinIntervalMinutes: number;
      alibiPersona?: AlibiPersonaCode;
    },
    nowUnixMs = Date.now(),
  ): Promise<GuardianCheckinSessionEntity> {
    const venue = await this.store.getSafeHavenVenueById(input.safeHavenVenueId);
    if (!venue || !venue.staffVerifiedSafe) {
      throw new NotFoundException('SAFE_HAVEN_VENUE_NOT_FOUND');
    }

    const dedupGuardians = [...new Set(input.guardianUserIds.map((g) => g.trim()).filter(Boolean))];
    if (dedupGuardians.length === 0 || dedupGuardians.length > 3) {
      throw new BadRequestException('GUARDIAN_COUNT_MUST_BE_1_TO_3');
    }

    const myConns = await this.store.listUserOrbitConnections(userId);
    const innerPeerSet = new Set<string>();
    for (const c of myConns) {
      if (c.orbitTier === OrbitTier.ORBIT_TIER_INNER_ORBIT) {
        innerPeerSet.add(c.userAId === userId ? c.userBId : c.userAId);
      }
    }
    for (const gid of dedupGuardians) {
      if (!innerPeerSet.has(gid)) {
        throw new ForbiddenException('GUARDIAN_MUST_BE_INNER_ORBIT_PEER');
      }
      const gUser = await this.store.getUserById(gid);
      if (!gUser || gUser.isCryptoShredded) {
        throw new ForbiddenException('GUARDIAN_MUST_BE_INNER_ORBIT_PEER');
      }
    }

    const intervalSec = Math.max(300, Math.min(7200, Math.trunc(input.checkinIntervalMinutes * 60)));
    const persona: AlibiPersonaCode =
      input.alibiPersona && ALIBI_PERSONA_OPENINGS[input.alibiPersona]
        ? input.alibiPersona
        : AlibiPersona.ALIBI_PERSONA_CONCERNED_MOM;

    const session: GuardianCheckinSessionEntity = {
      guardianSessionId: randomUUID(),
      userId,
      safeHavenVenueId: venue.venueId,
      safeHavenVenueName: venue.venueName,
      safeHavenCellId: venue.spatialCellId,
      guardianUserIds: dedupGuardians,
      status: 'ARMED',
      checkinIntervalSec: intervalSec,
      alibiPersona: persona,
      nextDeadlineUnixMs: nowUnixMs + intervalSec * 1000,
      createdAtUnixMs: nowUnixMs,
      lastCheckedInUnixMs: nowUnixMs,
      resolvedAtUnixMs: null,
    };

    const created = await this.store.createGuardianSession(session);
    this.telemetry.increment('flare_safety_guardian_sessions_armed_total');
    return created;
  }

  async checkinGuardian(userId: string, guardianSessionId: string, nowUnixMs = Date.now()) {
    try {
      return await this.store.checkinGuardianSession(guardianSessionId, userId, nowUnixMs);
    } catch {
      throw new NotFoundException('GUARDIAN_SESSION_NOT_ARMED_OR_NOT_FOUND');
    }
  }

  async disarmGuardian(userId: string, guardianSessionId: string, nowUnixMs = Date.now()) {
    try {
      return await this.store.disarmGuardianSession(guardianSessionId, userId, nowUnixMs);
    } catch {
      throw new NotFoundException('GUARDIAN_SESSION_NOT_FOUND');
    }
  }

  async evaluateGuardianEscalations(nowUnixMs = Date.now()) {
    const expired = await this.store.escalateExpiredGuardianSessions(nowUnixMs);
    const alerts = [];
    for (const sess of expired) {
      const user = await this.store.getUserById(sess.userId);
      if (!user || user.isCryptoShredded) continue;

      // 1. Auto-dispatch immediate (delay=0s) CallKit Alibi Rescue Call to the user's device
      const rescueCall = await this.triggerAlibiRescueCall(
        sess.userId,
        { persona: sess.alibiPersona, delaySeconds: 0 },
        nowUnixMs,
      );

      // 2. Notify ONLY designated Inner Orbit guardians with public Safe-Haven venue (zero raw GPS trail!)
      const alertPayload = {
        guardianSessionId: sess.guardianSessionId,
        protectedUserId: sess.userId,
        protectedDisplayName: user.displayName,
        safeHavenVenueId: sess.safeHavenVenueId,
        safeHavenVenueName: sess.safeHavenVenueName,
        safeHavenCellId: sess.safeHavenCellId,
        guardianUserIds: sess.guardianUserIds,
        escalatedAtUnixMs: nowUnixMs,
        rescueCallSessionId: rescueCall.sessionId,
      };
      alerts.push(alertPayload);
      this.telemetry.increment('flare_safety_guardian_escalations_total');
      await this.nats.publish(
        'flare.safety.guardian.escalated',
        sess.guardianSessionId,
        alertPayload,
        nowUnixMs,
      );
    }
    return { escalatedCount: alerts.length, alerts };
  }

  private consumeArrivalNonceOrThrow(nonce: string, nowUnixMs: number): void {
    const prev = this.consumedArrivalNonces.get(nonce);
    if (prev !== undefined && prev >= nowUnixMs) {
      throw new ConflictException('SAFE_HAVEN_CHALLENGE_REPLAYED');
    }
    if (this.consumedArrivalNonces.size >= MAX_CONSUMED_ARRIVAL_NONCES) {
      for (const [k, exp] of this.consumedArrivalNonces) {
        if (exp < nowUnixMs) this.consumedArrivalNonces.delete(k);
      }
      while (this.consumedArrivalNonces.size >= MAX_CONSUMED_ARRIVAL_NONCES) {
        const oldest = this.consumedArrivalNonces.keys().next().value;
        if (oldest === undefined) break;
        this.consumedArrivalNonces.delete(oldest);
      }
    }
    this.consumedArrivalNonces.set(nonce, nowUnixMs + 20_000);
  }
}
