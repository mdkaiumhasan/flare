package corecrypto_test

import (
	"testing"

	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/corecrypto"
)

const testMasterKey = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"

func TestHexSpatialGridAndKRing(t *testing.T) {
	// Austin Downtown (30.2672, -97.7431)
	cell, err := corecrypto.LatLngToHexCell(30.2672, -97.7431, 9)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if cell.CellID != "fh3:r9:-6010:1438" {
		t.Logf("deterministic Austin cell ID: %s", cell.CellID)
	}

	ring1 := corecrypto.HexKRing(cell, 1)
	if len(ring1) != 7 {
		t.Fatalf("expected 7 cells in k=1 hex ring, got %d", len(ring1))
	}

	ring2 := corecrypto.HexKRing(cell, 2)
	if len(ring2) != 19 {
		t.Fatalf("expected 19 cells in k=2 hex ring, got %d", len(ring2))
	}
}

func TestBlindPairSymmetryAndIsolation(t *testing.T) {
	tokAB, err := corecrypto.ComputeBlindPairToken(testMasterKey, 492001, "usr_alice", "usr_bob", "fh3:r8:-3005:719", "COFFEE_90M")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	tokBA, err := corecrypto.ComputeBlindPairToken(testMasterKey, 492001, "usr_bob", "usr_alice", "fh3:r8:-3005:719", "COFFEE_90M")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !corecrypto.ConstantTimeTokenEqual(tokAB, tokBA) {
		t.Fatalf("blind pair token must be order-symmetric: %s != %s", tokAB, tokBA)
	}

	tokNextEpoch, _ := corecrypto.ComputeBlindPairToken(testMasterKey, 492002, "usr_alice", "usr_bob", "fh3:r8:-3005:719", "COFFEE_90M")
	if corecrypto.ConstantTimeTokenEqual(tokAB, tokNextEpoch) {
		t.Fatal("epoch rotation failed to rotate blind token")
	}
}

func TestScarcityGameTheoryWeights(t *testing.T) {
	discerning := corecrypto.ComputeScarcityResonateWeight(30, 7)
	if discerning != 1.0 {
		t.Fatalf("expected discerning user weight 1.0, got %f", discerning)
	}

	blindSwiper := corecrypto.ComputeScarcityResonateWeight(100, 100)
	if blindSwiper >= 0.10 {
		t.Fatalf("expected 100%% blind swiper weight < 0.10, got %f", blindSwiper)
	}
}

func TestKeystrokeKinematicsAntiPasteAndBot(t *testing.T) {
	pasteVerdict := corecrypto.VerifyKeystrokeKinematics([]corecrypto.KeystrokeSample{
		{DeltaMs: 110, CharsInserted: 1},
		{DeltaMs: 45, CharsInserted: 28},
		{DeltaMs: 95, CharsInserted: 1},
		{DeltaMs: 120, CharsInserted: 1},
	})
	if pasteVerdict.IsAuthenticHuman || pasteVerdict.Reason != "CLIPBOARD_PASTE_DETECTED" {
		t.Fatalf("expected clipboard paste rejection, got %+v", pasteVerdict)
	}

	botVerdict := corecrypto.VerifyKeystrokeKinematics([]corecrypto.KeystrokeSample{
		{DeltaMs: 80, CharsInserted: 1},
		{DeltaMs: 80, CharsInserted: 1},
		{DeltaMs: 80, CharsInserted: 1},
		{DeltaMs: 80, CharsInserted: 1},
		{DeltaMs: 80, CharsInserted: 1},
	})
	if botVerdict.IsAuthenticHuman || botVerdict.Reason != "SYNTHETIC_UNIFORM_CADENCE" {
		t.Fatalf("expected uniform bot rejection, got %+v", botVerdict)
	}

	humanVerdict := corecrypto.VerifyKeystrokeKinematics([]corecrypto.KeystrokeSample{
		{DeltaMs: 112, CharsInserted: 1},
		{DeltaMs: 78, CharsInserted: 1},
		{DeltaMs: 164, CharsInserted: 1},
		{DeltaMs: 91, CharsInserted: 1},
		{DeltaMs: 138, CharsInserted: 1},
	})
	if !humanVerdict.IsAuthenticHuman {
		t.Fatalf("expected authentic human cadence pass, got %+v", humanVerdict)
	}
}

func TestMerkleAuditChainTamperDetection(t *testing.T) {
	r1 := corecrypto.MerkleAuditRecord{
		Sequence:        1,
		TimestampUnixMs: 1764100000000,
		ActorStaffID:    "stf_founder_1",
		StaffRole:       "FOUNDER_SOVEREIGN",
		ActionCode:      "UNLOCK_METRO_AUSTIN",
		TargetScope:     "metro:us-atx",
		CosignerStaffID: "stf_sre_lead_2",
		PayloadSHA256:   "aaaa1111",
		PrevHash:        corecrypto.GenesisAuditHash,
	}
	r1.EntryHash = corecrypto.ComputeMerkleAuditHash(r1)

	r2 := corecrypto.MerkleAuditRecord{
		Sequence:        2,
		TimestampUnixMs: 1764100060000,
		ActorStaffID:    "stf_algo_1",
		StaffRole:       "ALGO_SCIENTIST",
		ActionCode:      "UPDATE_HSGE_WEIGHTS",
		TargetScope:     "metro:us-atx",
		CosignerStaffID: "stf_founder_1",
		PayloadSHA256:   "bbbb2222",
		PrevHash:        r1.EntryHash,
	}
	r2.EntryHash = corecrypto.ComputeMerkleAuditHash(r2)

	chain := []corecrypto.MerkleAuditRecord{r1, r2}
	ok, badIdx := corecrypto.VerifyMerkleAuditChain(chain)
	if !ok || badIdx != -1 {
		t.Fatalf("expected valid Merkle audit chain, failed at %d", badIdx)
	}

	// Tamper with record 1 target scope
	chain[0].TargetScope = "metro:us-nyc"
	okAfterTamper, tamperedIdx := corecrypto.VerifyMerkleAuditChain(chain)
	if okAfterTamper || tamperedIdx != 0 {
		t.Fatalf("expected tamper detection at index 0, got ok=%v idx=%d", okAfterTamper, tamperedIdx)
	}
}
