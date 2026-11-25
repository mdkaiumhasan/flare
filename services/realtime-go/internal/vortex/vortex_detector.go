package vortex

import (
	"fmt"
	"strings"
	"sync"

	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/contracts"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/corecrypto"
)

const vortexPillarDecayMs int64 = 15 * 60 * 1000

type cameraSighting struct {
	userID          string
	deviceEnclaveID string
	cellR9          corecrypto.HexCell
	anchorLat       float64
	anchorLng       float64
	headlineHint    string
	capturedUnixMs  int64
}

// RealityVortexDetector monitors attested live Dual-Lens camera drops and automatically ignites
// a 3D Reality Vortex Pillar on the FH3 radar when >= 5 distinct users & hardware enclaves
// capture within 500 meters inside a 10-minute sliding window.
type RealityVortexDetector struct {
	mu           sync.Mutex
	byCellR9     map[string][]cameraSighting
	activePillar map[string]contracts.RealityVortexPillar
	radiusMeters float64
	windowMs     int64
	minCameras   int
}

func NewRealityVortexDetector(radiusMeters float64, windowMs int64, minCameras int) *RealityVortexDetector {
	if radiusMeters <= 0 {
		radiusMeters = 500.0
	}
	if windowMs <= 0 {
		windowMs = 10 * 60 * 1000
	}
	if minCameras < 2 {
		minCameras = 5
	}
	return &RealityVortexDetector{
		byCellR9:     make(map[string][]cameraSighting),
		activePillar: make(map[string]contracts.RealityVortexPillar),
		radiusMeters: radiusMeters,
		windowMs:     windowMs,
		minCameras:   minCameras,
	}
}

// RecordAttestedCameraDrop ingests an attested live camera sighting and returns (pillar, true)
// when a Reality Vortex ignites or scales up in that spatial cluster.
func (d *RealityVortexDetector) RecordAttestedCameraDrop(
	userID, deviceEnclaveID string,
	cellR9 corecrypto.HexCell,
	anchorLat, anchorLng float64,
	headlineHint string,
	nowUnixMs int64,
) (contracts.RealityVortexPillar, bool) {
	d.mu.Lock()
	defer d.mu.Unlock()

	cutoff := nowUnixMs - d.windowMs
	d.pruneExpiredLocked(cutoff, nowUnixMs)

	sighting := cameraSighting{
		userID:          userID,
		deviceEnclaveID: deviceEnclaveID,
		cellR9:          cellR9,
		anchorLat:       anchorLat,
		anchorLng:       anchorLng,
		headlineHint:    strings.TrimSpace(headlineHint),
		capturedUnixMs:  nowUnixMs,
	}
	d.byCellR9[cellR9.CellID] = append(d.byCellR9[cellR9.CellID], sighting)

	// Inspect kRing(1) around cellR9 (~1.5km edge -> guaranteed to cover 500m radius across cell borders)
	distinctUsers := make(map[string]struct{}, 8)
	distinctEnclaves := make(map[string]struct{}, 8)
	latestHint := sighting.headlineHint

	for _, neighbor := range corecrypto.HexKRing(cellR9, 1) {
		for _, cand := range d.byCellR9[neighbor.CellID] {
			if cand.capturedUnixMs < cutoff {
				continue
			}
			dist := corecrypto.HaversineDistanceMeters(anchorLat, anchorLng, cand.anchorLat, cand.anchorLng)
			if dist <= d.radiusMeters {
				distinctUsers[cand.userID] = struct{}{}
				distinctEnclaves[cand.deviceEnclaveID] = struct{}{}
				if latestHint == "" && cand.headlineHint != "" {
					latestHint = cand.headlineHint
				}
			}
		}
	}

	// Anti-Sybil: require BOTH distinct users AND distinct hardware enclaves >= minCameras (5)
	effectiveCount := len(distinctUsers)
	if len(distinctEnclaves) < effectiveCount {
		effectiveCount = len(distinctEnclaves)
	}
	if effectiveCount < d.minCameras {
		return contracts.RealityVortexPillar{}, false
	}

	if latestHint == "" {
		latestHint = "Live Reality Convergence"
	} else if len(latestHint) > 64 {
		latestHint = latestHint[:64]
	}

	vortexID := "vtx_" + cellR9.Hash64Hex
	prev, alreadyActive := d.activePillar[cellR9.CellID]
	ignitedAt := nowUnixMs
	if alreadyActive && prev.DecaysAtUnixMs > nowUnixMs {
		ignitedAt = prev.IgnitedAtUnixMs
	}

	pillar := contracts.RealityVortexPillar{
		VortexId:            vortexID,
		CenterCellId:        cellR9.CellID,
		AttestedCameraCount: int32(effectiveCount),
		HeadlineTag:         fmt.Sprintf("%s (%d live lenses)", latestHint, effectiveCount),
		IgnitedAtUnixMs:     ignitedAt,
		DecaysAtUnixMs:      nowUnixMs + vortexPillarDecayMs,
	}
	d.activePillar[cellR9.CellID] = pillar
	return pillar, !alreadyActive || int32(effectiveCount) > prev.AttestedCameraCount
}

func (d *RealityVortexDetector) ListActiveVorticesInKRing(centerCellID string, k int, nowUnixMs int64) ([]contracts.RealityVortexPillar, error) {
	parsed, err := corecrypto.ParseHexCellID(centerCellID)
	if err != nil {
		return nil, err
	}
	// Project center to r9 if caller queried at r8
	if parsed.Resolution != 9 {
		pt, err := corecrypto.HexCellToCenterLatLng(parsed)
		if err != nil {
			return nil, err
		}
		parsed, err = corecrypto.LatLngToHexCell(pt.Lat, pt.Lng, 9)
		if err != nil {
			return nil, err
		}
	}
	if k < 1 {
		k = 2
	}

	d.mu.Lock()
	defer d.mu.Unlock()
	d.pruneExpiredLocked(nowUnixMs-d.windowMs, nowUnixMs)

	out := make([]contracts.RealityVortexPillar, 0, 4)
	for _, neighbor := range corecrypto.HexKRing(parsed, k) {
		if pillar, ok := d.activePillar[neighbor.CellID]; ok && pillar.DecaysAtUnixMs > nowUnixMs {
			out = append(out, pillar)
		}
	}
	return out, nil
}

func (d *RealityVortexDetector) PurgeShreddedUser(userID string) {
	d.mu.Lock()
	defer d.mu.Unlock()
	for cellID, list := range d.byCellR9 {
		kept := list[:0]
		for _, s := range list {
			if s.userID != userID {
				kept = append(kept, s)
			}
		}
		if len(kept) == 0 {
			delete(d.byCellR9, cellID)
		} else {
			d.byCellR9[cellID] = kept
		}
	}
}

func (d *RealityVortexDetector) pruneExpiredLocked(sightingCutoffMs, nowUnixMs int64) {
	for cellID, list := range d.byCellR9 {
		kept := list[:0]
		for _, s := range list {
			if s.capturedUnixMs >= sightingCutoffMs {
				kept = append(kept, s)
			}
		}
		if len(kept) == 0 {
			delete(d.byCellR9, cellID)
		} else {
			d.byCellR9[cellID] = kept
		}
	}
	for cellID, p := range d.activePillar {
		if p.DecaysAtUnixMs <= nowUnixMs {
			delete(d.activePillar, cellID)
		}
	}
}
