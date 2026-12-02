package cache

import (
	"bufio"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

const DefaultFlareValkeyURL = ""

type remoteOp struct {
	kind  string // "setex" | "del"
	key   string
	value string
	ttlMs int64
}

// RemoteValkeyBridge maintains a persistent TLS/TCP RESP2 connection to Valkey 9 / Redis
// with non-blocking async write-behind for hot-path state and synchronous SetNX support.
type RemoteValkeyBridge struct {
	useTLS   bool
	host     string
	addr     string
	username string
	password string

	mu     sync.Mutex
	conn   net.Conn
	reader *bufio.Reader
	closed bool

	opCh   chan remoteOp
	stopCh chan struct{}
}

func NewRemoteValkeyBridge(rawURL string) *RemoteValkeyBridge {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" || trimmed == "disabled" || trimmed == "memory" {
		return nil
	}
	if !strings.Contains(trimmed, "://") {
		trimmed = "redis://" + trimmed
	}
	u, err := url.Parse(trimmed)
	if err != nil || u.Hostname() == "" {
		return nil
	}
	useTLS := u.Scheme == "rediss" || u.Scheme == "valkeys"
	port := u.Port()
	if port == "" {
		port = "6379"
	}
	user := u.User.Username()
	if user == "" {
		user = "default"
	}
	pass, _ := u.User.Password()

	b := &RemoteValkeyBridge{
		useTLS:   useTLS,
		host:     u.Hostname(),
		addr:     net.JoinHostPort(u.Hostname(), port),
		username: user,
		password: pass,
		opCh:     make(chan remoteOp, 2048),
		stopCh:   make(chan struct{}),
	}
	go b.backgroundWorker()
	return b
}

func encodeResp(args ...string) []byte {
	var sb strings.Builder
	sb.WriteString(fmt.Sprintf("*%d\r\n", len(args)))
	for _, a := range args {
		sb.WriteString(fmt.Sprintf("$%d\r\n%s\r\n", len(a), a))
	}
	return []byte(sb.String())
}

func readRespLine(r *bufio.Reader) (string, byte, error) {
	line, err := r.ReadString('\n')
	if err != nil {
		return "", 0, err
	}
	if len(line) < 3 {
		return "", 0, fmt.Errorf("SHORT_RESP_FRAME")
	}
	prefix := line[0]
	payload := strings.TrimRight(line[1:], "\r\n")
	if prefix == '$' {
		n, err := strconv.Atoi(payload)
		if err != nil || n < 0 {
			return "", '$', nil
		}
		buf := make([]byte, n+2)
		if _, err := io.ReadFull(r, buf); err != nil {
			return "", 0, err
		}
		return string(buf[:n]), '$', nil
	}
	return payload, prefix, nil
}

func (b *RemoteValkeyBridge) ensureConnLocked() error {
	if b.closed {
		return fmt.Errorf("VALKEY_CLOSED")
	}
	if b.conn != nil {
		return nil
	}
	dialer := &net.Dialer{Timeout: 3 * time.Second, KeepAlive: 30 * time.Second}
	var c net.Conn
	var err error
	if b.useTLS {
		c, err = tls.DialWithDialer(dialer, "tcp", b.addr, &tls.Config{
			ServerName:         b.host,
			InsecureSkipVerify: true,
		})
	} else {
		c, err = dialer.Dial("tcp", b.addr)
	}
	if err != nil {
		return err
	}
	r := bufio.NewReader(c)
	if b.password != "" {
		_ = c.SetDeadline(time.Now().Add(3 * time.Second))
		if _, err := c.Write(encodeResp("AUTH", b.username, b.password)); err != nil {
			_ = c.Close()
			return err
		}
		_, prefix, err := readRespLine(r)
		if err != nil || prefix == '-' {
			_ = c.Close()
			return fmt.Errorf("VALKEY_AUTH_FAILED")
		}
	}
	b.conn = c
	b.reader = r
	return nil
}

func (b *RemoteValkeyBridge) execLocked(args ...string) (string, byte, error) {
	if err := b.ensureConnLocked(); err != nil {
		return "", 0, err
	}
	_ = b.conn.SetDeadline(time.Now().Add(2 * time.Second))
	if _, err := b.conn.Write(encodeResp(args...)); err != nil {
		_ = b.conn.Close()
		b.conn = nil
		b.reader = nil
		return "", 0, err
	}
	val, prefix, err := readRespLine(b.reader)
	if err != nil {
		_ = b.conn.Close()
		b.conn = nil
		b.reader = nil
		return "", 0, err
	}
	return val, prefix, nil
}

func (b *RemoteValkeyBridge) backgroundWorker() {
	ticker := time.NewTicker(90 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-b.stopCh:
			return
		case op := <-b.opCh:
			b.mu.Lock()
			if op.kind == "setex" {
				px := op.ttlMs
				if px < 1000 {
					px = 1000
				}
				_, _, _ = b.execLocked("SET", "flare:go:"+op.key, op.value, "PX", strconv.FormatInt(px, 10))
			} else if op.kind == "del" {
				_, _, _ = b.execLocked("DEL", "flare:go:"+op.key)
			}
			b.mu.Unlock()
		case <-ticker.C:
			b.mu.Lock()
			_, _, _ = b.execLocked("PING")
			b.mu.Unlock()
		}
	}
}

func (b *RemoteValkeyBridge) EnqueueSetEx(key string, value any, ttlMs int64) {
	if b == nil {
		return
	}
	raw, err := json.Marshal(value)
	if err != nil {
		return
	}
	select {
	case b.opCh <- remoteOp{kind: "setex", key: key, value: string(raw), ttlMs: ttlMs}:
	default:
	}
}

func (b *RemoteValkeyBridge) EnqueueDel(key string) {
	if b == nil {
		return
	}
	select {
	case b.opCh <- remoteOp{kind: "del", key: key}:
	default:
	}
}

// TryRemoteSetNX performs an atomic distributed SET ... PX ... NX when connected;
// returns (acquired, handledByRemote). If remote is unreachable, returns (false, false)
// so ValkeyL2Store seamlessly falls back to its local shard lock.
func (b *RemoteValkeyBridge) TryRemoteSetNX(key string, value any, ttlMs int64) (bool, bool) {
	if b == nil {
		return false, false
	}
	raw, err := json.Marshal(value)
	if err != nil {
		return false, false
	}
	px := ttlMs
	if px < 1000 {
		px = 1000
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	val, prefix, err := b.execLocked("SET", "flare:go:"+key, string(raw), "PX", strconv.FormatInt(px, 10), "NX")
	if err != nil || prefix == '-' {
		return false, false
	}
	if prefix == '+' && val == "OK" {
		return true, true
	}
	return false, true
}

func (b *RemoteValkeyBridge) Close() {
	if b == nil {
		return
	}
	b.mu.Lock()
	if !b.closed {
		b.closed = true
		close(b.stopCh)
		if b.conn != nil {
			_ = b.conn.Close()
			b.conn = nil
		}
	}
	b.mu.Unlock()
}
