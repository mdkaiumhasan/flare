package orbit

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"sync"

	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/cache"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/contracts"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/corecrypto"
)

const (
	// DefaultPresenceTtlMs: 15 minutes of ephemeral presence before automatic expiry.
	DefaultPresenceTtlMs = 15 * 60 * 1000
	// OpenDoorEpochWindowSec: 15-minute epoch slot for blind beacons.
	OpenDoorEpochWindowSec = 900
	// MaxStatusBeaconLength bounds ambient status text to prevent buffer bloat.
	MaxStatusBeaconLength = 120
)

type AmbientPresenceState struct {
	UserID            string              `json:"userId"`
	Tier              contracts.OrbitTier `json:"tier"`
	StatusBeacon      string              `json:"statusBeacon"`
	SpatialCellID     string              `json:"spatialCellId"`
	IsAudioActive     bool                `json:"isAudioActive"`
	IsMuted           bool                `json:"isMuted"`
	LastHeartbeatUnix int64               `json:"lastHeartbeatUnixMs"`
	ExpiresAtUnixMs   int64               `json:"expiresAtUnixMs"`
}

type OpenDoorSubmission struct {
	UserID            string `json:"userId"`
	PeerUserID        string `json:"peerUserId"`
	IntentCode        string `json:"intentCode"`
	SpatialCellID     string `json:"spatialCellId"`
	EpochSlot         int64  `json:"epochSlot"`
	BlindedHmac       string `json:"blindedHmac"`
	EncryptedPayload  string `json:"encryptedPayload"`
	SubmittedAtUnixMs int64  `json:"submittedAtUnixMs"`
}

type OpenDoorMatchResult struct {
	MatchID         string `json:"matchId"`
	UserA           string `json:"userA"`
	UserB           string `json:"userB"`
	IntentCode      string `json:"intentCode"`
	SpatialCellID   string `json:"spatialCellId"`
	EpochSlot       int64  `json:"epochSlot"`
	MatchedAtUnixMs int64  `json:"matchedAtUnixMs"`
	ExpiresAtUnixMs int64  `json:"expiresAtUnixMs"`
}

type OrbitTierUpdateEvent struct {
	UserA           string              `json:"userA"`
	UserB           string              `json:"userB"`
	Tier            contracts.OrbitTier `json:"tier"`
	UpdatedAtUnixMs int64               `json:"updatedAtUnixMs"`
}

type GuardianEscalationEvent struct {
	SessionID       string   `json:"sessionId"`
	ProtectedUserID string   `json:"protectedUserId"`
	GuardianUserIDs []string `json:"guardianUserIds"`
	AlibiDispatched bool     `json:"alibiDispatched"`
	TriggeredAtMs   int64    `json:"triggeredAtUnixMs"`
}

// AmbientOrbitEngine orchestrates Dunbar-gated ambient co-presence rooms and
// double-blind rotating epoch Open Door matching with Valkey L2 backing.
type AmbientOrbitEngine struct {
	mu            sync.RWMutex
	l2            *cache.ValkeyL2Store
	nats          *cache.NatsMeshBridge
	masterKeyHex  string
	peerTierCache map[string]map[string]contracts.OrbitTier // userA -> userB -> tier
}

func NewAmbientOrbitEngine(
	l2 *cache.ValkeyL2Store,
	nats *cache.NatsMeshBridge,
	masterKeyHex string,
) (*AmbientOrbitEngine, error) {
	if len(masterKeyHex) < 32 {
		return nil, errors.New("masterKeyHex must be at least 32 characters")
	}
	engine := &AmbientOrbitEngine{
		l2:            l2,
		nats:          nats,
		masterKeyHex:  masterKeyHex,
		peerTierCache: make(map[string]map[string]contracts.OrbitTier),
	}

	// Register NATS subscribers for peer tier updates and guardian alerts
	if nats != nil {
		nats.Subscribe("flare.orbit.tier.updated", func(ev cache.NatsEvent) {
			if payloadMap, ok := ev.Payload.(map[string]any); ok {
				userA, _ := payloadMap["userAId"].(string)
				if userA == "" {
					userA, _ = payloadMap["userA"].(string)
				}
				userB, _ := payloadMap["userBId"].(string)
				if userB == "" {
					userB, _ = payloadMap["userB"].(string)
				}
				var tierVal int32
				if tf, ok := payloadMap["orbitTier"].(float64); ok {
					tierVal = int32(tf)
				} else if ti, ok := payloadMap["orbitTier"].(int32); ok {
					tierVal = ti
				} else if ti, ok := payloadMap["orbitTier"].(int); ok {
					tierVal = int32(ti)
				} else if tf, ok := payloadMap["tier"].(float64); ok {
					tierVal = int32(tf)
				}
				if userA != "" && userB != "" {
					engine.SetCachedTier(userA, userB, contracts.OrbitTier(tierVal))
				}
			}
		})
	}

	return engine, nil
}

func (e *AmbientOrbitEngine) SetCachedTier(userA, userB string, tier contracts.OrbitTier) {
	e.mu.Lock()
	defer e.mu.Unlock()
	if _, ok := e.peerTierCache[userA]; !ok {
		e.peerTierCache[userA] = make(map[string]contracts.OrbitTier)
	}
	e.peerTierCache[userA][userB] = tier

	if _, ok := e.peerTierCache[userB]; !ok {
		e.peerTierCache[userB] = make(map[string]contracts.OrbitTier)
	}
	e.peerTierCache[userB][userA] = tier
}

func (e *AmbientOrbitEngine) GetCachedTier(userA, userB string) contracts.OrbitTier {
	e.mu.RLock()
	defer e.mu.RUnlock()
	if inner, ok := e.peerTierCache[userA]; ok {
		if tier, exists := inner[userB]; exists {
			return tier
		}
	}
	return contracts.ORBIT_TIER_UNSPECIFIED
}

// UpdatePresence stores ephemeral ambient presence in Valkey L2 with TTL.
func (e *AmbientOrbitEngine) UpdatePresence(state AmbientPresenceState, nowUnixMs int64) AmbientPresenceState {
	if len(state.StatusBeacon) > MaxStatusBeaconLength {
		state.StatusBeacon = state.StatusBeacon[:MaxStatusBeaconLength]
	}
	state.LastHeartbeatUnix = nowUnixMs
	state.ExpiresAtUnixMs = nowUnixMs + DefaultPresenceTtlMs

	key := fmt.Sprintf("orbit:presence:%s", state.UserID)
	e.l2.SetEx(key, state, DefaultPresenceTtlMs, nowUnixMs)

	// Publish NATS presence broadcast for connected mesh nodes
	if e.nats != nil {
		e.nats.Publish("flare.orbit.presence.updated", state.UserID, state, nowUnixMs)
	}
	return state
}

// GetPresence retrieves presence for viewer respecting Dunbar tier privacy.
// Non-orbit viewers see nothing. Outer orbit sees presence without audio.
// Inner orbit sees full presence and audio capability.
func (e *AmbientOrbitEngine) GetPresence(targetUserID, viewerUserID string, nowUnixMs int64) (*AmbientPresenceState, bool) {
	if targetUserID == "" || viewerUserID == "" {
		return nil, false
	}
	key := fmt.Sprintf("orbit:presence:%s", targetUserID)
	val, found := e.l2.Get(key, nowUnixMs)
	if !found {
		return nil, false
	}
	state, ok := val.(AmbientPresenceState)
	if !ok {
		return nil, false
	}

	// Target viewing themselves sees full state
	if targetUserID == viewerUserID {
		return &state, true
	}

	// Verify viewer's relationship tier
	tier := e.GetCachedTier(targetUserID, viewerUserID)
	if tier == contracts.ORBIT_TIER_UNSPECIFIED || tier == contracts.ORBIT_TIER_SPARK_PENDING {
		// Non-orbit users cannot inspect presence
		return nil, false
	}

	sanitized := state
	if tier == contracts.ORBIT_TIER_OUTER_ORBIT {
		// Outer orbit sees presence status beacon, but audio room participation is hidden
		sanitized.IsAudioActive = false
		sanitized.IsMuted = true
	}
	return &sanitized, true
}

// DisarmPresence removes ephemeral presence immediately upon disconnect or stealth mode toggle.
func (e *AmbientOrbitEngine) DisarmPresence(userID string) {
	key := fmt.Sprintf("orbit:presence:%s", userID)
	e.l2.Delete(key)
}

// PurgeShreddedUser wipes all ephemeral presence and cached peer tiers on CCPA/PIPEDA crypto-shredding.
func (e *AmbientOrbitEngine) PurgeShreddedUser(userID string) {
	if userID == "" {
		return
	}
	e.DisarmPresence(userID)
	e.mu.Lock()
	defer e.mu.Unlock()
	delete(e.peerTierCache, userID)
	for _, peers := range e.peerTierCache {
		delete(peers, userID)
	}
}

// SubmitOpenDoorBeacon handles zero-leak double-blind beacon matching.
// Returns (result, matched=true) if both peers independently opened the door during this epoch.
// Returns (nil, matched=false) if only one peer submitted; zero unilateral confirmation is returned.
func (e *AmbientOrbitEngine) SubmitOpenDoorBeacon(sub OpenDoorSubmission, nowUnixMs int64) (*OpenDoorMatchResult, bool, error) {
	if sub.UserID == "" || sub.PeerUserID == "" {
		return nil, false, errors.New("userID and peerUserId are required")
	}
	if sub.UserID == sub.PeerUserID {
		return nil, false, errors.New("cannot open door with self")
	}

	// Derive epoch slot if not provided
	if sub.EpochSlot <= 0 {
		sub.EpochSlot = corecrypto.DeriveEpochSlot(nowUnixMs, OpenDoorEpochWindowSec)
	}

	// Derive deterministic blinded pair token if not provided
	if sub.BlindedHmac == "" {
		token, err := corecrypto.ComputeBlindPairToken(
			e.masterKeyHex,
			sub.EpochSlot,
			sub.UserID,
			sub.PeerUserID,
			sub.SpatialCellID,
			sub.IntentCode,
		)
		if err != nil {
			return nil, false, fmt.Errorf("failed to compute blind pair token: %w", err)
		}
		sub.BlindedHmac = token
	}

	sub.SubmittedAtUnixMs = nowUnixMs
	ttlMs := int64(OpenDoorEpochWindowSec) * 1000

	// Beacon key is indexed purely by epoch and blinded token to prevent peer discovery
	beaconKey := fmt.Sprintf("opendoor:%d:%s", sub.EpochSlot, sub.BlindedHmac)

	e.mu.Lock()
	// Check if peer has already submitted for this exact epoch and blind HMAC
	existingVal, exists := e.l2.Get(beaconKey, nowUnixMs)
	if exists {
		existingSub, ok := existingVal.(OpenDoorSubmission)
		if ok && existingSub.UserID != sub.UserID {
			// Double-blind resonance match achieved!
			e.l2.Delete(beaconKey) // Ephemeral consumption: single-use resonance
			e.mu.Unlock()

			matchBytes := make([]byte, 16)
			_, _ = rand.Read(matchBytes)
			matchID := "match_" + hex.EncodeToString(matchBytes)

			result := &OpenDoorMatchResult{
				MatchID:         matchID,
				UserA:           existingSub.UserID,
				UserB:           sub.UserID,
				IntentCode:      sub.IntentCode,
				SpatialCellID:   sub.SpatialCellID,
				EpochSlot:       sub.EpochSlot,
				MatchedAtUnixMs: nowUnixMs,
				ExpiresAtUnixMs: nowUnixMs + ttlMs,
			}

			// Publish NATS resonance event to alert gateway hubs
			if e.nats != nil {
				e.nats.Publish("flare.orbit.opendoor.matched", matchID, result, nowUnixMs)
			}
			return result, true, nil
		}
	}

	// Peer has not yet submitted or same user resubmitted: store beacon silently
	e.l2.SetEx(beaconKey, sub, ttlMs, nowUnixMs)
	e.mu.Unlock()
	return nil, false, nil
}
