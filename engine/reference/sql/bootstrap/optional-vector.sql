SET LOCAL search_path = public, pg_catalog;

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
            CREATE TABLE IF NOT EXISTS "agent_graph".semantic_embedding (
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
                ON "agent_graph".semantic_embedding(source_table, source_pk)
        $sql$;

        EXECUTE $sql$
            CREATE INDEX IF NOT EXISTS idx_semantic_embedding_metadata
                ON "agent_graph".semantic_embedding USING GIN (metadata)
        $sql$;
    END IF;
END $$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') THEN
        EXECUTE $sql$
            CREATE TABLE IF NOT EXISTS "agent_graph".semantic_embedding_768 (
                source_table TEXT NOT NULL,
                source_pk TEXT NOT NULL,
                embedding_model TEXT NOT NULL,
                embedding_input_type TEXT NOT NULL DEFAULT 'search_document',
                embedding_dim INTEGER NOT NULL DEFAULT 768 CHECK (embedding_dim = 768),
                content_hash TEXT NOT NULL,
                embedding vector(768) NOT NULL,
                normalized BOOLEAN NOT NULL DEFAULT true,
                mrl_truncated_from_dim INTEGER,
                embedded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
                PRIMARY KEY (source_table, source_pk, embedding_model, embedding_input_type)
            )
        $sql$;

        EXECUTE $sql$
            CREATE INDEX IF NOT EXISTS idx_semantic_embedding_768_source
                ON "agent_graph".semantic_embedding_768(source_table, source_pk)
        $sql$;

        EXECUTE $sql$
            CREATE INDEX IF NOT EXISTS idx_semantic_embedding_768_metadata
                ON "agent_graph".semantic_embedding_768 USING GIN (metadata)
        $sql$;
    END IF;
END $$;

-- Align the 1536-dim pgvector table with the task-type aware catalog.
--
-- Migration 006 added embedding_input_type to the catalog and created the
-- 768-dim table with task columns, but older 1536 tables created by migration
-- 004 can still be missing these columns. The semantic worker writes both
-- tables through the same shape.

DO $$
BEGIN
    IF to_regclass('"agent_graph".semantic_embedding') IS NOT NULL THEN
        ALTER TABLE "agent_graph".semantic_embedding
            ADD COLUMN IF NOT EXISTS embedding_input_type TEXT NOT NULL DEFAULT 'search_document';

        ALTER TABLE "agent_graph".semantic_embedding
            ADD COLUMN IF NOT EXISTS normalized BOOLEAN NOT NULL DEFAULT true;

        ALTER TABLE "agent_graph".semantic_embedding
            ADD COLUMN IF NOT EXISTS mrl_truncated_from_dim INTEGER;

        ALTER TABLE "agent_graph".semantic_embedding
            DROP CONSTRAINT IF EXISTS semantic_embedding_pkey;

        ALTER TABLE "agent_graph".semantic_embedding
            ADD PRIMARY KEY (source_table, source_pk, embedding_model, embedding_input_type);
    END IF;
END $$;
