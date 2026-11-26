package corecrypto

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
)

func RoundHalfUp(x float64) int64 {
	return int64(math.Floor(x + 0.5))
}

type HexCell struct {
	CellID     string `json:"cellId"`
	Resolution int    `json:"resolution"`
	Q          int64  `json:"q"`
	R          int64  `json:"r"`
	Hash64     uint64 `json:"hash64"`
	Hash64Hex  string `json:"hash64Hex"`
}

type GeoPoint struct {
	Lat float64 `json:"lat"`
	Lng float64 `json:"lng"`
}

var cellIDPattern = regexp.MustCompile(`^fh3:r(\d+):(-?\d+):(-?\d+)$`)

func EdgeMetersForResolution(resolution int) (float64, error) {
	if resolution < 4 || resolution > 12 {
		return 0, errors.New("resolution must be between 4 and 12")
	}
	return 25000.0 / math.Pow(2.0, float64(resolution-5)), nil
}

func FormatHexCellID(resolution int, q, r int64) string {
	return fmt.Sprintf("fh3:r%d:%d:%d", resolution, q, r)
}

func CellIDToUint64(cellID string) (uint64, string) {
	sum := sha256.Sum256([]byte(cellID))
	return binary.BigEndian.Uint64(sum[:8]), hex.EncodeToString(sum[:8])
}

func ParseHexCellID(cellID string) (HexCell, error) {
	matches := cellIDPattern.FindStringSubmatch(strings.TrimSpace(cellID))
	if len(matches) != 4 {
		return HexCell{}, fmt.Errorf("malformed FH3 cell identifier: %s", cellID)
	}
	res, err := strconv.Atoi(matches[1])
	if err != nil {
		return HexCell{}, err
	}
	if _, err := EdgeMetersForResolution(res); err != nil {
		return HexCell{}, err
	}
	q, err := strconv.ParseInt(matches[2], 10, 64)
	if err != nil {
		return HexCell{}, err
	}
	r, err := strconv.ParseInt(matches[3], 10, 64)
	if err != nil {
		return HexCell{}, err
	}
	canonical := FormatHexCellID(res, q, r)
	h64, hHex := CellIDToUint64(canonical)
	return HexCell{
		CellID:     canonical,
		Resolution: res,
		Q:          q,
		R:          r,
		Hash64:     h64,
		Hash64Hex:  hHex,
	}, nil
}

func LatLngToHexCell(lat, lng float64, resolution int) (HexCell, error) {
	if math.IsNaN(lat) || math.IsInf(lat, 0) || math.IsNaN(lng) || math.IsInf(lng, 0) || lat < -85.0 || lat > 85.0 || lng < -180.0 || lng > 180.0 {
		return HexCell{}, errors.New("coordinates out of valid spatial bounds")
	}
	edgeMeters, err := EdgeMetersForResolution(resolution)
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
	h64, hHex := CellIDToUint64(cellID)
	return HexCell{
		CellID:     cellID,
		Resolution: resolution,
		Q:          rq,
		R:          rr,
		Hash64:     h64,
		Hash64Hex:  hHex,
	}, nil
}

func HexCellToCenterLatLng(cell HexCell) (GeoPoint, error) {
	edgeMeters, err := EdgeMetersForResolution(cell.Resolution)
	if err != nil {
		return GeoPoint{}, err
	}
	yMeters := 1.5 * edgeMeters * float64(cell.R)
	xMeters := math.Sqrt(3.0) * edgeMeters * (float64(cell.Q) + 0.5*float64(cell.R))

	lat := math.Max(-85.0, math.Min(85.0, yMeters/111320.0))
	cosLat := math.Max(0.05, math.Cos(lat*math.Pi/180.0))
	lng := math.Max(-180.0, math.Min(180.0, xMeters/(111320.0*cosLat)))

	return GeoPoint{
		Lat: math.Round(lat*1e6) / 1e6,
		Lng: math.Round(lng*1e6) / 1e6,
	}, nil
}

func HexCellBoundaryVertices(cell HexCell) ([]GeoPoint, error) {
	edgeMeters, err := EdgeMetersForResolution(cell.Resolution)
	if err != nil {
		return nil, err
	}
	center, err := HexCellToCenterLatLng(cell)
	if err != nil {
		return nil, err
	}
	cosLat := math.Max(0.05, math.Cos(center.Lat*math.Pi/180.0))
	vertices := make([]GeoPoint, 6)
	for corner := 0; corner < 6; corner++ {
		angleRad := float64(60*corner-30) * math.Pi / 180.0
		dx := edgeMeters * math.Cos(angleRad)
		dy := edgeMeters * math.Sin(angleRad)
		vertices[corner] = GeoPoint{
			Lat: math.Round((center.Lat+dy/111320.0)*1e6) / 1e6,
			Lng: math.Round((center.Lng+dx/(111320.0*cosLat))*1e6) / 1e6,
		}
	}
	return vertices, nil
}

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
			h64, hHex := CellIDToUint64(cid)
			out = append(out, HexCell{
				CellID:     cid,
				Resolution: center.Resolution,
				Q:          nq,
				R:          nr,
				Hash64:     h64,
				Hash64Hex:  hHex,
			})
		}
	}
	return out
}

func FuzzCoordinates(lat, lng, maxJitterMeters float64) (float64, float64, error) {
	if math.IsNaN(lat) || math.IsInf(lat, 0) || math.IsNaN(lng) || math.IsInf(lng, 0) || lat < -85.0 || lat > 85.0 || lng < -180.0 || lng > 180.0 {
		return 0, 0, errors.New("coordinates out of valid spatial bounds")
	}
	if math.IsNaN(maxJitterMeters) || math.IsInf(maxJitterMeters, 0) || maxJitterMeters <= 0 {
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

	clampedLat := math.Max(-84.9999, math.Min(84.9999, lat+dLat))
	wrappedLng := lng + dLng
	for wrappedLng > 180.0 {
		wrappedLng -= 360.0
	}
	for wrappedLng < -180.0 {
		wrappedLng += 360.0
	}
	return math.Round(clampedLat*1e6) / 1e6, math.Round(wrappedLng*1e6) / 1e6, nil
}

func DeriveMetroCodeFromLatLng(lat, lng float64) string {
	if HaversineDistanceMeters(lat, lng, 30.2672, -97.7431) <= 85_000 {
		return "us-atx"
	}
	if HaversineDistanceMeters(lat, lng, 43.6532, -79.3832) <= 85_000 {
		return "ca-tor"
	}
	if HaversineDistanceMeters(lat, lng, 40.7128, -74.0060) <= 85_000 {
		return "us-nyc"
	}
	if HaversineDistanceMeters(lat, lng, 49.2827, -123.1207) <= 85_000 {
		return "ca-van"
	}
	if HaversineDistanceMeters(lat, lng, 34.0522, -118.2437) <= 85_000 {
		return "us-lax"
	}
	if HaversineDistanceMeters(lat, lng, 45.5017, -73.5673) <= 85_000 {
		return "ca-mtl"
	}
	c5, err := LatLngToHexCell(lat, lng, 5)
	if err != nil {
		return "global"
	}
	return c5.CellID
}

func HaversineDistanceMeters(lat1, lng1, lat2, lng2 float64) float64 {
	const R = 6371000.0
	dLat := (lat2 - lat1) * math.Pi / 180.0
	dLng := (lng2 - lng1) * math.Pi / 180.0
	a := math.Sin(dLat/2)*math.Sin(dLat/2) +
		math.Cos(lat1*math.Pi/180.0)*math.Cos(lat2*math.Pi/180.0)*math.Sin(dLng/2)*math.Sin(dLng/2)
	return 2 * R * math.Atan2(math.Sqrt(a), math.Sqrt(1-a))
}

func DeriveEpochSlot(unixMs int64, windowSeconds int64) int64 {
	if windowSeconds <= 0 {
		windowSeconds = 900
	}
	return unixMs / (windowSeconds * 1000)
}

func ComputeBlindPairToken(masterKeyHex string, epochSlot int64, userA, userB, spatialCellID, intentCode string) (string, error) {
	masterKey, err := hex.DecodeString(masterKeyHex)
	if err != nil || len(masterKey) < 32 {
		return "", errors.New("masterKeyHex must decode to at least 32 bytes")
	}
	if strings.Contains(userA, "|") || strings.Contains(userB, "|") || strings.Contains(spatialCellID, "|") || strings.Contains(intentCode, "|") {
		return "", errors.New("delimiter character '|' is forbidden in blind pair token fields")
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

type EncryptedConstellationEnvelope struct {
	Version           string `json:"version"`
	IvHex             string `json:"ivHex"`
	AuthTagHex        string `json:"authTagHex"`
	CiphertextHex     string `json:"ciphertextHex"`
	WrappedDataKeyHex string `json:"wrappedDataKeyHex"`
	KeyIvHex          string `json:"keyIvHex"`
	KeyAuthTagHex     string `json:"keyAuthTagHex"`
}

func SealConstellationEnvelope(kmsMasterKeyHex, plaintextJSON, associatedPodID string) (EncryptedConstellationEnvelope, error) {
	masterKey, err := hex.DecodeString(kmsMasterKeyHex)
	if err != nil || len(masterKey) != 32 {
		return EncryptedConstellationEnvelope{}, errors.New("kmsMasterKeyHex must be an exact 32-byte key")
	}
	dek := make([]byte, 32)
	dataIv := make([]byte, 12)
	keyIv := make([]byte, 12)
	if _, err := rand.Read(dek); err != nil {
		return EncryptedConstellationEnvelope{}, err
	}
	if _, err := rand.Read(dataIv); err != nil {
		return EncryptedConstellationEnvelope{}, err
	}
	if _, err := rand.Read(keyIv); err != nil {
		return EncryptedConstellationEnvelope{}, err
	}

	dataBlock, err := aes.NewCipher(dek)
	if err != nil {
		return EncryptedConstellationEnvelope{}, err
	}
	dataGcm, err := cipher.NewGCM(dataBlock)
	if err != nil {
		return EncryptedConstellationEnvelope{}, err
	}
	sealedData := dataGcm.Seal(nil, dataIv, []byte(plaintextJSON), []byte(associatedPodID))
	ctLen := len(sealedData) - dataGcm.Overhead()

	keyBlock, err := aes.NewCipher(masterKey)
	if err != nil {
		return EncryptedConstellationEnvelope{}, err
	}
	keyGcm, err := cipher.NewGCM(keyBlock)
	if err != nil {
		return EncryptedConstellationEnvelope{}, err
	}
	sealedKey := keyGcm.Seal(nil, keyIv, dek, []byte(associatedPodID))
	kLen := len(sealedKey) - keyGcm.Overhead()

	return EncryptedConstellationEnvelope{
		Version:           "v1",
		IvHex:             hex.EncodeToString(dataIv),
		AuthTagHex:        hex.EncodeToString(sealedData[ctLen:]),
		CiphertextHex:     hex.EncodeToString(sealedData[:ctLen]),
		WrappedDataKeyHex: hex.EncodeToString(sealedKey[:kLen]),
		KeyIvHex:          hex.EncodeToString(keyIv),
		KeyAuthTagHex:     hex.EncodeToString(sealedKey[kLen:]),
	}, nil
}

func OpenConstellationEnvelope(kmsMasterKeyHex string, env EncryptedConstellationEnvelope, associatedPodID string) (string, error) {
	masterKey, err := hex.DecodeString(kmsMasterKeyHex)
	if err != nil || len(masterKey) != 32 {
		return "", errors.New("kmsMasterKeyHex must be an exact 32-byte key")
	}
	keyIv, err := hex.DecodeString(env.KeyIvHex)
	if err != nil {
		return "", err
	}
	wrappedDek, err := hex.DecodeString(env.WrappedDataKeyHex)
	if err != nil {
		return "", err
	}
	keyTag, err := hex.DecodeString(env.KeyAuthTagHex)
	if err != nil {
		return "", err
	}
	if len(keyIv) != 12 || len(keyTag) != 16 {
		return "", errors.New("invalid key IV or auth tag byte length")
	}

	keyBlock, err := aes.NewCipher(masterKey)
	if err != nil {
		return "", err
	}
	keyGcm, err := cipher.NewGCM(keyBlock)
	if err != nil {
		return "", err
	}
	dek, err := keyGcm.Open(nil, keyIv, append(wrappedDek, keyTag...), []byte(associatedPodID))
	if err != nil {
		return "", err
	}

	dataIv, err := hex.DecodeString(env.IvHex)
	if err != nil {
		return "", err
	}
	ct, err := hex.DecodeString(env.CiphertextHex)
	if err != nil {
		return "", err
	}
	dataTag, err := hex.DecodeString(env.AuthTagHex)
	if err != nil {
		return "", err
	}
	if len(dataIv) != 12 || len(dataTag) != 16 {
		return "", errors.New("invalid data IV or auth tag byte length")
	}
	dataBlock, err := aes.NewCipher(dek)
	if err != nil {
		return "", err
	}
	dataGcm, err := cipher.NewGCM(dataBlock)
	if err != nil {
		return "", err
	}
	plain, err := dataGcm.Open(nil, dataIv, append(ct, dataTag...), []byte(associatedPodID))
	if err != nil {
		return "", err
	}
	return string(plain), nil
}

func IssueAttestationChallenge(secretHex, userID string, nowUnixMs int64) (string, error) {
	secret, err := hex.DecodeString(strings.TrimSpace(secretHex))
	if err != nil || len(secret) < 16 {
		return "", errors.New("invalid attestation secret")
	}
	if userID == "" || strings.Contains(userID, ":") || strings.Contains(userID, "|") {
		return "", errors.New("invalid userID for attestation challenge")
	}
	var nonce [12]byte
	if _, err := rand.Read(nonce[:]); err != nil {
		return "", err
	}
	nonceHex := hex.EncodeToString(nonce[:])
	payload := fmt.Sprintf("%s:%d:%s", userID, nowUnixMs, nonceHex)
	mac := hmac.New(sha256.New, secret)
	mac.Write([]byte(payload))
	sig := hex.EncodeToString(mac.Sum(nil))
	return fmt.Sprintf("%s:%s", payload, sig), nil
}

func VerifyAttestationChallenge(secretHex, token, expectedUserID string, maxAgeMs, nowUnixMs int64) bool {
	secret, err := hex.DecodeString(strings.TrimSpace(secretHex))
	if err != nil || len(secret) < 16 {
		return false
	}
	if expectedUserID == "" || strings.Contains(expectedUserID, ":") || strings.Contains(expectedUserID, "|") {
		return false
	}
	parts := strings.Split(token, ":")
	if len(parts) != 4 {
		return false
	}
	userID, tsRaw, nonce, providedSig := parts[0], parts[1], parts[2], parts[3]
	if userID == "" || tsRaw == "" || nonce == "" || providedSig == "" || userID != expectedUserID {
		return false
	}
	issuedAt, err := strconv.ParseInt(tsRaw, 10, 64)
	if err != nil {
		return false
	}
	if nowUnixMs-issuedAt > maxAgeMs || issuedAt-nowUnixMs > 2000 {
		return false
	}
	mac := hmac.New(sha256.New, secret)
	mac.Write([]byte(fmt.Sprintf("%s:%s:%s", userID, tsRaw, nonce)))
	expectedSig := hex.EncodeToString(mac.Sum(nil))
	return ConstantTimeTokenEqual(expectedSig, providedSig)
}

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

type TrustAuraDeltaInput struct {
	CurrentAura              float64
	MutualResonatesEarned    int
	ParticipatedInQuorumLock bool
	VerifiedIrlShowUp        bool
	ToxicityFlagsTriggered   int
	IrlNoShowFlake           bool
}

func ComputeUpdatedTrustAura(in TrustAuraDeltaInput) (nextAura float64, routeToMirrorQuarantine bool) {
	score := in.CurrentAura
	cappedRes := in.MutualResonatesEarned
	if cappedRes > 3 {
		cappedRes = 3
	}
	score += float64(cappedRes) * 1.4
	if in.ParticipatedInQuorumLock {
		score += 2.0
	}
	if in.VerifiedIrlShowUp {
		score += 4.5
	}
	if in.IrlNoShowFlake {
		score -= 8.0
	}
	score -= float64(in.ToxicityFlagsTriggered) * 18.0

	clamped := math.Max(0.0, math.Min(100.0, math.Round(score*100.0)/100.0))
	return clamped, clamped < 25.0
}

var canadianCampusRoots = map[string]struct{}{
	"utoronto.ca":  {},
	"mcgill.ca":    {},
	"ubc.ca":       {},
	"uwaterloo.ca": {},
	"ualberta.ca":  {},
	"umontreal.ca": {},
	"queensu.ca":   {},
	"uwo.ca":       {},
	"mcmaster.ca":  {},
	"ucalgary.ca":  {},
	"sfu.ca":       {},
	"yorku.ca":     {},
	"concordia.ca": {},
	"uottawa.ca":   {},
	"dal.ca":       {},
	"uvic.ca":      {},
	"carleton.ca":  {},
	"ulaval.ca":    {},
	"umanitoba.ca": {},
	"usask.ca":     {},
}

func isValidRfc1123Domain(domain string) bool {
	if len(domain) < 4 || len(domain) > 253 {
		return false
	}
	labels := strings.Split(domain, ".")
	if len(labels) < 2 {
		return false
	}
	for _, lbl := range labels {
		if len(lbl) == 0 || len(lbl) > 63 || lbl[0] == '-' || lbl[len(lbl)-1] == '-' {
			return false
		}
		for i := 0; i < len(lbl); i++ {
			ch := lbl[i]
			if !((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch == '-') {
				return false
			}
		}
	}
	return true
}

func ValidateNorthAmericanCampusEmail(email string) (eligible bool, campusDomain string) {
	trimmed := strings.ToLower(strings.TrimSpace(email))
	atIdx := strings.LastIndex(trimmed, "@")
	if atIdx <= 0 || atIdx == len(trimmed)-1 {
		return false, ""
	}
	localPart := trimmed[:atIdx]
	domain := trimmed[atIdx+1:]
	if localPart == "" || strings.Contains(localPart, "@") || !isValidRfc1123Domain(domain) {
		return false, ""
	}
	parts := strings.Split(domain, ".")
	root := parts[len(parts)-2] + "." + parts[len(parts)-1]
	if parts[len(parts)-1] == "edu" && len(parts[len(parts)-2]) >= 2 {
		return true, root
	}
	if _, ok := canadianCampusRoots[root]; ok {
		return true, root
	}
	return false, ""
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

func VerifyKeystrokeKinematics(samples []KeystrokeSample) KinematicsVerdict {
	if len(samples) < 4 {
		return KinematicsVerdict{IsAuthenticHuman: false, Reason: "INSUFFICIENT_CADENCE_SAMPLES"}
	}
	var sum float64
	for _, s := range samples {
		if math.IsNaN(s.DeltaMs) || math.IsInf(s.DeltaMs, 0) || s.DeltaMs < 0 || s.CharsInserted <= 0 {
			return KinematicsVerdict{IsAuthenticHuman: false, Reason: "INVALID_NEGATIVE_DELTA"}
		}
		if s.CharsInserted > 2 {
			return KinematicsVerdict{IsAuthenticHuman: false, Reason: "CLIPBOARD_PASTE_DETECTED"}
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
	roundedStdDev := math.Round(stdDev*100.0) / 100.0
	if stdDev < 6.0 {
		return KinematicsVerdict{IsAuthenticHuman: false, Reason: "SYNTHETIC_UNIFORM_CADENCE", StdDevMs: roundedStdDev}
	}

	arousal := math.Max(-1.0, math.Min(1.0, (180.0-mean)/140.0))
	return KinematicsVerdict{
		IsAuthenticHuman: true,
		Reason:           "ATTESTED_HUMAN_CADENCE",
		StdDevMs:         roundedStdDev,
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
	if strings.Contains(rec.ActorStaffID, "|") ||
		strings.Contains(rec.StaffRole, "|") ||
		strings.Contains(rec.ActionCode, "|") ||
		strings.Contains(rec.TargetScope, "|") ||
		strings.Contains(rec.CosignerStaffID, "|") ||
		strings.Contains(rec.PayloadSHA256, "|") ||
		strings.Contains(rec.PrevHash, "|") {
		return ""
	}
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
		computed := ComputeMerkleAuditHash(rec)
		if computed == "" {
			return false, idx
		}
		if rec.Sequence != int64(idx+1) {
			return false, idx
		}
		if rec.PrevHash != expectedPrev {
			return false, idx
		}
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
