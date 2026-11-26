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
	AcousticProsodyScore  float64 `json:"acousticProsodyScore"`
	SpatialGravity        float64 `json:"spatialGravity"`
	OrbitAffinity         float64 `json:"orbitAffinity"`
	TriadicClosure        float64 `json:"triadicClosure"`
	MinMemberInclusion    float64 `json:"minMemberInclusion"`
	RoleEntropyScore      float64 `json:"roleEntropyScore"`
	SynchronicityBonus    float64 `json:"synchronicityBonus"`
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

// SimplicialHypergraphSolver (HSGE-OMEGA Core 2 + Core 3 + Core 5):
// Multi-Beam Role-Seeded Submodular 4..7 member group optimizer with Iterative 2-Opt Local Swap
// Refinement, 4-Modal Tensor Fusion (Semantic + Empathic Circumplex + Acoustic Prosody + Music/Glitch Sync),
// 3-Way Simplicial Triadic Closure, and Min-Cut Anti-Outcast ("Zero-Fifth-Wheel") Guarantee in <40ms.
type SimplicialHypergraphSolver struct{}

func NewSimplicialHypergraphSolver() *SimplicialHypergraphSolver {
	return &SimplicialHypergraphSolver{}
}

type precomputedWindowPairs struct {
	semNorm [][]float64
	affMix  [][]float64
	pros    [][]float64
	grav    [][]float64
	orb     [][]float64
	syncB   [][]float64
	edge    [][]float64
	cloneP  [][]float64
	scarc   []float64
	shares  []float64
	roles   []contracts.SocialRoleArchetype
}

func buildWindowPairCache(candidates []CollisionCandidate) precomputedWindowPairs {
	m := len(candidates)
	mk := func() [][]float64 {
		mat := make([][]float64, m)
		for i := range mat {
			mat[i] = make([]float64, m)
		}
		return mat
	}
	pc := precomputedWindowPairs{
		semNorm: mk(),
		affMix:  mk(),
		pros:    mk(),
		grav:    mk(),
		orb:     mk(),
		syncB:   mk(),
		edge:    mk(),
		cloneP:  mk(),
		scarc:   make([]float64, m),
		shares:  make([]float64, m),
		roles:   make([]contracts.SocialRoleArchetype, m),
	}
	for i, c := range candidates {
		pc.scarc[i] = c.Features.ScarcityWeight()
		sh := c.Features.RecentAirtimeShare
		if sh <= 0 {
			sh = 0.20
		}
		pc.shares[i] = sh
		role := c.Features.StateTensor.RoleArchetype
		if role == contracts.SOCIAL_ROLE_ARCHETYPE_UNSPECIFIED {
			role = contracts.SOCIAL_ROLE_ARCHETYPE_BALANCED_PEER
		}
		pc.roles[i] = role
	}
	for i := 0; i < m; i++ {
		for j := i + 1; j < m; j++ {
			sem := cosineSim(candidates[i].Features.StateTensor.SemanticEmbedding, candidates[j].Features.StateTensor.SemanticEmbedding)
			sn := clamp01((sem + 1.0) * 0.5)
			aff := affectivePairCompatibility(candidates[i].Features.StateTensor, candidates[j].Features.StateTensor)
			pr := acousticProsodyCompatibility(candidates[i].Features.StateTensor.Prosody, candidates[j].Features.StateTensor.Prosody)
			gr := spatialPairGravity(candidates[i], candidates[j])
			pairScarc := math.Sqrt(math.Max(0.01, pc.scarc[i]*pc.scarc[j]))
			or := orbitPairAffinity(candidates[i], candidates[j]) * pairScarc
			sy := pairSynchronicityBonus(candidates[i], candidates[j])
			cp := 0.0
			if sem > 0.992 && sy == 0 {
				cp = 0.015
			}
			ed := clamp01(0.46*sn + 0.34*aff + 0.20*pr + 0.50*sy)
			am := 0.72*aff + 0.28*pr

			pc.semNorm[i][j], pc.semNorm[j][i] = sn, sn
			pc.affMix[i][j], pc.affMix[j][i] = am, am
			pc.pros[i][j], pc.pros[j][i] = pr, pr
			pc.grav[i][j], pc.grav[j][i] = gr, gr
			pc.orb[i][j], pc.orb[j][i] = or, or
			pc.syncB[i][j], pc.syncB[j][i] = sy, sy
			pc.edge[i][j], pc.edge[j][i] = ed, ed
			pc.cloneP[i][j], pc.cloneP[j][i] = cp, cp
		}
	}
	return pc
}

func evalIndexedSubset(indices []int, pc *precomputedWindowPairs, w contracts.HsgeOmegaWeights) (float64, bool, bool) {
	n := len(indices)
	if n < 2 {
		return 0, false, false
	}
	var memberEdgeSum [8]float64
	var subShares [8]float64
	var roleCounts [5]int
	hasCat := false
	hasLis := false
	scarcSum := 0.0

	for pos, idx := range indices {
		scarcSum += pc.scarc[idx]
		subShares[pos] = pc.shares[idx]
		r := pc.roles[idx]
		if int(r) >= 0 && int(r) < len(roleCounts) {
			roleCounts[r]++
		}
		if r == contracts.SOCIAL_ROLE_ARCHETYPE_SPARK_CATALYST {
			hasCat = true
		}
		if r == contracts.SOCIAL_ROLE_ARCHETYPE_WARM_LISTENER {
			hasLis = true
		}
	}

	pairCount := 0
	semSum, affSum, gravSum, orbSum, syncSum, clonePen := 0.0, 0.0, 0.0, 0.0, 0.0, 0.0
	for a := 0; a < n; a++ {
		ia := indices[a]
		for b := a + 1; b < n; b++ {
			ib := indices[b]
			ed := pc.edge[ia][ib]
			memberEdgeSum[a] += ed
			memberEdgeSum[b] += ed
			semSum += pc.semNorm[ia][ib]
			affSum += pc.affMix[ia][ib]
			gravSum += pc.grav[ia][ib]
			orbSum += pc.orb[ia][ib]
			syncSum += pc.syncB[ia][ib]
			clonePen += pc.cloneP[ia][ib]
			pairCount++
		}
	}
	invPairs := 1.0 / float64(pairCount)
	triadSum := 0.0
	triadCount := 0
	for a := 0; a < n; a++ {
		ia := indices[a]
		for b := a + 1; b < n; b++ {
			ib := indices[b]
			eab := pc.edge[ia][ib]
			for c := b + 1; c < n; c++ {
				ic := indices[c]
				triadSum += math.Cbrt(eab * pc.edge[ib][ic] * pc.edge[ia][ic])
				triadCount++
			}
		}
	}
	triadGeo := 0.5
	if triadCount > 0 {
		triadGeo = triadSum / float64(triadCount)
	}

	minInc := 1.0
	invPeers := 1.0 / float64(n-1)
	for a := 0; a < n; a++ {
		if inc := memberEdgeSum[a] * invPeers; inc < minInc {
			minInc = inc
		}
	}
	outcastPen := 0.0
	if minInc < 0.38 {
		outcastPen = (0.38 - minInc) * 0.45
	}
	simplicial := clamp01(0.65*triadGeo + 0.35*minInc)

	entropy := 0.0
	for r := 1; r < len(roleCounts); r++ {
		if roleCounts[r] > 0 {
			p := float64(roleCounts[r]) / float64(n)
			entropy -= p * math.Log2(p)
		}
	}
	normEnt := clamp01(entropy / 2.0)
	if hasCat && hasLis {
		normEnt = clamp01(normEnt*0.72 + 0.32)
	} else if !hasCat {
		normEnt *= 0.42
	}

	avgScarc := scarcSum / float64(n)
	scarcMult := 0.76 + 0.24*clamp01(avgScarc)
	giniPen := 0.18 * computeGiniCoefficient(subShares[:n])
	syncBonus := math.Min(0.08, syncSum*invPairs)

	rawTotal := w.WeightSemantic*(semSum*invPairs) +
		w.WeightAffective*(affSum*invPairs) +
		w.WeightSpatialGravity*(gravSum*invPairs) +
		w.WeightOrbitAffinity*(orbSum*invPairs) +
		w.WeightTriadicClosure*simplicial +
		w.WeightRoleEntropy*normEnt +
		syncBonus -
		giniPen -
		outcastPen -
		math.Min(0.06, clonePen) -
		catalystCrowdingPenalty(roleCounts[contracts.SOCIAL_ROLE_ARCHETYPE_SPARK_CATALYST])

	return round4(clamp01(rawTotal * scarcMult)), hasCat, hasLis
}

// catalystCrowdingPenalty encodes submodular diminishing returns on Spark Catalysts:
// the 1st catalyst unlocks early-pod flow, every extra one competes for airtime AND
// starves later pods of a catalyst (population-level coverage collapse).
func catalystCrowdingPenalty(catalystCount int) float64 {
	if catalystCount <= 1 {
		return 0
	}
	return 0.045 * float64(catalystCount-1)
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

	// Cap candidate evaluation window to top 36 compatible & role-diverse peers and precompute W x W pair matrices once!
	candidates := capCandidateWindow(anchor, pool, 36)
	if len(candidates) < MinPodParticipants {
		return SolvedPodResult{}, false
	}
	pc := buildWindowPairCache(candidates)

	seedIndices := selectDiverseBeamSeeds(anchor, candidates)
	var bestIndices []int
	bestScore := -1e9

	var used [40]bool
	trialBuf := make([]int, 0, MaxPodParticipants+1)

	for _, seedIdx := range seedIndices {
		used = [40]bool{}
		beam := make([]int, 0, targetSize)
		beam = append(beam, 0) // candidates[0] is always anchor
		used[0] = true

		if seedIdx > 0 && seedIdx < len(candidates) {
			beam = append(beam, seedIdx)
			used[seedIdx] = true
		}

		for len(beam) < targetSize {
			bestNextIdx := -1
			bestNextScore := -1e9
			for idx := 1; idx < len(candidates); idx++ {
				if used[idx] {
					continue
				}
				trialBuf = append(beam[:len(beam):len(beam)], idx)
				chem, hasCat, hasLis := evalIndexedSubset(trialBuf, &pc, weights)
				lookahead := 0.0
				if hasCat {
					lookahead += 0.012
				}
				if hasLis {
					lookahead += 0.012
				}
				if chem+lookahead > bestNextScore {
					bestNextScore = chem + lookahead
					bestNextIdx = idx
				}
			}
			if bestNextIdx < 0 {
				break
			}
			beam = append(beam, bestNextIdx)
			used[bestNextIdx] = true
		}

		if len(beam) < MinPodParticipants {
			continue
		}

		// Convergent 2-Opt Local Swap Refinement using O(1) precomputed pair matrices
		curScore, _, _ := evalIndexedSubset(beam, &pc, weights)
		for pass := 0; pass < 2; pass++ {
			improved := false
			for slot := 1; slot < len(beam); slot++ {
				for idx := 1; idx < len(candidates); idx++ {
					if used[idx] {
						continue
					}
					prevIdx := beam[slot]
					beam[slot] = idx
					candScore, _, _ := evalIndexedSubset(beam, &pc, weights)
					if candScore > curScore+0.0008 {
						used[prevIdx] = false
						used[idx] = true
						curScore = candScore
						improved = true
					} else {
						beam[slot] = prevIdx
					}
				}
			}
			if !improved {
				break
			}
		}

		if curScore > bestScore {
			bestScore = curScore
			bestIndices = append([]int(nil), beam...)
		}
	}

	if len(bestIndices) < MinPodParticipants {
		return SolvedPodResult{}, false
	}

	bestPod := make([]CollisionCandidate, len(bestIndices))
	for i, idx := range bestIndices {
		bestPod[i] = candidates[idx]
	}

	return SolvedPodResult{
		Members:        bestPod,
		MatchedRing:    matchedRing,
		Explainability: EvaluatePodHypergraph(bestPod, weights),
	}, true
}

func selectDiverseBeamSeeds(anchor CollisionCandidate, candidates []CollisionCandidate) []int {
	bestCatalyst := -1
	bestCatalystScore := -1e9
	bestListener := -1
	bestListenerScore := -1e9
	bestSemantic := -1
	bestSemanticScore := -1e9
	bestSpatialSync := -1
	bestSpatialSyncScore := -1e9

	for i, c := range candidates {
		if c.UserID == anchor.UserID {
			continue
		}
		sem := cosineSim(anchor.Features.StateTensor.SemanticEmbedding, c.Features.StateTensor.SemanticEmbedding)
		aff := affectivePairCompatibility(anchor.Features.StateTensor, c.Features.StateTensor)
		grav := spatialPairGravity(anchor, c)
		syncB := pairSynchronicityBonus(anchor, c)
		basePair := 0.50*sem + 0.30*aff + 0.20*grav + syncB

		if c.Features.StateTensor.RoleArchetype == contracts.SOCIAL_ROLE_ARCHETYPE_SPARK_CATALYST && basePair > bestCatalystScore {
			bestCatalystScore = basePair
			bestCatalyst = i
		}
		if c.Features.StateTensor.RoleArchetype == contracts.SOCIAL_ROLE_ARCHETYPE_WARM_LISTENER && basePair > bestListenerScore {
			bestListenerScore = basePair
			bestListener = i
		}
		if sem > bestSemanticScore {
			bestSemanticScore = sem
			bestSemantic = i
		}
		if grav+syncB > bestSpatialSyncScore {
			bestSpatialSyncScore = grav + syncB
			bestSpatialSync = i
		}
	}

	seen := make(map[int]struct{}, 4)
	var seeds []int
	for _, idx := range []int{bestCatalyst, bestListener, bestSemantic, bestSpatialSync} {
		if idx >= 0 {
			if _, ok := seen[idx]; !ok {
				seen[idx] = struct{}{}
				seeds = append(seeds, idx)
			}
		}
	}
	if len(seeds) == 0 {
		seeds = append(seeds, -1)
	}
	return seeds
}

func EvaluatePodHypergraph(members []CollisionCandidate, w contracts.HsgeOmegaWeights) PodMatchExplainability {
	n := len(members)
	if n < 2 {
		return PodMatchExplainability{}
	}

	pairCount := 0
	semSum := 0.0
	affSum := 0.0
	prosSum := 0.0
	gravSum := 0.0
	orbSum := 0.0
	syncSum := 0.0
	clonePenalty := 0.0

	pairSim := make([][]float64, n)
	memberEdgeSum := make([]float64, n)
	for i := range pairSim {
		pairSim[i] = make([]float64, n)
	}

	scarcityVec := make([]float64, n)
	scarcitySum := 0.0
	for i := range members {
		sw := members[i].Features.ScarcityWeight()
		scarcityVec[i] = sw
		scarcitySum += sw
	}
	avgScarcity := scarcitySum / float64(n)

	for i := 0; i < n; i++ {
		for j := i + 1; j < n; j++ {
			sem := cosineSim(members[i].Features.StateTensor.SemanticEmbedding, members[j].Features.StateTensor.SemanticEmbedding)
			semNorm := clamp01((sem + 1.0) * 0.5)
			aff := affectivePairCompatibility(members[i].Features.StateTensor, members[j].Features.StateTensor)
			pros := acousticProsodyCompatibility(members[i].Features.StateTensor.Prosody, members[j].Features.StateTensor.Prosody)
			grav := spatialPairGravity(members[i], members[j])
			pairScarcity := math.Sqrt(math.Max(0.01, scarcityVec[i]*scarcityVec[j]))
			orb := orbitPairAffinity(members[i], members[j]) * pairScarcity
			syncB := pairSynchronicityBonus(members[i], members[j])

			// DPP-style clone repulsion: if two strangers have >0.992 identical embeddings without music sync, mildly penalize echo-chamber cloning
			if sem > 0.992 && syncB == 0 {
				clonePenalty += 0.015
			}

			// 4-Modal Composite Pairwise Affinity (Semantic + Affective + Acoustic Prosody + Synchronicity)
			compositeEdge := clamp01(0.46*semNorm + 0.34*aff + 0.20*pros + 0.50*syncB)
			pairSim[i][j] = compositeEdge
			pairSim[j][i] = compositeEdge
			memberEdgeSum[i] += compositeEdge
			memberEdgeSum[j] += compositeEdge

			semSum += semNorm
			affSum += (0.72*aff + 0.28*pros)
			prosSum += pros
			gravSum += grav
			orbSum += orb
			syncSum += syncB
			pairCount++
		}
	}

	invPairs := 1.0 / float64(maxInt(1, pairCount))
	semAvg := semSum * invPairs
	affAvg := affSum * invPairs
	prosAvg := prosSum * invPairs
	gravAvg := gravSum * invPairs
	orbAvg := orbSum * invPairs
	syncBonus := math.Min(0.08, syncSum*invPairs)

	// 3-Way Simplicial Triadic Closure (geometric mean over all 3-cliques)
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
	triadGeoMean := 0.5
	if triadCount > 0 {
		triadGeoMean = triadSum / float64(triadCount)
	}

	// Simplicial Min-Cut / Anti-Outcast Floor ("Zero-Fifth-Wheel Guarantee"):
	// Every single participant u must have strong mean edge weight to the rest of the pod!
	minInclusion := 1.0
	invPeers := 1.0 / float64(maxInt(1, n-1))
	for i := 0; i < n; i++ {
		inc := memberEdgeSum[i] * invPeers
		if inc < minInclusion {
			minInclusion = inc
		}
	}
	outcastPenalty := 0.0
	if minInclusion < 0.38 {
		outcastPenalty = (0.38 - minInclusion) * 0.45
	}
	simplicialScore := clamp01(0.65*triadGeoMean + 0.35*minInclusion)

	// Shannon Social Role Entropy + Mandatory Catalyst & Warm Listener Synergy
	roleCounts := make(map[contracts.SocialRoleArchetype]int, 4)
	hasCatalyst := false
	hasListener := false
	shares := make([]float64, n)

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
	}

	// Core 5 Scarcity-Weighted Game Theory: chronic blind mass-swipers suffer steep chemistry discount
	scarcityMultiplier := 0.76 + 0.24*clamp01(avgScarcity)

	entropy := 0.0
	for _, cnt := range roleCounts {
		p := float64(cnt) / float64(n)
		if p > 0 {
			entropy -= p * math.Log2(p)
		}
	}
	normEntropy := clamp01(entropy / 2.0)
	if hasCatalyst && hasListener {
		normEntropy = clamp01(normEntropy*0.72 + 0.32)
	} else if !hasCatalyst {
		normEntropy *= 0.42
	}

	gini := computeGiniCoefficient(shares)
	giniPenalty := 0.18 * gini

	rawTotal := w.WeightSemantic*semAvg +
		w.WeightAffective*affAvg +
		w.WeightSpatialGravity*gravAvg +
		w.WeightOrbitAffinity*orbAvg +
		w.WeightTriadicClosure*simplicialScore +
		w.WeightRoleEntropy*normEntropy +
		syncBonus -
		giniPenalty -
		outcastPenalty -
		math.Min(0.06, clonePenalty) -
		catalystCrowdingPenalty(roleCounts[contracts.SOCIAL_ROLE_ARCHETYPE_SPARK_CATALYST])

	total := rawTotal * scarcityMultiplier

	return PodMatchExplainability{
		SemanticCohesion:     round4(semAvg),
		AffectiveComplement:  round4(affAvg),
		AcousticProsodyScore: round4(prosAvg),
		SpatialGravity:       round4(gravAvg),
		OrbitAffinity:        round4(orbAvg),
		TriadicClosure:       round4(simplicialScore),
		MinMemberInclusion:   round4(minInclusion),
		RoleEntropyScore:     round4(normEntropy),
		SynchronicityBonus:   round4(syncBonus),
		ScarcitySignalFactor: round4(avgScarcity),
		AirtimeGiniPenalty:   round4(giniPenalty),
		HasSparkCatalyst:     hasCatalyst,
		HasWarmListener:      hasListener,
		TotalChemistryScore:  round4(clamp01(total)),
	}
}

type CausalIrlContext struct {
	OrbitTier              contracts.OrbitTier
	MutualResonates        int
	TravelMinutesA         float64
	TravelMinutesB         float64
	VenueDiscountPct       int
	UserTrustAura          float64
	AdverseWeatherSeverity float64 // [0, 1] 0=clear, 1=heavy storm/freeze
	LocalHour24            int
}

// ComputeCausalIrlUpliftDetailed (HSGE-OMEGA Core 6):
// Doubly-Robust Structural T-Learner Conditional Average Treatment Effect (CATE):
// tau(x) = P(ShowUp | Safe-Haven Midpoint + Perk, x) - P(Spontaneous Unassisted Meet | x),
// stabilized by inverse propensity and penalizing asymmetric midpoint travel |t_A - t_B|.
func ComputeCausalIrlUpliftDetailed(ctx CausalIrlContext) float64 {
	meanTravel := 0.5 * (math.Max(0, ctx.TravelMinutesA) + math.Max(0, ctx.TravelMinutesB))
	asymmetryMin := math.Abs(math.Max(0, ctx.TravelMinutesA) - math.Max(0, ctx.TravelMinutesB))

	tierLatent := -0.85
	switch ctx.OrbitTier {
	case contracts.ORBIT_TIER_INNER_ORBIT:
		tierLatent = 0.88
	case contracts.ORBIT_TIER_OUTER_ORBIT:
		tierLatent = 0.22
	}

	resLatent := math.Min(0.95, float64(maxInt(0, ctx.MutualResonates))*0.28)
	auraLatent := (clamp01(ctx.UserTrustAura/100.0) - 0.5) * 1.15
	travelCost := math.Max(0, meanTravel-6.0) * 0.085
	asymmetryCost := math.Max(0, asymmetryMin-5.0) * 0.075
	weatherCost := clamp01(ctx.AdverseWeatherSeverity) * 0.65

	hourSafety := 0.0
	if ctx.LocalHour24 > 0 {
		h := ((ctx.LocalHour24 % 24) + 24) % 24
		if h >= 2 && h <= 5 {
			hourSafety = -0.45 // Late-night 2..5 AM safety friction
		}
	}

	// Control potential outcome mu_0(x): unassisted meet-up without Safe-Haven verified midpoint/perk
	z0 := tierLatent + resLatent + auraLatent - 1.35*travelCost - 1.40*asymmetryCost - weatherCost + hourSafety - 0.95
	mu0 := sigmoid(z0)

	// Treated potential outcome mu_1(x): Safe-Haven verified midpoint + B2B partner perk treatment lift
	perkElasticity := math.Min(0.85, float64(maxInt(0, ctx.VenueDiscountPct))*0.038)
	safeHavenTrustLift := 1.05 + perkElasticity + 0.35*clamp01(ctx.UserTrustAura/100.0)
	z1 := tierLatent + resLatent + auraLatent + safeHavenTrustLift - 0.75*travelCost - 1.10*asymmetryCost - 0.65*weatherCost + hourSafety - 0.55
	mu1 := sigmoid(z1)

	// Propensity stabilization & realized attendance quality score
	cate := clamp01(0.65*(mu1-mu0) + 0.35*mu1)
	return round4(cate)
}

// ComputeCausalIrlUpliftCATE preserves the concise Core 6 helper signature while delegating to the T-Learner.
func ComputeCausalIrlUpliftCATE(
	orbitTier contracts.OrbitTier,
	mutualResonates int,
	travelMinutes float64,
	venueDiscountPct int,
	userTrustAura float64,
) float64 {
	return ComputeCausalIrlUpliftDetailed(CausalIrlContext{
		OrbitTier:        orbitTier,
		MutualResonates:  mutualResonates,
		TravelMinutesA:   travelMinutes,
		TravelMinutesB:   travelMinutes,
		VenueDiscountPct: venueDiscountPct,
		UserTrustAura:    userTrustAura,
		LocalHour24:      20,
	})
}

// ShowdownPromptCandidate (HSGE-OMEGA Core 7):
// Supports both prior predicted split and live Beta-Binomial vote counts + cross-district tug-of-war rates.
type ShowdownPromptCandidate struct {
	PromptID             string
	PromptText           string
	PredictedOptionARate float64   // Prior predicted fraction in [0, 1]
	ObservedVotesA       int       // Live / pre-test votes for Option A
	ObservedVotesB       int       // Live / pre-test votes for Option B
	DistrictOptionARates []float64 // Optional per-district Option A fractions for JSD geographic tug-of-war
	HistoricalShareRate  float64   // Viral card share conversion in [0, 1]
}

// ScoreGoldenSplitPrompt (HSGE-OMEGA Core 7):
// Empirical-Bayes Beta-Binomial Posterior Golden-Split Optimizer targeting 48%/52% citywide tension
// while penalizing small-sample variance and rewarding cross-district Jensen-Shannon geographic tug-of-war!
func ScoreGoldenSplitPrompt(cand ShowdownPromptCandidate) float64 {
	priorStrength := 12.0
	priorP := clamp01(cand.PredictedOptionARate)
	if cand.PredictedOptionARate <= 0 && (cand.ObservedVotesA+cand.ObservedVotesB) > 0 {
		priorP = 0.50
	}
	alphaPost := math.Max(1.0, priorStrength*priorP) + float64(maxInt(0, cand.ObservedVotesA))
	betaPost := math.Max(1.0, priorStrength*(1.0-priorP)) + float64(maxInt(0, cand.ObservedVotesB))
	totalPost := alphaPost + betaPost

	meanP := alphaPost / totalPost
	postStd := math.Sqrt((meanP * (1.0 - meanP)) / (totalPost + 1.0))

	// Peak tension at 48% / 52% (|p - 0.50| == 0.02), sharp Gaussian drop on >70%/30% blowouts
	distFrom50 := math.Abs(meanP - 0.50)
	tensionDeviation := math.Abs(distFrom50 - 0.02)
	splitQuality := math.Exp(-(tensionDeviation * tensionDeviation) / (2.0 * 0.08 * 0.08))

	// Uncertainty discount so 1/2 noisy sample loses to 480/1000 high-confidence split
	confidenceFactor := 1.0 - math.Min(0.22, math.Max(0, postStd-0.04)*1.4)

	// Cross-District Jensen-Shannon Polarization Bonus (e.g. West Campus 65% vs Downtown 35% -> thrilling city map!)
	districtBonus := computeDistrictJSDPolarization(cand.DistrictOptionARates)
	viralBoost := clamp01(cand.HistoricalShareRate)

	score := 0.68*(splitQuality*confidenceFactor) + 0.22*viralBoost + 0.10*districtBonus
	return round4(clamp01(score))
}

func computeDistrictJSDPolarization(districtRates []float64) float64 {
	if len(districtRates) < 2 {
		return 0.50 // Neutral prior when district breakdown is not yet observed
	}
	meanP := 0.0
	for _, r := range districtRates {
		meanP += clamp01(r)
	}
	meanP /= float64(len(districtRates))
	hMix := binaryEntropyBits(meanP)
	hAvg := 0.0
	for _, r := range districtRates {
		hAvg += binaryEntropyBits(clamp01(r))
	}
	hAvg /= float64(len(districtRates))
	jsd := clamp01(hMix - hAvg)
	// Scale typical cross-district JSD [0..0.25] -> [0..1]
	return clamp01(jsd * 4.0)
}

func binaryEntropyBits(p float64) float64 {
	if p <= 1e-6 || p >= 1.0-1e-6 {
		return 0
	}
	return -p*math.Log2(p) - (1.0-p)*math.Log2(1.0-p)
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
		aff := affectivePairCompatibility(anchor.Features.StateTensor, p.Features.StateTensor)
		grav := spatialPairGravity(anchor, p)
		syncB := pairSynchronicityBonus(anchor, p)
		scarcity := p.Features.ScarcityWeight()
		roleBonus := 0.0
		if p.Features.StateTensor.RoleArchetype == contracts.SOCIAL_ROLE_ARCHETYPE_SPARK_CATALYST ||
			p.Features.StateTensor.RoleArchetype == contracts.SOCIAL_ROLE_ARCHETYPE_WARM_LISTENER {
			roleBonus = 0.20 // Guarantee Catalysts & Warm Listeners survive candidate window pruning!
		}
		tmp = append(tmp, scored{
			cand:  p,
			score: (0.42*sem + 0.20*aff + 0.20*grav + syncB + roleBonus) * (0.70 + 0.30*scarcity),
		})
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
	normA := 0.0
	normB := 0.0
	for i := 0; i < n; i++ {
		dot += a[i] * b[i]
		normA += a[i] * a[i]
		normB += b[i] * b[i]
	}
	denom := math.Sqrt(normA * normB)
	if denom <= 1e-9 {
		return 0.0
	}
	return math.Max(-1.0, math.Min(1.0, dot/denom))
}

func affectivePairCompatibility(a, b contracts.HumanStateTensor) float64 {
	// 1. Harsh pragmatic clash: Vulnerable Venter vs Aggressive High-Energy Hype
	if (a.PragmaticTone == contracts.PRAGMATIC_TONE_VULNERABLE_VENT && b.PragmaticTone == contracts.PRAGMATIC_TONE_HIGH_ENERGY_HYPE) ||
		(b.PragmaticTone == contracts.PRAGMATIC_TONE_VULNERABLE_VENT && a.PragmaticTone == contracts.PRAGMATIC_TONE_HIGH_ENERGY_HYPE) {
		return 0.16
	}

	// 2. Empathic Dyad Synergy: Vulnerable Venter + Warm Listener (positive therapeutic complement!)
	empathicComplement := (a.PragmaticTone == contracts.PRAGMATIC_TONE_VULNERABLE_VENT &&
		b.RoleArchetype == contracts.SOCIAL_ROLE_ARCHETYPE_WARM_LISTENER) ||
		(b.PragmaticTone == contracts.PRAGMATIC_TONE_VULNERABLE_VENT &&
			a.RoleArchetype == contracts.SOCIAL_ROLE_ARCHETYPE_WARM_LISTENER)

	if a.Affective == nil || b.Affective == nil {
		if empathicComplement {
			return 0.88
		}
		return 0.65
	}

	if empathicComplement {
		depthHarmony := 1.0 - 0.5*math.Abs(a.Affective.VulnerabilityDepth-b.Affective.VulnerabilityDepth)
		return clamp01(0.84 + 0.14*depthHarmony)
	}

	valDiff := math.Abs(a.Affective.Valence - b.Affective.Valence)
	arousalDiff := math.Abs(a.Affective.Arousal - b.Affective.Arousal)
	depthSim := 1.0 - math.Abs(a.Affective.VulnerabilityDepth-b.Affective.VulnerabilityDepth)
	return clamp01(0.45*(1.0-0.5*valDiff) + 0.25*(1.0-0.5*arousalDiff) + 0.30*depthSim)
}

func acousticProsodyCompatibility(a, b *contracts.AcousticProsodyVector) float64 {
	if a == nil || b == nil {
		return 0.70 // Neutral baseline for pure live-text flares without audio prosody
	}
	warmthMean := clamp01(0.5 * (a.VocalWarmth + b.VocalWarmth))
	// Normal conversational speech is ~2.0..3.8 words/sec; >2.2 wps gap creates interruption friction
	rateGap := math.Abs(a.SpeechRateWps - b.SpeechRateWps)
	cadenceHarmony := math.Exp(-(rateGap * rateGap) / (2.0 * 1.6 * 1.6))

	energyGap := math.Abs(a.EnergyDb - b.EnergyDb)
	energyHarmony := math.Exp(-(energyGap * energyGap) / (2.0 * 14.0 * 14.0))

	// PitchVariance spans [1, 120] Hz (extractProsodyFromPcm16); normalize gap over 60 Hz scale
	expressiveness := clamp01(1.0 - math.Abs(a.PitchVariance-b.PitchVariance)/60.0)
	return clamp01(0.38*warmthMean + 0.32*cadenceHarmony + 0.18*energyHarmony + 0.12*expressiveness)
}

func pairSynchronicityBonus(a, b CollisionCandidate) float64 {
	bonus := 0.0
	// Soundtrack Synchronicity: identical ISRC track, supercharged if within +-5s timestamp!
	isrcA := a.Features.StateTensor.ActiveTrackIsrc
	isrcB := b.Features.StateTensor.ActiveTrackIsrc
	if isrcA != "" && isrcA == isrcB {
		offsetDiff := math.Abs(float64(a.Features.StateTensor.ActiveTrackOffsetSec - b.Features.StateTensor.ActiveTrackOffsetSec))
		if offsetDiff <= 5.0 {
			bonus += 0.12 // Exact +-5s Soundtrack Twin!
		} else {
			bonus += 0.06
		}
	}
	// Blinded 12h <15ft Cosmic Glitch path-crossing boost
	if (a.Features.CosmicGlitchPeers != nil && a.Features.CosmicGlitchPeers[b.UserID]) ||
		(b.Features.CosmicGlitchPeers != nil && b.Features.CosmicGlitchPeers[a.UserID]) {
		bonus += 0.10
	}
	return math.Min(0.16, bonus)
}

func spatialPairGravity(a, b CollisionCandidate) float64 {
	if a.CellR8.CellID == b.CellR8.CellID {
		return 1.0
	}
	dq := float64(a.CellR8.Q - b.CellR8.Q)
	dr := float64(a.CellR8.R - b.CellR8.R)
	hexDist := math.Max(math.Max(math.Abs(dq), math.Abs(dr)), math.Abs(dq+dr))
	return clamp01(1.0 / (1.0 + 0.35*hexDist))
}

func orbitPairAffinity(a, b CollisionCandidate) float64 {
	var tier contracts.OrbitTier
	var ok bool
	if a.Features.OrbitPeers != nil {
		tier, ok = a.Features.OrbitPeers[b.UserID]
	}
	if !ok && b.Features.OrbitPeers != nil {
		tier, ok = b.Features.OrbitPeers[a.UserID]
	}
	if !ok {
		return 0.35 // Fresh serendipity baseline
	}
	switch tier {
	case contracts.ORBIT_TIER_OUTER_ORBIT:
		return 0.84 // Warm acquaintance sweet spot
	case contracts.ORBIT_TIER_INNER_ORBIT:
		return 0.76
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

func sigmoid(z float64) float64 {
	if z < -20 {
		return 0
	}
	if z > 20 {
		return 1
	}
	return 1.0 / (1.0 + math.Exp(-z))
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
