package ws

import (
	"hash/fnv"
	"sync"
	"sync/atomic"

	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/telemetry"
)

const hubShardCount = 64

type ClientSession struct {
	ConnID          string
	UserID          string
	SessionID       string
	DeviceEnclaveID string
	CampusDomain    string
	SubscribedCell  string
	OutboundFrames  chan []byte
	done            chan struct{}
	closed          atomic.Bool
	closeOnce       sync.Once
	onCloseHook     func()
}

func NewClientSession(connID, userID, sessionID, enclaveID, campusDomain, cellID string, sendBuf int, onClose func()) *ClientSession {
	if sendBuf < 128 {
		sendBuf = 128
	}
	return &ClientSession{
		ConnID:          connID,
		UserID:          userID,
		SessionID:       sessionID,
		DeviceEnclaveID: enclaveID,
		CampusDomain:    campusDomain,
		SubscribedCell:  cellID,
		OutboundFrames:  make(chan []byte, sendBuf),
		done:            make(chan struct{}),
		onCloseHook:     onClose,
	}
}

func (c *ClientSession) Done() <-chan struct{} {
	return c.done
}

func (c *ClientSession) TryEnqueuePreEncoded(preEncodedFrame []byte) bool {
	if c.closed.Load() {
		return false
	}
	select {
	case <-c.done:
		return false
	case c.OutboundFrames <- preEncodedFrame:
		return true
	default:
		return false
	}
}

func (c *ClientSession) Close() {
	c.closeOnce.Do(func() {
		c.closed.Store(true)
		close(c.done)
		if c.onCloseHook != nil {
			c.onCloseHook()
		}
	})
}

func (c *ClientSession) IsClosed() bool {
	return c.closed.Load()
}

type hubShard struct {
	mu          sync.RWMutex
	byConnID    map[string]*ClientSession
	byCell      map[string]map[string]*ClientSession
	byUserID    map[string]map[string]*ClientSession
	byEnclaveID map[string]map[string]*ClientSession
}

// ShardedHub manages 100k+ concurrent WebSocket sessions across 64 lock-isolated shards.
// Pre-encoded frames are fanned out with zero per-subscriber heap allocations and
// non-blocking backpressure protection.
type ShardedHub struct {
	shards         [hubShardCount]hubShard
	maxConnections int64
	metrics        *telemetry.MetricsRegistry
}

func NewShardedHub(maxConnections int, metrics *telemetry.MetricsRegistry) *ShardedHub {
	if maxConnections <= 0 {
		maxConnections = 100000
	}
	h := &ShardedHub{
		maxConnections: int64(maxConnections),
		metrics:        metrics,
	}
	for i := 0; i < hubShardCount; i++ {
		h.shards[i] = hubShard{
			byConnID:    make(map[string]*ClientSession),
			byCell:      make(map[string]map[string]*ClientSession),
			byUserID:    make(map[string]map[string]*ClientSession),
			byEnclaveID: make(map[string]map[string]*ClientSession),
		}
	}
	return h
}

func (h *ShardedHub) shardIndex(connID string) int {
	hasher := fnv.New32a()
	_, _ = hasher.Write([]byte(connID))
	return int(hasher.Sum32() % hubShardCount)
}

func (h *ShardedHub) Register(client *ClientSession) bool {
	// Atomic CAS slot reservation so N concurrent upgrades can never overshoot maxConnections
	for {
		cur := h.metrics.ActiveWsConnections.Load()
		if cur >= h.maxConnections {
			return false
		}
		if h.metrics.ActiveWsConnections.CompareAndSwap(cur, cur+1) {
			break
		}
	}
	sh := &h.shards[h.shardIndex(client.ConnID)]
	sh.mu.Lock()
	if _, exists := sh.byConnID[client.ConnID]; exists {
		sh.mu.Unlock()
		h.metrics.ActiveWsConnections.Add(-1)
		return true
	}
	sh.byConnID[client.ConnID] = client

	if client.SubscribedCell != "" {
		cellSet := sh.byCell[client.SubscribedCell]
		if cellSet == nil {
			cellSet = make(map[string]*ClientSession)
			sh.byCell[client.SubscribedCell] = cellSet
		}
		cellSet[client.ConnID] = client
	}

	if client.UserID != "" {
		uSet := sh.byUserID[client.UserID]
		if uSet == nil {
			uSet = make(map[string]*ClientSession)
			sh.byUserID[client.UserID] = uSet
		}
		uSet[client.ConnID] = client
	}

	if client.DeviceEnclaveID != "" {
		eSet := sh.byEnclaveID[client.DeviceEnclaveID]
		if eSet == nil {
			eSet = make(map[string]*ClientSession)
			sh.byEnclaveID[client.DeviceEnclaveID] = eSet
		}
		eSet[client.ConnID] = client
	}
	sh.mu.Unlock()

	h.metrics.TotalWsAccepted.Add(1)
	return true
}

func (h *ShardedHub) Unregister(connID string) {
	sh := &h.shards[h.shardIndex(connID)]
	sh.mu.Lock()
	client, exists := sh.byConnID[connID]
	if !exists {
		sh.mu.Unlock()
		return
	}
	delete(sh.byConnID, connID)
	if client.SubscribedCell != "" {
		if cellSet := sh.byCell[client.SubscribedCell]; cellSet != nil {
			delete(cellSet, connID)
			if len(cellSet) == 0 {
				delete(sh.byCell, client.SubscribedCell)
			}
		}
	}
	if client.UserID != "" {
		if uSet := sh.byUserID[client.UserID]; uSet != nil {
			delete(uSet, connID)
			if len(uSet) == 0 {
				delete(sh.byUserID, client.UserID)
			}
		}
	}
	if client.DeviceEnclaveID != "" {
		if eSet := sh.byEnclaveID[client.DeviceEnclaveID]; eSet != nil {
			delete(eSet, connID)
			if len(eSet) == 0 {
				delete(sh.byEnclaveID, client.DeviceEnclaveID)
			}
		}
	}
	sh.mu.Unlock()

	h.metrics.ActiveWsConnections.Add(-1)
	client.Close()
}

func (h *ShardedHub) UpdateSubscribedCell(connID, nextCellID string) {
	sh := &h.shards[h.shardIndex(connID)]
	sh.mu.Lock()
	defer sh.mu.Unlock()

	client, ok := sh.byConnID[connID]
	if !ok || client.SubscribedCell == nextCellID {
		return
	}
	if client.SubscribedCell != "" {
		if oldSet := sh.byCell[client.SubscribedCell]; oldSet != nil {
			delete(oldSet, connID)
			if len(oldSet) == 0 {
				delete(sh.byCell, client.SubscribedCell)
			}
		}
	}
	client.SubscribedCell = nextCellID
	if nextCellID != "" {
		newSet := sh.byCell[nextCellID]
		if newSet == nil {
			newSet = make(map[string]*ClientSession)
			sh.byCell[nextCellID] = newSet
		}
		newSet[connID] = client
	}
}

// BroadcastToCells pre-encodes the RFC 6455 frame ONCE and fans out the immutable slice
// across matching FH3 spatial cells with zero allocations per recipient.
func (h *ShardedHub) BroadcastToCells(cellIDs []string, opcode byte, payload []byte, requiredCampus string) int {
	if len(cellIDs) == 0 {
		return 0
	}
	preEncoded := EncodeServerFrame(opcode, payload)
	delivered := 0

	for i := 0; i < hubShardCount; i++ {
		sh := &h.shards[i]
		sh.mu.RLock()
		for _, cellID := range cellIDs {
			subs := sh.byCell[cellID]
			for _, client := range subs {
				if requiredCampus != "" && client.CampusDomain != requiredCampus {
					continue
				}
				if client.TryEnqueuePreEncoded(preEncoded) {
					delivered++
				} else {
					h.metrics.TotalWsBackpressure.Add(1)
				}
			}
		}
		sh.mu.RUnlock()
	}

	if delivered > 0 {
		h.metrics.TotalWsBroadcastFrames.Add(uint64(delivered))
	}
	return delivered
}

// SendToUsers pre-encodes the RFC 6455 frame ONCE and delivers it exclusively to the specified user IDs
// (used when HSGE-OMEGA forms a 4..7 member Collision Pod across any spatial ring).
func (h *ShardedHub) SendToUsers(userIDs []string, opcode byte, payload []byte) int {
	if len(userIDs) == 0 {
		return 0
	}
	preEncoded := EncodeServerFrame(opcode, payload)
	delivered := 0

	for i := 0; i < hubShardCount; i++ {
		sh := &h.shards[i]
		sh.mu.RLock()
		for _, uid := range userIDs {
			for _, client := range sh.byUserID[uid] {
				if client.TryEnqueuePreEncoded(preEncoded) {
					delivered++
				} else {
					h.metrics.TotalWsBackpressure.Add(1)
				}
			}
		}
		sh.mu.RUnlock()
	}

	if delivered > 0 {
		h.metrics.TotalWsBroadcastFrames.Add(uint64(delivered))
	}
	return delivered
}

// DisconnectByEnclave terminates all active WebSocket connections bound to a banned hardware enclave in 0ms.
func (h *ShardedHub) DisconnectByEnclave(enclaveID string) int {
	var targets []*ClientSession
	for i := 0; i < hubShardCount; i++ {
		sh := &h.shards[i]
		sh.mu.RLock()
		for _, c := range sh.byEnclaveID[enclaveID] {
			targets = append(targets, c)
		}
		sh.mu.RUnlock()
	}
	for _, c := range targets {
		h.Unregister(c.ConnID)
	}
	if len(targets) > 0 {
		h.metrics.EnclaveDisconnects.Add(uint64(len(targets)))
	}
	return len(targets)
}

// DisconnectBySessionIDs terminates active WebSockets bound to compromised/revoked auth session IDs in 0ms.
func (h *ShardedHub) DisconnectBySessionIDs(sessionIDs []string) int {
	if len(sessionIDs) == 0 {
		return 0
	}
	revoked := make(map[string]struct{}, len(sessionIDs))
	for _, sid := range sessionIDs {
		if sid != "" {
			revoked[sid] = struct{}{}
		}
	}
	var targets []*ClientSession
	for i := 0; i < hubShardCount; i++ {
		sh := &h.shards[i]
		sh.mu.RLock()
		for _, c := range sh.byConnID {
			if _, hit := revoked[c.SessionID]; hit {
				targets = append(targets, c)
			}
		}
		sh.mu.RUnlock()
	}
	for _, c := range targets {
		h.Unregister(c.ConnID)
	}
	return len(targets)
}

// DisconnectByUser terminates all active WebSocket connections for a crypto-shredded user in 0ms.
func (h *ShardedHub) DisconnectByUser(userID string) int {
	var targets []*ClientSession
	for i := 0; i < hubShardCount; i++ {
		sh := &h.shards[i]
		sh.mu.RLock()
		for _, c := range sh.byUserID[userID] {
			targets = append(targets, c)
		}
		sh.mu.RUnlock()
	}
	for _, c := range targets {
		h.Unregister(c.ConnID)
	}
	return len(targets)
}

// DisconnectWhere terminates every session matching the predicate (e.g. metro kill-switch scope).
func (h *ShardedHub) DisconnectWhere(match func(c *ClientSession) bool) int {
	var targets []*ClientSession
	for i := 0; i < hubShardCount; i++ {
		sh := &h.shards[i]
		sh.mu.RLock()
		for _, c := range sh.byConnID {
			if match(c) {
				targets = append(targets, c)
			}
		}
		sh.mu.RUnlock()
	}
	for _, c := range targets {
		h.Unregister(c.ConnID)
	}
	return len(targets)
}

// CloseAll gracefully terminates every session (SIGTERM drain).
func (h *ShardedHub) CloseAll() int {
	return h.DisconnectWhere(func(*ClientSession) bool { return true })
}
