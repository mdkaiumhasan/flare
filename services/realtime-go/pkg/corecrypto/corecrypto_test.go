package corecrypto_test

import (
	"testing"

	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/corecrypto"
)

const testMasterKey = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"

// Cross-language Golden Test Vectors (must match TypeScript shared.test.ts bit-for-bit)
const (
	goldenAustinCellR9 = "fh3:r9:-4191:1437"
	goldenBlindHMAC    = "03720f0b1e8bfc4350a1a036c155090b0be0565e06bd3221fb049bf62f73ca07"
	goldenMerkleR1Hash = "6a0ca3858e9c3bd7710a056703bd9bae7c7ced5d43a273d2137544063ffed062"
)

func TestHexSpatialGridGoldenAndInverseGeometry(t *testing.T) {
	cell, err := corecrypto.LatLngToHexCell(30.2672, -97.7431, 9)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if cell.CellID != goldenAustinCellR9 {
		t.Fatalf("expected golden Austin cell %s, got %s", goldenAustinCellR9, cell.CellID)
	}

	parsed, err := corecrypto.ParseHexCellID(cell.CellID)
	if err != nil || parsed.CellID != cell.CellID || parsed.Hash64Hex != cell.Hash64Hex {
		t.Fatalf("ParseHexCellID mismatch: %+v err=%v", parsed, err)
	}

	center, err := corecrypto.HexCellToCenterLatLng(cell)
	if err != nil {
		t.Fatalf("HexCellToCenterLatLng error: %v", err)
	}
	if dist := corecrypto.HaversineDistanceMeters(30.2672, -97.7431, center.Lat, center.Lng); dist >= 2000 {
		t.Fatalf("expected inverse center within 2km, got %f", dist)
	}

	verts, err := corecrypto.HexCellBoundaryVertices(cell)
	if err != nil || len(verts) != 6 {
		t.Fatalf("expected 6 hex boundary vertices, got %d err=%v", len(verts), err)
	}

	if len(corecrypto.HexKRing(cell, 1)) != 7 || len(corecrypto.HexKRing(cell, 2)) != 19 {
		t.Fatal("invalid kRing cardinality")
	}
}

func TestBlindHMACGoldenAndEnvelopeEncryption(t *testing.T) {
	if slot := corecrypto.DeriveEpochSlot(1764100000000, 900); slot != 1960111 {
		t.Fatalf("expected epoch slot 1960111, got %d", slot)
	}

	tokAB, err := corecrypto.ComputeBlindPairToken(testMasterKey, 492001, "usr_alice", "usr_bob", "fh3:r8:-3005:719", "COFFEE_90M")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if tokAB != goldenBlindHMAC {
		t.Fatalf("expected golden blind HMAC %s, got %s", goldenBlindHMAC, tokAB)
	}
	if _, err := corecrypto.ComputeBlindPairToken(testMasterKey, 492001, "usr|alice", "usr_bob", "fh3:r8:-3005:719", "COFFEE_90M"); err == nil {
		t.Fatal("expected pipe delimiter error in ComputeBlindPairToken")
	}

	env, err := corecrypto.SealConstellationEnvelope(testMasterKey, `{"weather":"Rain 52F"}`, "pod_atx_991")
	if err != nil {
		t.Fatalf("SealConstellationEnvelope error: %v", err)
	}
	plain, err := corecrypto.OpenConstellationEnvelope(testMasterKey, env, "pod_atx_991")
	if err != nil || plain != `{"weather":"Rain 52F"}` {
		t.Fatalf("OpenConstellationEnvelope mismatch: %s err=%v", plain, err)
	}
	if _, err := corecrypto.OpenConstellationEnvelope(testMasterKey, env, "pod_wrong"); err == nil {
		t.Fatal("expected AAD mismatch error")
	}
}

func TestScarcityAuraCampusAndAttestation(t *testing.T) {
	if w := corecrypto.ComputeScarcityResonateWeight(100, 100); w != 0.0824 {
		t.Fatalf("expected golden blind-swiper weight 0.0824, got %f", w)
	}

	nextAura, quarantine := corecrypto.ComputeUpdatedTrustAura(corecrypto.TrustAuraDeltaInput{
		CurrentAura:            38,
		ToxicityFlagsTriggered: 1,
	})
	if nextAura != 20 || !quarantine {
		t.Fatalf("expected aura=20 quarantine=true, got %f %v", nextAura, quarantine)
	}

	okEdu, domEdu := corecrypto.ValidateNorthAmericanCampusEmail("maya@utexas.edu")
	okCa, domCa := corecrypto.ValidateNorthAmericanCampusEmail("liam@mail.utoronto.ca")
	if !okEdu || domEdu != "utexas.edu" || !okCa || domCa != "utoronto.ca" {
		t.Fatalf("campus validation failed: %v/%s %v/%s", okEdu, domEdu, okCa, domCa)
	}

	chal, err := corecrypto.IssueAttestationChallenge(testMasterKey, "usr_1", 1700000000000)
	if err != nil || !corecrypto.VerifyAttestationChallenge(testMasterKey, chal, "usr_1", 15000, 1700000005000) {
		t.Fatal("expected valid attestation challenge")
	}
}

func TestMerkleAuditGoldenHashAndTamperDetection(t *testing.T) {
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
	if r1.EntryHash != goldenMerkleR1Hash {
		t.Fatalf("expected golden Merkle hash %s, got %s", goldenMerkleR1Hash, r1.EntryHash)
	}

	chain := []corecrypto.MerkleAuditRecord{r1}
	if ok, badIdx := corecrypto.VerifyMerkleAuditChain(chain); !ok || badIdx != -1 {
		t.Fatalf("expected valid Merkle audit chain, failed at %d", badIdx)
	}
	chain[0].TargetScope = "metro:us-nyc"
	if ok, badIdx := corecrypto.VerifyMerkleAuditChain(chain); ok || badIdx != 0 {
		t.Fatalf("expected tamper at 0, got ok=%v idx=%d", ok, badIdx)
	}
}
