package serendipity

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"math"
	"strings"
	"sync"

	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/cache"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/corecrypto"
)

const (
	GlitchResolution     = 10              // ~4.5m micro-hex (<15ft precision)
	GlitchEpochSeconds   = 12 * 3600       // 12-hour rotating window
	GlitchTtlMs          = 12 * 3600 * 1000 // 12-hour TTL in Valkey L2
	MaxSoundtrackOffset  = 5               // ±5s playback window
	SoundtrackTtlMs      = 60 * 1000       // 60-second playback window
	PodPassTtlMs         = 60 * 1000       // 60-second self-destructing pass
)

type GlitchBeaconEntry struct {
	UserID            string `json:"userId"`
	GlitchToken       string `json:"glitchToken"`
	CellID            string `json:"cellId"`
	EpochSlot         int64  `json:"epochSlot"`
	RecordedAtUnixMs  int64  `json:"recordedAtUnixMs"`
}

type GlitchDiscoveryResult struct {
	GlitchID          string `json:"glitchId"`
	UserAID           string `json:"userAId"`
	UserBID           string `json:"userBId"`
	SpatialCellID     string `json:"spatialCellId"`
	EpochSlot         int64  `json:"epochSlot"`
	TimeDeltaMs       int64  `json:"timeDeltaMs"`
	DiscoveredAtUnixMs int64 `json:"discoveredAtUnixMs"`
}

type TrackListenerState struct {
	UserID           string `json:"userId"`
	ISRC             string `json:"isrc"`
	OffsetSec        int32  `json:"offsetSec"`
	ReportedAtUnixMs int64  `json:"reportedAtUnixMs"`
}

type SoundtrackMatchResult struct {
	SyncID          string `json:"syncId"`
	UserAID         string `json:"userAId"`
	UserBID         string `json:"userBId"`
	ISRC            string `json:"isrc"`
	TrackOffsetSec  int32  `json:"trackOffsetSec"`
	OffsetDeltaSec  int32  `json:"offsetDeltaSec"`
	MatchedAtUnixMs int64  `json:"matchedAtUnixMs"`
}

type ShowdownVoteResult struct {
	ShowdownID         string  `json:"showdownId"`
	VotesA             int32   `json:"votesA"`
	VotesB             int32   `json:"votesB"`
	GoldenSplitBalance float64 `json:"goldenSplitBalance"`
	IsGoldenSplit      bool    `json:"isGoldenSplit"`
}

type PodPassResult struct {
	PassID          string `json:"passId"`
	IssuerUserID    string `json:"issuerUserId"`
	TargetPodID     string `json:"targetPodId"`
	PassToken       string `json:"passToken,omitempty"`
	PassTokenHash   string `json:"passTokenHash"`
	ExpiresAtUnixMs int64  `json:"expiresAtUnixMs"`
	IsRedeemed      bool   `json:"isRedeemed"`
}

type SerendipityEngine struct {
	mu           sync.RWMutex
	l2           *cache.ValkeyL2Store
	nats         *cache.NatsMeshBridge
	masterKeyHex string

	// In-memory indexes for fast real-time matching
	glitchIndex     map[string][]GlitchBeaconEntry
	soundtrackIndex map[string][]TrackListenerState
	showdowns       map[string]*ShowdownVoteResult
	votedUsers      map[string]bool // "showdownId:userId" -> true
	podPasses       map[string]*PodPassResult
}

func NewSerendipityEngine(l2 *cache.ValkeyL2Store, nats *cache.NatsMeshBridge, masterKeyHex string) *SerendipityEngine {
	return &SerendipityEngine{
		l2:              l2,
		nats:            nats,
		masterKeyHex:    masterKeyHex,
		glitchIndex:     make(map[string][]GlitchBeaconEntry),
		soundtrackIndex: make(map[string][]TrackListenerState),
		showdowns:       make(map[string]*ShowdownVoteResult),
		votedUsers:      make(map[string]bool),
		podPasses:       make(map[string]*PodPassResult),
	}
}

func DeriveGlitchEpochSlot(unixMs int64) int64 {
	return unixMs / (GlitchEpochSeconds * 1000)
}

func ComputeGlitchBeaconToken(masterKeyHex string, epochSlot int64, cellID string) (string, error) {
	keyBytes, err := hex.DecodeString(strings.TrimSpace(masterKeyHex))
	if err != nil || len(keyBytes) < 32 {
		return "", errors.New("master key must be valid hex of at least 32 bytes")
	}

	epochHmac := hmac.New(sha256.New, keyBytes)
	epochHmac.Write([]byte(fmt.Sprintf("flare-glitch-epoch:v1:%d", epochSlot)))
	epochKey := epochHmac.Sum(nil)

	cellHmac := hmac.New(sha256.New, epochKey)
	cellHmac.Write([]byte(fmt.Sprintf("cell:%s", cellID)))
	return hex.EncodeToString(cellHmac.Sum(nil)), nil
}

func NormalizeISRC(isrc string) (string, error) {
	cleaned := strings.ToUpper(strings.TrimSpace(isrc))
	var sb strings.Builder
	for _, r := range cleaned {
		if (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') {
			sb.WriteRune(r)
		}
	}
	res := sb.String()
	if len(res) != 12 {
		return "", fmt.Errorf("invalid ISRC: expected 12 alphanumeric characters, got %d", len(res))
	}
	return res, nil
}

func (e *SerendipityEngine) RecordGlitchBeacon(
	userID string,
	lat, lng float64,
	nowUnixMs int64,
) (*GlitchDiscoveryResult, error) {
	if userID == "" {
		return nil, errors.New("userId must not be empty")
	}

	cell, err := corecrypto.LatLngToHexCell(lat, lng, GlitchResolution)
	if err != nil {
		return nil, fmt.Errorf("glitch spatial projection failed: %w", err)
	}

	epochSlot := DeriveGlitchEpochSlot(nowUnixMs)
	token, err := ComputeGlitchBeaconToken(e.masterKeyHex, epochSlot, cell.CellID)
	if err != nil {
		return nil, err
	}

	e.mu.Lock()
	defer e.mu.Unlock()

	entry := GlitchBeaconEntry{
		UserID:           userID,
		GlitchToken:      token,
		CellID:           cell.CellID,
		EpochSlot:        epochSlot,
		RecordedAtUnixMs: nowUnixMs,
	}

	existing := e.glitchIndex[token]
	var discovery *GlitchDiscoveryResult

	for _, prior := range existing {
		if prior.UserID != userID && prior.EpochSlot == epochSlot {
			uA, uB := prior.UserID, userID
			if uB < uA {
				uA, uB = uB, uA
			}
			timeDelta := nowUnixMs - prior.RecordedAtUnixMs
			if timeDelta < 0 {
				timeDelta = -timeDelta
			}

			glitchID := fmt.Sprintf("glitch:%s:%s:%s", token[:16], uA, uB)
			discovery = &GlitchDiscoveryResult{
				GlitchID:          glitchID,
				UserAID:           uA,
				UserBID:           uB,
				SpatialCellID:     cell.CellID,
				EpochSlot:         epochSlot,
				TimeDeltaMs:       timeDelta,
				DiscoveredAtUnixMs: nowUnixMs,
			}

			if e.nats != nil {
				e.nats.Publish("flare.orbit.glitch.discovered", glitchID, discovery, nowUnixMs)
			}
			break
		}
	}

	e.glitchIndex[token] = append(existing, entry)
	if e.l2 != nil {
		e.l2.SetEx("glitch:beacon:"+token, entry, GlitchTtlMs, nowUnixMs)
	}

	return discovery, nil
}

func (e *SerendipityEngine) RecordPlayback(
	userID string,
	rawIsrc string,
	offsetSec int32,
	nowUnixMs int64,
) (*SoundtrackMatchResult, error) {
	isrc, err := NormalizeISRC(rawIsrc)
	if err != nil {
		return nil, err
	}
	if offsetSec < 0 || offsetSec > 86400 {
		return nil, errors.New("offsetSec must be between 0 and 86400")
	}

	e.mu.Lock()
	defer e.mu.Unlock()

	entry := TrackListenerState{
		UserID:           userID,
		ISRC:             isrc,
		OffsetSec:        offsetSec,
		ReportedAtUnixMs: nowUnixMs,
	}

	active := e.soundtrackIndex[isrc]
	var match *SoundtrackMatchResult
	var freshList []TrackListenerState

	for _, listener := range active {
		// Prune entries older than SoundtrackTtlMs
		if nowUnixMs-listener.ReportedAtUnixMs > SoundtrackTtlMs {
			continue
		}
		freshList = append(freshList, listener)

		if listener.UserID != userID {
			delta := offsetSec - listener.OffsetSec
			if delta < 0 {
				delta = -delta
			}
			if delta <= MaxSoundtrackOffset && match == nil {
				uA, uB := listener.UserID, userID
				if uB < uA {
					uA, uB = uB, uA
				}
				syncID := fmt.Sprintf("sync:%s:%s:%s", isrc, uA, uB)
				match = &SoundtrackMatchResult{
					SyncID:          syncID,
					UserAID:         uA,
					UserBID:         uB,
					ISRC:            isrc,
					TrackOffsetSec:  offsetSec,
					OffsetDeltaSec:  delta,
					MatchedAtUnixMs: nowUnixMs,
				}
				if e.nats != nil {
					e.nats.Publish("flare.soundtrack.synced", syncID, match, nowUnixMs)
				}
			}
		}
	}

	freshList = append(freshList, entry)
	e.soundtrackIndex[isrc] = freshList

	return match, nil
}

func ComputeBetaBinomialGoldenSplit(votesA, votesB int32, priorAlpha, priorBeta float64) (float64, bool) {
	safeA := float64(votesA)
	safeB := float64(votesB)
	if safeA < 0 {
		safeA = 0
	}
	if safeB < 0 {
		safeB = 0
	}
	total := safeA + safeB

	posteriorA := (safeA + priorAlpha) / (total + priorAlpha + priorBeta)
	dev := math.Abs(posteriorA - 0.5)
	balance := math.Max(0.0, math.Min(1.0, 1.0-dev*4.0))
	isGolden := posteriorA >= 0.45 && posteriorA <= 0.55

	return math.Round(balance*1000) / 1000, isGolden
}

func (e *SerendipityEngine) CastShowdownVote(
	showdownID, userID, districtID, choice string,
	nowUnixMs int64,
) (*ShowdownVoteResult, error) {
	e.mu.Lock()
	defer e.mu.Unlock()

	voteKey := fmt.Sprintf("%s:%s", showdownID, userID)
	if e.votedUsers[voteKey] {
		return nil, errors.New("user has already voted in this showdown")
	}

	st, exists := e.showdowns[showdownID]
	if !exists {
		st = &ShowdownVoteResult{
			ShowdownID:         showdownID,
			VotesA:             0,
			VotesB:             0,
			GoldenSplitBalance: 1.0,
			IsGoldenSplit:      true,
		}
	}

	cleanChoice := strings.ToUpper(strings.TrimSpace(choice))
	if cleanChoice == "A" {
		st.VotesA++
	} else if cleanChoice == "B" {
		st.VotesB++
	} else {
		return nil, errors.New("invalid vote choice: must be A or B")
	}

	bal, isGolden := ComputeBetaBinomialGoldenSplit(st.VotesA, st.VotesB, 10, 10)
	st.GoldenSplitBalance = bal
	st.IsGoldenSplit = isGolden

	e.votedUsers[voteKey] = true
	e.showdowns[showdownID] = st

	snapshot := *st
	if e.nats != nil {
		e.nats.Publish("flare.showdown.countdown", showdownID, &snapshot, nowUnixMs)
	}

	return &snapshot, nil
}

func (e *SerendipityEngine) GeneratePodPass(
	issuerUserID, targetPodID string,
	nowUnixMs int64,
) (*PodPassResult, error) {
	if issuerUserID == "" || targetPodID == "" {
		return nil, errors.New("issuer and podId required")
	}

	passBytes := make([]byte, 8)
	if _, err := rand.Read(passBytes); err != nil {
		return nil, err
	}
	passID := fmt.Sprintf("pass:%s", hex.EncodeToString(passBytes))

	secretBytes := make([]byte, 16)
	if _, err := rand.Read(secretBytes); err != nil {
		return nil, err
	}
	rawToken := fmt.Sprintf("flare_pass_%s", hex.EncodeToString(secretBytes))
	tokenHashSum := sha256.Sum256([]byte(rawToken))
	tokenHash := hex.EncodeToString(tokenHashSum[:])

	res := &PodPassResult{
		PassID:          passID,
		IssuerUserID:    issuerUserID,
		TargetPodID:     targetPodID,
		PassToken:       rawToken,
		PassTokenHash:   tokenHash,
		ExpiresAtUnixMs: nowUnixMs + PodPassTtlMs,
		IsRedeemed:      false,
	}

	e.mu.Lock()
	e.podPasses[tokenHash] = res
	e.mu.Unlock()

	return res, nil
}

func (e *SerendipityEngine) RedeemPodPass(
	rawToken, redeemerUserID string,
	nowUnixMs int64,
) (*PodPassResult, error) {
	tokenHashSum := sha256.Sum256([]byte(strings.TrimSpace(rawToken)))
	tokenHash := hex.EncodeToString(tokenHashSum[:])

	e.mu.Lock()
	defer e.mu.Unlock()

	pass, exists := e.podPasses[tokenHash]
	if !exists {
		return nil, errors.New("pass not found")
	}
	if pass.IsRedeemed {
		return nil, errors.New("pass has already been redeemed")
	}
	if nowUnixMs > pass.ExpiresAtUnixMs {
		return nil, errors.New("pass has expired")
	}

	pass.IsRedeemed = true
	snapshot := *pass
	return &snapshot, nil
}

// PurgeShreddedUser removes all ephemeral serendipity beacons, soundtrack state, and pod passes for a shredded user.
func (e *SerendipityEngine) PurgeShreddedUser(userID string) {
	if userID == "" {
		return
	}
	e.mu.Lock()
	defer e.mu.Unlock()

	for token, list := range e.glitchIndex {
		filtered := list[:0]
		for _, entry := range list {
			if entry.UserID != userID {
				filtered = append(filtered, entry)
			}
		}
		if len(filtered) == 0 {
			delete(e.glitchIndex, token)
		} else {
			e.glitchIndex[token] = filtered
		}
	}

	for isrc, list := range e.soundtrackIndex {
		filtered := list[:0]
		for _, entry := range list {
			if entry.UserID != userID {
				filtered = append(filtered, entry)
			}
		}
		if len(filtered) == 0 {
			delete(e.soundtrackIndex, isrc)
		} else {
			e.soundtrackIndex[isrc] = filtered
		}
	}

	for hash, pass := range e.podPasses {
		if pass.IssuerUserID == userID {
			delete(e.podPasses, hash)
		}
	}
}
