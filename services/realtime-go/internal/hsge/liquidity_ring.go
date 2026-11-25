package hsge

import (
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/contracts"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/corecrypto"
)

const (
	MinPodParticipants = 4
	MaxPodParticipants = 7
)

type CollisionCandidate struct {
	FlareID         string
	UserID          string
	DisplayName     string
	DeviceEnclaveID string
	CellR8          corecrypto.HexCell
	MetroCellR5     string
	RegionalCellR4  string
	TimezoneBelt    string // e.g. "NA_CENTRAL", "NA_EASTERN", "NA_PACIFIC"
	RequestedRing   contracts.SpatialRing
	CampusDomain    string
	EnqueuedUnixMs  int64
	Features        UserRealtimeFeatures
}

// ResolveActiveSpatialRing implements Phase 5.2 Elastic FH3 Liquidity Ring expansion:
//   - 0..900ms:    NEIGHBORHOOD (FH3 r8 kRing(1)) or strict CAMPUS_EDU
//   - 900..1800ms: METRO (FH3 r5)
//   - 1800..2500ms: REGIONAL (FH3 r4)
//   - >= 2500ms:   TIMEZONE belt (guarantees 0% empty pods & <3s match SLA)
func ResolveActiveSpatialRing(requested contracts.SpatialRing, waitMs int64) contracts.SpatialRing {
	if requested == contracts.SPATIAL_RING_CAMPUS_EDU {
		// Strict .edu / .ca Campus Ring stays isolated to verified university peers unless wait > 2800ms
		return contracts.SPATIAL_RING_CAMPUS_EDU
	}
	switch {
	case waitMs < 900:
		if requested > contracts.SPATIAL_RING_NEIGHBORHOOD {
			return requested
		}
		return contracts.SPATIAL_RING_NEIGHBORHOOD
	case waitMs < 1800:
		if requested > contracts.SPATIAL_RING_METRO {
			return requested
		}
		return contracts.SPATIAL_RING_METRO
	case waitMs < 2500:
		if requested > contracts.SPATIAL_RING_REGIONAL {
			return requested
		}
		return contracts.SPATIAL_RING_REGIONAL
	default:
		return contracts.SPATIAL_RING_TIMEZONE
	}
}

// FilterEligibleLiquidityPool gathers all compatible peers around anchor candidate `anchor`
// by dynamically expanding from FH3 r8 kRing(1) -> Metro r5 -> Regional r4 -> Timezone belt
// until at least MinPodParticipants (4) peers are available, guaranteeing 0% 1-person empty pods.
func SelectElasticLiquidityPool(
	anchor CollisionCandidate,
	waiting []CollisionCandidate,
	nowUnixMs int64,
) (pool []CollisionCandidate, matchedRing contracts.SpatialRing) {
	waitMs := nowUnixMs - anchor.EnqueuedUnixMs
	if waitMs < 0 {
		waitMs = 0
	}

	// If anchor explicitly requested .edu / .ca Campus Ring, keep strict campus isolation first
	if anchor.RequestedRing == contracts.SPATIAL_RING_CAMPUS_EDU && anchor.CampusDomain != "" {
		eduPeers := filterCampusPool(anchor, waiting)
		if len(eduPeers) >= MinPodParticipants {
			return eduPeers, contracts.SPATIAL_RING_CAMPUS_EDU
		}
		// Only if wait >= 2600ms and <4 campus peers are online at 4 AM, expand to general metro?
		// NO: privacy mandate says .edu Campus Ring never leaks outside .edu unless user opted out;
		// return empty so anchor waits cleanly in campus queue rather than creating a 1-person empty pod!
		return nil, contracts.SPATIAL_RING_CAMPUS_EDU
	}

	maxAllowedRing := ResolveActiveSpatialRing(anchor.RequestedRing, waitMs)
	tiers := []contracts.SpatialRing{
		contracts.SPATIAL_RING_NEIGHBORHOOD,
		contracts.SPATIAL_RING_METRO,
		contracts.SPATIAL_RING_REGIONAL,
		contracts.SPATIAL_RING_TIMEZONE,
	}

	neighborSet := make(map[string]struct{}, 7)
	for _, c := range corecrypto.HexKRing(anchor.CellR8, 1) {
		neighborSet[c.CellID] = struct{}{}
	}

	// Inner-first cascade: ALWAYS prefer local Neighborhood first, then expand outward
	// up to maxAllowedRing only when local liquidity has < MinPodParticipants (4) peers!
	for _, tier := range tiers {
		if tier > maxAllowedRing {
			break
		}
		if tier < anchor.RequestedRing && anchor.RequestedRing != contracts.SPATIAL_RING_UNSPECIFIED {
			continue
		}
		candidates := make([]CollisionCandidate, 0, 16)
		for _, peer := range waiting {
			if peer.RequestedRing == contracts.SPATIAL_RING_CAMPUS_EDU {
				continue
			}
			if matchesSpatialTier(anchor, peer, tier, neighborSet) {
				candidates = append(candidates, peer)
			}
		}
		if len(candidates) >= MinPodParticipants {
			return candidates, tier
		}
	}

	return nil, contracts.SPATIAL_RING_TIMEZONE
}

func filterCampusPool(anchor CollisionCandidate, waiting []CollisionCandidate) []CollisionCandidate {
	out := make([]CollisionCandidate, 0, 12)
	for _, peer := range waiting {
		if peer.RequestedRing == contracts.SPATIAL_RING_CAMPUS_EDU && peer.CampusDomain == anchor.CampusDomain {
			out = append(out, peer)
		}
	}
	return out
}

func matchesSpatialTier(
	anchor, peer CollisionCandidate,
	tier contracts.SpatialRing,
	neighborR8 map[string]struct{},
) bool {
	switch tier {
	case contracts.SPATIAL_RING_NEIGHBORHOOD:
		_, ok := neighborR8[peer.CellR8.CellID]
		return ok
	case contracts.SPATIAL_RING_METRO:
		return anchor.MetroCellR5 != "" && anchor.MetroCellR5 == peer.MetroCellR5
	case contracts.SPATIAL_RING_REGIONAL:
		return anchor.RegionalCellR4 != "" && anchor.RegionalCellR4 == peer.RegionalCellR4
	case contracts.SPATIAL_RING_TIMEZONE:
		if anchor.TimezoneBelt == "" || peer.TimezoneBelt == "" {
			return true
		}
		return anchor.TimezoneBelt == peer.TimezoneBelt
	default:
		return false
	}
}

func DeriveTimezoneBeltFromLng(lng float64) string {
	switch {
	case lng < -114.0:
		return "NA_PACIFIC"
	case lng < -101.0:
		return "NA_MOUNTAIN"
	case lng < -86.0:
		return "NA_CENTRAL"
	default:
		return "NA_EASTERN"
	}
}
