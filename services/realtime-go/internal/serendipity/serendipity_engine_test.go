package serendipity_test

import (
	"testing"

	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/cache"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/serendipity"
)

const testMasterKeyHex = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"

func TestCosmicGlitchMicroHexMatching(t *testing.T) {
	l2 := cache.NewValkeyL2Store(256)
	nats := cache.NewNatsMeshBridge()
	engine := serendipity.NewSerendipityEngine(l2, nats, testMasterKeyHex)

	nowMs := int64(1700000000000)

	// User A records beacon at downtown Austin coordinate
	resA, err := engine.RecordGlitchBeacon("user_alpha", 30.267200, -97.743100, nowMs)
	if err != nil {
		t.Fatalf("unexpected error for User A: %v", err)
	}
	if resA != nil {
		t.Fatalf("expected nil discovery for first visitor, got %+v", resA)
	}

	// User B records beacon at the same micro-hex (~1 meter away) 10 minutes later
	resB, err := engine.RecordGlitchBeacon("user_bravo", 30.267205, -97.743103, nowMs+600000)
	if err != nil {
		t.Fatalf("unexpected error for User B: %v", err)
	}
	if resB == nil {
		t.Fatalf("expected Cosmic Glitch discovery, got nil")
	}

	if resB.UserAID != "user_alpha" || resB.UserBID != "user_bravo" {
		t.Errorf("expected alpha and bravo, got %s and %s", resB.UserAID, resB.UserBID)
	}
	if resB.TimeDeltaMs != 600000 {
		t.Errorf("expected timeDelta 600000ms, got %d", resB.TimeDeltaMs)
	}
}

func TestSoundtrackSynchronicityMatching(t *testing.T) {
	engine := serendipity.NewSerendipityEngine(nil, nil, testMasterKeyHex)
	nowMs := int64(1700000000000)

	isrc := "USAT29900010"

	// Listener 1 plays track at offset 42s
	m1, err := engine.RecordPlayback("user_1", isrc, 42, nowMs)
	if err != nil {
		t.Fatalf("error: %v", err)
	}
	if m1 != nil {
		t.Fatalf("expected nil match for first listener, got %+v", m1)
	}

	// Listener 2 plays exact same track at offset 45s (delta 3s <= 5s window)
	m2, err := engine.RecordPlayback("user_2", isrc, 45, nowMs)
	if err != nil {
		t.Fatalf("error: %v", err)
	}
	if m2 == nil {
		t.Fatalf("expected soundtrack sync match, got nil")
	}
	if m2.OffsetDeltaSec != 3 {
		t.Errorf("expected offsetDelta 3, got %d", m2.OffsetDeltaSec)
	}

	// Listener 3 plays track at offset 55s (delta 10s > 5s window) -> no match
	m3, err := engine.RecordPlayback("user_3", isrc, 55, nowMs)
	if err != nil {
		t.Fatalf("error: %v", err)
	}
	if m3 != nil {
		t.Errorf("expected nil match for offset 55s, got %+v", m3)
	}
}

func TestCityShowdownBetaBinomialSplit(t *testing.T) {
	engine := serendipity.NewSerendipityEngine(nil, nil, testMasterKeyHex)
	nowMs := int64(1700000000000)
	showdownID := "shw_atx_test"

	// Cast balanced votes: 5 for A, 5 for B
	for i := 0; i < 5; i++ {
		_, err := engine.CastShowdownVote(showdownID, string(rune('a'+i)), "district_1", "A", nowMs)
		if err != nil {
			t.Fatalf("vote error: %v", err)
		}
		_, err = engine.CastShowdownVote(showdownID, string(rune('f'+i)), "district_1", "B", nowMs)
		if err != nil {
			t.Fatalf("vote error: %v", err)
		}
	}

	// Try double voting from same user -> must fail
	_, err := engine.CastShowdownVote(showdownID, "a", "district_1", "A", nowMs)
	if err == nil {
		t.Fatalf("expected duplicate vote error, got nil")
	}

	bal, isGolden := serendipity.ComputeBetaBinomialGoldenSplit(48, 52, 10, 10)
	if !isGolden {
		t.Errorf("expected 48/52 to be in golden split zone")
	}
	if bal < 0.8 {
		t.Errorf("expected high golden balance score, got %f", bal)
	}
}

func TestEphemeralPodPassLifecycle(t *testing.T) {
	engine := serendipity.NewSerendipityEngine(nil, nil, testMasterKeyHex)
	nowMs := int64(1700000000000)

	pass, err := engine.GeneratePodPass("issuer_user", "pod_omega_99", nowMs)
	if err != nil {
		t.Fatalf("pass gen error: %v", err)
	}
	if pass.PassToken == "" {
		t.Fatalf("expected non-empty pass token")
	}

	// Valid redemption within 60s
	redeemed, err := engine.RedeemPodPass(pass.PassToken, "guest_user", nowMs+15000)
	if err != nil {
		t.Fatalf("redemption error: %v", err)
	}
	if !redeemed.IsRedeemed {
		t.Fatalf("expected redeemed flag true")
	}

	// Double redemption attempt -> must fail
	_, err = engine.RedeemPodPass(pass.PassToken, "guest_user_2", nowMs+20000)
	if err == nil {
		t.Fatalf("expected already-redeemed error, got nil")
	}

	// Create expired pass
	passExpired, err := engine.GeneratePodPass("issuer_user_2", "pod_omega_99", nowMs)
	if err != nil {
		t.Fatalf("pass gen error: %v", err)
	}
	_, err = engine.RedeemPodPass(passExpired.PassToken, "guest_user_3", nowMs+65000)
	if err == nil {
		t.Fatalf("expected expired error, got nil")
	}
}
