package telemetry

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"regexp"
	"strings"
	"sync/atomic"
)

var (
	traceparentRegex = regexp.MustCompile(`^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$`)
	zeroTraceID      = strings.Repeat("0", 32)
	zeroSpanID       = strings.Repeat("0", 16)
)

type TraceContext struct {
	TraceID string
	SpanID  string
	Flags   string
}

func ParseTraceparent(header string) (TraceContext, bool) {
	m := traceparentRegex.FindStringSubmatch(strings.TrimSpace(header))
	if len(m) != 4 {
		return TraceContext{}, false
	}
	if m[1] == zeroTraceID || m[2] == zeroSpanID {
		return TraceContext{}, false
	}
	return TraceContext{
		TraceID: m[1],
		SpanID:  m[2],
		Flags:   m[3],
	}, true
}

func NextTraceparent(incomingHeader string) string {
	parsed, ok := ParseTraceparent(incomingHeader)
	traceID := parsed.TraceID
	flags := parsed.Flags
	if !ok {
		var tb [16]byte
		_, _ = rand.Read(tb[:])
		traceID = hex.EncodeToString(tb[:])
		if traceID == zeroTraceID {
			traceID = "01" + traceID[2:]
		}
		flags = "01"
	}
	var sb [8]byte
	_, _ = rand.Read(sb[:])
	spanID := hex.EncodeToString(sb[:])
	if spanID == zeroSpanID {
		spanID = "01" + spanID[2:]
	}
	return fmt.Sprintf("00-%s-%s-%s", traceID, spanID, flags)
}

// MetricsRegistry uses lock-free atomic counters for zero-contention WebSocket hot paths.
type MetricsRegistry struct {
	ActiveWsConnections    atomic.Int64
	TotalWsAccepted        atomic.Uint64
	TotalWsBroadcastFrames atomic.Uint64
	TotalWsBackpressure    atomic.Uint64
	FlaresAccepted         atomic.Uint64
	FlaresRejected         atomic.Uint64
	PresignedUrlsIssued    atomic.Uint64
	RadarUnlocksGranted    atomic.Uint64
	RadarUnlocksRejected   atomic.Uint64
	RealityVortexIgnitions atomic.Uint64
	EnclaveDisconnects     atomic.Uint64
	ShredPurges            atomic.Uint64
	ActivePods             atomic.Int64
	PodMessagesRelayed     atomic.Uint64
	HapticFramesRelayed    atomic.Uint64
	QuorumLocksGranted     atomic.Uint64
	LivekitTokensIssued    atomic.Uint64
	LivekitTracksMuted     atomic.Uint64
	PodsReapedZeroBytes    atomic.Uint64
	MutualResonatesCount   atomic.Uint64
}

func NewMetricsRegistry() *MetricsRegistry {
	return &MetricsRegistry{}
}

func (m *MetricsRegistry) RenderPrometheus() string {
	var b strings.Builder
	b.WriteString("# HELP flare_realtime_go_up Whether the FLARE Go Real-Time Gateway is healthy.\n")
	b.WriteString("# TYPE flare_realtime_go_up gauge\n")
	b.WriteString("flare_realtime_go_up 1\n")

	fmt.Fprintf(&b, "# TYPE flare_realtime_ws_active_connections gauge\nflare_realtime_ws_active_connections %d\n", m.ActiveWsConnections.Load())
	fmt.Fprintf(&b, "# TYPE flare_realtime_ws_connections_accepted_total counter\nflare_realtime_ws_connections_accepted_total %d\n", m.TotalWsAccepted.Load())
	fmt.Fprintf(&b, "# TYPE flare_realtime_ws_messages_broadcast_total counter\nflare_realtime_ws_messages_broadcast_total %d\n", m.TotalWsBroadcastFrames.Load())
	fmt.Fprintf(&b, "# TYPE flare_realtime_ws_backpressure_drops_total counter\nflare_realtime_ws_backpressure_drops_total %d\n", m.TotalWsBackpressure.Load())
	fmt.Fprintf(&b, "# TYPE flare_realtime_flares_accepted_total counter\nflare_realtime_flares_accepted_total %d\n", m.FlaresAccepted.Load())
	fmt.Fprintf(&b, "# TYPE flare_realtime_flares_rejected_total counter\nflare_realtime_flares_rejected_total %d\n", m.FlaresRejected.Load())
	fmt.Fprintf(&b, "# TYPE flare_realtime_r2_presigned_urls_total counter\nflare_realtime_r2_presigned_urls_total %d\n", m.PresignedUrlsIssued.Load())
	fmt.Fprintf(&b, "# TYPE flare_realtime_radar_unlocks_granted_total counter\nflare_realtime_radar_unlocks_granted_total %d\n", m.RadarUnlocksGranted.Load())
	fmt.Fprintf(&b, "# TYPE flare_realtime_radar_unlocks_rejected_total counter\nflare_realtime_radar_unlocks_rejected_total %d\n", m.RadarUnlocksRejected.Load())
	fmt.Fprintf(&b, "# TYPE flare_realtime_vortex_ignitions_total counter\nflare_realtime_vortex_ignitions_total %d\n", m.RealityVortexIgnitions.Load())
	fmt.Fprintf(&b, "# TYPE flare_realtime_enclave_disconnects_total counter\nflare_realtime_enclave_disconnects_total %d\n", m.EnclaveDisconnects.Load())
	fmt.Fprintf(&b, "# TYPE flare_realtime_shred_purges_total counter\nflare_realtime_shred_purges_total %d\n", m.ShredPurges.Load())
	fmt.Fprintf(&b, "# TYPE flare_realtime_pods_active gauge\nflare_realtime_pods_active %d\n", m.ActivePods.Load())
	fmt.Fprintf(&b, "# TYPE flare_realtime_pod_messages_relayed_total counter\nflare_realtime_pod_messages_relayed_total %d\n", m.PodMessagesRelayed.Load())
	fmt.Fprintf(&b, "# TYPE flare_realtime_haptic_frames_relayed_total counter\nflare_realtime_haptic_frames_relayed_total %d\n", m.HapticFramesRelayed.Load())
	fmt.Fprintf(&b, "# TYPE flare_realtime_quorum_locks_granted_total counter\nflare_realtime_quorum_locks_granted_total %d\n", m.QuorumLocksGranted.Load())
	fmt.Fprintf(&b, "# TYPE flare_realtime_livekit_tokens_issued_total counter\nflare_realtime_livekit_tokens_issued_total %d\n", m.LivekitTokensIssued.Load())
	fmt.Fprintf(&b, "# TYPE flare_realtime_livekit_tracks_muted_total counter\nflare_realtime_livekit_tracks_muted_total %d\n", m.LivekitTracksMuted.Load())
	fmt.Fprintf(&b, "# TYPE flare_realtime_pods_reaped_zero_bytes_total counter\nflare_realtime_pods_reaped_zero_bytes_total %d\n", m.PodsReapedZeroBytes.Load())
	fmt.Fprintf(&b, "# TYPE flare_realtime_mutual_resonates_total counter\nflare_realtime_mutual_resonates_total %d\n", m.MutualResonatesCount.Load())
	return b.String()
}
