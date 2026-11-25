# FLARE — Developer & SRE Operations Runbook

## 1. Quick-Start Workspace Commands

| Command | Purpose |
| :--- | :--- |
| `npm install` | Install all TypeScript workspace dependencies across `apps/`, `services/`, and `packages/`. |
| `npm run proto:gen` | Compile `.proto` schemas (`packages/proto/flare/v1/*.proto`) into TypeScript & Go contracts. |
| `npm run proto:check` | Verify generated TypeScript & Go contracts match `.proto` definitions (CI check). |
| `npm run build` | Generate contracts and build all workspaces. |
| `npm run typecheck` | Run strict TypeScript (`--noEmit`) across all packages/services/apps. |
| `npm run lint` | Run Zero-Emoji UI Governance scanner + package linters. |
| `npm run test` | Execute unit & integration test suites across workspaces. |
| `npm run go:verify` | Run `go vet ./...` static verification across `services/realtime-go`. |
| `npm run infra:up` | Start local enterprise Docker cluster in detached mode. |
| `npm run infra:down` | Stop local enterprise Docker cluster. |

---

## 2. Local Port Allocation Matrix

| Service / Infrastructure | Host Port(s) | Protocol / Purpose |
| :--- | :--- | :--- |
| `apps/web` (Consumer Next.js) | `3000` | HTTP — Consumer Web App & Partner Venue Portal |
| `apps/command-center` (Overwatch) | `3001` | HTTP — FLARE Sovereign Overwatch Control Center |
| `Grafana` | `3005` | HTTP — Observability Dashboards |
| `services/core-api` (NestJS + Fastify) | `4000` | HTTP / REST — Business Control Plane & Auth |
| `services/realtime-go` (Go Gateway) | `4100` | HTTP / WebSocket — Real-Time Data Plane & HSGE-OMEGA |
| `services/ai-worker` (Invisible AI) | `4200` | HTTP / gRPC — 4-Modal Tensor, ORACLE & Alibi Voice |
| `NATS JetStream` | `4222`, `8222` | NATS Binary & HTTP Health Monitoring |
| `PostgreSQL 17 + PostGIS` | `5432` | Direct SQL (Migrations) |
| `PgBouncer` | `6432` | Pooled SQL Connections (`DATABASE_URL`) |
| `Qdrant Vector DB` | `6333`, `6334` | HTTP & gRPC In-RAM HNSW Vector Search |
| `Valkey 8` | `6379` | RESP3 L2 Cache, Pod Streams & Atomic Counters |
| `LiveKit WebRTC SFU` | `7880`, `7881`, `7882/udp` | WebRTC Signaling & Media Transport |
| `ClickHouse OLAP` | `8123`, `9009` | HTTP & Native OLAP Telemetry / FinOps |
| `MinIO (R2-Compatible S3)` | `9000`, `9001` | S3 API & Web Console |
| `Prometheus` | `9090` | Metrics Scraper |

---

## 3. Running Go Race-Detector Tests via Docker (Windows 11 Smart App Control Bypass)

On Windows 11 workstations where *Smart App Control* blocks unsigned local `.exe` test binaries:

```powershell
docker run --rm -v "${PWD}:/workspace" -w /workspace/services/realtime-go golang:1.24-alpine go test -race -v ./...
```
