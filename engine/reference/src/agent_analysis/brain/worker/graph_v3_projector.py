"""One bounded pass of the stance-graph projection.

FreshFact rows in, graph writes out, a Postgres ledger row per fact.  No model
is called anywhere: derivation is deterministic (``graph_v3_stance`` and
``graph_v3_structure``), the graph write is fixed Cypher (``graph_v3_store``)
and the episode lineage is a Postgres insert (``cognitive_source_memory_episode``).

The pass is built to be harmless when something is wrong:

* a graph call happens only when at least one fact is eligible;
* one advisory lock per graph keeps a second worker out, and every write is
  idempotent, so an interrupted pass simply runs again;
* a fact whose write fails is recorded ``failed`` with the cause and retried up
  to a cap, and the in-memory plan is rolled back to before it; when the graph
  itself is unreachable the pass stops without spending any fact's attempts;
* the pass stops at its time budget and leaves the rest for the next one.

It shares the sequential support lane with fifteen other tasks, so it must stay
short: a batch of 100 facts is a few hundred small indexed queries.
"""

from __future__ import annotations

import json
import time
from collections import Counter
from collections.abc import Callable, Iterator
from contextlib import AbstractContextManager, contextmanager
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Final

from agent_analysis.brain.pure.graph_v3_schema import (
    GRAPH_V3_PROJECTOR_VERSION,
    FactMeta,
    NodeRef,
    validate_graph_id,
)
from agent_analysis.brain.pure.graph_v3_stance import StanceBook, derive_stance_observations
from agent_analysis.brain.pure.graph_v3_structure import derive_structure
from agent_analysis.brain.storage import graph_v3_ledger as ledger
from agent_analysis.brain.storage.graph_v3_store import GraphV3Store, GraphV3StoreError, WriteReport, open_graph
from agent_analysis.cognitive_source_memory_episode import (
    EPISODE_TYPE,
    fresh_fact_episode_key,
    project_fresh_fact_memory_episodes,
)
from agent_analysis.config import Settings
from agent_analysis.db_compat import connect
from agent_analysis.polling.fact_extract_schema import FreshFactExtractionV2

PASS_BUDGET_SECONDS: Final = 60.0
_BOOTSTRAPPED: set[tuple[str, str]] = set()

StoreOpener = Callable[[Settings, str], AbstractContextManager[GraphV3Store]]


@dataclass
class ProjectionPassResult:
    enabled: bool = True
    graph_id: str = ""
    selected: int = 0
    projected: int = 0
    skipped: int = 0
    failed: int = 0
    observations: int = 0
    stance_runs_written: int = 0
    structural_edges: int = 0
    alias_edges: int = 0
    nodes_written: int = 0
    episodes_inserted: int = 0
    outcomes: Counter[str] = field(default_factory=Counter)
    skip_reasons: Counter[str] = field(default_factory=Counter)
    graph_queries: int = 0
    elapsed_ms: float = 0.0
    stopped: str | None = None
    error: str | None = None
    bootstrap: dict[str, str] | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "enabled": self.enabled,
            "graph_id": self.graph_id,
            "projector_version": GRAPH_V3_PROJECTOR_VERSION,
            "selected": self.selected,
            "projected": self.projected,
            "skipped": self.skipped,
            "failed": self.failed,
            "observations": self.observations,
            "stance_runs_written": self.stance_runs_written,
            "structural_edges": self.structural_edges,
            "alias_edges": self.alias_edges,
            "nodes_written": self.nodes_written,
            "episodes_inserted": self.episodes_inserted,
            "outcomes": dict(sorted(self.outcomes.items())),
            "skip_reasons": dict(sorted(self.skip_reasons.items())),
            "graph_queries": self.graph_queries,
            "elapsed_ms": round(self.elapsed_ms, 1),
            "stopped": self.stopped,
            "error": self.error,
            "bootstrap": self.bootstrap,
        }


@dataclass
class _Prepared:
    source: ledger.SourceFact
    meta: FactMeta
    stance: Any
    structure: Any
    skip_reasons: Counter[str]


@contextmanager
def open_store(settings: Settings, graph_id: str) -> Iterator[GraphV3Store]:
    """The production opener: one connection to the configured FalkorDB for the length of a pass."""

    client, graph = open_graph(settings, graph_id)
    try:
        yield GraphV3Store(graph, graph_id=graph_id)
    finally:
        try:
            client.close()
        except Exception:  # noqa: BLE001 - closing a connection must not hide the pass result
            pass


def _decoded(value: object) -> object:
    return json.loads(value) if isinstance(value, str) else value


def _merge_skips(*mappings: Any) -> Counter[str]:
    merged: Counter[str] = Counter()
    for mapping in mappings:
        merged.update(mapping)
    return merged


def _unique_nodes(*groups: Any) -> list[NodeRef]:
    nodes: dict[str, NodeRef] = {}
    for group in groups:
        for node in group:
            nodes[node.key] = node
    return list(nodes.values())


def run_graph_v3_pass(
    settings: Settings,
    db_ref: Path | str,
    *,
    open_graph_store: StoreOpener = open_store,
    batch: int = ledger.BATCH_FACTS,
    budget_seconds: float = PASS_BUDGET_SECONDS,
    clock: Callable[[], float] = time.monotonic,
) -> ProjectionPassResult:
    """Project the next batch of eligible facts.  Never raises: a problem is returned as ``error``."""

    started = clock()
    try:
        graph_id = validate_graph_id(settings.graph_v3_group_id)
    except ValueError:
        return ProjectionPassResult(graph_id="", error="graph_v3_group_id_invalid")
    result = ProjectionPassResult(graph_id=graph_id)
    schema = settings.agent_graph_postgres_schema
    lock_key = f"graph_v3_projector:{graph_id}"
    try:
        with connect(db_ref) as conn:
            locked = conn.execute(
                "SELECT pg_try_advisory_lock(hashtextextended(?,0)) AS locked", (lock_key,)
            ).fetchone()
            conn.commit()
            if not locked["locked"]:
                result.stopped = "another_projector_holds_the_lock"
                return result
            try:
                _pass(
                    settings,
                    db_ref,
                    conn,
                    schema,
                    graph_id,
                    result,
                    open_graph_store,
                    batch,
                    budget_seconds,
                    clock,
                    started,
                )
            finally:
                conn.execute("SELECT pg_advisory_unlock(hashtextextended(?,0))", (lock_key,))
                conn.commit()
    except Exception as exc:  # noqa: BLE001 - the support lane must survive any single task
        result.error = result.error or f"graph_v3_pass_failed:{type(exc).__name__}:{str(exc)[:200]}"
    result.elapsed_ms = (clock() - started) * 1000.0
    return result


def _pass(
    settings: Settings,
    db_ref: Path | str,
    conn: Any,
    schema: str,
    graph_id: str,
    result: ProjectionPassResult,
    open_graph_store: StoreOpener,
    batch: int,
    budget_seconds: float,
    clock: Callable[[], float],
    started: float,
) -> None:
    epoch = ledger.ensure_epoch(conn, schema=schema, graph_id=graph_id)
    facts = ledger.eligible_facts(conn, schema=schema, graph_id=graph_id, epoch=epoch, limit=batch)
    result.selected = len(facts)
    if not facts:
        return

    prepared = _prepare(conn, schema, graph_id, facts, result)
    if not prepared:
        return
    _ensure_lineage(settings, db_ref, conn, schema, graph_id, prepared, result)
    if not prepared:
        return

    try:
        with open_graph_store(settings, graph_id) as store:
            key = (settings.graphiti_uri, graph_id)
            if key not in _BOOTSTRAPPED:
                result.bootstrap = store.bootstrap()
                _BOOTSTRAPPED.add(key)
            pairs = sorted({(o.author.key, o.subject.key) for item in prepared for o in item.stance.observations})
            book = StanceBook(store.read_runs(pairs) if pairs else (), graph_id=graph_id)
            for item in prepared:
                if clock() - started > budget_seconds:
                    result.stopped = "time_budget_reached"
                    break
                if not _project_one(conn, schema, graph_id, store, book, item, result):
                    break
    except GraphV3StoreError as exc:
        result.error = str(exc)
    except Exception as exc:  # noqa: BLE001 - a graph client problem is infrastructure, not a fact's fault
        result.error = f"graph_v3_unreachable:{type(exc).__name__}:{str(exc)[:200]}"


def _prepare(
    conn: Any,
    schema: str,
    graph_id: str,
    facts: list[ledger.SourceFact],
    result: ProjectionPassResult,
) -> list[_Prepared]:
    prepared: list[_Prepared] = []
    for source in facts:
        meta = FactMeta(
            fact_extraction_id=source.id,
            fact_hash=source.fact_hash,
            prompt_version=source.prompt_version,
            episode_key=fresh_fact_episode_key(source.id, source.fact_hash),
            learned_at=source.created_at,
        )
        try:
            fact = FreshFactExtractionV2.model_validate(_decoded(source.facts_json))
            stance = derive_stance_observations(fact, meta)
            structure = derive_structure(fact, meta)
        except Exception as exc:  # noqa: BLE001 - one unreadable fact must not stop the batch
            _finish(
                conn,
                schema,
                graph_id,
                result,
                source,
                meta,
                status="skipped",
                skip_reasons=Counter({f"invalid_fact:{type(exc).__name__}": 1}),
            )
            continue
        skips = _merge_skips(stance.skipped, structure.skipped)
        if not stance.observations and not structure.edges:
            _finish(conn, schema, graph_id, result, source, meta, status="skipped", skip_reasons=skips)
            continue
        prepared.append(_Prepared(source=source, meta=meta, stance=stance, structure=structure, skip_reasons=skips))
    return prepared


def _ensure_lineage(
    settings: Settings,
    db_ref: Path | str,
    conn: Any,
    schema: str,
    graph_id: str,
    prepared: list[_Prepared],
    result: ProjectionPassResult,
) -> None:
    """The reader resolves every edge through its memory episode, so the episode must exist before the edge."""

    projection = project_fresh_fact_memory_episodes(
        settings,
        db_ref,
        limit=len(prepared),
        max_source_age_hours=ledger.HORIZON_HOURS,
        fact_ids=[item.source.id for item in prepared],
    )
    result.episodes_inserted += projection.inserted
    present = ledger.existing_episode_keys(
        conn,
        schema=schema,
        episode_keys=[item.meta.episode_key for item in prepared],
        episode_type=EPISODE_TYPE,
    )
    for item in list(prepared):
        if item.meta.episode_key in present:
            continue
        prepared.remove(item)
        _finish(
            conn,
            schema,
            graph_id,
            result,
            item.source,
            item.meta,
            status="failed",
            error="episode_lineage_missing:the memory episode of this fact could not be resolved",
        )


def _project_one(
    conn: Any,
    schema: str,
    graph_id: str,
    store: GraphV3Store,
    book: StanceBook,
    item: _Prepared,
    result: ProjectionPassResult,
) -> bool:
    """Write one fact.  ``False`` means the graph is unreachable and the pass must stop."""

    state = book.checkpoint()
    try:
        runs, outcomes = book.apply_many(item.stance.observations)
        names = {node.key: node.name for node in (*item.stance.nodes, *item.structure.nodes)}
        report = WriteReport()
        report.add(store.upsert_nodes(_unique_nodes(item.stance.nodes, item.structure.nodes), item.meta.learned_at))
        report.add(store.upsert_runs(runs, names))
        report.add(store.upsert_structural(item.structure.edges))
        report.add(store.upsert_aliases([*item.stance.aliases, *item.structure.aliases]))
    except GraphV3StoreError as exc:
        book.restore(state)
        try:
            store.ping()
        except GraphV3StoreError:
            # The graph itself is down: spend nobody's attempts, stop, try again next pass.
            result.error = str(exc)
            return False
        _finish(conn, schema, graph_id, result, item.source, item.meta, status="failed", error=str(exc))
        return True
    except Exception as exc:  # noqa: BLE001 - a bug on one fact is that fact's failure
        book.restore(state)
        _finish(
            conn,
            schema,
            graph_id,
            result,
            item.source,
            item.meta,
            status="failed",
            error=f"graph_v3_projection_error:{type(exc).__name__}:{str(exc)[:200]}",
        )
        return True
    result.observations += len(item.stance.observations)
    result.stance_runs_written += report.stance_runs
    result.structural_edges += report.structural_edges
    result.alias_edges += report.aliases
    result.nodes_written += report.nodes
    result.graph_queries += report.queries
    result.outcomes.update(outcomes)
    _finish(
        conn,
        schema,
        graph_id,
        result,
        item.source,
        item.meta,
        status="projected",
        skip_reasons=item.skip_reasons,
        outcomes=outcomes,
        counts=report,
        observations=len(item.stance.observations),
    )
    return True


def _finish(
    conn: Any,
    schema: str,
    graph_id: str,
    result: ProjectionPassResult,
    source: ledger.SourceFact,
    meta: FactMeta,
    *,
    status: str,
    skip_reasons: Counter[str] | None = None,
    outcomes: Counter[str] | None = None,
    counts: WriteReport | None = None,
    observations: int = 0,
    error: str | None = None,
) -> None:
    ledger.record(
        conn,
        schema=schema,
        graph_id=graph_id,
        entry=ledger.LedgerEntry(
            fact_extraction_id=source.id,
            fact_hash=source.fact_hash,
            prompt_version=source.prompt_version,
            fact_created_at=source.created_at,
            status=status,
            episode_key=meta.episode_key if status != "skipped" else None,
            stance_observations=observations,
            stance_runs_written=counts.stance_runs if counts else 0,
            structural_edges=counts.structural_edges if counts else 0,
            alias_edges=counts.aliases if counts else 0,
            nodes_written=counts.nodes if counts else 0,
            outcomes=dict(outcomes or {}),
            skip_reasons=dict(skip_reasons or {}),
            error=error,
        ),
    )
    if status == "projected":
        result.projected += 1
    elif status == "skipped":
        result.skipped += 1
    else:
        result.failed += 1
    if skip_reasons:
        result.skip_reasons.update(skip_reasons)


__all__ = ["PASS_BUDGET_SECONDS", "ProjectionPassResult", "open_store", "run_graph_v3_pass"]
