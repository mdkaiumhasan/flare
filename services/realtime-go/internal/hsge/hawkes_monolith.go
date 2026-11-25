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

type hawkesKernelParam struct {
	alpha   float64
	betaSec float64
}

var kernelByEvent = map[ExcitationEventType]hawkesKernelParam{
	EventFlareEmitted:   {alpha: 0.28, betaSec: 1.0 / 1800.0}, // 30m half-decay scale
	EventPodQuorumLock:  {alpha: 0.36, betaSec: 1.0 / 3600.0}, // 60m afterglow
	EventMutualResonate: {alpha: 0.32, betaSec: 1.0 / 5400.0}, // 90m social warmth
	EventOpenDoorArmed:  {alpha: 0.42, betaSec: 1.0 / 2700.0}, // 45m high IRL intent
	EventShowdownVoted:  {alpha: 0.24, betaSec: 1.0 / 1200.0}, // 20m post-9:09 spike
}

type hawkesEvent struct {
	kind   ExcitationEventType
	unixMs int64
}

const (
	maxEventsPerUser     = 24
	maxHawkesTrackedUsers = 25000
	maxUsersPerMonoShard = 2048
)

// HawkesReceptivityPredictor (HSGE-OMEGA Core 1):
// Multivariate self-exciting point process predicting spontaneous collision receptivity
// without notification spam.
type HawkesReceptivityPredictor struct {
	mu           sync.RWMutex
	history      map[string][]hawkesEvent
	lastNudgedMs map[string]int64
}

func NewHawkesReceptivityPredictor() *HawkesReceptivityPredictor {
	return &HawkesReceptivityPredictor{
		history:      make(map[string][]hawkesEvent),
		lastNudgedMs: make(map[string]int64),
	}
}

func CircadianBaseline(localHour24 int) float64 {
	h := ((localHour24 % 24) + 24) % 24
	switch {
	case h >= 20 || h <= 1:
		return 0.38 // Prime evening / late-night synchronicity window
	case h >= 17 && h < 20:
		return 0.28 // Post-work / post-lecture transition
	case h >= 11 && h < 17:
		return 0.18 // Daytime coffee / campus study breaks
	case h >= 2 && h <= 5:
		return 0.14 // Quiet late-night owl window
	default:
		return 0.12
	}
}

func (p *HawkesReceptivityPredictor) RecordEvent(userID string, kind ExcitationEventType, nowUnixMs int64) {
	if userID == "" {
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()

	if _, exists := p.history[userID]; !exists && len(p.history) >= maxHawkesTrackedUsers {
		for k := range p.history {
			delete(p.history, k)
			delete(p.lastNudgedMs, k)
			break
		}
	}

	cutoff := nowUnixMs - 6*3600*1000
	cur := p.history[userID]
	kept := cur[:0]
	for _, ev := range cur {
		if ev.unixMs >= cutoff {
			kept = append(kept, ev)
		}
	}
	if len(kept) >= maxEventsPerUser {
		kept = kept[len(kept)-maxEventsPerUser+1:]
	}
	kept = append(kept, hawkesEvent{kind: kind, unixMs: nowUnixMs})
	p.history[userID] = kept
}

// PredictIntensity computes bounded receptivity intensity lambda_u(t) in [0, 1].
func (p *HawkesReceptivityPredictor) PredictIntensity(userID string, localHour24 int, nowUnixMs int64) float64 {
	base := CircadianBaseline(localHour24)
	p.mu.RLock()
	events := p.history[userID]
	p.mu.RUnlock()

	excitation := 0.0
	for _, ev := range events {
		dtSec := float64(nowUnixMs-ev.unixMs) / 1000.0
		if dtSec < 0 {
			continue
		}
		k, ok := kernelByEvent[ev.kind]
		if !ok {
			k = hawkesKernelParam{alpha: 0.20, betaSec: 1.0 / 1800.0}
		}
		excitation += k.alpha * math.Exp(-k.betaSec*dtSec)
	}
	// Smooth saturating link 1 - exp(-lambda_raw) keeps intensity strictly in [0, 1)
	raw := base + excitation
	return math.Round((1.0-math.Exp(-raw))*10000.0) / 10000.0
}

// ShouldTriggerAmbientPulse returns true only when receptivity >= 0.58 and 2h anti-spam cooldown has elapsed.
func (p *HawkesReceptivityPredictor) ShouldTriggerAmbientPulse(userID string, localHour24 int, nowUnixMs int64) (bool, float64) {
	intensity := p.PredictIntensity(userID, localHour24, nowUnixMs)
	if intensity < 0.58 {
		return false, intensity
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	last := p.lastNudgedMs[userID]
	if nowUnixMs-last < 2*3600*1000 {
		return false, intensity
	}
	p.lastNudgedMs[userID] = nowUnixMs
	return true, intensity
}

func (p *HawkesReceptivityPredictor) PurgeUser(userID string) {
	p.mu.Lock()
	delete(p.history, userID)
	delete(p.lastNudgedMs, userID)
	p.mu.Unlock()
}

// UserRealtimeFeatures represents a user's live Cuckoo-sharded parameter vector in Core 9 Monolith.
type UserRealtimeFeatures struct {
	UserID             string
	DisplayName        string
	TrustAura          float64
	PodsParticipated   int
	ResonatesCast      int
	RecentAirtimeShare float64 // [0, 1] historical speaking share for Gini balance
	OrbitPeers         map[string]contracts.OrbitTier
	StateTensor        contracts.HumanStateTensor
	UpdatedAtUnixMs    int64
}

func (f UserRealtimeFeatures) ScarcityWeight() float64 {
	return corecrypto.ComputeScarcityResonateWeight(f.PodsParticipated, f.ResonatesCast)
}

const monolithShards = 64

type monolithShard struct {
	mu    sync.RWMutex
	users map[string]UserRealtimeFeatures
	dirty map[string]struct{}
}

// MonolithStreamingStore (HSGE-OMEGA Core 9):
// 64-shard streaming feature store with 10-second NATS delta commits.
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
		ConfigVersion:          "hsge-omega-v1.0",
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
		s.shards[i] = monolithShard{
			users: make(map[string]UserRealtimeFeatures, 64),
			dirty: make(map[string]struct{}, 16),
		}
	}
	return s
}

func (s *MonolithStreamingStore) shardFor(userID string) *monolithShard {
	h := fnv.New32a()
	_, _ = h.Write([]byte(userID))
	return &s.shards[h.Sum32()%monolithShards]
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
		def := DefaultHsgeOmegaWeights(w.TargetMetro)
		return def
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

func (s *MonolithStreamingStore) UpsertUserFeatures(feat UserRealtimeFeatures, nowUnixMs int64) {
	if feat.UserID == "" {
		return
	}
	if feat.TrustAura <= 0 && feat.PodsParticipated == 0 {
		feat.TrustAura = 65.0
	}
	if feat.RecentAirtimeShare <= 0 {
		feat.RecentAirtimeShare = 0.20
	}
	feat.UpdatedAtUnixMs = nowUnixMs

	sh := s.shardFor(feat.UserID)
	sh.mu.Lock()
	if _, exists := sh.users[feat.UserID]; !exists && len(sh.users) >= maxUsersPerMonoShard {
		for k := range sh.users {
			delete(sh.users, k)
			delete(sh.dirty, k)
			break
		}
	}
	sh.users[feat.UserID] = feat
	sh.dirty[feat.UserID] = struct{}{}
	sh.mu.Unlock()
}

func (s *MonolithStreamingStore) GetUserFeatures(userID string) (UserRealtimeFeatures, bool) {
	sh := s.shardFor(userID)
	sh.mu.RLock()
	f, ok := sh.users[userID]
	sh.mu.RUnlock()
	return f, ok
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
	sh := s.shardFor(userID)
	sh.mu.Lock()
	delete(sh.users, userID)
	delete(sh.dirty, userID)
	sh.mu.Unlock()
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}
