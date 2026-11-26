package billing

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"math"
	"sync"

	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/cache"
)

const (
	CpaMinCents     = 300  // $3.00
	CpaMaxCents     = 1000 // $10.00
	DualAttestMaxMs = 60_000
	DualAttestMinMs = 500
)

// PartnerVenueCache holds active venue CPA configs for real-time matching.
type PartnerVenueCache struct {
	mu     sync.RWMutex
	venues map[string]*VenueCpaConfig
	store  *cache.ShardedL1Cache
}

// VenueCpaConfig is the real-time CPA configuration for a venue.
type VenueCpaConfig struct {
	VenueID         string `json:"venueId"`
	OrgID           string `json:"orgId"`
	MetroCode       string `json:"metroCode"`
	CpaBidCents     int    `json:"cpaBidCents"`
	DailyBudgetCents int   `json:"dailyBudgetCents"`
	DailySpentCents int    `json:"dailySpentCents"`
	IsActive        bool   `json:"isActive"`
}

// CpaChargeEvent is emitted via NATS when a dual-attested check-in charges CPA.
type CpaChargeEvent struct {
	CheckinID      string `json:"checkinId"`
	VenueID        string `json:"venueId"`
	UserID         string `json:"userId"`
	CpaChargedCents int   `json:"cpaChargedCents"`
	IsDualAttested bool   `json:"isDualAttested"`
	NowUnixMs      int64  `json:"nowUnixMs"`
}

// FinOpsPodEvent is emitted via NATS for ClickHouse ingestion.
type FinOpsPodEvent struct {
	PodID              string `json:"podId"`
	MetroCode          string `json:"metroCode"`
	TotalRevenueCents  int    `json:"totalRevenueCents"`
	TotalCostCents     int    `json:"totalCostCents"`
	NetMarginCents     int    `json:"netMarginCents"`
	CpaRevenue         int    `json:"cpaRevenue"`
	FlarePlusRevenue   int    `json:"flarePlusRevenue"`
	ShowdownRevenue    int    `json:"showdownRevenue"`
	ComputeCost        int    `json:"computeCost"`
	LivekitCost        int    `json:"livekitCost"`
	AiInferenceCost    int    `json:"aiInferenceCost"`
	NowUnixMs          int64  `json:"nowUnixMs"`
}

// NewPartnerVenueCache creates a new venue cache backed by L1 sharded cache.
func NewPartnerVenueCache(store *cache.ShardedL1Cache) *PartnerVenueCache {
	return &PartnerVenueCache{
		venues: make(map[string]*VenueCpaConfig, 256),
		store:  store,
	}
}

// UpsertVenue adds or updates a venue CPA config in the real-time cache.
func (c *PartnerVenueCache) UpsertVenue(cfg *VenueCpaConfig) {
	if cfg == nil || cfg.VenueID == "" {
		return
	}
	cloned := *cfg
	c.mu.Lock()
	defer c.mu.Unlock()
	c.venues[cfg.VenueID] = &cloned
}

// GetVenue retrieves a venue CPA config from the cache.
func (c *PartnerVenueCache) GetVenue(venueID string) (*VenueCpaConfig, bool) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	v, ok := c.venues[venueID]
	if !ok || v == nil {
		return nil, false
	}
	cloned := *v
	return &cloned, true
}

// ValidateCpaBid checks if a CPA bid is within allowed range and has budget.
func ValidateCpaBid(bidCents, dailyBudgetCents, dailySpentCents int) (bool, string) {
	if bidCents < CpaMinCents {
		return false, fmt.Sprintf("CPA bid %dc below minimum %dc", bidCents, CpaMinCents)
	}
	if bidCents > CpaMaxCents {
		return false, fmt.Sprintf("CPA bid %dc above maximum %dc", bidCents, CpaMaxCents)
	}
	remaining := dailyBudgetCents - dailySpentCents
	if remaining < bidCents {
		return false, fmt.Sprintf("insufficient daily budget: %dc remaining, bid requires %dc", remaining, bidCents)
	}
	return true, ""
}

// DualAttestationResult holds the outcome of dual-attestation fraud validation.
type DualAttestationResult struct {
	IsDualAttested bool
	FraudFlags     []string
	TimeDeltaMs    int64
}

// ValidateDualAttestation checks timing constraints for anti-fraud dual check-in.
func ValidateDualAttestation(userAttestedMs, venueAttestedMs int64) DualAttestationResult {
	flags := make([]string, 0, 2)
	delta := venueAttestedMs - userAttestedMs
	if delta < 0 {
		delta = -delta
	}

	if userAttestedMs <= 0 || venueAttestedMs <= 0 {
		flags = append(flags, "MISSING_ATTESTATION_TIMESTAMP")
		return DualAttestationResult{false, flags, 0}
	}
	if delta > DualAttestMaxMs {
		flags = append(flags, "ATTESTATION_TIME_GAP_EXCEEDED")
	}
	if delta < DualAttestMinMs {
		flags = append(flags, "SUSPICIOUSLY_FAST_ATTESTATION")
	}

	return DualAttestationResult{
		IsDualAttested: len(flags) == 0,
		FraudFlags:     flags,
		TimeDeltaMs:    delta,
	}
}

// ComputeCheckinHMAC computes a SHA-256 HMAC for checkin audit integrity.
func ComputeCheckinHMAC(secretHex, checkinID, venueID, userID string, userAttestedMs int64) (string, error) {
	secretBytes, err := hex.DecodeString(secretHex)
	if err != nil {
		return "", errors.New("invalid hex secret")
	}
	mac := hmac.New(sha256.New, secretBytes)
	msg := fmt.Sprintf("checkin:v1:%s|%s|%s|%d", checkinID, venueID, userID, userAttestedMs)
	mac.Write([]byte(msg))
	return hex.EncodeToString(mac.Sum(nil)), nil
}

// EstimatePodComputeCost estimates infrastructure costs per pod in cents.
func EstimatePodComputeCost(durationMinutes float64, memberCount int) (computeCents, livekitCents, aiCents int) {
	computePerMin := 0.4
	livekitPerPM := 0.2
	aiPerPM := 0.1

	computeCents = int(math.Ceil(durationMinutes * computePerMin))
	livekitCents = int(math.Ceil(durationMinutes * float64(memberCount) * livekitPerPM))
	aiCents = int(math.Ceil(durationMinutes * float64(memberCount) * aiPerPM))
	return
}

// CalculatePodNetMargin returns revenue - costs for a single pod in cents.
func CalculatePodNetMargin(cpaRevenue, plusRevenue, showdownRevenue, computeCost, livekitCost, aiCost int) int {
	return (cpaRevenue + plusRevenue + showdownRevenue) - (computeCost + livekitCost + aiCost)
}
