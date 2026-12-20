from __future__ import annotations

import asyncio
import json
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime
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
from agent_analysis.openrouter_embeddings import OpenRouterEmbeddingClient


@dataclass(frozen=True)
class SemanticSearchRow:
    source_table: str
    source_pk: str
    score: float
    content_text: str
    source_ref: dict[str, Any] = field(default_factory=dict)
    metadata: dict[str, Any] = field(default_factory=dict)
    modality: str | None = None
    embedded_at: str | None = None
    source_published_at: str | None = None
    source_observed_at: str | None = None
    origin_authority: str = "semantic_similarity"
    root_source_ids: list[str] = field(default_factory=list)
    root_source_hash: str | None = None
    parent_memory_ids: list[str] = field(default_factory=list)
    lineage_depth: int = 0
    source_window_ids: list[str] = field(default_factory=list)
    approval_status: str = "unreviewed"
    content_role: str = "similarity"

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class SemanticSearchResponse:
    tool: str = "memory.semantic_search"
    available: bool = False
    query: str = ""
    model: str = ""
    query_input_type: str = ""
    document_input_type: str = ""
    embedding_dim: int = 0
    rows: list[SemanticSearchRow] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    limits: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        payload = asdict(self)
        payload["rows"] = [row.to_dict() for row in self.rows]
        return payload


def semantic_search(
    settings: Settings,
    db_path: Path | str,
    *,
    query: str,
    limit: int = 10,
    source_table: str | None = None,
    source_tables: tuple[str, ...] | list[str] | None = None,
    min_score: float | None = None,
    published_before: datetime | str | None = None,
    observed_before: datetime | str | None = None,
) -> SemanticSearchResponse:
    """Search the semantic memory index.

    Either ``source_table`` (single) or ``source_tables`` (multi) may be
    supplied — never both. When neither is set, all embedded sources are
    searched. ``source_tables`` is the §5 multi-source extension that
    enables `<KNOWN_CONTEXT>` to surface tweet media + memory episodes +
    handle dossiers + llm findings in one query.
    """
    if source_table is not None and source_tables:
        raise ValueError("pass either source_table or source_tables, not both")
    return asyncio.run(
        _semantic_search(
            settings,
            db_path,
            query=query,
            limit=limit,
            source_table=source_table,
            source_tables=tuple(source_tables) if source_tables else None,
            min_score=min_score,
            published_before=_as_datetime(published_before),
            observed_before=_as_datetime(observed_before),
        )
    )


async def _semantic_search(
    settings: Settings,
    db_path: Path | str,
    *,
    query: str,
    limit: int,
    source_table: str | None,
    source_tables: tuple[str, ...] | None,
    min_score: float | None,
    published_before: datetime | None,
    observed_before: datetime | None,
) -> SemanticSearchResponse:
    _require_postgres()
    query = query.strip()
    if not query:
        raise ValueError("query is required")
    safe_limit = max(1, min(limit, 50))
    graph_url = settings.agent_analysis_postgres_url or str(db_path)
    schema = settings.agent_graph_postgres_schema
    runtime = openrouter_embedding_runtime(settings)
    dim = runtime.dimensions
    table_name = "semantic_embedding_768" if dim == 768 else "semantic_embedding"
    if not _vector_table_available(graph_url, schema, table_name):
        return SemanticSearchResponse(
            available=False,
            query=query,
            model=runtime.model,
            query_input_type=runtime.query_input_type,
            document_input_type=runtime.document_input_type,
            embedding_dim=dim,
            notes=[f"{schema}.{table_name} is unavailable; pgvector schema not initialized or extension missing"],
            limits={"limit": safe_limit},
        )
    if not runtime.api_key:
        return SemanticSearchResponse(
            available=False,
            query=query,
            model=runtime.model,
            query_input_type=runtime.query_input_type,
            document_input_type=runtime.document_input_type,
            embedding_dim=dim,
            notes=[f"{runtime.key_env} missing"],
            limits={"limit": safe_limit},
        )

    client = OpenRouterEmbeddingClient(
        api_key=runtime.api_key,
        base_url=runtime.base_url,
        auth_scheme=runtime.auth_scheme,
        timeout_seconds=runtime.timeout_seconds,
    )
    try:
        embedding = await client.embed_text(
            model=runtime.model,
            text=query,
            dimensions=dim,
            input_type=runtime.query_input_type,
        )
    finally:
        await client.aclose()

    rows = _search_vector_rows(
        graph_url,
        schema,
        table_name,
        vector=_vector_literal(embedding.embedding),
        model=runtime.model,
        dim=dim,
        document_input_type=runtime.document_input_type,
        limit=safe_limit,
        source_table=source_table,
        source_tables=source_tables,
        min_score=min_score,
        published_before=published_before,
        observed_before=observed_before,
    )
    return SemanticSearchResponse(
        available=True,
        query=query,
        model=embedding.model,
        query_input_type=runtime.query_input_type,
        document_input_type=runtime.document_input_type,
        embedding_dim=dim,
        rows=rows,
        limits={
            "limit": safe_limit,
            "source_table": source_table,
            "source_tables": list(source_tables) if source_tables else None,
            "min_score": min_score,
            "published_before": published_before.isoformat() if published_before else None,
            "observed_before": observed_before.isoformat() if observed_before else None,
        },
    )


def semantic_neighbours_for_source(
    settings: Settings,
    db_path: Path | str,
    *,
    source_table: str,
    source_pk: str,
    source_tables: tuple[str, ...] | list[str],
    limit: int = 8,
    min_score: float | None = None,
    published_before: datetime | str | None = None,
    observed_before: datetime | str | None = None,
) -> SemanticSearchResponse:
    """Find causal neighbours using an already embedded source vector.

    This path performs no provider call. It is intended for deterministic
    Alpha membership validation and defaults its knowledge cutoffs to the
    source row's own event/observation times.
    """

    _require_postgres()
    graph_url = settings.agent_analysis_postgres_url or str(db_path)
    schema = settings.agent_graph_postgres_schema
    runtime = openrouter_embedding_runtime(settings)
    dim = runtime.dimensions
    table_name = "semantic_embedding_768" if dim == 768 else "semantic_embedding"
    safe_limit = max(1, min(int(limit), 50))
    if not _vector_table_available(graph_url, schema, table_name):
        return SemanticSearchResponse(
            available=False,
            query=f"{source_table}:{source_pk}",
            model=runtime.model,
            query_input_type=runtime.query_input_type,
            document_input_type=runtime.document_input_type,
            embedding_dim=dim,
            notes=[f"{schema}.{table_name} is unavailable; pgvector schema not initialized or extension missing"],
            limits={"limit": safe_limit},
        )
    with psycopg.connect(graph_url, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            row = cur.execute(
                sql.SQL(
                    """
                    SELECT e.embedding::text AS vector,
                           c.source_published_at, c.source_observed_at
                      FROM {}.{} e
                      JOIN {}.semantic_embedding_catalog c
                        ON c.source_table=e.source_table
                       AND c.source_pk=e.source_pk
                       AND c.embedding_model=e.embedding_model
                       AND c.embedding_dim=e.embedding_dim
                       AND c.embedding_input_type=e.embedding_input_type
                     WHERE e.source_table=%s AND e.source_pk=%s
                       AND e.embedding_model=%s AND e.embedding_dim=%s
                       AND e.embedding_input_type=%s AND c.status='embedded'
                    """
                ).format(
                    sql.Identifier(schema),
                    sql.Identifier(table_name),
                    sql.Identifier(schema),
                ),
                (source_table, str(source_pk), runtime.model, dim, runtime.document_input_type),
            ).fetchone()
    if not row:
        return SemanticSearchResponse(
            available=False,
            query=f"{source_table}:{source_pk}",
            model=runtime.model,
            query_input_type=runtime.query_input_type,
            document_input_type=runtime.document_input_type,
            embedding_dim=dim,
            notes=["source vector is not embedded"],
            limits={"limit": safe_limit},
        )
    source_published = _as_datetime(row.get("source_published_at"))
    source_observed = _as_datetime(row.get("source_observed_at"))
    published_cutoff = _as_datetime(published_before) or source_published
    observed_cutoff = _as_datetime(observed_before) or source_observed
    if published_cutoff is None or observed_cutoff is None:
        return SemanticSearchResponse(
            available=False,
            query=f"{source_table}:{source_pk}",
            model=runtime.model,
            query_input_type=runtime.query_input_type,
            document_input_type=runtime.document_input_type,
            embedding_dim=dim,
            notes=["source causal timestamps are missing"],
            limits={"limit": safe_limit},
        )
    rows = _search_vector_rows(
        graph_url,
        schema,
        table_name,
        vector=str(row["vector"]),
        model=runtime.model,
        dim=dim,
        document_input_type=runtime.document_input_type,
        limit=safe_limit,
        source_table=None,
        source_tables=tuple(source_tables),
        min_score=min_score,
        published_before=published_cutoff,
        observed_before=observed_cutoff,
        exclude_source=(source_table, str(source_pk)),
    )
    return SemanticSearchResponse(
        available=True,
        query=f"{source_table}:{source_pk}",
        model=runtime.model,
        query_input_type=runtime.query_input_type,
        document_input_type=runtime.document_input_type,
        embedding_dim=dim,
        rows=rows,
        limits={
            "limit": safe_limit,
            "source_tables": list(source_tables),
            "min_score": min_score,
            "published_before": published_cutoff.isoformat(),
            "observed_before": observed_cutoff.isoformat(),
        },
    )


def _search_vector_rows(
    graph_url: str,
    schema: str,
    table_name: str,
    *,
    vector: str,
    model: str,
    dim: int,
    document_input_type: str,
    limit: int,
    source_table: str | None,
    source_tables: tuple[str, ...] | None = None,
    min_score: float | None,
    published_before: datetime | None = None,
    observed_before: datetime | None = None,
    exclude_source: tuple[str, str] | None = None,
) -> list[SemanticSearchRow]:
    where = [
        sql.SQL("e.embedding_model = %s"),
        sql.SQL("e.embedding_dim = %s"),
        sql.SQL("e.embedding_input_type = %s"),
        sql.SQL("c.status = 'embedded'"),
    ]
    params: list[Any] = [vector, model, dim, document_input_type]
    if source_table:
        where.append(sql.SQL("e.source_table = %s"))
        params.append(source_table)
    elif source_tables:
        # Deduplicate while preserving order so the placeholder count
        # matches the param tuple length.
        seen: set[str] = set()
        ordered: list[str] = []
        for name in source_tables:
            cleaned = str(name).strip()
            if not cleaned or cleaned in seen:
                continue
            seen.add(cleaned)
            ordered.append(cleaned)
        if ordered:
            placeholders = sql.SQL(",").join(sql.Placeholder() for _ in ordered)
            where.append(sql.SQL("e.source_table IN (") + placeholders + sql.SQL(")"))
            params.extend(ordered)
    if min_score is not None:
        where.append(sql.SQL("(1 - (e.embedding <=> %s::vector)) >= %s"))
        params.extend([vector, min_score])
    if published_before is not None:
        where.append(sql.SQL("c.source_published_at IS NOT NULL AND c.source_published_at <= %s"))
        params.append(published_before)
    if observed_before is not None:
        where.append(sql.SQL("c.source_observed_at IS NOT NULL AND c.source_observed_at <= %s"))
        params.append(observed_before)
    if exclude_source is not None:
        where.append(sql.SQL("NOT (e.source_table = %s AND e.source_pk = %s)"))
        params.extend(exclude_source)
    params.extend([vector, limit])
    with psycopg.connect(graph_url, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            rows = cur.execute(
                sql.SQL(
                    """
                    SELECT e.source_table, e.source_pk,
                           1 - (e.embedding <=> %s::vector) AS score,
                           c.content_text, c.source_ref, e.metadata,
                           c.modality, e.embedded_at,
                           c.source_published_at, c.source_observed_at,
                           c.origin_authority, c.root_source_ids,
                           c.root_source_hash, c.parent_memory_ids,
                           c.lineage_depth, c.source_window_ids,
                           c.approval_status, c.content_role
                    FROM {}.{} e
                    JOIN {}.semantic_embedding_catalog c
                      ON c.source_table = e.source_table
                     AND c.source_pk = e.source_pk
                     AND c.embedding_model = e.embedding_model
                     AND c.embedding_dim = e.embedding_dim
                     AND c.embedding_input_type = e.embedding_input_type
                    WHERE {}
                    ORDER BY e.embedding <=> %s::vector
                    LIMIT %s
                    """
                ).format(
                    sql.Identifier(schema),
                    sql.Identifier(table_name),
                    sql.Identifier(schema),
                    sql.SQL(" AND ").join(where),
                ),
                tuple(params),
            ).fetchall()
    return [
        SemanticSearchRow(
            source_table=str(row["source_table"]),
            source_pk=str(row["source_pk"]),
            score=float(row["score"]),
            content_text=str(row["content_text"] or ""),
            source_ref=_json_dict(row["source_ref"]),
            metadata=_json_dict(row["metadata"]),
            modality=row["modality"],
            embedded_at=row["embedded_at"].isoformat() if row.get("embedded_at") else None,
            source_published_at=(row["source_published_at"].isoformat() if row.get("source_published_at") else None),
            source_observed_at=(row["source_observed_at"].isoformat() if row.get("source_observed_at") else None),
            origin_authority=str(row.get("origin_authority") or "semantic_similarity"),
            root_source_ids=_json_string_list(row.get("root_source_ids")),
            root_source_hash=str(row.get("root_source_hash") or "") or None,
            parent_memory_ids=_json_string_list(row.get("parent_memory_ids")),
            lineage_depth=int(row.get("lineage_depth") or 0),
            source_window_ids=_json_string_list(row.get("source_window_ids")),
            approval_status=str(row.get("approval_status") or "unreviewed"),
            content_role=str(row.get("content_role") or "similarity"),
        )
        for row in rows
    ]


def _vector_table_available(graph_url: str, schema: str, table_name: str) -> bool:
    with psycopg.connect(graph_url) as conn:
        with conn.cursor() as cur:
            row = cur.execute("SELECT to_regclass(%s)", (f"{schema}.{table_name}",)).fetchone()
    return bool(row and row[0])


def _vector_literal(vector: list[float]) -> str:
    return "[" + ",".join(f"{value:.9g}" for value in vector) + "]"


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


def _json_string_list(value: Any) -> list[str]:
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            value = [value]
    values = value if isinstance(value, (list, tuple, set)) else []
    return sorted({str(item).strip() for item in values if str(item).strip()})


def _as_datetime(value: datetime | str | None) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        parsed = value
    else:
        text = str(value).strip()
        if not text:
            return None
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


def _require_postgres() -> None:
    if psycopg is None or sql is None or dict_row is None:
        raise RuntimeError("psycopg is not installed; install project dependencies first")
