from __future__ import annotations

import asyncio
import hashlib
import json
from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

try:
    import psycopg
    from psycopg import sql
    from psycopg.rows import dict_row
except ImportError:  # pragma: no cover - dependency bootstrap failure
    psycopg = None  # type: ignore[assignment]
    sql = None  # type: ignore[assignment]
    dict_row = None  # type: ignore[assignment]

from agent_analysis.config import Settings
from agent_analysis.embedding_runtime import openrouter_embedding_runtime
from agent_analysis.llm_gateway.budget import reserve_llm_budget
from agent_analysis.openrouter_embeddings import (
    OpenRouterEmbeddingClient,
    OpenRouterEmbeddingError,
    semantic_content_hash,
)
from agent_analysis.postgres_graph_schema import execute_postgres_graph_schema
from agent_analysis.provider_failure import provider_retry_at, safe_provider_error


@dataclass(frozen=True)
class SemanticEmbeddingEnqueueResult:
    candidates: int = 0
    enqueued: int = 0
    skipped: int = 0

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class SemanticEmbeddingProcessResult:
    claimed: int = 0
    embedded: int = 0
    failed: int = 0
    skipped: int = 0

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class SemanticEmbeddingStatusResult:
    available: bool
    rows: list[dict[str, Any]]
    totals: dict[str, int]
    notes: list[str]
    recent_errors: list[dict[str, Any]] | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _alpha_semantic_enqueue_query(schema: str, source: str) -> Any:
    if source == "social_evidence_event":
        return sql.SQL(
            """
            SELECT se.id, se.event_key, se.platform, se.native_id,
                   se.canonical_actor_key, se.source_account, se.source_url,
                   se.text_content, se.published_at, se.observed_at,
                   se.independence_key, se.confirmation_actor_key,
                   se.crosspost_cluster_id, se.evidence_class,
                   se.entities_json, se.context_json, se.updated_at
              FROM {}.social_evidence_event se
              LEFT JOIN {}.semantic_embedding_catalog sec
                ON sec.source_table='social_evidence_event'
               AND sec.source_pk=se.id::text
               AND sec.embedding_model=%s AND sec.embedding_dim=%s
               AND sec.embedding_input_type=%s
             WHERE se.text_content IS NOT NULL AND btrim(se.text_content) <> ''
               AND se.analysis_status NOT IN ('ignored','failed')
               AND se.evidence_class NOT IN ('already_seen','provider_duplicate')
               AND (%s::double precision IS NULL OR
                    se.observed_at >= now() - (%s::double precision * interval '1 hour'))
               AND (sec.source_pk IS NULL OR se.updated_at > sec.updated_at)
             ORDER BY se.observed_at, se.id
             LIMIT %s
            """
        ).format(sql.Identifier(schema), sql.Identifier(schema))
    if source == "alpha_thread_episode":
        return sql.SQL(
            """
            SELECT ep.episode_id, ep.story_id, ep.parent_episode_id,
                   ep.branch_key, ep.relation_type, ep.observed_at,
                   ep.previous_frame, ep.new_observation,
                   ep.changed_interpretation, ep.evidence_refs, ep.payload,
                   ep.created_at, ep.updated_at,
                   story.story_key, story.root_display_name, story.current_state
              FROM {}.alpha_thread_episode ep
              JOIN {}.alpha_story story ON story.story_id=ep.story_id
              LEFT JOIN {}.semantic_embedding_catalog sec
                ON sec.source_table='alpha_thread_episode'
               AND sec.source_pk=ep.episode_id
               AND sec.embedding_model=%s AND sec.embedding_dim=%s
               AND sec.embedding_input_type=%s
             WHERE (%s::double precision IS NULL OR
                    ep.created_at >= now() - (%s::double precision * interval '1 hour'))
               AND (sec.source_pk IS NULL OR ep.updated_at > sec.updated_at)
             ORDER BY ep.created_at, ep.episode_id
             LIMIT %s
            """
        ).format(sql.Identifier(schema), sql.Identifier(schema), sql.Identifier(schema))
    if source == "cognitive_semantic_annotation":
        return sql.SQL(
            """
            SELECT ann.annotation_id, ann.observation_ref,
                   ann.observation_disposition, ann.candidate_key,
                   ann.source_evidence_refs, ann.subject_refs,
                   ann.candidate_aliases, ann.observation_payload,
                   ann.annotation_payload, ann.classifier_version,
                   ann.ontology_version, ann.prompt_version,
                   ann.cutoff_at, ann.known_at, ann.created_at
              FROM {}.cognitive_semantic_annotation ann
              LEFT JOIN {}.semantic_embedding_catalog sec
                ON sec.source_table='cognitive_semantic_annotation'
               AND sec.source_pk=ann.annotation_id
               AND sec.embedding_model=%s AND sec.embedding_dim=%s
               AND sec.embedding_input_type=%s
             WHERE ann.observation_disposition NOT IN ('generic_chatter','invalid_extraction')
               AND (%s::double precision IS NULL OR
                    ann.known_at >= now() - (%s::double precision * interval '1 hour'))
               AND sec.source_pk IS NULL
             ORDER BY ann.known_at, ann.annotation_id
             LIMIT %s
            """
        ).format(sql.Identifier(schema), sql.Identifier(schema))
    raise ValueError(f"unsupported Alpha semantic source: {source}")


def enqueue_alpha_semantic_embeddings(
    settings: Settings,
    db_path: Path | str,
    *,
    source: str,
    limit: int = 100,
    max_source_age_hours: float | None = None,
) -> SemanticEmbeddingEnqueueResult:
    """Queue bounded social, Alpha, or cognitive-entity documents in the shared index."""

    _require_postgres()
    graph_url = settings.agent_analysis_postgres_url or str(db_path)
    schema = settings.agent_graph_postgres_schema
    runtime = openrouter_embedding_runtime(settings)
    model = runtime.model
    dim = runtime.dimensions
    input_type = runtime.document_input_type
    now = datetime.now(UTC)
    safe_limit = max(1, min(int(limit), 1_000))
    with psycopg.connect(graph_url, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            execute_postgres_graph_schema(cur, schema)
            capacity_retry = cur.execute(
                _embedding_capacity_gate_query(schema),
                (
                    runtime.model,
                    runtime.dimensions,
                    runtime.document_input_type,
                    now,
                ),
            ).fetchone()
            if capacity_retry and capacity_retry.get("retry_at"):
                return SemanticEmbeddingEnqueueResult(candidates=0, enqueued=0, skipped=0)
            rows = cur.execute(
                _alpha_semantic_enqueue_query(schema, source),
                (model, dim, input_type, max_source_age_hours, max_source_age_hours, safe_limit),
            ).fetchall()
            candidates = len(rows)
            enqueued = 0
            skipped = 0
            for raw_row in rows:
                row = dict(raw_row)
                if source == "social_evidence_event":
                    content = _social_evidence_content(row)
                elif source == "alpha_thread_episode":
                    content = _alpha_thread_episode_content(row)
                else:
                    content = _cognitive_semantic_annotation_content(row)
                if not content:
                    skipped += 1
                    continue
                source_pk = str(
                    row["id"]
                    if source == "social_evidence_event"
                    else row["episode_id"]
                    if source == "alpha_thread_episode"
                    else row["annotation_id"]
                )
                if source == "social_evidence_event":
                    published_at = row["published_at"]
                    observed_at = row["observed_at"]
                    source_ref = {
                        "event_key": row["event_key"],
                        "platform": row["platform"],
                        "native_id": row["native_id"],
                        "source_url": row["source_url"],
                    }
                    metadata = {
                        "actor_key": row["canonical_actor_key"],
                        "source_account": row["source_account"],
                        "independence_key": row["independence_key"],
                        "confirmation_actor_key": row["confirmation_actor_key"],
                        "crosspost_cluster_id": row["crosspost_cluster_id"],
                        "evidence_class": row["evidence_class"],
                        "entities": _json_dict(row["entities_json"]),
                        "context": _json_dict(row["context_json"]),
                    }
                    lineage = {
                        "origin_authority": "source_observation",
                        "root_source_ids": [f"{row['platform']}:{row['native_id']}"],
                        "root_source_hash": hashlib.sha256(
                            f"{row['platform']}:{row['native_id']}".encode()
                        ).hexdigest(),
                        "parent_memory_ids": [],
                        "lineage_depth": 0,
                        "source_window_ids": [],
                        "approval_status": "unreviewed",
                        "content_role": "evidence",
                    }
                elif source == "alpha_thread_episode":
                    published_at = row["observed_at"]
                    observed_at = max(row["observed_at"], row["created_at"])
                    source_ref = {
                        "episode_id": row["episode_id"],
                        "story_id": row["story_id"],
                        "story_key": row["story_key"],
                        "parent_episode_id": row["parent_episode_id"],
                    }
                    metadata = {
                        "story_id": row["story_id"],
                        "story_key": row["story_key"],
                        "root_display_name": row["root_display_name"],
                        "current_state": row["current_state"],
                        "branch_key": row["branch_key"],
                        "relation_type": row["relation_type"],
                    }
                    root_ids = [str(item) for item in _json_list(row["evidence_refs"])]
                    lineage = {
                        "origin_authority": "deterministic_projection",
                        "root_source_ids": root_ids,
                        "root_source_hash": hashlib.sha256("\n".join(sorted(root_ids)).encode()).hexdigest()
                        if root_ids
                        else None,
                        "parent_memory_ids": [row["parent_episode_id"]] if row["parent_episode_id"] else [],
                        "lineage_depth": 1,
                        "source_window_ids": [],
                        "approval_status": "unreviewed",
                        "content_role": "hypothesis_episode",
                    }
                else:
                    published_at = row["cutoff_at"]
                    observed_at = row["known_at"]
                    source_refs = [str(item) for item in _json_list(row["source_evidence_refs"])]
                    source_ref = {
                        "annotation_id": row["annotation_id"],
                        "observation_ref": row["observation_ref"],
                        "candidate_key": row["candidate_key"],
                    }
                    metadata = {
                        "disposition": row["observation_disposition"],
                        "candidate_key": row["candidate_key"],
                        "aliases": _json_list(row["candidate_aliases"])[:8],
                        "subject_refs": _json_list(row["subject_refs"])[:8],
                        "classifier_version": row["classifier_version"],
                        "ontology_version": row["ontology_version"],
                        "prompt_version": row["prompt_version"],
                        "identity_authority": False,
                    }
                    lineage = {
                        "origin_authority": "llm_derived_extraction",
                        "root_source_ids": source_refs[:8],
                        "root_source_hash": hashlib.sha256(
                            "\n".join(sorted(source_refs)).encode()
                        ).hexdigest()
                        if source_refs
                        else None,
                        "parent_memory_ids": [],
                        "lineage_depth": 1,
                        "source_window_ids": [],
                        "approval_status": "unreviewed",
                        "content_role": "entity_candidate_similarity",
                    }
                content_hash = semantic_content_hash(content)
                cur.execute(
                    sql.SQL(
                        """
                        INSERT INTO {}.semantic_embedding_catalog (
                            source_table, source_pk, embedding_model, embedding_dim,
                            embedding_input_type, modality, content_hash, content_text,
                            source_ref, status, normalized, source_published_at,
                            source_observed_at, created_at, updated_at, metadata
                        ) VALUES (
                            %s,%s,%s,%s,%s,'text',%s,%s,%s::jsonb,'pending',true,
                            %s,%s,%s,%s,%s::jsonb
                        )
                        ON CONFLICT (source_table, source_pk, embedding_model, embedding_dim, embedding_input_type)
                        DO UPDATE SET
                            content_hash=EXCLUDED.content_hash,
                            content_text=EXCLUDED.content_text,
                            source_ref=EXCLUDED.source_ref,
                            source_published_at=EXCLUDED.source_published_at,
                            source_observed_at=EXCLUDED.source_observed_at,
                            metadata=EXCLUDED.metadata,
                            status=CASE WHEN {}.semantic_embedding_catalog.content_hash <> EXCLUDED.content_hash
                                        THEN 'pending' ELSE {}.semantic_embedding_catalog.status END,
                            error_text=NULL, locked_by=NULL, locked_until=NULL,
                            updated_at=EXCLUDED.updated_at
                        """
                    ).format(sql.Identifier(schema), sql.Identifier(schema), sql.Identifier(schema)),
                    (
                        source,
                        source_pk,
                        model,
                        dim,
                        input_type,
                        content_hash,
                        content,
                        json.dumps(source_ref, ensure_ascii=False),
                        published_at,
                        observed_at,
                        now,
                        now,
                        json.dumps(metadata, ensure_ascii=False, default=str),
                    ),
                )
                _update_catalog_lineage(
                    cur,
                    schema=schema,
                    source_table=source,
                    source_pk=source_pk,
                    model=model,
                    dim=dim,
                    input_type=input_type,
                    lineage=lineage,
                )
                enqueued += 1
        conn.commit()
    return SemanticEmbeddingEnqueueResult(candidates=candidates, enqueued=enqueued, skipped=skipped)


def enqueue_tweet_media_meaning_embeddings(
    settings: Settings,
    db_path: Path | str,
    *,
    limit: int = 100,
) -> SemanticEmbeddingEnqueueResult:
    """Queue embeddings for vision-derived multimodal tweet meaning."""
    _require_postgres()
    graph_url = settings.agent_analysis_postgres_url or str(db_path)
    schema = settings.agent_graph_postgres_schema
    runtime = openrouter_embedding_runtime(settings)
    model = runtime.model
    dim = runtime.dimensions
    input_type = runtime.document_input_type
    now = datetime.now(UTC)

    with psycopg.connect(graph_url, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            execute_postgres_graph_schema(cur, schema)
            columns = _table_columns(cur, "tweet_media_analysis")
            if not {"id", "media_id"}.issubset(columns):
                return SemanticEmbeddingEnqueueResult()
            actual_expr = "a.actual_meaning" if "actual_meaning" in columns else "NULL::text AS actual_meaning"
            summary_expr = "a.summary" if "summary" in columns else "NULL::text AS summary"
            ocr_expr = "a.ocr_text" if "ocr_text" in columns else "NULL::text AS ocr_text"
            sentiment_expr = "a.sentiment" if "sentiment" in columns else "NULL::text AS sentiment"
            irony_expr = "a.irony_detected" if "irony_detected" in columns else "NULL::boolean AS irony_detected"
            extracts_expr = (
                "a.structured_extracts" if "structured_extracts" in columns else "'{}'::jsonb AS structured_extracts"
            )
            error_filter = "a.error_message IS NULL" if "error_message" in columns else "TRUE"
            content_parts = [
                f"NULLIF(a.{column_name}, '')"
                for column_name in ("actual_meaning", "summary", "ocr_text")
                if column_name in columns
            ]
            if not content_parts:
                return SemanticEmbeddingEnqueueResult()
            content_filter = f"COALESCE({', '.join(content_parts)}) IS NOT NULL"
            rows = cur.execute(
                f"""
                SELECT a.id, a.media_id, {actual_expr}, {summary_expr}, {ocr_expr},
                       {sentiment_expr}, {irony_expr}, {extracts_expr},
                       m.tweet_id, m.remote_url, m.sha256, t.handle, t.text, t.created_at
                FROM tweet_media_analysis a
                JOIN tweet_media m ON m.id = a.media_id
                JOIN tweet t ON t.id = m.tweet_id
                WHERE {error_filter}
                  AND {content_filter}
                ORDER BY a.id DESC
                LIMIT %s
                """,
                (limit,),
            ).fetchall()

            candidates = len(rows)
            enqueued = 0
            skipped = 0
            for row in rows:
                content = _media_meaning_content(row)
                if not content:
                    skipped += 1
                    continue
                content_hash = semantic_content_hash(content)
                source_pk = str(row["id"])
                source_ref = {
                    "tweet_id": row["tweet_id"],
                    "media_id": row["media_id"],
                    "remote_url": row["remote_url"],
                    "tweet_created_at": row["created_at"],
                }
                metadata = _media_meaning_metadata(row)
                cur.execute(
                    sql.SQL(
                        """
                        INSERT INTO {}.semantic_embedding_catalog (
                            source_table, source_pk, embedding_model, embedding_dim,
                            embedding_input_type, modality, content_hash, content_text,
                            source_ref, status, normalized, created_at, updated_at, metadata
                        ) VALUES (
                            %s,%s,%s,%s,%s,%s,%s,%s,%s::jsonb,'pending',true,%s,%s,%s::jsonb
                        )
                        ON CONFLICT (source_table, source_pk, embedding_model, embedding_dim, embedding_input_type)
                        DO UPDATE SET
                            content_hash = EXCLUDED.content_hash,
                            content_text = EXCLUDED.content_text,
                            source_ref = EXCLUDED.source_ref,
                            modality = EXCLUDED.modality,
                            metadata = EXCLUDED.metadata,
                            status = CASE
                                WHEN {}.semantic_embedding_catalog.content_hash <> EXCLUDED.content_hash
                                    THEN 'pending'
                                ELSE {}.semantic_embedding_catalog.status
                            END,
                            error_text = NULL,
                            locked_by = NULL,
                            locked_until = NULL,
                            updated_at = EXCLUDED.updated_at
                        """
                    ).format(sql.Identifier(schema), sql.Identifier(schema), sql.Identifier(schema)),
                    (
                        "tweet_media_analysis",
                        source_pk,
                        model,
                        dim,
                        input_type,
                        "multimodal",
                        content_hash,
                        content,
                        json.dumps(source_ref, ensure_ascii=False),
                        now,
                        now,
                        json.dumps(metadata, ensure_ascii=False),
                    ),
                )
                _update_catalog_lineage(
                    cur,
                    schema=schema,
                    source_table="tweet_media_analysis",
                    source_pk=source_pk,
                    model=model,
                    dim=dim,
                    input_type=input_type,
                    lineage=_semantic_lineage_for_source(cur, "tweet_media_analysis", dict(row)),
                )
                enqueued += 1
        conn.commit()
    return SemanticEmbeddingEnqueueResult(candidates=candidates, enqueued=enqueued, skipped=skipped)


def get_semantic_embedding_status(
    settings: Settings,
    db_path: Path | str,
    *,
    source_table: str | None = None,
) -> SemanticEmbeddingStatusResult:
    """Read semantic embedding queue status without mutating schema."""
    _require_postgres()
    graph_url = settings.agent_analysis_postgres_url or str(db_path)
    schema = settings.agent_graph_postgres_schema
    with psycopg.connect(graph_url, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            table_exists = cur.execute(
                "SELECT to_regclass(%s) AS relation_name",
                (f"{schema}.semantic_embedding_catalog",),
            ).fetchone()
            if isinstance(table_exists, dict):
                relation_name = table_exists.get("relation_name")
            elif table_exists:
                relation_name = table_exists[0]
            else:
                relation_name = None
            if not relation_name:
                return SemanticEmbeddingStatusResult(
                    available=False,
                    rows=[],
                    totals={},
                    notes=[f"{schema}.semantic_embedding_catalog is unavailable; run graph schema migrations first"],
                )
            rows = cur.execute(
                sql.SQL(
                    """
                    SELECT source_table, status, embedding_model, embedding_dim,
                           embedding_input_type, COUNT(*) AS row_count,
                           MIN(updated_at) AS oldest_updated_at,
                           MAX(updated_at) AS newest_updated_at
                    FROM {}.semantic_embedding_catalog
                    WHERE (%s::text IS NULL OR source_table = %s::text)
                    GROUP BY source_table, status, embedding_model, embedding_dim, embedding_input_type
                    ORDER BY source_table, status, embedding_model, embedding_dim, embedding_input_type
                    """
                ).format(sql.Identifier(schema)),
                (source_table, source_table),
            ).fetchall()
            recent_errors = cur.execute(
                sql.SQL(
                    """
                    SELECT source_table, source_pk, embedding_model, embedding_dim,
                           embedding_input_type, attempt_count, error_text,
                           updated_at
                    FROM {}.semantic_embedding_catalog
                    WHERE status = 'failed'
                      AND error_text IS NOT NULL
                      AND (%s::text IS NULL OR source_table = %s::text)
                    ORDER BY updated_at DESC
                    LIMIT 5
                    """
                ).format(sql.Identifier(schema)),
                (source_table, source_table),
            ).fetchall()
    status_rows = [_status_row(row) for row in rows]
    totals: dict[str, int] = {}
    for row in status_rows:
        totals[row["status"]] = totals.get(row["status"], 0) + int(row["row_count"])
    return SemanticEmbeddingStatusResult(
        available=True,
        rows=status_rows,
        totals=totals,
        notes=[],
        recent_errors=[_recent_error_row(row) for row in recent_errors],
    )


def _memory_episode_enqueue_query(schema: str) -> sql.Composed:
    return sql.SQL(
        """
        SELECT me.id, me.episode_key, me.episode_type, me.subject_entity_id,
               me.window_start, me.window_end, me.summary, me.confidence,
               me.source_job_id, me.source_event_id, me.payload, me.updated_at
        FROM {}.memory_episode AS me
        LEFT JOIN {}.semantic_embedding_catalog AS sec
          ON sec.source_table = 'memory_episode'
         AND sec.source_pk = me.id::text
         AND sec.embedding_model = %s
         AND sec.embedding_dim = %s
         AND sec.embedding_input_type = %s
        WHERE me.status = 'active'
          AND me.summary IS NOT NULL
          AND btrim(me.summary) <> ''
          AND (%s::text IS NULL OR me.episode_type = %s::text)
          AND (
              %s::double precision IS NULL
              OR me.updated_at >= now() - (%s::double precision * interval '1 hour')
          )
          AND (sec.source_pk IS NULL OR me.updated_at > sec.updated_at)
        ORDER BY me.updated_at DESC
        LIMIT %s
        """
    ).format(sql.Identifier(schema), sql.Identifier(schema))


def enqueue_memory_episode_embeddings(
    settings: Settings,
    db_path: Path | str,
    *,
    limit: int = 100,
    episode_type: str | None = None,
    max_source_age_hours: float | None = None,
) -> SemanticEmbeddingEnqueueResult:
    """Queue embeddings for approved/stable episodic memory summaries."""
    _require_postgres()
    graph_url = settings.agent_analysis_postgres_url or str(db_path)
    schema = settings.agent_graph_postgres_schema
    runtime = openrouter_embedding_runtime(settings)
    model = runtime.model
    dim = runtime.dimensions
    input_type = runtime.document_input_type
    now = datetime.now(UTC)
    safe_limit = max(1, min(int(limit), 1_000))

    with psycopg.connect(graph_url, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            execute_postgres_graph_schema(cur, schema)
            rows = cur.execute(
                _memory_episode_enqueue_query(schema),
                (
                    model,
                    dim,
                    input_type,
                    episode_type,
                    episode_type,
                    max_source_age_hours,
                    max_source_age_hours,
                    safe_limit,
                ),
            ).fetchall()

            candidates = len(rows)
            enqueued = 0
            skipped = 0
            for row in rows:
                content = _memory_episode_content(row)
                if not content:
                    skipped += 1
                    continue
                content_hash = semantic_content_hash(content)
                source_ref = {
                    "episode_key": row["episode_key"],
                    "episode_type": row["episode_type"],
                    "subject_entity_id": row["subject_entity_id"],
                    "window_start": row["window_start"].isoformat() if row.get("window_start") else None,
                    "window_end": row["window_end"].isoformat() if row.get("window_end") else None,
                    "source_job_id": row["source_job_id"],
                    "source_event_id": row["source_event_id"],
                }
                metadata = {
                    "modality": "text",
                    "source": "memory_episode.summary",
                    "episode_key": row["episode_key"],
                    "episode_type": row["episode_type"],
                    "confidence": float(row["confidence"] or 0.0),
                    "payload": _json_dict(row["payload"]),
                }
                cur.execute(
                    sql.SQL(
                        """
                        INSERT INTO {}.semantic_embedding_catalog (
                            source_table, source_pk, embedding_model, embedding_dim,
                            embedding_input_type, modality, content_hash, content_text,
                            source_ref, status, normalized, created_at, updated_at, metadata
                        ) VALUES (
                            %s,%s,%s,%s,%s,%s,%s,%s,%s::jsonb,'pending',true,%s,%s,%s::jsonb
                        )
                        ON CONFLICT (source_table, source_pk, embedding_model, embedding_dim, embedding_input_type)
                        DO UPDATE SET
                            content_hash = EXCLUDED.content_hash,
                            content_text = EXCLUDED.content_text,
                            source_ref = EXCLUDED.source_ref,
                            modality = EXCLUDED.modality,
                            metadata = EXCLUDED.metadata,
                            status = CASE
                                WHEN {}.semantic_embedding_catalog.content_hash <> EXCLUDED.content_hash
                                    THEN 'pending'
                                ELSE {}.semantic_embedding_catalog.status
                            END,
                            error_text = NULL,
                            locked_by = NULL,
                            locked_until = NULL,
                            updated_at = EXCLUDED.updated_at
                        """
                    ).format(sql.Identifier(schema), sql.Identifier(schema), sql.Identifier(schema)),
                    (
                        "memory_episode",
                        str(row["id"]),
                        model,
                        dim,
                        input_type,
                        "text",
                        content_hash,
                        content,
                        json.dumps(source_ref, ensure_ascii=False),
                        now,
                        now,
                        json.dumps(metadata, ensure_ascii=False),
                    ),
                )
                _update_catalog_lineage(
                    cur,
                    schema=schema,
                    source_table="memory_episode",
                    source_pk=str(row["id"]),
                    model=model,
                    dim=dim,
                    input_type=input_type,
                    lineage=_semantic_lineage_for_source(cur, "memory_episode", dict(row)),
                )
                enqueued += 1
        conn.commit()
    return SemanticEmbeddingEnqueueResult(candidates=candidates, enqueued=enqueued, skipped=skipped)


def enqueue_handle_dossier_embeddings(
    settings: Settings,
    db_path: Path | str,
    *,
    limit: int = 100,
) -> SemanticEmbeddingEnqueueResult:
    """Queue embeddings for approved handle dossier summaries."""
    _require_postgres()
    graph_url = settings.agent_analysis_postgres_url or str(db_path)
    schema = settings.agent_graph_postgres_schema
    runtime = openrouter_embedding_runtime(settings)
    model = runtime.model
    dim = runtime.dimensions
    input_type = runtime.document_input_type
    now = datetime.now(UTC)
    safe_limit = max(1, min(int(limit), 1_000))

    with psycopg.connect(graph_url, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            execute_postgres_graph_schema(cur, schema)
            rows = cur.execute(
                sql.SQL(
                    """
                    SELECT handle, entity_id, role, ecosystem, employer_handle,
                           beats, founder_of_tickers, partnered_with, known_beefs,
                           affiliations, risk_flags,
                           summary, confidence, updated_at
                    FROM {}.handle_dossier
                    WHERE summary IS NOT NULL
                      AND btrim(summary) <> ''
                    ORDER BY updated_at DESC
                    LIMIT %s
                    """
                ).format(sql.Identifier(schema)),
                (safe_limit,),
            ).fetchall()

            candidates = len(rows)
            enqueued = 0
            skipped = 0
            for row in rows:
                content = _handle_dossier_content(row)
                if not content:
                    skipped += 1
                    continue
                content_hash = semantic_content_hash(content)
                source_ref = {
                    "handle": row["handle"],
                    "entity_id": row["entity_id"],
                    "updated_at": row["updated_at"].isoformat() if row.get("updated_at") else None,
                }
                metadata = {
                    "modality": "text",
                    "source": "handle_dossier.summary",
                    "handle": row["handle"],
                    "role": row["role"],
                    "ecosystem": row["ecosystem"],
                    "employer_handle": row["employer_handle"],
                    "beats": list(row["beats"] or []),
                    "founder_of_tickers": list(row["founder_of_tickers"] or []),
                    "partnered_with": list(row["partnered_with"] or []),
                    "known_beefs": list(row["known_beefs"] or []),
                    "affiliations": list(row["affiliations"] or []),
                    "risk_flags": list(row["risk_flags"] or []),
                    "confidence": float(row["confidence"] or 0.0),
                }
                cur.execute(
                    sql.SQL(
                        """
                        INSERT INTO {}.semantic_embedding_catalog (
                            source_table, source_pk, embedding_model, embedding_dim,
                            embedding_input_type, modality, content_hash, content_text,
                            source_ref, status, normalized, created_at, updated_at, metadata
                        ) VALUES (
                            %s,%s,%s,%s,%s,%s,%s,%s,%s::jsonb,'pending',true,%s,%s,%s::jsonb
                        )
                        ON CONFLICT (source_table, source_pk, embedding_model, embedding_dim, embedding_input_type)
                        DO UPDATE SET
                            content_hash = EXCLUDED.content_hash,
                            content_text = EXCLUDED.content_text,
                            source_ref = EXCLUDED.source_ref,
                            modality = EXCLUDED.modality,
                            metadata = EXCLUDED.metadata,
                            status = CASE
                                WHEN {}.semantic_embedding_catalog.content_hash <> EXCLUDED.content_hash
                                    THEN 'pending'
                                ELSE {}.semantic_embedding_catalog.status
                            END,
                            error_text = NULL,
                            locked_by = NULL,
                            locked_until = NULL,
                            updated_at = EXCLUDED.updated_at
                        """
                    ).format(sql.Identifier(schema), sql.Identifier(schema), sql.Identifier(schema)),
                    (
                        "handle_dossier",
                        str(row["handle"]),
                        model,
                        dim,
                        input_type,
                        "text",
                        content_hash,
                        content,
                        json.dumps(source_ref, ensure_ascii=False),
                        now,
                        now,
                        json.dumps(metadata, ensure_ascii=False),
                    ),
                )
                _update_catalog_lineage(
                    cur,
                    schema=schema,
                    source_table="handle_dossier",
                    source_pk=str(row["handle"]),
                    model=model,
                    dim=dim,
                    input_type=input_type,
                    lineage=_semantic_lineage_for_source(cur, "handle_dossier", dict(row)),
                )
                enqueued += 1
        conn.commit()
    return SemanticEmbeddingEnqueueResult(candidates=candidates, enqueued=enqueued, skipped=skipped)


def _llm_finding_enqueue_query(schema: str) -> sql.Composed:
    return sql.SQL(
        """
        SELECT lf.id, lf.polling_window_id, lf.source_manifest_id, lf.parent_finding_id,
               lf.pass_role, lf.model, lf.prompt_version, lf.parse_ok, lf.output_json,
               lf.raw_content, lf.created_at
        FROM llm_finding AS lf
        LEFT JOIN {}.semantic_embedding_catalog AS sec
          ON sec.source_table = 'llm_finding'
         AND sec.source_pk = lf.id::text
         AND sec.embedding_model = %s
         AND sec.embedding_dim = %s
         AND sec.embedding_input_type = %s
        WHERE lf.parse_ok = 1
          AND COALESCE(NULLIF(lf.output_json, ''), NULLIF(lf.raw_content, '')) IS NOT NULL
          AND (%s::text IS NULL OR lf.pass_role = %s::text)
          AND (
              %s::double precision IS NULL
              OR lf.created_at::timestamptz >= now() - (%s::double precision * interval '1 hour')
          )
          AND sec.source_pk IS NULL
        ORDER BY lf.created_at::timestamptz DESC
        LIMIT %s
        """
    ).format(sql.Identifier(schema))


def enqueue_llm_finding_embeddings(
    settings: Settings,
    db_path: Path | str,
    *,
    limit: int = 100,
    pass_role: str | None = None,
    max_source_age_hours: float | None = None,
) -> SemanticEmbeddingEnqueueResult:
    """Queue embeddings for parsed LLM finding outputs."""
    _require_postgres()
    graph_url = settings.agent_analysis_postgres_url or str(db_path)
    schema = settings.agent_graph_postgres_schema
    runtime = openrouter_embedding_runtime(settings)
    model = runtime.model
    dim = runtime.dimensions
    input_type = runtime.document_input_type
    now = datetime.now(UTC)
    safe_limit = max(1, min(int(limit), 1_000))

    with psycopg.connect(graph_url, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            execute_postgres_graph_schema(cur, schema)
            rows = cur.execute(
                _llm_finding_enqueue_query(schema),
                (
                    model,
                    dim,
                    input_type,
                    pass_role,
                    pass_role,
                    max_source_age_hours,
                    max_source_age_hours,
                    safe_limit,
                ),
            ).fetchall()

            candidates = len(rows)
            enqueued = 0
            skipped = 0
            for row in rows:
                content = _llm_finding_content(row)
                if not content:
                    skipped += 1
                    continue
                content_hash = semantic_content_hash(content)
                source_ref = {
                    "llm_finding_id": row["id"],
                    "polling_window_id": row["polling_window_id"],
                    "source_manifest_id": row["source_manifest_id"],
                    "parent_finding_id": row["parent_finding_id"],
                    "created_at": row["created_at"],
                }
                metadata = {
                    "modality": "text",
                    "source": "llm_finding.output_json",
                    "pass_role": row["pass_role"],
                    "finding_model": row["model"],
                    "prompt_version": row["prompt_version"],
                    "parse_ok": bool(row["parse_ok"]),
                }
                cur.execute(
                    sql.SQL(
                        """
                        INSERT INTO {}.semantic_embedding_catalog (
                            source_table, source_pk, embedding_model, embedding_dim,
                            embedding_input_type, modality, content_hash, content_text,
                            source_ref, status, normalized, created_at, updated_at, metadata
                        ) VALUES (
                            %s,%s,%s,%s,%s,%s,%s,%s,%s::jsonb,'pending',true,%s,%s,%s::jsonb
                        )
                        ON CONFLICT (source_table, source_pk, embedding_model, embedding_dim, embedding_input_type)
                        DO UPDATE SET
                            content_hash = EXCLUDED.content_hash,
                            content_text = EXCLUDED.content_text,
                            source_ref = EXCLUDED.source_ref,
                            modality = EXCLUDED.modality,
                            metadata = EXCLUDED.metadata,
                            status = CASE
                                WHEN {}.semantic_embedding_catalog.content_hash <> EXCLUDED.content_hash
                                    THEN 'pending'
                                ELSE {}.semantic_embedding_catalog.status
                            END,
                            error_text = NULL,
                            locked_by = NULL,
                            locked_until = NULL,
                            updated_at = EXCLUDED.updated_at
                        """
                    ).format(sql.Identifier(schema), sql.Identifier(schema), sql.Identifier(schema)),
                    (
                        "llm_finding",
                        str(row["id"]),
                        model,
                        dim,
                        input_type,
                        "text",
                        content_hash,
                        content,
                        json.dumps(source_ref, ensure_ascii=False),
                        now,
                        now,
                        json.dumps(metadata, ensure_ascii=False),
                    ),
                )
                _update_catalog_lineage(
                    cur,
                    schema=schema,
                    source_table="llm_finding",
                    source_pk=str(row["id"]),
                    model=model,
                    dim=dim,
                    input_type=input_type,
                    lineage=_semantic_lineage_for_source(cur, "llm_finding", dict(row)),
                )
                enqueued += 1
        conn.commit()
    return SemanticEmbeddingEnqueueResult(candidates=candidates, enqueued=enqueued, skipped=skipped)


def process_semantic_embedding_jobs(
    settings: Settings,
    db_path: Path | str,
    *,
    limit: int = 20,
    worker_id: str = "semantic-embedding-worker",
    dry_run: bool = False,
    max_created_age_hours: float | None = None,
) -> SemanticEmbeddingProcessResult:
    return asyncio.run(
        _process_semantic_embedding_jobs(
            settings,
            db_path,
            limit=limit,
            worker_id=worker_id,
            dry_run=dry_run,
            max_created_age_hours=max_created_age_hours,
        )
    )


async def _process_semantic_embedding_jobs(
    settings: Settings,
    db_path: Path | str,
    *,
    limit: int,
    worker_id: str,
    dry_run: bool,
    max_created_age_hours: float | None,
) -> SemanticEmbeddingProcessResult:
    _require_postgres()
    graph_url = settings.agent_analysis_postgres_url or str(db_path)
    schema = settings.agent_graph_postgres_schema
    rows = _claim_embedding_jobs(
        settings,
        graph_url,
        schema,
        limit=limit,
        worker_id=worker_id,
        dry_run=dry_run,
        max_created_age_hours=max_created_age_hours,
    )
    if dry_run or not rows:
        return SemanticEmbeddingProcessResult(claimed=len(rows), skipped=len(rows) if dry_run else 0)
    runtime = openrouter_embedding_runtime(settings)
    if not runtime.api_key:
        _mark_claims_failed(graph_url, schema, rows, error_text=f"{runtime.key_env} missing")
        return SemanticEmbeddingProcessResult(claimed=len(rows), failed=len(rows))

    client = OpenRouterEmbeddingClient(
        api_key=runtime.api_key,
        base_url=runtime.base_url,
        auth_scheme=runtime.auth_scheme,
        timeout_seconds=runtime.timeout_seconds,
    )
    embedded = 0
    failed = 0
    # Cap concurrency so we never trip OpenRouter per-key rate limits. Start
    # conservative at 5; operator can ramp via OPENROUTER_EMBEDDING_CONCURRENCY
    # if Langfuse shows no 429s. Errors are isolated per-row so one bad text
    # never poisons the rest of the batch.
    concurrency = runtime.concurrency
    semaphore = asyncio.Semaphore(concurrency)

    async def _embed_one(row: dict[str, Any]) -> tuple[dict[str, Any], Any]:
        async with semaphore:
            budget = reserve_llm_budget(
                settings,
                task="semantic_embedding",
                estimated_input_tokens=max(1, len(str(row["content_text"])) // 4),
                # The embedding catalogue has no accepted price entry yet.
                # Its strict request cap still prevents an unbounded paid lane;
                # cost remains provider-observed rather than invented here.
                estimated_cost_usd=0.0,
            )
            if not budget.allowed:
                suffix = f":scope={budget.scope}" if budget.scope else ""
                return row, ValueError(
                    f"{budget.reason or 'llm_gateway_daily_budget_unavailable'}{suffix}"
                )
            try:
                result = await client.embed_text(
                    model=row["embedding_model"],
                    text=row["content_text"],
                    dimensions=int(row["embedding_dim"]),
                    input_type=row["embedding_input_type"],
                )
                return row, result
            except (OpenRouterEmbeddingError, ValueError) as exc:
                return row, exc

    try:
        outcomes = await asyncio.gather(*(_embed_one(row) for row in rows))
        for row, outcome in outcomes:
            if isinstance(outcome, BaseException):
                _mark_claims_failed(graph_url, schema, [row], error_text=str(outcome))
                failed += 1
            else:
                try:
                    _write_embedding_result(graph_url, schema, row, outcome.embedding, outcome.normalized)
                    embedded += 1
                except Exception as exc:  # noqa: BLE001 - keep other claimed rows moving
                    _mark_claims_failed(
                        graph_url,
                        schema,
                        [row],
                        error_text=str(exc),
                        provider_failure=False,
                    )
                    failed += 1
    finally:
        await client.aclose()
    return SemanticEmbeddingProcessResult(claimed=len(rows), embedded=embedded, failed=failed)


def _claim_embedding_jobs(
    settings: Settings,
    graph_url: str,
    schema: str,
    *,
    limit: int,
    worker_id: str,
    dry_run: bool,
    max_created_age_hours: float | None = None,
) -> list[dict[str, Any]]:
    now = datetime.now(UTC)
    lease_until = now + timedelta(seconds=settings.agent_dispatcher_lease_seconds)
    runtime = openrouter_embedding_runtime(settings)
    with psycopg.connect(graph_url, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            execute_postgres_graph_schema(cur, schema)
            rows = cur.execute(
                sql.SQL(
                    """
                    SELECT source_table, source_pk, embedding_model, embedding_dim,
                           embedding_input_type, content_hash, content_text,
                           metadata, attempt_count
                    FROM {}.semantic_embedding_catalog
                    WHERE status IN ('pending', 'stale', 'failed')
                      AND embedding_model = %s
                      AND embedding_dim = %s
                      AND embedding_input_type = %s
                      AND (
                          %s::double precision IS NULL
                          OR created_at >= now() - (%s::double precision * interval '1 hour')
                      )
                      AND (locked_until IS NULL OR locked_until <= %s)
                    ORDER BY {}, updated_at ASC
                    LIMIT %s
                    FOR UPDATE SKIP LOCKED
                    """
                ).format(sql.Identifier(schema), _embedding_claim_order_sql()),
                (
                    runtime.model,
                    runtime.dimensions,
                    runtime.document_input_type,
                    max_created_age_hours,
                    max_created_age_hours,
                    now,
                    limit,
                ),
            ).fetchall()
            rows = [dict(row) for row in rows]
            if not dry_run:
                for row in rows:
                    cur.execute(
                        sql.SQL(
                            """
                            UPDATE {}.semantic_embedding_catalog
                            SET locked_by = %s,
                                locked_until = %s,
                                attempt_count = attempt_count + 1,
                                last_attempt_at = %s,
                                updated_at = %s
                            WHERE source_table = %s
                              AND source_pk = %s
                              AND embedding_model = %s
                              AND embedding_dim = %s
                              AND embedding_input_type = %s
                            """
                        ).format(sql.Identifier(schema)),
                        (
                            worker_id,
                            lease_until,
                            now,
                            now,
                            row["source_table"],
                            row["source_pk"],
                            row["embedding_model"],
                            row["embedding_dim"],
                            row["embedding_input_type"],
                        ),
                    )
        if dry_run:
            conn.rollback()
        else:
            conn.commit()
    return rows


def _embedding_capacity_gate_query(schema: str) -> sql.Composed:
    """Stop all new claims for one embedding lane after a daily-limit signal."""

    return sql.SQL(
        """SELECT MIN(locked_until) AS retry_at
             FROM {}.semantic_embedding_catalog
            WHERE status='failed'
              AND error_text='provider_daily_limit_exceeded'
              AND embedding_model=%s
              AND embedding_dim=%s
              AND embedding_input_type=%s
              AND locked_until > %s"""
    ).format(sql.Identifier(schema))


def _embedding_claim_order_sql() -> Any:
    """Keep fresh Alpha evidence ahead of the shared recovery backlog.

    The semantic worker enqueues a bounded set of social atoms and living
    thread episodes immediately before claiming work. Durable episodes are
    rarer and close an already-started cognitive loop, so they precede the
    continuously arriving social atoms. A pure FIFO claim, or social-first
    priority, lets the social backlog occupy every bounded slot indefinitely
    and leaves exact episodes pending. All other sources, including semantic
    entity candidates, retain their shared FIFO order after the two Alpha
    inputs so a new shadow source cannot starve established memory work.
    """

    return sql.SQL(
        """
        CASE source_table
            WHEN 'alpha_thread_episode' THEN 0
            WHEN 'social_evidence_event' THEN 1
            ELSE 2
        END
        """
    )


def _write_embedding_result(
    graph_url: str,
    schema: str,
    row: dict[str, Any],
    embedding: list[float],
    normalized: bool,
) -> None:
    now = datetime.now(UTC)
    table = "semantic_embedding_768" if int(row["embedding_dim"]) == 768 else "semantic_embedding"
    vector_text = "[" + ",".join(str(value) for value in embedding) + "]"
    with psycopg.connect(graph_url) as conn:
        with conn.cursor() as cur:
            cur.execute(
                sql.SQL("SELECT to_regclass(%s)"),
                (f"{schema}.{table}",),
            )
            if cur.fetchone()[0] is None:
                cur.execute(
                    sql.SQL(
                        """
                        UPDATE {}.semantic_embedding_catalog
                        SET status = 'skipped',
                            error_text = %s,
                            locked_by = NULL,
                            locked_until = NULL,
                            updated_at = %s
                        WHERE source_table = %s
                          AND source_pk = %s
                          AND embedding_model = %s
                          AND embedding_dim = %s
                          AND embedding_input_type = %s
                        """
                    ).format(sql.Identifier(schema)),
                    (
                        "pgvector table is unavailable",
                        now,
                        row["source_table"],
                        row["source_pk"],
                        row["embedding_model"],
                        row["embedding_dim"],
                        row["embedding_input_type"],
                    ),
                )
                conn.commit()
                return
            cur.execute(
                sql.SQL(
                    """
                    INSERT INTO {}.{} (
                        source_table, source_pk, embedding_model, embedding_input_type,
                        embedding_dim, content_hash, embedding, normalized,
                        embedded_at, metadata
                    ) VALUES (%s,%s,%s,%s,%s,%s,%s::vector,%s,%s,%s::jsonb)
                    ON CONFLICT (source_table, source_pk, embedding_model, embedding_input_type)
                    DO UPDATE SET
                        content_hash = EXCLUDED.content_hash,
                        embedding = EXCLUDED.embedding,
                        normalized = EXCLUDED.normalized,
                        embedded_at = EXCLUDED.embedded_at,
                        metadata = EXCLUDED.metadata
                    """
                ).format(sql.Identifier(schema), sql.Identifier(table)),
                (
                    row["source_table"],
                    row["source_pk"],
                    row["embedding_model"],
                    row["embedding_input_type"],
                    row["embedding_dim"],
                    row["content_hash"],
                    vector_text,
                    normalized,
                    now,
                    json.dumps(_json_dict(row.get("metadata")), ensure_ascii=False),
                ),
            )
            cur.execute(
                sql.SQL(
                    """
                    UPDATE {}.semantic_embedding_catalog
                    SET status = 'embedded',
                        embedded_at = %s,
                        normalized = %s,
                        error_text = NULL,
                        locked_by = NULL,
                        locked_until = NULL,
                        updated_at = %s
                    WHERE source_table = %s
                      AND source_pk = %s
                      AND embedding_model = %s
                      AND embedding_dim = %s
                      AND embedding_input_type = %s
                    """
                ).format(sql.Identifier(schema)),
                (
                    now,
                    normalized,
                    now,
                    row["source_table"],
                    row["source_pk"],
                    row["embedding_model"],
                    row["embedding_dim"],
                    row["embedding_input_type"],
                ),
            )
        conn.commit()


def _mark_claims_failed(
    graph_url: str,
    schema: str,
    rows: list[dict[str, Any]],
    *,
    error_text: str,
    provider_failure: bool = True,
) -> None:
    now = datetime.now(UTC)
    safe_error = (
        safe_provider_error(error_text) or "provider_execution_failed"
        if provider_failure
        else "embedding_write_failed"
    )
    retry_at = (
        provider_retry_at(error_text, now=now)
        if provider_failure
        else now + timedelta(minutes=15)
    )
    with psycopg.connect(graph_url) as conn:
        with conn.cursor() as cur:
            for row in rows:
                cur.execute(
                    sql.SQL(
                        """
                        UPDATE {}.semantic_embedding_catalog
                        SET status = 'failed',
                            error_text = %s,
                            locked_by = NULL,
                            locked_until = %s,
                            updated_at = %s
                        WHERE source_table = %s
                          AND source_pk = %s
                          AND embedding_model = %s
                          AND embedding_dim = %s
                          AND embedding_input_type = %s
                        """
                    ).format(sql.Identifier(schema)),
                    (
                        safe_error,
                        retry_at,
                        now,
                        row["source_table"],
                        row["source_pk"],
                        row["embedding_model"],
                        row["embedding_dim"],
                        row["embedding_input_type"],
                    ),
                )
        conn.commit()


def _table_columns(cur: Any, table_name: str, *, table_schema: str = "public") -> set[str]:
    rows = cur.execute(
        """
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = %s
          AND table_name = %s
        """,
        (table_schema, table_name),
    ).fetchall()
    return {str(row["column_name"] if isinstance(row, dict) else row[0]) for row in rows}


def _media_meaning_content(row: dict[str, Any]) -> str:
    actual = (row.get("actual_meaning") or "").strip()
    if actual:
        return actual
    summary = (row.get("summary") or "").strip()
    ocr = (row.get("ocr_text") or "").strip()
    return "\n".join(part for part in (summary, ocr) if part)


def _media_meaning_metadata(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "modality": "multimodal",
        "source": "tweet_media_analysis.actual_meaning",
        "handle": row.get("handle"),
        "tweet_text_hash": semantic_content_hash(str(row["text"] or "")) if row.get("text") else None,
        "sentiment": row.get("sentiment"),
        "irony_detected": row.get("irony_detected"),
        "image_sha256": row.get("sha256"),
        "structured_extracts": _json_dict(row.get("structured_extracts")),
    }


def _memory_episode_content(row: dict[str, Any]) -> str:
    summary = (row.get("summary") or "").strip()
    if not summary:
        return ""
    episode_type = (row.get("episode_type") or "").strip()
    episode_key = (row.get("episode_key") or "").strip()
    parts = []
    if episode_type:
        parts.append(f"episode_type: {episode_type}")
    if episode_key:
        parts.append(f"episode_key: {episode_key}")
    parts.append(summary)
    return "\n".join(parts)


def _social_evidence_content(row: dict[str, Any]) -> str:
    text = str(row.get("text_content") or "").strip()
    if not text:
        return ""
    entities = _json_dict(row.get("entities_json"))
    entity_values: list[str] = []
    for value in entities.values():
        if isinstance(value, list):
            entity_values.extend(str(item).strip() for item in value if str(item).strip())
        elif value is not None and str(value).strip():
            entity_values.append(str(value).strip())
    parts = [text]
    if entity_values:
        parts.append("grounded_entities: " + ", ".join(sorted(set(entity_values))[:30]))
    return "\n".join(parts)


def _alpha_thread_episode_content(row: dict[str, Any]) -> str:
    observation = str(row.get("new_observation") or "").strip()
    interpretation = str(row.get("changed_interpretation") or "").strip()
    if not observation and not interpretation:
        return ""
    parts = [
        f"thread: {str(row.get('root_display_name') or row.get('story_key') or '').strip()}",
        f"relation: {str(row.get('relation_type') or '').strip()}",
    ]
    previous = str(row.get("previous_frame") or "").strip()
    if previous:
        parts.append(f"previous frame: {previous}")
    if observation:
        parts.append(f"new observation: {observation}")
    if interpretation:
        parts.append(f"changed interpretation: {interpretation}")
    return "\n".join(part for part in parts if not part.endswith(": "))


def _cognitive_semantic_annotation_content(row: dict[str, Any]) -> str:
    """Build a compact similarity document without granting entity authority."""

    observation = _json_dict(row.get("observation_payload"))
    annotation = _json_dict(row.get("annotation_payload"))
    label = str(observation.get("normalized_label") or observation.get("raw_label") or "").strip()
    kind = str(observation.get("proposed_subject_kind") or "unknown").strip()
    aliases = sorted(
        {
            str(item).strip()
            for item in _json_list(row.get("candidate_aliases"))
            if str(item).strip()
        }
    )[:8]
    if not label and not aliases:
        return ""
    parts = [f"entity kind: {kind}"]
    if label:
        parts.append(f"entity label: {label}")
    if aliases:
        parts.append("aliases: " + ", ".join(aliases))
    for key in ("semantic_frames", "domain_tags", "mechanism_tags", "open_labels"):
        values = [str(item).strip() for item in _json_list(annotation.get(key)) if str(item).strip()]
        if values:
            parts.append(f"{key}: " + ", ".join(values[:12]))
    parts.append(f"disposition: {str(row.get('observation_disposition') or 'unknown')}")
    parts.append("identity authority: none")
    return "\n".join(parts)[:2_000]


def _handle_dossier_content(row: dict[str, Any]) -> str:
    summary = (row.get("summary") or "").strip()
    if not summary:
        return ""
    parts: list[str] = []
    handle = (row.get("handle") or "").strip()
    if handle:
        parts.append(f"handle: {handle}")
    for key in ("role", "ecosystem", "employer_handle"):
        value = row.get(key)
        if value:
            parts.append(f"{key}: {value}")
    for key in (
        "beats",
        "founder_of_tickers",
        "partnered_with",
        "known_beefs",
        "affiliations",
        "risk_flags",
    ):
        values = [str(item) for item in row.get(key) or [] if str(item).strip()]
        if values:
            parts.append(f"{key}: {', '.join(values)}")
    parts.append(summary)
    return "\n".join(parts)


def _llm_finding_content(row: dict[str, Any]) -> str:
    raw = (row.get("output_json") or row.get("raw_content") or "").strip()
    if not raw:
        return ""
    parsed = _json_dict(raw)
    body = json.dumps(parsed, ensure_ascii=False, sort_keys=True) if parsed else raw
    parts = []
    pass_role = row.get("pass_role")
    model = row.get("model")
    prompt_version = row.get("prompt_version")
    if pass_role:
        parts.append(f"pass_role: {pass_role}")
    if model:
        parts.append(f"model: {model}")
    if prompt_version:
        parts.append(f"prompt_version: {prompt_version}")
    parts.append(body[:4_000])
    return "\n".join(parts)


def _semantic_lineage_for_source(cur: Any, source_table: str, row: dict[str, Any]) -> dict[str, Any]:
    roots: set[str] = set()
    parents: list[str] = []
    source_windows: list[str] = []
    authority = "llm_derived"
    if source_table == "tweet_media_analysis" and row.get("tweet_id"):
        roots.add(f"tweet:{row['tweet_id']}")
    elif source_table == "memory_episode":
        lineage_rows = cur.execute(
            """SELECT root_source_type, root_source_id, authority
                 FROM public.memory_lineage
                WHERE target_type = 'memory_episode' AND target_id = %s""",
            (str(row.get("episode_key") or ""),),
        ).fetchall()
        for lineage_row in lineage_rows:
            roots.add(f"{lineage_row['root_source_type']}:{lineage_row['root_source_id']}")
            authority = str(lineage_row.get("authority") or authority)
        source_event_id = str(row.get("source_event_id") or "")
        if source_event_id.startswith("polling_window:"):
            source_windows.append(source_event_id.split(":", 1)[1])
    elif source_table == "llm_finding":
        window_id = row.get("polling_window_id")
        if window_id is not None:
            source_windows.append(str(window_id))
            root_rows = cur.execute(
                """SELECT DISTINCT root_source_key
                     FROM public.polling_window_tweet
                    WHERE polling_window_id = %s""",
                (int(window_id),),
            ).fetchall()
            roots.update(str(item["root_source_key"]) for item in root_rows if item.get("root_source_key"))
        if row.get("parent_finding_id") is not None:
            parents.append(f"llm_finding:{row['parent_finding_id']}")
    elif source_table == "handle_dossier":
        lineage_rows = cur.execute(
            """SELECT root_source_type, root_source_id, authority
                 FROM public.memory_lineage
                WHERE target_type = 'handle_dossier' AND target_id = %s""",
            (str(row.get("handle") or ""),),
        ).fetchall()
        for lineage_row in lineage_rows:
            roots.add(f"{lineage_row['root_source_type']}:{lineage_row['root_source_id']}")
            authority = str(lineage_row.get("authority") or authority)
    ordered_roots = sorted(roots)
    root_hash = hashlib.sha256("\n".join(ordered_roots).encode("utf-8")).hexdigest() if ordered_roots else None
    return {
        "origin_authority": authority,
        "root_source_ids": ordered_roots,
        "root_source_hash": root_hash,
        "parent_memory_ids": sorted(set(parents)),
        "lineage_depth": 1,
        "source_window_ids": sorted(set(source_windows)),
        "approval_status": "unreviewed",
        "content_role": "interpretation",
    }


def _update_catalog_lineage(
    cur: Any,
    *,
    schema: str,
    source_table: str,
    source_pk: str,
    model: str,
    dim: int,
    input_type: str,
    lineage: dict[str, Any],
) -> None:
    cur.execute(
        sql.SQL(
            """UPDATE {}.semantic_embedding_catalog
                  SET origin_authority = %s,
                      root_source_ids = %s::jsonb,
                      root_source_hash = %s,
                      parent_memory_ids = %s::jsonb,
                      lineage_depth = %s,
                      source_window_ids = %s::jsonb,
                      approval_status = %s,
                      content_role = %s
                WHERE source_table = %s
                  AND source_pk = %s
                  AND embedding_model = %s
                  AND embedding_dim = %s
                  AND embedding_input_type = %s"""
        ).format(sql.Identifier(schema)),
        (
            lineage["origin_authority"],
            json.dumps(lineage["root_source_ids"], ensure_ascii=True),
            lineage["root_source_hash"],
            json.dumps(lineage["parent_memory_ids"], ensure_ascii=True),
            lineage["lineage_depth"],
            json.dumps(lineage["source_window_ids"], ensure_ascii=True),
            lineage["approval_status"],
            lineage["content_role"],
            source_table,
            source_pk,
            model,
            dim,
            input_type,
        ),
    )


def _status_row(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "source_table": row["source_table"],
        "status": row["status"],
        "embedding_model": row["embedding_model"],
        "embedding_dim": int(row["embedding_dim"]),
        "embedding_input_type": row["embedding_input_type"],
        "row_count": int(row["row_count"]),
        "oldest_updated_at": row["oldest_updated_at"].isoformat() if row.get("oldest_updated_at") else None,
        "newest_updated_at": row["newest_updated_at"].isoformat() if row.get("newest_updated_at") else None,
    }


def _recent_error_row(row: dict[str, Any]) -> dict[str, Any]:
    error_text = str(row.get("error_text") or "")
    return {
        "source_table": row["source_table"],
        "source_pk": row["source_pk"],
        "embedding_model": row["embedding_model"],
        "embedding_dim": int(row["embedding_dim"]),
        "embedding_input_type": row["embedding_input_type"],
        "attempt_count": int(row.get("attempt_count") or 0),
        "error_text": error_text[:300],
        "updated_at": row["updated_at"].isoformat() if row.get("updated_at") else None,
    }


def _json_dict(value: Any) -> dict[str, Any]:
    if isinstance(value, dict):
        return value
    if not value:
        return {}
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
        except json.JSONDecodeError:
            return {}
        return parsed if isinstance(parsed, dict) else {}
    return {}


def _json_list(value: Any) -> list[Any]:
    if isinstance(value, list):
        return value
    if not value:
        return []
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
        except json.JSONDecodeError:
            return []
        return parsed if isinstance(parsed, list) else []
    return []


def _require_postgres() -> None:
    if psycopg is None or sql is None or dict_row is None:
        raise RuntimeError("psycopg is not installed; install project dependencies first")
