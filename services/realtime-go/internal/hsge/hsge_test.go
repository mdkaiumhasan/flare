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

func TestHawkesReceptivityAndMonolith10sStreamingStore(t *testing.T) {
	nowMs := int64(1764100000000)
	nats := cache.NewNatsMeshBridge()
	coord := hsge.NewHsgeOmegaCoordinator(nats)

	base := coord.Hawkes.PredictIntensity("usr_1", 21, nowMs)
	coord.Hawkes.RecordEvent("usr_1", hsge.EventOpenDoorArmed, nowMs)
	coord.Hawkes.RecordEvent("usr_1", hsge.EventMutualResonate, nowMs)
	excited := coord.Hawkes.PredictIntensity("usr_1", 21, nowMs+1000)
	if excited <= base {
		t.Fatalf("expected self-exciting Hawkes intensity (%f) > baseline (%f)", excited, base)
	}

	okPulse1, _ := coord.Hawkes.ShouldTriggerAmbientPulse("usr_1", 21, nowMs+2000)
	okPulse2, _ := coord.Hawkes.ShouldTriggerAmbientPulse("usr_1", 21, nowMs+60000)
	if !okPulse1 || okPulse2 {
		t.Fatalf("expected 1st pulse allowed and 2nd blocked by 2h anti-spam cooldown: %v / %v", okPulse1, okPulse2)
	}

	coord.Monolith.UpsertUserFeatures(hsge.UserRealtimeFeatures{
		UserID:      "usr_1",
		DisplayName: "Maya",
		TrustAura:   82.0,
	}, nowMs)

	if flushed := coord.Monolith.Flush10sDeltaIfDue(nats, nowMs); flushed != 1 {
		t.Fatalf("expected 1 dirty user flushed on 10s sync, got %d", flushed)
	}
}

func TestHypergraphPodSolverUnder40msAndCatalystListenerBalance(t *testing.T) {
	cell, _ := corecrypto.LatLngToHexCell(30.2672, -97.7431, 8)
	weights := hsge.DefaultHsgeOmegaWeights("us-atx")

	pool := make([]hsge.CollisionCandidate, 0, 24)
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
				TrustAura:          75.0,
				RecentAirtimeShare: 0.20,
				StateTensor: contracts.HumanStateTensor{
					UserId:            fmt.Sprintf("usr_%d", i),
					SemanticEmbedding: emb,
					Affective:         &contracts.AffectiveCircumplex{Valence: 0.4, Arousal: 0.2, VulnerabilityDepth: 0.4},
					PragmaticTone:     contracts.PRAGMATIC_TONE_SINCERE,
					RoleArchetype:     role,
				},
			},
		})
	}

	solver := hsge.NewSimplicialHypergraphSolver()
	t0 := time.Now()
	solved, ok := solver.SolveOptimalPod(pool[0], pool, contracts.SPATIAL_RING_NEIGHBORHOOD, weights, 5)
	elapsedMs := float64(time.Since(t0).Microseconds()) / 1000.0

	if !ok || len(solved.Members) != 5 {
		t.Fatalf("expected 5-member optimal pod, ok=%v len=%d", ok, len(solved.Members))
	}
	if elapsedMs >= 40.0 {
		t.Fatalf("expected <40ms hypergraph solve SLA, got %.3fms", elapsedMs)
	}
	if !solved.Explainability.HasSparkCatalyst || !solved.Explainability.HasWarmListener {
		t.Fatalf("expected solver to select both Spark Catalyst and Warm Listener: %+v", solved.Explainability)
	}
}

func TestCoxSurvivalAutopilotAndCores6And7(t *testing.T) {
	autopilot := hsge.NewCoxSurvivalAutopilot()
	ev, triggered := autopilot.EvaluateAndIntervene(hsge.PodSurvivalTelemetry{
		PodID:              "pod_silent_1",
		MemberCount:        5,
		ActiveSpeakerCount: 0,
		SilenceSeconds:     28.0,
		ElapsedPodSeconds:  95,
		AirtimeShares:      []float64{0.7, 0.1, 0.1, 0.05, 0.05},
		HasSparkCatalyst:   false,
		TopicClusterHint:   "music",
	}, 0.70, "usr_catalyst_99", 1764100000000)

	if !triggered || ev.InterventionType != "MID_FLIGHT_CATALYST_INJECTION" || ev.InjectedCatalystUserId != "usr_catalyst_99" {
		t.Fatalf("expected severe silence hazard to inject catalyst, got triggered=%v ev=%+v", triggered, ev)
	}

	cateInner := hsge.ComputeCausalIrlUpliftCATE(contracts.ORBIT_TIER_INNER_ORBIT, 3, 9.0, 15, 85.0)
	cateDistant := hsge.ComputeCausalIrlUpliftCATE(contracts.ORBIT_TIER_SPARK_PENDING, 0, 42.0, 0, 50.0)
	if cateInner <= cateDistant {
		t.Fatalf("expected Inner Orbit nearby CATE (%f) > distant Spark CATE (%f)", cateInner, cateDistant)
	}

	goldenScore := hsge.ScoreGoldenSplitPrompt(hsge.ShowdownPromptCandidate{
		PromptID:             "p_golden",
		PredictedOptionARate: 0.48,
		HistoricalShareRate:  0.30,
	})
	blowoutScore := hsge.ScoreGoldenSplitPrompt(hsge.ShowdownPromptCandidate{
		PromptID:             "p_blowout",
		PredictedOptionARate: 0.91,
		HistoricalShareRate:  0.30,
	})
	if goldenScore <= blowoutScore {
		t.Fatalf("expected 48/52 Golden-Split score (%f) > 91/9 blowout (%f)", goldenScore, blowoutScore)
	}
}

func TestTenThousandAgentMonteCarloCitySimulationAndMirrorIsolation(t *testing.T) {
	weights := hsge.DefaultHsgeOmegaWeights("us-atx")
	summary := hsge.RunMonteCarloCitySimulation("sim_10k_gate05", 10000, weights, 20261126)

	if summary.VirtualAgentCount != 10000 {
		t.Fatalf("expected 10000 simulated agents, got %d", summary.VirtualAgentCount)
	}
	if summary.EmptyPodRate != 0.0 {
		t.Fatalf("expected strict 0%% empty pod rate, got %f", summary.EmptyPodRate)
	}
	if summary.MirrorPodIsolationRate < 0.999 {
		t.Fatalf("expected 100%% Phantom Mirror-Pod isolation for trolls/raiders, got %f", summary.MirrorPodIsolationRate)
	}
	if summary.P99MatchLatencyMs >= 2500.0 {
		t.Fatalf("expected p99 < 2500ms, got %f", summary.P99MatchLatencyMs)
	}
	if !summary.ApprovedForProduction {
		t.Fatalf("expected 10,000-agent simulation to pass production approval gate: %+v", summary)
	}

	// Verify anti-tipoff client projection strips IsPhantomMirrorPod and uses opaque pod IDs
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
