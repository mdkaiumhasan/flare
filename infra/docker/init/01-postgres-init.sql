-- =============================================================================
-- FLARE Enterprise PostgreSQL 17 + PostGIS + pgvector Initialization
-- Enforces Zero Ephemeral Chat Persistence & Schema Isolation
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "postgis";
CREATE EXTENSION IF NOT EXISTS "vector";

CREATE SCHEMA IF NOT EXISTS core;
CREATE SCHEMA IF NOT EXISTS governance;
CREATE SCHEMA IF NOT EXISTS spatial;
CREATE SCHEMA IF NOT EXISTS billing;

COMMENT ON SCHEMA core IS 'Durable user identities, passkeys, 18+ boolean claims, .edu rings, and concentric orbit edges.';
COMMENT ON SCHEMA governance IS 'Sovereign Overwatch RBAC principals, Two-Key Nuclear approvals, and SHA-256 Merkle audit chain.';
COMMENT ON SCHEMA spatial IS 'Partner Third-Place Safe-Haven venues indexed by PostGIS geometry and FH3 hex cells.';
COMMENT ON SCHEMA billing IS 'FLARE+ entitlements, B2B CPA verified check-ins, and idempotent webhook receipts.';
