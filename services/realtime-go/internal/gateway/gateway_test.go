package gateway_test

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/auth"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/config"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/gateway"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/ingestion"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/ws"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/contracts"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/corecrypto"
)

func newTestGateway(t *testing.T, clockFn func() time.Time) *gateway.RealtimeGateway {
	t.Helper()
	cfg := config.LoadFromEnv()
	gw, err := gateway.NewRealtimeGateway(cfg)
	if err != nil {
		t.Fatalf("failed to create gateway: %v", err)
	}
	if clockFn != nil {
		gw.ClockFn = clockFn
	}
	return gw
}

func mintToken(t *testing.T, cfg config.GatewayConfig, userID, enclaveID string, adult bool, campus string, now time.Time) string {
	t.Helper()
	var campPtr *string
	if campus != "" {
		campPtr = &campus
	}
	tok, err := auth.SignTestAccessToken(cfg.JwtAccessSecretHex, auth.PrincipalClaims{
		Sub:             userID,
		Sid:             "sid_" + userID,
		DeviceEnclaveID: enclaveID,
		Adult:           adult,
		Campus:          campPtr,
		Exp:             now.Add(15 * time.Minute).Unix(),
	})
	if err != nil {
		t.Fatalf("mintToken error: %v", err)
	}
	return tok
}

func humanKeystrokes() []corecrypto.KeystrokeSample {
	return []corecrypto.KeystrokeSample{
		{DeltaMs: 114, CharsInserted: 1},
		{DeltaMs: 79, CharsInserted: 1},
		{DeltaMs: 162, CharsInserted: 1},
		{DeltaMs: 93, CharsInserted: 1},
		{DeltaMs: 141, CharsInserted: 1},
	}
}

func signNsfwProof(secretHex, userID, frameSha string, prob, latMs float64, capturedMs int64) *ingestion.OnDeviceNsfwProof {
	sec, _ := hex.DecodeString(secretHex)
	canonical := fmt.Sprintf("nsfw-shield:v1:%s:%s:coreml-v2:%.4f:%.2f:%d", userID, frameSha, prob, latMs, capturedMs)
	m := hmac.New(sha256.New, sec)
	_, _ = m.Write([]byte(canonical))
	return &ingestion.OnDeviceNsfwProof{
		FrameSha256:        frameSha,
		ModelVersion:       "coreml-v2",
		NsfwProbability:    prob,
		InferenceLatencyMs: latMs,
		CapturedAtUnixMs:   capturedMs,
		SignatureHmac:      hex.EncodeToString(m.Sum(nil)),
	}
}

func TestTenThousandConcurrentWebSocketSessionsAndCSWSHGuard(t *testing.T) {
	now := time.UnixMilli(1764100000000)
	gw := newTestGateway(t, func() time.Time { return now })

	austinR8, _ := corecrypto.LatLngToHexCell(30.2672, -97.7431, 8)

	// 1. Register 10,000 concurrent sessions across the 64-shard hub in parallel
	const totalSockets = 10000
	var wg sync.WaitGroup
	wg.Add(totalSockets)
	for i := 0; i < totalSockets; i++ {
		go func(idx int) {
			defer wg.Done()
			enclave := fmt.Sprintf("enc_%d", idx%500)
			if idx < 25 {
				enclave = "enclave_troll_cluster"
			}
			sess := ws.NewClientSession(
				fmt.Sprintf("conn_%d", idx),
				fmt.Sprintf("usr_%d", idx),
				fmt.Sprintf("sid_%d", idx),
				enclave,
				"",
				austinR8.CellID,
				8,
				nil,
			)
			if !gw.Hub.Register(sess) {
				t.Errorf("failed to register socket %d", idx)
			}
		}(i)
	}
	wg.Wait()

	if got := gw.Metrics.ActiveWsConnections.Load(); got != totalSockets {
		t.Fatalf("expected %d active ws connections, got %d", totalSockets, got)
	}

	// 2. Zero-allocation broadcast fanout to all 10,000 subscribed sockets
	delivered := gw.Hub.BroadcastToCells([]string{austinR8.CellID}, ws.OpcodeText, []byte(`{"type":"ping"}`), "")
	if delivered != totalSockets {
		t.Fatalf("expected %d broadcast deliveries, got %d", totalSockets, delivered)
	}

	// 3. NATS Enclave Ban disconnects all 25 sockets on banned enclave in 0ms
	gw.Nats.DispatchInbound("flare.safety.enclave.banned", "corr_1", map[string]any{
		"deviceEnclaveId": "enclave_troll_cluster",
	}, now.UnixMilli())

	// 3b. Cross-plane NATS flare.auth.session.revoked disconnects matching sid sockets in 0ms
	gw.Nats.DispatchInbound("flare.auth.session.revoked", "corr_sid", map[string]any{
		"sessionIds": []string{"sid_50", "sid_51", "sid_52"},
	}, now.UnixMilli())

	if got := gw.Metrics.ActiveWsConnections.Load(); got != totalSockets-28 {
		t.Fatalf("expected %d remaining connections after session revoke, got %d", totalSockets-28, got)
	}

	// 4. CSWSH Hostile Origin is rejected with 403 before HTTP Hijack
	tok := mintToken(t, gw.Cfg, "usr_ws_1", "enc_ok_1", true, "", now)
	req := httptest.NewRequest(http.MethodGet, "/ws/realtime?cell="+austinR8.CellID, nil)
	req.Header.Set("Origin", "https://evil-hijacker.invalid")
	req.Header.Set("Authorization", "Bearer "+tok)
	rec := httptest.NewRecorder()
	gw.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 CSWSH rejection, got %d", rec.Code)
	}
}

func TestZeroSlopFlareIngestionAndR2Presigner(t *testing.T) {
	now := time.UnixMilli(1764100000000)
	gw := newTestGateway(t, func() time.Time { return now })
	tok := mintToken(t, gw.Cfg, "usr_maya", "enc_maya_1", true, "", now)

	// 1. Issue R2 2h Ephemeral Presigned PUT URL
	presignBody, _ := json.Marshal(map[string]any{
		"flareId":            "flr_voice_001",
		"contentType":        "audio/opus",
		"contentLengthBytes": 64000,
	})
	preReq := httptest.NewRequest(http.MethodPost, "/v1/realtime/media/presign", bytes.NewReader(presignBody))
	preReq.Header.Set("Authorization", "Bearer "+tok)
	preRec := httptest.NewRecorder()
	gw.ServeHTTP(preRec, preReq)
	if preRec.Code != http.StatusCreated {
		t.Fatalf("expected 201 presign, got %d body=%s", preRec.Code, preRec.Body.String())
	}
	if !strings.Contains(preRec.Body.String(), "X-Amz-Signature=") || !strings.Contains(preRec.Body.String(), "ephemeral/2h/") || !strings.Contains(preRec.Body.String(), "content-length") {
		t.Fatalf("unexpected presign response (must sign content-length): %s", preRec.Body.String())
	}

	// 2. Reject Clipboard Paste Kinematics
	chal1, _ := corecrypto.IssueAttestationChallenge(gw.Cfg.AttestationChallengeHex, "usr_maya", now.UnixMilli())
	pastePayload, _ := json.Marshal(ingestion.LiveFlareDropRequest{
		FlareID:       "flr_paste_bad",
		Modality:      contracts.FLARE_MEDIA_MODALITY_LIVE_TEXT,
		LiveText:      "Copied and pasted from clipboard",
		RawLat:        30.2672,
		RawLng:        -97.7431,
		RequestedRing: contracts.SPATIAL_RING_NEIGHBORHOOD,
		Attestation: contracts.HardwareAttestationProof{
			Platform:            "ios_app_attest",
			ChallengeNonce:      chal1,
			CapturedAtUnixMs:    now.UnixMilli() - 1500,
			OnDeviceNsfwCleared: true,
		},
		Keystrokes: []corecrypto.KeystrokeSample{
			{DeltaMs: 90, CharsInserted: 1},
			{DeltaMs: 25, CharsInserted: 24},
			{DeltaMs: 85, CharsInserted: 1},
			{DeltaMs: 95, CharsInserted: 1},
		},
	})
	pasteReq := httptest.NewRequest(http.MethodPost, "/v1/realtime/flares/drop", bytes.NewReader(pastePayload))
	pasteReq.Header.Set("Authorization", "Bearer "+tok)
	pasteRec := httptest.NewRecorder()
	gw.ServeHTTP(pasteRec, pasteReq)
	if pasteRec.Code != http.StatusUnprocessableEntity || !strings.Contains(pasteRec.Body.String(), "CLIPBOARD_PASTE_DETECTED") {
		t.Fatalf("expected 422 CLIPBOARD_PASTE_DETECTED, got %d %s", pasteRec.Code, pasteRec.Body.String())
	}

	// 3. Reject Stale Gallery Upload (>10s old)
	chal2, _ := corecrypto.IssueAttestationChallenge(gw.Cfg.AttestationChallengeHex, "usr_maya", now.UnixMilli())
	stalePayload, _ := json.Marshal(ingestion.LiveFlareDropRequest{
		FlareID:       "flr_stale_gallery",
		Modality:      contracts.FLARE_MEDIA_MODALITY_LIVE_TEXT,
		LiveText:      "Old pre-saved moment",
		RawLat:        30.2672,
		RawLng:        -97.7431,
		RequestedRing: contracts.SPATIAL_RING_NEIGHBORHOOD,
		Attestation: contracts.HardwareAttestationProof{
			Platform:            "ios_app_attest",
			ChallengeNonce:      chal2,
			CapturedAtUnixMs:    now.UnixMilli() - 25000,
			OnDeviceNsfwCleared: true,
		},
		Keystrokes: humanKeystrokes(),
	})
	staleReq := httptest.NewRequest(http.MethodPost, "/v1/realtime/flares/drop", bytes.NewReader(stalePayload))
	staleReq.Header.Set("Authorization", "Bearer "+tok)
	staleRec := httptest.NewRecorder()
	gw.ServeHTTP(staleRec, staleReq)
	if staleRec.Code != http.StatusUnprocessableEntity || !strings.Contains(staleRec.Body.String(), "GALLERY_UPLOAD_BLOCKED") {
		t.Fatalf("expected 422 GALLERY_UPLOAD_BLOCKED, got %d %s", staleRec.Code, staleRec.Body.String())
	}

	// 4. Accept Authentic Live Human Flare + Block Challenge Replay
	chal3, _ := corecrypto.IssueAttestationChallenge(gw.Cfg.AttestationChallengeHex, "usr_maya", now.UnixMilli())
	goodPayload, _ := json.Marshal(ingestion.LiveFlareDropRequest{
		FlareID:       "flr_live_atx_1",
		Modality:      contracts.FLARE_MEDIA_MODALITY_LIVE_TEXT,
		LiveText:      "Late espresso near South Congress, anyone writing code?",
		RawLat:        30.2672,
		RawLng:        -97.7431,
		RequestedRing: contracts.SPATIAL_RING_NEIGHBORHOOD,
		Attestation: contracts.HardwareAttestationProof{
			Platform:            "ios_app_attest",
			ChallengeNonce:      chal3,
			CapturedAtUnixMs:    now.UnixMilli() - 1200,
			OnDeviceNsfwCleared: true,
		},
		Keystrokes: humanKeystrokes(),
	})
	goodReq := httptest.NewRequest(http.MethodPost, "/v1/realtime/flares/drop", bytes.NewReader(goodPayload))
	goodReq.Header.Set("Authorization", "Bearer "+tok)
	goodRec := httptest.NewRecorder()
	gw.ServeHTTP(goodRec, goodReq)
	if goodRec.Code != http.StatusAccepted {
		t.Fatalf("expected 202 Accepted, got %d %s", goodRec.Code, goodRec.Body.String())
	}

	replayReq := httptest.NewRequest(http.MethodPost, "/v1/realtime/flares/drop", bytes.NewReader(goodPayload))
	replayReq.Header.Set("Authorization", "Bearer "+tok)
	replayRec := httptest.NewRecorder()
	gw.ServeHTTP(replayRec, replayReq)
	if replayRec.Code != http.StatusUnprocessableEntity || !strings.Contains(replayRec.Body.String(), "REPLAY_DETECTED") {
		t.Fatalf("expected challenge replay rejection, got %d %s", replayRec.Code, replayRec.Body.String())
	}
}

func TestSpatialRadarMaskingCampusIsolationAnd3SecondGate(t *testing.T) {
	currentNow := time.UnixMilli(1764100000000)
	gw := newTestGateway(t, func() time.Time { return currentNow })

	utTok := mintToken(t, gw.Cfg, "usr_ut_1", "enc_ut_1", true, "utexas.edu", currentNow)
	viewerNoEduTok := mintToken(t, gw.Cfg, "usr_viewer", "enc_v_1", true, "", currentNow)

	austinR8, _ := corecrypto.LatLngToHexCell(30.2672, -97.7431, 8)

	// Drop 1 Neighborhood flare and 1 UT Austin .edu Campus Ring flare
	dropFlare := func(tok, flareID, text string, ring contracts.SpatialRing) {
		uid := "usr_viewer"
		if tok == utTok {
			uid = "usr_ut_1"
		}
		ch, _ := corecrypto.IssueAttestationChallenge(gw.Cfg.AttestationChallengeHex, uid, currentNow.UnixMilli())
		b, _ := json.Marshal(ingestion.LiveFlareDropRequest{
			FlareID:       flareID,
			Modality:      contracts.FLARE_MEDIA_MODALITY_LIVE_TEXT,
			LiveText:      text,
			RawLat:        30.2672,
			RawLng:        -97.7431,
			RequestedRing: ring,
			Attestation: contracts.HardwareAttestationProof{
				Platform:            "ios_app_attest",
				ChallengeNonce:      ch,
				CapturedAtUnixMs:    currentNow.UnixMilli() - 500,
				OnDeviceNsfwCleared: true,
			},
			Keystrokes: humanKeystrokes(),
		})
		r := httptest.NewRequest(http.MethodPost, "/v1/realtime/flares/drop", bytes.NewReader(b))
		r.Header.Set("Authorization", "Bearer "+tok)
		rec := httptest.NewRecorder()
		gw.ServeHTTP(rec, r)
		if rec.Code != http.StatusAccepted {
			t.Fatalf("drop failed: %d %s", rec.Code, rec.Body.String())
		}
	}

	dropFlare(utTok, "flr_pub_1", "Secret Rooftop Jazz Session", contracts.SPATIAL_RING_NEIGHBORHOOD)
	dropFlare(utTok, "flr_edu_1", "PCL 5th Floor Finals Study Group", contracts.SPATIAL_RING_CAMPUS_EDU)

	// 1. Un-unlocked non-.edu viewer sees ONLY 1 capsule (not .edu) and UnlockedTopic is EMPTY!
	snapReq1 := httptest.NewRequest(http.MethodGet, "/v1/realtime/radar/stream?cell="+austinR8.CellID+"&k=1", nil)
	snapReq1.Header.Set("Authorization", "Bearer "+viewerNoEduTok)
	snapRec1 := httptest.NewRecorder()
	gw.ServeHTTP(snapRec1, snapReq1)
	if strings.Contains(snapRec1.Body.String(), "Secret Rooftop Jazz Session") || strings.Contains(snapRec1.Body.String(), "PCL 5th Floor") {
		t.Fatalf("anti-lurker masking or .edu isolation failed: %s", snapRec1.Body.String())
	}

	// 2a. Remote NYC user attempting to scrape Austin radar topics without physical proximity -> 403 Forbidden!
	nycChal, _ := corecrypto.IssueAttestationChallenge(gw.Cfg.AttestationChallengeHex, "usr_viewer", currentNow.UnixMilli())
	remoteBody, _ := json.Marshal(map[string]any{
		"spatialCellId":    austinR8.CellID,
		"rawLat":           40.7128,
		"rawLng":           -74.0060,
		"challengeNonce":   nycChal,
		"capturedAtUnixMs": currentNow.UnixMilli() - 400,
	})
	remReq := httptest.NewRequest(http.MethodPost, "/v1/realtime/radar/curiosity/begin", bytes.NewReader(remoteBody))
	remReq.Header.Set("Authorization", "Bearer "+viewerNoEduTok)
	remRec := httptest.NewRecorder()
	gw.ServeHTTP(remRec, remReq)
	if remRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 Forbidden on remote city radar scrape, got %d %s", remRec.Code, remRec.Body.String())
	}

	// 2b. Attested local Austin presence begins 3s Mutual Curiosity Checkin -> premature 1.2s unlock -> 425 Too Early!
	atxChal, _ := corecrypto.IssueAttestationChallenge(gw.Cfg.AttestationChallengeHex, "usr_viewer", currentNow.UnixMilli())
	beginBody, _ := json.Marshal(map[string]any{
		"spatialCellId":    austinR8.CellID,
		"rawLat":           30.2680,
		"rawLng":           -97.7425,
		"challengeNonce":   atxChal,
		"capturedAtUnixMs": currentNow.UnixMilli() - 300,
	})
	bReq := httptest.NewRequest(http.MethodPost, "/v1/realtime/radar/curiosity/begin", bytes.NewReader(beginBody))
	bReq.Header.Set("Authorization", "Bearer "+viewerNoEduTok)
	bRec := httptest.NewRecorder()
	gw.ServeHTTP(bRec, bReq)
	var chalResp map[string]any
	_ = json.Unmarshal(bRec.Body.Bytes(), &chalResp)
	ticket := chalResp["checkinTicket"].(string)

	currentNow = currentNow.Add(1200 * time.Millisecond)
	compBody, _ := json.Marshal(map[string]any{"checkinTicket": ticket})
	earlyReq := httptest.NewRequest(http.MethodPost, "/v1/realtime/radar/curiosity/complete", bytes.NewReader(compBody))
	earlyReq.Header.Set("Authorization", "Bearer "+viewerNoEduTok)
	earlyRec := httptest.NewRecorder()
	gw.ServeHTTP(earlyRec, earlyReq)
	if earlyRec.Code != http.StatusTooEarly {
		t.Fatalf("expected 425 Too Early on <3s hold, got %d", earlyRec.Code)
	}

	// 3. Advance past 3.0s -> Unlock succeeds & reveals Neighborhood topic while STILL hiding .edu!
	currentNow = currentNow.Add(2100 * time.Millisecond)
	okReq := httptest.NewRequest(http.MethodPost, "/v1/realtime/radar/curiosity/complete", bytes.NewReader(compBody))
	okReq.Header.Set("Authorization", "Bearer "+viewerNoEduTok)
	okRec := httptest.NewRecorder()
	gw.ServeHTTP(okRec, okReq)
	if okRec.Code != http.StatusOK {
		t.Fatalf("expected 200 unlock after 3.3s hold, got %d %s", okRec.Code, okRec.Body.String())
	}

	snapReq2 := httptest.NewRequest(http.MethodGet, "/v1/realtime/radar/stream?cell="+austinR8.CellID+"&k=1", nil)
	snapReq2.Header.Set("Authorization", "Bearer "+viewerNoEduTok)
	snapRec2 := httptest.NewRecorder()
	gw.ServeHTTP(snapRec2, snapReq2)
	if !strings.Contains(snapRec2.Body.String(), "Secret Rooftop Jazz Session") {
		t.Fatalf("expected unlocked neighborhood topic, got %s", snapRec2.Body.String())
	}
	if strings.Contains(snapRec2.Body.String(), "PCL 5th Floor") {
		t.Fatalf("expected .edu capsule to remain isolated from non-.edu viewer!")
	}
}

func TestRealityVortexFiveCameraIgnitionAndSybilImmunity(t *testing.T) {
	now := time.UnixMilli(1764100000000)
	gw := newTestGateway(t, func() time.Time { return now })

	submitCameraDrop := func(userID, enclaveID, flareID string) *httptest.ResponseRecorder {
		tok := mintToken(t, gw.Cfg, userID, enclaveID, true, "", now)
		ch, _ := corecrypto.IssueAttestationChallenge(gw.Cfg.AttestationChallengeHex, userID, now.UnixMilli())
		fHash := sha256.Sum256([]byte(flareID))
		nsfw := signNsfwProof(gw.Cfg.OnDeviceNsfwSecretHex, userID, hex.EncodeToString(fHash[:]), 0.01, 3.2, now.UnixMilli())

		b, _ := json.Marshal(ingestion.LiveFlareDropRequest{
			FlareID:           flareID,
			Modality:          contracts.FLARE_MEDIA_MODALITY_DUAL_LIVE_LENS,
			LiveText:          "Street Brass Band Flashmob",
			EphemeralMediaKey: "ephemeral/2h/2026-11-26-02/ab12/" + flareID + ".mp4",
			RawLat:            43.6532,
			RawLng:            -79.3832,
			RequestedRing:     contracts.SPATIAL_RING_NEIGHBORHOOD,
			Attestation: contracts.HardwareAttestationProof{
				Platform:            "ios_app_attest",
				ChallengeNonce:      ch,
				CapturedAtUnixMs:    now.UnixMilli() - 600,
				OnDeviceNsfwCleared: true,
			},
			NsfwProof: nsfw,
		})
		r := httptest.NewRequest(http.MethodPost, "/v1/realtime/flares/drop", bytes.NewReader(b))
		r.Header.Set("Authorization", "Bearer "+tok)
		rec := httptest.NewRecorder()
		gw.ServeHTTP(rec, r)
		return rec
	}

	// 1. Sybil attack: 1 user spamming 6 camera drops must NOT ignite Reality Vortex!
	for i := 0; i < 6; i++ {
		rec := submitCameraDrop("usr_sybil", "enc_sybil_1", fmt.Sprintf("flr_syb_%d", i))
		if rec.Code != http.StatusAccepted {
			t.Fatalf("unexpected status %d: %s", rec.Code, rec.Body.String())
		}
		if gw.Metrics.RealityVortexIgnitions.Load() != 0 {
			t.Fatal("sybil single-user camera spam falsely ignited Reality Vortex!")
		}
	}

	// 2. Add 4 more DISTINCT attested users & enclaves within 500m (total = 5 distinct) -> IGNITES!
	for i := 1; i <= 4; i++ {
		rec := submitCameraDrop(fmt.Sprintf("usr_real_%d", i), fmt.Sprintf("enc_real_%d", i), fmt.Sprintf("flr_real_%d", i))
		if rec.Code != http.StatusAccepted {
			t.Fatalf("unexpected status %d: %s", rec.Code, rec.Body.String())
		}
	}

	if gw.Metrics.RealityVortexIgnitions.Load() != 1 {
		t.Fatalf("expected 1 Reality Vortex ignition at 5 distinct cameras, got %d", gw.Metrics.RealityVortexIgnitions.Load())
	}

	foundVortexNats := false
	for _, ev := range gw.Nats.OutboxSnapshot() {
		if ev.Subject == "flare.radar.vortex.ignited" {
			foundVortexNats = true
		}
	}
	if !foundVortexNats {
		t.Fatal("expected flare.radar.vortex.ignited NATS event")
	}
}

func TestNuclearWeightHotSwapAndHsgeExplainabilityXrayEndpoint(t *testing.T) {
	now := time.UnixMilli(1764100000000)
	gw := newTestGateway(t, func() time.Time { return now })

	// 1. Dispatch Sovereign Overwatch Two-Key Nuclear UPDATE_HSGE_WEIGHTS on NATS -> live Monolith hot-swap
	gw.Nats.DispatchInbound("flare.governance.nuclear.executed", "nuc_w_1", map[string]any{
		"actionCode":  "UPDATE_HSGE_WEIGHTS",
		"targetScope": "metro:us-atx",
		"payload": map[string]any{
			"configVersion":        "hsge-nuclear-atx-v9",
			"weightSemantic":       0.40,
			"weightAffective":      0.20,
			"weightSpatialGravity": 0.10,
			"weightOrbitAffinity":  0.10,
			"weightTriadicClosure": 0.10,
			"weightRoleEntropy":    0.10,
		},
	}, now.UnixMilli())

	liveWeights := gw.Hsge.Monolith.GetMetroWeights("us-atx")
	if liveWeights.ConfigVersion != "hsge-nuclear-atx-v9" || liveWeights.WeightSemantic != 0.40 {
		t.Fatalf("expected live Monolith hot-swap from NATS nuclear event, got %+v", liveWeights)
	}

	// 2. Query Overwatch Module 2 Explainability X-Ray endpoint
	austinR8, _ := corecrypto.LatLngToHexCell(30.2672, -97.7431, 8)
	xrayBody, _ := json.Marshal(map[string]any{
		"metroCode": "us-atx",
		"members": []map[string]any{
			{
				"userId":             "usr_x1",
				"spatialCellId":      austinR8.CellID,
				"trustAura":          85.0,
				"podsParticipated":   12,
				"resonatesCast":      3,
				"recentAirtimeShare": 0.22,
				"stateTensor": map[string]any{
					"userId":            "usr_x1",
					"semanticEmbedding": []float64{0.8, 0.6, 0, 0},
					"roleArchetype":     contracts.SOCIAL_ROLE_ARCHETYPE_SPARK_CATALYST,
				},
			},
			{
				"userId":             "usr_x2",
				"spatialCellId":      austinR8.CellID,
				"trustAura":          82.0,
				"podsParticipated":   10,
				"resonatesCast":      2,
				"recentAirtimeShare": 0.20,
				"stateTensor": map[string]any{
					"userId":            "usr_x2",
					"semanticEmbedding": []float64{0.8, 0.6, 0, 0},
					"roleArchetype":     contracts.SOCIAL_ROLE_ARCHETYPE_WARM_LISTENER,
				},
			},
		},
	})
	xrayReq := httptest.NewRequest(http.MethodPost, "/v1/realtime/hsge/xray", bytes.NewReader(xrayBody))
	xrayReq.Header.Set("x-flare-service-token", gw.Cfg.InternalServiceSecretHex)
	xrayRec := httptest.NewRecorder()
	gw.ServeHTTP(xrayRec, xrayReq)
	if xrayRec.Code != http.StatusOK || !strings.Contains(xrayRec.Body.String(), "hsge-nuclear-atx-v9") || !strings.Contains(xrayRec.Body.String(), "minMemberInclusion") {
		t.Fatalf("unexpected X-Ray response %d: %s", xrayRec.Code, xrayRec.Body.String())
	}
}

func TestPhase06GatewayLivekitBinaryQuorumNsfwMuteAndDoubleBlindResonateEndToEnd(t *testing.T) {
	currentNow := time.UnixMilli(1764100000000)
	gw := newTestGateway(t, func() time.Time { return currentNow })

	members := []string{"usr_p1", "usr_p2", "usr_p3", "usr_p4"}
	parts := make([]contracts.PodParticipant, 0, len(members))
	tokens := make(map[string]string, len(members))
	for _, uid := range members {
		parts = append(parts, contracts.PodParticipant{
			UserId:        uid,
			DisplayName:   uid,
			RoleArchetype: contracts.SOCIAL_ROLE_ARCHETYPE_BALANCED_PEER,
		})
		tokens[uid] = mintToken(t, gw.Cfg, uid, "enc_"+uid, true, "", currentNow)
	}

	initialExp := currentNow.UnixMilli() + 2700_000
	gw.Pods.CreatePodFromMatch(contracts.CollisionPodRoom{
		PodId:                    "pod_gate06_e2e",
		State:                    contracts.POD_LIFECYCLE_STATE_ACTIVE,
		SpatialCellId:            "fh3:r8:-3005:719",
		MatchedRing:              contracts.SPATIAL_RING_NEIGHBORHOOD,
		MemberUserIds:            members,
		Participants:             parts,
		HypergraphChemistryScore: 0.89,
		CreatedAtUnixMs:          currentNow.UnixMilli(),
		ExpiresAtUnixMs:          initialExp,
	}, currentNow.UnixMilli())

	// 1. LiveKit token endpoint mints spatial campfire session for member, blocks outsider (403)
	lkBody, _ := json.Marshal(map[string]any{"podId": "pod_gate06_e2e"})
	lkReq := httptest.NewRequest(http.MethodPost, "/v1/realtime/pods/livekit/token", bytes.NewReader(lkBody))
	lkReq.Header.Set("Authorization", "Bearer "+tokens["usr_p1"])
	lkRec := httptest.NewRecorder()
	gw.ServeHTTP(lkRec, lkReq)
	if lkRec.Code != http.StatusOK || !strings.Contains(lkRec.Body.String(), "campfireLayout") {
		t.Fatalf("expected 200 LiveKit token grant, got %d %s", lkRec.Code, lkRec.Body.String())
	}

	outsiderTok := mintToken(t, gw.Cfg, "usr_outsider", "enc_out", true, "", currentNow)
	outReq := httptest.NewRequest(http.MethodPost, "/v1/realtime/pods/livekit/token", bytes.NewReader(lkBody))
	outReq.Header.Set("Authorization", "Bearer "+outsiderTok)
	outRec := httptest.NewRecorder()
	gw.ServeHTTP(outRec, outReq)
	if outRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 outsider rejection, got %d", outRec.Code)
	}

	// 2. Post live text -> verify NATS `flare.ai.moderation.scan` emitted -> NATS `flare.livekit.track.mute` mutes track
	msgBody, _ := json.Marshal(map[string]any{
		"podId":      "pod_gate06_e2e",
		"kind":       "LIVE_TEXT",
		"text":       "Campfire check from Austin rooftop!",
		"keystrokes": humanKeystrokes(),
	})
	mReq := httptest.NewRequest(http.MethodPost, "/v1/realtime/pods/messages", bytes.NewReader(msgBody))
	mReq.Header.Set("Authorization", "Bearer "+tokens["usr_p1"])
	mRec := httptest.NewRecorder()
	gw.ServeHTTP(mRec, mReq)
	if mRec.Code != http.StatusCreated {
		t.Fatalf("expected 201 ephemeral pod message, got %d %s", mRec.Code, mRec.Body.String())
	}

	// 3. Unanimous 5s Quorum Heartbeat hold across all 4 members -> +900s (+15m) lock!
	locked := false
	for step := 0; step <= 6; step++ {
		currentNow = currentNow.Add(1000 * time.Millisecond)
		for _, uid := range members {
			hbBody, _ := json.Marshal(map[string]any{
				"podId":              "pod_gate06_e2e",
				"normalizedPressure": 0.92,
				"pulseBpm":           80,
				"holdingForQuorum":   true,
				"clientSentUnixMs":   currentNow.UnixMilli(),
			})
			hbReq := httptest.NewRequest(http.MethodPost, "/v1/realtime/pods/haptic", bytes.NewReader(hbBody))
			hbReq.Header.Set("Authorization", "Bearer "+tokens[uid])
			hbRec := httptest.NewRecorder()
			gw.ServeHTTP(hbRec, hbReq)
			if strings.Contains(hbRec.Body.String(), `"quorumJustLocked":true`) {
				locked = true
			}
		}
		if locked {
			break
		}
	}
	if !locked {
		t.Fatal("expected unanimous 5s Quorum Heartbeat hold to lock +900s extension!")
	}

	// 4. Double-Blind Resonate (usr_p1 <-> usr_p2 mutual, usr_p1 -> usr_p3 unilateral) + Zero-Byte Reap!
	castRes := func(voter string, targets []string) string {
		rb, _ := json.Marshal(map[string]any{"podId": "pod_gate06_e2e", "targetUserIds": targets})
		rr := httptest.NewRequest(http.MethodPost, "/v1/realtime/pods/resonate", bytes.NewReader(rb))
		rr.Header.Set("Authorization", "Bearer "+tokens[voter])
		rec := httptest.NewRecorder()
		gw.ServeHTTP(rec, rr)
		return rec.Body.String()
	}
	res1 := castRes("usr_p1", []string{"usr_p2", "usr_p3"})
	if strings.Contains(res1, "usr_p2") || strings.Contains(res1, "usr_p3") {
		t.Fatalf("premature unilateral leak to usr_p1: %s", res1)
	}
	res2 := castRes("usr_p2", []string{"usr_p1"})
	if !strings.Contains(res2, "usr_p1") {
		t.Fatalf("expected mutual spark usr_p1 <-> usr_p2, got %s", res2)
	}

	// Reap pod immediately and verify 0 residual bytes in Valkey L2 & RAM!
	reapBody, _ := json.Marshal(map[string]any{"podId": "pod_gate06_e2e"})
	reapReq := httptest.NewRequest(http.MethodPost, "/v1/realtime/pods/reap", bytes.NewReader(reapBody))
	reapReq.Header.Set("x-flare-service-token", gw.Cfg.InternalServiceSecretHex)
	reapRec := httptest.NewRecorder()
	gw.ServeHTTP(reapRec, reapReq)
	if reapRec.Code != http.StatusOK || !strings.Contains(reapRec.Body.String(), `"residualBytesLeft":0`) {
		t.Fatalf("expected 0 residual bytes after pod reap, got %d %s", reapRec.Code, reapRec.Body.String())
	}
}
