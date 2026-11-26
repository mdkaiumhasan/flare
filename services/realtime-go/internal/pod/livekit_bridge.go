package pod

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math"
)

var (
	ErrLivekitConfigMissing = errors.New("LIVEKIT_CREDENTIALS_MISSING")
	ErrParticipantMuted     = errors.New("PARTICIPANT_TRACK_MUTED_BY_SAFETY_SHIELD")
)

type CampfireSeatSpatial struct {
	SeatIndex  int     `json:"seatIndex"`
	AzimuthDeg float64 `json:"azimuthDeg"`
	StereoPan  float64 `json:"stereoPan"`
}

type LivekitParticipantGrant struct {
	WsURL               string                `json:"wsUrl"`
	RoomName            string                `json:"roomName"`
	AccessToken         string                `json:"accessToken"`
	ExpiresAtUnixMs     int64                 `json:"expiresAtUnixMs"`
	MaxCameraGlimpseMs  int64                 `json:"maxCameraGlimpseMs"`
	CanPublishMedia     bool                  `json:"canPublishMedia"`
	MySeat              CampfireSeatSpatial   `json:"mySeat"`
	CampfireLayout      []ParticipantSeatInfo `json:"campfireLayout"`
}

type ParticipantSeatInfo struct {
	UserID      string              `json:"userId"`
	DisplayName string              `json:"displayName"`
	Seat        CampfireSeatSpatial `json:"seat"`
	IsMuted     bool                `json:"isMuted"`
}

type livekitVideoGrant struct {
	RoomJoin          bool     `json:"roomJoin"`
	Room              string   `json:"room"`
	CanPublish        bool     `json:"canPublish"`
	CanSubscribe      bool     `json:"canSubscribe"`
	CanPublishData    bool     `json:"canPublishData"`
	CanPublishSources []string `json:"canPublishSources"`
}

type livekitJwtClaims struct {
	Iss      string            `json:"iss"`
	Sub      string            `json:"sub"`
	Name     string            `json:"name"`
	Jti      string            `json:"jti"`
	Nbf      int64             `json:"nbf"`
	Exp      int64             `json:"exp"`
	Metadata string            `json:"metadata"`
	Video    livekitVideoGrant `json:"video"`
}

// LivekitCampfireBridge (Phase 6.2) mints short-lived RFC 7519 HS256 LiveKit SFU tokens,
// computes 4..7 person Campfire Spatial Audio seating, and enforces 6s live camera glimpse limits.
type LivekitCampfireBridge struct {
	wsURL     string
	apiKey    string
	apiSecret []byte
}

func NewLivekitCampfireBridge(wsURL, apiKey, apiSecret string) (*LivekitCampfireBridge, error) {
	if wsURL == "" || apiKey == "" || len(apiSecret) < 16 {
		return nil, ErrLivekitConfigMissing
	}
	return &LivekitCampfireBridge{
		wsURL:     wsURL,
		apiKey:    apiKey,
		apiSecret: []byte(apiSecret),
	}, nil
}

// ComputeCampfireSeat distributes 4..7 campfire participants across a 220-degree front spatial arc
// (-110 deg .. +110 deg) with exact stereo pan in [-1.0, +1.0] matching @flare/shared.
func ComputeCampfireSeat(seatIndex, totalParticipants int) CampfireSeatSpatial {
	n := totalParticipants
	if n < 1 {
		n = 1
	}
	idx := ((seatIndex % n) + n) % n
	arcDeg := 0.0
	if n > 1 {
		arcDeg = -110.0 + (220.0*float64(idx))/float64(n-1)
	}
	azimuth := math.Mod(arcDeg+360.0, 360.0)
	azimuth = math.Round(azimuth*100.0) / 100.0
	pan := math.Round(math.Sin((arcDeg*math.Pi)/180.0)*10000.0) / 10000.0
	return CampfireSeatSpatial{
		SeatIndex:  idx,
		AzimuthDeg: azimuth,
		StereoPan:  pan,
	}
}

func (b *LivekitCampfireBridge) MintParticipantToken(
	podID string,
	userID string,
	displayName string,
	seat CampfireSeatSpatial,
	canPublish bool,
	podExpiresUnixMs int64,
	nowUnixMs int64,
) (string, int64, error) {
	// Cap rolling WebRTC token lifetime to min(15 minutes, pod remaining lifetime)
	maxTokenExpMs := nowUnixMs + 15*60*1000
	if podExpiresUnixMs < maxTokenExpMs {
		maxTokenExpMs = podExpiresUnixMs
	}
	if maxTokenExpMs <= nowUnixMs+1000 {
		maxTokenExpMs = nowUnixMs + 30*1000
	}

	var jtiBuf [12]byte
	_, _ = rand.Read(jtiBuf[:])

	metaBytes, _ := json.Marshal(map[string]any{
		"seatIndex":         seat.SeatIndex,
		"azimuthDeg":        seat.AzimuthDeg,
		"stereoPan":         seat.StereoPan,
		"maxCameraGlimpseS": 6,
	})

	sources := []string{}
	if canPublish {
		sources = []string{"microphone", "camera"}
	}

	claims := livekitJwtClaims{
		Iss:      b.apiKey,
		Sub:      userID,
		Name:     displayName,
		Jti:      hex.EncodeToString(jtiBuf[:]),
		Nbf:      (nowUnixMs / 1000) - 5,
		Exp:      maxTokenExpMs / 1000,
		Metadata: string(metaBytes),
		Video: livekitVideoGrant{
			RoomJoin:          true,
			Room:              podID,
			CanPublish:        canPublish,
			CanSubscribe:      true,
			CanPublishData:    canPublish,
			CanPublishSources: sources,
		},
	}

	headerJSON := `{"alg":"HS256","typ":"JWT"}`
	payloadBytes, err := json.Marshal(claims)
	if err != nil {
		return "", 0, err
	}

	encHeader := base64.RawURLEncoding.EncodeToString([]byte(headerJSON))
	encPayload := base64.RawURLEncoding.EncodeToString(payloadBytes)
	signingInput := encHeader + "." + encPayload

	mac := hmac.New(sha256.New, b.apiSecret)
	_, _ = mac.Write([]byte(signingInput))
	sig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))

	return signingInput + "." + sig, maxTokenExpMs, nil
}
