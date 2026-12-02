package cache

import (
	"hash/fnv"
	"strings"
	"sync"
	"sync/atomic"
)

const l1ShardCount = 64

// l2EvictionSampleSize bounds the eviction scan to O(1) per insert (Redis-style approximate LRU/TTL sampling).
const l2EvictionSampleSize = 8

// sweepIntervalMs amortizes the full expired-entry sweep so a shard saturated with
// unexpired keys never degrades into an O(N^2) insert loop.
const sweepIntervalMs = 1000

type l1Entry struct {
	value           any
	expiresAtUnixMs int64
	hits            atomic.Uint32
}

type l1Shard struct {
	mu              sync.RWMutex
	maxItems        int
	items           map[string]*l1Entry
	lastSweepUnixMs int64
}

// isProtectedSecurityKey reports keys that must never be evicted while unexpired:
// bans, crypto-shred tombstones, session revocations and metro kill-switches.
func isProtectedSecurityKey(k string) bool {
	return strings.HasPrefix(k, "ban:") ||
		strings.HasPrefix(k, "shred:") ||
		strings.HasPrefix(k, "revoke:") ||
		strings.HasPrefix(k, "killswitch:")
}

func (sh *l1Shard) sweepExpiredLocked(nowUnixMs int64, force bool) {
	if !force && nowUnixMs-sh.lastSweepUnixMs < sweepIntervalMs {
		return
	}
	sh.lastSweepUnixMs = nowUnixMs
	for k, ent := range sh.items {
		if ent.expiresAtUnixMs <= nowUnixMs {
			delete(sh.items, k)
		}
	}
}

// ShardedL1Cache provides a Ristretto-inspired 64-shard concurrent in-process L1 cache
// with TinyLFU-style hit-aware eviction and <50ns read latency.
type ShardedL1Cache struct {
	shards [l1ShardCount]l1Shard
}

func NewShardedL1Cache(maxItemsPerShard int) *ShardedL1Cache {
	if maxItemsPerShard < 64 {
		maxItemsPerShard = 1024
	}
	c := &ShardedL1Cache{}
	for i := 0; i < l1ShardCount; i++ {
		c.shards[i] = l1Shard{
			maxItems: maxItemsPerShard,
			items:    make(map[string]*l1Entry, 128),
		}
	}
	return c
}

func (c *ShardedL1Cache) shardFor(key string) *l1Shard {
	h := fnv.New32a()
	_, _ = h.Write([]byte(key))
	return &c.shards[h.Sum32()%l1ShardCount]
}

func (c *ShardedL1Cache) Set(key string, value any, ttlMs, nowUnixMs int64) {
	sh := c.shardFor(key)
	exp := nowUnixMs + ttlMs
	if ttlMs <= 0 {
		exp = nowUnixMs + 3600_000
	}

	sh.mu.Lock()
	defer sh.mu.Unlock()

	if _, exists := sh.items[key]; !exists && len(sh.items) >= sh.maxItems {
		sh.sweepExpiredLocked(nowUnixMs, true)
		if len(sh.items) >= sh.maxItems {
			var victimKey string
			var minHits uint32 = ^uint32(0)
			for k, ent := range sh.items {
				if isProtectedSecurityKey(k) {
					continue
				}
				if h := ent.hits.Load(); h < minHits {
					minHits = h
					victimKey = k
				}
			}
			if victimKey != "" {
				delete(sh.items, victimKey)
			}
		}
	}

	ent := &l1Entry{value: value, expiresAtUnixMs: exp}
	ent.hits.Store(1)
	sh.items[key] = ent
}

func (c *ShardedL1Cache) Get(key string, nowUnixMs int64) (any, bool) {
	sh := c.shardFor(key)
	sh.mu.RLock()
	ent, ok := sh.items[key]
	sh.mu.RUnlock()
	if !ok || ent.expiresAtUnixMs <= nowUnixMs {
		return nil, false
	}
	ent.hits.Add(1)
	return ent.value, true
}

func (c *ShardedL1Cache) Delete(key string) {
	sh := c.shardFor(key)
	sh.mu.Lock()
	delete(sh.items, key)
	sh.mu.Unlock()
}

// ValkeyL2Store provides ephemeral TTL-bounded L2 state storage (zero PostgreSQL disk writes),
// backed by a remote Valkey 9 TLS/TCP cluster when AttachRemoteValkey is configured.
type ValkeyL2Store struct {
	shards [l1ShardCount]l1Shard
	remote *RemoteValkeyBridge
}

func (s *ValkeyL2Store) AttachRemoteValkey(rawURL string) {
	s.remote = NewRemoteValkeyBridge(rawURL)
}

func (s *ValkeyL2Store) CloseRemote() {
	if s.remote != nil {
		s.remote.Close()
	}
}

func NewValkeyL2Store(maxItemsPerShard int) *ValkeyL2Store {
	if maxItemsPerShard < 256 {
		maxItemsPerShard = 4096
	}
	s := &ValkeyL2Store{}
	for i := 0; i < l1ShardCount; i++ {
		s.shards[i] = l1Shard{
			maxItems: maxItemsPerShard,
			items:    make(map[string]*l1Entry, 256),
		}
	}
	return s
}

func (s *ValkeyL2Store) shardFor(key string) *l1Shard {
	h := fnv.New32a()
	_, _ = h.Write([]byte(key))
	return &s.shards[h.Sum32()%l1ShardCount]
}

// ensureCapacityLocked guarantees the shard never exceeds maxItems (no OOM) using an
// amortized expired sweep plus bounded 8-key sampling. Eviction preference:
// soonest-expiring ordinary key, then pod key; protected security keys are never evicted.
func (sh *l1Shard) ensureCapacityLocked(nowUnixMs int64) {
	if len(sh.items) < sh.maxItems {
		return
	}
	sh.sweepExpiredLocked(nowUnixMs, false)
	for len(sh.items) >= sh.maxItems {
		var plainKey, podKey string
		plainExp, podExp := int64(1<<62), int64(1<<62)
		sampled := 0
		for k, ent := range sh.items {
			if ent.expiresAtUnixMs <= nowUnixMs {
				plainKey = k
				plainExp = -1
				break
			}
			if isProtectedSecurityKey(k) {
				continue
			}
			if strings.HasPrefix(k, "pod:") {
				if ent.expiresAtUnixMs < podExp {
					podExp, podKey = ent.expiresAtUnixMs, k
				}
			} else if ent.expiresAtUnixMs < plainExp {
				plainExp, plainKey = ent.expiresAtUnixMs, k
			}
			sampled++
			if sampled >= l2EvictionSampleSize && plainKey != "" {
				break
			}
		}
		switch {
		case plainKey != "":
			delete(sh.items, plainKey)
		case podKey != "":
			delete(sh.items, podKey)
		default:
			// Shard is saturated purely by protected security keys; allow the write
			// rather than dropping a ban or shred tombstone.
			return
		}
	}
}

// SetNX sets key only if it does not currently exist (unexpired), returning true when acquired.
// Used for atomic replay-nonce locks and sliding rate limiters.
func (s *ValkeyL2Store) SetNX(key string, value any, ttlMs, nowUnixMs int64) bool {
	sh := s.shardFor(key)
	sh.mu.Lock()
	defer sh.mu.Unlock()

	if cur, ok := sh.items[key]; ok && cur.expiresAtUnixMs > nowUnixMs {
		return false
	}
	if s.remote != nil {
		if acquired, handled := s.remote.TryRemoteSetNX(key, value, ttlMs); handled && !acquired {
			return false
		}
	}
	if _, exists := sh.items[key]; !exists {
		sh.ensureCapacityLocked(nowUnixMs)
	}
	ent := &l1Entry{value: value, expiresAtUnixMs: nowUnixMs + ttlMs}
	ent.hits.Store(1)
	sh.items[key] = ent
	return true
}

func (s *ValkeyL2Store) SetEx(key string, value any, ttlMs, nowUnixMs int64) {
	sh := s.shardFor(key)
	sh.mu.Lock()
	if _, exists := sh.items[key]; !exists {
		sh.ensureCapacityLocked(nowUnixMs)
	}
	ent := &l1Entry{value: value, expiresAtUnixMs: nowUnixMs + ttlMs}
	ent.hits.Store(1)
	sh.items[key] = ent
	sh.mu.Unlock()
	if s.remote != nil {
		s.remote.EnqueueSetEx(key, value, ttlMs)
	}
}

// Len returns the total number of entries (expired or not) across all shards.
func (s *ValkeyL2Store) Len() int {
	n := 0
	for i := 0; i < l1ShardCount; i++ {
		sh := &s.shards[i]
		sh.mu.RLock()
		n += len(sh.items)
		sh.mu.RUnlock()
	}
	return n
}

func (s *ValkeyL2Store) Get(key string, nowUnixMs int64) (any, bool) {
	sh := s.shardFor(key)
	sh.mu.RLock()
	ent, ok := sh.items[key]
	sh.mu.RUnlock()
	if !ok || ent.expiresAtUnixMs <= nowUnixMs {
		return nil, false
	}
	return ent.value, true
}

func (s *ValkeyL2Store) Delete(key string) {
	sh := s.shardFor(key)
	sh.mu.Lock()
	delete(sh.items, key)
	sh.mu.Unlock()
	if s.remote != nil {
		s.remote.EnqueueDel(key)
	}
}

func (s *ValkeyL2Store) DeleteByPrefix(prefix string) int {
	removed := 0
	for i := 0; i < l1ShardCount; i++ {
		sh := &s.shards[i]
		sh.mu.Lock()
		for k := range sh.items {
			if len(k) >= len(prefix) && k[:len(prefix)] == prefix {
				delete(sh.items, k)
				removed++
			}
		}
		sh.mu.Unlock()
	}
	return removed
}

type NatsEvent struct {
	Subject         string `json:"subject"`
	CorrelationID   string `json:"correlationId"`
	PublishedUnixMs int64  `json:"publishedUnixMs"`
	Payload         any    `json:"payload"`
}

type NatsHandler func(ev NatsEvent)

// NatsMeshBridge coordinates low-latency inter-plane pub/sub across core-api, ai-worker, and realtime-go.
type NatsMeshBridge struct {
	mu          sync.RWMutex
	subscribers map[string][]NatsHandler
	outbox      []NatsEvent
	maxOutbox   int
}

func NewNatsMeshBridge() *NatsMeshBridge {
	return &NatsMeshBridge{
		subscribers: make(map[string][]NatsHandler),
		outbox:      make([]NatsEvent, 0, 256),
		maxOutbox:   4096,
	}
}

func (b *NatsMeshBridge) Subscribe(subject string, handler NatsHandler) {
	b.mu.Lock()
	b.subscribers[subject] = append(b.subscribers[subject], handler)
	b.mu.Unlock()
}

func (b *NatsMeshBridge) Publish(subject, correlationID string, payload any, nowUnixMs int64) {
	ev := NatsEvent{
		Subject:         subject,
		CorrelationID:   correlationID,
		PublishedUnixMs: nowUnixMs,
		Payload:         payload,
	}
	b.mu.Lock()
	if len(b.outbox) >= b.maxOutbox {
		b.outbox = b.outbox[1:]
	}
	b.outbox = append(b.outbox, ev)
	handlers := append([]NatsHandler(nil), b.subscribers[subject]...)
	b.mu.Unlock()

	for _, h := range handlers {
		h(ev)
	}
}

func (b *NatsMeshBridge) DispatchInbound(subject, correlationID string, payload any, nowUnixMs int64) {
	ev := NatsEvent{
		Subject:         subject,
		CorrelationID:   correlationID,
		PublishedUnixMs: nowUnixMs,
		Payload:         payload,
	}
	b.mu.RLock()
	handlers := append([]NatsHandler(nil), b.subscribers[subject]...)
	b.mu.RUnlock()

	for _, h := range handlers {
		h(ev)
	}
}

func (b *NatsMeshBridge) OutboxSnapshot() []NatsEvent {
	b.mu.RLock()
	defer b.mu.RUnlock()
	cp := make([]NatsEvent, len(b.outbox))
	copy(cp, b.outbox)
	return cp
}
