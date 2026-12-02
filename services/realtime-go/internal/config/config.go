package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
)

type GatewayConfig struct {
	Env                        string
	Port                       int
	JwtAccessSecretHex         string
	AttestationChallengeHex    string
	InternalServiceSecretHex   string
	OnDeviceNsfwSecretHex      string
	CorsAllowedOrigins         []string
	S3Endpoint                 string
	S3AccessKey                string
	S3SecretKey                string
	S3BucketEphemeral          string
	S3Region                   string
	LivekitURL                 string
	LivekitAPIKey              string
	LivekitAPISecret           string
	ValkeyAddr                 string
	ValkeyURL                  string
	NatsURL                    string
	MaxWebSocketConnections    int
	WsSendBufferSize           int
	MaxCaptureFreshnessMs      int64
	MutualCuriosityHoldMs      int64
	RealityVortexRadiusMeters  float64
	RealityVortexWindowMs      int64
	RealityVortexMinCameras    int
	PodBaseTtlSeconds          int64
	PodQuorumHoldMs            int64
	PodQuorumExtensionSec      int64
	PodGraceResonateSec        int64
}

func LoadFromEnv() GatewayConfig {
	return GatewayConfig{
		Env:                       envOrDefault("NODE_ENV", "development"),
		Port:                      envIntOrDefault("REALTIME_GO_PORT", 4100),
		JwtAccessSecretHex:        envOrDefault("JWT_ACCESS_SECRET", "11223344556677889900aabbccddeeff11223344556677889900aabbccddeeff"),
		AttestationChallengeHex:   envOrDefault("ATTESTATION_CHALLENGE_SECRET", "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210"),
		InternalServiceSecretHex:  envOrDefault("INTERNAL_SERVICE_AUTH_SECRET", "55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa"),
		OnDeviceNsfwSecretHex:     envOrDefault("ON_DEVICE_NSFW_HMAC_SECRET", "445566778899aabbccddeeff00112233445566778899aabbccddeeff00112233"),
		CorsAllowedOrigins:        parseOrigins(envOrDefault("CORS_ALLOWED_ORIGINS", "http://localhost:3000,http://localhost:3001")),
		S3Endpoint:                strings.TrimRight(envOrDefault("S3_ENDPOINT", "http://localhost:9000"), "/"),
		S3AccessKey:               envOrDefault("S3_ACCESS_KEY", "flare_minio_root"),
		S3SecretKey:               envOrDefault("S3_SECRET_KEY", "flare_minio_secret_change_me"),
		S3BucketEphemeral:         envOrDefault("S3_BUCKET_EPHEMERAL", "flare-ephemeral-pods"),
		S3Region:                  envOrDefault("S3_REGION", "auto"),
		LivekitURL:                envOrDefault("LIVEKIT_URL", "ws://localhost:7880"),
		LivekitAPIKey:             envOrDefault("LIVEKIT_API_KEY", "devkey_flare_local"),
		LivekitAPISecret:          envOrDefault("LIVEKIT_API_SECRET", "secret_flare_local_livekit_min_32_chars_long"),
		ValkeyAddr:                envOrDefault("VALKEY_ADDR", "localhost:6379"),
		ValkeyURL:                 envOrDefault("FLARE_VALKEY_URL", envOrDefault("VALKEY_URL", "")),
		NatsURL:                   envOrDefault("NATS_URL", "nats://localhost:4222"),
		MaxWebSocketConnections:   envIntOrDefault("MAX_WS_CONNECTIONS", 100000),
		WsSendBufferSize:          envIntOrDefault("WS_SEND_BUFFER_SIZE", 128),
		MaxCaptureFreshnessMs:     int64(envIntOrDefault("FLARE_CAPTURE_MAX_AGE_MS", 10000)),
		MutualCuriosityHoldMs:     3000,
		RealityVortexRadiusMeters: 500.0,
		RealityVortexWindowMs:     10 * 60 * 1000,
		RealityVortexMinCameras:   5,
		PodBaseTtlSeconds:         int64(envIntOrDefault("POD_BASE_TTL_SECONDS", 2700)),
		PodQuorumHoldMs:           int64(envIntOrDefault("POD_QUORUM_HOLD_MS", 5000)),
		PodQuorumExtensionSec:     int64(envIntOrDefault("POD_QUORUM_EXTENSION_SECONDS", 900)),
		PodGraceResonateSec:       int64(envIntOrDefault("POD_GRACE_RESONATE_SECONDS", 90)),
	}
}

// devDefaultSecrets enumerates local-only fallbacks that must never reach production.
var devDefaultSecrets = map[string]string{
	"JWT_ACCESS_SECRET":            "11223344556677889900aabbccddeeff11223344556677889900aabbccddeeff",
	"ATTESTATION_CHALLENGE_SECRET": "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210",
	"INTERNAL_SERVICE_AUTH_SECRET": "55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa55aa",
	"ON_DEVICE_NSFW_HMAC_SECRET":   "445566778899aabbccddeeff00112233445566778899aabbccddeeff00112233",
	"S3_SECRET_KEY":                "flare_minio_secret_change_me",
	"LIVEKIT_API_SECRET":           "secret_flare_local_livekit_min_32_chars_long",
}

func isHex64(s string) bool {
	if len(s) < 64 {
		return false
	}
	for _, c := range s {
		if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) {
			return false
		}
	}
	return true
}

// ValidateSecrets enforces >=64-char hex HMAC secrets in every environment, and in
// production (NODE_ENV=production) fails fast on any dev-default secret.
func (c GatewayConfig) ValidateSecrets() error {
	hexSecrets := map[string]string{
		"JWT_ACCESS_SECRET":            c.JwtAccessSecretHex,
		"ATTESTATION_CHALLENGE_SECRET": c.AttestationChallengeHex,
		"INTERNAL_SERVICE_AUTH_SECRET": c.InternalServiceSecretHex,
		"ON_DEVICE_NSFW_HMAC_SECRET":   c.OnDeviceNsfwSecretHex,
	}
	for name, v := range hexSecrets {
		if !isHex64(v) {
			return fmt.Errorf("SECRET_MUST_BE_HEX_64:%s", name)
		}
	}
	if c.Env != "production" {
		return nil
	}
	live := map[string]string{
		"JWT_ACCESS_SECRET":            c.JwtAccessSecretHex,
		"ATTESTATION_CHALLENGE_SECRET": c.AttestationChallengeHex,
		"INTERNAL_SERVICE_AUTH_SECRET": c.InternalServiceSecretHex,
		"ON_DEVICE_NSFW_HMAC_SECRET":   c.OnDeviceNsfwSecretHex,
		"S3_SECRET_KEY":                c.S3SecretKey,
		"LIVEKIT_API_SECRET":           c.LivekitAPISecret,
	}
	for name, devVal := range devDefaultSecrets {
		if strings.EqualFold(live[name], devVal) {
			return fmt.Errorf("PRODUCTION_DEFAULT_SECRET_FORBIDDEN:%s", name)
		}
	}
	if len(c.LivekitAPISecret) < 32 {
		return fmt.Errorf("LIVEKIT_API_SECRET_TOO_SHORT")
	}
	return nil
}

func envOrDefault(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func envIntOrDefault(key string, fallback int) int {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}
	if n, err := strconv.Atoi(raw); err == nil && n > 0 {
		return n
	}
	return fallback
}

func parseOrigins(raw string) []string {
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		trimmed := strings.TrimSpace(p)
		if trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}
