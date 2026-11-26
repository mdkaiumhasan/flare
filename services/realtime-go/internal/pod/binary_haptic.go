package pod

import (
	"encoding/binary"
	"errors"
	"math"
)

const (
	HapticClientMagic0 byte = 0x46 // 'F'
	HapticClientMagic1 byte = 0x48 // 'H'
	HapticServerMagic0 byte = 0x46 // 'F'
	HapticServerMagic1 byte = 0x42 // 'B'
	HapticWireVersion  byte = 0x01
)

var (
	ErrHapticFrameTooShort = errors.New("HAPTIC_BINARY_FRAME_TOO_SHORT")
	ErrHapticBadMagic      = errors.New("HAPTIC_BINARY_FRAME_BAD_MAGIC")
	ErrHapticCorruptLength = errors.New("HAPTIC_BINARY_FRAME_CORRUPT_LENGTH")
)

type BinaryClientHapticFrame struct {
	PodID              string
	NormalizedPressure float64
	PulseBpm           int32
	HoldingForQuorum   bool
	ClientSentUnixMs   int64
}

type BinaryServerHapticBroadcast struct {
	PodID                string
	SenderUserID         string
	NormalizedPressure   float64
	PulseBpm             int32
	HoldingForQuorum     bool
	AllHoldingSync       bool
	QuorumJustLocked     bool
	ActiveHoldersCount   int
	RequiredHoldersCount int
	ContinuousAllHoldMs  int64
	ClientSentUnixMs     int64
	ServerRelayUnixMs    int64
	NewExpiresAtUnixMs   int64
}

// EncodeClientHapticFrame serializes a client HapticHeartbeatFrame into the exact cross-language
// zero-JSON binary wire format (`FH` v1) used over RFC 6455 OpcodeBinary (0x2).
func EncodeClientHapticFrame(in BinaryClientHapticFrame) ([]byte, error) {
	podBytes := []byte(in.PodID)
	if len(podBytes) == 0 || len(podBytes) > 64 {
		return nil, ErrHapticCorruptLength
	}
	p := math.Max(0, math.Min(1, in.NormalizedPressure))
	if math.IsNaN(p) {
		p = 0
	}
	permille := uint16(math.Round(p * 10000.0))
	bpm := in.PulseBpm
	if bpm < 40 {
		bpm = 40
	} else if bpm > 220 {
		bpm = 220
	}

	out := make([]byte, 17+len(podBytes))
	out[0] = HapticClientMagic0
	out[1] = HapticClientMagic1
	out[2] = HapticWireVersion
	if in.HoldingForQuorum {
		out[3] = 0x01
	}
	binary.BigEndian.PutUint16(out[4:6], permille)
	binary.BigEndian.PutUint16(out[6:8], uint16(bpm))
	binary.BigEndian.PutUint64(out[8:16], uint64(in.ClientSentUnixMs))
	out[16] = byte(len(podBytes))
	copy(out[17:], podBytes)
	return out, nil
}

// DecodeClientHapticFrame parses a binary `FH` v1 frame in <200ns with zero JSON overhead.
func DecodeClientHapticFrame(raw []byte) (BinaryClientHapticFrame, error) {
	if len(raw) < 18 {
		return BinaryClientHapticFrame{}, ErrHapticFrameTooShort
	}
	if raw[0] != HapticClientMagic0 || raw[1] != HapticClientMagic1 || raw[2] != HapticWireVersion {
		return BinaryClientHapticFrame{}, ErrHapticBadMagic
	}
	flags := raw[3]
	permille := binary.BigEndian.Uint16(raw[4:6])
	bpm := int32(binary.BigEndian.Uint16(raw[6:8]))
	if bpm < 40 {
		bpm = 40
	} else if bpm > 220 {
		bpm = 220
	}
	clientSentMs := int64(binary.BigEndian.Uint64(raw[8:16]))
	podLen := int(raw[16])
	if podLen == 0 || podLen > 64 || len(raw) != 17+podLen {
		return BinaryClientHapticFrame{}, ErrHapticCorruptLength
	}
	normPressure := float64(permille) / 10000.0
	if normPressure > 1.0 {
		normPressure = 1.0
	}
	return BinaryClientHapticFrame{
		PodID:              string(raw[17 : 17+podLen]),
		NormalizedPressure: normPressure,
		PulseBpm:           bpm,
		HoldingForQuorum:   (flags & 0x01) != 0,
		ClientSentUnixMs:   clientSentMs,
	}, nil
}

// EncodeServerHapticBroadcast serializes a server `FB` v1 binary haptic sync frame once
// for <40ms fanout to all active pod members.
func EncodeServerHapticBroadcast(b BinaryServerHapticBroadcast) []byte {
	podBytes := []byte(b.PodID)
	senderBytes := []byte(b.SenderUserID)
	if len(podBytes) > 64 {
		podBytes = podBytes[:64]
	}
	if len(senderBytes) > 64 {
		senderBytes = senderBytes[:64]
	}

	out := make([]byte, 38+len(podBytes)+len(senderBytes))
	out[0] = HapticServerMagic0
	out[1] = HapticServerMagic1
	out[2] = HapticWireVersion

	var flags byte
	if b.HoldingForQuorum {
		flags |= 0x01
	}
	if b.AllHoldingSync {
		flags |= 0x02
	}
	if b.QuorumJustLocked {
		flags |= 0x04
	}
	out[3] = flags

	permille := uint16(math.Round(math.Max(0, math.Min(1, b.NormalizedPressure)) * 10000.0))
	bpm := b.PulseBpm
	if bpm < 40 {
		bpm = 40
	} else if bpm > 220 {
		bpm = 220
	}
	holdMsClamped := b.ContinuousAllHoldMs
	if holdMsClamped < 0 {
		holdMsClamped = 0
	} else if holdMsClamped > 65535 {
		holdMsClamped = 65535
	}

	binary.BigEndian.PutUint16(out[4:6], permille)
	binary.BigEndian.PutUint16(out[6:8], uint16(bpm))
	out[8] = byte(minInt(255, maxInt(0, b.ActiveHoldersCount)))
	out[9] = byte(minInt(255, maxInt(0, b.RequiredHoldersCount)))
	binary.BigEndian.PutUint16(out[10:12], uint16(holdMsClamped))
	binary.BigEndian.PutUint64(out[12:20], uint64(b.ClientSentUnixMs))
	binary.BigEndian.PutUint64(out[20:28], uint64(b.ServerRelayUnixMs))
	binary.BigEndian.PutUint64(out[28:36], uint64(b.NewExpiresAtUnixMs))
	out[36] = byte(len(podBytes))
	copy(out[37:37+len(podBytes)], podBytes)
	senderLenIdx := 37 + len(podBytes)
	out[senderLenIdx] = byte(len(senderBytes))
	copy(out[senderLenIdx+1:], senderBytes)
	return out
}

func DecodeServerHapticBroadcast(raw []byte) (BinaryServerHapticBroadcast, error) {
	if len(raw) < 39 {
		return BinaryServerHapticBroadcast{}, ErrHapticFrameTooShort
	}
	if raw[0] != HapticServerMagic0 || raw[1] != HapticServerMagic1 || raw[2] != HapticWireVersion {
		return BinaryServerHapticBroadcast{}, ErrHapticBadMagic
	}
	flags := raw[3]
	permille := binary.BigEndian.Uint16(raw[4:6])
	bpm := int32(binary.BigEndian.Uint16(raw[6:8]))
	activeHolders := int(raw[8])
	reqHolders := int(raw[9])
	holdMs := int64(binary.BigEndian.Uint16(raw[10:12]))
	clientSent := int64(binary.BigEndian.Uint64(raw[12:20]))
	serverRelay := int64(binary.BigEndian.Uint64(raw[20:28]))
	newExp := int64(binary.BigEndian.Uint64(raw[28:36]))

	podLen := int(raw[36])
	senderLenIdx := 37 + podLen
	if podLen == 0 || senderLenIdx >= len(raw) {
		return BinaryServerHapticBroadcast{}, ErrHapticCorruptLength
	}
	senderLen := int(raw[senderLenIdx])
	if senderLen == 0 || len(raw) != senderLenIdx+1+senderLen {
		return BinaryServerHapticBroadcast{}, ErrHapticCorruptLength
	}
	return BinaryServerHapticBroadcast{
		PodID:                string(raw[37 : 37+podLen]),
		SenderUserID:         string(raw[senderLenIdx+1:]),
		NormalizedPressure:   math.Min(1.0, float64(permille)/10000.0),
		PulseBpm:             bpm,
		HoldingForQuorum:     (flags & 0x01) != 0,
		AllHoldingSync:       (flags & 0x02) != 0,
		QuorumJustLocked:     (flags & 0x04) != 0,
		ActiveHoldersCount:   activeHolders,
		RequiredHoldersCount: reqHolders,
		ContinuousAllHoldMs:  holdMs,
		ClientSentUnixMs:     clientSent,
		ServerRelayUnixMs:    serverRelay,
		NewExpiresAtUnixMs:   newExp,
	}, nil
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}
