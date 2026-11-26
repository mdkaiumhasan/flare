package orbit

import (
	"testing"
	"time"

	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/cache"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/contracts"
)

const testMasterKey = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"

func TestAmbientPresencePrivacyAndExpiry(t *testing.T) {
	l2 := cache.NewValkeyL2Store(256)
	nats := cache.NewNatsMeshBridge()
	engine, err := NewAmbientOrbitEngine(l2, nats, testMasterKey)
	if err != nil {
		t.Fatalf("unexpected error creating engine: %v", err)
	}

	userA := "user_alice_01"
	userB := "user_bob_02"
	userC := "user_charlie_03"
	userD := "user_stranger_04"
	nowMs := time.Now().UnixMilli()

	// Configure tiers:
	// Alice and Bob: INNER_ORBIT
	// Alice and Charlie: OUTER_ORBIT
	// Alice and Stranger: UNSPECIFIED
	engine.SetCachedTier(userA, userB, contracts.ORBIT_TIER_INNER_ORBIT)
	engine.SetCachedTier(userA, userC, contracts.ORBIT_TIER_OUTER_ORBIT)

	// Alice sets active ambient presence with audio enabled
	presence := engine.UpdatePresence(AmbientPresenceState{
		UserID:        userA,
		Tier:          contracts.ORBIT_TIER_INNER_ORBIT,
		StatusBeacon:  "Studying at library",
		SpatialCellID: "882681e649fffff",
		IsAudioActive: true,
		IsMuted:       false,
	}, nowMs)

	if presence.ExpiresAtUnixMs <= nowMs {
		t.Fatalf("expected presence to expire in future, got %d vs %d", presence.ExpiresAtUnixMs, nowMs)
	}

	// 1. Alice viewing herself sees full state
	selfView, ok := engine.GetPresence(userA, userA, nowMs)
	if !ok || !selfView.IsAudioActive || selfView.IsMuted {
		t.Fatalf("expected alice to see full audio presence for herself")
	}

	// 2. Bob (INNER_ORBIT) sees full audio presence
	bobView, ok := engine.GetPresence(userA, userB, nowMs)
	if !ok {
		t.Fatalf("expected bob to see alice presence")
	}
	if !bobView.IsAudioActive || bobView.IsMuted {
		t.Fatalf("expected inner orbit peer to see active audio and unmuted state")
	}

	// 3. Charlie (OUTER_ORBIT) sees status beacon but audio is redacted
	charlieView, ok := engine.GetPresence(userA, userC, nowMs)
	if !ok {
		t.Fatalf("expected charlie to see outer presence")
	}
	if charlieView.StatusBeacon != "Studying at library" {
		t.Errorf("expected status beacon to be visible, got %s", charlieView.StatusBeacon)
	}
	if charlieView.IsAudioActive || !charlieView.IsMuted {
		t.Fatalf("expected outer orbit peer to have audio redacted, got active=%v muted=%v",
			charlieView.IsAudioActive, charlieView.IsMuted)
	}

	// 4. Stranger (UNSPECIFIED) cannot see presence at all
	strangerView, ok := engine.GetPresence(userA, userD, nowMs)
	if ok || strangerView != nil {
		t.Fatalf("expected stranger to be denied presence access")
	}

	// 5. Disarm removes presence immediately
	engine.DisarmPresence(userA)
	afterDisarm, ok := engine.GetPresence(userA, userB, nowMs)
	if ok || afterDisarm != nil {
		t.Fatalf("expected presence to be gone after disarm")
	}
}

func TestDoubleBlindOpenDoorMatching(t *testing.T) {
	l2 := cache.NewValkeyL2Store(256)
	nats := cache.NewNatsMeshBridge()
	engine, err := NewAmbientOrbitEngine(l2, nats, testMasterKey)
	if err != nil {
		t.Fatalf("unexpected error creating engine: %v", err)
	}

	userA := "user_alice_01"
	userB := "user_bob_02"
	nowMs := time.Now().UnixMilli()
	epochSlot := int64(100)
	spatialCell := "882681e649fffff"
	intent := "COFFEE"

	// 1. Alice submits Open Door beacon for Bob
	subA := OpenDoorSubmission{
		UserID:        userA,
		PeerUserID:    userB,
		IntentCode:    intent,
		SpatialCellID: spatialCell,
		EpochSlot:     epochSlot,
	}
	resA, matchedA, err := engine.SubmitOpenDoorBeacon(subA, nowMs)
	if err != nil {
		t.Fatalf("unexpected error on subA: %v", err)
	}
	if matchedA || resA != nil {
		t.Fatalf("zero-leak guarantee violated: Alice submission must return matched=false without peer")
	}

	// 2. Bob submits Open Door beacon for Alice with matching intent and epoch
	subB := OpenDoorSubmission{
		UserID:        userB,
		PeerUserID:    userA,
		IntentCode:    intent,
		SpatialCellID: spatialCell,
		EpochSlot:     epochSlot,
	}
	resB, matchedB, err := engine.SubmitOpenDoorBeacon(subB, nowMs)
	if err != nil {
		t.Fatalf("unexpected error on subB: %v", err)
	}
	if !matchedB || resB == nil {
		t.Fatalf("expected double-blind resonance match when both peers submit")
	}
	if resB.UserA != userA || resB.UserB != userB {
		t.Fatalf("unexpected matched users: %s, %s", resB.UserA, resB.UserB)
	}
	if resB.IntentCode != intent {
		t.Fatalf("unexpected intent code: %s", resB.IntentCode)
	}

	// 3. Re-submitting should now be unmatched because the beacon was atomically consumed
	resRe, matchedRe, _ := engine.SubmitOpenDoorBeacon(subB, nowMs)
	if matchedRe || resRe != nil {
		t.Fatalf("expected consumed beacon to not match again")
	}
}

func TestDoubleBlindOpenDoorMismatchedIntent(t *testing.T) {
	l2 := cache.NewValkeyL2Store(256)
	nats := cache.NewNatsMeshBridge()
	engine, err := NewAmbientOrbitEngine(l2, nats, testMasterKey)
	if err != nil {
		t.Fatalf("unexpected error creating engine: %v", err)
	}

	userA := "user_alice_01"
	userB := "user_bob_02"
	nowMs := time.Now().UnixMilli()

	// Alice submits COFFEE
	_, matchedA, _ := engine.SubmitOpenDoorBeacon(OpenDoorSubmission{
		UserID:        userA,
		PeerUserID:    userB,
		IntentCode:    "COFFEE",
		SpatialCellID: "882681e649fffff",
		EpochSlot:     200,
	}, nowMs)
	if matchedA {
		t.Fatalf("expected no match")
	}

	// Bob submits STUDY (different intent code)
	_, matchedB, _ := engine.SubmitOpenDoorBeacon(OpenDoorSubmission{
		UserID:        userB,
		PeerUserID:    userA,
		IntentCode:    "STUDY",
		SpatialCellID: "882681e649fffff",
		EpochSlot:     200,
	}, nowMs)
	if matchedB {
		t.Fatalf("expected no match with mismatched intent")
	}
}
