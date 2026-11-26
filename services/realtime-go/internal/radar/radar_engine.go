package radar

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"sync"

	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/cache"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/contracts"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/corecrypto"
)

const (
	capsuleTTLMs      int64 = 45 * 60 * 1000
	unlockLeaseTTLMs  int64 = 15 * 60 * 1000
	maxCheckinAgeMs   int64 = 30 * 1000
	maxTrackedCells   int   = 10000
)

var (
	ErrHoldDurationInsufficient = errors.New("RADAR_HOLD_DURATION_INSUFFICIENT_MIN_3000MS")
	ErrInvalidCheckinTicket     = errors.New("RADAR_CHECKIN_TICKET_INVALID_OR_EXPIRED")
	ErrCheckinTicketReplayed    = errors.New("RADAR_CHECKIN_TICKET_ALREADY_CONSUMED")
	ErrCheckinOutOfRange        = errors.New("RADAR_CHECKIN_ATTESTED_PRESENCE_TOO_FAR")
)

type activeCapsule struct {
	capsuleID     string
	spatialCellID string
	modality      contracts.FlareMediaModality
	campusDomain  string
	fullTopic     string
	memberIDs     map[string]struct{}
	expiresUnixMs int64
}

type CuriosityCheckinChallenge struct {
	CheckinTicket    string `json:"checkinTicket"`
	SpatialCellID    string `json:"spatialCellId"`
	RequiredHoldMs   int64  `json:"requiredHoldMs"`
	StartedAtUnixMs  int64  `json:"startedAtUnixMs"`
	ExpiresAtUnixMs  int64  `json:"expiresAtUnixMs"`
}

// SpatialRadarEngine powers Surface 01 (3D FH3 Hexagonal Radar) and enforces the
// 3-Second Mutual Curiosity Reality Gate so passive lurkers never read raw topics for free.
type SpatialRadarEngine struct {
	mu            sync.RWMutex
	byCell        map[string]map[string]*activeCapsule
	secretBytes   []byte
	requiredHold  int64
	l2            *cache.ValkeyL2Store
}

func NewSpatialRadarEngine(secretHex string, requiredHoldMs int64, l2 *cache.ValkeyL2Store) (*SpatialRadarEngine, error) {
	sec, err := hex.DecodeString(secretHex)
	if err != nil || len(sec) < 16 {
		return nil, errors.New("invalid radar secret")
	}
	if requiredHoldMs <= 0 {
		requiredHoldMs = 3000
	}
	return &SpatialRadarEngine{
		byCell:       make(map[string]map[string]*activeCapsule),
		secretBytes:  sec,
		requiredHold: requiredHoldMs,
		l2:           l2,
	}, nil
}

func (e *SpatialRadarEngine) UpsertFlareIntoCapsule(sub contracts.FlareDropSubmission, nowUnixMs int64) contracts.CuriosityCapsuleSummary {
	e.mu.Lock()
	defer e.mu.Unlock()

	if len(e.byCell) >= maxTrackedCells {
		for cid, bkt := range e.byCell {
			for id, item := range bkt {
				if item.expiresUnixMs <= nowUnixMs {
					delete(bkt, id)
				}
			}
			if len(bkt) == 0 {
				delete(e.byCell, cid)
			}
		}
		if _, exists := e.byCell[sub.SpatialCellId]; !exists && len(e.byCell) >= maxTrackedCells {
			for cid := range e.byCell {
				delete(e.byCell, cid)
				break
			}
		}
	}

	cellBucket := e.byCell[sub.SpatialCellId]
	if cellBucket == nil {
		cellBucket = make(map[string]*activeCapsule)
		e.byCell[sub.SpatialCellId] = cellBucket
	}

	// Sweep expired capsules in this cell lazily
	for id, capItem := range cellBucket {
		if capItem.expiresUnixMs <= nowUnixMs {
			delete(cellBucket, id)
		}
	}

	capsuleKey := fmt.Sprintf("cap_%s_%d_%s", sub.SpatialCellId, sub.RequestedRing, sub.CampusDomain)
	cur, exists := cellBucket[capsuleKey]
	if !exists {
		topic := sub.LiveText
		if topic == "" {
			topic = defaultModalityHeadline(sub.Modality)
		}
		cur = &activeCapsule{
			capsuleID:     capsuleKey,
			spatialCellID: sub.SpatialCellId,
			modality:      sub.Modality,
			campusDomain:  sub.CampusDomain,
			fullTopic:     topic,
			memberIDs:     map[string]struct{}{sub.UserId: {}},
			expiresUnixMs: nowUnixMs + capsuleTTLMs,
		}
		cellBucket[capsuleKey] = cur
	} else {
		cur.memberIDs[sub.UserId] = struct{}{}
		cur.expiresUnixMs = nowUnixMs + capsuleTTLMs
		if sub.LiveText != "" && cur.fullTopic == defaultModalityHeadline(cur.modality) {
			cur.fullTopic = sub.LiveText
		}
	}

	return e.projectSummary(cur, false)
}

func (e *SpatialRadarEngine) QueryKRingCapsules(
	viewerUserID string,
	viewerCampusDomain string,
	centerCellID string,
	kRingRadius int,
	nowUnixMs int64,
) ([]contracts.CuriosityCapsuleSummary, error) {
	center, err := corecrypto.ParseHexCellID(centerCellID)
	if err != nil {
		return nil, err
	}
	if kRingRadius < 0 {
		kRingRadius = 1
	}
	if kRingRadius > 3 {
		kRingRadius = 3
	}
	neighbors := corecrypto.HexKRing(center, kRingRadius)

	e.mu.RLock()
	defer e.mu.RUnlock()

	out := make([]contracts.CuriosityCapsuleSummary, 0, len(neighbors))
	for _, cell := range neighbors {
		// Non-transitive per-cell lease check: CompleteCuriosityUnlock explicitly writes kRing(1)
		// around the checked-in cell, so querying k=3 on a border cell never leaks kRing(4) topics!
		cellUnlocked := e.HasActiveUnlockLease(viewerUserID, cell.CellID, nowUnixMs)
		bucket := e.byCell[cell.CellID]
		for _, capItem := range bucket {
			if capItem.expiresUnixMs <= nowUnixMs || len(capItem.memberIDs) == 0 {
				continue
			}
			// Strict Campus Ring isolation: invisible unless viewer holds matching .edu / .ca domain
			if capItem.campusDomain != "" && capItem.campusDomain != viewerCampusDomain {
				continue
			}
			out = append(out, e.projectSummary(capItem, cellUnlocked))
		}
	}
	return out, nil
}

// BeginCuriosityCheckin verifies live attested physical presence within kRing(2) of targetCellID
// before starting the server-timed 3-second hold required to unlock nearby topics.
func (e *SpatialRadarEngine) BeginCuriosityCheckin(
	userID, targetCellID string,
	attestedLat, attestedLng float64,
	challengeNonce string,
	capturedAtUnixMs, nowUnixMs int64,
	attestationSecretHex string,
) (CuriosityCheckinChallenge, error) {
	if userID == "" || strings.ContainsAny(userID, "|:") {
		return CuriosityCheckinChallenge{}, errors.New("RADAR_CHECKIN_USER_ID_INVALID")
	}
	parsedTarget, err := corecrypto.ParseHexCellID(targetCellID)
	if err != nil {
		return CuriosityCheckinChallenge{}, err
	}
	ageMs := nowUnixMs - capturedAtUnixMs
	if ageMs < -2000 || ageMs > 10000 {
		return CuriosityCheckinChallenge{}, errors.New("RADAR_CHECKIN_CAPTURE_STALE")
	}
	if !corecrypto.VerifyAttestationChallenge(attestationSecretHex, challengeNonce, userID, 15000, nowUnixMs) {
		return CuriosityCheckinChallenge{}, errors.New("RADAR_CHECKIN_ATTESTATION_INVALID")
	}
	if !e.l2.SetNX("nonce:radar:"+challengeNonce, 1, 20000, nowUnixMs) {
		return CuriosityCheckinChallenge{}, errors.New("RADAR_CHECKIN_CHALLENGE_REPLAYED")
	}

	viewerCell, err := corecrypto.LatLngToHexCell(attestedLat, attestedLng, parsedTarget.Resolution)
	if err != nil {
		return CuriosityCheckinChallenge{}, err
	}
	inNeighborhood := false
	for _, neighbor := range corecrypto.HexKRing(viewerCell, 2) {
		if neighbor.CellID == parsedTarget.CellID {
			inNeighborhood = true
			break
		}
	}
	if !inNeighborhood {
		return CuriosityCheckinChallenge{}, ErrCheckinOutOfRange
	}

	var nonce [10]byte
	if _, err := rand.Read(nonce[:]); err != nil {
		return CuriosityCheckinChallenge{}, err
	}
	nonceHex := hex.EncodeToString(nonce[:])
	payload := fmt.Sprintf("%s|%s|%d|%s", userID, parsedTarget.CellID, nowUnixMs, nonceHex)
	sig := e.signTicket(payload)

	return CuriosityCheckinChallenge{
		CheckinTicket:   fmt.Sprintf("%s|%s", payload, sig),
		SpatialCellID:   parsedTarget.CellID,
		RequiredHoldMs:  e.requiredHold,
		StartedAtUnixMs: nowUnixMs,
		ExpiresAtUnixMs: nowUnixMs + maxCheckinAgeMs,
	}, nil
}

// CompleteCuriosityUnlock verifies that >= 3000ms genuinely elapsed on the server clock
// since BeginCuriosityCheckin before granting a 15-minute FH3 neighborhood unlock lease.
func (e *SpatialRadarEngine) CompleteCuriosityUnlock(
	userID, checkinTicket string,
	nowUnixMs int64,
) (unlockedCellID string, leaseExpiresUnixMs int64, err error) {
	parts := strings.Split(checkinTicket, "|")
	if len(parts) != 5 {
		return "", 0, ErrInvalidCheckinTicket
	}
	ticketUserID, cellID, startRaw, nonceHex, providedSig := parts[0], parts[1], parts[2], parts[3], parts[4]
	if ticketUserID != userID || cellID == "" || nonceHex == "" {
		return "", 0, ErrInvalidCheckinTicket
	}
	startedUnixMs, err := strconv.ParseInt(startRaw, 10, 64)
	if err != nil {
		return "", 0, ErrInvalidCheckinTicket
	}

	payload := fmt.Sprintf("%s|%s|%s|%s", ticketUserID, cellID, startRaw, nonceHex)
	expectedSig := e.signTicket(payload)
	if !corecrypto.ConstantTimeTokenEqual(expectedSig, providedSig) {
		return "", 0, ErrInvalidCheckinTicket
	}

	elapsedMs := nowUnixMs - startedUnixMs
	if elapsedMs > maxCheckinAgeMs || elapsedMs < -1000 {
		return "", 0, ErrInvalidCheckinTicket
	}
	if elapsedMs < e.requiredHold {
		return "", 0, ErrHoldDurationInsufficient
	}

	if !e.l2.SetNX("radar:ticket:"+nonceHex, 1, maxCheckinAgeMs+5000, nowUnixMs) {
		return "", 0, ErrCheckinTicketReplayed
	}

	// Grant unlock lease across the kRing(1) neighborhood around cellID
	center, err := corecrypto.ParseHexCellID(cellID)
	if err != nil {
		return "", 0, ErrInvalidCheckinTicket
	}
	for _, neighbor := range corecrypto.HexKRing(center, 1) {
		e.l2.SetEx(unlockLeaseKey(userID, neighbor.CellID), true, unlockLeaseTTLMs, nowUnixMs)
	}
	return center.CellID, nowUnixMs + unlockLeaseTTLMs, nil
}

func (e *SpatialRadarEngine) HasActiveUnlockLease(userID, cellID string, nowUnixMs int64) bool {
	if userID == "" || cellID == "" {
		return false
	}
	_, ok := e.l2.Get(unlockLeaseKey(userID, cellID), nowUnixMs)
	return ok
}

func (e *SpatialRadarEngine) PurgeShreddedUser(userID string) {
	if userID == "" {
		return
	}
	e.l2.DeleteByPrefix("radar:unlock:" + userID + ":")

	e.mu.Lock()
	defer e.mu.Unlock()
	for cellID, bucket := range e.byCell {
		for capID, item := range bucket {
			delete(item.memberIDs, userID)
			if len(item.memberIDs) == 0 {
				delete(bucket, capID)
			}
		}
		if len(bucket) == 0 {
			delete(e.byCell, cellID)
		}
	}
}

func (e *SpatialRadarEngine) projectSummary(c *activeCapsule, isUnlocked bool) contracts.CuriosityCapsuleSummary {
	count := int32(len(c.memberIDs))
	masked := fmt.Sprintf("%s · %d live nearby — Hold 3s to unlock", modalityBadge(c.modality), count)
	unlockedTopic := ""
	if isUnlocked {
		unlockedTopic = c.fullTopic
	}
	return contracts.CuriosityCapsuleSummary{
		CapsuleId:              c.capsuleID,
		SpatialCellId:          c.spatialCellID,
		ActiveParticipantCount: count,
		MaskedTeaser:           masked,
		UnlockedTopic:          unlockedTopic,
		IsUnlockedForViewer:    isUnlocked,
		ExpiresAtUnixMs:        c.expiresUnixMs,
	}
}

func (e *SpatialRadarEngine) signTicket(payload string) string {
	m := hmac.New(sha256.New, e.secretBytes)
	_, _ = m.Write([]byte("radar-gate:v1:" + payload))
	return hex.EncodeToString(m.Sum(nil))
}

func unlockLeaseKey(userID, cellID string) string {
	return "radar:unlock:" + userID + ":" + cellID
}

func modalityBadge(m contracts.FlareMediaModality) string {
	switch m {
	case contracts.FLARE_MEDIA_MODALITY_WAVEFORM_VOICE:
		return "Live Voice Capsule"
	case contracts.FLARE_MEDIA_MODALITY_DUAL_LIVE_LENS:
		return "Dual Live Lens Capsule"
	default:
		return "Live Kinetic Capsule"
	}
}

func defaultModalityHeadline(m contracts.FlareMediaModality) string {
	switch m {
	case contracts.FLARE_MEDIA_MODALITY_WAVEFORM_VOICE:
		return "Spontaneous 6s voice drop"
	case contracts.FLARE_MEDIA_MODALITY_DUAL_LIVE_LENS:
		return "Live dual-camera moment"
	default:
		return "Live neighborhood flare"
	}
}
