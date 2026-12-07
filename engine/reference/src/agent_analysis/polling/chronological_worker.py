from __future__ import annotations

import json
import random
import re
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from threading import Lock
from typing import Any

from agent_analysis.config import Settings
from agent_analysis.onboarding.storage import connect
from agent_analysis.polling.chronological_queue import (
    RETRYABLE_MODEL_TERMINALS,
    claim_oldest_batch,
    finish_batch,
    materialize_cohort_window,
    project_chronological_tweets,
)
from agent_analysis.polling.chunking import (
    claim_next_chunk,
    finish_chunk,
    reconcile_window_chunks,
)


@dataclass(frozen=True)
class RuntimeSpan:
    stage: str
    elapsed_ms: int
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class ChronologicalCycleResult:
    status: str
    projection_result: dict[str, Any] = field(default_factory=dict)
    cohort_key: str | None = None
    polling_window_id: int | None = None
    tweet_count: int = 0
    chunk_results: tuple[dict[str, Any], ...] = ()
    parent_result: dict[str, Any] | None = None
    memory_result: dict[str, Any] | None = None
    repaired_memory: dict[str, Any] | None = None
    expired_chunk_recovery: dict[str, int] = field(default_factory=dict)
    media_corrections: tuple[dict[str, Any], ...] = ()
    runtime_spans: tuple[RuntimeSpan, ...] = ()
    reason: str | None = None

    def to_dict(self) -> dict[str, Any]:
        payload = asdict(self)
        payload["chunk_results"] = list(self.chunk_results)
        payload["media_corrections"] = list(self.media_corrections)
        payload["runtime_spans"] = [asdict(span) for span in self.runtime_spans]
        return payload


def _append_span(
    spans: list[RuntimeSpan],
    stage: str,
    started_at: float,
    **metadata: Any,
) -> None:
    clean = {key: value for key, value in metadata.items() if value is not None}
    spans.append(
        RuntimeSpan(
            stage=stage,
            elapsed_ms=max(0, int((time.perf_counter() - started_at) * 1000)),
            metadata=clean,
        )
    )


def _span_dicts(spans: list[RuntimeSpan]) -> list[dict[str, Any]]:
    return [asdict(span) for span in spans]


_GRAPH_STAGE_ALIASES = {
    "aggregate_window": "deterministic_extract",
    "memory_retrieval": "memory_lookup",
    "llm_fact_extraction_and_validation": "fact_extraction",
    "report_render": "report_composer",
}


def _append_chunk_stage_summaries(spans: list[RuntimeSpan], results: list[dict[str, Any]]) -> None:
    """Promote nested chunk graph timings into cycle-level stage telemetry."""
    totals: dict[str, dict[str, Any]] = {}
    for result in results:
        for raw_span in result.get("worker_runtime_spans") or ():
            if not isinstance(raw_span, dict):
                continue
            raw_stage = str(raw_span.get("stage") or "").strip()
            stage = _GRAPH_STAGE_ALIASES.get(raw_stage, raw_stage)
            if not stage:
                continue
            bucket = totals.setdefault(
                stage,
                {
                    "elapsed_ms": 0,
                    "count": 0,
                    "raw_stages": set(),
                    "failed": 0,
                    "terminal_counts": {},
                    "reason_code_counts": {},
                },
            )
            bucket["elapsed_ms"] += int(raw_span.get("elapsed_ms") or 0)
            bucket["count"] += 1
            bucket["raw_stages"].add(raw_stage)
            metadata = raw_span.get("metadata")
            if isinstance(metadata, dict):
                status = str(metadata.get("status") or "").casefold()
                if status in {"failed", "error"}:
                    bucket["failed"] += 1
                if status == "failed_open":
                    bucket["failed_open"] = int(bucket.get("failed_open") or 0) + 1
                for field in ("terminal", "reason_code"):
                    value = metadata.get(field)
                    if not isinstance(value, str) or not value or len(value) > 96:
                        continue
                    if any(not (char.isascii() and (char.isalnum() or char == "_")) for char in value):
                        continue
                    counts = bucket[f"{field}_counts"]
                    counts[value] = int(counts.get(value) or 0) + 1
    for stage, payload in sorted(totals.items()):
        metadata = {
            "from_chunk_runtime_spans": True,
            "count": int(payload["count"]),
            "raw_stages": sorted(payload["raw_stages"]),
            "failed": int(payload["failed"]),
            "failed_open": int(payload.get("failed_open") or 0),
        }
        for field in ("terminal_counts", "reason_code_counts"):
            counts = payload.get(field)
            if counts:
                metadata[field] = {key: int(counts[key]) for key in sorted(counts)}
        spans.append(
            RuntimeSpan(
                stage=stage,
                elapsed_ms=int(payload["elapsed_ms"]),
                metadata=metadata,
            )
        )


def _append_graph_runtime_spans(spans: list[RuntimeSpan], payload: dict[str, Any]) -> None:
    """Carry inner graph-node timings into the chunk worker telemetry.

    The chunk worker owns media/lease/finish timings, while the polling graph
    owns the semantic stages: deterministic extraction, memory lookup, fact
    extraction, validation/writeback and report rendering. Parent cycles need
    both layers to explain production stalls and parse failures precisely.
    """
    for raw_span in payload.get("runtime_spans") or ():
        if not isinstance(raw_span, dict):
            continue
        stage = str(raw_span.get("stage") or "").strip()
        if not stage:
            continue
        metadata = raw_span.get("metadata")
        try:
            elapsed_ms = int(raw_span.get("elapsed_ms") or 0)
        except (TypeError, ValueError):
            elapsed_ms = 0
        spans.append(
            RuntimeSpan(
                stage=stage,
                elapsed_ms=max(0, elapsed_ms),
                metadata=dict(metadata) if isinstance(metadata, dict) else {},
            )
        )


_PIPELINE_STAGE_CONTRACT = (
    "projection",
    "cohort_claim",
    "chunk_layout",
    "deterministic_extract",
    "media_wait",
    "fact_extraction",
    "validation_repair",
    "entity_edge_event_store",
    "memory_lookup",
    "narrative_reduce",
    "report_composer",
    "fast_alerts",
    "memory_proposals",
    "graph_sidecar",
)


_EXTERNAL_PIPELINE_STAGES = {
    "fast_alerts": "discovery_alert_worker",
    "graph_sidecar": "support-runtime-worker:graph_memory",
}


def _ensure_pipeline_stage_contract(
    spans: list[RuntimeSpan],
    *,
    cycle_status: str,
    reason: str | None = None,
) -> None:
    """Make stage telemetry explicit even when a lane did not run in this cycle.

    The chronological worker is the control plane for cohort liveness, while
    alerts and Graphiti are isolated downstream lanes. Missing spans
    used to make production diagnostics ambiguous ("reason not recorded").  This
    function records absence as data without pretending success.
    """
    existing = {span.stage for span in spans}
    for stage in _PIPELINE_STAGE_CONTRACT:
        if stage in existing:
            continue
        if stage in _EXTERNAL_PIPELINE_STAGES:
            metadata = {
                "status": "external_lane",
                "cycle_status": cycle_status,
                "dispatch": _EXTERNAL_PIPELINE_STAGES[stage],
            }
        else:
            metadata = {
                "status": "not_run" if cycle_status in {"disabled", "idle"} else "not_observed",
                "cycle_status": cycle_status,
            }
        if reason:
            metadata["reason"] = reason
        spans.append(RuntimeSpan(stage=stage, elapsed_ms=0, metadata=metadata))


def chronological_runtime_gate(settings: Settings) -> tuple[bool, str | None]:
    if settings.brain_window_mode != "chronological_queue_v3":
        return False, "BRAIN_WINDOW_MODE is not chronological_queue_v3"
    if not settings.brain_v2_projection_enabled:
        return False, "BRAIN_V2_PROJECTION_ENABLED is false"
    if not settings.brain_v2_analysis_enabled:
        return False, "BRAIN_V2_ANALYSIS_ENABLED is false"
    if settings.brain_v2_shadow_mode:
        return False, "BRAIN_V2_SHADOW_MODE is true"
    if not settings.brain_queue_stream_key.strip():
        return False, "BRAIN_QUEUE_STREAM_KEY is empty"
    if settings.brain_bucket_seconds != 300:
        return False, "BRAIN_BUCKET_SECONDS must be 300 for reporting"
    if settings.brain_chunk_hard_tokens < settings.brain_chunk_target_tokens:
        return False, "BRAIN_CHUNK_HARD_TOKENS must be >= BRAIN_CHUNK_TARGET_TOKENS"
    if not 1 <= settings.brain_chunk_max_tweets <= 100:
        return False, "BRAIN_CHUNK_MAX_TWEETS must be between 1 and 100"
    if not 1 <= settings.brain_chunk_concurrency <= 8:
        return False, "BRAIN_CHUNK_CONCURRENCY must be between 1 and 8"
    if not 1 <= settings.brain_queue_batch_limit <= 5_000:
        return False, "BRAIN_QUEUE_BATCH_LIMIT must be between 1 and 5000"
    return True, None


def run_chronological_cycle(
    db_path: Path | str,
    settings: Settings,
    *,
    worker_id: str | None = None,
    render_report: bool = False,
    lane: str = "live",
    attach_social_evidence: bool = True,
    exact_historical_recovery_cohort_key: str | None = None,
) -> ChronologicalCycleResult:
    """Project and drain one event-time cohort from an explicit capacity lane.

    The live lane owns projection and platform-neutral social fallback. The
    historical lane processes accepted-but-aged X cohorts independently and
    materializes them without a live epoch id, so reducer retries cannot block
    current traffic.
    """
    safe_lane = str(lane or "").strip().lower()
    if safe_lane not in {"live", "historical"}:
        raise ValueError("lane must be live or historical")
    if exact_historical_recovery_cohort_key and safe_lane != "historical":
        raise ValueError("exact recovery cohort is only valid for the historical lane")
    cycle_started_at = time.perf_counter()
    if worker_id is None:
        from agent_analysis.agent_worker_loop import derive_worker_id

        worker_id = derive_worker_id(role_keys=(f"brain_{safe_lane}",))
    spans: list[RuntimeSpan] = []
    stage_started_at = time.perf_counter()
    allowed, reason = chronological_runtime_gate(settings)
    _append_span(spans, "runtime_gate", stage_started_at, allowed=allowed, reason=reason)
    if not allowed:
        _ensure_pipeline_stage_contract(spans, cycle_status="disabled", reason=reason)
        _append_span(spans, "cycle_total", cycle_started_at, status="disabled")
        return ChronologicalCycleResult(status="disabled", reason=reason, runtime_spans=tuple(spans))
    if safe_lane == "historical" and not settings.brain_historical_llm_recovery_enabled:
        reason = "historical_llm_recovery_requires_explicit_operator_enablement"
        _ensure_pipeline_stage_contract(spans, cycle_status="disabled", reason=reason)
        _append_span(
            spans,
            "cycle_total",
            cycle_started_at,
            status="disabled",
            lane=safe_lane,
        )
        return ChronologicalCycleResult(
            status="disabled",
            reason=reason,
            runtime_spans=tuple(spans),
        )
    stage_started_at = time.perf_counter()
    # Historical repair, expired-lease cleanup and media corrections have
    # dedicated workers.  Keeping explicit spans makes accidental regression
    # back into the live claim path observable.
    repaired_memory = None
    expired_chunk_recovery: dict[str, int] = {}
    media_corrections: tuple[dict[str, Any], ...] = ()
    _append_span(
        spans,
        "missing_parent_memory_repair",
        stage_started_at,
        status="external_lane",
        dispatch="brain-maintenance-worker",
    )
    _append_span(
        spans,
        "expired_chunk_recovery",
        time.perf_counter(),
        status="external_lane",
        dispatch="brain-maintenance-worker",
    )
    _append_span(
        spans,
        "media_corrections",
        time.perf_counter(),
        status="external_lane",
        dispatch="brain-correction-worker",
    )
    stage_started_at = time.perf_counter()
    if safe_lane == "live":
        projection = project_chronological_tweets(
            db_path,
            stream_key=settings.brain_queue_stream_key,
            batch_limit=settings.brain_queue_projection_batch_limit,
            bootstrap_mode=settings.brain_v2_bootstrap_mode,
            bootstrap_lookback_seconds=settings.brain_v2_bootstrap_lookback_seconds,
        )
        projection_payload = projection.to_dict()
    else:
        projection_payload = {
            "status": "external_lane",
            "lane": safe_lane,
            "reason": "projection_owned_by_live_lane",
        }
    _append_span(spans, "projection", stage_started_at, **projection_payload)
    stage_started_at = time.perf_counter()
    batch = claim_oldest_batch(
        db_path,
        worker_id=worker_id,
        stream_key=settings.brain_queue_stream_key,
        limit=settings.brain_queue_batch_limit,
        lease_seconds=settings.brain_v2_window_lease_seconds,
        max_attempts=settings.brain_chunk_max_attempts,
        max_event_age_seconds=settings.brain_v2_bootstrap_lookback_seconds,
        bucket_seconds=settings.brain_bucket_seconds,
        allowed_lateness_seconds=settings.social_evidence_allowed_lateness_seconds,
        require_live_media_readiness=settings.brain_live_media_admission_enabled,
        lane=safe_lane,
        exact_historical_recovery_cohort_key=exact_historical_recovery_cohort_key,
    )
    _append_span(
        spans,
        "cohort_claim",
        stage_started_at,
        claimed=batch is not None,
        cohort_key=getattr(batch, "cohort_key", None),
        lane=safe_lane,
    )
    if batch is not None:
        from agent_analysis._common.datetime_utils import parse_timestamp

        claimed_at = datetime.now(UTC)
        source_to_durable: list[int] = []
        durable_to_claim: list[int] = []
        for item in tuple(getattr(batch, "items", ()) or ()):
            event_at = parse_timestamp(item.get("event_created_at"))
            ingested_at = parse_timestamp(item.get("first_ingested_at"))
            if event_at is None or ingested_at is None:
                continue
            source_to_durable.append(max(0, int((ingested_at - event_at).total_seconds() * 1000)))
            durable_to_claim.append(max(0, int((claimed_at - ingested_at).total_seconds() * 1000)))
        if source_to_durable:
            spans.append(
                RuntimeSpan(
                    stage="source_to_durable",
                    elapsed_ms=_percentile_ms(source_to_durable, 0.95),
                    metadata=_latency_distribution(source_to_durable),
                )
            )
        if durable_to_claim:
            spans.append(
                RuntimeSpan(
                    stage="durable_to_fact",
                    elapsed_ms=_percentile_ms(durable_to_claim, 0.95),
                    metadata=_latency_distribution(durable_to_claim),
                )
            )
    social_only = batch is None
    stage_started_at = time.perf_counter()
    if batch is None:
        if safe_lane == "historical":
            reason = "no_historical_recovery_cohort"
            _ensure_pipeline_stage_contract(spans, cycle_status="idle", reason=reason)
            _append_span(spans, "cycle_total", cycle_started_at, status="idle")
            return ChronologicalCycleResult(
                status="idle",
                projection_result=projection_payload,
                repaired_memory=repaired_memory,
                expired_chunk_recovery=expired_chunk_recovery,
                media_corrections=media_corrections,
                runtime_spans=tuple(spans),
                reason=reason,
            )
        from agent_analysis.polling.social_evidence_pipeline import (
            materialize_oldest_social_window,
        )

        materialized = materialize_oldest_social_window(
            db_path,
            worker_id=worker_id,
            stream_key=settings.brain_queue_stream_key,
            graph_schema=settings.agent_graph_postgres_schema,
            bucket_seconds=settings.brain_bucket_seconds,
            allowed_lateness_seconds=settings.social_evidence_allowed_lateness_seconds,
            lease_seconds=settings.brain_v2_window_lease_seconds,
            max_attempts=settings.brain_chunk_max_attempts,
            max_event_age_seconds=settings.brain_v2_bootstrap_lookback_seconds,
            max_events=settings.brain_queue_batch_limit,
        )
        if materialized is None:
            reason = "no_closed_x_or_telegram_event_time_bucket"
            _ensure_pipeline_stage_contract(spans, cycle_status="idle", reason=reason)
            _append_span(spans, "cycle_total", cycle_started_at, status="idle")
            return ChronologicalCycleResult(
                status="idle",
                projection_result=projection_payload,
                repaired_memory=repaired_memory,
                expired_chunk_recovery=expired_chunk_recovery,
                media_corrections=media_corrections,
                runtime_spans=tuple(spans),
                reason=reason,
            )
    else:
        try:
            materialized = materialize_cohort_window(
                db_path,
                batch=batch,
                cycle_seconds=settings.brain_bucket_seconds,
                allow_multi_bucket_span=settings.brain_queue_stream_key.startswith("cognitive_current_shadow:"),
            )
            from agent_analysis.polling.social_evidence_pipeline import (
                attach_social_evidence_to_window,
            )

            attached_social = (
                attach_social_evidence_to_window(
                    db_path,
                    polling_window_id=materialized.polling_window_id,
                    worker_id=worker_id,
                    graph_schema=settings.agent_graph_postgres_schema,
                    max_events=settings.brain_queue_batch_limit,
                    lease_seconds=settings.brain_v2_window_lease_seconds,
                    max_attempts=settings.brain_chunk_max_attempts,
                )
                if attach_social_evidence
                else 0
            )
        except Exception as exc:
            finish_batch(
                db_path,
                cohort_key=batch.cohort_key,
                worker_id=worker_id,
                status="queued",
                max_attempts=settings.brain_chunk_max_attempts,
                error=f"materialize_social_attach:{type(exc).__name__}: {exc}",
            )
            raise
    _append_span(
        spans,
        "materialize_cohort_window",
        stage_started_at,
        polling_window_id=materialized.polling_window_id,
        tweet_count=materialized.tweet_count,
        social_only=social_only,
        attached_social=attached_social if not social_only else None,
    )
    stage_started_at = time.perf_counter()
    try:
        from agent_analysis.polling.brain_state_transition import (
            mark_transition_ready,
            register_window_transition,
        )

        transition_id = register_window_transition(
            db_path,
            stream_key=settings.brain_queue_stream_key,
            polling_window_id=materialized.polling_window_id,
        )
        historical_transition_marked = False
        if safe_lane == "historical":
            historical_transition_marked = mark_transition_ready(
                db_path,
                stream_key=settings.brain_queue_stream_key,
                polling_window_id=materialized.polling_window_id,
                reducer_finding_id=None,
                input_fingerprint=materialized.input_fingerprint,
                transition_kind="no_change",
            )
        _append_span(
            spans,
            "state_transition_register",
            stage_started_at,
            transition_id=transition_id,
            polling_window_id=materialized.polling_window_id,
            lane=safe_lane,
            historical_audit_only=safe_lane == "historical",
            historical_transition_marked=historical_transition_marked,
        )
        stage_started_at = time.perf_counter()
        layout = reconcile_window_chunks(
            db_path,
            polling_window_id=materialized.polling_window_id,
            target_tokens=settings.brain_chunk_target_tokens,
            hard_tokens=settings.brain_chunk_hard_tokens,
            max_tweets_per_chunk=settings.brain_chunk_max_tweets,
            max_chunks_per_cycle=settings.brain_max_chunks_per_bucket,
            graph_schema=settings.agent_graph_postgres_schema,
        )
    except Exception as exc:
        _finish_cycle_ledgers(
            db_path,
            batch=batch,
            materialized=materialized,
            worker_id=worker_id,
            status="queued",
            graph_schema=settings.agent_graph_postgres_schema,
            max_attempts=settings.brain_chunk_max_attempts,
            error=f"register_or_chunk_layout:{type(exc).__name__}: {exc}",
        )
        raise
    _append_span(
        spans,
        "chunk_layout",
        stage_started_at,
        chunk_count=len(layout.chunk_ids),
        target_tokens=settings.brain_chunk_target_tokens,
        hard_tokens=settings.brain_chunk_hard_tokens,
        max_tweets_per_chunk=settings.brain_chunk_max_tweets,
    )
    results: list[dict[str, Any]] = []
    try:
        stage_started_at = time.perf_counter()
        from agent_analysis.agent_graph.polling_graph import run_polling_state_graph

        claimed_chunks: list[dict[str, Any]] = []
        for _ in layout.chunk_ids:
            claimed = claim_next_chunk(
                db_path,
                worker_id=worker_id,
                lease_seconds=settings.brain_v2_window_lease_seconds,
                max_attempts=settings.brain_chunk_max_attempts,
                stream_key=settings.brain_queue_stream_key,
                polling_window_id=materialized.polling_window_id,
            )
            if claimed is None:
                break
            chunk_id = int(claimed["id"])
            window_id = int(claimed["polling_window_id"])
            if window_id != materialized.polling_window_id:
                finish_chunk(
                    db_path,
                    chunk_id,
                    worker_id=worker_id,
                    status="queued",
                    error="chronological claim crossed cohort boundary",
                )
                raise RuntimeError("chronological chunk claim crossed cohort boundary")
            claimed_chunks.append(claimed)
        _append_span(
            spans,
            "claim_chunks",
            stage_started_at,
            claimed_chunks=len(claimed_chunks),
            expected_chunks=len(layout.chunk_ids),
        )
        stage_started_at = time.perf_counter()
        results = _run_claimed_chunks(
            db_path,
            settings=settings,
            lane=safe_lane,
            batch_key=materialized.cohort_key,
            worker_id=worker_id,
            render_report=render_report,
            claimed_chunks=claimed_chunks,
            runner=run_polling_state_graph,
        )
        _append_span(
            spans,
            "run_chunks",
            stage_started_at,
            chunk_results=len(results),
            analyzed=sum(1 for result in results if result.get("status") == "analyzed"),
            failed=sum(1 for result in results if result.get("status") == "failed"),
        )
        _append_chunk_stage_summaries(spans, results)
    except Exception as exc:
        _finish_cycle_ledgers(
            db_path,
            batch=batch,
            materialized=materialized,
            worker_id=worker_id,
            status="queued",
            graph_schema=settings.agent_graph_postgres_schema,
            max_attempts=settings.brain_chunk_max_attempts,
            error=f"{type(exc).__name__}: {exc}",
        )
        _ensure_pipeline_stage_contract(spans, cycle_status="queued", reason=f"{type(exc).__name__}: {exc}")
        raise

    stage_started_at = time.perf_counter()
    statuses = _chunk_statuses(db_path, polling_window_id=materialized.polling_window_id)
    _append_span(spans, "chunk_statuses", stage_started_at, **statuses)
    ledger_status = _cohort_ledger_status(statuses)
    retry_errors = [
        str(result.get("error") or "").strip()
        for result in results
        if result.get("status") not in {"analyzed", "skipped"} and str(result.get("error") or "").strip()
    ]
    media_dependency_only = (
        bool(results)
        and any(result.get("status") == "deferred_media" for result in results)
        and all(result.get("status") in {"analyzed", "skipped", "deferred_media"} for result in results)
    )
    # A provider-capacity deferral (rate limit, cold start, daily limit) is not a
    # model failure: the chunk keeps its retry clock and the cohort must not burn
    # an attempt, otherwise three rate limits turn fresh work into dead ledger
    # rows whose window nobody revisits (production 2026-09-05..08: 148 chunks).
    capacity_deferral_only = (
        bool(results)
        and any(result.get("status") == "deferred_capacity" for result in results)
        and all(
            result.get("status") in {"analyzed", "skipped", "deferred_media", "deferred_capacity"} for result in results
        )
    )
    batch_error = None
    if ledger_status in {"queued", "dead", "failed"}:
        if retry_errors:
            batch_error = "chunk_retry:" + " | ".join(dict.fromkeys(retry_errors))[:560]
        else:
            batch_error = f"chunk_retry: status={ledger_status}; chunks={statuses}"
    finding_ids = [int(result["llm_finding_id"]) for result in results if result.get("llm_finding_id")]
    parent_payload = None
    memory_payload = None
    transition_payload: dict[str, Any] | None = None
    if ledger_status in {"analyzed", "skipped"}:
        try:
            stage_started_at = time.perf_counter()
            from agent_analysis.polling.synthesis import persist_parent_join

            parent = persist_parent_join(
                db_path,
                polling_window_id=materialized.polling_window_id,
                synthesis_max_children=settings.brain_synthesis_max_children,
                settings=settings,
            )
            _append_span(
                spans,
                "parent_join",
                stage_started_at,
                status=parent.status,
                parent_finding_id=parent.parent_finding_id,
            )
        except Exception as exc:  # noqa: BLE001 - chunks/facts remain the source of truth.
            parent = None
            parent_payload = {
                "polling_window_id": materialized.polling_window_id,
                "status": "failed_open",
                "created": False,
                "input_fingerprint": None,
                "child_finding_ids": finding_ids,
                "parent_finding_id": None,
                "reason": f"parent_join_error:{type(exc).__name__}",
            }
            _append_span(
                spans,
                "parent_join",
                stage_started_at,
                status="failed_open",
                error=f"{type(exc).__name__}: {exc}"[:600],
            )
        else:
            if parent is not None:
                if (
                    settings.brain_conveyor_v4_enabled
                    and parent.parent_finding_id is not None
                    and parent.status in {"deterministic_joined", "semantic_reduced"}
                ):
                    stage_started_at = time.perf_counter()
                    from agent_analysis.polling.synthesis import persist_global_semantic_reduce

                    try:
                        parent = persist_global_semantic_reduce(
                            db_path,
                            polling_window_id=materialized.polling_window_id,
                            deterministic_parent_finding_id=parent.parent_finding_id,
                            settings=settings,
                            execute_inline=False,
                        )
                    except Exception as exc:  # noqa: BLE001 - deterministic parent is already valid.
                        _append_span(
                            spans,
                            "narrative_reduce",
                            stage_started_at,
                            enabled=True,
                            status="failed_open",
                            parent_finding_id=parent.parent_finding_id,
                            error=f"{type(exc).__name__}: {exc}"[:600],
                        )
                    else:
                        _append_span(
                            spans,
                            "narrative_reduce",
                            stage_started_at,
                            enabled=True,
                            status=parent.status,
                            parent_finding_id=parent.parent_finding_id,
                            reason=parent.reason,
                        )
                else:
                    _append_span(
                        spans,
                        "narrative_reduce",
                        time.perf_counter(),
                        enabled=False,
                        status=getattr(parent, "status", None),
                    )
                parent_payload = parent.to_dict()
                stage_started_at = time.perf_counter()
                from agent_analysis.polling.brain_state_transition import mark_transition_ready

                if safe_lane == "historical":
                    transition_payload = {
                        "status": "historical_audit_only",
                        "transition_id": transition_id,
                        "marked": historical_transition_marked,
                        "reducer_status": parent.status,
                    }
                elif parent.status == "semantic_reduced" and parent.parent_finding_id is not None:
                    marked = mark_transition_ready(
                        db_path,
                        stream_key=settings.brain_queue_stream_key,
                        polling_window_id=materialized.polling_window_id,
                        reducer_finding_id=parent.parent_finding_id,
                        input_fingerprint=getattr(parent, "input_fingerprint", None),
                        transition_kind="semantic",
                    )
                    transition_payload = {
                        "status": "ready",
                        "transition_id": transition_id,
                        "marked": marked,
                    }
                elif parent.status == "semantic_degraded":
                    marked = mark_transition_ready(
                        db_path,
                        stream_key=settings.brain_queue_stream_key,
                        polling_window_id=materialized.polling_window_id,
                        reducer_finding_id=parent.parent_finding_id,
                        input_fingerprint=getattr(parent, "input_fingerprint", None),
                        transition_kind="degraded",
                    )
                    transition_payload = {
                        "status": "degraded",
                        "transition_id": transition_id,
                        "marked": marked,
                    }
                elif parent.status == "deterministic_joined" and not settings.brain_conveyor_v4_enabled:
                    marked = mark_transition_ready(
                        db_path,
                        stream_key=settings.brain_queue_stream_key,
                        polling_window_id=materialized.polling_window_id,
                        reducer_finding_id=parent.parent_finding_id,
                        input_fingerprint=getattr(parent, "input_fingerprint", None),
                        transition_kind="no_change",
                    )
                    transition_payload = {
                        "status": "no_change",
                        "transition_id": transition_id,
                        "marked": marked,
                    }
                else:
                    transition_payload = {
                        "status": "waiting_reducer_retry",
                        "transition_id": transition_id,
                        "reducer_status": parent.status,
                        "reducer_reason": parent.reason,
                    }
                memory_payload = (
                    {
                        "status": "historical_audit_only",
                        "transition_id": transition_id,
                        "transition_status": transition_payload["status"],
                    }
                    if safe_lane == "historical"
                    else {
                        "status": "ordered_outbox",
                        "transition_id": transition_id,
                        "transition_status": transition_payload["status"],
                    }
                )
                _append_span(
                    spans,
                    "memory_writeback",
                    stage_started_at,
                    enabled=bool(settings.brain_v2_memory_writeback_enabled),
                    status="external_lane",
                    dispatch="brain-state-publisher-worker",
                    transition_status=transition_payload["status"],
                )
    if safe_lane == "historical" and ledger_status in {"analyzed", "skipped"} and transition_payload is None:
        transition_payload = {
            "status": "historical_audit_only",
            "transition_id": transition_id,
            "marked": historical_transition_marked,
        }
        memory_payload = {
            "status": "historical_audit_only",
            "transition_id": transition_id,
            "transition_status": transition_payload["status"],
        }
    if ledger_status in {"analyzed", "skipped"} and transition_payload is None:
        # Parent synthesis failed open or produced no semantic result.  Record a
        # terminal degraded transition so later windows cannot be blocked
        # forever behind a row that no retry lane can repair.
        from agent_analysis.polling.brain_state_transition import mark_transition_ready

        marked = mark_transition_ready(
            db_path,
            stream_key=settings.brain_queue_stream_key,
            polling_window_id=materialized.polling_window_id,
            reducer_finding_id=None,
            input_fingerprint=None,
            transition_kind="degraded",
        )
        transition_payload = {
            "status": "degraded_parent_unavailable",
            "transition_id": transition_id,
            "marked": marked,
        }
        memory_payload = {
            "status": "ordered_outbox",
            "transition_id": transition_id,
            "transition_status": transition_payload["status"],
        }
        _append_span(
            spans,
            "memory_writeback",
            time.perf_counter(),
            enabled=bool(settings.brain_v2_memory_writeback_enabled),
            status="external_lane",
            dispatch="brain-state-publisher-worker",
            transition_status=transition_payload["status"],
        )
    try:
        if ledger_status in {"analyzed", "skipped"}:
            _append_span(
                spans,
                "report_composer",
                time.perf_counter(),
                status="parent_available"
                if parent_payload and parent_payload.get("parent_finding_id")
                else "fallback_only",
            )
        stage_started_at = time.perf_counter()
        _finish_cycle_ledgers(
            db_path,
            batch=batch,
            materialized=materialized,
            worker_id=worker_id,
            status=ledger_status,
            graph_schema=settings.agent_graph_postgres_schema,
            max_attempts=settings.brain_chunk_max_attempts,
            llm_finding_id=finding_ids[-1] if finding_ids else None,
            error=batch_error,
            consume_attempt=not (media_dependency_only or capacity_deferral_only),
        )
        _append_span(spans, "finish_batch", stage_started_at, status=ledger_status)
    except Exception as exc:
        _finish_cycle_ledgers(
            db_path,
            batch=batch,
            materialized=materialized,
            worker_id=worker_id,
            status="queued",
            graph_schema=settings.agent_graph_postgres_schema,
            max_attempts=settings.brain_chunk_max_attempts,
            error=f"finish_batch:{type(exc).__name__}: {exc}",
        )
        raise
    _ensure_pipeline_stage_contract(spans, cycle_status=ledger_status, reason=batch_error)
    _append_span(spans, "cycle_total", cycle_started_at, status=ledger_status)
    batch_items = tuple(getattr(batch, "items", ()) or ()) if batch is not None else ()
    try:
        from agent_analysis.pipeline_stage_telemetry import record_pipeline_stage_samples

        record_pipeline_stage_samples(
            db_path,
            stream_key=settings.brain_queue_stream_key,
            stream_epoch_id=(
                str(batch_items[0].get("stream_epoch_id") or "") if batch_items and safe_lane == "live" else None
            )
            or None,
            polling_window_id=materialized.polling_window_id,
            cohort_key=materialized.cohort_key,
            worker_id=worker_id,
            spans=spans,
        )
    except Exception:
        # Stage telemetry is fail-open; canonical evidence and leases are not.
        pass
    return ChronologicalCycleResult(
        status=ledger_status,
        projection_result=projection_payload,
        cohort_key=materialized.cohort_key,
        polling_window_id=materialized.polling_window_id,
        tweet_count=materialized.tweet_count,
        chunk_results=tuple(results),
        parent_result=parent_payload,
        memory_result=memory_payload,
        repaired_memory=repaired_memory,
        expired_chunk_recovery=expired_chunk_recovery,
        media_corrections=media_corrections,
        runtime_spans=tuple(spans),
    )


def _percentile_ms(values: list[int], percentile: float) -> int:
    if not values:
        return 0
    ordered = sorted(max(0, int(value)) for value in values)
    index = min(
        len(ordered) - 1,
        max(0, int(round((len(ordered) - 1) * percentile))),
    )
    return ordered[index]


def _latency_distribution(values: list[int]) -> dict[str, Any]:
    return {
        "samples": len(values),
        "p50_ms": _percentile_ms(values, 0.50),
        "p95_ms": _percentile_ms(values, 0.95),
        "p99_ms": _percentile_ms(values, 0.99),
        "max_ms": max(values) if values else 0,
    }


def _finish_cycle_ledgers(
    db_path: Path | str,
    *,
    batch: Any | None,
    materialized: Any,
    worker_id: str,
    status: str,
    graph_schema: str,
    max_attempts: int,
    llm_finding_id: int | None = None,
    error: str | None = None,
    consume_attempt: bool = True,
) -> None:
    """Release both native-X and platform-neutral leases for one window."""

    if batch is not None:
        finish_batch(
            db_path,
            cohort_key=batch.cohort_key,
            worker_id=worker_id,
            status=status,
            max_attempts=max_attempts,
            llm_finding_id=llm_finding_id,
            error=error,
            consume_attempt=consume_attempt,
        )
    from agent_analysis.polling.social_evidence_pipeline import (
        finish_window_social_evidence,
    )

    finish_window_social_evidence(
        db_path,
        polling_window_id=int(materialized.polling_window_id),
        worker_id=worker_id,
        status=status,
        graph_schema=graph_schema,
        error=error,
        max_attempts=max_attempts,
        consume_attempt=consume_attempt,
    )


def _chunk_start_spacing_seconds() -> float:
    return random.uniform(0.3, 0.7)


def _run_claimed_chunks(
    db_path: Path | str,
    *,
    settings: Settings,
    lane: str,
    batch_key: str,
    worker_id: str,
    render_report: bool,
    claimed_chunks: list[dict[str, Any]],
    runner: Callable[..., Any],
) -> list[dict[str, Any]]:
    """Run already-leased chunks concurrently while preserving result order."""
    if not claimed_chunks:
        return []
    safe_lane = str(lane or "").strip().lower()
    if safe_lane not in {"live", "historical"}:
        raise ValueError("lane must be live or historical")
    from agent_analysis.queue_reliability import current_lane_concurrency

    max_workers = min(
        current_lane_concurrency(
            db_path,
            lane="llm",
            default=int(settings.brain_chunk_concurrency),
        ),
        len(claimed_chunks),
    )

    start_lock = Lock()
    next_start = 0.0

    def pace_start() -> None:
        # Space actual runner admissions, including replacements of finished
        # chunks. A common clock prevents independent random sleeps from bunching.
        nonlocal next_start
        if max_workers <= 1:
            return
        with start_lock:
            delay = next_start - time.monotonic()
            if delay > 0:
                time.sleep(delay)
            next_start = time.monotonic() + _chunk_start_spacing_seconds()

    def process(claimed: dict[str, Any]) -> dict[str, Any]:
        chunk_id = int(claimed["id"])
        window_id = int(claimed["polling_window_id"])
        runner_settings = settings
        if str(claimed.get("last_error") or "") in RETRYABLE_MODEL_TERMINALS:
            attempt_count = max(1, int(claimed.get("attempt_count") or 1))
            retry_max_tokens = min(
                8_000,
                int(settings.brain_live_fact_max_tokens) * attempt_count,
            )
            if retry_max_tokens > int(settings.brain_live_fact_max_tokens):
                runner_settings = settings.model_copy(update={"brain_live_fact_max_tokens": retry_max_tokens})
        spans: list[RuntimeSpan] = []
        chunk_started_at = time.perf_counter()

        def cognitive_lease_lost(payload: dict[str, Any], *, attempted_status: str) -> dict[str, Any]:
            _append_span(
                spans,
                "finish_chunk",
                time.perf_counter(),
                status="lease_lost",
                attempted_status=attempted_status,
                mutated=False,
            )
            payload["status"] = "lease_lost"
            payload["parse_ok"] = False
            payload["error"] = "cognitive_chunk_lease_lost"
            payload["worker_runtime_spans"] = _span_dicts(spans)
            return payload

        try:
            media_readiness = None
            media_admission_enabled = bool(
                settings.brain_media_readiness_enabled
                and (safe_lane == "historical" or settings.brain_live_media_admission_enabled)
            )
            if media_admission_enabled:
                stage_started_at = time.perf_counter()
                from agent_analysis.polling.media_readiness import prepare_chunk_media

                media_readiness = prepare_chunk_media(
                    db_path,
                    settings=settings,
                    polling_window_chunk_id=chunk_id,
                )
                _append_span(
                    spans,
                    "media_wait",
                    stage_started_at,
                    enabled=True,
                    **media_readiness.to_dict(),
                )
                if media_readiness.pending_after > 0:
                    error = f"media_dependency_pending:{media_readiness.pending_after}/{media_readiness.media_assets}"
                    finished = finish_chunk(
                        db_path,
                        chunk_id,
                        worker_id=worker_id,
                        status="queued",
                        error=error,
                        consume_attempt=False,
                    )
                    if not finished:
                        raise RuntimeError(f"chunk {chunk_id} media dependency lease could not be released")
                    _append_span(
                        spans,
                        "chunk_total",
                        chunk_started_at,
                        status="deferred_media",
                    )
                    return {
                        "status": "deferred_media",
                        "polling_window_id": window_id,
                        "polling_window_chunk_id": chunk_id,
                        "llm_finding_id": None,
                        "error": error,
                        "media_readiness": media_readiness.to_dict(),
                        "worker_runtime_spans": _span_dicts(spans),
                    }
            else:
                _append_span(
                    spans,
                    "media_wait",
                    time.perf_counter(),
                    enabled=False,
                    lane=safe_lane,
                    reason=(
                        "live_text_first_async_media_correction"
                        if safe_lane == "live" and settings.brain_media_readiness_enabled
                        else "media_readiness_disabled"
                    ),
                )
            stage_started_at = time.perf_counter()
            if settings.brain_cognitive_material_stage_enabled:
                from agent_analysis.agent_graph.polling_graph import (
                    PollingGraphRunResult,
                    resume_cognitive_material_chunk_result,
                )
                from agent_analysis.cognitive_material_runtime import (
                    RunCognitiveMaterialRuntimeStageV1,
                    run_cognitive_material_runtime_stage,
                )

                cognitive = run_cognitive_material_runtime_stage(
                    db_path,
                    RunCognitiveMaterialRuntimeStageV1(
                        mode="pre_gateway_resume",
                        polling_window_id=window_id,
                        polling_window_chunk_id=chunk_id,
                        lease_owner_id=worker_id,
                    ),
                    settings=settings,
                )
                if cognitive.disposition == "continue_gateway":
                    pace_start()
                    result = runner(
                        db_path=str(db_path),
                        settings=runner_settings,
                        worker_id=f"{worker_id}:cohort:{batch_key}:chunk:{chunk_id}",
                        lease_owner_id=worker_id,
                        render_report=render_report,
                        polling_window_id=window_id,
                        polling_window_chunk_id=chunk_id,
                        window_mode="fixed_bucket_v2",
                    )
                elif cognitive.disposition == "runtime_success":
                    if cognitive.fact_extraction_id is None or cognitive.llm_finding_id is None:
                        raise RuntimeError("successful cognitive resume omitted control-flow ids")
                    result = resume_cognitive_material_chunk_result(
                        str(db_path),
                        settings=settings,
                        polling_window_id=window_id,
                        polling_window_chunk_id=chunk_id,
                        fact_extraction_id=cognitive.fact_extraction_id,
                        llm_finding_id=cognitive.llm_finding_id,
                        runtime_telemetry=cognitive.safe_telemetry(),
                    )
                else:
                    result = PollingGraphRunResult(
                        status=(
                            "cognitive_retryable_storage"
                            if cognitive.disposition == "retryable_storage"
                            else "cognitive_internal_error"
                            if cognitive.disposition == "internal_error"
                            else "cognitive_failed"
                        ),
                        polling_window_id=window_id,
                        polling_window_chunk_id=chunk_id,
                        llm_finding_id=cognitive.llm_finding_id,
                        parse_ok=False,
                        error=cognitive.reason_code,
                        runtime_spans=[
                            {
                                "stage": "cognitive_material",
                                "elapsed_ms": 0,
                                "metadata": cognitive.safe_telemetry(),
                            }
                        ],
                    )
            else:
                _append_span(
                    spans,
                    "cognitive_material",
                    stage_started_at,
                    terminal="stage_disabled",
                    disposition="continue_gateway",
                    reason_code="stage_disabled",
                    provider_calls=0,
                )
                pace_start()
                result = runner(
                    db_path=str(db_path),
                    settings=runner_settings,
                    worker_id=f"{worker_id}:cohort:{batch_key}:chunk:{chunk_id}",
                    render_report=render_report,
                    polling_window_id=window_id,
                    polling_window_chunk_id=chunk_id,
                    window_mode="fixed_bucket_v2",
                )
            _append_span(
                spans,
                "graph_runner",
                stage_started_at,
                status=getattr(result, "status", None),
                parse_ok=getattr(result, "parse_ok", None),
                llm_finding_id=getattr(result, "llm_finding_id", None),
            )
            _append_span(
                spans,
                "validation_repair",
                time.perf_counter(),
                status=getattr(result, "status", None),
                parse_ok=getattr(result, "parse_ok", None),
                model=getattr(result, "model", None),
                llm_finding_id=getattr(result, "llm_finding_id", None),
                recovered_by_fallback=getattr(result, "model", None) == "deterministic-python",
            )
            # Serialize before releasing the lease.  If a custom/test runner
            # returns an invalid result object, the chunk must take the normal
            # failure path while this worker still owns it; otherwise the
            # exception handler would attempt to finish an already-terminal
            # chunk for a second time.
            payload = result.to_dict()
            if not isinstance(payload, dict):
                raise TypeError("polling graph result payload is not a dict")
            _append_graph_runtime_spans(spans, payload)
            if media_readiness is not None:
                payload["media_readiness"] = media_readiness.to_dict()

            result_status = str(getattr(result, "status", "") or "")
            if result_status == "deferred_capacity":
                error = str(getattr(result, "error", None) or "provider_unavailable")[:600]
                from agent_analysis.provider_failure import provider_retry_at

                retry_at = provider_retry_at(error)
                finished = finish_chunk(
                    db_path,
                    chunk_id,
                    worker_id=worker_id,
                    status="queued",
                    error=error,
                    consume_attempt=False,
                    retry_at=retry_at,
                )
                if not finished:
                    raise RuntimeError(f"chunk {chunk_id} capacity defer lost its lease")
                _append_span(
                    spans,
                    "finish_chunk",
                    time.perf_counter(),
                    status="queued",
                    consume_attempt=False,
                    reason=error,
                    retry_at=retry_at.isoformat(),
                )
                payload["status"] = "deferred_capacity"
                payload["error"] = error
                payload["worker_runtime_spans"] = _span_dicts(spans)
                return payload
            if result_status == "retryable_failure":
                error = str(getattr(result, "error", None) or "provider_execution_failed")[:600]
                from agent_analysis.provider_failure import provider_retry_at

                retry_at = provider_retry_at(error)
                next_status = _retry_status(claimed, settings=settings)
                finished = finish_chunk(
                    db_path,
                    chunk_id,
                    worker_id=worker_id,
                    status=next_status,
                    error=error,
                    retry_at=retry_at if next_status == "queued" else None,
                )
                if not finished:
                    raise RuntimeError(f"chunk {chunk_id} retry lost its lease")
                _append_span(
                    spans,
                    "finish_chunk",
                    time.perf_counter(),
                    status=next_status,
                    consume_attempt=True,
                    reason=error,
                    retry_at=retry_at.isoformat() if next_status == "queued" else None,
                )
                payload["status"] = next_status
                payload["error"] = error
                payload["worker_runtime_spans"] = _span_dicts(spans)
                return payload
            if result_status == "cognitive_retryable_storage":
                error = str(getattr(result, "error", None) or "cognitive_storage_retry")[:600]
                next_status = _retry_status(claimed, settings=settings)
                finished = finish_chunk(
                    db_path,
                    chunk_id,
                    worker_id=worker_id,
                    status=next_status,
                    error=error,
                )
                if not finished:
                    return cognitive_lease_lost(payload, attempted_status=next_status)
                _append_span(
                    spans,
                    "finish_chunk",
                    time.perf_counter(),
                    status=next_status,
                    consume_attempt=True,
                    reason=error,
                    retry_kind="provider_free_storage",
                )
                payload["status"] = next_status
                payload["error"] = error
                payload["worker_runtime_spans"] = _span_dicts(spans)
                return payload
            if result_status in {"cognitive_failed", "cognitive_internal_error"}:
                error = str(
                    getattr(result, "error", None)
                    or (
                        "cognitive_internal_error"
                        if result_status == "cognitive_internal_error"
                        else "cognitive_failed"
                    )
                )[:600]
                owner_reason = None
                for source_span in payload.get("runtime_spans", []):
                    if source_span.get("stage") == "cognitive_material":
                        owner_reason = source_span.get("metadata", {}).get("reason_code")
                finished = finish_chunk(
                    db_path,
                    chunk_id,
                    worker_id=worker_id,
                    status="failed",
                    llm_finding_id=None,
                    error=error,
                    error_reason_code=owner_reason,
                )
                if not finished:
                    return cognitive_lease_lost(payload, attempted_status="failed")
                _append_span(
                    spans,
                    "finish_chunk",
                    time.perf_counter(),
                    status="failed",
                    reason=error,
                    retry_kind="provider_free_deterministic",
                )
                payload["original_graph_status"] = result_status
                payload["status"] = "failed"
                payload["llm_finding_id"] = None
                payload["parse_ok"] = False
                payload["error"] = error
                payload["fail_visible_reason"] = error
                payload["worker_runtime_spans"] = _span_dicts(spans)
                return payload
            if result_status not in {"analyzed", "skipped"}:
                # Strict current-chunk failures remain fail visible. Converting
                # rejected model output into a deterministic finding would
                # silently restore the retired semantic fallback.
                error = str(
                    getattr(result, "error", None)
                    or payload.get("error")
                    or f"polling graph returned non-terminal status {result_status or '<missing>'}"
                )[:600]
                if error in RETRYABLE_MODEL_TERMINALS:
                    next_status = _retry_status(claimed, settings=settings)
                    finished = finish_chunk(
                        db_path,
                        chunk_id,
                        worker_id=worker_id,
                        status=next_status,
                        llm_finding_id=None,
                        error=error,
                    )
                    if not finished:
                        raise RuntimeError(f"chunk {chunk_id} retryable model terminal lost its lease")
                    _append_span(
                        spans,
                        "finish_chunk",
                        time.perf_counter(),
                        status=next_status,
                        consume_attempt=True,
                        reason=error,
                        retry_kind="bounded_model_terminal",
                    )
                    _append_span(
                        spans,
                        "chunk_total",
                        chunk_started_at,
                        status=next_status,
                    )
                    payload["original_graph_status"] = result_status or None
                    payload["original_graph_error"] = error
                    payload["status"] = next_status
                    payload["llm_finding_id"] = None
                    payload["parse_ok"] = False
                    payload["error"] = error
                    payload["retryable_terminal"] = error
                    payload["worker_runtime_spans"] = _span_dicts(spans)
                    return payload
                _append_span(
                    spans,
                    "fact_extraction",
                    chunk_started_at,
                    status="held_fail_visible",
                    error=error,
                    polling_window_id=window_id,
                    polling_window_chunk_id=chunk_id,
                )
                _append_span(
                    spans,
                    "validation_repair",
                    time.perf_counter(),
                    status="held_fail_visible",
                    parse_ok=False,
                    recovered_by_fallback=False,
                    polling_window_id=window_id,
                    polling_window_chunk_id=chunk_id,
                )
                stage_started_at = time.perf_counter()
                finished = finish_chunk(
                    db_path,
                    chunk_id,
                    worker_id=worker_id,
                    status="failed",
                    llm_finding_id=None,
                    error=error,
                )
                if not finished:
                    raise RuntimeError(f"chunk {chunk_id} fail-visible release lost its lease")
                _append_span(spans, "finish_chunk", stage_started_at, status="failed")
                _append_span(spans, "chunk_total", chunk_started_at, status="failed")
                payload["original_graph_status"] = result_status or None
                payload["original_graph_error"] = error
                payload["status"] = "failed"
                payload["llm_finding_id"] = None
                payload["parse_ok"] = False
                payload["error"] = error
                payload["fail_visible_reason"] = error
                payload["worker_runtime_spans"] = _span_dicts(spans)
                return payload

            chunk_status = result_status
            payload["worker_runtime_spans"] = _span_dicts(spans)
            stage_started_at = time.perf_counter()
            finished = finish_chunk(
                db_path,
                chunk_id,
                worker_id=worker_id,
                status=chunk_status,
                llm_finding_id=result.llm_finding_id,
                error=result.error,
            )
            if not finished:
                if settings.brain_cognitive_material_stage_enabled:
                    return cognitive_lease_lost(payload, attempted_status=chunk_status)
                raise RuntimeError(f"chunk {chunk_id} lease ownership was lost before finish")
            _append_span(spans, "finish_chunk", stage_started_at, status=chunk_status)
            _append_span(spans, "chunk_total", chunk_started_at, status=chunk_status)
            payload["worker_runtime_spans"] = _span_dicts(spans)
            return payload
        except Exception as exc:
            error = f"{type(exc).__name__}: {exc}"[:600]
            _append_span(
                spans,
                "fact_extraction",
                chunk_started_at,
                status="worker_exception",
                error=error,
                polling_window_id=window_id,
                polling_window_chunk_id=chunk_id,
            )
            from agent_analysis.provider_failure import (
                PROVIDER_EXECUTION_FAILED,
                classify_provider_failure,
                provider_retry_at,
            )

            provider_failure = classify_provider_failure(error)
            if provider_failure != PROVIDER_EXECUTION_FAILED:
                retry_at = provider_retry_at(provider_failure)
                finished = finish_chunk(
                    db_path,
                    chunk_id,
                    worker_id=worker_id,
                    status="queued",
                    error=provider_failure,
                    consume_attempt=False,
                    retry_at=retry_at,
                )
                if not finished:
                    raise RuntimeError(f"chunk {chunk_id} provider defer lost its lease") from exc
                _append_span(
                    spans,
                    "chunk_exception",
                    chunk_started_at,
                    status="queued",
                    provider_failure=provider_failure,
                    consume_attempt=False,
                    retry_at=retry_at.isoformat(),
                )
                return {
                    "status": "deferred_capacity",
                    "polling_window_id": window_id,
                    "polling_window_chunk_id": chunk_id,
                    "llm_finding_id": None,
                    "error": provider_failure,
                    "worker_runtime_spans": _span_dicts(spans),
                }
            finished = finish_chunk(
                db_path,
                chunk_id,
                worker_id=worker_id,
                status="failed",
                error=error,
            )
            if not finished:
                raise RuntimeError(f"chunk {chunk_id} failed and its lease could not be released") from exc
            _append_span(
                spans,
                "chunk_exception",
                chunk_started_at,
                status="failed",
                error=error,
                recovered=False,
            )
            return {
                "status": "failed",
                "polling_window_id": window_id,
                "polling_window_chunk_id": chunk_id,
                "llm_finding_id": None,
                "parse_ok": False,
                "error": error,
                "request_count": None,
                "request_count_coverage": "unknown",
                "unknown_attempt_failure_count": 1,
                "worker_runtime_spans": _span_dicts(spans),
            }

    with ThreadPoolExecutor(max_workers=max_workers, thread_name_prefix="brain-chunk") as executor:
        return list(executor.map(process, claimed_chunks))


def _retry_status(claimed: dict[str, Any], *, settings: Settings) -> str:
    return "dead" if int(claimed.get("attempt_count") or 0) >= settings.brain_chunk_max_attempts else "queued"


def _chunk_statuses(db_path: Path | str, *, polling_window_id: int) -> dict[str, int]:
    conn = connect(db_path)
    try:
        rows = conn.execute(
            """SELECT status, COUNT(*) AS count FROM polling_window_chunk
                WHERE polling_window_id = ? GROUP BY status""",
            (polling_window_id,),
        ).fetchall()
        return {str(row["status"]): int(row["count"] or 0) for row in rows}
    finally:
        conn.close()


def _cohort_ledger_status(statuses: dict[str, int]) -> str:
    """Select a fail-visible parent status from durable child states."""

    if statuses.get("dead", 0):
        return "dead"
    if statuses.get("queued", 0) or statuses.get("running", 0):
        return "queued"
    if statuses.get("failed", 0):
        return "failed"
    if statuses.get("analyzed", 0):
        return "analyzed"
    return "skipped"


def _write_parent_memory(
    db_path: Path | str,
    *,
    settings: Settings,
    polling_window_id: int,
    parent_finding_id: int,
) -> dict[str, Any]:
    from agent_analysis._common.datetime_utils import utcnow
    from agent_analysis.polling.memory_writeback import write_window_analysis_memory
    from agent_analysis.polling.projected_aggregate import build_projected_evidence_pack

    conn = connect(db_path)
    try:
        row = conn.execute(
            """SELECT output_json, model, prompt_version, created_at, pass_role
                 FROM llm_finding WHERE id = ? AND polling_window_id = ?
                   AND pass_role = 'global_reduce' AND parse_ok = 1""",
            (parent_finding_id, polling_window_id),
        ).fetchone()
    finally:
        conn.close()
    if row is None:
        raise RuntimeError("grounded parent finding missing for memory writeback")
    finding = row["output_json"]
    if isinstance(finding, str):
        finding = json.loads(finding)
    if not isinstance(finding, dict):
        raise RuntimeError("deterministic parent finding is not a JSON object")
    if isinstance(finding.get("narrative_reduce_degraded"), dict):
        raise RuntimeError("degraded reducer output is not eligible for semantic memory writeback")
    created_at_iso = _iso_created_at(row["created_at"] or utcnow())
    evidence_pack = build_projected_evidence_pack(db_path, polling_window_id=polling_window_id)
    from agent_analysis.external_token_evidence import attach_external_token_evidence

    evidence_pack = attach_external_token_evidence(
        settings,
        db_path,
        evidence_pack,
        max_mints=3,
        allow_fetch=False,
    )
    result = write_window_analysis_memory(
        db_path,
        settings,
        source_finding_id=parent_finding_id,
        polling_window_id=polling_window_id,
        finding=finding,
        evidence_pack=evidence_pack,
        model=str(row["model"] or "deterministic-python"),
        prompt_version=str(row["prompt_version"] or "deterministic-parent-join-v1"),
        created_at=created_at_iso,
    )
    return asdict(result)


def _repair_one_missing_parent_memory(db_path: Path | str, *, settings: Settings) -> dict[str, Any] | None:
    schema = str(settings.agent_graph_postgres_schema or "").strip()
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]{0,62}", schema):
        raise RuntimeError("invalid graph schema for chronological memory repair")
    conn = connect(db_path)
    try:
        row = conn.execute(
            f"""SELECT f.id, f.polling_window_id
                   FROM llm_finding f
                   JOIN polling_window w ON w.id = f.polling_window_id
                   JOIN polling_window_synthesis s
                     ON s.polling_window_id=f.polling_window_id
                    AND s.llm_finding_id=f.id
                  WHERE f.pass_role = 'global_reduce' AND f.parse_ok = 1
                    AND w.projection_version = ?
                    AND COALESCE(f.output_json, '{{}}')::jsonb
                            -> 'narrative_reduce_degraded' IS NULL
                    AND NOT EXISTS (
                        SELECT 1 FROM "{schema}".memory_episode e
                         WHERE e.source_job_id = 'llm_finding:' || f.id::text
                    )
                  ORDER BY f.id ASC
                  LIMIT 1""",
            ("chronological-queue-v1",),
        ).fetchone()
    finally:
        conn.close()
    if row is None:
        return None
    result = _write_parent_memory(
        db_path,
        settings=settings,
        polling_window_id=int(row["polling_window_id"]),
        parent_finding_id=int(row["id"]),
    )
    return {
        "polling_window_id": int(row["polling_window_id"]),
        "parent_finding_id": int(row["id"]),
        **result,
    }


def _iso_created_at(value: Any) -> str:
    return value.isoformat() if hasattr(value, "isoformat") else str(value)
