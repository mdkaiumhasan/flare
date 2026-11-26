package billing

import (
	"testing"
)

func TestValidateCpaBid(t *testing.T) {
	// Valid bid
	ok, reason := ValidateCpaBid(500, 10000, 0)
	if !ok {
		t.Fatalf("expected valid bid, got: %s", reason)
	}

	// Below minimum
	ok, reason = ValidateCpaBid(200, 10000, 0)
	if ok {
		t.Fatal("expected invalid bid for below minimum")
	}
	if reason == "" {
		t.Fatal("expected reason for invalid bid")
	}

	// Above maximum
	ok, reason = ValidateCpaBid(1200, 10000, 0)
	if ok {
		t.Fatal("expected invalid bid for above maximum")
	}

	// Insufficient budget
	ok, reason = ValidateCpaBid(500, 10000, 9800)
	if ok {
		t.Fatal("expected invalid bid for insufficient budget")
	}
}

func TestValidateDualAttestation(t *testing.T) {
	// Valid attestation (1 second gap)
	r := ValidateDualAttestation(1700000000000, 1700000001000)
	if !r.IsDualAttested {
		t.Fatal("expected dual attested for 1s gap")
	}
	if r.TimeDeltaMs != 1000 {
		t.Fatalf("expected 1000ms delta, got %d", r.TimeDeltaMs)
	}

	// Too fast
	r = ValidateDualAttestation(1700000000000, 1700000000100)
	if r.IsDualAttested {
		t.Fatal("expected fraud flag for too-fast attestation")
	}

	// Too slow (> 60s)
	r = ValidateDualAttestation(1700000000000, 1700000070000)
	if r.IsDualAttested {
		t.Fatal("expected fraud flag for time gap exceeded")
	}

	// Missing timestamp
	r = ValidateDualAttestation(0, 1700000001000)
	if r.IsDualAttested {
		t.Fatal("expected fraud flag for missing timestamp")
	}
}

func TestComputeCheckinHMAC(t *testing.T) {
	secret := "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210"
	h1, err := ComputeCheckinHMAC(secret, "chk_1", "venue_1", "usr_1", 1700000000000)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(h1) != 64 {
		t.Fatalf("expected 64 hex chars, got %d", len(h1))
	}

	// Same inputs produce same HMAC
	h2, _ := ComputeCheckinHMAC(secret, "chk_1", "venue_1", "usr_1", 1700000000000)
	if h1 != h2 {
		t.Fatal("expected deterministic HMAC")
	}

	// Different inputs produce different HMAC
	h3, _ := ComputeCheckinHMAC(secret, "chk_2", "venue_1", "usr_1", 1700000000000)
	if h1 == h3 {
		t.Fatal("expected different HMAC for different checkin ID")
	}
}

func TestEstimatePodComputeCost(t *testing.T) {
	compute, livekit, ai := EstimatePodComputeCost(45, 5)
	if compute <= 0 || livekit <= 0 || ai <= 0 {
		t.Fatalf("expected positive costs, got compute=%d livekit=%d ai=%d", compute, livekit, ai)
	}
}

func TestCalculatePodNetMargin(t *testing.T) {
	margin := CalculatePodNetMargin(500, 100, 50, 18, 45, 23)
	expected := (500 + 100 + 50) - (18 + 45 + 23)
	if margin != expected {
		t.Fatalf("expected margin %d, got %d", expected, margin)
	}
}
