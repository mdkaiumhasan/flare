package hsge

import (
	"math"
	"sync"

	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/contracts"
)

const (
	raidBurstWindowMs        int64   = 15 * 1000
	raidCosineCloneThreshold float64 = 0.985
	mirrorAuraThreshold      float64 = 25.0
	maxRaidTrackedCells      int     = 5000
	maxBanditMetros          int     = 512
)

type RaidAssessment struct {
	RouteToPhantomMirror bool    `json:"routeToPhantomMirror"`
	SpectralRaidScore    float64 `json:"spectralRaidScore"`
	TriggerReason        string  `json:"triggerReason"`
}

// SpectralRaidDetector (HSGE-OMEGA Core 8):
// Detects coordinated raid swarms (high-density embedding clones arriving in synchronized bursts)
// and low-TrustAura trolls, silently routing them into isolated Phantom Mirror-Pod sandboxes
// with 0% spillover into authentic human pods.
type SpectralRaidDetector struct {
	mu            sync.Mutex
	recentByCell  map[string][]CollisionCandidate
}

func NewSpectralRaidDetector() *SpectralRaidDetector {
	return &SpectralRaidDetector{
		recentByCell: make(map[string][]CollisionCandidate),
	}
}

func (d *SpectralRaidDetector) AssessCandidate(cand CollisionCandidate, nowUnixMs int64) RaidAssessment {
	// 1. Immediate TrustAura shadow quarantine (< 25.0)
	if cand.Features.TrustAura < mirrorAuraThreshold {
		return RaidAssessment{
			RouteToPhantomMirror: true,
			SpectralRaidScore:    0.92,
			TriggerReason:        "LOW_TRUST_AURA_SHADOW_QUARANTINE",
		}
	}

	d.mu.Lock()
	defer d.mu.Unlock()

	cellKey := cand.CellR8.CellID
	cutoff := nowUnixMs - raidBurstWindowMs
	if _, exists := d.recentByCell[cellKey]; !exists && len(d.recentByCell) >= maxRaidTrackedCells {
		for k := range d.recentByCell {
			delete(d.recentByCell, k)
			break
		}
	}
	recent := d.recentByCell[cellKey]
	kept := recent[:0]
	clonePeers := 0

	for _, prev := range recent {
		if prev.EnqueuedUnixMs < cutoff {
			continue
		}
		kept = append(kept, prev)
		if prev.UserID == cand.UserID {
			continue
		}
		sim := cosineSim(cand.Features.StateTensor.SemanticEmbedding, prev.Features.StateTensor.SemanticEmbedding)
		if sim >= raidCosineCloneThreshold {
			clonePeers++
		}
	}

	if len(kept) < 128 {
		kept = append(kept, cand)
	}
	d.recentByCell[cellKey] = kept

	// Coordinated botnet / raid script: >= 2 other distinct accounts dropped near-identical vectors within 15s
	if clonePeers >= 2 {
		score := math.Min(0.99, 0.78+float64(clonePeers)*0.06)
		return RaidAssessment{
			RouteToPhantomMirror: true,
			SpectralRaidScore:    round4(score),
			TriggerReason:        "SPECTRAL_SYNCHRONIZED_CLONE_RAID",
		}
	}

	return RaidAssessment{
		RouteToPhantomMirror: false,
		SpectralRaidScore:    round4(math.Min(0.35, float64(clonePeers)*0.15)),
		TriggerReason:        "AUTHENTIC_SIGNAL",
	}
}

func (d *SpectralRaidDetector) PartitionAuthenticVsMirror(
	candidates []CollisionCandidate,
	nowUnixMs int64,
) (authentic []CollisionCandidate, mirrorQuarantined []CollisionCandidate) {
	// Two-pass spectral graph check: catch full raid clusters symmetrically so even the first 2 raiders
	// in a synchronized clone wave are quarantined alongside the rest of their swarm!
	n := len(candidates)
	cloneDegree := make([]int, n)
	for i := 0; i < n; i++ {
		for j := i + 1; j < n; j++ {
			if candidates[i].UserID == candidates[j].UserID {
				continue
			}
			dt := candidates[i].EnqueuedUnixMs - candidates[j].EnqueuedUnixMs
			if dt < 0 {
				dt = -dt
			}
			if dt <= raidBurstWindowMs && candidates[i].CellR8.CellID == candidates[j].CellR8.CellID {
				sim := cosineSim(
					candidates[i].Features.StateTensor.SemanticEmbedding,
					candidates[j].Features.StateTensor.SemanticEmbedding,
				)
				if sim >= raidCosineCloneThreshold {
					cloneDegree[i]++
					cloneDegree[j]++
				}
			}
		}
	}

	authentic = make([]CollisionCandidate, 0, n)
	mirrorQuarantined = make([]CollisionCandidate, 0, 8)
	for i, c := range candidates {
		assess := d.AssessCandidate(c, nowUnixMs)
		if assess.RouteToPhantomMirror || cloneDegree[i] >= 2 {
			mirrorQuarantined = append(mirrorQuarantined, c)
		} else {
			authentic = append(authentic, c)
		}
	}
	return authentic, mirrorQuarantined
}

type PodBanditFeedback struct {
	MetroCode          string
	ArmID              string
	EarlyFlowScore     float64
	MutualResonateRate float64
	QuorumLocked       bool
	IrlConverted       bool
	ToxicityExitRate   float64
}

type banditArmState struct {
	armID       string
	pulls       int
	meanReward  float64
	presetDelta [6]float64 // [sem, aff, grav, orb, tri, ent]
}

// ContextualBanditTuner implements UCB1 / safety-clamped online RL over HSGE-OMEGA metro weights.
type ContextualBanditTuner struct {
	mu   sync.Mutex
	arms map[string][]*banditArmState
}

func NewContextualBanditTuner() *ContextualBanditTuner {
	return &ContextualBanditTuner{
		arms: make(map[string][]*banditArmState),
	}
}

func ComputePodCompositeReward(fb PodBanditFeedback) float64 {
	quorumVal := 0.0
	if fb.QuorumLocked {
		quorumVal = 1.0
	}
	irlVal := 0.0
	if fb.IrlConverted {
		irlVal = 1.0
	}
	raw := 0.35*clamp01(fb.EarlyFlowScore) +
		0.30*clamp01(fb.MutualResonateRate) +
		0.20*quorumVal +
		0.15*irlVal -
		0.80*clamp01(fb.ToxicityExitRate)
	return round4(math.Max(-1.0, math.Min(1.0, raw)))
}

func (b *ContextualBanditTuner) ensureMetroArmsLocked(metro string) []*banditArmState {
	if existing, ok := b.arms[metro]; ok {
		return existing
	}
	if len(b.arms) >= maxBanditMetros {
		for k := range b.arms {
			if k != "global" {
				delete(b.arms, k)
				break
			}
		}
	}
	created := []*banditArmState{
		{armID: "BALANCED_DEFAULT", pulls: 1, meanReward: 0.55, presetDelta: [6]float64{0.28, 0.16, 0.14, 0.10, 0.14, 0.18}},
		{armID: "HIGH_CATALYST_ENTROPY", pulls: 1, meanReward: 0.55, presetDelta: [6]float64{0.24, 0.15, 0.12, 0.09, 0.14, 0.26}},
		{armID: "DEEP_SEMANTIC_FOCUS", pulls: 1, meanReward: 0.55, presetDelta: [6]float64{0.35, 0.17, 0.11, 0.09, 0.13, 0.15}},
		{armID: "LOCAL_GRAVITY_BOOST", pulls: 1, meanReward: 0.55, presetDelta: [6]float64{0.25, 0.15, 0.22, 0.10, 0.12, 0.16}},
	}
	b.arms[metro] = created
	return created
}

func (b *ContextualBanditTuner) RecordOutcome(fb PodBanditFeedback) float64 {
	reward := ComputePodCompositeReward(fb)
	metro := fb.MetroCode
	if metro == "" {
		metro = "global"
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	arms := b.ensureMetroArmsLocked(metro)
	for _, a := range arms {
		if a.armID == fb.ArmID {
			a.pulls++
			a.meanReward += (reward - a.meanReward) / float64(a.pulls)
			break
		}
	}
	return reward
}

func (b *ContextualBanditTuner) RecommendWeights(metro string) (contracts.HsgeOmegaWeights, string) {
	if metro == "" {
		metro = "global"
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	arms := b.ensureMetroArmsLocked(metro)

	totalPulls := 0
	for _, a := range arms {
		totalPulls += a.pulls
	}

	best := arms[0]
	bestUCB := -1e9
	for _, a := range arms {
		ucb := a.meanReward + 0.18*math.Sqrt(math.Log(float64(totalPulls+1))/float64(a.pulls))
		if ucb > bestUCB {
			bestUCB = ucb
			best = a
		}
	}

	base := DefaultHsgeOmegaWeights(metro)
	base.ConfigVersion = "hsge-bandit-" + best.armID
	base.WeightSemantic = best.presetDelta[0]
	base.WeightAffective = best.presetDelta[1]
	base.WeightSpatialGravity = best.presetDelta[2]
	base.WeightOrbitAffinity = best.presetDelta[3]
	base.WeightTriadicClosure = best.presetDelta[4]
	base.WeightRoleEntropy = best.presetDelta[5]
	return base, best.armID
}
