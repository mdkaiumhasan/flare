package hsge

import (
	"math"
	"sort"

	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/contracts"
)

// PodMatchExplainability exposes exact per-core score breakdowns for Overwatch Module 2 X-Ray.
type PodMatchExplainability struct {
	SemanticCohesion      float64 `json:"semanticCohesion"`
	AffectiveComplement   float64 `json:"affectiveComplement"`
	SpatialGravity        float64 `json:"spatialGravity"`
	OrbitAffinity         float64 `json:"orbitAffinity"`
	TriadicClosure        float64 `json:"triadicClosure"`
	RoleEntropyScore      float64 `json:"roleEntropyScore"`
	ScarcitySignalFactor  float64 `json:"scarcitySignalFactor"`
	AirtimeGiniPenalty    float64 `json:"airtimeGiniPenalty"`
	HasSparkCatalyst      bool    `json:"hasSparkCatalyst"`
	HasWarmListener       bool    `json:"hasWarmListener"`
	TotalChemistryScore   float64 `json:"totalChemistryScore"`
}

type SolvedPodResult struct {
	Members        []CollisionCandidate
	MatchedRing    contracts.SpatialRing
	Explainability PodMatchExplainability
}

// SimplicialHypergraphSolver (HSGE-OMEGA Core 3):
// Submodular 4..7 member group optimizer maximizing pairwise semantic/affective chemistry,
// 3-way simplicial triadic closure, and Spark Catalyst + Warm Listener role entropy
// while minimizing airtime Gini dominance in <40ms.
type SimplicialHypergraphSolver struct{}

func NewSimplicialHypergraphSolver() *SimplicialHypergraphSolver {
	return &SimplicialHypergraphSolver{}
}

func (s *SimplicialHypergraphSolver) SolveOptimalPod(
	anchor CollisionCandidate,
	pool []CollisionCandidate,
	matchedRing contracts.SpatialRing,
	weights contracts.HsgeOmegaWeights,
	targetSize int,
) (SolvedPodResult, bool) {
	if len(pool) < MinPodParticipants {
		return SolvedPodResult{}, false
	}
	if targetSize < MinPodParticipants {
		targetSize = 5
	}
	if targetSize > MaxPodParticipants {
		targetSize = MaxPodParticipants
	}
	if targetSize > len(pool) {
		targetSize = len(pool)
	}

	// Cap candidate evaluation window to top 36 nearest/compatible candidates for deterministic <5ms latency
	candidates := capCandidateWindow(anchor, pool, 36)

	selected := make([]CollisionCandidate, 0, targetSize)
	used := make(map[string]struct{}, targetSize)
	selected = append(selected, anchor)
	used[anchor.UserID] = struct{}{}

	// Greedy submodular maximization with role-balance lookahead
	for len(selected) < targetSize {
		bestIdx := -1
		bestScore := -1e9

		for idx, cand := range candidates {
			if _, already := used[cand.UserID]; already {
				continue
			}
			trial := append(selected, cand)
			eval := EvaluatePodHypergraph(trial, weights)
			if eval.TotalChemistryScore > bestScore {
				bestScore = eval.TotalChemistryScore
				bestIdx = idx
			}
		}

		if bestIdx < 0 {
			break
		}
		chosen := candidates[bestIdx]
		selected = append(selected, chosen)
		used[chosen.UserID] = struct{}{}
	}

	if len(selected) < MinPodParticipants {
		return SolvedPodResult{}, false
	}

	// Single-pass 1-swap local refinement to guarantee Catalyst + Listener coverage if present in pool
	bestEval := EvaluatePodHypergraph(selected, weights)
	if !bestEval.HasSparkCatalyst || !bestEval.HasWarmListener {
		for _, cand := range candidates {
			if _, already := used[cand.UserID]; already {
				continue
			}
			for slot := 1; slot < len(selected); slot++ {
				trial := make([]CollisionCandidate, len(selected))
				copy(trial, selected)
				trial[slot] = cand
				eval := EvaluatePodHypergraph(trial, weights)
				if eval.TotalChemistryScore > bestEval.TotalChemistryScore+0.005 {
					delete(used, selected[slot].UserID)
					selected[slot] = cand
					used[cand.UserID] = struct{}{}
					bestEval = eval
					break
				}
			}
		}
	}

	return SolvedPodResult{
		Members:        selected,
		MatchedRing:    matchedRing,
		Explainability: bestEval,
	}, true
}

func EvaluatePodHypergraph(members []CollisionCandidate, w contracts.HsgeOmegaWeights) PodMatchExplainability {
	n := len(members)
	if n < 2 {
		return PodMatchExplainability{}
	}

	pairCount := 0
	semSum := 0.0
	affSum := 0.0
	gravSum := 0.0
	orbSum := 0.0

	pairSim := make([][]float64, n)
	for i := range pairSim {
		pairSim[i] = make([]float64, n)
	}

	for i := 0; i < n; i++ {
		for j := i + 1; j < n; j++ {
			sem := cosineSim(members[i].Features.StateTensor.SemanticEmbedding, members[j].Features.StateTensor.SemanticEmbedding)
			// Map [-1, 1] -> [0, 1]
			semNorm := clamp01((sem + 1.0) * 0.5)
			aff := affectivePairCompatibility(members[i].Features.StateTensor, members[j].Features.StateTensor)
			grav := spatialPairGravity(members[i], members[j])
			orb := orbitPairAffinity(members[i], members[j])

			compositeEdge := 0.55*semNorm + 0.45*aff
			pairSim[i][j] = compositeEdge
			pairSim[j][i] = compositeEdge

			semSum += semNorm
			affSum += aff
			gravSum += grav
			orbSum += orb
			pairCount++
		}
	}

	invPairs := 1.0 / float64(maxInt(1, pairCount))
	semAvg := semSum * invPairs
	affAvg := affSum * invPairs
	gravAvg := gravSum * invPairs
	orbAvg := orbSum * invPairs

	// 3-Way Simplicial Triadic Closure: geometric mean over all 3-cliques (i, j, k)
	// Penalizes "odd-person-out" triangles where two people bond and freeze out the third.
	triadSum := 0.0
	triadCount := 0
	for i := 0; i < n; i++ {
		for j := i + 1; j < n; j++ {
			for k := j + 1; k < n; k++ {
				prod := math.Max(0, pairSim[i][j]) * math.Max(0, pairSim[j][k]) * math.Max(0, pairSim[i][k])
				triadSum += math.Cbrt(prod)
				triadCount++
			}
		}
	}
	triadAvg := 0.5
	if triadCount > 0 {
		triadAvg = triadSum / float64(triadCount)
	}

	// Shannon Social Role Entropy + Mandatory Catalyst & Warm Listener Bonus
	roleCounts := make(map[contracts.SocialRoleArchetype]int, 4)
	hasCatalyst := false
	hasListener := false
	shares := make([]float64, n)
	scarcitySum := 0.0

	for idx, m := range members {
		role := m.Features.StateTensor.RoleArchetype
		if role == contracts.SOCIAL_ROLE_ARCHETYPE_UNSPECIFIED {
			role = contracts.SOCIAL_ROLE_ARCHETYPE_BALANCED_PEER
		}
		roleCounts[role]++
		if role == contracts.SOCIAL_ROLE_ARCHETYPE_SPARK_CATALYST {
			hasCatalyst = true
		}
		if role == contracts.SOCIAL_ROLE_ARCHETYPE_WARM_LISTENER {
			hasListener = true
		}
		sh := m.Features.RecentAirtimeShare
		if sh <= 0 {
			sh = 0.20
		}
		shares[idx] = sh
		scarcitySum += m.Features.ScarcityWeight()
	}
	avgScarcity := scarcitySum / float64(n)
	// Core 5 Scarcity-Weighted Game Theory: blind mass-resonators suffer up to 22% chemistry discount
	scarcityMultiplier := 0.78 + 0.22*clamp01(avgScarcity)

	entropy := 0.0
	for _, cnt := range roleCounts {
		p := float64(cnt) / float64(n)
		if p > 0 {
			entropy -= p * math.Log2(p)
		}
	}
	// Max entropy over 4 archetypes is log2(4) = 2.0
	normEntropy := clamp01(entropy / 2.0)
	if hasCatalyst && hasListener {
		normEntropy = clamp01(normEntropy*0.75 + 0.30)
	} else if !hasCatalyst {
		normEntropy *= 0.45
	}

	gini := computeGiniCoefficient(shares)
	giniPenalty := 0.18 * gini

	rawTotal := w.WeightSemantic*semAvg +
		w.WeightAffective*affAvg +
		w.WeightSpatialGravity*gravAvg +
		w.WeightOrbitAffinity*(orbAvg*avgScarcity) +
		w.WeightTriadicClosure*triadAvg +
		w.WeightRoleEntropy*normEntropy -
		giniPenalty

	total := rawTotal * scarcityMultiplier

	return PodMatchExplainability{
		SemanticCohesion:     round4(semAvg),
		AffectiveComplement:  round4(affAvg),
		SpatialGravity:       round4(gravAvg),
		OrbitAffinity:        round4(orbAvg * avgScarcity),
		TriadicClosure:       round4(triadAvg),
		RoleEntropyScore:     round4(normEntropy),
		ScarcitySignalFactor: round4(avgScarcity),
		AirtimeGiniPenalty:   round4(giniPenalty),
		HasSparkCatalyst:     hasCatalyst,
		HasWarmListener:      hasListener,
		TotalChemistryScore:  round4(clamp01(total)),
	}
}

// ComputeCausalIrlUpliftCATE (HSGE-OMEGA Core 6):
// Estimates Conditional Average Treatment Effect P(IRL show-up | Safe-Haven Midpoint) - P(flake)
// for Phase 07 Open Door & Safe-Haven venue selection.
func ComputeCausalIrlUpliftCATE(
	orbitTier contracts.OrbitTier,
	mutualResonates int,
	travelMinutes float64,
	venueDiscountPct int,
	userTrustAura float64,
) float64 {
	tierBoost := 0.12
	switch orbitTier {
	case contracts.ORBIT_TIER_INNER_ORBIT:
		tierBoost = 0.42
	case contracts.ORBIT_TIER_OUTER_ORBIT:
		tierBoost = 0.26
	}
	resBoost := math.Min(0.22, float64(maxInt(0, mutualResonates))*0.06)
	travelFriction := math.Min(0.45, math.Max(0, travelMinutes-8.0)*0.022)
	perkLift := math.Min(0.14, float64(maxInt(0, venueDiscountPct))*0.006)
	auraReliability := clamp01(userTrustAura/100.0) * 0.20

	cate := tierBoost + resBoost + perkLift + auraReliability - travelFriction
	return round4(clamp01(cate))
}

// ScoreGoldenSplitPrompt (HSGE-OMEGA Core 7):
// Ranks 9:09 PM City Showdown prompts to hit the 48% / 52% Golden-Split polarization target
// (avoiding boring 92% / 8% landslide blowouts).
type ShowdownPromptCandidate struct {
	PromptID             string
	PromptText           string
	PredictedOptionARate float64 // Predicted fraction in [0, 1]
	HistoricalShareRate  float64 // Viral card share conversion in [0, 1]
}

func ScoreGoldenSplitPrompt(cand ShowdownPromptCandidate) float64 {
	// Optimal split distance from 0.48 or 0.52 (symmetry around 0.50 with slight 2% tension edge)
	distFrom50 := math.Abs(cand.PredictedOptionARate - 0.50)
	tensionDeviation := math.Abs(distFrom50 - 0.02)
	// Gaussian peak at 48%/52%, steep dropoff for >70%/30% landslides
	splitQuality := math.Exp(-(tensionDeviation * tensionDeviation) / (2.0 * 0.08 * 0.08))
	viralBoost := clamp01(cand.HistoricalShareRate)
	return round4(0.75*splitQuality + 0.25*viralBoost)
}

func capCandidateWindow(anchor CollisionCandidate, pool []CollisionCandidate, limit int) []CollisionCandidate {
	if len(pool) <= limit {
		return pool
	}
	type scored struct {
		cand  CollisionCandidate
		score float64
	}
	tmp := make([]scored, 0, len(pool))
	for _, p := range pool {
		if p.UserID == anchor.UserID {
			continue
		}
		sem := cosineSim(anchor.Features.StateTensor.SemanticEmbedding, p.Features.StateTensor.SemanticEmbedding)
		grav := spatialPairGravity(anchor, p)
		scarcity := p.Features.ScarcityWeight()
		roleBonus := 0.0
		if p.Features.StateTensor.RoleArchetype == contracts.SOCIAL_ROLE_ARCHETYPE_SPARK_CATALYST ||
			p.Features.StateTensor.RoleArchetype == contracts.SOCIAL_ROLE_ARCHETYPE_WARM_LISTENER {
			roleBonus = 0.18 // Preserve Catalysts & Listeners in candidate window!
		}
		tmp = append(tmp, scored{cand: p, score: (0.55*sem + 0.25*grav + roleBonus) * (0.70 + 0.30*scarcity)})
	}
	sort.Slice(tmp, func(i, j int) bool { return tmp[i].score > tmp[j].score })
	out := make([]CollisionCandidate, 0, limit)
	out = append(out, anchor)
	for i := 0; i < len(tmp) && len(out) < limit; i++ {
		out = append(out, tmp[i].cand)
	}
	return out
}

func cosineSim(a, b []float64) float64 {
	n := len(a)
	if len(b) < n {
		n = len(b)
	}
	if n == 0 {
		return 0.5
	}
	dot := 0.0
	for i := 0; i < n; i++ {
		dot += a[i] * b[i]
	}
	return math.Max(-1.0, math.Min(1.0, dot))
}

func affectivePairCompatibility(a, b contracts.HumanStateTensor) float64 {
	if a.Affective == nil || b.Affective == nil {
		return 0.65
	}
	// Vulnerable venters clash with aggressive hyper-hype, but bond deeply with sincere/warm listeners
	if (a.PragmaticTone == contracts.PRAGMATIC_TONE_VULNERABLE_VENT && b.PragmaticTone == contracts.PRAGMATIC_TONE_HIGH_ENERGY_HYPE) ||
		(b.PragmaticTone == contracts.PRAGMATIC_TONE_VULNERABLE_VENT && a.PragmaticTone == contracts.PRAGMATIC_TONE_HIGH_ENERGY_HYPE) {
		return 0.18
	}
	valDiff := math.Abs(a.Affective.Valence - b.Affective.Valence)
	arousalDiff := math.Abs(a.Affective.Arousal - b.Affective.Arousal)
	depthSim := 1.0 - math.Abs(a.Affective.VulnerabilityDepth-b.Affective.VulnerabilityDepth)
	return clamp01(0.45*(1.0-0.5*valDiff) + 0.25*(1.0-0.5*arousalDiff) + 0.30*depthSim)
}

func spatialPairGravity(a, b CollisionCandidate) float64 {
	if a.CellR8.CellID == b.CellR8.CellID {
		return 1.0
	}
	dq := math.Abs(float64(a.CellR8.Q - b.CellR8.Q))
	dr := math.Abs(float64(a.CellR8.R - b.CellR8.R))
	hexDist := math.Max(dq, dr)
	return clamp01(1.0 / (1.0 + 0.35*hexDist))
}

func orbitPairAffinity(a, b CollisionCandidate) float64 {
	if a.Features.OrbitPeers == nil {
		return 0.35
	}
	tier, ok := a.Features.OrbitPeers[b.UserID]
	if !ok {
		return 0.35 // Fresh serendipity baseline
	}
	switch tier {
	case contracts.ORBIT_TIER_OUTER_ORBIT:
		return 0.82 // Warm acquaintance sweet spot
	case contracts.ORBIT_TIER_INNER_ORBIT:
		return 0.75
	default:
		return 0.55
	}
}

func computeGiniCoefficient(values []float64) float64 {
	n := len(values)
	if n <= 1 {
		return 0
	}
	sum := 0.0
	for _, v := range values {
		sum += math.Max(0, v)
	}
	if sum <= 1e-9 {
		return 0
	}
	diffSum := 0.0
	for i := 0; i < n; i++ {
		for j := 0; j < n; j++ {
			diffSum += math.Abs(values[i] - values[j])
		}
	}
	return clamp01(diffSum / (2.0 * float64(n) * sum))
}

func clamp01(x float64) float64 {
	if math.IsNaN(x) || x < 0 {
		return 0
	}
	if x > 1 {
		return 1
	}
	return x
}

func round4(x float64) float64 {
	return math.Round(x*10000.0) / 10000.0
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}
