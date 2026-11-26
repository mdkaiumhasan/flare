package ingestion

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/cache"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/corecrypto"
)

// NSFW proof policy shared by Phase 04 Flare ingestion and Phase 06 pod glimpses so the
// two planes can never disagree on what a "cleared" frame is.
const (
	NsfwMaxProbabilityExclusive = 0.15
	NsfwMaxInferenceLatencyMs   = 500.0
	NsfwProofMaxAgeMs           = 15_000
	NsfwProofMaxSkewMs          = 2_000
	nsfwReplayTtlMs             = 120_000
	mediaKeyMaxAge              = 3 * time.Hour // 2h bucket lifecycle + up to 1h hour-partition rounding
	mediaKeyMaxLen              = 180
)

var (
	ErrNsfwProofMissing       = errors.New("MISSING_ON_DEVICE_NSFW_PROOF")
	ErrNsfwProofExpired       = errors.New("NSFW_PROOF_EXPIRED")
	ErrNsfwProofMalformed     = errors.New("NSFW_PROOF_MALFORMED")
	ErrNsfwProofSignature     = errors.New("NSFW_PROOF_SIGNATURE_INVALID")
	ErrNsfwProbabilityTooHigh = errors.New("NSFW_PROBABILITY_THRESHOLD_EXCEEDED")
	ErrNsfwFrameReplay        = errors.New("NSFW_FRAME_REPLAY_DETECTED")
	ErrMediaKeyNotOwned       = errors.New("EPHEMERAL_MEDIA_KEY_NOT_OWNED_OR_STALE")
	ErrMediaKeyReplay         = errors.New("EPHEMERAL_MEDIA_KEY_ALREADY_CONSUMED")
)

func isLowerHex(s string, n int) bool {
	if len(s) != n {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f')) {
			return false
		}
	}
	return true
}

// AnonymizedMediaOwnerTag is the 16-hex user partition embedded in every presigned object key.
func AnonymizedMediaOwnerTag(userID string) string {
	h := sha256.Sum256([]byte("r2-anon:" + userID))
	return hex.EncodeToString(h[:8])
}

// VerifyScopedEphemeralMediaKey proves an object key was minted by IssueEphemeralPutURL for
// THIS user within the 2h lifecycle window:
//
//	ephemeral/2h/<YYYY-MM-DD-HH>/<sha256("r2-anon:"+userID)[:8]>/<id>.<ext>
//
// It blocks path traversal, cross-user media theft (replaying a victim's key) and stale keys.
func VerifyScopedEphemeralMediaKey(userID, key string, now time.Time) bool {
	k := strings.TrimSpace(key)
	if userID == "" || len(k) == 0 || len(k) > mediaKeyMaxLen || strings.Contains(k, "..") || strings.Contains(k, "\\") {
		return false
	}
	parts := strings.Split(k, "/")
	if len(parts) != 5 || parts[0] != "ephemeral" || parts[1] != "2h" {
		return false
	}
	hourStart, err := time.ParseInLocation("2006-01-02-15", parts[2], time.UTC)
	if err != nil {
		return false
	}
	nowUTC := now.UTC()
	if hourStart.After(nowUTC.Add(time.Minute)) || nowUTC.Sub(hourStart) > mediaKeyMaxAge {
		return false
	}
	if !hmac.Equal([]byte(parts[3]), []byte(AnonymizedMediaOwnerTag(userID))) {
		return false
	}
	dot := strings.LastIndexByte(parts[4], '.')
	if dot < 4 {
		return false
	}
	id, ext := parts[4][:dot], parts[4][dot+1:]
	if sanitizePathToken(id) != id {
		return false
	}
	for _, allowedExt := range allowedMediaMimeExt {
		if ext == allowedExt {
			return true
		}
	}
	return false
}

// ConsumeScopedEphemeralMediaKey verifies ownership AND burns the key (single-use) so the same
// upload cannot be re-attached to multiple Flares or pod streams.
func ConsumeScopedEphemeralMediaKey(l2 *cache.ValkeyL2Store, userID, key string, now time.Time) error {
	if !VerifyScopedEphemeralMediaKey(userID, key, now) {
		return ErrMediaKeyNotOwned
	}
	if l2 != nil && !l2.SetNX("media:used:"+strings.TrimSpace(key), 1, int64(mediaKeyMaxAge/time.Millisecond), now.UnixMilli()) {
		return ErrMediaKeyReplay
	}
	return nil
}

// VerifyOnDeviceNsfwProof is the single source of truth for on-device NSFW clearance proofs
// (identical canonical string to services/ai-worker issueOnDeviceNsfwClearanceToken).
func VerifyOnDeviceNsfwProof(
	secret []byte,
	l2 *cache.ValkeyL2Store,
	userID string,
	proof *OnDeviceNsfwProof,
	nowUnixMs int64,
) error {
	if proof == nil {
		return ErrNsfwProofMissing
	}
	frame := proof.FrameSha256
	model := proof.ModelVersion
	if !isLowerHex(frame, 64) || !isLowerHex(proof.SignatureHmac, 64) ||
		model == "" || len(model) > 64 || strings.ContainsAny(model, ":| ") ||
		userID == "" || strings.ContainsAny(userID, ":| ") {
		return ErrNsfwProofMalformed
	}
	if proof.NsfwProbability != proof.NsfwProbability || proof.InferenceLatencyMs != proof.InferenceLatencyMs ||
		proof.NsfwProbability < 0 || proof.NsfwProbability > 1 ||
		proof.InferenceLatencyMs < 0 || proof.InferenceLatencyMs > NsfwMaxInferenceLatencyMs {
		return ErrNsfwProofMalformed
	}
	age := nowUnixMs - proof.CapturedAtUnixMs
	if age < -NsfwProofMaxSkewMs || age > NsfwProofMaxAgeMs {
		return ErrNsfwProofExpired
	}
	canonical := fmt.Sprintf(
		"nsfw-shield:v1:%s:%s:%s:%.4f:%.2f:%d",
		userID,
		frame,
		model,
		proof.NsfwProbability,
		proof.InferenceLatencyMs,
		proof.CapturedAtUnixMs,
	)
	mac := hmac.New(sha256.New, secret)
	_, _ = mac.Write([]byte(canonical))
	if !corecrypto.ConstantTimeTokenEqual(hex.EncodeToString(mac.Sum(nil)), proof.SignatureHmac) {
		return ErrNsfwProofSignature
	}
	if proof.NsfwProbability >= NsfwMaxProbabilityExclusive {
		return ErrNsfwProbabilityTooHigh
	}
	if l2 != nil && !l2.SetNX("nsfw:frame:"+userID+":"+frame, 1, nsfwReplayTtlMs, nowUnixMs) {
		return ErrNsfwFrameReplay
	}
	return nil
}

// MinTypedCharsForText is the minimum number of keystroke-inserted characters required to
// attest a live text of runeCount runes (>= 60%, tolerating autocorrect/predictive bursts).
func MinTypedCharsForText(runeCount int) int {
	need := (runeCount*6 + 9) / 10
	if need < 3 {
		need = 3
	}
	return need
}

// TotalTypedChars sums keystroke insertions.
func TotalTypedChars(samples []corecrypto.KeystrokeSample) int {
	total := 0
	for _, s := range samples {
		if s.CharsInserted > 0 {
			total += s.CharsInserted
		}
	}
	return total
}
