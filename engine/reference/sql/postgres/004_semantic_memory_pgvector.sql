-- Semantic memory / pgvector substrate.
--
-- Postgres remains canonical. Embeddings are derived indexes over approved or
-- bounded source rows and can be rebuilt from canonical tables. This migration
-- is safe when the server does not have pgvector installed yet.

CREATE TABLE IF NOT EXISTS __GRAPH_SCHEMA__.semantic_embedding_catalog (
    source_table TEXT NOT NULL,
    source_pk TEXT NOT NULL,
    embedding_model TEXT NOT NULL,
    embedding_dim INTEGER NOT NULL,
    content_hash TEXT NOT NULL,
    content_text TEXT NOT NULL,
    source_ref JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'embedded', 'stale', 'failed', 'skipped')),
    error_text TEXT,
    embedded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    PRIMARY KEY (source_table, source_pk, embedding_model)
);

CREATE INDEX IF NOT EXISTS idx_semantic_embedding_catalog_status
    ON __GRAPH_SCHEMA__.semantic_embedding_catalog(status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_semantic_embedding_catalog_source
    ON __GRAPH_SCHEMA__.semantic_embedding_catalog(source_table, source_pk);

CREATE INDEX IF NOT EXISTS idx_semantic_embedding_catalog_metadata
    ON __GRAPH_SCHEMA__.semantic_embedding_catalog USING GIN (metadata);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'vector') THEN
        CREATE EXTENSION IF NOT EXISTS vector;
    END IF;
END $$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') THEN
        EXECUTE $sql$
            CREATE TABLE IF NOT EXISTS __GRAPH_SCHEMA__.semantic_embedding (
                source_table TEXT NOT NULL,
                source_pk TEXT NOT NULL,
                embedding_model TEXT NOT NULL,
                embedding_dim INTEGER NOT NULL DEFAULT 1536,
                content_hash TEXT NOT NULL,
                embedding vector(1536) NOT NULL,
                embedded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
                PRIMARY KEY (source_table, source_pk, embedding_model)
            )
        $sql$;

        EXECUTE $sql$
            CREATE INDEX IF NOT EXISTS idx_semantic_embedding_source
                ON __GRAPH_SCHEMA__.semantic_embedding(source_table, source_pk)
        $sql$;

        EXECUTE $sql$
            CREATE INDEX IF NOT EXISTS idx_semantic_embedding_metadata
                ON __GRAPH_SCHEMA__.semantic_embedding USING GIN (metadata)
        $sql$;
    END IF;
END $$;

INSERT INTO __GRAPH_SCHEMA__.graph_schema_migration (version, description)
VALUES ('004_semantic_memory_pgvector', 'Semantic embedding catalog and optional pgvector table')
ON CONFLICT (version) DO NOTHING;
