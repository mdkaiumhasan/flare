package auth

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strings"

	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/cache"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/corecrypto"
)

var (
	ErrMissingBearerToken   = errors.New("MISSING_BEARER_TOKEN")
	ErrMalformedToken       = errors.New("MALFORMED_ACCESS_TOKEN")
	ErrUnsupportedJwtHeader = errors.New("UNSUPPORTED_JWT_HEADER")
	ErrInvalidSignature     = errors.New("INVALID_TOKEN_SIGNATURE")
	ErrTokenExpired         = errors.New("ACCESS_TOKEN_EXPIRED")
	ErrEnclaveBanned        = errors.New("HARDWARE_ENCLAVE_BANNED")
	ErrSessionRevoked       = errors.New("SESSION_REVOKED_OR_SHREDDED")
)

type jwtHeader struct {
	Alg string `json:"alg"`
	Typ string `json:"typ"`
}

type PrincipalClaims struct {
	Sub             string  `json:"sub"`
	Sid             string  `json:"sid"`
	DeviceEnclaveID string  `json:"deviceEnclaveId"`
	Adult           bool    `json:"adult"`
	Campus          *string `json:"campus"`
	Exp             int64   `json:"exp"`
}

func (p PrincipalClaims) CampusDomain() string {
	if p.Campus == nil {
		return ""
	}
	return strings.TrimSpace(strings.ToLower(*p.Campus))
}

type PerimeterVerifier struct {
	jwtSecret []byte
	l1        *cache.ShardedL1Cache
}

func NewPerimeterVerifier(jwtSecretHex string, l1 *cache.ShardedL1Cache) (*PerimeterVerifier, error) {
	sec, err := hex.DecodeString(jwtSecretHex)
	if err != nil || len(sec) < 32 {
		return nil, errors.New("jwtSecretHex must decode to at least 32 bytes")
	}
	return &PerimeterVerifier{
		jwtSecret: sec,
		l1:        l1,
	}, nil
}

// VerifyBearerHeader validates HS256 JWT tokens minted by `services/core-api` and checks
// L1 zero-latency revocation caches for enclave bans, session compromises, and crypto-shredding.
func (v *PerimeterVerifier) VerifyBearerHeader(authHeader string, nowUnixMs int64) (PrincipalClaims, error) {
	trimmed := strings.TrimSpace(authHeader)
	if !strings.HasPrefix(trimmed, "Bearer ") {
		return PrincipalClaims{}, ErrMissingBearerToken
	}
	rawToken := strings.TrimSpace(strings.TrimPrefix(trimmed, "Bearer "))
	return v.VerifyRawToken(rawToken, nowUnixMs)
}

func (v *PerimeterVerifier) VerifyRawToken(rawToken string, nowUnixMs int64) (PrincipalClaims, error) {
	parts := strings.Split(rawToken, ".")
	if len(parts) != 3 || parts[0] == "" || parts[1] == "" || parts[2] == "" {
		return PrincipalClaims{}, ErrMalformedToken
	}

	mac := hmac.New(sha256.New, v.jwtSecret)
	_, _ = mac.Write([]byte(parts[0] + "." + parts[1]))
	expectedSig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	if !corecrypto.ConstantTimeTokenEqual(expectedSig, parts[2]) {
		return PrincipalClaims{}, ErrInvalidSignature
	}

	hdrBytes, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return PrincipalClaims{}, ErrMalformedToken
	}
	var hdr jwtHeader
	if err := json.Unmarshal(hdrBytes, &hdr); err != nil {
		return PrincipalClaims{}, ErrMalformedToken
	}
	if hdr.Alg != "HS256" || hdr.Typ != "JWT" {
		return PrincipalClaims{}, ErrUnsupportedJwtHeader
	}

	payloadBytes, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return PrincipalClaims{}, ErrMalformedToken
	}
	var claims PrincipalClaims
	if err := json.Unmarshal(payloadBytes, &claims); err != nil {
		return PrincipalClaims{}, ErrMalformedToken
	}
	if claims.Sub == "" || claims.Sid == "" || claims.DeviceEnclaveID == "" || claims.Exp <= 0 {
		return PrincipalClaims{}, ErrMalformedToken
	}
	if (nowUnixMs / 1000) >= claims.Exp {
		return PrincipalClaims{}, ErrTokenExpired
	}

	if v.l1 != nil {
		if _, banned := v.l1.Get("ban:enclave:"+claims.DeviceEnclaveID, nowUnixMs); banned {
			return PrincipalClaims{}, ErrEnclaveBanned
		}
		if _, shredded := v.l1.Get("shred:user:"+claims.Sub, nowUnixMs); shredded {
			return PrincipalClaims{}, ErrSessionRevoked
		}
		if _, revoked := v.l1.Get("revoke:sid:"+claims.Sid, nowUnixMs); revoked {
			return PrincipalClaims{}, ErrSessionRevoked
		}
	}

	return claims, nil
}

// SignTestAccessToken mints a wire-identical JWT to `services/core-api` for gateway testing.
func SignTestAccessToken(jwtSecretHex string, claims PrincipalClaims) (string, error) {
	sec, err := hex.DecodeString(jwtSecretHex)
	if err != nil {
		return "", err
	}
	hdrJSON, _ := json.Marshal(jwtHeader{Alg: "HS256", Typ: "JWT"})
	payJSON, err := json.Marshal(claims)
	if err != nil {
		return "", err
	}
	hEnc := base64.RawURLEncoding.EncodeToString(hdrJSON)
	pEnc := base64.RawURLEncoding.EncodeToString(payJSON)
	mac := hmac.New(sha256.New, sec)
	_, _ = mac.Write([]byte(hEnc + "." + pEnc))
	sig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	return hEnc + "." + pEnc + "." + sig, nil
}
