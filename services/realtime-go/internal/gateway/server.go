package gateway

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"hash/fnv"
	"io"
	"math"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/auth"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/billing"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/cache"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/config"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/hsge"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/ingestion"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/orbit"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/pod"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/radar"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/serendipity"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/telemetry"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/vortex"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/ws"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/contracts"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/corecrypto"
)

const maxJsonBodyBytes = 65536 // 64 KB control/ingestion JSON limit

type RealtimeGateway struct {
	Cfg       config.GatewayConfig
	Metrics   *telemetry.MetricsRegistry
	L1        *cache.ShardedL1Cache
	L2        *cache.ValkeyL2Store
	Nats      *cache.NatsMeshBridge
	Auth      *auth.PerimeterVerifier
	Hub       *ws.ShardedHub
	Validator *ingestion.ZeroSlopValidator
	Presigner *ingestion.R2Presigner
	Radar     *radar.SpatialRadarEngine
	Vortex    *vortex.RealityVortexDetector
	Hsge      *hsge.HsgeOmegaCoordinator
	Pods        *pod.EphemeralPodEngine
	Orbit       *orbit.AmbientOrbitEngine
	Serendipity *serendipity.SerendipityEngine
	Billing     *billing.PartnerVenueCache
	ClockFn     func() time.Time

	allowedOrigins map[string]struct{}
	mux            *http.ServeMux
}

func NewRealtimeGateway(cfg config.GatewayConfig) (*RealtimeGateway, error) {
	if err := cfg.ValidateSecrets(); err != nil {
		return nil, err
	}
	metrics := telemetry.NewMetricsRegistry()
	l1 := cache.NewShardedL1Cache(2048)
	l2 := cache.NewValkeyL2Store(4096)
	if cfg.ValkeyURL != "" {
		l2.AttachRemoteValkey(cfg.ValkeyURL)
	} else if cfg.Env == "production" {
		l2.AttachRemoteValkey(cache.DefaultFlareValkeyURL)
	}
	nats := cache.NewNatsMeshBridge()

	verifier, err := auth.NewPerimeterVerifier(cfg.JwtAccessSecretHex, l1)
	if err != nil {
		return nil, err
	}
	validator, err := ingestion.NewZeroSlopValidator(
		cfg.AttestationChallengeHex,
		cfg.OnDeviceNsfwSecretHex,
		cfg.MaxCaptureFreshnessMs,
		l2,
	)
	if err != nil {
		return nil, err
	}
	presigner, err := ingestion.NewR2Presigner(
		cfg.S3Endpoint,
		cfg.S3AccessKey,
		cfg.S3SecretKey,
		cfg.S3BucketEphemeral,
		cfg.S3Region,
	)
	if err != nil {
		return nil, err
	}
	radarEngine, err := radar.NewSpatialRadarEngine(
		cfg.AttestationChallengeHex,
		cfg.MutualCuriosityHoldMs,
		l2,
	)
	if err != nil {
		return nil, err
	}
	vortexDetector := vortex.NewRealityVortexDetector(
		cfg.RealityVortexRadiusMeters,
		cfg.RealityVortexWindowMs,
		cfg.RealityVortexMinCameras,
	)
	hsgeCoord := hsge.NewHsgeOmegaCoordinator(nats)
	livekitBridge, err := pod.NewLivekitCampfireBridge(
		cfg.LivekitURL,
		cfg.LivekitAPIKey,
		cfg.LivekitAPISecret,
	)
	if err != nil {
		return nil, err
	}
	podEngine, err := pod.NewEphemeralPodEngine(
		l2,
		nats,
		metrics,
		livekitBridge,
		cfg.OnDeviceNsfwSecretHex,
		cfg.PodBaseTtlSeconds,
		cfg.PodQuorumHoldMs,
		cfg.PodQuorumExtensionSec,
		cfg.PodGraceResonateSec,
		func(userID string, nowMs int64) {
			hsgeCoord.Hawkes.RecordEvent(userID, hsge.EventPodQuorumLock, nowMs)
		},
	)
	if err != nil {
		return nil, err
	}
	ambientEngine, err := orbit.NewAmbientOrbitEngine(
		l2,
		nats,
		cfg.AttestationChallengeHex,
	)
	if err != nil {
		return nil, err
	}
	serendipityEngine := serendipity.NewSerendipityEngine(
		l2,
		nats,
		cfg.AttestationChallengeHex,
	)
	billingCache := billing.NewPartnerVenueCache(l1)
	hub := ws.NewShardedHub(cfg.MaxWebSocketConnections, metrics)

	origins := make(map[string]struct{}, len(cfg.CorsAllowedOrigins))
	for _, o := range cfg.CorsAllowedOrigins {
		origins[o] = struct{}{}
	}

	gw := &RealtimeGateway{
		Cfg:            cfg,
		Metrics:        metrics,
		L1:             l1,
		L2:             l2,
		Nats:           nats,
		Auth:           verifier,
		Hub:            hub,
		Validator:      validator,
		Presigner:      presigner,
		Radar:          radarEngine,
		Vortex:         vortexDetector,
		Hsge:           hsgeCoord,
		Pods:           podEngine,
		Orbit:          ambientEngine,
		Serendipity:    serendipityEngine,
		Billing:        billingCache,
		ClockFn:        time.Now,
		allowedOrigins: origins,
		mux:            http.NewServeMux(),
	}

	gw.wireNatsSubscriptions()
	gw.registerRoutes()
	return gw, nil
}

// StartBackgroundLoops launches the 2s Valkey zero-byte pod reaper and 5s Monolith delta flusher.
func (g *RealtimeGateway) StartBackgroundLoops(ctx context.Context) {
	go func() {
		reapTicker := time.NewTicker(2 * time.Second)
		flushTicker := time.NewTicker(5 * time.Second)
		defer reapTicker.Stop()
		defer flushTicker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-reapTicker.C:
				nowMs := g.nowUnixMs()
				gracePods, summaries := g.Pods.ReapExpiredPods(nowMs)
				for _, gp := range gracePods {
					graceMsg, _ := json.Marshal(map[string]any{
						"type":  "pod.grace_resonate",
						"podId": gp.PodId,
					})
					g.Hub.SendToUsers(gp.MemberUserIds, ws.OpcodeText, graceMsg)
				}
				for _, sum := range summaries {
					g.Hsge.Survival.ClearPod(sum.PodID)
				}
			case <-flushTicker.C:
				g.Hsge.Monolith.Flush10sDeltaIfDue(g.Nats, g.nowUnixMs())
			}
		}
	}()
}

func (g *RealtimeGateway) nowUnixMs() int64 {
	return g.ClockFn().UnixMilli()
}

func (g *RealtimeGateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("traceparent", telemetry.NextTraceparent(r.Header.Get("traceparent")))

	origin := strings.TrimSpace(r.Header.Get("Origin"))
	if origin != "" {
		if _, ok := g.allowedOrigins[origin]; ok {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Credentials", "true")
			w.Header().Set("Vary", "Origin")
		}
	}

	if r.Method == http.MethodOptions {
		if origin != "" {
			if _, ok := g.allowedOrigins[origin]; ok {
				w.Header().Set("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
				w.Header().Set("Access-Control-Allow-Headers", "content-type,authorization,traceparent,x-request-id")
			}
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}

	g.mux.ServeHTTP(w, r)
}

func (g *RealtimeGateway) wireNatsSubscriptions() {
	g.Nats.Subscribe("flare.safety.enclave.banned", func(ev cache.NatsEvent) {
		nowMs := g.nowUnixMs()
		if m, ok := ev.Payload.(map[string]any); ok {
			if enclaveID, ok := m["deviceEnclaveId"].(string); ok && enclaveID != "" {
				g.L1.Set("ban:enclave:"+enclaveID, true, 24*3600*1000, nowMs)
				g.Hub.DisconnectByEnclave(enclaveID)
			}
		}
	})

	g.Nats.Subscribe("flare.privacy.user.shredded", func(ev cache.NatsEvent) {
		nowMs := g.nowUnixMs()
		if m, ok := ev.Payload.(map[string]any); ok {
			if userID, ok := m["userId"].(string); ok && userID != "" {
				g.L1.Set("shred:user:"+userID, true, 24*3600*1000, nowMs)
				g.Hub.DisconnectByUser(userID)
				g.Radar.PurgeShreddedUser(userID)
				g.Vortex.PurgeShreddedUser(userID)
				g.Hsge.PurgeShreddedUser(userID)
				g.Pods.PurgeShreddedUser(userID, nowMs)
				if g.Orbit != nil {
					g.Orbit.PurgeShreddedUser(userID)
				}
				if g.Serendipity != nil {
					g.Serendipity.PurgeShreddedUser(userID)
				}
				g.Metrics.ShredPurges.Add(1)
			}
		}
	})

	g.Nats.Subscribe("flare.livekit.track.mute", func(ev cache.NatsEvent) {
		nowMs := g.nowUnixMs()
		if m, ok := ev.Payload.(map[string]any); ok {
			podID, _ := m["podId"].(string)
			userID, _ := m["userId"].(string)
			policyCode, _ := m["policyCode"].(string)
			if podID != "" && userID != "" {
				if members, muted := g.Pods.MuteParticipantTrack(podID, userID, policyCode, nowMs); muted {
					muteMsg, _ := json.Marshal(map[string]any{
						"type":           "pod.track.muted",
						"podId":          podID,
						"offenderUserId": userID,
						"policyCode":     policyCode,
					})
					g.Hub.SendToUsers(members, ws.OpcodeText, muteMsg)
				}
			}
		}
	})

	g.Nats.Subscribe("flare.safety.crisis.support", func(ev cache.NatsEvent) {
		if m, ok := ev.Payload.(map[string]any); ok {
			userID, _ := m["userId"].(string)
			if userID != "" {
				crisisMsg, _ := json.Marshal(map[string]any{
					"type":          "pod.crisis.support",
					"podId":         m["podId"],
					"crisisSupport": m["crisisSupport"],
				})
				g.Hub.SendToUsers([]string{userID}, ws.OpcodeText, crisisMsg)
			}
		}
	})

	g.Nats.Subscribe("flare.ai.tensor.computed", func(ev cache.NatsEvent) {
		nowMs := g.nowUnixMs()
		var tensor contracts.HumanStateTensor
		switch v := ev.Payload.(type) {
		case contracts.HumanStateTensor:
			tensor = v
		default:
			if raw, err := json.Marshal(v); err == nil {
				_ = json.Unmarshal(raw, &tensor)
			}
		}
		if tensor.UserId != "" {
			cur, exists := g.Hsge.Monolith.GetUserFeatures(tensor.UserId)
			if !exists {
				cur = hsge.UserRealtimeFeatures{
					UserID:             tensor.UserId,
					TrustAura:          65.0,
					RecentAirtimeShare: 0.20,
				}
			}
			cur.StateTensor = tensor
			g.Hsge.Monolith.UpsertUserFeatures(cur, nowMs)
		}
	})

	g.Nats.Subscribe("flare.orbit.sparks.minted", func(ev cache.NatsEvent) {
		nowMs := g.nowUnixMs()
		type sparkPair struct {
			UserAID   string `json:"userAId"`
			UserBID   string `json:"userBId"`
			OrbitTier int32  `json:"orbitTier"`
		}
		var body struct {
			MutualSparkPairs []sparkPair `json:"mutualSparkPairs"`
			Sparks           []sparkPair `json:"sparks"`
		}
		if raw, err := json.Marshal(ev.Payload); err == nil {
			_ = json.Unmarshal(raw, &body)
		}
		allPairs := append(body.MutualSparkPairs, body.Sparks...)
		for _, pair := range allPairs {
			if pair.UserAID == "" || pair.UserBID == "" || pair.UserAID == pair.UserBID {
				continue
			}
			resolvedTier := contracts.OrbitTier(pair.OrbitTier)
			for _, ab := range [2][2]string{{pair.UserAID, pair.UserBID}, {pair.UserBID, pair.UserAID}} {
				cur, ok := g.Hsge.Monolith.GetUserFeatures(ab[0])
				if !ok {
					cur = hsge.UserRealtimeFeatures{UserID: ab[0], TrustAura: 65.0, RecentAirtimeShare: 0.20}
				}
				if cur.OrbitPeers == nil {
					cur.OrbitPeers = make(map[string]contracts.OrbitTier)
				}
				if resolvedTier >= contracts.ORBIT_TIER_OUTER_ORBIT {
					cur.OrbitPeers[ab[1]] = resolvedTier
				} else if cur.OrbitPeers[ab[1]] == contracts.ORBIT_TIER_OUTER_ORBIT || cur.OrbitPeers[ab[1]] == contracts.ORBIT_TIER_INNER_ORBIT {
					cur.OrbitPeers[ab[1]] = contracts.ORBIT_TIER_INNER_ORBIT
					resolvedTier = contracts.ORBIT_TIER_INNER_ORBIT
				} else {
					cur.OrbitPeers[ab[1]] = contracts.ORBIT_TIER_OUTER_ORBIT
					resolvedTier = contracts.ORBIT_TIER_OUTER_ORBIT
				}
				g.Hsge.Monolith.UpsertUserFeatures(cur, nowMs)
			}
			if g.Orbit != nil && resolvedTier >= contracts.ORBIT_TIER_OUTER_ORBIT {
				g.Orbit.SetCachedTier(pair.UserAID, pair.UserBID, resolvedTier)
			}
		}
	})

	g.Nats.Subscribe("flare.auth.session.revoked", func(ev cache.NatsEvent) {
		nowMs := g.nowUnixMs()
		if m, ok := ev.Payload.(map[string]any); ok {
			var sids []string
			if sid, ok := m["sessionId"].(string); ok && sid != "" {
				sids = append(sids, sid)
			}
			if list, ok := m["sessionIds"].([]string); ok {
				sids = append(sids, list...)
			} else if rawList, ok := m["sessionIds"].([]any); ok {
				for _, item := range rawList {
					if s, ok := item.(string); ok && s != "" {
						sids = append(sids, s)
					}
				}
			}
			for _, sid := range sids {
				g.L1.Set("revoke:sid:"+sid, true, 3600*1000, nowMs)
			}
			if len(sids) > 0 {
				g.Hub.DisconnectBySessionIDs(sids)
			}
		}
	})

	g.Nats.Subscribe("flare.governance.nuclear.executed", func(ev cache.NatsEvent) {
		nowMs := g.nowUnixMs()
		if m, ok := ev.Payload.(map[string]any); ok {
			action, _ := m["actionCode"].(string)
			scope, _ := m["targetScope"].(string)
			cleanScope := strings.TrimPrefix(strings.TrimSpace(scope), "metro:")
			if action == "UPDATE_HSGE_WEIGHTS" && cleanScope != "" {
				g.L1.Set("hsge:weights:"+cleanScope, m["payload"], 24*3600*1000, nowMs)
				var parsedWeights contracts.HsgeOmegaWeights
				if rawBytes, err := json.Marshal(m["payload"]); err == nil {
					if err := json.Unmarshal(rawBytes, &parsedWeights); err == nil {
						parsedWeights.TargetMetro = cleanScope
						g.Hsge.Monolith.UpdateMetroWeights(parsedWeights)
					}
				}
			}
			if action == "ACTIVATE_KILL_SWITCH" && cleanScope != "" {
				g.L1.Set("killswitch:"+cleanScope, true, 3600*1000, nowMs)
				if cleanScope == "global" {
					g.Hub.CloseAll()
				} else {
					g.Hub.DisconnectWhere(func(c *ws.ClientSession) bool {
						if c.SubscribedCell == "" {
							return false
						}
						cell, err := corecrypto.ParseHexCellID(c.SubscribedCell)
						if err != nil {
							return false
						}
						pt, err := corecrypto.HexCellToCenterLatLng(cell)
						if err != nil {
							return false
						}
						return corecrypto.DeriveMetroCodeFromLatLng(pt.Lat, pt.Lng) == cleanScope
					})
				}
			}
		}
	})

	g.Nats.Subscribe("flare.orbit.opendoor.matched", func(ev cache.NatsEvent) {
		if res, ok := ev.Payload.(*orbit.OpenDoorMatchResult); ok && res != nil {
			matchPayload, _ := json.Marshal(map[string]any{
				"type":  "opendoor.beacon.matched",
				"match": res,
			})
			g.Hub.SendToUsers([]string{res.UserA, res.UserB}, ws.OpcodeText, matchPayload)
		}
	})

	handleGuardianEvent := func(ev cache.NatsEvent) {
		if m, ok := ev.Payload.(map[string]any); ok {
			sessionID, _ := m["guardianSessionId"].(string)
			if sessionID == "" {
				sessionID, _ = m["sessionId"].(string)
			}
			protectedUserID, _ := m["protectedUserId"].(string)
			protectedDisplayName, _ := m["protectedDisplayName"].(string)
			safeHavenVenueID, _ := m["safeHavenVenueId"].(string)
			safeHavenVenueName, _ := m["safeHavenVenueName"].(string)
			safeHavenCellID, _ := m["safeHavenCellId"].(string)
			var guardianIDs []string
			if strList, exists := m["guardianUserIds"].([]string); exists {
				guardianIDs = append(guardianIDs, strList...)
			} else if rawList, exists := m["guardianUserIds"].([]any); exists {
				for _, item := range rawList {
					if s, ok := item.(string); ok && s != "" {
						guardianIDs = append(guardianIDs, s)
					}
				}
			}
			if len(guardianIDs) > 0 {
				alertMsg, _ := json.Marshal(map[string]any{
					"type":                 "guardian.escalation.alert",
					"sessionId":            sessionID,
					"guardianSessionId":    sessionID,
					"protectedUserId":      protectedUserID,
					"protectedDisplayName": protectedDisplayName,
					"safeHavenVenueId":     safeHavenVenueID,
					"safeHavenVenueName":   safeHavenVenueName,
					"safeHavenCellId":      safeHavenCellID,
					"triggeredAtMs":        g.nowUnixMs(),
				})
				g.Hub.SendToUsers(guardianIDs, ws.OpcodeText, alertMsg)
			}
		}
	}
	g.Nats.Subscribe("flare.guardian.escalation", handleGuardianEvent)
	g.Nats.Subscribe("flare.safety.guardian.escalated", handleGuardianEvent)
}

func (g *RealtimeGateway) registerRoutes() {
	g.mux.HandleFunc("/healthz", g.handleHealthz)
	g.mux.HandleFunc("/metrics", g.handleMetrics)
	g.mux.HandleFunc("/ws/realtime", g.handleWebSocketUpgrade)
	g.mux.HandleFunc("/v1/realtime/attestation/challenge", g.handleIssueAttestationChallenge)
	g.mux.HandleFunc("/v1/realtime/media/presign", g.handlePresignEphemeralUpload)
	g.mux.HandleFunc("/v1/realtime/flares/drop", g.handleFlareDrop)
	g.mux.HandleFunc("/v1/realtime/radar/stream", g.handleRadarSnapshot)
	g.mux.HandleFunc("/v1/realtime/radar/curiosity/begin", g.handleBeginCuriosityCheckin)
	g.mux.HandleFunc("/v1/realtime/radar/curiosity/complete", g.handleCompleteCuriosityUnlock)
	g.mux.HandleFunc("/v1/realtime/hsge/simulate", g.handleHsgeSimulate)
	g.mux.HandleFunc("/v1/realtime/hsge/xray", g.handleHsgeExplainabilityXray)
	g.mux.HandleFunc("/v1/realtime/hsge/survival/evaluate", g.handleHsgeSurvivalEvaluate)
	g.mux.HandleFunc("/v1/realtime/hsge/bandit/feedback", g.handleHsgeBanditFeedback)
	g.mux.HandleFunc("/v1/realtime/pods/state", g.handleGetPodState)
	g.mux.HandleFunc("/v1/realtime/pods/livekit/token", g.handleIssuePodLivekitToken)
	g.mux.HandleFunc("/v1/realtime/pods/messages", g.handlePostPodMessage)
	g.mux.HandleFunc("/v1/realtime/pods/haptic", g.handlePodHapticOrbRelay)
	g.mux.HandleFunc("/v1/realtime/pods/resonate", g.handleCastPodResonate)
	g.mux.HandleFunc("/v1/realtime/pods/reap", g.handleInternalPodReaper)
	g.mux.HandleFunc("/v1/realtime/orbit/presence", g.handleOrbitPresence)
	g.mux.HandleFunc("/v1/realtime/orbit/opendoor/beacon", g.handleOpenDoorBeacon)
	g.mux.HandleFunc("/v1/realtime/safety/guardian/escalate-notify", g.handleGuardianEscalateNotify)
	g.mux.HandleFunc("/v1/realtime/serendipity/glitch", g.handleSerendipityGlitch)
	g.mux.HandleFunc("/v1/realtime/serendipity/soundtrack", g.handleSerendipitySoundtrack)
	g.mux.HandleFunc("/v1/realtime/serendipity/showdown/vote", g.handleSerendipityShowdownVote)
	g.mux.HandleFunc("/v1/realtime/serendipity/pod-pass", g.handleSerendipityPodPass)
	g.mux.HandleFunc("/v1/realtime/billing/venue", g.handleBillingVenueUpsert)
	g.mux.HandleFunc("/v1/realtime/billing/checkin-validate", g.handleBillingCheckinValidate)
}

func (g *RealtimeGateway) handleHealthz(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"status":              "ok",
		"service":             "flare-realtime-go",
		"activeWsConnections": g.Metrics.ActiveWsConnections.Load(),
	})
}

func (g *RealtimeGateway) handleMetrics(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(g.Metrics.RenderPrometheus()))
}

func (g *RealtimeGateway) authenticateRequest(r *http.Request, nowMs int64) (auth.PrincipalClaims, string, error) {
	if authHdr := r.Header.Get("Authorization"); authHdr != "" {
		claims, err := g.Auth.VerifyBearerHeader(authHdr, nowMs)
		return claims, "", err
	}
	// Browser WebSocket subprotocol support: Sec-WebSocket-Protocol: bearer, <jwt>
	// Avoids leaking JWTs inside URL query strings!
	wsProto := r.Header.Get("Sec-WebSocket-Protocol")
	if wsProto != "" {
		parts := strings.Split(wsProto, ",")
		if len(parts) == 2 && strings.EqualFold(strings.TrimSpace(parts[0]), "bearer") {
			claims, err := g.Auth.VerifyRawToken(strings.TrimSpace(parts[1]), nowMs)
			return claims, "bearer", err
		}
	}
	return auth.PrincipalClaims{}, "", auth.ErrMissingBearerToken
}

func (g *RealtimeGateway) isScopeKilled(metroCode string, nowMs int64) bool {
	if _, globalKilled := g.L1.Get("killswitch:global", nowMs); globalKilled {
		return true
	}
	if metroCode != "" {
		if _, metroKilled := g.L1.Get("killswitch:"+metroCode, nowMs); metroKilled {
			return true
		}
	}
	return false
}

func (g *RealtimeGateway) handleWebSocketUpgrade(w http.ResponseWriter, r *http.Request) {
	nowMs := g.nowUnixMs()
	if g.isScopeKilled("", nowMs) {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "GLOBAL_KILL_SWITCH_ACTIVE"})
		return
	}

	// Cross-Site WebSocket Hijacking (CSWSH) Origin Guard
	if origin := strings.TrimSpace(r.Header.Get("Origin")); origin != "" {
		if _, allowed := g.allowedOrigins[origin]; !allowed {
			writeJSON(w, http.StatusForbidden, map[string]any{"error": "CSWSH_ORIGIN_FORBIDDEN"})
			return
		}
	}

	claims, negotiatedSubproto, err := g.authenticateRequest(r, nowMs)
	if err != nil {
		status := http.StatusUnauthorized
		if errors.Is(err, auth.ErrEnclaveBanned) {
			status = http.StatusForbidden
		}
		writeJSON(w, status, map[string]any{"error": err.Error()})
		return
	}
	if !claims.Adult {
		writeJSON(w, http.StatusForbidden, map[string]any{"error": "STRICT_18_PLUS_VERIFICATION_REQUIRED"})
		return
	}
	if g.isScopeKilled("", g.nowUnixMs()) {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "GLOBAL_KILL_SWITCH_ACTIVE"})
		return
	}

	initialCell := strings.TrimSpace(r.URL.Query().Get("cell"))
	if initialCell != "" {
		if _, err := corecrypto.ParseHexCellID(initialCell); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_FH3_CELL_ID"})
			return
		}
	}

	conn, rw, err := ws.UpgradeHTTP(w, r, negotiatedSubproto)
	if err != nil {
		return
	}

	connID := newConnID()
	client := ws.NewClientSession(
		connID,
		claims.Sub,
		claims.Sid,
		claims.DeviceEnclaveID,
		claims.CampusDomain(),
		initialCell,
		g.Cfg.WsSendBufferSize,
		func() { _ = conn.Close() },
	)

	if !g.Hub.Register(client) {
		_ = ws.WriteServerFrame(conn, ws.OpcodeClose, ws.CloseNormalPayload)
		_ = conn.Close()
		return
	}

	go g.wsWritePump(conn, client)
	go g.wsReadPump(conn, rw, client)
}

func (g *RealtimeGateway) wsWritePump(conn net.Conn, client *ws.ClientSession) {
	defer g.Hub.Unregister(client.ConnID)
	pingTicker := time.NewTicker(25 * time.Second)
	defer pingTicker.Stop()
	pingFrame := ws.EncodeServerFrame(ws.OpcodePing, nil)

	for {
		select {
		case <-client.Done():
			return
		case <-pingTicker.C:
			if client.IsClosed() {
				return
			}
			_ = conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if _, err := conn.Write(pingFrame); err != nil {
				return
			}
		case frame, ok := <-client.OutboundFrames:
			if !ok || client.IsClosed() {
				return
			}
			_ = conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if _, err := conn.Write(frame); err != nil {
				return
			}
			if len(frame) >= 2 && (frame[0]&0x0F) == ws.OpcodeClose {
				return
			}
		}
	}
}

type wsClientCommand struct {
	Type          string `json:"type"`
	CellID        string `json:"cellId"`
	PeerUserID    string `json:"peerUserId"`
	StatusBeacon  string `json:"statusBeacon"`
	IsAudioActive bool   `json:"isAudioActive"`
	IsMuted       bool   `json:"isMuted"`
	IntentCode    string `json:"intentCode"`
	EpochSlot     int64  `json:"epochSlot"`
}

func (g *RealtimeGateway) wsReadPump(conn net.Conn, rw io.Reader, client *ws.ClientSession) {
	defer g.Hub.Unregister(client.ConnID)
	for {
		_ = conn.SetReadDeadline(time.Now().Add(65 * time.Second))
		opcode, payload, err := ws.ReadClientFrame(rw)
		if err != nil {
			return
		}
		switch opcode {
		case ws.OpcodeClose:
			// Enqueue via single-writer OutboundFrames channel to prevent concurrent net.Conn.Write races
			client.TryEnqueuePreEncoded(ws.EncodeServerFrame(ws.OpcodeClose, ws.CloseNormalPayload))
			return
		case ws.OpcodePing:
			client.TryEnqueuePreEncoded(ws.EncodeServerFrame(ws.OpcodePong, payload))
		case ws.OpcodeBinary:
			// Phase 6.3: <40ms Zero-JSON Binary Quorum Heartbeat Orb Relay + Unanimous 5s (+15m) Lock
			if parsedFrame, err := pod.DecodeClientHapticFrame(payload); err == nil {
				nowMs := g.nowUnixMs()
				if broadcastBin, members, justLocked, err := g.Pods.ProcessBinaryHapticFrame(client.UserID, parsedFrame, nowMs); err == nil {
					g.Hub.SendToUsers(members, ws.OpcodeBinary, broadcastBin)
					if justLocked {
						if updatedRoom, _, roomErr := g.Pods.GetPodForParticipant(parsedFrame.PodID, client.UserID, nowMs); roomErr == nil {
							lockMsg, _ := json.Marshal(map[string]any{
								"type":               "pod.quorum.locked",
								"podId":              updatedRoom.PodId,
								"newExpiresAtUnixMs": updatedRoom.ExpiresAtUnixMs,
								"extensionSeconds":   g.Cfg.PodQuorumExtensionSec,
							})
							g.Hub.SendToUsers(members, ws.OpcodeText, lockMsg)
						}
					}
				}
			}
		case ws.OpcodeText:
			var cmd wsClientCommand
			if err := json.Unmarshal(payload, &cmd); err == nil {
				nowMs := g.nowUnixMs()
				switch cmd.Type {
				case "radar.subscribe":
					if parsed, err := corecrypto.ParseHexCellID(cmd.CellID); err == nil {
						g.Hub.UpdateSubscribedCell(client.ConnID, parsed.CellID)
						ack, _ := json.Marshal(map[string]any{
							"type":   "radar.subscribed",
							"cellId": parsed.CellID,
						})
						client.TryEnqueuePreEncoded(ws.EncodeServerFrame(ws.OpcodeText, ack))
					}
				case "orbit.presence.update":
					state := g.Orbit.UpdatePresence(orbit.AmbientPresenceState{
						UserID:        client.UserID,
						StatusBeacon:  cmd.StatusBeacon,
						SpatialCellID: cmd.CellID,
						IsAudioActive: cmd.IsAudioActive,
						IsMuted:       cmd.IsMuted,
					}, nowMs)
					ack, _ := json.Marshal(map[string]any{
						"type":     "orbit.presence.ack",
						"presence": state,
					})
					client.TryEnqueuePreEncoded(ws.EncodeServerFrame(ws.OpcodeText, ack))
				case "orbit.presence.disarm":
					g.Orbit.DisarmPresence(client.UserID)
					ack, _ := json.Marshal(map[string]any{
						"type": "orbit.presence.disarmed",
					})
					client.TryEnqueuePreEncoded(ws.EncodeServerFrame(ws.OpcodeText, ack))
				case "opendoor.beacon.publish":
					res, matched, err := g.Orbit.SubmitOpenDoorBeacon(orbit.OpenDoorSubmission{
						UserID:        client.UserID,
						PeerUserID:    cmd.PeerUserID,
						IntentCode:    cmd.IntentCode,
						SpatialCellID: cmd.CellID,
						EpochSlot:     cmd.EpochSlot,
					}, nowMs)
					if err == nil {
						if matched && res != nil {
							matchPayload, _ := json.Marshal(map[string]any{
								"type":  "opendoor.beacon.matched",
								"match": res,
							})
							g.Hub.SendToUsers([]string{res.UserA, res.UserB}, ws.OpcodeText, matchPayload)
						} else {
							ack, _ := json.Marshal(map[string]any{
								"type":   "opendoor.beacon.received",
								"status": "pending_resonance",
							})
							client.TryEnqueuePreEncoded(ws.EncodeServerFrame(ws.OpcodeText, ack))
						}
					}
				}
			}
		}
	}
}

func (g *RealtimeGateway) handleIssueAttestationChallenge(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	nowMs := g.nowUnixMs()
	claims, _, err := g.authenticateRequest(r, nowMs)
	if err != nil {
		writeAuthError(w, err)
		return
	}
	if !claims.Adult {
		writeJSON(w, http.StatusForbidden, map[string]any{"error": "STRICT_18_PLUS_VERIFICATION_REQUIRED"})
		return
	}
	if g.isScopeKilled("", g.nowUnixMs()) {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "GLOBAL_KILL_SWITCH_ACTIVE"})
		return
	}
	if g.isScopeKilled("", nowMs) {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "GLOBAL_KILL_SWITCH_ACTIVE"})
		return
	}
	token, err := corecrypto.IssueAttestationChallenge(g.Cfg.AttestationChallengeHex, claims.Sub, nowMs)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]any{"error": "CHALLENGE_ISSUE_FAILED"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"challengeToken":  token,
		"issuedAtUnixMs":  nowMs,
		"expiresAtUnixMs": nowMs + 15000,
	})
}

type presignRequest struct {
	FlareID            string `json:"flareId"`
	ContentType        string `json:"contentType"`
	ContentLengthBytes int    `json:"contentLengthBytes"`
}

func (g *RealtimeGateway) handlePresignEphemeralUpload(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	now := g.ClockFn()
	claims, _, err := g.authenticateRequest(r, now.UnixMilli())
	if err != nil {
		writeAuthError(w, err)
		return
	}
	if !claims.Adult {
		writeJSON(w, http.StatusForbidden, map[string]any{"error": "STRICT_18_PLUS_VERIFICATION_REQUIRED"})
		return
	}
	if g.isScopeKilled("", g.nowUnixMs()) {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "GLOBAL_KILL_SWITCH_ACTIVE"})
		return
	}

	var body presignRequest
	if err := decodeStrictJSON(r, &body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_PRESIGN_PAYLOAD"})
		return
	}

	grant, err := g.Presigner.IssueEphemeralPutURL(
		claims.Sub,
		body.FlareID,
		body.ContentType,
		body.ContentLengthBytes,
		now,
	)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": err.Error()})
		return
	}
	g.Metrics.PresignedUrlsIssued.Add(1)
	writeJSON(w, http.StatusCreated, grant)
}

func (g *RealtimeGateway) handleFlareDrop(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	nowMs := g.nowUnixMs()
	claims, _, err := g.authenticateRequest(r, nowMs)
	if err != nil {
		writeAuthError(w, err)
		return
	}

	var req ingestion.LiveFlareDropRequest
	if err := decodeStrictJSON(r, &req); err != nil {
		g.Metrics.FlaresRejected.Add(1)
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "MALFORMED_FLARE_DROP_JSON"})
		return
	}

	validated, err := g.Validator.ValidateLiveFlareDrop(claims, req, nowMs)
	if err != nil {
		g.Metrics.FlaresRejected.Add(1)
		status := http.StatusUnprocessableEntity
		if strings.Contains(err.Error(), "18_PLUS") || strings.Contains(err.Error(), "CAMPUS_EDU") {
			status = http.StatusForbidden
		}
		writeJSON(w, status, map[string]any{"error": err.Error()})
		return
	}

	if g.isScopeKilled(validated.FuzzedCellR8.MetroCode, nowMs) {
		g.Metrics.FlaresRejected.Add(1)
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "METRO_OR_GLOBAL_KILL_SWITCH_ACTIVE"})
		return
	}

	g.Metrics.FlaresAccepted.Add(1)
	g.Hsge.Hawkes.RecordEvent(validated.Submission.UserId, hsge.EventFlareEmitted, nowMs)
	g.Hsge.Monolith.RecordUserInteractionTouch(validated.Submission.UserId)
	if existingFeat, ok := g.Hsge.Monolith.GetUserFeatures(validated.Submission.UserId); ok {
		for peerID, tier := range existingFeat.OrbitPeers {
			g.Hsge.Hawkes.RecordOrbitPeerExcitation(peerID, validated.Submission.UserId, tier, hsge.EventFlareEmitted, nowMs)
		}
	}
	g.Hsge.Monolith.Flush10sDeltaIfDue(g.Nats, nowMs)
	maskedSummary := g.Radar.UpsertFlareIntoCapsule(validated.Submission, nowMs)

	// Broadcast masked capsule update to kRing(1) WebSocket subscribers (zero plaintext topic leak)
	cellR8, _ := corecrypto.ParseHexCellID(validated.Submission.SpatialCellId)
	neighborIDs := make([]string, 0, 7)
	for _, c := range corecrypto.HexKRing(cellR8, 1) {
		neighborIDs = append(neighborIDs, c.CellID)
	}
	wsPayload, _ := json.Marshal(map[string]any{
		"type":    "radar.capsule.updated",
		"capsule": maskedSummary,
	})
	g.Hub.BroadcastToCells(neighborIDs, ws.OpcodeText, wsPayload, validated.Submission.CampusDomain)

	// Dispatch async State Tensor request & collision candidate event on NATS
	solarOffsetHr := int(math.Round(validated.FuzzedCellR8.FuzzedLng / 15.0))
	localHour24 := ((g.ClockFn().UTC().Hour() + solarOffsetHr) % 24 + 24) % 24
	g.Nats.Publish("flare.ai.tensor.infer", validated.Submission.FlareId, contracts.StateTensorInferenceRequest{
		RequestId:            validated.Submission.FlareId,
		UserId:               validated.Submission.UserId,
		RawText:              validated.Submission.LiveText,
		AudioEphemeralKey:    validated.Submission.EphemeralMediaKey,
		KeystrokeArousalHint: validated.ArousalScore,
		LocalWeatherCode:     "clear",
		LocalHour24:          int32(localHour24),
	}, nowMs)
	g.Nats.Publish("flare.synchronicity.dropped", validated.Submission.FlareId, validated.Submission, nowMs)

	var ignitedVortex *contracts.RealityVortexPillar
	if validated.Submission.Modality == contracts.FLARE_MEDIA_MODALITY_DUAL_LIVE_LENS {
		if pillar, newlyIgnited := g.Vortex.RecordAttestedCameraDrop(
			validated.Submission.UserId,
			validated.DeviceEnclaveID,
			validated.Submission.CampusDomain,
			validated.LocalVortexCell9,
			validated.FuzzedAnchorLat,
			validated.FuzzedAnchorLng,
			validated.Submission.LiveText,
			nowMs,
		); pillar.VortexId != "" {
			ignitedVortex = &pillar
			if newlyIgnited {
				g.Metrics.RealityVortexIgnitions.Add(1)
				vtxMsg, _ := json.Marshal(map[string]any{
					"type":   "radar.vortex.ignited",
					"vortex": pillar,
				})
				g.Hub.BroadcastToCells(neighborIDs, ws.OpcodeText, vtxMsg, validated.Submission.CampusDomain)
				g.Nats.Publish("flare.radar.vortex.ignited", pillar.VortexId, pillar, nowMs)
			}
		}
	}

	// Enqueue candidate in live HSGE-OMEGA streaming collision pool & emit matched pods in <3s
	regR4, _ := corecrypto.LatLngToHexCell(validated.FuzzedCellR8.FuzzedLat, validated.FuzzedCellR8.FuzzedLng, 4)
	userFeat, hasFeat := g.Hsge.Monolith.GetUserFeatures(validated.Submission.UserId)
	if !hasFeat {
		userFeat = hsge.UserRealtimeFeatures{
			UserID:             validated.Submission.UserId,
			DisplayName:        validated.Submission.UserId,
			TrustAura:          65.0,
			RecentAirtimeShare: 0.20,
		}
	}
	if len(userFeat.StateTensor.SemanticEmbedding) == 0 {
		userFeat.StateTensor.UserId = validated.Submission.UserId
		userFeat.StateTensor.SemanticEmbedding = buildInstantTextSketch32(validated.Submission.LiveText, validated.Submission.Modality)
		userFeat.StateTensor.Affective = &contracts.AffectiveCircumplex{
			Valence:            0.20,
			Arousal:            validated.ArousalScore,
			VulnerabilityDepth: 0.30,
		}
	}
	metroWeightScope := validated.FuzzedCellR8.MetroCode
	if metroWeightScope == "" {
		metroWeightScope = validated.MetroCellR5
	}
	formedPods := g.Hsge.EnqueueAndTryMatch(hsge.CollisionCandidate{
		FlareID:         validated.Submission.FlareId,
		UserID:          validated.Submission.UserId,
		DisplayName:     userFeat.DisplayName,
		DeviceEnclaveID: validated.DeviceEnclaveID,
		CellR8:          cellR8,
		MetroCellR5:     metroWeightScope,
		RegionalCellR4:  regR4.CellID,
		TimezoneBelt:    hsge.DeriveTimezoneBeltFromLng(validated.FuzzedCellR8.FuzzedLng),
		RequestedRing:   validated.Submission.RequestedRing,
		CampusDomain:    validated.Submission.CampusDomain,
		EnqueuedUnixMs:  nowMs,
		Features:        userFeat,
	}, nowMs)

	var clientMatchedPod *contracts.CollisionPodRoom
	for _, matchedPod := range formedPods {
		registered := g.Pods.CreatePodFromMatch(matchedPod, nowMs)
		clientPod := hsge.ProjectPodForClient(registered)
		podMsg, _ := json.Marshal(map[string]any{
			"type": "pod.matched",
			"pod":  clientPod,
		})
		g.Hub.SendToUsers(registered.MemberUserIds, ws.OpcodeText, podMsg)
		if registered.IsPhantomMirrorPod {
			g.Nats.Publish("flare.safety.mirror_pod.created", registered.PodId, registered, nowMs)
		} else {
			g.Nats.Publish("flare.pod.created", registered.PodId, registered, nowMs)
		}
		for _, mid := range registered.MemberUserIds {
			if mid == validated.Submission.UserId {
				cp := clientPod
				clientMatchedPod = &cp
			}
		}
	}

	writeJSON(w, http.StatusAccepted, map[string]any{
		"accepted":      true,
		"submission":    validated.Submission,
		"fuzzedSpatial": validated.FuzzedCellR8,
		"maskedCapsule": maskedSummary,
		"realityVortex": ignitedVortex,
		"matchedPod":    clientMatchedPod,
	})
}

func (g *RealtimeGateway) handleRadarSnapshot(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	nowMs := g.nowUnixMs()
	claims, _, err := g.authenticateRequest(r, nowMs)
	if err != nil {
		writeAuthError(w, err)
		return
	}
	if !claims.Adult {
		writeJSON(w, http.StatusForbidden, map[string]any{"error": "STRICT_18_PLUS_VERIFICATION_REQUIRED"})
		return
	}

	cellID := strings.TrimSpace(r.URL.Query().Get("cell"))
	k := 1
	if kRaw := strings.TrimSpace(r.URL.Query().Get("k")); kRaw != "" {
		if parsedK, err := strconv.Atoi(kRaw); err == nil {
			k = parsedK
		}
	}

	centerCell, err := corecrypto.ParseHexCellID(cellID)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_FH3_CELL_ID"})
		return
	}
	if centerPt, ptErr := corecrypto.HexCellToCenterLatLng(centerCell); ptErr == nil {
		if g.isScopeKilled(corecrypto.DeriveMetroCodeFromLatLng(centerPt.Lat, centerPt.Lng), nowMs) {
			writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "METRO_OR_GLOBAL_KILL_SWITCH_ACTIVE"})
			return
		}
	}

	capsules, err := g.Radar.QueryKRingCapsules(claims.Sub, claims.CampusDomain(), centerCell.CellID, k, nowMs)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": err.Error()})
		return
	}
	vortices, _ := g.Vortex.ListActiveVorticesInKRing(claims.CampusDomain(), centerCell.CellID, 2, nowMs)
	vertices, _ := corecrypto.HexCellBoundaryVertices(centerCell)

	writeJSON(w, http.StatusOK, map[string]any{
		"centerCellId": centerCell.CellID,
		"hexVertices":  vertices,
		"capsules":     capsules,
		"vortices":     vortices,
	})
}

type beginCuriosityRequest struct {
	SpatialCellID    string  `json:"spatialCellId"`
	RawLat           float64 `json:"rawLat"`
	RawLng           float64 `json:"rawLng"`
	ChallengeNonce   string  `json:"challengeNonce"`
	CapturedAtUnixMs int64   `json:"capturedAtUnixMs"`
}

func (g *RealtimeGateway) handleBeginCuriosityCheckin(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	nowMs := g.nowUnixMs()
	claims, _, err := g.authenticateRequest(r, nowMs)
	if err != nil {
		writeAuthError(w, err)
		return
	}
	if !claims.Adult {
		writeJSON(w, http.StatusForbidden, map[string]any{"error": "STRICT_18_PLUS_VERIFICATION_REQUIRED"})
		return
	}
	if g.isScopeKilled("", g.nowUnixMs()) {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "GLOBAL_KILL_SWITCH_ACTIVE"})
		return
	}

	var body beginCuriosityRequest
	if err := decodeStrictJSON(r, &body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_CHECKIN_PAYLOAD"})
		return
	}
	if g.isScopeKilled(corecrypto.DeriveMetroCodeFromLatLng(body.RawLat, body.RawLng), nowMs) {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "METRO_OR_GLOBAL_KILL_SWITCH_ACTIVE"})
		return
	}
	challenge, err := g.Radar.BeginCuriosityCheckin(
		claims.Sub,
		body.SpatialCellID,
		body.RawLat,
		body.RawLng,
		body.ChallengeNonce,
		body.CapturedAtUnixMs,
		nowMs,
		g.Cfg.AttestationChallengeHex,
	)
	if err != nil {
		status := http.StatusBadRequest
		if errors.Is(err, radar.ErrCheckinOutOfRange) {
			status = http.StatusForbidden
		}
		writeJSON(w, status, map[string]any{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, challenge)
}

type completeCuriosityRequest struct {
	CheckinTicket string `json:"checkinTicket"`
}

func (g *RealtimeGateway) handleCompleteCuriosityUnlock(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	nowMs := g.nowUnixMs()
	claims, _, err := g.authenticateRequest(r, nowMs)
	if err != nil {
		writeAuthError(w, err)
		return
	}
	if !claims.Adult {
		writeJSON(w, http.StatusForbidden, map[string]any{"error": "STRICT_18_PLUS_VERIFICATION_REQUIRED"})
		return
	}
	if g.isScopeKilled("", nowMs) {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "GLOBAL_KILL_SWITCH_ACTIVE"})
		return
	}

	var body completeCuriosityRequest
	if err := decodeStrictJSON(r, &body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_UNLOCK_PAYLOAD"})
		return
	}
	cellID, leaseExp, err := g.Radar.CompleteCuriosityUnlock(claims.Sub, body.CheckinTicket, nowMs)
	if err != nil {
		g.Metrics.RadarUnlocksRejected.Add(1)
		status := http.StatusUnauthorized
		if errors.Is(err, radar.ErrHoldDurationInsufficient) {
			status = http.StatusTooEarly
		} else if errors.Is(err, radar.ErrCheckinTicketReplayed) {
			status = http.StatusConflict
		}
		writeJSON(w, status, map[string]any{"error": err.Error()})
		return
	}

	g.Metrics.RadarUnlocksGranted.Add(1)
	writeJSON(w, http.StatusOK, map[string]any{
		"unlocked":           true,
		"spatialCellId":      cellID,
		"leaseExpiresUnixMs": leaseExp,
	})
}

func (g *RealtimeGateway) verifyInternalServiceHeader(r *http.Request) bool {
	provided := strings.TrimSpace(r.Header.Get("x-flare-service-token"))
	return provided != "" && corecrypto.ConstantTimeTokenEqual(g.Cfg.InternalServiceSecretHex, provided)
}

type hsgeSimulateRequest struct {
	SimulationID      string                     `json:"simulationId"`
	VirtualAgentCount int                        `json:"virtualAgentCount"`
	Seed              int64                      `json:"seed"`
	Weights           *contracts.HsgeOmegaWeights `json:"weights,omitempty"`
}

func (g *RealtimeGateway) handleHsgeSimulate(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	if !g.verifyInternalServiceHeader(r) {
		writeJSON(w, http.StatusUnauthorized, map[string]any{"error": "INTERNAL_SERVICE_AUTH_REQUIRED"})
		return
	}
	var body hsgeSimulateRequest
	if err := decodeStrictJSON(r, &body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_SIMULATION_REQUEST"})
		return
	}
	count := body.VirtualAgentCount
	if count <= 0 {
		count = 10000
	}
	seed := body.Seed
	if seed == 0 {
		seed = 42
	}
	weights := hsge.DefaultHsgeOmegaWeights("global")
	if body.Weights != nil {
		weights = hsge.SanitizeAndNormalizeWeights(*body.Weights)
	}
	summary := hsge.RunMonteCarloCitySimulation(body.SimulationID, count, weights, seed)
	writeJSON(w, http.StatusOK, summary)
}

type hsgeXrayCandidateInput struct {
	UserID             string                     `json:"userId"`
	SpatialCellID      string                     `json:"spatialCellId"`
	TrustAura          float64                    `json:"trustAura"`
	PodsParticipated   int                        `json:"podsParticipated"`
	ResonatesCast      int                        `json:"resonatesCast"`
	RecentAirtimeShare float64                    `json:"recentAirtimeShare"`
	StateTensor        contracts.HumanStateTensor `json:"stateTensor"`
}

type hsgeXrayRequest struct {
	MetroCode  string                   `json:"metroCode"`
	Members    []hsgeXrayCandidateInput `json:"members"`
	Context    *hsge.MetroBanditContext `json:"context,omitempty"`
}

func (g *RealtimeGateway) handleHsgeExplainabilityXray(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	if !g.verifyInternalServiceHeader(r) {
		writeJSON(w, http.StatusUnauthorized, map[string]any{"error": "INTERNAL_SERVICE_AUTH_REQUIRED"})
		return
	}
	var body hsgeXrayRequest
	if err := decodeStrictJSON(r, &body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_XRAY_REQUEST"})
		return
	}
	metro := body.MetroCode
	if metro == "" {
		metro = "global"
	}
	activeWeights := g.Hsge.Monolith.GetMetroWeights(metro)
	ctx := hsge.DefaultMetroBanditContext()
	if body.Context != nil {
		ctx = *body.Context
	}
	banditWeights, recommendedArm := g.Hsge.Bandit.RecommendContextualWeights(metro, ctx)

	members := make([]hsge.CollisionCandidate, 0, len(body.Members))
	for _, m := range body.Members {
		cell, err := corecrypto.ParseHexCellID(m.SpatialCellID)
		if err != nil {
			cell, _ = corecrypto.LatLngToHexCell(30.2672, -97.7431, 8)
		}
		members = append(members, hsge.CollisionCandidate{
			UserID:      m.UserID,
			CellR8:      cell,
			MetroCellR5: metro,
			Features: hsge.UserRealtimeFeatures{
				UserID:             m.UserID,
				TrustAura:          m.TrustAura,
				PodsParticipated:   m.PodsParticipated,
				ResonatesCast:      m.ResonatesCast,
				RecentAirtimeShare: m.RecentAirtimeShare,
				StateTensor:        m.StateTensor,
			},
		})
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"metroCode":              metro,
		"activeMetroWeights":     activeWeights,
		"linUcbRecommendedArm":   recommendedArm,
		"linUcbSuggestedWeights": banditWeights,
		"explainability":         hsge.EvaluatePodHypergraph(members, activeWeights),
	})
}

type hsgeSurvivalRequest struct {
	PodID                   string    `json:"podId"`
	MemberCount             int       `json:"memberCount"`
	ActiveSpeakerCount      int       `json:"activeSpeakerCount"`
	SilenceSeconds          float64   `json:"silenceSeconds"`
	ElapsedPodSeconds       int       `json:"elapsedPodSeconds"`
	AirtimeShares           []float64 `json:"airtimeShares"`
	TurnTakingEntropy       float64   `json:"turnTakingEntropy"`
	VocalEnergyDropDb       float64   `json:"vocalEnergyDropDb"`
	HasSparkCatalyst        bool      `json:"hasSparkCatalyst"`
	TopicClusterHint        string    `json:"topicClusterHint"`
	Threshold               float64   `json:"threshold"`
	AvailableCatalystUserID string    `json:"availableCatalystUserId"`
}

func (g *RealtimeGateway) handleHsgeSurvivalEvaluate(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	if !g.verifyInternalServiceHeader(r) {
		writeJSON(w, http.StatusUnauthorized, map[string]any{"error": "INTERNAL_SERVICE_AUTH_REQUIRED"})
		return
	}
	var body hsgeSurvivalRequest
	if err := decodeStrictJSON(r, &body); err != nil || body.PodID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_SURVIVAL_PAYLOAD"})
		return
	}
	tel := hsge.PodSurvivalTelemetry{
		PodID:              body.PodID,
		MemberCount:        body.MemberCount,
		ActiveSpeakerCount: body.ActiveSpeakerCount,
		SilenceSeconds:     body.SilenceSeconds,
		ElapsedPodSeconds:  body.ElapsedPodSeconds,
		AirtimeShares:      body.AirtimeShares,
		TurnTakingEntropy:  body.TurnTakingEntropy,
		VocalEnergyDropDb:  body.VocalEnergyDropDb,
		HasSparkCatalyst:   body.HasSparkCatalyst,
		TopicClusterHint:   body.TopicClusterHint,
	}
	nowMs := g.nowUnixMs()
	availCatalyst := strings.TrimSpace(body.AvailableCatalystUserID)
	ev, triggered := g.Hsge.Survival.EvaluateAndIntervene(
		tel,
		body.Threshold,
		availCatalyst,
		nowMs,
	)
	if triggered {
		switch ev.InterventionType {
		case "COSMIC_ICEBREAKER_CARD":
			if entry, members, ok := g.Pods.InjectSystemIcebreaker(body.PodID, ev.SparkPromptText, nowMs); ok {
				cardMsg, _ := json.Marshal(map[string]any{
					"type":    "pod.stream.message",
					"message": entry,
				})
				g.Hub.SendToUsers(members, ws.OpcodeText, cardMsg)
			}
		case "MID_FLIGHT_CATALYST_INJECTION":
			if updatedPod, members, admitted := g.Pods.AdmitMidFlightCatalyst(body.PodID, ev.InjectedCatalystUserId, ev.InjectedCatalystUserId, nowMs); admitted {
				catMsg, _ := json.Marshal(map[string]any{
					"type":           "pod.catalyst.joined",
					"podId":          body.PodID,
					"catalystUserId": ev.InjectedCatalystUserId,
					"pod":            updatedPod,
				})
				g.Hub.SendToUsers(members, ws.OpcodeText, catMsg)
			}
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"triggered":    triggered,
		"hazardScore":  hsge.ComputeCoxSilenceHazard(tel),
		"intervention": ev,
	})
}

func (g *RealtimeGateway) handleGetPodState(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	nowMs := g.nowUnixMs()
	claims, _, err := g.authenticateRequest(r, nowMs)
	if err != nil {
		writeAuthError(w, err)
		return
	}
	if !claims.Adult {
		writeJSON(w, http.StatusForbidden, map[string]any{"error": "STRICT_18_PLUS_VERIFICATION_REQUIRED"})
		return
	}
	if g.isScopeKilled("", nowMs) {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "GLOBAL_KILL_SWITCH_ACTIVE"})
		return
	}
	podID := strings.TrimSpace(r.URL.Query().Get("podId"))
	if podID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "MISSING_POD_ID"})
		return
	}
	room, stream, err := g.Pods.GetPodForParticipant(podID, claims.Sub, nowMs)
	if err != nil {
		writePodError(w, err)
		return
	}
	mutualPeers, _ := g.Pods.GetMyMutualResonates(podID, claims.Sub, nowMs)
	writeJSON(w, http.StatusOK, map[string]any{
		"pod":             room,
		"ephemeralStream": stream,
		"myMutualSparks":  mutualPeers,
	})
}

type issueLivekitTokenRequest struct {
	PodID string `json:"podId"`
}

func (g *RealtimeGateway) handleIssuePodLivekitToken(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	nowMs := g.nowUnixMs()
	claims, _, err := g.authenticateRequest(r, nowMs)
	if err != nil {
		writeAuthError(w, err)
		return
	}
	if !claims.Adult {
		writeJSON(w, http.StatusForbidden, map[string]any{"error": "STRICT_18_PLUS_VERIFICATION_REQUIRED"})
		return
	}
	if g.isScopeKilled("", g.nowUnixMs()) {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "GLOBAL_KILL_SWITCH_ACTIVE"})
		return
	}
	var body issueLivekitTokenRequest
	if err := decodeStrictJSON(r, &body); err != nil || strings.TrimSpace(body.PodID) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_LIVEKIT_TOKEN_REQUEST"})
		return
	}
	grant, err := g.Pods.IssueLivekitSession(strings.TrimSpace(body.PodID), claims.Sub, nowMs)
	if err != nil {
		writePodError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, grant)
}

func (g *RealtimeGateway) handlePostPodMessage(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	nowMs := g.nowUnixMs()
	claims, _, err := g.authenticateRequest(r, nowMs)
	if err != nil {
		writeAuthError(w, err)
		return
	}
	if !claims.Adult {
		writeJSON(w, http.StatusForbidden, map[string]any{"error": "STRICT_18_PLUS_VERIFICATION_REQUIRED"})
		return
	}
	if g.isScopeKilled("", g.nowUnixMs()) {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "GLOBAL_KILL_SWITCH_ACTIVE"})
		return
	}
	var req pod.PostPodMessageRequest
	if err := decodeStrictJSON(r, &req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_POD_MESSAGE_JSON"})
		return
	}
	entry, members, err := g.Pods.AppendEphemeralMessage(claims.Sub, req, nowMs)
	if err != nil {
		if errors.Is(err, pod.ErrGlimpseNsfwBlocked) && len(members) > 0 {
			muteMsg, _ := json.Marshal(map[string]any{
				"type":           "pod.track.muted",
				"podId":          req.PodID,
				"offenderUserId": claims.Sub,
				"policyCode":     "ON_DEVICE_NSFW_GLIMPSE_TRIPWIRE",
			})
			g.Hub.SendToUsers(members, ws.OpcodeText, muteMsg)
		}
		writePodError(w, err)
		return
	}

	wsMsg, _ := json.Marshal(map[string]any{
		"type":    "pod.stream.message",
		"message": entry,
	})
	g.Hub.SendToUsers(members, ws.OpcodeText, wsMsg)
	writeJSON(w, http.StatusCreated, entry)
}

type httpHapticRequest struct {
	PodID              string  `json:"podId"`
	NormalizedPressure float64 `json:"normalizedPressure"`
	PulseBpm           int32   `json:"pulseBpm"`
	HoldingForQuorum   bool    `json:"holdingForQuorum"`
	ClientSentUnixMs   int64   `json:"clientSentUnixMs"`
}

func (g *RealtimeGateway) handlePodHapticOrbRelay(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	nowMs := g.nowUnixMs()
	claims, _, err := g.authenticateRequest(r, nowMs)
	if err != nil {
		writeAuthError(w, err)
		return
	}
	if !claims.Adult {
		writeJSON(w, http.StatusForbidden, map[string]any{"error": "STRICT_18_PLUS_VERIFICATION_REQUIRED"})
		return
	}
	if g.isScopeKilled("", nowMs) {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "GLOBAL_KILL_SWITCH_ACTIVE"})
		return
	}

	var parsedFrame pod.BinaryClientHapticFrame
	contentType := strings.ToLower(strings.TrimSpace(r.Header.Get("Content-Type")))
	if strings.HasPrefix(contentType, "application/octet-stream") {
		rawBytes, readErr := io.ReadAll(io.LimitReader(r.Body, 256))
		_ = r.Body.Close()
		if readErr != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"error": "HAPTIC_READ_FAILED"})
			return
		}
		parsedFrame, err = pod.DecodeClientHapticFrame(rawBytes)
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"error": err.Error()})
			return
		}
	} else {
		var body httpHapticRequest
		if err := decodeStrictJSON(r, &body); err != nil || body.PodID == "" {
			writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_HAPTIC_PAYLOAD"})
			return
		}
		parsedFrame = pod.BinaryClientHapticFrame{
			PodID:              body.PodID,
			NormalizedPressure: body.NormalizedPressure,
			PulseBpm:           body.PulseBpm,
			HoldingForQuorum:   body.HoldingForQuorum,
			ClientSentUnixMs:   body.ClientSentUnixMs,
		}
	}

	broadcastBin, members, justLocked, err := g.Pods.ProcessBinaryHapticFrame(claims.Sub, parsedFrame, nowMs)
	if err != nil {
		writePodError(w, err)
		return
	}
	g.Hub.SendToUsers(members, ws.OpcodeBinary, broadcastBin)
	decodedOut, _ := pod.DecodeServerHapticBroadcast(broadcastBin)

	if justLocked {
		lockMsg, _ := json.Marshal(map[string]any{
			"type":               "pod.quorum.locked",
			"podId":              parsedFrame.PodID,
			"newExpiresAtUnixMs": decodedOut.NewExpiresAtUnixMs,
			"extensionSeconds":   g.Cfg.PodQuorumExtensionSec,
		})
		g.Hub.SendToUsers(members, ws.OpcodeText, lockMsg)
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"quorumJustLocked":     decodedOut.QuorumJustLocked,
		"allHoldingSync":       decodedOut.AllHoldingSync,
		"activeHoldersCount":   decodedOut.ActiveHoldersCount,
		"requiredHoldersCount": decodedOut.RequiredHoldersCount,
		"continuousAllHoldMs":  decodedOut.ContinuousAllHoldMs,
		"newExpiresAtUnixMs":   decodedOut.NewExpiresAtUnixMs,
		"serverRelayUnixMs":    decodedOut.ServerRelayUnixMs,
	})
}

type castResonateRequest struct {
	PodID         string   `json:"podId"`
	TargetUserIDs []string `json:"targetUserIds"`
}

func (g *RealtimeGateway) handleCastPodResonate(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	nowMs := g.nowUnixMs()
	claims, _, err := g.authenticateRequest(r, nowMs)
	if err != nil {
		writeAuthError(w, err)
		return
	}
	if !claims.Adult {
		writeJSON(w, http.StatusForbidden, map[string]any{"error": "STRICT_18_PLUS_VERIFICATION_REQUIRED"})
		return
	}
	if g.isScopeKilled("", nowMs) {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "GLOBAL_KILL_SWITCH_ACTIVE"})
		return
	}
	var body castResonateRequest
	if err := decodeStrictJSON(r, &body); err != nil || strings.TrimSpace(body.PodID) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_RESONATE_PAYLOAD"})
		return
	}
	podID := strings.TrimSpace(body.PodID)

	myMutual, allSubmitted, err := g.Pods.CastDoubleBlindResonate(podID, claims.Sub, body.TargetUserIDs, nowMs)
	if err != nil {
		writePodError(w, err)
		return
	}

	// Notify ONLY newly reciprocated mutual pairs strictly once (zero unilateral signal ever leaves RAM!)
	for _, peerID := range g.Pods.ClaimNewlyNotifiedMutualPeers(podID, claims.Sub) {
		g.Hsge.Hawkes.RecordEvent(claims.Sub, hsge.EventMutualResonate, nowMs)
		g.Hsge.Hawkes.RecordEvent(peerID, hsge.EventMutualResonate, nowMs)
		for _, pairRecipient := range [2][2]string{{claims.Sub, peerID}, {peerID, claims.Sub}} {
			sparkMsg, _ := json.Marshal(map[string]any{
				"type":          "pod.resonate.mutual",
				"podId":         podID,
				"matchedUserId": pairRecipient[1],
			})
			g.Hub.SendToUsers([]string{pairRecipient[0]}, ws.OpcodeText, sparkMsg)
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"recorded":            true,
		"myMutualSparks":      myMutual,
		"allMembersSubmitted": allSubmitted,
	})
}

type internalReapRequest struct {
	PodID string `json:"podId,omitempty"`
}

func (g *RealtimeGateway) handleInternalPodReaper(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	if !g.verifyInternalServiceHeader(r) {
		writeJSON(w, http.StatusUnauthorized, map[string]any{"error": "INTERNAL_SERVICE_AUTH_REQUIRED"})
		return
	}
	nowMs := g.nowUnixMs()
	var body internalReapRequest
	_ = decodeStrictJSON(r, &body)

	if strings.TrimSpace(body.PodID) != "" {
		podID := strings.TrimSpace(body.PodID)
		summary, perUserMutual, members, err := g.Pods.FinalizeAndReapPodNow(podID, nowMs)
		if err != nil {
			writePodError(w, err)
			return
		}
		g.Hsge.Survival.ClearPod(podID)
		for _, uid := range members {
			endMsg, _ := json.Marshal(map[string]any{
				"type":           "pod.destroyed",
				"podId":          podID,
				"myMutualSparks": perUserMutual[uid],
			})
			g.Hub.SendToUsers([]string{uid}, ws.OpcodeText, endMsg)
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"reapedPodSummary":  summary,
			"residualBytesLeft": g.Pods.InspectZeroByteResidual(podID, nowMs),
		})
		return
	}

	gracePods, summaries := g.Pods.ReapExpiredPods(nowMs)
	for _, gp := range gracePods {
		graceMsg, _ := json.Marshal(map[string]any{
			"type":  "pod.grace_resonate",
			"podId": gp.PodId,
		})
		g.Hub.SendToUsers(gp.MemberUserIds, ws.OpcodeText, graceMsg)
	}
	for _, sum := range summaries {
		g.Hsge.Survival.ClearPod(sum.PodID)
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"transitionedToGraceCount": len(gracePods),
		"reapedSummaries":          summaries,
	})
}

func writePodError(w http.ResponseWriter, err error) {
	status := http.StatusBadRequest
	switch {
	case errors.Is(err, pod.ErrPodNotFound):
		status = http.StatusNotFound
	case errors.Is(err, pod.ErrNotPodParticipant), errors.Is(err, pod.ErrParticipantMuted), errors.Is(err, pod.ErrGlimpseNsfwBlocked):
		status = http.StatusForbidden
	case errors.Is(err, pod.ErrPodNotAcceptingMessages), errors.Is(err, pod.ErrQuorumMaxExtensionsHit):
		status = http.StatusConflict
	case errors.Is(err, pod.ErrHapticRateLimited):
		status = http.StatusTooManyRequests
	case errors.Is(err, pod.ErrGlimpseExceedsSixSeconds), errors.Is(err, pod.ErrPodInvalidMessagePayload), errors.Is(err, pod.ErrInvalidResonateTargets):
		status = http.StatusUnprocessableEntity
	}
	writeJSON(w, status, map[string]any{"error": err.Error()})
}

func (g *RealtimeGateway) handleHsgeBanditFeedback(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	if !g.verifyInternalServiceHeader(r) {
		writeJSON(w, http.StatusUnauthorized, map[string]any{"error": "INTERNAL_SERVICE_AUTH_REQUIRED"})
		return
	}
	var fb hsge.PodBanditFeedback
	if err := decodeStrictJSON(r, &fb); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_BANDIT_PAYLOAD"})
		return
	}
	reward := g.Hsge.Bandit.RecordOutcome(fb)
	ctx := hsge.DefaultMetroBanditContext()
	if fb.Context != nil {
		ctx = *fb.Context
	}
	recWeights, selectedArm := g.Hsge.Bandit.RecommendContextualWeights(fb.MetroCode, ctx)
	writeJSON(w, http.StatusOK, map[string]any{
		"compositeReward":    reward,
		"selectedArm":        selectedArm,
		"recommendedWeights": recWeights,
	})
}

func decodeStrictJSON(r *http.Request, dst any) error {
	limited := http.MaxBytesReader(nil, r.Body, maxJsonBodyBytes)
	defer func() { _ = limited.Close() }()
	dec := json.NewDecoder(limited)
	if err := dec.Decode(dst); err != nil {
		return err
	}
	if err := dec.Decode(&struct{}{}); err != io.EOF {
		return errors.New("TRAILING_JSON_TOKENS_FORBIDDEN")
	}
	return nil
}

// buildInstantTextSketch32 produces a deterministic L2-unit 32D feature sketch for first-time flares
// before async `flare.ai.tensor.computed` returns from services/ai-worker.
func buildInstantTextSketch32(liveText string, modality contracts.FlareMediaModality) []float64 {
	vec := make([]float64, 32)
	words := strings.Fields(strings.ToLower(strings.TrimSpace(liveText)))
	if len(words) == 0 {
		vec[int(modality)%32] = 1.0
		return vec
	}
	for _, w := range words {
		h := fnv.New32a()
		_, _ = h.Write([]byte(w))
		sum := h.Sum32()
		slot := int(sum % 32)
		sign := 1.0
		if (sum>>8)&1 == 1 {
			sign = -1.0
		}
		vec[slot] += sign
	}
	normSq := 0.0
	for _, x := range vec {
		normSq += x * x
	}
	if normSq <= 1e-9 {
		vec[0] = 1.0
		return vec
	}
	inv := 1.0 / math.Sqrt(normSq)
	for i := range vec {
		vec[i] *= inv
	}
	return vec
}

func writeAuthError(w http.ResponseWriter, err error) {
	status := http.StatusUnauthorized
	if errors.Is(err, auth.ErrEnclaveBanned) {
		status = http.StatusForbidden
	}
	writeJSON(w, status, map[string]any{"error": err.Error()})
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func newConnID() string {
	var b [12]byte
	_, _ = rand.Read(b[:])
	return "ws_" + hex.EncodeToString(b[:])
}

// Phase 07: Ambient Co-Presence and Double-Blind Open Door Handlers

func (g *RealtimeGateway) handleOrbitPresence(w http.ResponseWriter, r *http.Request) {
	nowMs := g.nowUnixMs()
	claims, _, err := g.authenticateRequest(r, nowMs)
	if err != nil {
		writeAuthError(w, err)
		return
	}

	switch r.Method {
	case http.MethodPost:
		var req struct {
			StatusBeacon  string `json:"statusBeacon"`
			SpatialCellID string `json:"spatialCellId"`
			IsAudioActive bool   `json:"isAudioActive"`
			IsMuted       bool   `json:"isMuted"`
			Disarm        bool   `json:"disarm"`
		}
		if err := decodeStrictJSON(r, &req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"error": "MALFORMED_JSON_PAYLOAD"})
			return
		}
		if req.Disarm {
			g.Orbit.DisarmPresence(claims.Sub)
			writeJSON(w, http.StatusOK, map[string]any{"status": "disarmed"})
			return
		}
		state := g.Orbit.UpdatePresence(orbit.AmbientPresenceState{
			UserID:        claims.Sub,
			StatusBeacon:  req.StatusBeacon,
			SpatialCellID: req.SpatialCellID,
			IsAudioActive: req.IsAudioActive,
			IsMuted:       req.IsMuted,
		}, nowMs)
		writeJSON(w, http.StatusOK, map[string]any{"presence": state})

	case http.MethodGet:
		targetUserID := strings.TrimSpace(r.URL.Query().Get("targetUserId"))
		if targetUserID == "" {
			writeJSON(w, http.StatusBadRequest, map[string]any{"error": "MISSING_TARGET_USER_ID"})
			return
		}
		state, found := g.Orbit.GetPresence(targetUserID, claims.Sub, nowMs)
		if !found {
			writeJSON(w, http.StatusNotFound, map[string]any{"error": "PRESENCE_UNAVAILABLE_OR_UNAUTHORIZED"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"presence": state})

	default:
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
	}
}

func (g *RealtimeGateway) handleOpenDoorBeacon(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	nowMs := g.nowUnixMs()
	claims, _, err := g.authenticateRequest(r, nowMs)
	if err != nil {
		writeAuthError(w, err)
		return
	}

	var req struct {
		PeerUserID    string `json:"peerUserId"`
		IntentCode    string `json:"intentCode"`
		SpatialCellID string `json:"spatialCellId"`
		EpochSlot     int64  `json:"epochSlot"`
	}
	if err := decodeStrictJSON(r, &req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "MALFORMED_JSON_PAYLOAD"})
		return
	}
	if req.PeerUserID == "" || req.IntentCode == "" {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "PEER_USER_ID_AND_INTENT_REQUIRED"})
		return
	}

	res, matched, err := g.Orbit.SubmitOpenDoorBeacon(orbit.OpenDoorSubmission{
		UserID:        claims.Sub,
		PeerUserID:    req.PeerUserID,
		IntentCode:    req.IntentCode,
		SpatialCellID: req.SpatialCellID,
		EpochSlot:     req.EpochSlot,
	}, nowMs)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": err.Error()})
		return
	}

	if matched && res != nil {
		matchPayload, _ := json.Marshal(map[string]any{
			"type":  "opendoor.beacon.matched",
			"match": res,
		})
		g.Hub.SendToUsers([]string{res.UserA, res.UserB}, ws.OpcodeText, matchPayload)
		writeJSON(w, http.StatusOK, map[string]any{
			"matched": true,
			"matchId": res.MatchID,
		})
		return
	}

	// Zero-leak return
	writeJSON(w, http.StatusOK, map[string]any{
		"matched": false,
		"status":  "pending_resonance",
	})
}

func (g *RealtimeGateway) handleGuardianEscalateNotify(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	// Verify internal service auth (supports both x-flare-service-token and legacy X-Internal-Secret)
	internalHdr := strings.TrimSpace(r.Header.Get("X-Internal-Secret"))
	if !g.verifyInternalServiceHeader(r) && (internalHdr == "" || !corecrypto.ConstantTimeTokenEqual(g.Cfg.InternalServiceSecretHex, internalHdr)) {
		writeJSON(w, http.StatusUnauthorized, map[string]any{"error": "INVALID_INTERNAL_SECRET"})
		return
	}

	var req struct {
		SessionID       string   `json:"sessionId"`
		ProtectedUserID string   `json:"protectedUserId"`
		GuardianUserIDs []string `json:"guardianUserIds"`
	}
	if err := decodeStrictJSON(r, &req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "MALFORMED_JSON_PAYLOAD"})
		return
	}

	nowMs := g.nowUnixMs()
	if len(req.GuardianUserIDs) > 0 {
		alertMsg, _ := json.Marshal(map[string]any{
			"type":            "guardian.escalation.alert",
			"sessionId":       req.SessionID,
			"protectedUserId": req.ProtectedUserID,
			"triggeredAtMs":   nowMs,
		})
		g.Hub.SendToUsers(req.GuardianUserIDs, ws.OpcodeText, alertMsg)
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"dispatched":      true,
		"guardianCount":   len(req.GuardianUserIDs),
		"timestampUnixMs": nowMs,
	})
}

func (g *RealtimeGateway) handleSerendipityGlitch(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	nowMs := g.nowUnixMs()
	claims, _, err := g.authenticateRequest(r, nowMs)
	if err != nil {
		writeAuthError(w, err)
		return
	}
	var req struct {
		Lat float64 `json:"lat"`
		Lng float64 `json:"lng"`
	}
	if err := decodeStrictJSON(r, &req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "MALFORMED_JSON_PAYLOAD"})
		return
	}
	res, err := g.Serendipity.RecordGlitchBeacon(claims.Sub, req.Lat, req.Lng, nowMs)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"recorded": true, "discovery": res})
}

func (g *RealtimeGateway) handleSerendipitySoundtrack(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	nowMs := g.nowUnixMs()
	claims, _, err := g.authenticateRequest(r, nowMs)
	if err != nil {
		writeAuthError(w, err)
		return
	}
	var req struct {
		ISRC      string `json:"isrc"`
		OffsetSec int32  `json:"offsetSec"`
	}
	if err := decodeStrictJSON(r, &req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "MALFORMED_JSON_PAYLOAD"})
		return
	}
	match, err := g.Serendipity.RecordPlayback(claims.Sub, req.ISRC, req.OffsetSec, nowMs)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"reported": true, "match": match})
}

func (g *RealtimeGateway) handleSerendipityShowdownVote(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	nowMs := g.nowUnixMs()
	claims, _, err := g.authenticateRequest(r, nowMs)
	if err != nil {
		writeAuthError(w, err)
		return
	}
	var req struct {
		ShowdownID string `json:"showdownId"`
		DistrictID string `json:"districtId"`
		Choice     string `json:"choice"`
	}
	if err := decodeStrictJSON(r, &req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "MALFORMED_JSON_PAYLOAD"})
		return
	}
	res, err := g.Serendipity.CastShowdownVote(req.ShowdownID, claims.Sub, req.DistrictID, req.Choice, nowMs)
	if err != nil {
		writeJSON(w, http.StatusConflict, map[string]any{"error": err.Error()})
		return
	}
	g.Hsge.Hawkes.RecordEvent(claims.Sub, hsge.EventShowdownVoted, nowMs)
	writeJSON(w, http.StatusOK, res)
}

func (g *RealtimeGateway) handleSerendipityPodPass(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	nowMs := g.nowUnixMs()
	claims, _, err := g.authenticateRequest(r, nowMs)
	if err != nil {
		writeAuthError(w, err)
		return
	}
	var req struct {
		Action      string `json:"action"`
		TargetPodID string `json:"targetPodId"`
		PassToken   string `json:"passToken"`
	}
	if err := decodeStrictJSON(r, &req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "MALFORMED_JSON_PAYLOAD"})
		return
	}
	if req.Action == "redeem" {
		res, err := g.Serendipity.RedeemPodPass(req.PassToken, claims.Sub, nowMs)
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, res)
		return
	}
	res, err := g.Serendipity.GeneratePodPass(claims.Sub, req.TargetPodID, nowMs)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusCreated, res)
}

func (g *RealtimeGateway) handleBillingVenueUpsert(w http.ResponseWriter, r *http.Request) {
	if !g.verifyInternalServiceHeader(r) {
		writeJSON(w, http.StatusUnauthorized, map[string]any{"error": "UNAUTHORIZED_INTERNAL_SERVICE"})
		return
	}
	switch r.Method {
	case http.MethodPost:
		var cfg billing.VenueCpaConfig
		if err := decodeStrictJSON(r, &cfg); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"error": "MALFORMED_JSON_PAYLOAD"})
			return
		}
		ok, reason := billing.ValidateCpaBid(cfg.CpaBidCents, cfg.DailyBudgetCents, cfg.DailySpentCents)
		if !ok {
			writeJSON(w, http.StatusBadRequest, map[string]any{"error": reason})
			return
		}
		g.Billing.UpsertVenue(&cfg)
		writeJSON(w, http.StatusOK, cfg)
	case http.MethodGet:
		venueID := strings.TrimSpace(r.URL.Query().Get("venueId"))
		v, ok := g.Billing.GetVenue(venueID)
		if !ok {
			writeJSON(w, http.StatusNotFound, map[string]any{"error": "VENUE_NOT_FOUND"})
			return
		}
		writeJSON(w, http.StatusOK, v)
	default:
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
	}
}

func (g *RealtimeGateway) handleBillingCheckinValidate(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "METHOD_NOT_ALLOWED"})
		return
	}
	if !g.verifyInternalServiceHeader(r) {
		writeJSON(w, http.StatusUnauthorized, map[string]any{"error": "UNAUTHORIZED_INTERNAL_SERVICE"})
		return
	}
	var req struct {
		UserAttestedMs  int64 `json:"userAttestedMs"`
		VenueAttestedMs int64 `json:"venueAttestedMs"`
	}
	if err := decodeStrictJSON(r, &req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "MALFORMED_JSON_PAYLOAD"})
		return
	}
	res := billing.ValidateDualAttestation(req.UserAttestedMs, req.VenueAttestedMs)
	writeJSON(w, http.StatusOK, map[string]any{
		"isDualAttested": res.IsDualAttested,
		"fraudFlags":     res.FraudFlags,
		"timeDeltaMs":    res.TimeDeltaMs,
	})
}
