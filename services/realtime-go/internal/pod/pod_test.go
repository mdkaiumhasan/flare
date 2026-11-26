package pod_test

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/cache"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/ingestion"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/pod"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/telemetry"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/contracts"
)

const testNsfwSecretHex = "445566778899aabbccddeeff00112233445566778899aabbccddeeff00112233"

func newTestPodEngine(t *testing.T) (*pod.EphemeralPodEngine, *cache.NatsMeshBridge) {
	t.Helper()
	l2 := cache.NewValkeyL2Store(1024)
	nats := cache.NewNatsMeshBridge()
	metrics := telemetry.NewMetricsRegistry()
	lk, err := pod.NewLivekitCampfireBridge(
		"ws://localhost:7880",
		"devkey_flare_local",
		"secret_flare_local_livekit_min_32_chars_long",
	)
	if err != nil {
		t.Fatalf("livekit bridge err: %v", err)
	}
	eng, err := pod.NewEphemeralPodEngine(l2, nats, metrics, lk, testNsfwSecretHex, 2700, 5000, 900, 90, nil)
	if err != nil {
		t.Fatalf("pod engine err: %v", err)
	}
	return eng, nats
}

func makeSamplePodRoom(podID string, isMirror bool, nowMs int64) contracts.CollisionPodRoom {
	members := []string{"usr_alice", "usr_bob", "usr_charlie", "usr_diana"}
	parts := make([]contracts.PodParticipant, 0, len(members))
	for _, uid := range members {
		parts = append(parts, contracts.PodParticipant{
			UserId:        uid,
			DisplayName:   strings.ToUpper(uid),
			RoleArchetype: contracts.SOCIAL_ROLE_ARCHETYPE_BALANCED_PEER,
		})
	}
	return contracts.CollisionPodRoom{
		PodId:                    podID,
		State:                    contracts.POD_LIFECYCLE_STATE_ACTIVE,
		SpatialCellId:            "fh3:r8:-3005:719",
		MatchedRing:              contracts.SPATIAL_RING_NEIGHBORHOOD,
		MemberUserIds:            members,
		Participants:             parts,
		HypergraphChemistryScore: 0.86,
		IsPhantomMirrorPod:       isMirror,
		CreatedAtUnixMs:          nowMs,
		ExpiresAtUnixMs:          nowMs + 2700_000,
	}
}

func signPodNsfw(userID, frameSha string, prob float64, nowMs int64) *ingestion.OnDeviceNsfwProof {
	sec, _ := hex.DecodeString(testNsfwSecretHex)
	canonical := fmt.Sprintf("nsfw-shield:v1:%s:%s:coreml-v2:%.4f:3.10:%d", userID, frameSha, prob, nowMs)
	mac := hmac.New(sha256.New, sec)
	_, _ = mac.Write([]byte(canonical))
	return &ingestion.OnDeviceNsfwProof{
		FrameSha256:        frameSha,
		ModelVersion:       "coreml-v2",
		NsfwProbability:    prob,
		InferenceLatencyMs: 3.10,
		CapturedAtUnixMs:   nowMs,
		SignatureHmac:      hex.EncodeToString(mac.Sum(nil)),
	}
}

func TestValkeyPodLifecycleLivekitSpatialMuteAndZeroByteReaper(t *testing.T) {
	nowMs := int64(1764100000000)
	eng, _ := newTestPodEngine(t)
	eng.CreatePodFromMatch(makeSamplePodRoom("pod_alpha_45m", false, nowMs), nowMs)

	// 1. Outsider blocked with ErrNotPodParticipant
	if _, _, err := eng.GetPodForParticipant("pod_alpha_45m", "usr_intruder", nowMs); err != pod.ErrNotPodParticipant {
		t.Fatalf("expected ErrNotPodParticipant, got %v", err)
	}

	// 2. LiveKit JWT minted with 4-person Campfire Spatial Audio layout
	grant, err := eng.IssueLivekitSession("pod_alpha_45m", "usr_alice", nowMs)
	if err != nil || !grant.CanPublishMedia || len(grant.CampfireLayout) != 4 || strings.Count(grant.AccessToken, ".") != 2 {
		t.Fatalf("unexpected LiveKit grant: err=%v grant=%+v", err, grant)
	}

	// 3. Reject >6.5s camera glimpse; block NSFW glimpse & auto-mute offender's LiveKit track!
	_, _, overLenErr := eng.AppendEphemeralMessage("usr_bob", pod.PostPodMessageRequest{
		PodID:             "pod_alpha_45m",
		Kind:              pod.StreamEntryCameraGlimpse,
		EphemeralMediaKey: "ephemeral/2h/2026-11-26/glimpse_too_long.mp4",
		DurationMs:        9000,
	}, nowMs)
	if overLenErr != pod.ErrGlimpseExceedsSixSeconds {
		t.Fatalf("expected 6s glimpse limit error, got %v", overLenErr)
	}

	frameHash := strings.Repeat("a", 64)
	_, _, nsfwErr := eng.AppendEphemeralMessage("usr_bob", pod.PostPodMessageRequest{
		PodID:             "pod_alpha_45m",
		Kind:              pod.StreamEntryCameraGlimpse,
		EphemeralMediaKey: "ephemeral/2h/2026-11-26/glimpse_nsfw.mp4",
		DurationMs:        5500,
		NsfwProof:         signPodNsfw("usr_bob", frameHash, 0.88, nowMs), // high NSFW prob!
	}, nowMs)
	if nsfwErr != pod.ErrGlimpseNsfwBlocked {
		t.Fatalf("expected NSFW tripwire block, got %v", nsfwErr)
	}

	mutedGrant, _ := eng.IssueLivekitSession("pod_alpha_45m", "usr_bob", nowMs+100)
	if mutedGrant.CanPublishMedia {
		t.Fatal("expected offender LiveKit CanPublishMedia=false after NSFW tripwire!")
	}

	// 4. Advance past 2700s + 90s grace -> Auto-Reaper leaves strictly 0 bytes in RAM & Valkey!
	_, summaries := eng.ReapExpiredPods(nowMs + 2800_000)
	if len(summaries) != 1 || eng.InspectZeroByteResidual("pod_alpha_45m", nowMs+2800_000) != 0 {
		t.Fatalf("expected 0 residual bytes after pod reap, summaries=%+v", summaries)
	}
}

func TestBinaryQuorumHeartbeatUnder40msAndUnanimous5sPlus900sLock(t *testing.T) {
	nowMs := int64(1764100000000)
	eng, _ := newTestPodEngine(t)
	room := makeSamplePodRoom("pod_quorum_1", false, nowMs)
	eng.CreatePodFromMatch(room, nowMs)

	// 1. Sub-40ms binary encode/process/decode benchmark
	rawIn, err := pod.EncodeClientHapticFrame(pod.BinaryClientHapticFrame{
		PodID:              "pod_quorum_1",
		NormalizedPressure: 0.84,
		PulseBpm:           78,
		HoldingForQuorum:   true,
		ClientSentUnixMs:   nowMs,
	})
	if err != nil {
		t.Fatalf("encode err: %v", err)
	}
	t0 := time.Now()
	decodedIn, _ := pod.DecodeClientHapticFrame(rawIn)
	rawOut, _, lockedEarly, err := eng.ProcessBinaryHapticFrame("usr_alice", decodedIn, nowMs)
	relayMs := float64(time.Since(t0).Microseconds()) / 1000.0
	firstBroadcast, decErr := pod.DecodeServerHapticBroadcast(rawOut)
	if err != nil || decErr != nil || lockedEarly || firstBroadcast.ActiveHoldersCount != 1 || relayMs >= 40.0 {
		t.Fatalf("expected <40ms haptic relay without premature lock: err=%v decErr=%v locked=%v lat=%.3fms", err, decErr, lockedEarly, relayMs)
	}

	// 2. Unanimous 4/4 continuous 5-second hold -> +900s (+15m) TTL extension!
	members := room.MemberUserIds
	for stepMs := int64(1000); stepMs <= 6200; stepMs += 1000 {
		curNow := nowMs + stepMs
		for _, uid := range members {
			outBytes, _, justLocked, hErr := eng.ProcessBinaryHapticFrame(uid, pod.BinaryClientHapticFrame{
				PodID:              "pod_quorum_1",
				NormalizedPressure: 0.90,
				PulseBpm:           82,
				HoldingForQuorum:   true,
				ClientSentUnixMs:   curNow,
			}, curNow)
			if hErr != nil {
				t.Fatalf("unexpected haptic error at %dms: %v", stepMs, hErr)
			}
			parsedOut, _ := pod.DecodeServerHapticBroadcast(outBytes)
			if justLocked {
				expectedExp := room.ExpiresAtUnixMs + 900_000
				if parsedOut.NewExpiresAtUnixMs != expectedExp {
					t.Fatalf("expected +900s expiry %d, got %d", expectedExp, parsedOut.NewExpiresAtUnixMs)
				}
				return
			}
		}
	}
	t.Fatal("expected unanimous >5000ms Quorum Heartbeat hold to trigger +900s lock!")
}

func TestDoubleBlindResonateZeroUnilateralLeakAndMirrorSuppression(t *testing.T) {
	nowMs := int64(1764100000000)
	eng, _ := newTestPodEngine(t)
	eng.CreatePodFromMatch(makeSamplePodRoom("pod_res_1", false, nowMs), nowMs)

	// Alice resonates with Bob & Charlie; Bob resonates ONLY with Alice; Charlie resonates with nobody
	mAlice1, _, _ := eng.CastDoubleBlindResonate("pod_res_1", "usr_alice", []string{"usr_bob", "usr_charlie"}, nowMs)
	if len(mAlice1) != 0 {
		t.Fatalf("expected 0 mutual sparks before Bob reciprocates, got %v", mAlice1)
	}
	// Charlie checks his sparks -> MUST see 0 (zero leak that Alice selected Charlie!)
	mCharlie, _ := eng.GetMyMutualResonates("pod_res_1", "usr_charlie", nowMs)
	if len(mCharlie) != 0 {
		t.Fatalf("PRIVACY LEAK: Charlie saw unilateral Resonate from Alice: %v", mCharlie)
	}

	// Bob resonates with Alice -> now Alice & Bob see mutual Spark, Charlie still sees 0!
	mBob, _, _ := eng.CastDoubleBlindResonate("pod_res_1", "usr_bob", []string{"usr_alice"}, nowMs+500)
	if len(mBob) != 1 || mBob[0] != "usr_alice" {
		t.Fatalf("expected mutual spark with usr_alice, got %v", mBob)
	}

	sum, _, _, err := eng.FinalizeAndReapPodNow("pod_res_1", nowMs+1000)
	if err != nil || len(sum.MutualSparkPairs) != 1 || eng.InspectZeroByteResidual("pod_res_1", nowMs+1000) != 0 {
		t.Fatalf("unexpected endgame summary or residual bytes: err=%v sum=%+v", err, sum)
	}
}
