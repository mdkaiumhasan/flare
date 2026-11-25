# FLARE — Zero-Trust Security, Cryptography & Privacy Specification

## 1. Regulatory Scope (North America & Global)

* **United States:** `CCPA / CPRA` compliant data minimization, zero sale of personal data, strict `18+` platform gating (`COPPA / KOSA` risk elimination + offline IRL meetup duty-of-care safety).
* **Canada:** `PIPEDA` meaningful consent, spatial data minimization, and automated cryptographic erasure (`Crypto-Shredding`).

---

## 2. Six-Layer Cryptographic Defense Architecture

1. **Passwordless Hardware Identity (`FIDO2 / WebAuthn Passkeys`):**
   * Zero password hashes stored in `PostgreSQL`, eliminating credential stuffing and database password leaks.
2. **Hardware Binary & Sensor Attestation (`App Attest` + `Play Integrity` + Kinematics):**
   * Every Flare emission binds a 15-second server HMAC challenge (`issueAttestationChallenge`) with device enclave signatures and keystroke cadence variance (`verifyKeystrokeKinematics`), blocking clipboard paste, LLM bots, modified APKs, and mock-GPS emulators.
3. **On-Device Pre-Publish Visual Shield (`<5ms` Local Inference):**
   * Camera frames and `LiveKit` video tracks pass through local `CoreML / ONNX` NSFW & weapon detection on the client device *before* network transmission—ensuring explicit content never enters pods or cloud buckets.
4. **Spatial Privacy & Anti-Stalking (`FH3` Grid + Bounded Disk Jitter):**
   * Raw latitude/longitude coordinates are never stored in durable tables. Coordinates project onto `FH3` hexagonal cells with random uniform-disk jitter (`fuzzCoordinates`).
   * First-time `Open Door` IRL meetups triangulate verified public **Safe-Haven Partner Venues** (`Isochrone Midpoint`) rather than exposing user locations.
5. **Zero-Knowledge Blinded Set Intersection (`Double-Blind Open Door` & `Cosmic Glitch`):**
   * Availability and path-crossing tokens are computed as `HMAC-SHA256(EpochSubkey, min(uA,uB) | max(uA,uB) | cellId | intent)` using 15-minute rotating epoch keys (`packages/shared/src/crypto/blind-hmac.ts`). Unmatched states reveal zero metadata even under memory inspection.
6. **Sovereign Two-Key Nuclear Governance & Merkle Audit Chain:**
   * High-blast-radius Overwatch actions require two distinct senior staff hardware Passkey signatures within a 5-minute window (`TwoKeyNuclearDirective`).
   * Every Overwatch action appends to a tamper-evident `SHA-256` hash chain (`v1|seq|ts|actor|role|action|scope|cosigner|payloadHash|prevHash`), verified continuously via `verifyMerkleAuditChain`.


---

## 7. Phase 02 Hardening Controls (`services/core-api`)

* **Genesis Bootstrap + Founder Appointment:** The first `FOUNDER_SOVEREIGN` can only be created with an HMAC derived from `SOVEREIGN_BOOTSTRAP_SECRET` while zero staff exist. Every later staff appointment requires a `FOUNDER_SOVEREIGN` Passkey signature and is appended to the Merkle ledger.
* **Staff Signature Replay Shield:** Every staff-signed message (`staff-appoint`, `nuclear-propose`, `nuclear-cosign`, `nuclear-reject`, `enclave-ban`, `audit-read`) binds `nonce + signedAtUnixMs`. It enforces a 60s clock skew window and a bounded consumed-nonce set.
* **Dual-Algorithm Staff Keys:** Staff keys can be `Ed25519` or `ES256 (P-256)` (Apple Secure Enclave / YubiKey). The verifier is chosen from the public key type.
* **OIDC Subject Deduplication:** `core.oidc_identities` maps the provider subject hash to a single user. Every exchange carries a fresh nonce and `issuedAtUnixMs`, and replayed nonces are rejected.
* **0ms Session Revocation:** Each authenticated route re-checks shred and enclave-ban state (`verifyActiveSessionPrincipal`), so a still-unexpired JWT is rejected immediately.
* **Preemptive Enclave Ban:** Unknown hardware enclaves can be banned before they ever register. The ban is an atomic upsert that also revokes sessions.
* **Recursive Canonical JSON:** Governance payload hashes are invariant to key order at every nesting depth.
* **Declarative Partitioning:** `core.auth_sessions` is `PARTITION BY HASH`; `core.privacy_consents` is `PARTITION BY RANGE`.
* **Bounded In-Memory Maps:** Passkey challenges, OIDC nonces, staff nonces, and Campus OTP attempt counters are capped, and expired or oldest entries are evicted under floods.
* **Audit Endpoint Separation:** Public `/v1/governance/audit/verify` returns only a validity summary. Full records require a staff-signed `/v1/governance/audit/records` request.
* **Campus OTP Attempt Limiter:** After 5 failed guesses on a ticket, every further attempt returns `429`, even with the correct code. Counters are keyed by `SHA-256(ticket)`.
* **CORS Allowlist:** Cross-origin requests with credentials are accepted only from `CORS_ALLOWED_ORIGINS`.
* **W3C Trace Context:** `traceparent` is continued or generated on every request, wire-compatible with OpenTelemetry. The OTLP exporter ships in Phase 12.


---

## 8. Cross-Phase Hardening Controls (`Phases 01–03 Audit`)

* **Delimiter-Safe Canonical Digests:** `computeBlindPairToken` and `computeMerkleAuditHash` forbid literal `|` delimiters across TypeScript, Go, and HTTP Zod schemas to prevent canonical field-boundary collisions.
* **Session-Bound JWT `0ms` Compromise Revocation:** Access tokens carry `sid` (`sessionId`) and verify `alg: HS256`. Refresh token reuse compromise, cloned Passkey traps, enclave bans, and crypto-shredding all invalidate active Bearer tokens in `0ms`.
* **Recursive Zero-PII Age Gate Firewall:** Nested objects and snake_case/uppercase variants of government ID or biometric fields (`passport_number`, `SSN`, `dob`, `face_embedding`) are rejected up to 8 levels deep.
* **Zero-Trust AI Worker Perimeter:** Data-plane inference, moderation, NSFW token verification, and Alibi voice endpoints require `x-flare-service-token` (`INTERNAL_SERVICE_AUTH_SECRET`), while `ORACLE` requires `x-oracle-staff-token` + replay-protected timestamps.
* **ClickHouse OLAP Schema Lock:** `ORACLE` SQL generation is strictly allowlisted to `flare_telemetry.*` tables defined in `02-clickhouse-init.sql`, blocking comma-joins, multi-statement queries, comments, external table functions, and `core/governance/spatial/billing` schemas.


---

## 9. Real-Time Data Plane Hardening (`Phases 01–04 Audit`)

* **Single-Writer RFC 6455 Socket Architecture:** `wsWritePump` is the sole writer on `net.Conn`, coordinated with `ClientSession.Done()` to prevent concurrent TCP frame interleaving and goroutine leaks.
* **Subprotocol Auth + CSWSH Protection:** Browser WebSockets authenticate via `Sec-WebSocket-Protocol: bearer, <jwt>` (echoing only `Sec-WebSocket-Protocol: bearer` per RFC 6455 without URL query-string token leakage) while validating `Origin` against `CORS_ALLOWED_ORIGINS`.
* **Cross-Plane `0ms` Compromise Propagation:** `core-api` publishes `flare.auth.session.revoked` (`sessionIds`) whenever OAuth 2.1 refresh reuse or a cloned authenticator is detected, enabling `realtime-go` to disconnect active WebSockets and block L1 `sid` tokens in `0ms`.
* **Proximity-Attested Radar Unlock & Length-Signed R2 Uploads:** `BeginCuriosityCheckin` requires `<10s` attested presence within `kRing(2)` of the target cell, and `R2Presigner` cryptographically binds `content-length` inside `AWS4-HMAC-SHA256` `SignedHeaders`.
