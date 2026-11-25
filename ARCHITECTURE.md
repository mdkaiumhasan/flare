# FLARE — Enterprise System Architecture

**Single Source of Truth for System Topology, Dual-Plane Backend, Polyglot Data Layer, HSGE-OMEGA Algorithm, and Sovereign Overwatch**

---

## 1. Executive Topology Overview

FLARE is a real-time human synchronicity and ephemeral collision network architected first for North America (**USA & Canada** — `CCPA/CPRA` and `PIPEDA` compliant, strict `18+` with optional accredited `.edu / .ca` university Campus Rings) and engineered for global multi-region scale.

```mermaid
flowchart TB
    subgraph Clients["Client Surfaces (TypeScript)"]
        Mobile["apps/mobile: React Native (Expo New Arch, Skia, VisionCamera v4, LiveKit, CoreHaptics, On-Device ML)"]
        AppClip["apps/mobile/targets: iOS Instant App Clip (<15MB) & Dynamic Island Live Activities"]
        Web["apps/web: Next.js 15 Consumer Client, Viral Share Cards & B2B Partner Venue Portal"]
        Overwatch["apps/command-center: FLARE Sovereign Overwatch (13-Module Enterprise Nerve Center)"]
    end

    subgraph Edge["Perimeter & Media Transport"]
        CF["Cloudflare Anycast Edge (WAF, DDoS, CDN L3 Cache)"]
        R2["Cloudflare R2 Storage ($0 Egress: 2h Ephemeral Bucket + AES-256-GCM Constellation Vault)"]
        LK["LiveKit Go WebRTC SFU Cluster (UDP/QUIC Spatial Audio & Live Glimpses)"]
    end

    subgraph Compute["Dual-Plane Backend & Invisible AI"]
        GoPlane["services/realtime-go (Go 1.24+): WebSocket Hub, 10-Core HSGE-OMEGA, H3 Radar, <40ms Haptics, 9:09 Showdown"]
        NestPlane["services/core-api (NestJS + Fastify): Passkeys, 18+/.edu, Orbits, Billing/FinOps, Two-Key Merkle RBAC"]
        AIWorker["services/ai-worker: 4-Modal State Tensor (<12ms), Prosody, Toxicity Shield, ORACLE Co-Pilot, Alibi Voice"]
        NATS["NATS JetStream (<1ms Inter-Service Event Bus & Config Stream)"]
    end

    subgraph Data["Polyglot Persistence & Multi-Tier RAM"]
        Valkey["Valkey 8 / Dragonfly Cluster (L2 RAM: 45m Pod Streams, Blind HMAC Sets, Atomic H3 Showdown Counters)"]
        Qdrant["Qdrant In-Memory Vector Engine (<4ms HNSW Semantic + Spatial Filter)"]
        PG["PostgreSQL 17 + PostGIS + PgBouncer (Durable Identity, Orbits, Safe-Havens, Billing, Merkle Audit)"]
        CH["ClickHouse OLAP (Cohort Analytics, Showdown Heatmaps, Real-Time FinOps Unit Economics)"]
    end

    Mobile & AppClip & Web <--> CF
    Overwatch <--> CF
    Mobile & Web <--> LK
    Mobile & Web -->|"Direct Presigned PUT"| R2
    CF <--> GoPlane
    CF <--> NestPlane
    GoPlane <--> NATS
    NestPlane <--> NATS
    AIWorker <--> NATS
    GoPlane <--> Valkey
    GoPlane <--> Qdrant
    NestPlane <--> PG
    NestPlane <--> Valkey
    NATS --> CH
```

---

## 2. Why Dual-Plane Backend (`Go` + `NestJS Fastify`)

| Workload Class | Assigned Plane | Architectural Justification |
| :--- | :--- | :--- |
| **100k–1M+ Concurrent WebSockets, `<40ms` Quorum Haptic Relay, 9:09 PM Vote Tsunamis, Hypergraph Pod Matching** | `services/realtime-go` (`Go 1.24+`) | Goroutines (~2KB stack), zero V8 garbage-collection tail-latency spikes, `600MB–1GB` RAM per 100k sockets, native multi-core CPU saturation for submodular optimization. |
| **Passkey WebAuthn, 18+/.edu Verification, Orbit Graph CRUD, Stripe/IAP Webhooks, B2B Partner CRM, Sovereign Overwatch Governance** | `services/core-api` (`NestJS + Fastify`) | Modular Dependency Injection, rapid business workflow iteration, end-to-end TypeScript schema parity with `apps/web`, `apps/mobile`, and `apps/command-center`. |
| **4-Modal State Tensor, Acoustic Prosody, Toxicity/Crisis Guard, ORACLE NL-to-SQL, Alibi Conversational Voice** | `services/ai-worker` | Isolates GPU/ONNX/streaming inference workloads from API and socket event loops via `NATS JetStream` and `gRPC`. |

---

## 3. Polyglot Storage & 3-Tier Caching Rules

1. **Zero Ephemeral Disk Bloat Mandate:**
   * Ephemeral 45-minute pod messages, typing kinematics, and presence states **never** write to `PostgreSQL`. They live exclusively in `Valkey` streams with hard `TTL = 2700s` (`+900s` max on unanimous Quorum Resonance Lock), preventing WAL bloat, `VACUUM` storms, and privacy liability.
2. **Spatial Minimization (`FH3` Axial Hexagonal Grid):**
   * Raw user GPS coordinates (`lat, lng`) are converted at the edge into deterministic `FH3` hexagonal cell IDs (`fh3:r{res}:{q}:{r}`) with bounded uniform-disk jitter (`packages/shared/src/spatial/hex-grid.ts` & `services/realtime-go/pkg/corecrypto/corecrypto.go`).
3. **3-Tier Cache Hierarchy:**
   * **L1 (`<0.05ms`):** In-process `Go Ristretto` cache for attestation public keys, active `HSGE-OMEGA` metro weights, and active 9:09 Showdown metadata.
   * **L2 (`<0.5ms`):** `Valkey 8` multi-threaded I/O cluster for active collision pools, pod streams, rotating 15-minute epoch blind HMAC tokens, and sliding-window rate limiters.
   * **L3 (`Edge`):** `Cloudflare CDN` + `Cloudflare R2` zero-egress object buckets (`flare-ephemeral-pods` with auto-expiry lifecycle; `flare-constellation-vault` with `AES-256-GCM` envelope encryption).

---

## 4. The 11 Flagship Consumer Engines

1. **Multimodal Live Flare Collision:** 6s zero-gallery/zero-paste capture (`Text` | `Voice` | `Dual Lens`) -> `<3s` collision into a 4–7 person 45m pod.
2. **H3 Spatial Radar & Mutual Reality Gate:** Masked nearby pod capsules unlocked only by a 3s attested live check-in.
3. **Double-Blind "Open Door" Radar:** Zero-knowledge spontaneous availability—mathematically invisible unless an Orbit peer independently arms a matching window.
4. **Zero-Clout Concentric Orbits:** `Spark -> Outer Orbit -> Inner Orbit` progression with zero public follower counts.
5. **9:09 PM Nightly City Showdown:** Synchronized 9-minute metro & campus dilemma with real-time district polarization bars and shareable cards.
6. **Cosmic Glitch (Path-Crossing Serendipity):** Alerts podmates who physically crossed paths within 15ft earlier in the last 12h via blinded proximity tokens.
7. **Quorum Heartbeat Orb (`<40ms` Haptics):** Live thumb-pressure pulse relay; unanimous 5s hold extends pod TTL by `+15m`.
8. **Soundtrack Synchronicity:** Matches peers listening to the exact same Spotify/Apple Music track within `±5s` into a 10m micro-pod.
9. **Reality Vortex Pillar:** Auto-ignites on the 3D radar when `5+` attested cameras capture the same `H3` cluster within 10 minutes.
10. **Safe-Haven Midpoint Pin & CallKit Alibi Guardian:** Public partner venue midpoint selection + discreet 10s realistic incoming rescue call.
11. **Private Constellation Memory Vault:** `AES-256-GCM` envelope-encrypted 3s memory capsules visible strictly to participants.

---

## 5. The 10-Core `HSGE-OMEGA` Proprietary Algorithm

Implemented across `services/realtime-go/internal/hsge` and `services/ai-worker`:
* **Core 1 — Hawkes Receptivity Predictor:** Multivariate self-exciting point process predicting simultaneous Orbit availability windows.
* **Core 2 — 4-Modal Human State Tensor:** Semantic intent (`768-dim`) + Pragmatic Tone (*Sincere vs Playful Irony*) + Circumplex Affect (*Valence, Arousal, Depth*) + Acoustic Micro-Prosody + Keystroke Kinematics.
* **Core 3 — Simplicial Hypergraph Pod Solver:** Submodular `4–7` member group optimizer maximizing pairwise affinity, 3-way triadic closure, and **`Spark Catalyst + Warm Listener` role entropy** while minimizing airtime Gini dominance.
* **Core 4 — In-Pod Cox Survival Autopilot:** Evaluates silence-death hazard every 5s; injects tailored **Cosmic Icebreaker Cards** or **Mid-Flight Catalyst Drops** when hazard exceeds `0.70`.
* **Core 5 — Scarcity-Weighted Game Theory:** Quadratic weight decay (`1.00 -> 0.05`) against indiscriminate mass-resonators (`packages/shared/src/gametheory/scarcity.ts`).
* **Core 6 — Causal IRL Uplift (`CATE`):** Optimizes midpoint venue & Open Door matches for verified offline attendance and minimal flaking.
* **Core 7 — 9:09 PM Golden-Split (`48%/52%`) Optimizer:** Ranks nightly prompts to maximize inter-district tug-of-war engagement.
* **Core 8 — Spectral Raid Detector & Phantom Mirror-Pods:** Routes trolls, bots, and low-aura (`<25`) bad actors silently into isolated mirror sandboxes without alerting them.
* **Core 9 — Monolith 10-Second Streaming Feature Store:** Cuckoo-hash streaming parameter updates every 10s via `NATS JetStream`.
* **Core 10 — 10,000-Agent Monte-Carlo City Digital Twin:** Pre-flight virtual city simulator validating wait times, empty-pod rate (`0%`), and safety before live weight rollout.

---

## 6. `FLARE Sovereign Overwatch` — 13 Enterprise Control Modules (`apps/command-center`)

1. **Planetary 3D Digital Twin & Emotional Weather (`Deck.gl`)**
2. **`HSGE-OMEGA` Explainability X-Ray & 10k-Agent Simulation War-Room**
3. **`ORACLE` Natural-Language Executive AI Chief-of-Staff (Bangla & English Read-Only OLAP)**
4. **9:09 PM Cultural Broadcast & Vote-Tsunami Director**
5. **Viral Blitzkrieg, Synchronized City Ignition & K-Factor Graph**
6. **Trust, Safety & Phantom Mirror-Pod Trap Monitor**
7. **B2B Demand-Gap Sales Radar & Dynamic CPA Venue Exchange**
8. **Real-Time FinOps Ticker (Revenue/hr vs Cloud+LiveKit+AI Cost/Pod)**
9. **Behavioral Science & Dunbar Friendship Velocity Observatory (`ClickHouse`)**
10. **SRE Chaos Console, Multi-Region Traffic Shifter & Granular Kill-Switches**
11. **Remote Theme Studio, Feature Flags & Instant Mobile OTA Center**
12. **`CCPA / PIPEDA` Crypto-Shredding & Legal Compliance Vault**
13. **Two-Key Nuclear Governance & SHA-256 Merkle Hash-Chained Audit Explorer**
