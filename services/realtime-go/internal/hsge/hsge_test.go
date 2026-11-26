package hsge_test

import (
	"fmt"
	"testing"
	"time"

	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/cache"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/hsge"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/contracts"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/corecrypto"
)

func TestHawkesFourierOrbitExcitationAndCuckooTinyLFUMonolith(t *testing.T) {
	nowMs := int64(1764100000000)
	nats := cache.NewNatsMeshBridge()
	coord := hsge.NewHsgeOmegaCoordinator(nats)

	// 1. Fourier Circadian Baseline peaks near 9:09 PM (21:09) >> 4:00 AM trough
	if hsge.CircadianBaselineFractional(21.15) <= hsge.CircadianBaselineFractional(4.0)+0.20 {
		t.Fatalf("expected 9:09 PM Fourier circadian baseline >> 4:00 AM trough")
	}

	base := coord.Hawkes.PredictIntensity("usr_1", 21, nowMs)
	coord.Hawkes.RecordEvent("usr_1", hsge.EventOpenDoorArmed, nowMs)
	coord.Hawkes.RecordOrbitPeerExcitation("usr_1", "usr_inner_friend", contracts.ORBIT_TIER_INNER_ORBIT, hsge.EventFlareEmitted, nowMs)
	excited := coord.Hawkes.PredictIntensity("usr_1", 21, nowMs+1000)
	if excited <= base+0.25 {
		t.Fatalf("expected self + Inner Orbit Hawkes excitation (%f) >> baseline (%f)", excited, base)
	}

	okPulse1, _ := coord.Hawkes.ShouldTriggerAmbientPulse("usr_1", 21, nowMs+2000)
	okPulse2, _ := coord.Hawkes.ShouldTriggerAmbientPulse("usr_1", 21, nowMs+60000)
	if !okPulse1 || okPulse2 {
		t.Fatalf("expected 1st pulse allowed and 2nd blocked by 2h anti-spam cooldown: %v / %v", okPulse1, okPulse2)
	}

	// 2. Core 9 4-Way Cuckoo Hash + TinyLFU Count-Min Admission protects hot active pod users
	for touch := 0; touch < 12; touch++ {
		coord.Monolith.UpsertUserFeatures(hsge.UserRealtimeFeatures{
			UserID:      "usr_hot_pod_leader",
			DisplayName: "Maya",
			TrustAura:   88.0,
		}, nowMs)
	}
	// Flood 4,000 one-shot cold users across Monolith shards; hot user must survive eviction!
	for c := 0; c < 4000; c++ {
		coord.Monolith.UpsertUserFeatures(hsge.UserRealtimeFeatures{
			UserID:    fmt.Sprintf("usr_cold_scan_%d", c),
			TrustAura: 65.0,
		}, nowMs-120_000)
	}
	gotHot, ok := coord.Monolith.GetUserFeatures("usr_hot_pod_leader")
	if !ok || gotHot.TrustAura != 88.0 {
		t.Fatalf("expected Cuckoo+TinyLFU Monolith to protect hot user against cold scan flood: ok=%v feat=%+v", ok, gotHot)
	}

	if flushed := coord.Monolith.Flush10sDeltaIfDue(nats, nowMs); flushed == 0 {
		t.Fatalf("expected dirty users flushed on 10s sync")
	}
}

func TestMultiBeamHypergraphAntiOutcastEmpathicDyadAndMusicSync(t *testing.T) {
	cell, _ := corecrypto.LatLngToHexCell(30.2672, -97.7431, 8)
	weights := hsge.DefaultHsgeOmegaWeights("us-atx")

	pool := make([]hsge.CollisionCandidate, 0, 26)
	for i := 0; i < 24; i++ {
		role := contracts.SOCIAL_ROLE_ARCHETYPE_BALANCED_PEER
		if i == 3 {
			role = contracts.SOCIAL_ROLE_ARCHETYPE_SPARK_CATALYST
		} else if i == 7 {
			role = contracts.SOCIAL_ROLE_ARCHETYPE_WARM_LISTENER
		}
		emb := make([]float64, 64)
		emb[0] = 0.8
		emb[1] = 0.6
		emb[i%16+2] = 0.15
		pool = append(pool, hsge.CollisionCandidate{
			FlareID:        fmt.Sprintf("flr_%d", i),
			UserID:         fmt.Sprintf("usr_%d", i),
			DisplayName:    fmt.Sprintf("Peer %d", i),
			CellR8:         cell,
			MetroCellR5:    "fh3:r5:-262:90",
			RequestedRing:  contracts.SPATIAL_RING_NEIGHBORHOOD,
			EnqueuedUnixMs: 1764100000000,
			Features: hsge.UserRealtimeFeatures{
				UserID:             fmt.Sprintf("usr_%d", i),
				TrustAura:          78.0,
				PodsParticipated:   15,
				ResonatesCast:      4,
				RecentAirtimeShare: 0.20,
				StateTensor: contracts.HumanStateTensor{
					UserId:               fmt.Sprintf("usr_%d", i),
					SemanticEmbedding:    emb,
					Affective:            &contracts.AffectiveCircumplex{Valence: 0.4, Arousal: 0.2, VulnerabilityDepth: 0.4},
					Prosody:              &contracts.AcousticProsodyVector{PitchVariance: 0.4, SpeechRateWps: 2.8, VocalWarmth: 0.8, EnergyDb: -16},
					ActiveTrackIsrc:      "USUM71604759",
					ActiveTrackOffsetSec: 42,
					PragmaticTone:        contracts.PRAGMATIC_TONE_SINCERE,
					RoleArchetype:        role,
				},
			},
		})
	}
	// Add an incompatible 5th-wheel outcast into the pool; solver MUST reject them via MinMemberInclusion
	outcastEmb := make([]float64, 64)
	outcastEmb[0] = -0.9
	outcastEmb[1] = -0.4
	pool = append(pool, hsge.CollisionCandidate{
		FlareID:        "flr_outcast",
		UserID:         "usr_outcast_5th_wheel",
		CellR8:         cell,
		MetroCellR5:    "fh3:r5:-262:90",
		RequestedRing:  contracts.SPATIAL_RING_NEIGHBORHOOD,
		EnqueuedUnixMs: 1764100000000,
		Features: hsge.UserRealtimeFeatures{
			UserID:    "usr_outcast_5th_wheel",
			TrustAura: 75.0,
			StateTensor: contracts.HumanStateTensor{
				UserId:            "usr_outcast_5th_wheel",
				SemanticEmbedding: outcastEmb,
				PragmaticTone:     contracts.PRAGMATIC_TONE_HIGH_ENERGY_HYPE,
				RoleArchetype:     contracts.SOCIAL_ROLE_ARCHETYPE_BALANCED_PEER,
			},
		},
	})

	solver := hsge.NewSimplicialHypergraphSolver()
	t0 := time.Now()
	solved, ok := solver.SolveOptimalPod(pool[0], pool, contracts.SPATIAL_RING_NEIGHBORHOOD, weights, 5)
	elapsedMs := float64(time.Since(t0).Microseconds()) / 1000.0

	if !ok || len(solved.Members) != 5 {
		t.Fatalf("expected 5-member optimal pod, ok=%v len=%d", ok, len(solved.Members))
	}
	if elapsedMs >= 40.0 {
		t.Fatalf("expected <40ms Multi-Beam+2-Opt hypergraph SLA, got %.3fms", elapsedMs)
	}
	if !solved.Explainability.HasSparkCatalyst || !solved.Explainability.HasWarmListener {
		t.Fatalf("expected solver to select both Spark Catalyst and Warm Listener: %+v", solved.Explainability)
	}
	if solved.Explainability.SynchronicityBonus <= 0 {
		t.Fatalf("expected positive Soundtrack ISRC +-5s synchronicity bonus: %+v", solved.Explainability)
	}
	for _, m := range solved.Members {
		if m.UserID == "usr_outcast_5th_wheel" {
			t.Fatal("solver included isolated 5th-wheel outcast despite better cohesive peers!")
		}
	}
}

func TestCoxWeibullSurvivalDoublyRobustCateBayesianGoldenSplitAndLinUCB(t *testing.T) {
	autopilot := hsge.NewCoxSurvivalAutopilot()
	ev, triggered := autopilot.EvaluateAndIntervene(hsge.PodSurvivalTelemetry{
		PodID:              "pod_silent_1",
		MemberCount:        5,
		ActiveSpeakerCount: 0,
		SilenceSeconds:     26.0,
		ElapsedPodSeconds:  95,
		AirtimeShares:      []float64{0.7, 0.1, 0.1, 0.05, 0.05},
		VocalEnergyDropDb:  7.5,
		HasSparkCatalyst:   false,
		TopicClusterHint:   "music",
	}, 0.70, "usr_catalyst_99", 1764100000000)

	if !triggered || ev.InterventionType != "MID_FLIGHT_CATALYST_INJECTION" || ev.InjectedCatalystUserId != "usr_catalyst_99" {
		t.Fatalf("expected severe silence hazard to inject catalyst, got triggered=%v ev=%+v", triggered, ev)
	}

	// Doubly-Robust CATE penalizes lopsided midpoint travel |2m - 38m| vs symmetric |12m - 12m|
	cateSymmetric := hsge.ComputeCausalIrlUpliftDetailed(hsge.CausalIrlContext{
		OrbitTier:        contracts.ORBIT_TIER_OUTER_ORBIT,
		MutualResonates:  2,
		TravelMinutesA:   12,
		TravelMinutesB:   12,
		VenueDiscountPct: 15,
		UserTrustAura:    82,
	})
	cateAsymmetric := hsge.ComputeCausalIrlUpliftDetailed(hsge.CausalIrlContext{
		OrbitTier:        contracts.ORBIT_TIER_OUTER_ORBIT,
		MutualResonates:  2,
		TravelMinutesA:   2,
		TravelMinutesB:   38,
		VenueDiscountPct: 15,
		UserTrustAura:    82,
	})
	if cateSymmetric <= cateAsymmetric+0.10 {
		t.Fatalf("expected symmetric midpoint CATE (%f) >> lopsided travel CATE (%f)", cateSymmetric, cateAsymmetric)
	}

	// Empirical-Bayes Beta-Binomial + District JSD Golden-Split Scorer
	goldenDistrictScore := hsge.ScoreGoldenSplitPrompt(hsge.ShowdownPromptCandidate{
		PromptID:             "p_golden_jsd",
		PredictedOptionARate: 0.48,
		ObservedVotesA:       485,
		ObservedVotesB:       515,
		DistrictOptionARates: []float64{0.68, 0.31, 0.65, 0.34},
		HistoricalShareRate:  0.32,
	})
	blowoutScore := hsge.ScoreGoldenSplitPrompt(hsge.ShowdownPromptCandidate{
		PromptID:             "p_blowout",
		PredictedOptionARate: 0.91,
		ObservedVotesA:       910,
		ObservedVotesB:       90,
		HistoricalShareRate:  0.32,
	})
	if goldenDistrictScore <= blowoutScore+0.25 {
		t.Fatalf("expected 48/52 JSD Golden-Split score (%f) >> 91/9 blowout (%f)", goldenDistrictScore, blowoutScore)
	}

	// 6D Disjoint LinUCB learns distinct optimal arms per real-time metro context
	bandit := hsge.NewContextualBanditTuner()
	silentCtx := hsge.MetroBanditContext{LiquidityDensity: 0.3, SilenceHazardStress: 0.95}
	denseCtx := hsge.MetroBanditContext{LiquidityDensity: 0.95, EveningPeakFlag: 1.0, WeatherFriction: 0.8}
	for i := 0; i < 16; i++ {
		bandit.RecordContextualOutcome(hsge.PodBanditFeedback{
			MetroCode: "us-atx", ArmID: "HIGH_CATALYST_ENTROPY", EarlyFlowScore: 0.95, MutualResonateRate: 0.9, QuorumLocked: true,
		}, silentCtx)
		bandit.RecordContextualOutcome(hsge.PodBanditFeedback{
			MetroCode: "us-atx", ArmID: "DEEP_SEMANTIC_EMPATHY", EarlyFlowScore: 0.95, MutualResonateRate: 0.9, QuorumLocked: true,
		}, denseCtx)
	}
	_, armSilent := bandit.RecommendContextualWeights("us-atx", silentCtx)
	_, armDense := bandit.RecommendContextualWeights("us-atx", denseCtx)
	if armSilent != "HIGH_CATALYST_ENTROPY" || armDense != "DEEP_SEMANTIC_EMPATHY" {
		t.Fatalf("expected LinUCB contextual separation, got silent=%s dense=%s", armSilent, armDense)
	}
}

func TestTenThousandAgentMonteCarloCitySimulationAndParaphrasedRaidIsolation(t *testing.T) {
	weights := hsge.DefaultHsgeOmegaWeights("us-atx")
	summary := hsge.RunMonteCarloCitySimulation("sim_10k_gate05_v2", 10000, weights, 20261126)

	if summary.VirtualAgentCount != 10000 {
		t.Fatalf("expected 10000 simulated agents, got %d", summary.VirtualAgentCount)
	}
	if summary.EmptyPodRate != 0.0 {
		t.Fatalf("expected strict 0%% empty pod rate, got %f", summary.EmptyPodRate)
	}
	if summary.MirrorPodIsolationRate < 0.999 {
		t.Fatalf("expected 100%% Phantom Mirror-Pod isolation across trolls, clones & LLM-paraphrased raiders, got %f", summary.MirrorPodIsolationRate)
	}
	if summary.P99MatchLatencyMs >= 2500.0 {
		t.Fatalf("expected p99 < 2500ms, got %f", summary.P99MatchLatencyMs)
	}
	if !summary.ApprovedForProduction {
		t.Fatalf("expected 10,000-agent simulation to pass production approval gate: %+v", summary)
	}

	coord := hsge.NewHsgeOmegaCoordinator(nil)
	cell, _ := corecrypto.LatLngToHexCell(30.2672, -97.7431, 8)
	var trolls []hsge.CollisionCandidate
	for i := 0; i < 4; i++ {
		trolls = append(trolls, hsge.CollisionCandidate{
			FlareID:        fmt.Sprintf("tflr_%d", i),
			UserID:         fmt.Sprintf("troll_%d", i),
			CellR8:         cell,
			MetroCellR5:    "fh3:r5:-262:90",
			EnqueuedUnixMs: 1764100000000,
			Features:       hsge.UserRealtimeFeatures{UserID: fmt.Sprintf("troll_%d", i), TrustAura: 10.0},
		})
	}
	_, mirrorPods := coord.MatchBatchIntoPods(trolls, weights, 1764100000000)
	if len(mirrorPods) != 1 || !mirrorPods[0].IsPhantomMirrorPod {
		t.Fatalf("expected 1 internal mirror pod, got %+v", mirrorPods)
	}
	clientView := hsge.ProjectPodForClient(mirrorPods[0])
	if clientView.IsPhantomMirrorPod {
		t.Fatal("ProjectPodForClient leaked IsPhantomMirrorPod=true to troll client!")
	}
}

func TestSubatomicAuditMultiHexSpectralRaidAndMonolithDeepClone(t *testing.T) {
	nowMs := int64(1764100000000)
	coord := hsge.NewHsgeOmegaCoordinator(nil)

	// 1. Raiders scattering bots across adjacent kRing(1) hexes (instead of a single hex) are still 100% caught!
	center, _ := corecrypto.LatLngToHexCell(30.2672, -97.7431, 8)
	ring := corecrypto.HexKRing(center, 1)
	var scattered []hsge.CollisionCandidate
	for i := 0; i < 4; i++ {
		scattered = append(scattered, hsge.CollisionCandidate{
			FlareID:        fmt.Sprintf("sc_flr_%d", i),
			UserID:         fmt.Sprintf("sc_bot_%d", i),
			CellR8:         ring[i%len(ring)],
			MetroCellR5:    "us-atx",
			EnqueuedUnixMs: nowMs + int64(i*250),
			Features: hsge.UserRealtimeFeatures{
				UserID:    fmt.Sprintf("sc_bot_%d", i),
				TrustAura: 62.0,
				StateTensor: contracts.HumanStateTensor{
					SemanticEmbedding: []float64{0.98, 0.20, 0, 0},
					Affective:         &contracts.AffectiveCircumplex{Arousal: 0.22},
				},
			},
		})
	}
	auth, quar := coord.RaidGuard.PartitionAuthenticVsMirror(scattered, nowMs+1000)
	if len(auth) != 0 || len(quar) != 4 {
		t.Fatalf("expected all 4 multi-hex scattered raiders quarantined, got auth=%d quar=%d", len(auth), len(quar))
	}

	// 2. Monolith deep-clone isolation: mutating returned OrbitPeers/SemanticEmbedding never corrupts shard state
	orig := hsge.UserRealtimeFeatures{
		UserID:     "usr_clone_guard",
		TrustAura:  80,
		OrbitPeers: map[string]contracts.OrbitTier{"usr_friend": contracts.ORBIT_TIER_OUTER_ORBIT},
		StateTensor: contracts.HumanStateTensor{
			SemanticEmbedding: []float64{0.6, 0.8},
		},
	}
	coord.Monolith.UpsertUserFeatures(orig, nowMs)
	fetched, _ := coord.Monolith.GetUserFeatures("usr_clone_guard")
	fetched.OrbitPeers["usr_friend"] = contracts.ORBIT_TIER_UNSPECIFIED
	fetched.StateTensor.SemanticEmbedding[0] = -999.0

	reFetched, _ := coord.Monolith.GetUserFeatures("usr_clone_guard")
	if reFetched.OrbitPeers["usr_friend"] != contracts.ORBIT_TIER_OUTER_ORBIT || reFetched.StateTensor.SemanticEmbedding[0] != 0.6 {
		t.Fatalf("Monolith leaked shared mutable map/slice reference: %+v", reFetched)
	}
}
