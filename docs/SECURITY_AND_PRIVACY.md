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
