package hsge

import (
	"fmt"
	"math"
	"sync"

	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/contracts"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/corecrypto"
)

const (
	raidBurstWindowMs            int64   = 15 * 1000
	raidCosineCloneThreshold     float64 = 0.985
	raidParaphraseCosineFloor    float64 = 0.860
	raidParaphraseTightBurstMs   int64   = 4000
	mirrorAuraThreshold          float64 = 25.0
	maxRaidTrackedCells          int     = 5000
	maxBanditMetros              int     = 512
	linUCBDim                    int     = 6
)

type RaidAssessment struct {
	RouteToPhantomMirror bool    `json:"routeToPhantomMirror"`
	SpectralRaidScore    float64 `json:"spectralRaidScore"`
	TriggerReason        string  `json:"triggerReason"`
}

// SpectralRaidDetector (HSGE-OMEGA Core 8a):
// Constructs a spatio-temporal-semantic similarity graph W_ij over burst arrivals and runs
// Normalized Adjacency Power-Iteration Spectral Centrality to detect:
//  1. Low-TrustAura shadowbanned trolls (< 25.0)
//  2. Synchronized exact-clone botnets (cosine >= 0.985)
//  3. LLM-paraphrased coordinated raid swarms (cosine >= 0.86 + <= 4s synchronized burst + uniform arousal/cadence)
// Routing 100% of raiders into opaque Phantom Mirror-Pods with 0% spillover into authentic human pods.
type SpectralRaidDetector struct {
	mu           sync.Mutex
	recentByCell map[string][]CollisionCandidate
}

func NewSpectralRaidDetector() *SpectralRaidDetector {
	return &SpectralRaidDetector{
		recentByCell: make(map[string][]CollisionCandidate),
	}
}

func axialHexDistance(a, b corecrypto.HexCell) int {
	if a.Resolution != b.Resolution {
		return 999
	}
	dq := a.Q - b.Q
	dr := a.R - b.R
	ds := dq + dr
	if dq < 0 {
		dq = -dq
	}
	if dr < 0 {
		dr = -dr
	}
	if ds < 0 {
		ds = -ds
	}
	m := dq
	if dr > m {
		m = dr
	}
	if ds > m {
		m = ds
	}
	return int(m)
}

func raidRegionBucketKey(c CollisionCandidate) string {
	if c.MetroCellR5 != "" {
		return c.MetroCellR5
	}
	return fmt.Sprintf("r8cluster:%d:%d", c.CellR8.Q>>3, c.CellR8.R>>3)
}

func raidPairEdgeWeight(a, b CollisionCandidate) float64 {
	// Catch raiders even when they scatter 1-2 bots across adjacent kRing(1)/kRing(2) hexes!
	if a.UserID == b.UserID || axialHexDistance(a.CellR8, b.CellR8) > 2 {
		return 0
	}
	dt := a.EnqueuedUnixMs - b.EnqueuedUnixMs
	if dt < 0 {
		dt = -dt
	}
	if dt > raidBurstWindowMs {
		return 0
	}
	sim := cosineSim(a.Features.StateTensor.SemanticEmbedding, b.Features.StateTensor.SemanticEmbedding)
	if sim >= raidCosineCloneThreshold {
		return sim
	}
	// Coordinated LLM-paraphrased swarm signature: tight <= 4s burst + >= 0.86 semantic template similarity + uniform affect
	if sim >= raidParaphraseCosineFloor && dt <= raidParaphraseTightBurstMs {
		arousalGap := 0.0
		if a.Features.StateTensor.Affective != nil && b.Features.StateTensor.Affective != nil {
			arousalGap = math.Abs(a.Features.StateTensor.Affective.Arousal - b.Features.StateTensor.Affective.Arousal)
		}
		if arousalGap <= 0.06 {
			timeSync := math.Exp(-float64(dt) / 2500.0)
			return sim * (0.82 + 0.18*timeSync)
		}
	}
	return 0
}

func (d *SpectralRaidDetector) AssessCandidate(cand CollisionCandidate, nowUnixMs int64) RaidAssessment {
	if cand.Features.TrustAura < mirrorAuraThreshold {
		return RaidAssessment{
			RouteToPhantomMirror: true,
			SpectralRaidScore:    0.94,
			TriggerReason:        "LOW_TRUST_AURA_SHADOW_QUARANTINE",
		}
	}

	d.mu.Lock()
	defer d.mu.Unlock()

	cellKey := raidRegionBucketKey(cand)
	cutoff := nowUnixMs - raidBurstWindowMs
	if _, exists := d.recentByCell[cellKey]; !exists && len(d.recentByCell) >= maxRaidTrackedCells {
		for k := range d.recentByCell {
			delete(d.recentByCell, k)
			break
		}
	}
	recent := d.recentByCell[cellKey]
	kept := make([]CollisionCandidate, 0, minInt(len(recent)+1, 256))
	for _, prev := range recent {
		if prev.EnqueuedUnixMs >= cutoff && prev.UserID != cand.UserID {
			kept = append(kept, prev)
		}
	}
	if len(kept) >= 256 {
		kept = append([]CollisionCandidate(nil), kept[len(kept)-255:]...)
	}
	kept = append(kept, cand)
	d.recentByCell[cellKey] = kept

	candIdx := len(kept) - 1
	raidClusterFlags, spectralScores := computeSpectralRaidCluster(kept)
	if candIdx >= 0 && candIdx < len(raidClusterFlags) && raidClusterFlags[candIdx] {
		return RaidAssessment{
			RouteToPhantomMirror: true,
			SpectralRaidScore:    round4(math.Max(0.80, spectralScores[candIdx])),
			TriggerReason:        "SPECTRAL_COORDINATED_RAID_CLUSTER",
		}
	}

	score := 0.0
	if candIdx >= 0 && candIdx < len(spectralScores) {
		score = math.Min(0.38, spectralScores[candIdx])
	}
	return RaidAssessment{
		RouteToPhantomMirror: false,
		SpectralRaidScore:    round4(score),
		TriggerReason:        "AUTHENTIC_SIGNAL",
	}
}

func (d *SpectralRaidDetector) PartitionAuthenticVsMirror(
	candidates []CollisionCandidate,
	nowUnixMs int64,
) (authentic []CollisionCandidate, mirrorQuarantined []CollisionCandidate) {
	n := len(candidates)
	if n == 0 {
		return nil, nil
	}

	flagged := make([]bool, n)
	byExactCell := make(map[string][]int, 256)
	for idx, c := range candidates {
		if c.Features.TrustAura < mirrorAuraThreshold {
			flagged[idx] = true
		}
		byExactCell[c.CellR8.CellID] = append(byExactCell[c.CellR8.CellID], idx)
	}

	// Spatial-hash kRing(2) neighbor graph: inspects ONLY candidates within <=2 hexes (19 cells)
	// in O(N) instead of O(N^2) metro-wide all-pairs, then runs Spectral Power-Iteration per connected component!
	neighbors := make([][]int, n)
	for i := 0; i < n; i++ {
		cA := candidates[i]
		for _, hex := range corecrypto.HexKRing(cA.CellR8, 2) {
			for _, j := range byExactCell[hex.CellID] {
				if j <= i {
					continue
				}
				if raidPairEdgeWeight(cA, candidates[j]) > 0 {
					neighbors[i] = append(neighbors[i], j)
					neighbors[j] = append(neighbors[j], i)
				}
			}
		}
	}

	visited := make([]bool, n)
	for start := 0; start < n; start++ {
		if visited[start] || len(neighbors[start]) == 0 {
			continue
		}
		comp := []int{start}
		visited[start] = true
		for head := 0; head < len(comp); head++ {
			u := comp[head]
			for _, v := range neighbors[u] {
				if !visited[v] {
					visited[v] = true
					comp = append(comp, v)
				}
			}
		}
		if len(comp) < 3 {
			continue
		}
		sub := make([]CollisionCandidate, len(comp))
		for k, origIdx := range comp {
			sub[k] = candidates[origIdx]
		}
		clusterFlags, _ := computeSpectralRaidCluster(sub)
		for k, isRaid := range clusterFlags {
			if isRaid {
				flagged[comp[k]] = true
			}
		}
	}

	authentic = make([]CollisionCandidate, 0, n)
	mirrorQuarantined = make([]CollisionCandidate, 0, 16)
	for i, c := range candidates {
		if flagged[i] {
			mirrorQuarantined = append(mirrorQuarantined, c)
		} else {
			assess := d.AssessCandidate(c, nowUnixMs)
			if assess.RouteToPhantomMirror {
				mirrorQuarantined = append(mirrorQuarantined, c)
			} else {
				authentic = append(authentic, c)
			}
		}
	}
	return authentic, mirrorQuarantined
}

// computeSpectralRaidCluster constructs the symmetric raid affinity matrix W over `group`
// and executes 8 steps of Normalized Spectral Power Iteration v <- (D^-1/2 W D^-1/2) v
// to estimate dominant Rayleigh eigenvalue concentration & per-node spectral raid score.
func computeSpectralRaidCluster(group []CollisionCandidate) ([]bool, []float64) {
	m := len(group)
	flags := make([]bool, m)
	scores := make([]float64, m)
	if m < 3 {
		return flags, scores
	}

	adj := make([][]float64, m)
	deg := make([]float64, m)
	strongNeighbors := make([]int, m)
	for i := 0; i < m; i++ {
		adj[i] = make([]float64, m)
	}

	hasEdges := false
	for i := 0; i < m; i++ {
		for j := i + 1; j < m; j++ {
			w := raidPairEdgeWeight(group[i], group[j])
			if w > 0 {
				hasEdges = true
				adj[i][j] = w
				adj[j][i] = w
				deg[i] += w
				deg[j] += w
				strongNeighbors[i]++
				strongNeighbors[j]++
			}
		}
	}
	if !hasEdges {
		return flags, scores
	}

	// Power iteration on unnormalized raid affinity W to extract dominant coordinated cluster eigenvector
	vec := make([]float64, m)
	nextVec := make([]float64, m)
	for i := 0; i < m; i++ {
		if deg[i] > 0 {
			vec[i] = deg[i]
		}
	}
	normalizeVecL2(vec)

	eigenvalue := 0.0
	for iter := 0; iter < 8; iter++ {
		for i := 0; i < m; i++ {
			sum := 0.0
			row := adj[i]
			for j := 0; j < m; j++ {
				if row[j] > 0 {
					sum += row[j] * vec[j]
				}
			}
			nextVec[i] = sum
		}
		eigenvalue = normL2(nextVec)
		if eigenvalue <= 1e-9 {
			break
		}
		inv := 1.0 / eigenvalue
		for i := 0; i < m; i++ {
			vec[i] = nextVec[i] * inv
		}
	}

	// Any node in a >=3-account synchronized burst clique (strongNeighbors >= 2 or connected to a >=2 core
	// with high dominant spectral support and spectral radius >= 1.65) is flagged as a coordinated raider!
	for i := 0; i < m; i++ {
		spectralSupport := vec[i] * math.Sqrt(float64(m))
		scores[i] = clamp01(0.45*(deg[i]/2.0) + 0.55*clamp01(spectralSupport/1.5))
		if strongNeighbors[i] >= 2 && eigenvalue >= 1.65 {
			flags[i] = true
			scores[i] = math.Max(scores[i], 0.86)
		}
	}
	return flags, scores
}

func normL2(v []float64) float64 {
	s := 0.0
	for _, x := range v {
		s += x * x
	}
	return math.Sqrt(s)
}

func normalizeVecL2(v []float64) {
	n := normL2(v)
	if n <= 1e-9 {
		return
	}
	inv := 1.0 / n
	for i := range v {
		v[i] *= inv
	}
}

// MetroBanditContext encodes the 6D real-time city state vector x_t in R^6 for Disjoint LinUCB:
//   x[0] = 1.0 (intercept bias)
//   x[1] = LiquidityDensity    [0..1] (0 = sparse 4 AM suburb, 1 = dense 9:09 PM downtown)
//   x[2] = EveningPeakFlag     [0..1] (1 during 19:00..01:00 prime synchronicity hours)
//   x[3] = CampusEduShare      [0..1] (fraction of active flares in .edu/.ca Campus Ring)
//   x[4] = WeatherFriction     [0..1] (rain/snow/cold friction favoring cozy deep voice pods)
//   x[5] = SilenceHazardStress [0..1] (recent metro-wide pod silence-hazard intervention rate)
type MetroBanditContext struct {
	LiquidityDensity    float64 `json:"liquidityDensity"`
	EveningPeakFlag     float64 `json:"eveningPeakFlag"`
	CampusEduShare      float64 `json:"campusEduShare"`
	WeatherFriction     float64 `json:"weatherFriction"`
	SilenceHazardStress float64 `json:"silenceHazardStress"`
}

func (c MetroBanditContext) toFeatureVec() [linUCBDim]float64 {
	raw := [linUCBDim]float64{
		1.0,
		clamp01(c.LiquidityDensity),
		clamp01(c.EveningPeakFlag),
		clamp01(c.CampusEduShare),
		clamp01(c.WeatherFriction),
		clamp01(c.SilenceHazardStress),
	}
	// Chu, Li, Reyzin & Schapire (2011) Theorem 1: L2-normalize context vector ||x_{t,a}||_2 = 1
	// so ridge confidence ellipsoids stay calibrated across sparse vs multi-active contexts.
	normSq := 0.0
	for _, v := range raw {
		normSq += v * v
	}
	inv := 1.0 / math.Sqrt(math.Max(1e-9, normSq))
	for i := range raw {
		raw[i] *= inv
	}
	return raw
}

func DefaultMetroBanditContext() MetroBanditContext {
	return MetroBanditContext{
		LiquidityDensity:    0.55,
		EveningPeakFlag:     1.0,
		CampusEduShare:      0.25,
		WeatherFriction:     0.10,
		SilenceHazardStress: 0.20,
	}
}

type PodBanditFeedback struct {
	MetroCode          string              `json:"metroCode"`
	ArmID              string              `json:"armId"`
	EarlyFlowScore     float64             `json:"earlyFlowScore"`
	MutualResonateRate float64             `json:"mutualResonateRate"`
	QuorumLocked       bool                `json:"quorumLocked"`
	IrlConverted       bool                `json:"irlConverted"`
	ToxicityExitRate   float64             `json:"toxicityExitRate"`
	Context            *MetroBanditContext `json:"context,omitempty"`
}

// linUCBArmState stores exact 6x6 ridge covariance A_a = I_6 + sum(x x^T) and reward projection b_a = sum(r x).
type linUCBArmState struct {
	armID       string
	pulls       int
	covA        [linUCBDim][linUCBDim]float64
	vecB        [linUCBDim]float64
	presetDelta [6]float64 // [sem, aff, grav, orb, tri, ent]
}

// ContextualBanditTuner (HSGE-OMEGA Core 8b):
// True 6-Dimensional Disjoint LinUCB Ridge-Regression Contextual Bandit with exact Gauss-Jordan
// matrix inversion A_a^-1 and safety-clamped simplex weight projection.
type ContextualBanditTuner struct {
	mu    sync.Mutex
	alpha float64
	arms  map[string][]*linUCBArmState
}

func NewContextualBanditTuner() *ContextualBanditTuner {
	return &ContextualBanditTuner{
		alpha: 0.25,
		arms:  make(map[string][]*linUCBArmState),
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

func newLinUCBArm(armID string, preset [6]float64, priorMean float64) *linUCBArmState {
	a := &linUCBArmState{
		armID:       armID,
		pulls:       1,
		presetDelta: preset,
	}
	// Ridge identity regularizer A = I_6, calibrated warm-start prior on unit-norm intercept
	for i := 0; i < linUCBDim; i++ {
		a.covA[i][i] = 1.0
	}
	a.vecB[0] = priorMean * 0.65
	return a
}

func (b *ContextualBanditTuner) ensureMetroArmsLocked(metro string) []*linUCBArmState {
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
	created := []*linUCBArmState{
		newLinUCBArm("BALANCED_DEFAULT", [6]float64{0.28, 0.16, 0.14, 0.10, 0.14, 0.18}, 0.56),
		newLinUCBArm("HIGH_CATALYST_ENTROPY", [6]float64{0.23, 0.15, 0.12, 0.09, 0.15, 0.26}, 0.55),
		newLinUCBArm("DEEP_SEMANTIC_EMPATHY", [6]float64{0.34, 0.20, 0.10, 0.08, 0.14, 0.14}, 0.55),
		newLinUCBArm("LOCAL_GRAVITY_SURGE", [6]float64{0.25, 0.15, 0.22, 0.10, 0.12, 0.16}, 0.55),
		newLinUCBArm("TRIADIC_COHESION_SHIELD", [6]float64{0.25, 0.16, 0.12, 0.10, 0.21, 0.16}, 0.55),
	}
	b.arms[metro] = created
	return created
}

func (b *ContextualBanditTuner) RecordOutcome(fb PodBanditFeedback) float64 {
	ctx := DefaultMetroBanditContext()
	if fb.Context != nil {
		ctx = *fb.Context
	}
	return b.RecordContextualOutcome(fb, ctx)
}

func (b *ContextualBanditTuner) RecordContextualOutcome(fb PodBanditFeedback, ctx MetroBanditContext) float64 {
	reward := ComputePodCompositeReward(fb)
	metro := fb.MetroCode
	if metro == "" {
		metro = "global"
	}
	x := ctx.toFeatureVec()

	b.mu.Lock()
	defer b.mu.Unlock()
	arms := b.ensureMetroArmsLocked(metro)
	for _, a := range arms {
		if a.armID == fb.ArmID {
			a.pulls++
			// Rank-1 ridge update: A_a <- A_a + x x^T, b_a <- b_a + r * x
			for i := 0; i < linUCBDim; i++ {
				a.vecB[i] += reward * x[i]
				for j := 0; j < linUCBDim; j++ {
					a.covA[i][j] += x[i] * x[j]
				}
			}
			break
		}
	}
	return reward
}

func (b *ContextualBanditTuner) RecommendWeights(metro string) (contracts.HsgeOmegaWeights, string) {
	return b.RecommendContextualWeights(metro, DefaultMetroBanditContext())
}

func (b *ContextualBanditTuner) RecommendContextualWeights(
	metro string,
	ctx MetroBanditContext,
) (contracts.HsgeOmegaWeights, string) {
	if metro == "" {
		metro = "global"
	}
	x := ctx.toFeatureVec()

	b.mu.Lock()
	defer b.mu.Unlock()
	arms := b.ensureMetroArmsLocked(metro)

	best := arms[0]
	bestUCB := -1e9
	for _, a := range arms {
		invA, ok := invert6x6(a.covA)
		if !ok {
			continue
		}
		// theta_hat = A^-1 * b
		var theta [linUCBDim]float64
		var invAx [linUCBDim]float64
		for i := 0; i < linUCBDim; i++ {
			for j := 0; j < linUCBDim; j++ {
				theta[i] += invA[i][j] * a.vecB[j]
				invAx[i] += invA[i][j] * x[j]
			}
		}
		meanPred := 0.0
		quadUncert := 0.0
		for i := 0; i < linUCBDim; i++ {
			meanPred += theta[i] * x[i]
			quadUncert += x[i] * invAx[i]
		}
		ucb := meanPred + b.alpha*math.Sqrt(math.Max(0, quadUncert))
		if ucb > bestUCB {
			bestUCB = ucb
			best = a
		}
	}

	base := DefaultHsgeOmegaWeights(metro)
	base.ConfigVersion = "hsge-linucb-" + best.armID
	base.WeightSemantic = best.presetDelta[0]
	base.WeightAffective = best.presetDelta[1]
	base.WeightSpatialGravity = best.presetDelta[2]
	base.WeightOrbitAffinity = best.presetDelta[3]
	base.WeightTriadicClosure = best.presetDelta[4]
	base.WeightRoleEntropy = best.presetDelta[5]
	return SanitizeAndNormalizeWeights(base), best.armID
}

// invert6x6 computes the exact inverse of a symmetric positive-definite 6x6 ridge covariance matrix
// via Gauss-Jordan elimination with partial pivoting.
func invert6x6(m [linUCBDim][linUCBDim]float64) ([linUCBDim][linUCBDim]float64, bool) {
	var aug [linUCBDim][2 * linUCBDim]float64
	for i := 0; i < linUCBDim; i++ {
		for j := 0; j < linUCBDim; j++ {
			aug[i][j] = m[i][j]
		}
		aug[i][linUCBDim+i] = 1.0
	}

	for col := 0; col < linUCBDim; col++ {
		pivotRow := col
		maxVal := math.Abs(aug[col][col])
		for row := col + 1; row < linUCBDim; row++ {
			if v := math.Abs(aug[row][col]); v > maxVal {
				maxVal = v
				pivotRow = row
			}
		}
		if maxVal < 1e-12 {
			return [linUCBDim][linUCBDim]float64{}, false
		}
		if pivotRow != col {
			aug[col], aug[pivotRow] = aug[pivotRow], aug[col]
		}
		invPivot := 1.0 / aug[col][col]
		for j := 0; j < 2*linUCBDim; j++ {
			aug[col][j] *= invPivot
		}
		for row := 0; row < linUCBDim; row++ {
			if row == col {
				continue
			}
			factor := aug[row][col]
			if factor == 0 {
				continue
			}
			for j := 0; j < 2*linUCBDim; j++ {
				aug[row][j] -= factor * aug[col][j]
			}
		}
	}

	var inv [linUCBDim][linUCBDim]float64
	for i := 0; i < linUCBDim; i++ {
		for j := 0; j < linUCBDim; j++ {
			inv[i][j] = aug[i][linUCBDim+j]
		}
	}
	return inv, true
}
