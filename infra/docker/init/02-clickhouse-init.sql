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

CREATE TABLE IF NOT EXISTS flare_telemetry.showdown_vote_events (
    voted_at DateTime64(3, 'UTC'),
    showdown_id String,
    metro_code LowCardinality(String),
    district_cell_id LowCardinality(String),
    campus_domain LowCardinality(String),
    choice_code LowCardinality(String),
    vote_count UInt32
) ENGINE = SummingMergeTree()
PARTITION BY toYYYYMM(voted_at)
ORDER BY (showdown_id, metro_code, district_cell_id, choice_code, voted_at);

CREATE TABLE IF NOT EXISTS flare_telemetry.hsge_bandit_rewards (
    recorded_at DateTime64(3, 'UTC'),
    metro_code LowCardinality(String),
    config_version LowCardinality(String),
    pod_id String,
    early_flow_score Float32,
    mutual_resonate_rate Float32,
    quorum_locked UInt8,
    irl_open_door_converted UInt8,
    toxicity_exit_rate Float32,
    composite_reward Float32
) ENGINE = MergeTree()
PARTITION BY toYYYYMM(recorded_at)
ORDER BY (metro_code, config_version, recorded_at);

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
