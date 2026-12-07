-- Ledger of the deterministic stance-graph projection (FalkorDB graph walpha_graph_v3).
--
-- Both tables are a derived index, not truth: the graph is rebuilt for free from
-- public.fresh_fact_extraction, and nothing here decides identity, membership,
-- assessment, publication or trade. graph_v3_epoch records when the projection
-- started for a graph ("fresh from deploy, no backfill") and is written once.
-- graph_v3_projection holds one row per (graph, fact): projected, skipped (the
-- fact carried no stance or structure) or failed with the cause that stopped it.
-- A failed row is retried up to a cap by the projector version that failed it;
-- a projected or skipped row is never rewritten.

CREATE TABLE IF NOT EXISTS __GRAPH_SCHEMA__.graph_v3_epoch (
    graph_id TEXT PRIMARY KEY CHECK (graph_id ~ '^[A-Za-z0-9_]{1,64}$'),
    started_at TIMESTAMPTZ NOT NULL,
    projector_version TEXT NOT NULL CHECK (length(projector_version) BETWEEN 1 AND 80),
    accepted_prompt_prefixes TEXT[] NOT NULL CHECK (cardinality(accepted_prompt_prefixes) >= 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS __GRAPH_SCHEMA__.graph_v3_projection (
    graph_id TEXT NOT NULL CHECK (graph_id ~ '^[A-Za-z0-9_]{1,64}$'),
    fact_extraction_id BIGINT NOT NULL,
    fact_hash TEXT NOT NULL,
    prompt_version TEXT NOT NULL,
    fact_created_at TIMESTAMPTZ NOT NULL,
    episode_key TEXT,
    status TEXT NOT NULL CHECK (status IN ('projected', 'skipped', 'failed')),
    projector_version TEXT NOT NULL CHECK (length(projector_version) BETWEEN 1 AND 80),
    stance_observations INTEGER NOT NULL DEFAULT 0 CHECK (stance_observations >= 0),
    stance_runs_written INTEGER NOT NULL DEFAULT 0 CHECK (stance_runs_written >= 0),
    structural_edges INTEGER NOT NULL DEFAULT 0 CHECK (structural_edges >= 0),
    alias_edges INTEGER NOT NULL DEFAULT 0 CHECK (alias_edges >= 0),
    nodes_written INTEGER NOT NULL DEFAULT 0 CHECK (nodes_written >= 0),
    outcomes JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(outcomes) = 'object'),
    skip_reasons JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(skip_reasons) = 'object'),
    attempts INTEGER NOT NULL DEFAULT 1 CHECK (attempts >= 1),
    error TEXT CHECK (error IS NULL OR length(error) <= 500),
    projected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (graph_id, fact_extraction_id),
    CHECK ((status = 'failed') = (error IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_graph_v3_projection_status
    ON __GRAPH_SCHEMA__.graph_v3_projection (graph_id, status, projected_at DESC);

CREATE INDEX IF NOT EXISTS idx_graph_v3_projection_fact_time
    ON __GRAPH_SCHEMA__.graph_v3_projection (graph_id, fact_created_at DESC);
