package vortex

import (
	"fmt"
	"strings"
	"sync"

	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/contracts"
	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/corecrypto"
)

const (
	vortexPillarDecayMs int64 = 15 * 60 * 1000
	maxTrackedCellsR9   int   = 5000
	maxSightingsPerCell int   = 128
)

type cameraSighting struct {
	userID          string
	deviceEnclaveID string
	campusDomain    string
	cellR9          corecrypto.HexCell
	anchorLat       float64
	anchorLng       float64
	headlineHint    string
	capturedUnixMs  int64
}

// RealityVortexDetector monitors attested live Dual-Lens camera drops and automatically ignites
// a 3D Reality Vortex Pillar on the FH3 radar when >= 5 distinct users & hardware enclaves
// capture within 500 meters inside a 10-minute sliding window, strictly isolated by CampusDomain.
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

func vortexBucketKey(cellID, campusDomain string) string {
	if campusDomain == "" {
		return cellID
	}
	return cellID + "|" + strings.ToLower(strings.TrimSpace(campusDomain))
}

func splitVortexBucketKey(bucketKey string) (cellID, campusDomain string) {
	if idx := strings.IndexByte(bucketKey, '|'); idx >= 0 {
		return bucketKey[:idx], bucketKey[idx+1:]
	}
	return bucketKey, ""
}

func truncateUTF8Runes(s string, maxRunes int) string {
	runes := []rune(strings.TrimSpace(s))
	if len(runes) <= maxRunes {
		return string(runes)
	}
	return string(runes[:maxRunes])
}

// RecordAttestedCameraDrop ingests an attested live camera sighting and returns (pillar, true)
// when a Reality Vortex ignites or scales up in that spatial cluster (isolated by campusDomain).
func (d *RealityVortexDetector) RecordAttestedCameraDrop(
	userID, deviceEnclaveID, campusDomain string,
	cellR9 corecrypto.HexCell,
	anchorLat, anchorLng float64,
	headlineHint string,
	nowUnixMs int64,
) (contracts.RealityVortexPillar, bool) {
	d.mu.Lock()
	defer d.mu.Unlock()

	cutoff := nowUnixMs - d.windowMs
	d.pruneExpiredLocked(cutoff, nowUnixMs)

	cleanCampus := strings.ToLower(strings.TrimSpace(campusDomain))
	bKey := vortexBucketKey(cellR9.CellID, cleanCampus)
	if _, exists := d.byCellR9[bKey]; !exists && len(d.byCellR9) >= maxTrackedCellsR9 {
		for k := range d.byCellR9 {
			delete(d.byCellR9, k)
			delete(d.activePillar, k)
			break
		}
	}

	sighting := cameraSighting{
		userID:          userID,
		deviceEnclaveID: deviceEnclaveID,
		campusDomain:    cleanCampus,
		cellR9:          cellR9,
		anchorLat:       anchorLat,
		anchorLng:       anchorLng,
		headlineHint:    truncateUTF8Runes(headlineHint, 48),
		capturedUnixMs:  nowUnixMs,
	}
	curList := d.byCellR9[bKey]
	if len(curList) >= maxSightingsPerCell {
		curList = append([]cameraSighting(nil), curList[len(curList)-maxSightingsPerCell+1:]...)
	}
	d.byCellR9[bKey] = append(curList, sighting)

	return d.evaluateClusterLocked(cellR9, cleanCampus, anchorLat, anchorLng, sighting.headlineHint, cutoff, nowUnixMs)
}

func (d *RealityVortexDetector) evaluateClusterLocked(
	cellR9 corecrypto.HexCell,
	cleanCampus string,
	anchorLat, anchorLng float64,
	seedHint string,
	cutoff, nowUnixMs int64,
) (contracts.RealityVortexPillar, bool) {
	distinctUsers := make(map[string]struct{}, 8)
	distinctEnclaves := make(map[string]struct{}, 8)
	latestHint := seedHint

	for _, neighbor := range corecrypto.HexKRing(cellR9, 1) {
		nKey := vortexBucketKey(neighbor.CellID, cleanCampus)
		for _, cand := range d.byCellR9[nKey] {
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

	bKey := vortexBucketKey(cellR9.CellID, cleanCampus)
	effectiveCount := len(distinctUsers)
	if len(distinctEnclaves) < effectiveCount {
		effectiveCount = len(distinctEnclaves)
	}
	if effectiveCount < d.minCameras {
		delete(d.activePillar, bKey)
		return contracts.RealityVortexPillar{}, false
	}

	if latestHint == "" {
		latestHint = "Live Reality Convergence"
	} else {
		latestHint = truncateUTF8Runes(latestHint, 48)
	}

	vortexID := "vtx_" + cellR9.Hash64Hex
	if cleanCampus != "" {
		vortexID = "vtx_edu_" + cellR9.Hash64Hex
	}
	prev, alreadyActive := d.activePillar[bKey]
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
	d.activePillar[bKey] = pillar
	return pillar, !alreadyActive || int32(effectiveCount) > prev.AttestedCameraCount
}

func (d *RealityVortexDetector) ListActiveVorticesInKRing(
	viewerCampusDomain string,
	centerCellID string,
	k int,
	nowUnixMs int64,
) ([]contracts.RealityVortexPillar, error) {
	parsed, err := corecrypto.ParseHexCellID(centerCellID)
	if err != nil {
		return nil, err
	}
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
	if k > 3 {
		k = 3
	}
	cleanViewerCampus := strings.ToLower(strings.TrimSpace(viewerCampusDomain))

	d.mu.Lock()
	defer d.mu.Unlock()
	d.pruneExpiredLocked(nowUnixMs-d.windowMs, nowUnixMs)

	out := make([]contracts.RealityVortexPillar, 0, 4)
	for _, neighbor := range corecrypto.HexKRing(parsed, k) {
		if pillar, ok := d.activePillar[neighbor.CellID]; ok && pillar.DecaysAtUnixMs > nowUnixMs {
			out = append(out, pillar)
		}
		if cleanViewerCampus != "" {
			eduKey := vortexBucketKey(neighbor.CellID, cleanViewerCampus)
			if eduPillar, ok := d.activePillar[eduKey]; ok && eduPillar.DecaysAtUnixMs > nowUnixMs {
				out = append(out, eduPillar)
			}
		}
	}
	return out, nil
}

// PurgeShreddedUser wipes a shredded user's sightings AND recomputes/deletes any active Reality Vortex
// pillars in their kRing(1) neighborhood so zero residual camera count or headline hint survives.
func (d *RealityVortexDetector) PurgeShreddedUser(userID string) {
	if userID == "" {
		return
	}
	d.mu.Lock()
	defer d.mu.Unlock()

	affected := make(map[string]corecrypto.HexCell)
	var latestTs int64
	for bKey, list := range d.byCellR9 {
		kept := make([]cameraSighting, 0, len(list))
		removedHere := false
		var sampleCell corecrypto.HexCell
		for _, s := range list {
			if s.capturedUnixMs > latestTs {
				latestTs = s.capturedUnixMs
			}
			if s.userID == userID {
				removedHere = true
				sampleCell = s.cellR9
			} else {
				kept = append(kept, s)
			}
		}
		if removedHere {
			_, camp := splitVortexBucketKey(bKey)
			for _, nb := range corecrypto.HexKRing(sampleCell, 1) {
				affected[vortexBucketKey(nb.CellID, camp)] = nb
			}
		}
		if len(kept) == 0 {
			delete(d.byCellR9, bKey)
		} else {
			d.byCellR9[bKey] = kept
		}
	}

	cutoff := latestTs - d.windowMs
	for bKey, nbCell := range affected {
		if _, hadPillar := d.activePillar[bKey]; !hadPillar {
			continue
		}
		_, camp := splitVortexBucketKey(bKey)
		remaining := d.byCellR9[bKey]
		if len(remaining) == 0 {
			delete(d.activePillar, bKey)
			continue
		}
		last := remaining[len(remaining)-1]
		d.evaluateClusterLocked(nbCell, camp, last.anchorLat, last.anchorLng, last.headlineHint, cutoff, latestTs)
	}
}

func (d *RealityVortexDetector) pruneExpiredLocked(sightingCutoffMs, nowUnixMs int64) {
	for bKey, list := range d.byCellR9 {
		kept := list[:0]
		for _, s := range list {
			if s.capturedUnixMs >= sightingCutoffMs {
				kept = append(kept, s)
			}
		}
		if len(kept) == 0 {
			delete(d.byCellR9, bKey)
		} else {
			d.byCellR9[bKey] = kept
		}
	}
	for bKey, p := range d.activePillar {
		if p.DecaysAtUnixMs <= nowUnixMs {
			delete(d.activePillar, bKey)
		}
	}
}
