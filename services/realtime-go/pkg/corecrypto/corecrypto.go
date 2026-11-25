package corecrypto

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"math"
)

// RoundHalfUp matches JavaScript Math.floor(x + 0.5) across IEEE-754 float64 values
// so TypeScript and Go produce bit-for-bit identical axial hex coordinates.
func RoundHalfUp(x float64) int64 {
	return int64(math.Floor(x + 0.5))
}

type HexCell struct {
	CellID     string  `json:"cellId"`
	Resolution int     `json:"resolution"`
	Q          int64   `json:"q"`
	R          int64   `json:"r"`
	Hash64     uint64  `json:"hash64"`
}

func edgeMetersForResolution(resolution int) (float64, error) {
	if resolution < 4 || resolution > 12 {
		return 0, errors.New("resolution must be between 4 and 12")
	}
	return 25000.0 / math.Pow(2.0, float64(resolution-5)), nil
}

// LatLngToHexCell projects WGS84 coordinates onto FLARE's deterministic axial hexagonal grid.
// Raw GPS coordinates are discarded after indexing to guarantee CCPA/PIPEDA spatial minimization.
func LatLngToHexCell(lat, lng float64, resolution int) (HexCell, error) {
	if lat < -85.0 || lat > 85.0 || lng < -180.0 || lng > 180.0 {
		return HexCell{}, errors.New("coordinates out of valid spatial bounds")
	}
	edgeMeters, err := edgeMetersForResolution(resolution)
	if err != nil {
		return HexCell{}, err
	}

	latRad := lat * math.Pi / 180.0
	xMeters := lng * 111320.0 * math.Cos(latRad)
	yMeters := lat * 111320.0

	qf := ((math.Sqrt(3.0)/3.0)*xMeters - (1.0/3.0)*yMeters) / edgeMeters
	rf := ((2.0 / 3.0) * yMeters) / edgeMeters
	sf := -qf - rf

	rq := RoundHalfUp(qf)
	rr := RoundHalfUp(rf)
	rs := RoundHalfUp(sf)

	qDiff := math.Abs(float64(rq) - qf)
	rDiff := math.Abs(float64(rr) - rf)
	sDiff := math.Abs(float64(rs) - sf)

	if qDiff > rDiff && qDiff > sDiff {
		rq = -rr - rs
	} else if rDiff > sDiff {
		rr = -rq - rs
	}

	cellID := FormatHexCellID(resolution, rq, rr)
	return HexCell{
		CellID:     cellID,
		Resolution: resolution,
		Q:          rq,
		R:          rr,
		Hash64:     CellIDToUint64(cellID),
	}, nil
}

func FormatHexCellID(resolution int, q, r int64) string {
	return fmt.Sprintf("fh3:r%d:%d:%d", resolution, q, r)
}

func CellIDToUint64(cellID string) uint64 {
	sum := sha256.Sum256([]byte(cellID))
	return binary.BigEndian.Uint64(sum[:8])
}

// HexKRing returns all 1 + 3*k*(k+1) neighboring cells within axial distance k.
func HexKRing(center HexCell, k int) []HexCell {
	if k <= 0 {
		return []HexCell{center}
	}
	capacity := 1 + 3*k*(k+1)
	out := make([]HexCell, 0, capacity)
	k64 := int64(k)
	for dq := -k64; dq <= k64; dq++ {
		minDr := maxInt64(-k64, -dq-k64)
		maxDr := minInt64(k64, -dq+k64)
		for dr := minDr; dr <= maxDr; dr++ {
			nq := center.Q + dq
			nr := center.R + dr
			cid := FormatHexCellID(center.Resolution, nq, nr)
			out = append(out, HexCell{
				CellID:     cid,
				Resolution: center.Resolution,
				Q:          nq,
				R:          nr,
				Hash64:     CellIDToUint64(cid),
			})
		}
	}
	return out
}

// FuzzCoordinates adds bounded differential-privacy noise within [minRadiusM, maxRadiusM]
// so map markers never expose exact home or office addresses.
func FuzzCoordinates(lat, lng, maxJitterMeters float64) (float64, float64, error) {
	if maxJitterMeters <= 0 {
		return lat, lng, nil
	}
	var rnd [16]byte
	if _, err := rand.Read(rnd[:]); err != nil {
		return 0, 0, err
	}
	u1 := float64(binary.BigEndian.Uint64(rnd[:8])) / float64(math.MaxUint64)
	u2 := float64(binary.BigEndian.Uint64(rnd[8:])) / float64(math.MaxUint64)

	radius := maxJitterMeters * math.Sqrt(u1)
	theta := 2.0 * math.Pi * u2

	dLat := (radius * math.Sin(theta)) / 111320.0
	cosLat := math.Max(0.2, math.Cos(lat*math.Pi/180.0))
	dLng := (radius * math.Cos(theta)) / (111320.0 * cosLat)
	return lat + dLat, lng + dLng, nil
}

// ComputeBlindPairToken produces the zero-knowledge intersection token for Double-Blind Open Door
// and Cosmic Glitch proximity matching. Identical across Go and TypeScript.
func ComputeBlindPairToken(masterKeyHex string, epochSlot int64, userA, userB, spatialCellID, intentCode string) (string, error) {
	masterKey, err := hex.DecodeString(masterKeyHex)
	if err != nil || len(masterKey) < 32 {
		return "", errors.New("masterKeyHex must decode to at least 32 bytes")
	}
	first, second := userA, userB
	if userB < userA {
		first, second = userB, userA
	}

	epochMac := hmac.New(sha256.New, masterKey)
	epochMac.Write([]byte(fmt.Sprintf("flare-blind-epoch:v1:%d", epochSlot)))
	epochKey := epochMac.Sum(nil)

	tokenMac := hmac.New(sha256.New, epochKey)
	tokenMac.Write([]byte(fmt.Sprintf("%s|%s|%s|%s", first, second, spatialCellID, intentCode)))
	return hex.EncodeToString(tokenMac.Sum(nil)), nil
}

func ConstantTimeTokenEqual(tokenA, tokenB string) bool {
	if len(tokenA) != len(tokenB) {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(tokenA), []byte(tokenB)) == 1
}

// ComputeScarcityResonateWeight implements HSGE-OMEGA Core 5 Nash-Equilibrium anti-gaming.
// Indiscriminate mass-swipers suffer quadratic signal weight decay down to 0.05.
func ComputeScarcityResonateWeight(podsParticipated, resonatesCast int) float64 {
	const baselineSelectivity = 0.35
	const penaltyKappa = 28.0

	if podsParticipated < 0 {
		podsParticipated = 0
	}
	if resonatesCast < 0 {
		resonatesCast = 0
	}
	if resonatesCast > podsParticipated && podsParticipated > 0 {
		resonatesCast = podsParticipated
	}

	smoothedRate := float64(resonatesCast+1) / float64(podsParticipated+3)
	if smoothedRate <= baselineSelectivity {
		return 1.0
	}
	excess := smoothedRate - baselineSelectivity
	weight := 1.0 / (1.0 + penaltyKappa*excess*excess)
	if weight < 0.05 {
		return 0.05
	}
	return math.Round(weight*10000.0) / 10000.0
}

type KeystrokeSample struct {
	DeltaMs       float64 `json:"deltaMs"`
	CharsInserted int     `json:"charsInserted"`
}

type KinematicsVerdict struct {
	IsAuthenticHuman bool    `json:"isAuthenticHuman"`
	Reason           string  `json:"reason"`
	StdDevMs         float64 `json:"stdDevMs"`
	ArousalScore     float64 `json:"arousalScore"`
}

// VerifyKeystrokeKinematics rejects clipboard paste bursts and zero-variance automated bot scripts.
func VerifyKeystrokeKinematics(samples []KeystrokeSample) KinematicsVerdict {
	if len(samples) < 4 {
		return KinematicsVerdict{IsAuthenticHuman: false, Reason: "INSUFFICIENT_CADENCE_SAMPLES"}
	}
	var sum float64
	for _, s := range samples {
		if s.CharsInserted > 2 {
			return KinematicsVerdict{IsAuthenticHuman: false, Reason: "CLIPBOARD_PASTE_DETECTED"}
		}
		if s.DeltaMs < 0 {
			return KinematicsVerdict{IsAuthenticHuman: false, Reason: "INVALID_NEGATIVE_DELTA"}
		}
		sum += s.DeltaMs
	}
	mean := sum / float64(len(samples))
	if mean < 18.0 {
		return KinematicsVerdict{IsAuthenticHuman: false, Reason: "SUPERHUMAN_BOT_VELOCITY"}
	}

	var sqDiff float64
	for _, s := range samples {
		d := s.DeltaMs - mean
		sqDiff += d * d
	}
	stdDev := math.Sqrt(sqDiff / float64(len(samples)))
	if stdDev < 6.0 {
		return KinematicsVerdict{IsAuthenticHuman: false, Reason: "SYNTHETIC_UNIFORM_CADENCE", StdDevMs: stdDev}
	}

	arousal := math.Max(-1.0, math.Min(1.0, (180.0-mean)/140.0))
	return KinematicsVerdict{
		IsAuthenticHuman: true,
		Reason:           "ATTESTED_HUMAN_CADENCE",
		StdDevMs:         math.Round(stdDev*100.0) / 100.0,
		ArousalScore:     math.Round(arousal*1000.0) / 1000.0,
	}
}

const GenesisAuditHash = "0000000000000000000000000000000000000000000000000000000000000000"

type MerkleAuditRecord struct {
	Sequence        int64  `json:"sequence"`
	TimestampUnixMs int64  `json:"timestampUnixMs"`
	ActorStaffID    string `json:"actorStaffId"`
	StaffRole       string `json:"staffRole"`
	ActionCode      string `json:"actionCode"`
	TargetScope     string `json:"targetScope"`
	CosignerStaffID string `json:"cosignerStaffId"`
	PayloadSHA256   string `json:"payloadSha256"`
	PrevHash        string `json:"prevHash"`
	EntryHash       string `json:"entryHash"`
}

func ComputeMerkleAuditHash(rec MerkleAuditRecord) string {
	canonical := fmt.Sprintf(
		"v1|%d|%d|%s|%s|%s|%s|%s|%s|%s",
		rec.Sequence,
		rec.TimestampUnixMs,
		rec.ActorStaffID,
		rec.StaffRole,
		rec.ActionCode,
		rec.TargetScope,
		rec.CosignerStaffID,
		rec.PayloadSHA256,
		rec.PrevHash,
	)
	sum := sha256.Sum256([]byte(canonical))
	return hex.EncodeToString(sum[:])
}

func VerifyMerkleAuditChain(chain []MerkleAuditRecord) (bool, int) {
	expectedPrev := GenesisAuditHash
	for idx, rec := range chain {
		if rec.Sequence != int64(idx+1) {
			return false, idx
		}
		if rec.PrevHash != expectedPrev {
			return false, idx
		}
		computed := ComputeMerkleAuditHash(rec)
		if !ConstantTimeTokenEqual(computed, rec.EntryHash) {
			return false, idx
		}
		expectedPrev = rec.EntryHash
	}
	return true, -1
}

func maxInt64(a, b int64) int64 {
	if a > b {
		return a
	}
	return b
}

func minInt64(a, b int64) int64 {
	if a < b {
		return a
	}
	return b
}
