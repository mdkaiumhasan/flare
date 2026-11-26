-- Phase 09: B2B Partner Venue Exchange, FLARE+ Subscriptions & Live FinOps
-- Migration: 005_phase09_b2b_finops.sql

BEGIN;

-- Partner organizations (B2B clients: bars, coffee shops, event spaces)
CREATE TABLE IF NOT EXISTS core.partner_orgs (
  org_id             TEXT PRIMARY KEY,
  owner_user_id      TEXT NOT NULL,
  org_name           TEXT NOT NULL,
  billing_email      TEXT NOT NULL,
  stripe_customer_id TEXT,
  is_verified        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_partner_orgs_owner ON core.partner_orgs(owner_user_id);

-- Idempotent Stripe / RevenueCat webhook event ledger
CREATE TABLE IF NOT EXISTS core.billing_webhook_events (
  event_id     TEXT PRIMARY KEY,
  event_type   TEXT NOT NULL,
  processed_at BIGINT NOT NULL
);

-- Partner venue portal: each org can register multiple venues
CREATE TABLE IF NOT EXISTS core.partner_venues (
  venue_id           TEXT PRIMARY KEY,
  org_id             TEXT NOT NULL REFERENCES core.partner_orgs(org_id) ON DELETE CASCADE,
  venue_name         TEXT NOT NULL,
  metro_code         TEXT NOT NULL,
  spatial_cell_id    TEXT NOT NULL,
  lat                DOUBLE PRECISION NOT NULL,
  lng                DOUBLE PRECISION NOT NULL,
  category           TEXT NOT NULL DEFAULT 'bar_lounge',
  cpa_bid_cents      INT NOT NULL DEFAULT 500 CHECK (cpa_bid_cents >= 300 AND cpa_bid_cents <= 1000),
  daily_budget_cents INT NOT NULL DEFAULT 10000 CHECK (daily_budget_cents >= 300),
  daily_spent_cents  INT NOT NULL DEFAULT 0,
  budget_reset_date  DATE NOT NULL DEFAULT CURRENT_DATE,
  is_active          BOOLEAN NOT NULL DEFAULT TRUE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_partner_venues_metro ON core.partner_venues(metro_code) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_partner_venues_org ON core.partner_venues(org_id);

-- Dual-attested anti-fraud QR/NFC check-ins
CREATE TABLE IF NOT EXISTS core.venue_checkins (
  checkin_id          TEXT PRIMARY KEY,
  venue_id            TEXT NOT NULL REFERENCES core.partner_venues(venue_id) ON DELETE CASCADE,
  user_id             TEXT NOT NULL,
  pod_id              TEXT,
  checkin_method      TEXT NOT NULL CHECK (checkin_method IN ('QR', 'NFC')),
  user_attested_at    BIGINT NOT NULL,
  venue_attested_at   BIGINT,
  is_dual_attested    BOOLEAN NOT NULL DEFAULT FALSE,
  cpa_charged_cents   INT NOT NULL DEFAULT 0,
  fraud_flags         TEXT[] NOT NULL DEFAULT '{}',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_venue_checkins_venue ON core.venue_checkins(venue_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_venue_checkins_user ON core.venue_checkins(user_id, created_at DESC);

-- FLARE+ subscription tiers
CREATE TABLE IF NOT EXISTS core.flare_plus_subscriptions (
  sub_id                TEXT PRIMARY KEY,
  user_id               TEXT NOT NULL UNIQUE,
  tier                  TEXT NOT NULL CHECK (tier IN ('FREE', 'PLUS')),
  stripe_sub_id         TEXT,
  revcat_entitlement_id TEXT,
  started_at            BIGINT NOT NULL,
  expires_at            BIGINT,
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  cancelled_at          BIGINT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_flare_plus_user ON core.flare_plus_subscriptions(user_id);

-- Sponsored showdown campaigns
CREATE TABLE IF NOT EXISTS core.sponsored_showdowns (
  campaign_id        TEXT PRIMARY KEY,
  showdown_id        TEXT NOT NULL,
  sponsor_org_id     TEXT NOT NULL REFERENCES core.partner_orgs(org_id) ON DELETE CASCADE,
  sponsor_branding   TEXT NOT NULL DEFAULT '',
  cpa_per_vote_cents INT NOT NULL DEFAULT 0 CHECK (cpa_per_vote_cents >= 0 AND cpa_per_vote_cents <= 50),
  total_budget_cents INT NOT NULL DEFAULT 50000,
  spent_cents        INT NOT NULL DEFAULT 0,
  is_active          BOOLEAN NOT NULL DEFAULT TRUE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sponsored_showdowns_org ON core.sponsored_showdowns(sponsor_org_id);

-- FinOps per-pod unit economics ledger (Postgres summary, detail in ClickHouse)
CREATE TABLE IF NOT EXISTS core.finops_pod_summary (
  pod_id              TEXT PRIMARY KEY,
  metro_code          TEXT NOT NULL,
  total_revenue_cents INT NOT NULL DEFAULT 0,
  total_cost_cents    INT NOT NULL DEFAULT 0,
  net_margin_cents    INT NOT NULL DEFAULT 0,
  cpa_checkin_revenue INT NOT NULL DEFAULT 0,
  flare_plus_revenue  INT NOT NULL DEFAULT 0,
  showdown_revenue    INT NOT NULL DEFAULT 0,
  compute_cost        INT NOT NULL DEFAULT 0,
  livekit_cost        INT NOT NULL DEFAULT 0,
  ai_inference_cost   INT NOT NULL DEFAULT 0,
  recorded_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_finops_pod_metro ON core.finops_pod_summary(metro_code, recorded_at DESC);

COMMIT;
