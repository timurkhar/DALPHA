"""Bounded, fail-open Graphiti recall for immutable cognitive packs."""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Protocol

from agent_analysis.agent_tool_catalog.graph_memory_tools import GraphMemoryToolCatalogue, GraphMemoryToolResult
from agent_analysis.brain.control_read.graph_v3_reader import (
    READER_CODES as GRAPH_V3_READER_CODES,
)
from agent_analysis.brain.control_read.graph_v3_reader import (
    RECALL_POLICY as GRAPH_V3_RECALL_POLICY_VERSION,
)
from agent_analysis.brain.control_read.graph_v3_reader import (
    GraphV3Reader,
    scope_keys,
)
from agent_analysis.cognitive_assessment_contract import AssessmentEvidenceItemV1, AssessmentRetrievalManifestV1
from agent_analysis.cognitive_canonicalization import canonical_sha256
from agent_analysis.cognitive_historical_replay import (
    HistoricalReplayOwnerCandidateV1,
    HistoricalReplaySelectionV1,
    build_historical_replay_candidate,
)
from agent_analysis.cognitive_observation_contract import CognitiveOwnerRefV1
from agent_analysis.cognitive_source_corpus import CognitiveAssessmentSourceCorpusV1
from agent_analysis.cognitive_source_trigger import CognitiveSourceTriggerReceiptV1
from agent_analysis.config import Settings

GRAPHITI_RECALL_CASE_CAP = 4
GRAPHITI_RECALL_ITEM_CAP = 12
GRAPHITI_RECALL_CANDIDATE_CAP = 20
GRAPHITI_RECALL_POLICY_VERSION = "cognitive_graphiti_recall_v3_diagnostic_missingness"


class GraphMemoryRecallReader(Protocol):
    def search(
        self,
        query: str,
        *,
        limit: int,
        include_postgres_exact: bool,
        knowledge_cutoff: datetime,
        event_time_cutoff: datetime,
    ) -> GraphMemoryToolResult: ...


class GraphV3RecallReader(Protocol):
    """A reader addressed by subject keys, used when ``graph_memory_read_mode`` is ``v3``."""

    def recall(
        self,
        keys: Sequence[str],
        *,
        knowledge_cutoff: datetime,
        event_time_cutoff: datetime,
        limit: int,
    ) -> GraphMemoryToolResult: ...


READ_MODE_OFF_REASON = "exploratory_graph_read_mode_off"
_EXACT_ASSET_KEY_LIMIT = 4


def _off_manifest(
    *, knowledge_cutoff: datetime, event_time_cutoff: datetime, item_cap: int = GRAPHITI_RECALL_ITEM_CAP
) -> AssessmentRetrievalManifestV1:
    """``off`` reads nothing and says so: an empty layer with a named cause, not a silent absence."""

    return AssessmentRetrievalManifestV1(
        layer="exploratory_graph",
        policy_version=GRAPHITI_RECALL_POLICY_VERSION,
        cutoff=knowledge_cutoff,
        event_time_cutoff=event_time_cutoff,
        selected_refs=(),
        cap=item_cap,
        candidate_count=0,
        truncated=False,
        missing_reasons=(READ_MODE_OFF_REASON,),
    )


def _shape(
    result: GraphMemoryToolResult | None,
    failure: str | None,
    *,
    knowledge_cutoff: datetime,
    event_time_cutoff: datetime,
    item_cap: int,
    policy_version: str,
) -> tuple[tuple[AssessmentEvidenceItemV1, ...], AssessmentRetrievalManifestV1]:
    """Rows that pass the causal grounding check become pack items; everything else is counted, not hidden."""

    rows = [] if result is None else list(result.data.get("results") or [])
    grounded = [
        row
        for row in rows
        if _grounded_episode_row(row, event_cutoff=event_time_cutoff, knowledge_cutoff=knowledge_cutoff)
    ]
    items = tuple(_memory_item(row) for row in grounded[:item_cap])
    candidate_count = min(len(grounded), item_cap + 1)
    manifest = AssessmentRetrievalManifestV1(
        layer="exploratory_graph",
        policy_version=policy_version,
        cutoff=knowledge_cutoff,
        event_time_cutoff=event_time_cutoff,
        selected_refs=tuple(item.source_refs[-1] for item in items),
        cap=item_cap,
        candidate_count=candidate_count,
        truncated=candidate_count == item_cap + 1,
        missing_reasons=_missing_reasons(
            result,
            rows,
            grounded,
            failure=failure,
            event_cutoff=event_time_cutoff,
            knowledge_cutoff=knowledge_cutoff,
        ),
    )
    return items, manifest


def _read_v3(
    v3_reader: GraphV3RecallReader | None,
    settings: Settings,
    keys: Sequence[str],
    *,
    knowledge_cutoff: datetime,
    event_time_cutoff: datetime,
    candidate_cap: int,
) -> tuple[GraphMemoryToolResult | None, str | None]:
    try:
        reader = v3_reader or GraphV3Reader(settings)
        return (
            reader.recall(
                keys,
                knowledge_cutoff=knowledge_cutoff,
                event_time_cutoff=event_time_cutoff,
                limit=candidate_cap,
            ),
            None,
        )
    except Exception as exc:  # fail-open optional sidecar
        return None, type(exc).__name__


def _corpus_exact_assets(corpus: CognitiveAssessmentSourceCorpusV1) -> list[tuple[str, str]]:
    """The contracts the corpus's own posts carry, the ones carried by the most posts first."""

    carried: Counter[tuple[str, str]] = Counter()
    for item in corpus.source_items:
        carried.update({hint.exact_coordinate for hint in item.asset_hints if hint.exact_coordinate is not None})
    ranked = sorted(carried.items(), key=lambda entry: (-entry[1], entry[0]))
    return [coordinate for coordinate, _count in ranked[:_EXACT_ASSET_KEY_LIMIT]]


def recall_source_cohort_graph_memory(
    receipt: CognitiveSourceTriggerReceiptV1,
    corpus: CognitiveAssessmentSourceCorpusV1,
    *,
    settings: Settings,
    reader: GraphMemoryRecallReader | None = None,
    v3_reader: GraphV3RecallReader | None = None,
) -> tuple[tuple[AssessmentEvidenceItemV1, ...], AssessmentRetrievalManifestV1 | None]:
    """Recall causal episode hypotheses for a source scope without asset binding.

    ``graph_memory_read_mode`` selects the source: ``legacy`` searches the v2 graph by text as before,
    ``v3`` reads stance runs from the deterministic graph by the scope's subject keys, ``off`` reads
    nothing and records that in the manifest.
    """

    if not settings.graph_memory_enabled:
        return (), None
    receipt = CognitiveSourceTriggerReceiptV1.model_validate(receipt)
    corpus = CognitiveAssessmentSourceCorpusV1.model_validate(corpus)
    if receipt.source_corpus_id != corpus.corpus_id:
        raise ValueError("graph recall requires the trigger's exact source corpus")
    if settings.graph_memory_read_mode == "off":
        return (), _off_manifest(
            knowledge_cutoff=receipt.knowledge_cutoff_at, event_time_cutoff=receipt.event_cutoff_at
        )
    if settings.graph_memory_read_mode == "v3":
        subject_ref = receipt.scope.subject_ref
        coordinate = receipt.scope.semantic_coordinate
        keys = scope_keys(
            subject_id=subject_ref.subject_id if subject_ref is not None else None,
            coordinate_key=coordinate.coordinate_key if coordinate is not None else None,
            normalized_ticker=receipt.scope.normalized_ticker,
            exact_assets=_corpus_exact_assets(corpus),
        )
        v3_result, v3_failure = _read_v3(
            v3_reader,
            settings,
            keys,
            knowledge_cutoff=receipt.knowledge_cutoff_at,
            event_time_cutoff=receipt.event_cutoff_at,
            candidate_cap=GRAPHITI_RECALL_CANDIDATE_CAP,
        )
        return _shape(
            v3_result,
            v3_failure,
            knowledge_cutoff=receipt.knowledge_cutoff_at,
            event_time_cutoff=receipt.event_cutoff_at,
            item_cap=GRAPHITI_RECALL_ITEM_CAP,
            policy_version=GRAPH_V3_RECALL_POLICY_VERSION,
        )
    query_parts = []
    if receipt.scope.normalized_ticker:
        query_parts.append(receipt.scope.normalized_ticker)
    if receipt.scope.semantic_coordinate is not None:
        query_parts.append(receipt.scope.semantic_coordinate.display_label)
    if receipt.scope.subject_ref is not None:
        query_parts.append(receipt.scope.subject_ref.subject_id)
    # The earliest and latest source statements provide context without
    # copying an unbounded corpus into the embedding request.
    ordered = sorted(corpus.source_items, key=lambda item: (item.published_at, item.source_item_id))
    for item in (ordered[:1] + ordered[-1:]):
        query_parts.append(item.full_text[:160])
    query = " | ".join(dict.fromkeys(part.strip() for part in query_parts if part.strip()))[:800]
    failure: str | None = None
    try:
        catalogue = reader or GraphMemoryToolCatalogue(settings, search_timeout_seconds=5.0)
        result = catalogue.search(
            query,
            limit=GRAPHITI_RECALL_CANDIDATE_CAP,
            include_postgres_exact=False,
            knowledge_cutoff=receipt.knowledge_cutoff_at,
            event_time_cutoff=receipt.event_cutoff_at,
        )
    except Exception as exc:  # fail-open optional sidecar
        failure = type(exc).__name__
        result = None
    return _shape(
        result,
        failure,
        knowledge_cutoff=receipt.knowledge_cutoff_at,
        event_time_cutoff=receipt.event_cutoff_at,
        item_cap=GRAPHITI_RECALL_ITEM_CAP,
        policy_version=GRAPHITI_RECALL_POLICY_VERSION,
    )


def enrich_historical_replay_selection_with_graph_memory(
    selection: HistoricalReplaySelectionV1,
    *,
    settings: Settings,
    reader: GraphMemoryRecallReader | None = None,
    v3_reader: GraphV3RecallReader | None = None,
    case_cap: int = GRAPHITI_RECALL_CASE_CAP,
    item_cap: int = GRAPHITI_RECALL_ITEM_CAP,
    candidate_cap: int = GRAPHITI_RECALL_CANDIDATE_CAP,
) -> HistoricalReplaySelectionV1:
    """Attach only causally grounded, derived Graphiti candidates.

    Canonical ``graph_paths`` are never read or replaced here. Missing or
    unavailable sidecar data changes only the exploratory retrieval manifest;
    it cannot remove an otherwise eligible assessment case.
    """

    selection = HistoricalReplaySelectionV1.model_validate(selection)
    if not settings.graph_memory_enabled:
        return selection
    safe_case_cap = max(1, min(int(case_cap), GRAPHITI_RECALL_CASE_CAP))
    safe_item_cap = max(1, min(int(item_cap), GRAPHITI_RECALL_ITEM_CAP))
    safe_candidate_cap = max(
        safe_item_cap + 1,
        min(int(candidate_cap), GRAPHITI_RECALL_CANDIDATE_CAP),
    )
    mode = settings.graph_memory_read_mode
    catalogue = None if mode != "legacy" else reader or GraphMemoryToolCatalogue(settings, search_timeout_seconds=5.0)
    enriched: list[HistoricalReplayOwnerCandidateV1] = []
    for index, candidate in enumerate(selection.selected):
        if candidate.owner_slice is None or index >= safe_case_cap:
            enriched.append(candidate)
            continue
        failure: str | None = None
        policy_version = GRAPHITI_RECALL_POLICY_VERSION
        if mode == "off":
            items = ()
            manifest = _off_manifest(
                knowledge_cutoff=candidate.owner_slice.as_of,
                event_time_cutoff=candidate.causal_cutoff,
                item_cap=safe_item_cap,
            )
        else:
            if mode == "v3":
                policy_version = GRAPH_V3_RECALL_POLICY_VERSION
                result, failure = _read_v3(
                    v3_reader,
                    settings,
                    scope_keys(subject_id=candidate.subject_ref.subject_id),
                    knowledge_cutoff=candidate.owner_slice.as_of,
                    event_time_cutoff=candidate.causal_cutoff,
                    candidate_cap=safe_candidate_cap,
                )
            else:
                assert catalogue is not None
                try:
                    result = catalogue.search(
                        _recall_query(candidate),
                        limit=safe_candidate_cap,
                        include_postgres_exact=False,
                        knowledge_cutoff=candidate.owner_slice.as_of,
                        event_time_cutoff=candidate.causal_cutoff,
                    )
                except Exception as exc:  # fail-open optional enrichment boundary
                    failure = type(exc).__name__
                    result = None
            items, manifest = _shape(
                result,
                failure,
                knowledge_cutoff=candidate.owner_slice.as_of,
                event_time_cutoff=candidate.causal_cutoff,
                item_cap=safe_item_cap,
                policy_version=policy_version,
            )
        manifests = tuple(
            item for item in candidate.owner_slice.retrieval_manifests if item.layer != "exploratory_graph"
        ) + (manifest,)
        owner_slice = candidate.owner_slice.model_copy(
            update={
                "exploratory_graph_memory": items,
                "retrieval_manifests": manifests,
            }
        )
        owner_slice = type(candidate.owner_slice).model_validate(
            owner_slice.model_dump(mode="python", exclude_none=False)
        )
        enriched.append(
            build_historical_replay_candidate(
                subject_ref=candidate.subject_ref,
                causal_cutoff=candidate.causal_cutoff,
                owner_slice=owner_slice,
                eligibility=candidate.eligibility,
                reason_codes=candidate.reason_codes,
            )
        )
    return _rebuild_selection(selection, tuple(enriched))


def _recall_query(candidate: HistoricalReplayOwnerCandidateV1) -> str:
    owner = candidate.owner_slice
    assert owner is not None
    parts = [candidate.subject_ref.subject_id, *owner.actor_keys[:4]]
    parts.extend(excerpt.text[:180] for excerpt in owner.source_excerpts[:2])
    return " | ".join(part.strip() for part in parts if str(part).strip())[:800]


def _missing_reasons(
    result: GraphMemoryToolResult | None,
    rows: list[dict[str, object]],
    grounded: list[dict[str, object]],
    *,
    failure: str | None,
    event_cutoff: datetime,
    knowledge_cutoff: datetime,
) -> tuple[str, ...]:
    reasons = []
    if not grounded:
        reasons.append("exploratory_graph_memory_unavailable")
        if failure:
            reasons.append(f"exploratory_graph_search_exception:{failure}")
        elif result is not None and not getattr(result, "available", True):
            reasons.append("exploratory_graph_search_unavailable")
        elif not rows:
            reasons.append("exploratory_graph_search_empty")
    counts: dict[str, int] = {}
    for row in rows:
        if _grounded_episode_row(
            row, event_cutoff=event_cutoff, knowledge_cutoff=knowledge_cutoff
        ):
            continue
        reason = _grounding_rejection_reason(
            row, event_cutoff=event_cutoff, knowledge_cutoff=knowledge_cutoff
        )
        counts[reason] = counts.get(reason, 0) + 1
    reasons.extend(f"exploratory_graph_rejected_{key}:{count}" for key, count in sorted(counts.items()))
    if result is not None:
        # Preserve stable diagnostic codes, never provider error text or raw graph rows.
        warnings = tuple(str(warning) for warning in getattr(result, "warnings", ()))
        safe_codes = {
            "graph_memory_unavailable",
            "falkor_direct_fallback_unavailable",
            "sidecar_tombstone_filtered",
            "sidecar_unverified_relation_ids",
            "graph_memory_episode_lineage_unresolved",
            "graph_memory_episode_outside_causal_cutoff_or_inactive",
            "no_graph_memory_results",
        }
        warning_codes = {warning.split(":", 1)[0] for warning in warnings}
        reasons.extend(
            f"exploratory_graph_warning:{code}" for code in sorted(warning_codes & (safe_codes | GRAPH_V3_READER_CODES))
        )
        for warning in warnings:
            if not warning.startswith("graph_memory_unavailable: "):
                continue
            error_type = warning.split(":", 2)[1].strip()
            if re.fullmatch(r"[A-Za-z][A-Za-z0-9_]{0,79}", error_type):
                reasons.append(f"exploratory_graph_search_error_type:{error_type}")
            break
    return tuple(reasons)


def _grounding_rejection_reason(
    row: object, *, event_cutoff: datetime, knowledge_cutoff: datetime
) -> str:
    if not isinstance(row, dict) or row.get("lineage_status") != "resolved_memory_episode":
        return "unresolved_episode_lineage"
    event_at = _aware_or_none(row.get("source_episode_event_at"))
    known_at = _aware_or_none(row.get("source_episode_known_at"))
    if event_at is None or known_at is None:
        return "invalid_episode_clock"
    if event_at > event_cutoff:
        return "future_episode_event"
    if known_at > knowledge_cutoff:
        return "future_episode_knowledge"
    if not isinstance(row.get("source_episode_key"), str) or not row["source_episode_key"]:
        return "missing_episode_key"
    fingerprint = row.get("source_episode_fingerprint")
    if not isinstance(fingerprint, str) or len(fingerprint) != 64 or any(
        character not in "0123456789abcdef" for character in fingerprint
    ):
        return "invalid_episode_fingerprint"
    if not _row_statement(row):
        return "empty_episode_statement"
    return "unexpected_rejection"


def _grounded_episode_row(
    row: object,
    *,
    event_cutoff: datetime,
    knowledge_cutoff: datetime,
) -> bool:
    if not isinstance(row, dict) or row.get("lineage_status") != "resolved_memory_episode":
        return False
    event_at = _aware_or_none(row.get("source_episode_event_at"))
    known_at = _aware_or_none(row.get("source_episode_known_at"))
    return bool(
        event_at
        and known_at
        and event_at <= event_cutoff
        and known_at <= knowledge_cutoff
        and isinstance(row.get("source_episode_key"), str)
        and row["source_episode_key"]
        and isinstance(row.get("source_episode_fingerprint"), str)
        and len(row["source_episode_fingerprint"]) == 64
        and all(character in "0123456789abcdef" for character in row["source_episode_fingerprint"])
        and _row_statement(row)
    )


def _memory_item(row: dict[str, object]) -> AssessmentEvidenceItemV1:
    event_at = _aware_or_none(row.get("source_episode_event_at"))
    known_at = _aware_or_none(row.get("source_episode_known_at"))
    assert event_at is not None and known_at is not None
    episode_key = str(row["source_episode_key"])
    episode_ref = CognitiveOwnerRefV1(
        authority="agent_graph.memory_episode",
        contract="memory_episode_v1",
        object_id=episode_key,
        version="memory_episode_v1",
        fingerprint=str(row["source_episode_fingerprint"]),
        event_at=event_at,
        known_at=known_at,
    )
    derived_fingerprint = canonical_sha256(row)
    derived_ref = CognitiveOwnerRefV1(
        authority="graphiti.derived_memory",
        contract="graphiti_recall_candidate_v1",
        object_id="graphiti-recall:" + derived_fingerprint,
        version=GRAPHITI_RECALL_POLICY_VERSION,
        fingerprint=derived_fingerprint,
        event_at=event_at,
        known_at=known_at,
    )
    alias_refs = []
    seen_episodes = {episode_key}
    for alias in row.get("recall_alias_lineage", ()):
        key = str(alias["source_episode_key"])
        if key in seen_episodes:
            continue
        seen_episodes.add(key)
        alias_refs.append(CognitiveOwnerRefV1(
            authority="agent_graph.memory_episode", contract="memory_episode_v1", object_id=key,
            version="memory_episode_v1", fingerprint=str(alias["source_episode_fingerprint"]),
            event_at=_aware_or_none(alias["source_episode_event_at"]),
            known_at=_aware_or_none(alias["source_episode_known_at"]),
        ))
    return AssessmentEvidenceItemV1(
        item_id="exploratory-graph-memory:" + derived_fingerprint,
        kind="hypothesis",
        summary=_row_statement(row)[:1200],
        source_refs=(episode_ref, *alias_refs, derived_ref),
    )


def _row_statement(row: dict[str, object]) -> str:
    for key in ("canonical_fact", "fact", "summary", "content", "text", "name"):
        value = str(row.get(key) or "").strip()
        if value:
            return value
    return ""


def _aware_or_none(value: object) -> datetime | None:
    if value is None:
        return None
    try:
        parsed = value if isinstance(value, datetime) else datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None
    if parsed.tzinfo is None or parsed.utcoffset() is None:
        return None
    return parsed.astimezone(UTC)


def _rebuild_selection(
    original: HistoricalReplaySelectionV1,
    selected: tuple[HistoricalReplayOwnerCandidateV1, ...],
) -> HistoricalReplaySelectionV1:
    payload = {
        "contract": original.contract,
        "policy_version": original.policy_version,
        "as_of": original.as_of,
        "requested_case_count": original.requested_case_count,
        "selected": selected,
        "missing": original.missing,
        "complete": original.complete,
        "provider_calls_authorized": False,
    }
    provisional = HistoricalReplaySelectionV1.model_construct(
        selection_id="historical-replay-selection:" + "0" * 64,
        **payload,
    )
    selection_id = "historical-replay-selection:" + canonical_sha256(
        provisional.model_dump(mode="python", exclude={"selection_id"}, exclude_none=False)
    )
    return HistoricalReplaySelectionV1(selection_id=selection_id, **payload)


__all__ = [
    "GRAPHITI_RECALL_CASE_CAP",
    "GRAPHITI_RECALL_CANDIDATE_CAP",
    "GRAPHITI_RECALL_ITEM_CAP",
    "GRAPHITI_RECALL_POLICY_VERSION",
    "enrich_historical_replay_selection_with_graph_memory",
    "recall_source_cohort_graph_memory",
]
