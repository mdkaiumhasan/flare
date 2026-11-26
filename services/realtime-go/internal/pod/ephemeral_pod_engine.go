package pod

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"hash/fnv"
	"math"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/cache"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/ingestion"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/telemetry"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/contracts"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/corecrypto"
)

const (
	maxEphemeralStreamMessagesPerPod = 120
	maxActivePodsInMemory            = 12000
	maxQuorumExtensionsPerPod        = 2
	holderHeartbeatStaleMs           = 1500
	maxGlimpseDurationMs             = 6500 // 6-second live camera glimpse ceiling (+500ms clock tolerance)
	minHapticIntervalMs              = 20   // 50Hz per-user anti-flood guard while preserving <40ms sync
)

var (
	ErrPodNotFound              = errors.New("POD_NOT_FOUND_OR_DESTROYED")
	ErrNotPodParticipant        = errors.New("FORBIDDEN_NOT_POD_PARTICIPANT")
	ErrPodNotAcceptingMessages  = errors.New("POD_CLOSED_FOR_EPHEMERAL_MESSAGES")
	ErrPodInvalidMessagePayload = errors.New("INVALID_EPHEMERAL_POD_MESSAGE")
	ErrGlimpseExceedsSixSeconds = errors.New("CAMERA_GLIMPSE_EXCEEDS_6S_LIMIT")
	ErrGlimpseNsfwBlocked       = errors.New("ON_DEVICE_NSFW_SHIELD_BLOCKED_GLIMPSE")
	ErrInvalidResonateTargets   = errors.New("INVALID_DOUBLE_BLIND_RESONATE_TARGETS")
	ErrQuorumMaxExtensionsHit   = errors.New("QUORUM_MAX_EXTENSIONS_REACHED")
	ErrHapticRateLimited        = errors.New("HAPTIC_FRAME_RATE_LIMITED")
)

type EphemeralStreamEntryKind string

const (
	StreamEntryLiveText      EphemeralStreamEntryKind = "LIVE_TEXT"
	StreamEntryVoiceNote     EphemeralStreamEntryKind = "WAVEFORM_VOICE"
	StreamEntryCameraGlimpse EphemeralStreamEntryKind = "LIVE_CAMERA_GLIMPSE_6S"
	StreamEntryIcebreaker    EphemeralStreamEntryKind = "COSMIC_ICEBREAKER_CARD"
)

type EphemeralPodMessage struct {
	EntryID           string                   `json:"entryId"`
	PodID             string                   `json:"podId"`
	SenderUserID      string                   `json:"senderUserId"`
	Kind              EphemeralStreamEntryKind `json:"kind"`
	Text              string                   `json:"text,omitempty"`
	EphemeralMediaKey string                   `json:"ephemeralMediaKey,omitempty"`
	DurationMs        int64                    `json:"durationMs,omitempty"`
	CreatedAtUnixMs   int64                    `json:"createdAtUnixMs"`
}

type PostPodMessageRequest struct {
	PodID             string                       `json:"podId"`
	Kind              EphemeralStreamEntryKind     `json:"kind"`
	Text              string                       `json:"text"`
	EphemeralMediaKey string                       `json:"ephemeralMediaKey"`
	DurationMs        int64                        `json:"durationMs"`
	Keystrokes        []corecrypto.KeystrokeSample `json:"keystrokes,omitempty"`
	NsfwProof         *ingestion.OnDeviceNsfwProof `json:"nsfwProof,omitempty"`
}

type MutualSparkPair struct {
	UserAID string `json:"userAId"`
	UserBID string `json:"userBId"`
}

type ParticipantEndgameDelta struct {
	UserID               string `json:"userId"`
	PodsParticipatedInc  int    `json:"podsParticipatedInc"`
	ResonatesCastCount   int    `json:"resonatesCastCount"`
	MutualResonatesCount int    `json:"mutualResonatesCount"`
	ParticipatedQuorum   bool   `json:"participatedQuorum"`
	ToxicityFlagsCount   int    `json:"toxicityFlagsCount"`
}

// PodEndgameSummary is emitted over NATS `flare.pod.ended.summary` when a pod finishes and purges 100% of RAM/Valkey data.
// Notice: ONLY mutual Spark pairs and aggregate scarcity counts are included — ZERO chat text and ZERO unilateral votes!
type PodEndgameSummary struct {
	PodID                string                    `json:"podId"`
	IsPhantomMirrorPod   bool                      `json:"isPhantomMirrorPod"`
	QuorumExtended       bool                      `json:"quorumExtended"`
	MutualSparkPairs     []MutualSparkPair         `json:"mutualSparkPairs"`
	ParticipantDeltas    []ParticipantEndgameDelta `json:"participantDeltas"`
	DestroyedAtUnixMs    int64                     `json:"destroyedAtUnixMs"`
	RemainingPodBytesRam int                       `json:"remainingPodBytesRam"`
}

type podRoomRuntime struct {
	room                 contracts.CollisionPodRoom
	graceExpiresAtUnixMs int64
	quorumExtensionCount int
	quorumEverLocked     bool
	allHoldStartedUnixMs int64
	holdersLastSeenMs    map[string]int64
	lastHapticByUserMs   map[string]int64
	mutedUntilUnixMs     map[string]int64
	toxicityFlagsByUser  map[string]int
	doubleBlindVotes     map[string]map[string]struct{} // voter -> monotonic set(targetUserID); NEVER exposed unilaterally!
	notifiedMutualPairs  map[string]struct{}            // canonical "uA|uB" pairs already notified over WS/Hawkes
	messagesSentByUser   map[string]int
}

// EphemeralPodEngine (Phase 06 Core):
// Orchestrates 45-minute (TTL = 2700s) ephemeral multimodal collision pods backed strictly by
// Valkey L2 RAM (0 bytes PostgreSQL chat storage), LiveKit spatial voice & 6s glimpses with NSFW mute,
// <40ms binary Quorum Heartbeat Orb (+15m unanimous 5s hold), and zero-leak Double-Blind Resonate resolution.
type EphemeralPodEngine struct {
	mu                sync.RWMutex
	pods              map[string]*podRoomRuntime
	l2                *cache.ValkeyL2Store
	nats              *cache.NatsMeshBridge
	metrics           *telemetry.MetricsRegistry
	livekit           *LivekitCampfireBridge
	nsfwSecret        []byte
	baseTtlSec        int64
	quorumHoldMs      int64
	quorumExtendSec   int64
	graceResonateSec  int64
	onQuorumMemberEvt func(userID string, nowUnixMs int64)
}

func NewEphemeralPodEngine(
	l2 *cache.ValkeyL2Store,
	nats *cache.NatsMeshBridge,
	metrics *telemetry.MetricsRegistry,
	livekit *LivekitCampfireBridge,
	nsfwSecretHex string,
	baseTtlSec int64,
	quorumHoldMs int64,
	quorumExtendSec int64,
	graceResonateSec int64,
	onQuorumMemberEvt func(userID string, nowUnixMs int64),
) (*EphemeralPodEngine, error) {
	sec, err := hex.DecodeString(strings.TrimSpace(nsfwSecretHex))
	if err != nil || len(sec) < 32 {
		return nil, errors.New("ON_DEVICE_NSFW_HMAC_SECRET_INVALID")
	}
	if baseTtlSec <= 0 {
		baseTtlSec = 2700
	}
	if quorumHoldMs <= 0 {
		quorumHoldMs = 5000
	}
	if quorumExtendSec <= 0 {
		quorumExtendSec = 900
	}
	if graceResonateSec <= 0 {
		graceResonateSec = 90
	}
	return &EphemeralPodEngine{
		pods:              make(map[string]*podRoomRuntime, 256),
		l2:                l2,
		nats:              nats,
		metrics:           metrics,
		livekit:           livekit,
		nsfwSecret:        sec,
		baseTtlSec:        baseTtlSec,
		quorumHoldMs:      quorumHoldMs,
		quorumExtendSec:   quorumExtendSec,
		graceResonateSec:  graceResonateSec,
		onQuorumMemberEvt: onQuorumMemberEvt,
	}, nil
}

func valkeyRoomKey(podID string) string   { return "pod:room:" + podID }
func valkeyStreamKey(podID string) string { return "pod:stream:" + podID }
func valkeyVotesKey(podID string) string  { return "pod:votes:" + podID }

func clonePodRoom(room contracts.CollisionPodRoom) contracts.CollisionPodRoom {
	cp := room
	if len(room.MemberUserIds) > 0 {
		cp.MemberUserIds = append([]string(nil), room.MemberUserIds...)
	}
	if len(room.Participants) > 0 {
		cp.Participants = append([]contracts.PodParticipant(nil), room.Participants...)
	}
	return cp
}

func (e *EphemeralPodEngine) emitDestroyedSummaries(summaries []PodEndgameSummary, activeCount int64, nowUnixMs int64) {
	e.metrics.ActivePods.Store(activeCount)
	for _, sum := range summaries {
		e.metrics.PodsReapedZeroBytes.Add(1)
		e.metrics.MutualResonatesCount.Add(uint64(len(sum.MutualSparkPairs)))
		if e.nats != nil {
			e.nats.Publish("flare.pod.ended.summary", sum.PodID, sum, nowUnixMs)
		}
	}
}

// CreatePodFromMatch registers a newly matched CollisionPodRoom in Valkey L2 with TTL = 2700s
// (+ 90s grace buffer for double-blind Resonate resolution before hard reaper zero-byte wipe).
func (e *EphemeralPodEngine) CreatePodFromMatch(room contracts.CollisionPodRoom, nowUnixMs int64) contracts.CollisionPodRoom {
	if room.PodId == "" || len(room.MemberUserIds) == 0 {
		return room
	}
	room = clonePodRoom(room)
	room.State = contracts.POD_LIFECYCLE_STATE_ACTIVE
	if room.CreatedAtUnixMs <= 0 {
		room.CreatedAtUnixMs = nowUnixMs
	}
	if room.ExpiresAtUnixMs <= nowUnixMs {
		room.ExpiresAtUnixMs = nowUnixMs + e.baseTtlSec*1000
	}

	var evicted []PodEndgameSummary
	e.mu.Lock()
	if _, exists := e.pods[room.PodId]; !exists && len(e.pods) >= maxActivePodsInMemory {
		if sum, ok := e.evictOldestLocked(nowUnixMs); ok {
			evicted = append(evicted, sum)
		}
	}
	graceExp := room.ExpiresAtUnixMs + e.graceResonateSec*1000
	rt := &podRoomRuntime{
		room:                 room,
		graceExpiresAtUnixMs: graceExp,
		holdersLastSeenMs:    make(map[string]int64, len(room.MemberUserIds)),
		lastHapticByUserMs:   make(map[string]int64, len(room.MemberUserIds)),
		mutedUntilUnixMs:     make(map[string]int64),
		toxicityFlagsByUser:  make(map[string]int),
		doubleBlindVotes:     make(map[string]map[string]struct{}, len(room.MemberUserIds)),
		notifiedMutualPairs:  make(map[string]struct{}),
		messagesSentByUser:   make(map[string]int, len(room.MemberUserIds)),
	}
	e.pods[room.PodId] = rt
	activeCount := int64(len(e.pods))
	e.mu.Unlock()

	valkeyTtlMs := maxInt64(1000, graceExp-nowUnixMs)
	e.l2.SetEx(valkeyRoomKey(room.PodId), room, valkeyTtlMs, nowUnixMs)
	e.l2.SetEx(valkeyStreamKey(room.PodId), []EphemeralPodMessage{}, valkeyTtlMs, nowUnixMs)
	e.emitDestroyedSummaries(evicted, activeCount, nowUnixMs)
	return clonePodRoom(room)
}

func (e *EphemeralPodEngine) evictOldestLocked(nowUnixMs int64) (PodEndgameSummary, bool) {
	var oldestID string
	oldestExp := int64(1<<62 - 1)
	for id, rt := range e.pods {
		if rt.graceExpiresAtUnixMs <= nowUnixMs {
			return e.destroyPodLocked(id, nowUnixMs)
		}
		if rt.room.ExpiresAtUnixMs < oldestExp {
			oldestExp = rt.room.ExpiresAtUnixMs
			oldestID = id
		}
	}
	if oldestID != "" {
		return e.destroyPodLocked(oldestID, nowUnixMs)
	}
	return PodEndgameSummary{}, false
}

// GetPodForParticipant returns the projected client view of the pod (masking IsPhantomMirrorPod)
// and its current ephemeral Valkey stream messages if and only if userID is an authorized participant.
func (e *EphemeralPodEngine) GetPodForParticipant(
	podID string,
	userID string,
	nowUnixMs int64,
) (contracts.CollisionPodRoom, []EphemeralPodMessage, error) {
	e.mu.Lock()
	rt, ok := e.pods[podID]
	if !ok {
		e.mu.Unlock()
		return contracts.CollisionPodRoom{}, nil, ErrPodNotFound
	}
	e.advanceLifecycleIfDueLocked(rt, nowUnixMs)
	if rt.room.State == contracts.POD_LIFECYCLE_STATE_DESTROYED {
		sum, destroyed := e.destroyPodLocked(podID, nowUnixMs)
		activeCount := int64(len(e.pods))
		e.mu.Unlock()
		if destroyed {
			e.emitDestroyedSummaries([]PodEndgameSummary{sum}, activeCount, nowUnixMs)
		}
		return contracts.CollisionPodRoom{}, nil, ErrPodNotFound
	}
	if !hasMember(rt.room.MemberUserIds, userID) {
		e.mu.Unlock()
		return contracts.CollisionPodRoom{}, nil, ErrNotPodParticipant
	}
	projected := projectClientRoom(rt.room)
	e.mu.Unlock()

	stream := make([]EphemeralPodMessage, 0)
	if raw, exists := e.l2.Get(valkeyStreamKey(podID), nowUnixMs); exists {
		if typed, ok := raw.([]EphemeralPodMessage); ok {
			stream = make([]EphemeralPodMessage, len(typed))
			copy(stream, typed)
		}
	}
	return projected, stream, nil
}

// AdmitMidFlightCatalyst adds a centroid-matched Spark Catalyst into an active pod (up to 7 members)
// when Cox Survival Autopilot triggers MID_FLIGHT_CATALYST_INJECTION.
func (e *EphemeralPodEngine) AdmitMidFlightCatalyst(
	podID string,
	catalystUserID string,
	displayName string,
	nowUnixMs int64,
) (contracts.CollisionPodRoom, []string, bool) {
	if podID == "" || catalystUserID == "" {
		return contracts.CollisionPodRoom{}, nil, false
	}
	e.mu.Lock()
	rt, ok := e.pods[podID]
	if !ok || rt.room.IsPhantomMirrorPod {
		e.mu.Unlock()
		return contracts.CollisionPodRoom{}, nil, false
	}
	e.advanceLifecycleIfDueLocked(rt, nowUnixMs)
	if (rt.room.State != contracts.POD_LIFECYCLE_STATE_ACTIVE &&
		rt.room.State != contracts.POD_LIFECYCLE_STATE_QUORUM_EXTENDED) ||
		len(rt.room.MemberUserIds) >= 7 ||
		hasMember(rt.room.MemberUserIds, catalystUserID) {
		e.mu.Unlock()
		return contracts.CollisionPodRoom{}, nil, false
	}
	if displayName == "" {
		displayName = catalystUserID
	}
	rt.room.MemberUserIds = append(rt.room.MemberUserIds, catalystUserID)
	rt.room.Participants = append(rt.room.Participants, contracts.PodParticipant{
		UserId:        catalystUserID,
		DisplayName:   displayName,
		RoleArchetype: contracts.SOCIAL_ROLE_ARCHETYPE_SPARK_CATALYST,
	})
	rt.allHoldStartedUnixMs = 0
	updated := clonePodRoom(rt.room)
	projected := projectClientRoom(rt.room)
	members := append([]string(nil), rt.room.MemberUserIds...)
	ttlMs := maxInt64(1000, rt.graceExpiresAtUnixMs-nowUnixMs)
	e.mu.Unlock()

	e.l2.SetEx(valkeyRoomKey(podID), updated, ttlMs, nowUnixMs)
	return projected, members, true
}

// IssueLivekitSession mints an authenticated LiveKit WebRTC token with deterministic Campfire Spatial Audio
// coordinates and enforces safety mute restrictions.
func (e *EphemeralPodEngine) IssueLivekitSession(
	podID string,
	userID string,
	nowUnixMs int64,
) (LivekitParticipantGrant, error) {
	e.mu.Lock()
	rt, ok := e.pods[podID]
	if !ok {
		e.mu.Unlock()
		return LivekitParticipantGrant{}, ErrPodNotFound
	}
	e.advanceLifecycleIfDueLocked(rt, nowUnixMs)
	if rt.room.State != contracts.POD_LIFECYCLE_STATE_ACTIVE &&
		rt.room.State != contracts.POD_LIFECYCLE_STATE_QUORUM_EXTENDED {
		e.mu.Unlock()
		return LivekitParticipantGrant{}, ErrPodNotAcceptingMessages
	}

	seatIdx := -1
	displayName := userID
	totalMembers := len(rt.room.Participants)
	layout := make([]ParticipantSeatInfo, 0, totalMembers)

	for idx, p := range rt.room.Participants {
		seat := ComputeCampfireSeat(idx, totalMembers)
		isMuted := rt.mutedUntilUnixMs[p.UserId] > nowUnixMs
		layout = append(layout, ParticipantSeatInfo{
			UserID:      p.UserId,
			DisplayName: p.DisplayName,
			Seat:        seat,
			IsMuted:     isMuted,
		})
		if p.UserId == userID {
			seatIdx = idx
			if p.DisplayName != "" {
				displayName = p.DisplayName
			}
		}
	}
	if seatIdx < 0 {
		for idx, uid := range rt.room.MemberUserIds {
			if uid == userID {
				seatIdx = idx
				totalMembers = len(rt.room.MemberUserIds)
				break
			}
		}
	}
	if seatIdx < 0 {
		e.mu.Unlock()
		return LivekitParticipantGrant{}, ErrNotPodParticipant
	}

	canPublish := rt.mutedUntilUnixMs[userID] <= nowUnixMs
	podExp := rt.room.ExpiresAtUnixMs
	e.mu.Unlock()

	mySeat := ComputeCampfireSeat(seatIdx, maxInt(1, totalMembers))
	token, tokenExp, err := e.livekit.MintParticipantToken(
		podID,
		userID,
		displayName,
		mySeat,
		canPublish,
		podExp,
		nowUnixMs,
	)
	if err != nil {
		return LivekitParticipantGrant{}, err
	}
	e.metrics.LivekitTokensIssued.Add(1)

	return LivekitParticipantGrant{
		WsURL:              e.livekit.wsURL,
		RoomName:           podID,
		AccessToken:        token,
		ExpiresAtUnixMs:    tokenExp,
		MaxCameraGlimpseMs: 6000,
		CanPublishMedia:    canPublish,
		MySeat:             mySeat,
		CampfireLayout:     layout,
	}, nil
}

// AppendEphemeralMessage validates and appends a multimodal campfire entry into Valkey L2 stream
// (strictly 0 bytes written to PostgreSQL; auto-expiring at pod TTL!).
func (e *EphemeralPodEngine) AppendEphemeralMessage(
	senderUserID string,
	req PostPodMessageRequest,
	nowUnixMs int64,
) (EphemeralPodMessage, []string, error) {
	e.mu.Lock()
	rt, ok := e.pods[req.PodID]
	if !ok {
		e.mu.Unlock()
		return EphemeralPodMessage{}, nil, ErrPodNotFound
	}
	e.advanceLifecycleIfDueLocked(rt, nowUnixMs)
	if rt.room.State != contracts.POD_LIFECYCLE_STATE_ACTIVE &&
		rt.room.State != contracts.POD_LIFECYCLE_STATE_QUORUM_EXTENDED {
		e.mu.Unlock()
		return EphemeralPodMessage{}, nil, ErrPodNotAcceptingMessages
	}
	if !hasMember(rt.room.MemberUserIds, senderUserID) {
		e.mu.Unlock()
		return EphemeralPodMessage{}, nil, ErrNotPodParticipant
	}
	if rt.mutedUntilUnixMs[senderUserID] > nowUnixMs {
		e.mu.Unlock()
		return EphemeralPodMessage{}, nil, ErrParticipantMuted
	}
	graceExpMs := rt.graceExpiresAtUnixMs
	members := append([]string(nil), rt.room.MemberUserIds...)
	e.mu.Unlock()

	nowTime := time.UnixMilli(nowUnixMs).UTC()
	cleanText := strings.TrimSpace(req.Text)
	switch req.Kind {
	case StreamEntryLiveText:
		runeCount := utf8.RuneCountInString(cleanText)
		if runeCount == 0 || runeCount > 280 {
			return EphemeralPodMessage{}, nil, ErrPodInvalidMessagePayload
		}
		// Mandatory keystroke kinematics + 60% typed coverage (closes omitted-keystrokes paste bypass!)
		kin := corecrypto.VerifyKeystrokeKinematics(req.Keystrokes)
		if !kin.IsAuthenticHuman {
			return EphemeralPodMessage{}, nil, fmt.Errorf("%w:%s", ErrPodInvalidMessagePayload, kin.Reason)
		}
		if ingestion.TotalTypedChars(req.Keystrokes) < ingestion.MinTypedCharsForText(runeCount) {
			return EphemeralPodMessage{}, nil, fmt.Errorf("%w:KEYSTROKES_DO_NOT_COVER_TEXT", ErrPodInvalidMessagePayload)
		}

	case StreamEntryVoiceNote:
		if req.DurationMs <= 0 || req.DurationMs > 30_000 {
			return EphemeralPodMessage{}, nil, ErrPodInvalidMessagePayload
		}
		if err := ingestion.ConsumeScopedEphemeralMediaKey(e.l2, senderUserID, req.EphemeralMediaKey, nowTime); err != nil {
			return EphemeralPodMessage{}, nil, fmt.Errorf("%w:%s", ErrPodInvalidMessagePayload, err.Error())
		}

	case StreamEntryCameraGlimpse:
		if req.DurationMs <= 0 || req.DurationMs > maxGlimpseDurationMs {
			return EphemeralPodMessage{}, nil, ErrGlimpseExceedsSixSeconds
		}
		if !e.verifyOnDeviceNsfwProof(senderUserID, req.NsfwProof, nowUnixMs) {
			// Auto-mute LiveKit camera/audio track when NSFW shield fails or triggers!
			mutedMembers, _ := e.MuteParticipantTrack(req.PodID, senderUserID, "ON_DEVICE_NSFW_GLIMPSE_TRIPWIRE", nowUnixMs)
			return EphemeralPodMessage{}, mutedMembers, ErrGlimpseNsfwBlocked
		}
		if err := ingestion.ConsumeScopedEphemeralMediaKey(e.l2, senderUserID, req.EphemeralMediaKey, nowTime); err != nil {
			return EphemeralPodMessage{}, nil, fmt.Errorf("%w:%s", ErrPodInvalidMessagePayload, err.Error())
		}

	default:
		return EphemeralPodMessage{}, nil, ErrPodInvalidMessagePayload
	}

	entry := EphemeralPodMessage{
		EntryID:           newEntryID(),
		PodID:             req.PodID,
		SenderUserID:      senderUserID,
		Kind:              req.Kind,
		Text:              cleanText,
		EphemeralMediaKey: strings.TrimSpace(req.EphemeralMediaKey),
		DurationMs:        req.DurationMs,
		CreatedAtUnixMs:   nowUnixMs,
	}

	e.mu.Lock()
	curRt, stillOk := e.pods[req.PodID]
	if !stillOk {
		e.mu.Unlock()
		return EphemeralPodMessage{}, nil, ErrPodNotFound
	}
	curRt.messagesSentByUser[senderUserID]++
	var currentStream []EphemeralPodMessage
	if raw, exists := e.l2.Get(valkeyStreamKey(req.PodID), nowUnixMs); exists {
		if typed, ok := raw.([]EphemeralPodMessage); ok {
			currentStream = typed
		}
	}
	if len(currentStream) >= maxEphemeralStreamMessagesPerPod {
		currentStream = append([]EphemeralPodMessage(nil), currentStream[len(currentStream)-maxEphemeralStreamMessagesPerPod+1:]...)
	} else {
		currentStream = append([]EphemeralPodMessage(nil), currentStream...)
	}
	currentStream = append(currentStream, entry)
	ttlMs := maxInt64(1000, graceExpMs-nowUnixMs)
	e.l2.SetEx(valkeyStreamKey(req.PodID), currentStream, ttlMs, nowUnixMs)
	e.mu.Unlock()

	e.metrics.PodMessagesRelayed.Add(1)

	// Trigger async Safety Shield scan on NATS for both live text and voice notes
	if (entry.Kind == StreamEntryLiveText || entry.Kind == StreamEntryVoiceNote) && e.nats != nil {
		e.nats.Publish("flare.ai.moderation.scan", entry.EntryID, contracts.ModerationScanRequest{
			ScanId:          entry.EntryID,
			PodId:           entry.PodID,
			UserId:          senderUserID,
			TextContent:     entry.Text,
			AudioTranscript: entry.Text,
		}, nowUnixMs)
	}

	return entry, members, nil
}

// InjectSystemIcebreaker appends a Cox Survival Autopilot Cosmic Icebreaker Card into the ephemeral Valkey stream.
func (e *EphemeralPodEngine) InjectSystemIcebreaker(
	podID string,
	promptText string,
	nowUnixMs int64,
) (EphemeralPodMessage, []string, bool) {
	e.mu.Lock()
	rt, ok := e.pods[podID]
	if !ok || (rt.room.State != contracts.POD_LIFECYCLE_STATE_ACTIVE && rt.room.State != contracts.POD_LIFECYCLE_STATE_QUORUM_EXTENDED) {
		e.mu.Unlock()
		return EphemeralPodMessage{}, nil, false
	}
	entry := EphemeralPodMessage{
		EntryID:         newEntryID(),
		PodID:           podID,
		SenderUserID:    "system_campfire",
		Kind:            StreamEntryIcebreaker,
		Text:            strings.TrimSpace(promptText),
		CreatedAtUnixMs: nowUnixMs,
	}
	var currentStream []EphemeralPodMessage
	if raw, exists := e.l2.Get(valkeyStreamKey(podID), nowUnixMs); exists {
		if typed, ok := raw.([]EphemeralPodMessage); ok {
			currentStream = append([]EphemeralPodMessage(nil), typed...)
		}
	}
	if len(currentStream) >= maxEphemeralStreamMessagesPerPod {
		currentStream = currentStream[len(currentStream)-maxEphemeralStreamMessagesPerPod+1:]
	}
	currentStream = append(currentStream, entry)
	ttlMs := maxInt64(1000, rt.graceExpiresAtUnixMs-nowUnixMs)
	e.l2.SetEx(valkeyStreamKey(podID), currentStream, ttlMs, nowUnixMs)
	members := append([]string(nil), rt.room.MemberUserIds...)
	e.mu.Unlock()
	return entry, members, true
}

// MuteParticipantTrack enforces <5ms LiveKit track muting upon AI Worker ModerationVerdict or on-device NSFW tripwire.
func (e *EphemeralPodEngine) MuteParticipantTrack(
	podID string,
	offenderUserID string,
	policyCode string,
	nowUnixMs int64,
) ([]string, bool) {
	e.mu.Lock()
	rt, ok := e.pods[podID]
	if !ok || !hasMember(rt.room.MemberUserIds, offenderUserID) {
		e.mu.Unlock()
		return nil, false
	}
	rt.mutedUntilUnixMs[offenderUserID] = rt.room.ExpiresAtUnixMs + 3600_000
	rt.toxicityFlagsByUser[offenderUserID]++
	delete(rt.holdersLastSeenMs, offenderUserID)
	rt.allHoldStartedUnixMs = 0
	members := append([]string(nil), rt.room.MemberUserIds...)
	e.mu.Unlock()

	e.metrics.LivekitTracksMuted.Add(1)
	if e.nats != nil {
		e.nats.Publish("flare.livekit.track.muted", podID, map[string]any{
			"podId":          podID,
			"offenderUserId": offenderUserID,
			"policyCode":     policyCode,
			"mutedAtUnixMs":  nowUnixMs,
		}, nowUnixMs)
	}
	return members, true
}

// ProcessBinaryHapticFrame processes a binary Quorum Heartbeat Orb frame in <200us, tracks continuous
// unanimous pod holding among eligible non-muted members, and triggers the +900s (+15m) Group Resonance Lock
// once 100% of eligible members (>=2) hold continuously for >= 5000ms!
func (e *EphemeralPodEngine) ProcessBinaryHapticFrame(
	authenticatedSenderID string,
	frame BinaryClientHapticFrame,
	nowUnixMs int64,
) ([]byte, []string, bool, error) {
	if math.IsNaN(frame.NormalizedPressure) || math.IsInf(frame.NormalizedPressure, 0) {
		return nil, nil, false, ErrPodInvalidMessagePayload
	}
	e.mu.Lock()
	rt, ok := e.pods[frame.PodID]
	if !ok {
		e.mu.Unlock()
		return nil, nil, false, ErrPodNotFound
	}
	e.advanceLifecycleIfDueLocked(rt, nowUnixMs)
	if rt.room.State != contracts.POD_LIFECYCLE_STATE_ACTIVE &&
		rt.room.State != contracts.POD_LIFECYCLE_STATE_QUORUM_EXTENDED {
		e.mu.Unlock()
		return nil, nil, false, ErrPodNotAcceptingMessages
	}
	if !hasMember(rt.room.MemberUserIds, authenticatedSenderID) {
		e.mu.Unlock()
		return nil, nil, false, ErrNotPodParticipant
	}
	if rt.mutedUntilUnixMs[authenticatedSenderID] > nowUnixMs {
		e.mu.Unlock()
		return nil, nil, false, ErrParticipantMuted
	}
	if frame.HoldingForQuorum && rt.quorumExtensionCount >= maxQuorumExtensionsPerPod {
		e.mu.Unlock()
		return nil, nil, false, ErrQuorumMaxExtensionsHit
	}

	// Anti-flood per-user rate guard (allows smooth 50Hz CoreHaptics while blocking binary flood DoS)
	if lastSent, seen := rt.lastHapticByUserMs[authenticatedSenderID]; seen && nowUnixMs-lastSent < minHapticIntervalMs {
		_, wasHolding := rt.holdersLastSeenMs[authenticatedSenderID]
		if frame.HoldingForQuorum == wasHolding {
			e.mu.Unlock()
			return nil, nil, false, ErrHapticRateLimited
		}
	}
	rt.lastHapticByUserMs[authenticatedSenderID] = nowUnixMs

	// Expire stale finger holds (>1500ms without heartbeat refresh)
	for uid, seenMs := range rt.holdersLastSeenMs {
		if nowUnixMs-seenMs > holderHeartbeatStaleMs || rt.mutedUntilUnixMs[uid] > nowUnixMs {
			delete(rt.holdersLastSeenMs, uid)
		}
	}

	if frame.HoldingForQuorum {
		rt.holdersLastSeenMs[authenticatedSenderID] = nowUnixMs
	} else {
		delete(rt.holdersLastSeenMs, authenticatedSenderID)
	}

	// Compute quorum strictly over eligible (non-muted) members so 1 muted troll can never brick Quorum Lock!
	requiredHolders := 0
	activeHolders := 0
	for _, uid := range rt.room.MemberUserIds {
		if rt.mutedUntilUnixMs[uid] > nowUnixMs {
			continue
		}
		requiredHolders++
		if _, holding := rt.holdersLastSeenMs[uid]; holding {
			activeHolders++
		}
	}

	allHolding := requiredHolders >= 2 && activeHolders == requiredHolders
	var continuousHoldMs int64
	quorumJustLocked := false

	if !allHolding {
		rt.allHoldStartedUnixMs = 0
	} else {
		if rt.allHoldStartedUnixMs == 0 {
			rt.allHoldStartedUnixMs = nowUnixMs
		}
		continuousHoldMs = nowUnixMs - rt.allHoldStartedUnixMs
		if continuousHoldMs >= e.quorumHoldMs && rt.quorumExtensionCount < maxQuorumExtensionsPerPod {
			quorumJustLocked = true
			rt.quorumExtensionCount++
			rt.quorumEverLocked = true
			rt.allHoldStartedUnixMs = 0
			for k := range rt.holdersLastSeenMs {
				delete(rt.holdersLastSeenMs, k)
			}
			rt.room.State = contracts.POD_LIFECYCLE_STATE_QUORUM_EXTENDED
			rt.room.ExpiresAtUnixMs += e.quorumExtendSec * 1000
			rt.graceExpiresAtUnixMs = rt.room.ExpiresAtUnixMs + e.graceResonateSec*1000
		}
	}

	updatedRoom := clonePodRoom(rt.room)
	graceExpMs := rt.graceExpiresAtUnixMs
	members := append([]string(nil), rt.room.MemberUserIds...)
	e.mu.Unlock()

	if quorumJustLocked {
		newTtlMs := maxInt64(1000, graceExpMs-nowUnixMs)
		e.l2.SetEx(valkeyRoomKey(updatedRoom.PodId), updatedRoom, newTtlMs, nowUnixMs)
		if rawStream, hasStream := e.l2.Get(valkeyStreamKey(updatedRoom.PodId), nowUnixMs); hasStream {
			e.l2.SetEx(valkeyStreamKey(updatedRoom.PodId), rawStream, newTtlMs, nowUnixMs)
		}
		e.metrics.QuorumLocksGranted.Add(1)
		if e.onQuorumMemberEvt != nil {
			for _, uid := range members {
				e.onQuorumMemberEvt(uid, nowUnixMs)
			}
		}
		if e.nats != nil {
			e.nats.Publish("flare.pod.quorum.locked", updatedRoom.PodId, map[string]any{
				"podId":              updatedRoom.PodId,
				"memberUserIds":      members,
				"extensionSeconds":   e.quorumExtendSec,
				"newExpiresAtUnixMs": updatedRoom.ExpiresAtUnixMs,
				"lockedAtUnixMs":     nowUnixMs,
			}, nowUnixMs)
		}
	}

	encodedBroadcast := EncodeServerHapticBroadcast(BinaryServerHapticBroadcast{
		PodID:                frame.PodID,
		SenderUserID:         authenticatedSenderID,
		NormalizedPressure:   frame.NormalizedPressure,
		PulseBpm:             frame.PulseBpm,
		HoldingForQuorum:     frame.HoldingForQuorum,
		AllHoldingSync:       allHolding,
		QuorumJustLocked:     quorumJustLocked,
		ActiveHoldersCount:   activeHolders,
		RequiredHoldersCount: requiredHolders,
		ContinuousAllHoldMs:  continuousHoldMs,
		ClientSentUnixMs:     frame.ClientSentUnixMs,
		ServerRelayUnixMs:    nowUnixMs,
		NewExpiresAtUnixMs:   updatedRoom.ExpiresAtUnixMs,
	})
	e.metrics.HapticFramesRelayed.Add(1)

	return encodedBroadcast, members, quorumJustLocked, nil
}

// CastDoubleBlindResonate records a participant's private Resonate selections in ephemeral RAM/Valkey.
// Votes are monotonically append-only within a pod so an attacker can NEVER probe a peer's secret vote
// and retract to evade Core 5 Scarcity accounting! Zero unilateral signal ever leaves RAM.
func (e *EphemeralPodEngine) CastDoubleBlindResonate(
	podID string,
	voterUserID string,
	targetUserIDs []string,
	nowUnixMs int64,
) ([]string, bool, error) {
	e.mu.Lock()
	rt, ok := e.pods[podID]
	if !ok {
		e.mu.Unlock()
		return nil, false, ErrPodNotFound
	}
	e.advanceLifecycleIfDueLocked(rt, nowUnixMs)
	if rt.room.State == contracts.POD_LIFECYCLE_STATE_DESTROYED {
		sum, destroyed := e.destroyPodLocked(podID, nowUnixMs)
		activeCount := int64(len(e.pods))
		e.mu.Unlock()
		if destroyed {
			e.emitDestroyedSummaries([]PodEndgameSummary{sum}, activeCount, nowUnixMs)
		}
		return nil, false, ErrPodNotFound
	}
	if !hasMember(rt.room.MemberUserIds, voterUserID) {
		e.mu.Unlock()
		return nil, false, ErrNotPodParticipant
	}

	// Validate all targets BEFORE mutating state
	validatedTargets := make([]string, 0, len(targetUserIDs))
	for _, tid := range targetUserIDs {
		trimmed := strings.TrimSpace(tid)
		if trimmed == "" || trimmed == voterUserID {
			continue
		}
		if !hasMember(rt.room.MemberUserIds, trimmed) {
			e.mu.Unlock()
			return nil, false, ErrInvalidResonateTargets
		}
		validatedTargets = append(validatedTargets, trimmed)
	}

	// Monotonic append-only ballot: prevents probe-and-retract vote-oracle & scarcity gaming
	ballot := rt.doubleBlindVotes[voterUserID]
	if ballot == nil {
		ballot = make(map[string]struct{}, len(validatedTargets))
	}
	for _, tid := range validatedTargets {
		ballot[tid] = struct{}{}
	}
	rt.doubleBlindVotes[voterUserID] = ballot

	myMutual := make([]string, 0, len(ballot))
	if !rt.room.IsPhantomMirrorPod {
		for tid := range ballot {
			if peerVotes, peerVoted := rt.doubleBlindVotes[tid]; peerVoted {
				if _, reciprocated := peerVotes[voterUserID]; reciprocated {
					myMutual = append(myMutual, tid)
				}
			}
		}
		sort.Strings(myMutual)
	}

	allMembersSubmitted := len(rt.doubleBlindVotes) == len(rt.room.MemberUserIds)
	graceRemainMs := maxInt64(1000, rt.graceExpiresAtUnixMs-nowUnixMs)
	e.l2.SetEx(valkeyVotesKey(podID), len(rt.doubleBlindVotes), graceRemainMs, nowUnixMs)
	e.mu.Unlock()

	return myMutual, allMembersSubmitted, nil
}

// ClaimNewlyNotifiedMutualPeers atomically marks symmetric mutual pairs involving voterUserID
// and returns ONLY peers that have never been notified yet (strictly once-only WS/Hawkes emission).
func (e *EphemeralPodEngine) ClaimNewlyNotifiedMutualPeers(podID, voterUserID string) []string {
	e.mu.Lock()
	defer e.mu.Unlock()
	rt, ok := e.pods[podID]
	if !ok || rt.room.IsPhantomMirrorPod {
		return nil
	}
	ballot := rt.doubleBlindVotes[voterUserID]
	var fresh []string
	for tid := range ballot {
		peerVotes := rt.doubleBlindVotes[tid]
		if peerVotes == nil {
			continue
		}
		if _, reciprocated := peerVotes[voterUserID]; !reciprocated {
			continue
		}
		pair := canonicalSparkPair(voterUserID, tid)
		pKey := pair.UserAID + "|" + pair.UserBID
		if _, already := rt.notifiedMutualPairs[pKey]; !already {
			rt.notifiedMutualPairs[pKey] = struct{}{}
			fresh = append(fresh, tid)
		}
	}
	sort.Strings(fresh)
	return fresh
}

// GetMyMutualResonates returns ONLY symmetric mutual matches for `userID` — never leaking unilateral votes!
func (e *EphemeralPodEngine) GetMyMutualResonates(podID, userID string, nowUnixMs int64) ([]string, error) {
	e.mu.RLock()
	defer e.mu.RUnlock()
	rt, ok := e.pods[podID]
	if !ok || nowUnixMs >= rt.graceExpiresAtUnixMs {
		return nil, ErrPodNotFound
	}
	if !hasMember(rt.room.MemberUserIds, userID) {
		return nil, ErrNotPodParticipant
	}
	if rt.room.IsPhantomMirrorPod {
		return []string{}, nil
	}
	myTargets := rt.doubleBlindVotes[userID]
	out := make([]string, 0, len(myTargets))
	for tid := range myTargets {
		if peerVotes, ok := rt.doubleBlindVotes[tid]; ok {
			if _, mutual := peerVotes[userID]; mutual {
				out = append(out, tid)
			}
		}
	}
	sort.Strings(out)
	return out, nil
}

// ReapExpiredPods transitions expired active pods into 90s GRACE_RESONATE and permanently wipes
// grace-expired pods from Valkey L2 & Go RAM (leaving 0 bytes of chat, media keys, or unilateral votes!).
func (e *EphemeralPodEngine) ReapExpiredPods(nowUnixMs int64) (gracePods []contracts.CollisionPodRoom, summaries []PodEndgameSummary) {
	e.mu.Lock()
	var toDestroy []string
	for podID, rt := range e.pods {
		prevState := rt.room.State
		e.advanceLifecycleIfDueLocked(rt, nowUnixMs)
		if prevState != contracts.POD_LIFECYCLE_STATE_GRACE_RESONATE &&
			rt.room.State == contracts.POD_LIFECYCLE_STATE_GRACE_RESONATE {
			gracePods = append(gracePods, projectClientRoom(rt.room))
		}
		if rt.room.State == contracts.POD_LIFECYCLE_STATE_DESTROYED {
			toDestroy = append(toDestroy, podID)
		}
	}

	for _, podID := range toDestroy {
		if sum, ok := e.destroyPodLocked(podID, nowUnixMs); ok {
			summaries = append(summaries, sum)
		}
	}
	activeCount := int64(len(e.pods))
	e.mu.Unlock()

	e.emitDestroyedSummaries(summaries, activeCount, nowUnixMs)
	return gracePods, summaries
}

// FinalizeAndReapPodNow resolves double-blind mutual Resonates and wipes 100% of pod state immediately.
func (e *EphemeralPodEngine) FinalizeAndReapPodNow(podID string, nowUnixMs int64) (PodEndgameSummary, map[string][]string, []string, error) {
	e.mu.Lock()
	rt, ok := e.pods[podID]
	if !ok {
		e.mu.Unlock()
		return PodEndgameSummary{}, nil, nil, ErrPodNotFound
	}
	members := append([]string(nil), rt.room.MemberUserIds...)
	perUserMutual := make(map[string][]string, len(members))
	for _, uid := range members {
		perUserMutual[uid] = []string{}
	}
	summary, _ := e.destroyPodLocked(podID, nowUnixMs)
	activeCount := int64(len(e.pods))
	e.mu.Unlock()

	for _, pair := range summary.MutualSparkPairs {
		perUserMutual[pair.UserAID] = append(perUserMutual[pair.UserAID], pair.UserBID)
		perUserMutual[pair.UserBID] = append(perUserMutual[pair.UserBID], pair.UserAID)
	}

	e.emitDestroyedSummaries([]PodEndgameSummary{summary}, activeCount, nowUnixMs)
	return summary, perUserMutual, members, nil
}

// InspectZeroByteResidual verifies that 0 bytes remain in Go RAM or Valkey L2 for a destroyed pod (Gate 06 proof).
func (e *EphemeralPodEngine) InspectZeroByteResidual(podID string, nowUnixMs int64) int {
	e.mu.RLock()
	_, inRam := e.pods[podID]
	e.mu.RUnlock()
	if inRam {
		return 1
	}
	if _, inRoom := e.l2.Get(valkeyRoomKey(podID), nowUnixMs); inRoom {
		return 1
	}
	if _, inStream := e.l2.Get(valkeyStreamKey(podID), nowUnixMs); inStream {
		return 1
	}
	if _, inVotes := e.l2.Get(valkeyVotesKey(podID), nowUnixMs); inVotes {
		return 1
	}
	return 0
}

// PurgeShreddedUser wipes a crypto-shredded user's membership, ephemeral pod messages, and votes in 0ms.
func (e *EphemeralPodEngine) PurgeShreddedUser(userID string, nowUnixMs int64) {
	var emptiedSummaries []PodEndgameSummary
	e.mu.Lock()
	for podID, rt := range e.pods {
		if !hasMember(rt.room.MemberUserIds, userID) {
			continue
		}
		delete(rt.holdersLastSeenMs, userID)
		delete(rt.lastHapticByUserMs, userID)
		delete(rt.mutedUntilUnixMs, userID)
		delete(rt.toxicityFlagsByUser, userID)
		delete(rt.messagesSentByUser, userID)
		delete(rt.doubleBlindVotes, userID)
		for _, targets := range rt.doubleBlindVotes {
			delete(targets, userID)
		}
		rt.allHoldStartedUnixMs = 0

		keptMembers := make([]string, 0, len(rt.room.MemberUserIds))
		for _, m := range rt.room.MemberUserIds {
			if m != userID {
				keptMembers = append(keptMembers, m)
			}
		}
		rt.room.MemberUserIds = keptMembers

		keptParticipants := make([]contracts.PodParticipant, 0, len(rt.room.Participants))
		for _, p := range rt.room.Participants {
			if p.UserId != userID {
				keptParticipants = append(keptParticipants, p)
			}
		}
		rt.room.Participants = keptParticipants

		if len(rt.room.MemberUserIds) == 0 {
			if sum, ok := e.destroyPodLocked(podID, nowUnixMs); ok {
				emptiedSummaries = append(emptiedSummaries, sum)
			}
			continue
		}

		ttlMs := maxInt64(1000, rt.graceExpiresAtUnixMs-nowUnixMs)
		e.l2.SetEx(valkeyRoomKey(podID), clonePodRoom(rt.room), ttlMs, nowUnixMs)

		if raw, exists := e.l2.Get(valkeyStreamKey(podID), nowUnixMs); exists {
			if entries, ok := raw.([]EphemeralPodMessage); ok {
				kept := make([]EphemeralPodMessage, 0, len(entries))
				for _, ent := range entries {
					if ent.SenderUserID != userID {
						kept = append(kept, ent)
					}
				}
				e.l2.SetEx(valkeyStreamKey(podID), kept, ttlMs, nowUnixMs)
			}
		}
	}
	activeCount := int64(len(e.pods))
	e.mu.Unlock()

	if len(emptiedSummaries) > 0 {
		e.emitDestroyedSummaries(emptiedSummaries, activeCount, nowUnixMs)
	} else {
		e.metrics.ActivePods.Store(activeCount)
	}
}

func (e *EphemeralPodEngine) advanceLifecycleIfDueLocked(rt *podRoomRuntime, nowUnixMs int64) {
	if nowUnixMs >= rt.graceExpiresAtUnixMs {
		rt.room.State = contracts.POD_LIFECYCLE_STATE_DESTROYED
		return
	}
	if nowUnixMs >= rt.room.ExpiresAtUnixMs &&
		(rt.room.State == contracts.POD_LIFECYCLE_STATE_ACTIVE ||
			rt.room.State == contracts.POD_LIFECYCLE_STATE_QUORUM_EXTENDED) {
		rt.room.State = contracts.POD_LIFECYCLE_STATE_GRACE_RESONATE
	}
}

func (e *EphemeralPodEngine) destroyPodLocked(podID string, nowUnixMs int64) (PodEndgameSummary, bool) {
	rt, ok := e.pods[podID]
	if !ok {
		return PodEndgameSummary{}, false
	}

	members := rt.room.MemberUserIds
	mutualPairs := make([]MutualSparkPair, 0)
	mutualCountByUser := make(map[string]int, len(members))

	// Resolve symmetric Double-Blind Resonates (suppressed if IsPhantomMirrorPod so troll rings don't mint authentic Sparks)
	if !rt.room.IsPhantomMirrorPod {
		for i := 0; i < len(members); i++ {
			uA := members[i]
			votesA := rt.doubleBlindVotes[uA]
			for j := i + 1; j < len(members); j++ {
				uB := members[j]
				votesB := rt.doubleBlindVotes[uB]
				if votesA != nil && votesB != nil {
					_, aLikesB := votesA[uB]
					_, bLikesA := votesB[uA]
					if aLikesB && bLikesA {
						pair := canonicalSparkPair(uA, uB)
						mutualPairs = append(mutualPairs, pair)
						mutualCountByUser[uA]++
						mutualCountByUser[uB]++
					}
				}
			}
		}
	}

	deltas := make([]ParticipantEndgameDelta, 0, len(members))
	for _, uid := range members {
		deltas = append(deltas, ParticipantEndgameDelta{
			UserID:               uid,
			PodsParticipatedInc:  1,
			ResonatesCastCount:   len(rt.doubleBlindVotes[uid]),
			MutualResonatesCount: mutualCountByUser[uid],
			ParticipatedQuorum:   rt.quorumEverLocked,
			ToxicityFlagsCount:   rt.toxicityFlagsByUser[uid],
		})
	}

	// Hard zero-byte wipe across Go RAM & Valkey L2
	for k := range rt.doubleBlindVotes {
		delete(rt.doubleBlindVotes, k)
	}
	for k := range rt.notifiedMutualPairs {
		delete(rt.notifiedMutualPairs, k)
	}
	delete(e.pods, podID)
	e.l2.Delete(valkeyRoomKey(podID))
	e.l2.Delete(valkeyStreamKey(podID))
	e.l2.Delete(valkeyVotesKey(podID))
	e.l2.DeleteByPrefix("pod:glimpse:" + podID + ":")

	return PodEndgameSummary{
		PodID:                podID,
		IsPhantomMirrorPod:   rt.room.IsPhantomMirrorPod,
		QuorumExtended:       rt.quorumEverLocked,
		MutualSparkPairs:     mutualPairs,
		ParticipantDeltas:    deltas,
		DestroyedAtUnixMs:    nowUnixMs,
		RemainingPodBytesRam: 0,
	}, true
}

func (e *EphemeralPodEngine) verifyOnDeviceNsfwProof(
	userID string,
	proof *ingestion.OnDeviceNsfwProof,
	nowUnixMs int64,
) bool {
	return ingestion.VerifyOnDeviceNsfwProof(e.nsfwSecret, e.l2, userID, proof, nowUnixMs) == nil
}

func canonicalSparkPair(a, b string) MutualSparkPair {
	if a < b {
		return MutualSparkPair{UserAID: a, UserBID: b}
	}
	return MutualSparkPair{UserAID: b, UserBID: a}
}

func projectClientRoom(room contracts.CollisionPodRoom) contracts.CollisionPodRoom {
	projected := clonePodRoom(room)
	if projected.IsPhantomMirrorPod {
		projected.IsPhantomMirrorPod = false
		if projected.HypergraphChemistryScore < 0.74 {
			h := fnv.New32a()
			_, _ = h.Write([]byte("mirror-chem:" + room.PodId))
			jitter := float64(h.Sum32()%91) / 1000.0
			projected.HypergraphChemistryScore = math.Round((0.758+jitter)*10000.0) / 10000.0
		}
	}
	return projected
}

func hasMember(members []string, userID string) bool {
	for _, m := range members {
		if m == userID {
			return true
		}
	}
	return false
}

func newEntryID() string {
	var b [8]byte
	_, _ = rand.Read(b[:])
	return "pmsg_" + hex.EncodeToString(b[:])
}

func maxInt64(a, b int64) int64 {
	if a > b {
		return a
	}
	return b
}
