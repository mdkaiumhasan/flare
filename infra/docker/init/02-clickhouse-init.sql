CREATE DATABASE IF NOT EXISTS flare_telemetry;

CREATE TABLE IF NOT EXISTS flare_telemetry.pod_lifecycle_events (
    event_time DateTime64(3, 'UTC'),
    pod_id String,
    metro_h3_res5 UInt64,
    campus_ring LowCardinality(String),
    member_count UInt8,
    match_latency_ms UInt32,
    quorum_extended UInt8,
    mutual_resonate_count UInt8,
    silence_interventions UInt8,
    is_mirror_quarantine UInt8
) ENGINE = MergeTree()
PARTITION BY toYYYYMM(event_time)
ORDER BY (metro_h3_res5, event_time, pod_id);

CREATE TABLE IF NOT EXISTS flare_telemetry.finops_unit_ledger (
    recorded_at DateTime64(3, 'UTC'),
    metro_code LowCardinality(String),
    revenue_cents Int64,
    revenue_source LowCardinality(String),
    compute_cost_microcents Int64,
    livekit_cost_microcents Int64,
    ai_inference_cost_microcents Int64
) ENGINE = SummingMergeTree()
PARTITION BY toYYYYMM(recorded_at)
ORDER BY (metro_code, recorded_at, revenue_source);
