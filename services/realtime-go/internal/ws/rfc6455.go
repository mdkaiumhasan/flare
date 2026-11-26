package ws

import (
	"bufio"
	"crypto/sha1"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"io"
	"net"
	"net/http"
	"strings"
	"sync"
	"unicode/utf8"
)

const (
	wsMagicGUID       = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
	maxClientFrameLen = 65536 // 64 KB hard frame limit against memory exhaustion
)

const (
	OpcodeContinuation byte = 0x0
	OpcodeText         byte = 0x1
	OpcodeBinary       byte = 0x2
	OpcodeClose        byte = 0x8
	OpcodePing         byte = 0x9
	OpcodePong         byte = 0xA
)

var (
	ErrProtocolViolation = errors.New("rfc6455 websocket protocol violation")
	ErrFrameTooLarge     = errors.New("websocket frame exceeds 64KB limit")
)

var frameHeaderPool = sync.Pool{
	New: func() any {
		buf := make([]byte, 0, 1024)
		return &buf
	},
}

func ComputeAcceptKey(secWebSocketKey string) string {
	h := sha1.New()
	_, _ = h.Write([]byte(strings.TrimSpace(secWebSocketKey)))
	_, _ = h.Write([]byte(wsMagicGUID))
	return base64.StdEncoding.EncodeToString(h.Sum(nil))
}

var CloseNormalPayload = []byte{0x03, 0xE8} // 1000 Normal Closure

// UpgradeHTTP performs a standards-compliant RFC 6455 HTTP 101 Switching Protocols handshake.
// When selectedSubprotocol is non-empty (e.g. "bearer"), echoes Sec-WebSocket-Protocol per RFC 6455 Section 4.2.2.
func UpgradeHTTP(w http.ResponseWriter, r *http.Request, selectedSubprotocol string) (net.Conn, *bufio.ReadWriter, error) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return nil, nil, errors.New("websocket upgrade requires GET")
	}
	if !headerContainsToken(r.Header.Get("Connection"), "upgrade") ||
		!strings.EqualFold(strings.TrimSpace(r.Header.Get("Upgrade")), "websocket") {
		http.Error(w, "invalid upgrade headers", http.StatusBadRequest)
		return nil, nil, errors.New("missing Upgrade: websocket headers")
	}
	if strings.TrimSpace(r.Header.Get("Sec-WebSocket-Version")) != "13" {
		w.Header().Set("Sec-WebSocket-Version", "13")
		http.Error(w, "unsupported websocket version", http.StatusUpgradeRequired)
		return nil, nil, errors.New("unsupported Sec-WebSocket-Version")
	}
	wsKey := strings.TrimSpace(r.Header.Get("Sec-WebSocket-Key"))
	if wsKey == "" {
		http.Error(w, "missing Sec-WebSocket-Key", http.StatusBadRequest)
		return nil, nil, errors.New("missing Sec-WebSocket-Key")
	}
	// RFC 6455 Section 4.1: the key MUST be a base64-encoded 16-byte nonce
	if decoded, decErr := base64.StdEncoding.DecodeString(wsKey); decErr != nil || len(decoded) != 16 {
		http.Error(w, "invalid Sec-WebSocket-Key", http.StatusBadRequest)
		return nil, nil, errors.New("invalid Sec-WebSocket-Key")
	}

	hj, ok := w.(http.Hijacker)
	if !ok {
		http.Error(w, "hijacking unsupported", http.StatusInternalServerError)
		return nil, nil, errors.New("response writer does not implement http.Hijacker")
	}

	conn, rw, err := hj.Hijack()
	if err != nil {
		return nil, nil, err
	}

	acceptKey := ComputeAcceptKey(wsKey)
	protoLine := ""
	if selectedSubprotocol != "" {
		protoLine = "Sec-WebSocket-Protocol: " + selectedSubprotocol + "\r\n"
	}
	_, err = rw.WriteString(
		"HTTP/1.1 101 Switching Protocols\r\n" +
			"Upgrade: websocket\r\n" +
			"Connection: Upgrade\r\n" +
			"Sec-WebSocket-Accept: " + acceptKey + "\r\n" +
			protoLine + "\r\n",
	)
	if err != nil {
		_ = conn.Close()
		return nil, nil, err
	}
	if err := rw.Flush(); err != nil {
		_ = conn.Close()
		return nil, nil, err
	}
	return conn, rw, nil
}

// EncodeServerFrame builds an unmasked server-to-client RFC 6455 frame once so it can be
// fanned out across thousands of subscribers with zero per-recipient allocations.
func EncodeServerFrame(opcode byte, payload []byte) []byte {
	length := len(payload)
	headerLen := 2
	if length >= 126 && length <= 65535 {
		headerLen = 4
	} else if length > 65535 {
		headerLen = 10
	}

	frame := make([]byte, headerLen+length)
	frame[0] = 0x80 | (opcode & 0x0F)
	switch {
	case length < 126:
		frame[1] = byte(length)
	case length <= 65535:
		frame[1] = 126
		binary.BigEndian.PutUint16(frame[2:4], uint16(length))
	default:
		frame[1] = 127
		binary.BigEndian.PutUint64(frame[2:10], uint64(length))
	}
	copy(frame[headerLen:], payload)
	return frame
}

// EncodePooledServerFrame writes into a pooled slice for single-socket responses.
func WriteServerFrame(w io.Writer, opcode byte, payload []byte) error {
	bufPtr := frameHeaderPool.Get().(*[]byte)
	buf := (*bufPtr)[:0]
	defer func() {
		if cap(buf) <= 8192 {
			*bufPtr = buf[:0]
			frameHeaderPool.Put(bufPtr)
		}
	}()

	length := len(payload)
	buf = append(buf, 0x80|(opcode&0x0F))
	switch {
	case length < 126:
		buf = append(buf, byte(length))
	case length <= 65535:
		buf = append(buf, 126, byte(length>>8), byte(length))
	default:
		var ext [8]byte
		binary.BigEndian.PutUint64(ext[:], uint64(length))
		buf = append(buf, 127)
		buf = append(buf, ext[:]...)
	}
	buf = append(buf, payload...)
	_, err := w.Write(buf)
	return err
}

// ReadClientFrame reads and unmasks a single client-to-server RFC 6455 frame.
// Enforces client masking requirement (RFC 6455 Section 5.1) and 64KB max frame size.
func ReadClientFrame(r io.Reader) (opcode byte, payload []byte, err error) {
	var hdr [2]byte
	if _, err := io.ReadFull(r, hdr[:]); err != nil {
		return 0, nil, err
	}

	fin := (hdr[0] & 0x80) != 0
	rsv := hdr[0] & 0x70
	if !fin || rsv != 0 {
		return 0, nil, ErrProtocolViolation
	}
	opcode = hdr[0] & 0x0F
	switch opcode {
	case OpcodeText, OpcodeBinary, OpcodeClose, OpcodePing, OpcodePong:
	default:
		// Reserved opcodes (0x3-0x7, 0xB-0xF) and continuation frames (fragmentation is unsupported)
		return 0, nil, ErrProtocolViolation
	}
	masked := (hdr[1] & 0x80) != 0
	if !masked {
		return 0, nil, ErrProtocolViolation
	}

	payloadLen := uint64(hdr[1] & 0x7F)
	switch payloadLen {
	case 126:
		var ext [2]byte
		if _, err := io.ReadFull(r, ext[:]); err != nil {
			return 0, nil, err
		}
		payloadLen = uint64(binary.BigEndian.Uint16(ext[:]))
		if payloadLen < 126 {
			return 0, nil, ErrProtocolViolation // non-minimal length encoding
		}
	case 127:
		var ext [8]byte
		if _, err := io.ReadFull(r, ext[:]); err != nil {
			return 0, nil, err
		}
		payloadLen = binary.BigEndian.Uint64(ext[:])
		if payloadLen&(1<<63) != 0 || payloadLen <= 65535 {
			return 0, nil, ErrProtocolViolation // MSB set or non-minimal length encoding
		}
	}

	if payloadLen > maxClientFrameLen {
		return 0, nil, ErrFrameTooLarge
	}
	if opcode >= 0x8 && payloadLen > 125 {
		return 0, nil, ErrProtocolViolation
	}
	if opcode == OpcodeClose && payloadLen == 1 {
		return 0, nil, ErrProtocolViolation
	}

	var maskKey [4]byte
	if _, err := io.ReadFull(r, maskKey[:]); err != nil {
		return 0, nil, err
	}

	payload = make([]byte, int(payloadLen))
	if payloadLen > 0 {
		if _, err := io.ReadFull(r, payload); err != nil {
			return 0, nil, err
		}
		for i := range payload {
			payload[i] ^= maskKey[i&3]
		}
	}
	if opcode == OpcodeText && !utf8.Valid(payload) {
		return 0, nil, ErrProtocolViolation
	}
	return opcode, payload, nil
}

func headerContainsToken(headerVal, expectedLower string) bool {
	for _, part := range strings.Split(headerVal, ",") {
		if strings.EqualFold(strings.TrimSpace(part), expectedLower) {
			return true
		}
	}
	return false
}
