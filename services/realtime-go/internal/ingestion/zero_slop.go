package ingestion

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/auth"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/cache"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/contracts"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/corecrypto"
)

type OnDeviceNsfwProof struct {
	FrameSha256        string  `json:"frameSha256"`
	ModelVersion       string  `json:"modelVersion"`
	NsfwProbability    float64 `json:"nsfwProbability"`
	InferenceLatencyMs float64 `json:"inferenceLatencyMs"`
	CapturedAtUnixMs   int64   `json:"capturedAtUnixMs"`
	SignatureHmac      string  `json:"signatureHmac"`
}

type LiveFlareDropRequest struct {
	FlareID           string                        `json:"flareId"`
	Modality          contracts.FlareMediaModality  `json:"modality"`
	LiveText          string                        `json:"liveText"`
	EphemeralMediaKey string                        `json:"ephemeralMediaKey"`
	RawLat            float64                       `json:"rawLat"`
	RawLng            float64                       `json:"rawLng"`
	RequestedRing     contracts.SpatialRing         `json:"requestedRing"`
	Attestation       contracts.HardwareAttestationProof `json:"attestation"`
	Keystrokes        []corecrypto.KeystrokeSample  `json:"keystrokes"`
	NsfwProof         *OnDeviceNsfwProof            `json:"nsfwProof,omitempty"`
}

type ValidatedFlareDrop struct {
	Submission       contracts.FlareDropSubmission
	FuzzedCellR8     contracts.FuzzedSpatialCell
	LocalVortexCell9 corecrypto.HexCell
	FuzzedAnchorLat  float64
	FuzzedAnchorLng  float64
	ArousalScore     float64
	DeviceEnclaveID  string
}

type ZeroSlopValidator struct {
	attestationSecretHex string
	nsfwSecretBytes      []byte
	maxCaptureAgeMs      int64
	l2                   *cache.ValkeyL2Store
}

func NewZeroSlopValidator(attestationSecretHex, nsfwSecretHex string, maxCaptureAgeMs int64, l2 *cache.ValkeyL2Store) (*ZeroSlopValidator, error) {
	nsfwBytes, err := hex.DecodeString(nsfwSecretHex)
	if err != nil || len(nsfwBytes) < 32 {
		return nil, errors.New("invalid ON_DEVICE_NSFW_HMAC_SECRET")
	}
	if maxCaptureAgeMs <= 0 {
		maxCaptureAgeMs = 10000
	}
	return &ZeroSlopValidator{
		attestationSecretHex: attestationSecretHex,
		nsfwSecretBytes:      nsfwBytes,
		maxCaptureAgeMs:      maxCaptureAgeMs,
		l2:                   l2,
	}, nil
}

// ValidateLiveFlareDrop enforces FLARE's Zero-Gallery, Zero-Paste, Zero-Spoof, and Zero-Raw-GPS mandates.
func (v *ZeroSlopValidator) ValidateLiveFlareDrop(
	principal auth.PrincipalClaims,
	req LiveFlareDropRequest,
	nowUnixMs int64,
) (ValidatedFlareDrop, error) {
	if !principal.Adult {
		return ValidatedFlareDrop{}, errors.New("STRICT_18_PLUS_VERIFICATION_REQUIRED")
	}
	flareID := strings.TrimSpace(req.FlareID)
	if len(flareID) < 4 || len(flareID) > 128 || strings.Contains(flareID, "|") {
		return ValidatedFlareDrop{}, errors.New("INVALID_FLARE_ID")
	}

	if req.Modality != contracts.FLARE_MEDIA_MODALITY_LIVE_TEXT &&
		req.Modality != contracts.FLARE_MEDIA_MODALITY_WAVEFORM_VOICE &&
		req.Modality != contracts.FLARE_MEDIA_MODALITY_DUAL_LIVE_LENS {
		return ValidatedFlareDrop{}, errors.New("UNSUPPORTED_MEDIA_MODALITY")
	}

	// Campus Ring eligibility enforcement
	campusDomain := ""
	if req.RequestedRing == contracts.SPATIAL_RING_CAMPUS_EDU {
		campusDomain = principal.CampusDomain()
		if campusDomain == "" {
			return ValidatedFlareDrop{}, errors.New("CAMPUS_EDU_RING_NOT_UNLOCKED")
		}
	} else if req.RequestedRing == contracts.SPATIAL_RING_UNSPECIFIED {
		req.RequestedRing = contracts.SPATIAL_RING_NEIGHBORHOOD
	}

	// 1. Capture Freshness (<10s) — blocks pre-recorded gallery/camera-roll uploads
	captureAgeMs := nowUnixMs - req.Attestation.CapturedAtUnixMs
	if captureAgeMs < -2000 || captureAgeMs > v.maxCaptureAgeMs {
		return ValidatedFlareDrop{}, errors.New("CAPTURE_FRESHNESS_EXPIRED_GALLERY_UPLOAD_BLOCKED")
	}

	// 2. Signed 15s Hardware Attestation Challenge + Single-Use Replay Lock
	if !corecrypto.VerifyAttestationChallenge(
		v.attestationSecretHex,
		req.Attestation.ChallengeNonce,
		principal.Sub,
		15000,
		nowUnixMs,
	) {
		return ValidatedFlareDrop{}, errors.New("ATTESTATION_CHALLENGE_INVALID_OR_EXPIRED")
	}
	if !v.l2.SetNX("nonce:flare:"+req.Attestation.ChallengeNonce, 1, 20000, nowUnixMs) {
		return ValidatedFlareDrop{}, errors.New("ATTESTATION_CHALLENGE_REPLAY_DETECTED")
	}

	if !req.Attestation.OnDeviceNsfwCleared {
		return ValidatedFlareDrop{}, errors.New("ON_DEVICE_NSFW_SHIELD_NOT_CLEARED")
	}

	// 3. Modality-Specific Anti-Slop Verification
	arousalScore := 0.0
	cleanText := strings.TrimSpace(req.LiveText)
	if utf8.RuneCountInString(cleanText) > 280 {
		return ValidatedFlareDrop{}, errors.New("LIVE_TEXT_EXCEEDS_280_CHARS")
	}

	switch req.Modality {
	case contracts.FLARE_MEDIA_MODALITY_LIVE_TEXT:
		if utf8.RuneCountInString(cleanText) < 3 {
			return ValidatedFlareDrop{}, errors.New("LIVE_TEXT_TOO_SHORT")
		}
		kin := corecrypto.VerifyKeystrokeKinematics(req.Keystrokes)
		if !kin.IsAuthenticHuman {
			return ValidatedFlareDrop{}, fmt.Errorf("ZERO_SLOP_KINEMATICS_REJECTED:%s", kin.Reason)
		}
		arousalScore = kin.ArousalScore

	case contracts.FLARE_MEDIA_MODALITY_WAVEFORM_VOICE:
		if !strings.HasPrefix(req.EphemeralMediaKey, "ephemeral/2h/") {
			return ValidatedFlareDrop{}, errors.New("VOICE_FLARE_REQUIRES_EPHEMERAL_2H_MEDIA_KEY")
		}

	case contracts.FLARE_MEDIA_MODALITY_DUAL_LIVE_LENS:
		if !strings.HasPrefix(req.EphemeralMediaKey, "ephemeral/2h/") {
			return ValidatedFlareDrop{}, errors.New("DUAL_LENS_REQUIRES_EPHEMERAL_2H_MEDIA_KEY")
		}
		if err := v.verifyDualLensNsfwProof(principal.Sub, req.NsfwProof, nowUnixMs); err != nil {
			return ValidatedFlareDrop{}, err
		}
	}

	// 4. Spatial Minimization: project to FH3 cells & fuzz coordinates (discard raw GPS immediately)
	cellR8, err := corecrypto.LatLngToHexCell(req.RawLat, req.RawLng, 8)
	if err != nil {
		return ValidatedFlareDrop{}, errors.New("INVALID_SPATIAL_COORDINATES")
	}
	cellR9, err := corecrypto.LatLngToHexCell(req.RawLat, req.RawLng, 9)
	if err != nil {
		return ValidatedFlareDrop{}, errors.New("INVALID_SPATIAL_COORDINATES")
	}
	metroR5, err := corecrypto.LatLngToHexCell(req.RawLat, req.RawLng, 5)
	if err != nil {
		return ValidatedFlareDrop{}, errors.New("INVALID_SPATIAL_COORDINATES")
	}
	fuzzedLat, fuzzedLng, err := corecrypto.FuzzCoordinates(req.RawLat, req.RawLng, 350.0)
	if err != nil {
		return ValidatedFlareDrop{}, err
	}
	// Smaller 60m jitter for 500m Reality Vortex clustering without storing exact raw pinpoint
	anchorLat, anchorLng, err := corecrypto.FuzzCoordinates(req.RawLat, req.RawLng, 60.0)
	if err != nil {
		return ValidatedFlareDrop{}, err
	}

	return ValidatedFlareDrop{
		Submission: contracts.FlareDropSubmission{
			FlareId:           flareID,
			UserId:            principal.Sub,
			Modality:          req.Modality,
			LiveText:          cleanText,
			EphemeralMediaKey: req.EphemeralMediaKey,
			SpatialCellId:     cellR8.CellID,
			RequestedRing:     req.RequestedRing,
			CampusDomain:      campusDomain,
			SubmittedAtUnixMs: nowUnixMs,
		},
		FuzzedCellR8: contracts.FuzzedSpatialCell{
			CellId:     cellR8.CellID,
			Resolution: 8,
			FuzzedLat:  fuzzedLat,
			FuzzedLng:  fuzzedLng,
			MetroCode:  metroR5.CellID,
		},
		LocalVortexCell9: cellR9,
		FuzzedAnchorLat:  anchorLat,
		FuzzedAnchorLng:  anchorLng,
		ArousalScore:     arousalScore,
		DeviceEnclaveID:  principal.DeviceEnclaveID,
	}, nil
}

func (v *ZeroSlopValidator) verifyDualLensNsfwProof(userID string, proof *OnDeviceNsfwProof, nowUnixMs int64) error {
	if proof == nil || len(proof.FrameSha256) != 64 || len(proof.SignatureHmac) != 64 {
		return errors.New("MISSING_ON_DEVICE_NSFW_PROOF")
	}
	age := nowUnixMs - proof.CapturedAtUnixMs
	if age < -2000 || age > 15000 {
		return errors.New("NSFW_PROOF_EXPIRED")
	}
	canonical := fmt.Sprintf(
		"nsfw-shield:v1:%s:%s:%s:%.4f:%.2f:%d",
		userID,
		proof.FrameSha256,
		proof.ModelVersion,
		proof.NsfwProbability,
		proof.InferenceLatencyMs,
		proof.CapturedAtUnixMs,
	)
	mac := hmac.New(sha256.New, v.nsfwSecretBytes)
	_, _ = mac.Write([]byte(canonical))
	expected := hex.EncodeToString(mac.Sum(nil))
	if !corecrypto.ConstantTimeTokenEqual(expected, proof.SignatureHmac) {
		return errors.New("NSFW_PROOF_SIGNATURE_INVALID")
	}
	if proof.NsfwProbability >= 0.15 {
		return errors.New("NSFW_PROBABILITY_THRESHOLD_EXCEEDED")
	}
	if !v.l2.SetNX("nsfw:frame:"+userID+":"+proof.FrameSha256, 1, 20000, nowUnixMs) {
		return errors.New("NSFW_FRAME_REPLAY_DETECTED")
	}
	return nil
}
