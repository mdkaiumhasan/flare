package hsge

import (
	"hash/fnv"
	"math"
	"sync"

	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/cache"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/contracts"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/corecrypto"
)

type ExcitationEventType string

const (
	EventFlareEmitted   ExcitationEventType = "FLARE_EMITTED"
	EventPodQuorumLock  ExcitationEventType = "POD_QUORUM_LOCKED"
	EventMutualResonate ExcitationEventType = "MUTUAL_RESONATE"
	EventOpenDoorArmed  ExcitationEventType = "OPEN_DOOR_ARMED"
	EventShowdownVoted  ExcitationEventType = "SHOWDOWN_VOTED"
)

const numHawkesKernels = 5

type hawkesKernelSpec struct {
	idx     int
	alpha   float64
	betaSec float64
}

var kernelByEvent = map[ExcitationEventType]hawkesKernelSpec{
	EventFlareEmitted:   {idx: 0, alpha: 0.28, betaSec: 1.0 / 1800.0}, // 30m half-decay scale
	EventPodQuorumLock:  {idx: 1, alpha: 0.36, betaSec: 1.0 / 3600.0}, // 60m afterglow
	EventMutualResonate: {idx: 2, alpha: 0.32, betaSec: 1.0 / 5400.0}, // 90m social warmth
	EventOpenDoorArmed:  {idx: 3, alpha: 0.42, betaSec: 1.0 / 2700.0}, // 45m high IRL intent
	EventShowdownVoted:  {idx: 4, alpha: 0.24, betaSec: 1.0 / 1200.0}, // 20m post-9:09 spike
}

var betaByKernelIdx = [numHawkesKernels]float64{
	1.0 / 1800.0,
	1.0 / 3600.0,
	1.0 / 5400.0,
	1.0 / 2700.0,
	1.0 / 1200.0,
}

const (
	maxHawkesTrackedUsers = 32768
	cuckooBucketsPerShard = 512
	cuckooSlotsPerBucket  = 4 // 512 * 4 = 2048 hot users/shard * 64 shards = 131,072 hot users
	maxCuckooKicks        = 8
	cmsWidth              = 1024
)

// markovHawkesUserState maintains exact O(1) recursive exponential accumulators
// R_k(t) = exp(-beta_k * dt) * R_k(t_prev) + jump_k for both self-excitation and
// multivariate Orbit peer cross-excitation.
type markovHawkesUserState struct {
	accum        [numHawkesKernels]float64
	lastUpdateMs int64
	lastNudgedMs int64
}

// HawkesReceptivityPredictor (HSGE-OMEGA Core 1):
// Multivariate Markovian self- and Orbit-cross-exciting point process with a smooth
// 2-harmonic Fourier circadian baseline peaking around 21:09 local time.
type HawkesReceptivityPredictor struct {
	mu     sync.RWMutex
	states map[string]*markovHawkesUserState
}

func NewHawkesReceptivityPredictor() *HawkesReceptivityPredictor {
	return &HawkesReceptivityPredictor{
		states: make(map[string]*markovHawkesUserState, 256),
	}
}

// CircadianBaseline evaluates a smooth 2-harmonic Fourier circadian intensity curve mu(h)
// over local hour h in [0, 24), peaking continuously near 21:09 (9:09 PM) with a secondary
// afternoon study/coffee swell around 13:30 and quiet trough near 04:30 AM.
func CircadianBaseline(localHour24 int) float64 {
	return CircadianBaselineFractional(float64(localHour24))
}

func CircadianBaselineFractional(localHour float64) float64 {
	h := math.Mod(localHour, 24.0)
	if h < 0 {
		h += 24.0
	}
	// Asymmetric 2-harmonic chronobiological Fourier curve:
	// Trough at ~04:30 AM (0.080), daytime swell at 13:00 (0.220), peak at 21:09 / 9:09 PM (0.384).
	rad1 := (2.0 * math.Pi * (h - 18.50)) / 24.0
	rad2 := (4.0 * math.Pi * (h - 21.50)) / 24.0
	mu := 0.220 + 0.130*math.Cos(rad1) + 0.065*math.Cos(rad2)
	return clamp01(math.Max(0.08, mu))
}

func (p *HawkesReceptivityPredictor) advanceStateLocked(st *markovHawkesUserState, nowUnixMs int64) {
	if st.lastUpdateMs == 0 {
		st.lastUpdateMs = nowUnixMs
		return
	}
	if nowUnixMs <= st.lastUpdateMs {
		return
	}
	dtSec := float64(nowUnixMs-st.lastUpdateMs) / 1000.0
	for k := 0; k < numHawkesKernels; k++ {
		st.accum[k] *= math.Exp(-betaByKernelIdx[k] * dtSec)
	}
	st.lastUpdateMs = nowUnixMs
}

func (p *HawkesReceptivityPredictor) getOrCreateStateLocked(userID string, nowUnixMs int64) *markovHawkesUserState {
	if st, ok := p.states[userID]; ok {
		return st
	}
	if len(p.states) >= maxHawkesTrackedUsers {
		// Evict stalest sampled entry rather than arbitrary hot entry
		var victimKey string
		oldestMs := int64(math.MaxInt64)
		probed := 0
		for k, v := range p.states {
			if v.lastUpdateMs < oldestMs {
				oldestMs = v.lastUpdateMs
				victimKey = k
			}
			probed++
			if probed >= 8 {
				break
			}
		}
		if victimKey != "" {
			delete(p.states, victimKey)
		}
	}
	st := &markovHawkesUserState{lastUpdateMs: nowUnixMs}
	p.states[userID] = st
	return st
}

// RecordEvent records an endogenous self-excitation jump alpha_k on userID's Markovian state.
func (p *HawkesReceptivityPredictor) RecordEvent(userID string, kind ExcitationEventType, nowUnixMs int64) {
	p.recordJump(userID, kind, 1.0, nowUnixMs)
}

// RecordOrbitPeerExcitation implements Multivariate Cross-User Hawkes Excitation:
// when an Inner or Outer Orbit peer emits a Flare, locks a Pod Quorum, or arms Open Door,
// nearby/connected peers experience a social cross-excitation jump scaled by tie strength gamma_uv.
func (p *HawkesReceptivityPredictor) RecordOrbitPeerExcitation(
	observerUserID string,
	actorUserID string,
	tier contracts.OrbitTier,
	kind ExcitationEventType,
	nowUnixMs int64,
) {
	if observerUserID == "" || observerUserID == actorUserID {
		return
	}
	gamma := 0.15
	switch tier {
	case contracts.ORBIT_TIER_INNER_ORBIT:
		gamma = 0.55
	case contracts.ORBIT_TIER_OUTER_ORBIT:
		gamma = 0.32
	}
	p.recordJump(observerUserID, kind, gamma, nowUnixMs)
}

func (p *HawkesReceptivityPredictor) recordJump(
	userID string,
	kind ExcitationEventType,
	scale float64,
	nowUnixMs int64,
) {
	if userID == "" || scale <= 0 {
		return
	}
	spec, ok := kernelByEvent[kind]
	if !ok {
		spec = hawkesKernelSpec{idx: 0, alpha: 0.20, betaSec: 1.0 / 1800.0}
	}

	p.mu.Lock()
	st := p.getOrCreateStateLocked(userID, nowUnixMs)
	p.advanceStateLocked(st, nowUnixMs)
	st.accum[spec.idx] += spec.alpha * scale
	p.mu.Unlock()
}

// PredictIntensity computes bounded receptivity intensity lambda_u(t) in [0, 1) in O(1) time.
func (p *HawkesReceptivityPredictor) PredictIntensity(userID string, localHour24 int, nowUnixMs int64) float64 {
	base := CircadianBaseline(localHour24)
	p.mu.RLock()
	st, ok := p.states[userID]
	var accumCopy [numHawkesKernels]float64
	var lastMs int64
	if ok {
		accumCopy = st.accum
		lastMs = st.lastUpdateMs
	}
	p.mu.RUnlock()

	excitation := 0.0
	if ok && lastMs > 0 {
		dtSec := math.Max(0, float64(nowUnixMs-lastMs)/1000.0)
		for k := 0; k < numHawkesKernels; k++ {
			excitation += accumCopy[k] * math.Exp(-betaByKernelIdx[k]*dtSec)
		}
	}
	raw := base + excitation
	return round4(1.0 - math.Exp(-raw))
}

// ShouldTriggerAmbientPulse returns true only when receptivity >= 0.58 and 2h anti-spam cooldown has elapsed.
func (p *HawkesReceptivityPredictor) ShouldTriggerAmbientPulse(userID string, localHour24 int, nowUnixMs int64) (bool, float64) {
	intensity := p.PredictIntensity(userID, localHour24, nowUnixMs)
	if intensity < 0.58 {
		return false, intensity
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	st := p.getOrCreateStateLocked(userID, nowUnixMs)
	if st.lastNudgedMs > 0 && nowUnixMs-st.lastNudgedMs < 2*3600*1000 {
		return false, intensity
	}
	st.lastNudgedMs = nowUnixMs
	return true, intensity
}

func (p *HawkesReceptivityPredictor) PurgeUser(userID string) {
	p.mu.Lock()
	delete(p.states, userID)
	p.mu.Unlock()
}

// UserRealtimeFeatures represents a user's live Cuckoo-sharded parameter vector in Core 9 Monolith.
type UserRealtimeFeatures struct {
	UserID              string
	DisplayName         string
	TrustAura           float64
	PodsParticipated    int
	ResonatesCast       int
	RecentAirtimeShare  float64 // [0, 1] historical speaking share for Gini balance
	OrbitPeers          map[string]contracts.OrbitTier
	CosmicGlitchPeers   map[string]bool // 12h <15ft blinded physical path-crossing peers
	StateTensor         contracts.HumanStateTensor
	UpdatedAtUnixMs     int64
}

func (f UserRealtimeFeatures) ScarcityWeight() float64 {
	return corecrypto.ComputeScarcityResonateWeight(f.PodsParticipated, f.ResonatesCast)
}

const monolithShards = 64

type cuckooSlot struct {
	occupied bool
	feat     UserRealtimeFeatures
}

type cuckooBucket struct {
	slots [cuckooSlotsPerBucket]cuckooSlot
}

// countMinSketch4 implements a compact 4-hash TinyLFU frequency estimator with periodic halving
// so hot active pod participants are never evicted by cold one-shot traffic.
type countMinSketch4 struct {
	rows  [4][cmsWidth]uint16
	ops   uint32
}

func (cms *countMinSketch4) increment(key string) uint16 {
	cms.ops++
	if cms.ops >= 8192 {
		cms.ops = 0
		for r := 0; r < 4; r++ {
			for i := 0; i < cmsWidth; i++ {
				cms.rows[r][i] >>= 1
			}
		}
	}
	h1, h2 := cuckooHashPair(key)
	minFreq := uint16(65535)
	for r := uint32(0); r < 4; r++ {
		idx := (h1 + r*h2 + r*0x9e3779b9) & (cmsWidth - 1)
		if cms.rows[r][idx] < 65535 {
			cms.rows[r][idx]++
		}
		if cms.rows[r][idx] < minFreq {
			minFreq = cms.rows[r][idx]
		}
	}
	return minFreq
}

func (cms *countMinSketch4) estimate(key string) uint16 {
	h1, h2 := cuckooHashPair(key)
	minFreq := uint16(65535)
	for r := uint32(0); r < 4; r++ {
		idx := (h1 + r*h2 + r*0x9e3779b9) & (cmsWidth - 1)
		if cms.rows[r][idx] < minFreq {
			minFreq = cms.rows[r][idx]
		}
	}
	return minFreq
}

// monolithShard implements a 4-way set-associative Cuckoo Hash Table + TinyLFU Count-Min admission.
type monolithShard struct {
	mu      sync.RWMutex
	buckets [cuckooBucketsPerShard]cuckooBucket
	cms     countMinSketch4
	count   int
	dirty   map[string]struct{}
}

// MonolithStreamingStore (HSGE-OMEGA Core 9):
// 64-shard Cuckoo-hashed streaming feature store with TinyLFU frequency protection
// and 10-second NATS JetStream delta commits.
type MonolithStreamingStore struct {
	shards        [monolithShards]monolithShard
	weightsMu     sync.RWMutex
	metroWeights  map[string]contracts.HsgeOmegaWeights
	lastFlushUnix int64
}

func DefaultHsgeOmegaWeights(targetMetro string) contracts.HsgeOmegaWeights {
	if targetMetro == "" {
		targetMetro = "global"
	}
	return contracts.HsgeOmegaWeights{
		ConfigVersion:          "hsge-omega-v2.0",
		TargetMetro:            targetMetro,
		WeightSemantic:         0.28,
		WeightAffective:        0.16,
		WeightSpatialGravity:   0.14,
		WeightOrbitAffinity:    0.10,
		WeightTriadicClosure:   0.14,
		WeightRoleEntropy:      0.18,
		SilenceHazardThreshold: 0.70,
		BasePodTtlSeconds:      2700,
		QuorumExtensionSeconds: 900,
	}
}

func NewMonolithStreamingStore() *MonolithStreamingStore {
	s := &MonolithStreamingStore{
		metroWeights: make(map[string]contracts.HsgeOmegaWeights),
	}
	for i := 0; i < monolithShards; i++ {
		s.shards[i].dirty = make(map[string]struct{}, 32)
	}
	return s
}

func cuckooHashPair(key string) (uint32, uint32) {
	h1 := fnv.New32a()
	_, _ = h1.Write([]byte(key))
	sum1 := h1.Sum32()

	// Independent secondary multiplicative fingerprint ( guaranteed non-zero odd stride )
	sum2 := ((sum1 ^ 0x85ebca6b) * 0xc2b2ae35) ^ (sum1 >> 15)
	if sum2 == 0 {
		sum2 = 0x27d4eb2d
	}
	return sum1, sum2
}

func cuckooBucketPair(key string) (uint32, uint32) {
	h1, h2 := cuckooHashPair(key)
	b1 := h1 & (cuckooBucketsPerShard - 1)
	fp := (h2 | 1) & (cuckooBucketsPerShard - 1)
	b2 := (b1 ^ fp) & (cuckooBucketsPerShard - 1)
	if b2 == b1 {
		b2 = (b1 + 1) & (cuckooBucketsPerShard - 1)
	}
	return b1, b2
}

func (s *MonolithStreamingStore) shardFor(userID string) *monolithShard {
	h1, _ := cuckooHashPair(userID)
	return &s.shards[h1%monolithShards]
}

func SanitizeAndNormalizeWeights(w contracts.HsgeOmegaWeights) contracts.HsgeOmegaWeights {
	cleanFloat := func(v, def float64) float64 {
		if math.IsNaN(v) || math.IsInf(v, 0) || v < 0 {
			return def
		}
		if v > 1.0 {
			return 1.0
		}
		return v
	}
	w.WeightSemantic = cleanFloat(w.WeightSemantic, 0.28)
	w.WeightAffective = cleanFloat(w.WeightAffective, 0.16)
	w.WeightSpatialGravity = cleanFloat(w.WeightSpatialGravity, 0.14)
	w.WeightOrbitAffinity = cleanFloat(w.WeightOrbitAffinity, 0.10)
	w.WeightTriadicClosure = cleanFloat(w.WeightTriadicClosure, 0.14)
	w.WeightRoleEntropy = cleanFloat(w.WeightRoleEntropy, 0.18)

	sum := w.WeightSemantic + w.WeightAffective + w.WeightSpatialGravity +
		w.WeightOrbitAffinity + w.WeightTriadicClosure + w.WeightRoleEntropy
	if sum <= 1e-6 {
		return DefaultHsgeOmegaWeights(w.TargetMetro)
	}
	w.WeightSemantic = round4(w.WeightSemantic / sum)
	w.WeightAffective = round4(w.WeightAffective / sum)
	w.WeightSpatialGravity = round4(w.WeightSpatialGravity / sum)
	w.WeightOrbitAffinity = round4(w.WeightOrbitAffinity / sum)
	w.WeightTriadicClosure = round4(w.WeightTriadicClosure / sum)
	w.WeightRoleEntropy = round4(1.0 - (w.WeightSemantic + w.WeightAffective + w.WeightSpatialGravity + w.WeightOrbitAffinity + w.WeightTriadicClosure))
	if w.WeightRoleEntropy < 0 {
		w.WeightRoleEntropy = 0
	}

	if math.IsNaN(w.SilenceHazardThreshold) || w.SilenceHazardThreshold < 0.40 || w.SilenceHazardThreshold > 0.92 {
		w.SilenceHazardThreshold = 0.70
	}
	if w.BasePodTtlSeconds < 300 || w.BasePodTtlSeconds > 7200 {
		w.BasePodTtlSeconds = 2700
	}
	if w.QuorumExtensionSeconds < 300 || w.QuorumExtensionSeconds > 1800 {
		w.QuorumExtensionSeconds = 900
	}
	if w.TargetMetro == "" {
		w.TargetMetro = "global"
	}
	if w.ConfigVersion == "" {
		w.ConfigVersion = "hsge-omega-sanitized"
	}
	return w
}

func cloneUserFeatures(f UserRealtimeFeatures) UserRealtimeFeatures {
	out := f
	if f.OrbitPeers != nil {
		out.OrbitPeers = make(map[string]contracts.OrbitTier, len(f.OrbitPeers))
		for k, v := range f.OrbitPeers {
			out.OrbitPeers[k] = v
		}
	}
	if f.CosmicGlitchPeers != nil {
		out.CosmicGlitchPeers = make(map[string]bool, len(f.CosmicGlitchPeers))
		for k, v := range f.CosmicGlitchPeers {
			out.CosmicGlitchPeers[k] = v
		}
	}
	if f.StateTensor.SemanticEmbedding != nil {
		emb := make([]float64, len(f.StateTensor.SemanticEmbedding))
		copy(emb, f.StateTensor.SemanticEmbedding)
		out.StateTensor.SemanticEmbedding = emb
	}
	if f.StateTensor.Affective != nil {
		aff := *f.StateTensor.Affective
		out.StateTensor.Affective = &aff
	}
	if f.StateTensor.Prosody != nil {
		pros := *f.StateTensor.Prosody
		out.StateTensor.Prosody = &pros
	}
	return out
}

func (s *MonolithStreamingStore) UpsertUserFeatures(feat UserRealtimeFeatures, nowUnixMs int64) {
	if feat.UserID == "" {
		return
	}
	feat = cloneUserFeatures(feat)
	if feat.TrustAura <= 0 && feat.PodsParticipated == 0 {
		feat.TrustAura = 65.0
	}
	if feat.RecentAirtimeShare <= 0 {
		feat.RecentAirtimeShare = 0.20
	}
	feat.UpdatedAtUnixMs = nowUnixMs

	sh := s.shardFor(feat.UserID)
	b1, b2 := cuckooBucketPair(feat.UserID)

	sh.mu.Lock()
	defer sh.mu.Unlock()

	sh.cms.increment(feat.UserID)

	// 1. In-place update if user already resides in either Cuckoo bucket (strict O(1))
	for i := 0; i < cuckooSlotsPerBucket; i++ {
		if sh.buckets[b1].slots[i].occupied && sh.buckets[b1].slots[i].feat.UserID == feat.UserID {
			sh.buckets[b1].slots[i].feat = feat
			sh.dirty[feat.UserID] = struct{}{}
			return
		}
		if sh.buckets[b2].slots[i].occupied && sh.buckets[b2].slots[i].feat.UserID == feat.UserID {
			sh.buckets[b2].slots[i].feat = feat
			sh.dirty[feat.UserID] = struct{}{}
			return
		}
	}

	// 2. Insert into free slot in primary or secondary Cuckoo bucket
	for i := 0; i < cuckooSlotsPerBucket; i++ {
		if !sh.buckets[b1].slots[i].occupied {
			sh.buckets[b1].slots[i] = cuckooSlot{occupied: true, feat: feat}
			sh.count++
			sh.dirty[feat.UserID] = struct{}{}
			return
		}
	}
	for i := 0; i < cuckooSlotsPerBucket; i++ {
		if !sh.buckets[b2].slots[i].occupied {
			sh.buckets[b2].slots[i] = cuckooSlot{occupied: true, feat: feat}
			sh.count++
			sh.dirty[feat.UserID] = struct{}{}
			return
		}
	}

	// 3. Bounded Cuckoo displacement chain across alternate buckets
	curFeat := feat
	curBucket := b1
	for kick := 0; kick < maxCuckooKicks; kick++ {
		slotIdx := kick % cuckooSlotsPerBucket
		displaced := sh.buckets[curBucket].slots[slotIdx].feat
		sh.buckets[curBucket].slots[slotIdx].feat = curFeat

		alt1, alt2 := cuckooBucketPair(displaced.UserID)
		nextBucket := alt1
		if curBucket == alt1 {
			nextBucket = alt2
		}
		placed := false
		for i := 0; i < cuckooSlotsPerBucket; i++ {
			if !sh.buckets[nextBucket].slots[i].occupied {
				sh.buckets[nextBucket].slots[i] = cuckooSlot{occupied: true, feat: displaced}
				sh.count++
				placed = true
				break
			}
		}
		if placed {
			sh.dirty[feat.UserID] = struct{}{}
			return
		}
		curFeat = displaced
		curBucket = nextBucket
	}

	// 4. Both Cuckoo chains saturated: TinyLFU + Recency victim selection in curBucket
	// Compare `curFeat`'s OWN TinyLFU frequency & age (not the initial inserter's!) so displaced
	// high-frequency pod leaders are never dropped during a kick chain.
	lowestScore := math.MaxFloat64
	victimSlot := 0
	for i := 0; i < cuckooSlotsPerBucket; i++ {
		occupant := sh.buckets[curBucket].slots[i].feat
		freq := float64(sh.cms.estimate(occupant.UserID))
		ageSec := math.Max(0, float64(nowUnixMs-occupant.UpdatedAtUnixMs)/1000.0)
		keepScore := freq*10.0 - ageSec*0.05
		if keepScore < lowestScore {
			lowestScore = keepScore
			victimSlot = i
		}
	}
	displacedFreq := float64(sh.cms.estimate(curFeat.UserID))
	displacedAgeSec := math.Max(0, float64(nowUnixMs-curFeat.UpdatedAtUnixMs)/1000.0)
	displacedScore := displacedFreq*10.0 - displacedAgeSec*0.05 + 5.0
	sh.dirty[feat.UserID] = struct{}{}
	if displacedScore >= lowestScore {
		evictedID := sh.buckets[curBucket].slots[victimSlot].feat.UserID
		delete(sh.dirty, evictedID)
		sh.buckets[curBucket].slots[victimSlot] = cuckooSlot{occupied: true, feat: curFeat}
	} else {
		delete(sh.dirty, curFeat.UserID)
	}
}

func (s *MonolithStreamingStore) GetUserFeatures(userID string) (UserRealtimeFeatures, bool) {
	if userID == "" {
		return UserRealtimeFeatures{}, false
	}
	sh := s.shardFor(userID)
	b1, b2 := cuckooBucketPair(userID)

	sh.mu.RLock()
	defer sh.mu.RUnlock()
	for i := 0; i < cuckooSlotsPerBucket; i++ {
		if sh.buckets[b1].slots[i].occupied && sh.buckets[b1].slots[i].feat.UserID == userID {
			return cloneUserFeatures(sh.buckets[b1].slots[i].feat), true
		}
		if sh.buckets[b2].slots[i].occupied && sh.buckets[b2].slots[i].feat.UserID == userID {
			return cloneUserFeatures(sh.buckets[b2].slots[i].feat), true
		}
	}
	return UserRealtimeFeatures{}, false
}

func (s *MonolithStreamingStore) RecordUserInteractionTouch(userID string) {
	if userID == "" {
		return
	}
	sh := s.shardFor(userID)
	sh.mu.Lock()
	sh.cms.increment(userID)
	sh.mu.Unlock()
}

func (s *MonolithStreamingStore) UpdateMetroWeights(w contracts.HsgeOmegaWeights) {
	sanitized := SanitizeAndNormalizeWeights(w)
	s.weightsMu.Lock()
	if len(s.metroWeights) >= 512 {
		for k := range s.metroWeights {
			if k != "global" {
				delete(s.metroWeights, k)
				break
			}
		}
	}
	s.metroWeights[sanitized.TargetMetro] = sanitized
	s.weightsMu.Unlock()
}

func (s *MonolithStreamingStore) GetMetroWeights(metro string) contracts.HsgeOmegaWeights {
	s.weightsMu.RLock()
	w, ok := s.metroWeights[metro]
	if !ok {
		w, ok = s.metroWeights["global"]
	}
	s.weightsMu.RUnlock()
	if !ok {
		return DefaultHsgeOmegaWeights(metro)
	}
	return w
}

// Flush10sDeltaIfDue publishes accumulated 10-second streaming parameter deltas to NATS JetStream.
func (s *MonolithStreamingStore) Flush10sDeltaIfDue(nats *cache.NatsMeshBridge, nowUnixMs int64) int {
	s.weightsMu.Lock()
	if nowUnixMs-s.lastFlushUnix < 10_000 {
		s.weightsMu.Unlock()
		return 0
	}
	s.lastFlushUnix = nowUnixMs
	s.weightsMu.Unlock()

	flushed := 0
	var dirtyIDs []string
	for i := 0; i < monolithShards; i++ {
		sh := &s.shards[i]
		sh.mu.Lock()
		for uid := range sh.dirty {
			dirtyIDs = append(dirtyIDs, uid)
			delete(sh.dirty, uid)
			flushed++
		}
		sh.mu.Unlock()
	}

	if flushed > 0 && nats != nil {
		nats.Publish("flare.hsge.monolith.delta", "monolith_10s_sync", map[string]any{
			"updatedUserCount": flushed,
			"sampleUserIds":    dirtyIDs[:minInt(len(dirtyIDs), 16)],
			"syncedAtUnixMs":   nowUnixMs,
		}, nowUnixMs)
	}
	return flushed
}

func (s *MonolithStreamingStore) PurgeUser(userID string) {
	if userID == "" {
		return
	}
	sh := s.shardFor(userID)
	b1, b2 := cuckooBucketPair(userID)

	sh.mu.Lock()
	for i := 0; i < cuckooSlotsPerBucket; i++ {
		if sh.buckets[b1].slots[i].occupied && sh.buckets[b1].slots[i].feat.UserID == userID {
			sh.buckets[b1].slots[i] = cuckooSlot{}
			sh.count--
		}
		if sh.buckets[b2].slots[i].occupied && sh.buckets[b2].slots[i].feat.UserID == userID {
			sh.buckets[b2].slots[i] = cuckooSlot{}
			sh.count--
		}
	}
	delete(sh.dirty, userID)
	sh.mu.Unlock()
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}
