"""Pure provider-free assembly of one causal ``AssessmentPackV1``.

Domain owners perform their own reads and return typed, versioned refs.  This
module only validates/caps/canonicalizes those results at one exact cutoff.  It
does not query a provider, retrieve live tools, create an episode, or invoke a
model.
"""

from __future__ import annotations

from typing import Any, Literal, TypeVar

from pydantic import AwareDatetime, Field, model_validator

from agent_analysis.alpha_story_policy import determine_temporal_attention_phase
from agent_analysis.cognitive.pure.meaning_pack import (
    MEANING_CONTEXT_CAP,
    MEANING_CONTEXT_ITEM_PREFIX,
    MEANING_CONTEXT_POLICY_VERSION,
)
from agent_analysis.cognitive_assessment_contract import (
    ASSESSMENT_PACK_MAX_SERIALIZED_CHARS,
    AssessmentEvidenceItemV1,
    AssessmentGraphPathV1,
    AssessmentPackV1,
    AssessmentRetrievalManifestV1,
    AssessmentSourceExcerptV1,
)
from agent_analysis.cognitive_attention_contract import AttentionSnapshotV1
from agent_analysis.cognitive_canonicalization import canonical_json_bytes, canonical_sha256
from agent_analysis.cognitive_observation_contract import (
    BoundedLabel,
    BoundedReason,
    CognitiveContractModel,
    CognitiveMaterialDecisionV1,
    CognitiveOwnerRefV1,
    CognitiveSubjectRefV1,
)

ASSESSMENT_PACK_ASSEMBLY_POLICY_VERSION = "cognitive_assessment_pack_assembly_v6_bounded_meaning_context"
ASSESSMENT_PACK_REQUIRED_LAYERS = frozenset(
    {
        "identity",
        "metadata",
        "market",
        "onchain",
        "actor",
        "reputation",
        "semantic",
        "relationship",
        "graph",
        "memory",
        "outcome",
    }
)

_T = TypeVar("_T")


class CognitiveAssessmentPackBoundaryError(ValueError):
    def __init__(self, code: str) -> None:
        self.code = code
        super().__init__(code)


def _canonical(value: Any) -> bytes:
    if hasattr(value, "model_dump"):
        value = value.model_dump(mode="python", exclude_none=False)
    return canonical_json_bytes(value)


def _ordered_unique(values: tuple[_T, ...], *, key) -> tuple[_T, ...]:
    ordered = tuple(sorted(values, key=key))
    keys = [key(item) for item in ordered]
    if len(keys) != len(set(keys)):
        raise CognitiveAssessmentPackBoundaryError("duplicate_pack_input")
    return ordered


def _metric_number(snapshot: AttentionSnapshotV1, name: str, field: str = "value") -> float | None:
    metric = snapshot.metrics.get(name)
    if metric is None or metric.status == "missing":
        return None
    value = getattr(metric, field)
    if value is None or isinstance(value, bool):
        return None
    return float(value)


def build_temporal_attention_evidence(
    attention_inputs: tuple[AssessmentAttentionInputV1, ...],
) -> AssessmentEvidenceItemV1 | None:
    """Project one compact lifecycle marker from existing attention snapshots.

    Every intermediate phase is evaluated so cooling/resumption is causal, but
    only the latest marker enters the pack. Reading or rebuilding this value has
    no persistence or Alpha-transition authority.
    """

    if not attention_inputs:
        return None
    previous_phase: str | None = None
    latest = None
    latest_counts: tuple[int | None, int | None, int | None] = (None, None, None)
    ordered = tuple(sorted(attention_inputs, key=lambda item: (item.snapshot.as_of, _canonical(item.snapshot_ref))))
    for item in ordered:
        snapshot = item.snapshot
        current_value = _metric_number(snapshot, "independent_velocity_30m", "numerator")
        prior_value = _metric_number(snapshot, "baseline_velocity_90m", "numerator")
        source_value = _metric_number(snapshot, "velocity_30m", "numerator")
        acceleration = _metric_number(snapshot, "acceleration_ratio")
        new_actors = _metric_number(snapshot, "new_actor_velocity_30m", "numerator")
        current = None if current_value is None else int(current_value)
        prior = None if prior_value is None else int(prior_value)
        sources = None if source_value is None else int(source_value)
        key_metrics = (
            snapshot.metrics.get("independent_velocity_30m"),
            snapshot.metrics.get("velocity_30m"),
        )
        if all(metric is None or metric.status == "missing" for metric in key_metrics):
            coverage: Literal["complete", "partial", "missing"] = "missing"
        elif snapshot.measurement_scope.truncated or any(
            metric is not None and metric.status == "partial" for metric in key_metrics
        ):
            coverage = "partial"
        else:
            coverage = "complete"
        latest = determine_temporal_attention_phase(
            current_independent_count=current,
            prior_independent_count=prior,
            fresh=True if coverage != "missing" else None,
            previous_phase=previous_phase,
            forming_eligible=bool(current is not None and current >= 2),
            accelerating_eligible=bool(
                current is not None
                and current >= 3
                and ((acceleration is not None and acceleration >= 1.5) or (new_actors or 0) >= 2)
            ),
            resume_eligible=bool(
                current is not None
                and current >= 2
                and ((acceleration is not None and acceleration >= 1.5) or (new_actors or 0) >= 1)
            ),
            coverage=coverage,
        )
        previous_phase = latest.phase
        latest_counts = (current, prior, sources)
    assert latest is not None
    current, prior, sources = latest_counts
    latest_input = ordered[-1]
    subject_key = canonical_sha256(
        latest_input.snapshot.subject_ref.model_dump(mode="python", exclude_none=False)
    )[:24]
    return AssessmentEvidenceItemV1(
        item_id=f"temporal-attention:{subject_key}:{int(latest_input.snapshot.as_of.timestamp())}",
        kind="deterministic_measurement",
        summary=(
            f"Temporal attention phase {latest.phase}; current independent groups "
            f"{current if current is not None else 'unknown'}, prior observations "
            f"{prior if prior is not None else 'unknown'}, current sources "
            f"{sources if sources is not None else 'unknown'}; coverage {latest.coverage}; "
            f"reasons {', '.join(latest.reason_codes)}. This is a read projection, not identity or fact authority."
        ),
        value=latest.phase,
        unit="temporal_attention_phase",
        source_refs=tuple(item.snapshot_ref for item in ordered),
    )


def _limit_plus_one_subset(manifest: _T, *, cap: int) -> _T:
    """Compact duplicated lineage while preserving truthful LIMIT+1 semantics."""

    selected_refs = tuple(manifest.selected_refs)
    bounded_cap = max(1, min(int(manifest.cap), cap))
    original_candidates = int(manifest.candidate_count)
    candidate_count = original_candidates if original_candidates <= bounded_cap else bounded_cap + 1
    selected_count = min(candidate_count, bounded_cap)
    updates: dict[str, object] = {
        "cap": bounded_cap,
        "candidate_count": candidate_count,
        "selected_refs": selected_refs[:selected_count],
        "truncated": candidate_count == bounded_cap + 1,
    }
    if hasattr(manifest, "selected_count"):
        updates["selected_count"] = selected_count
    candidate = manifest.model_copy(update=updates)
    return type(manifest).model_validate(candidate.model_dump(mode="python", exclude_none=False))


def _compact_attention_snapshot(snapshot: _T, *, ref_cap: int) -> _T:
    scope = _limit_plus_one_subset(snapshot.measurement_scope, cap=ref_cap)
    metrics = {
        key: type(metric).model_validate(
            metric.model_copy(update={"evidence_refs": metric.evidence_refs[:ref_cap]}).model_dump(
                mode="python", exclude_none=False
            )
        )
        for key, metric in snapshot.metrics.items()
    }
    compacted = snapshot.model_copy(
        update={
            "measurement_scope": scope,
            "source_manifest": snapshot.source_manifest[:ref_cap],
            "metrics": metrics,
        }
    )
    return type(snapshot).model_validate(compacted.model_dump(mode="python", exclude_none=False))


def _temporal_endpoints(values: tuple[_T, ...], *, maximum: int) -> tuple[_T, ...]:
    if len(values) <= maximum:
        return values
    if maximum == 1:
        return (values[-1],)
    if maximum == 2:
        return (values[0], values[-1])
    return (values[0], *values[-(maximum - 1) :])


def _serialized_pack_chars(payload: dict[str, object]) -> int:
    provisional = AssessmentPackV1.model_construct(**payload)
    return len(provisional.model_dump_json(exclude_none=True))


_COMPACTED_SELECTION_FIELDS = (
    "graph_paths",
    "exploratory_graph_memory",
    "memory_items",
    "market_onchain_facts",
    "other_evidence",
)


def _exact_identity_object_ids(payload: dict[str, object]) -> frozenset[str]:
    return frozenset(ref.object_id for subject in tuple(payload["subject_refs"]) for ref in subject.exact_identity_refs)


def _prioritized_graph_paths(
    payload: dict[str, object],
    *,
    maximum: int,
) -> tuple[AssessmentGraphPathV1, ...]:
    identities = _exact_identity_object_ids(payload)
    ranked = sorted(
        tuple(payload["graph_paths"]),
        key=lambda path: (
            0 if identities.intersection(ref.object_id for ref in (*path.node_refs, *path.evidence_refs)) else 1,
            _canonical(path),
        ),
    )
    return tuple(sorted(ranked[:maximum], key=_canonical))


def _prioritized_evidence_items(
    payload: dict[str, object],
    field_name: Literal["exploratory_graph_memory", "memory_items", "market_onchain_facts"],
    *,
    maximum: int,
) -> tuple[AssessmentEvidenceItemV1, ...]:
    identities = _exact_identity_object_ids(payload)
    ranked = sorted(
        tuple(payload.get(field_name, ())),
        key=lambda item: (
            -1
            if field_name == "memory_items" and item.item_id.startswith("prior-assessment:")
            else 0
            if item.kind == "deterministic_measurement"
            or identities.intersection(ref.object_id for ref in item.source_refs)
            else (1 if item.kind == "verified_fact" else 2),
            _canonical(item),
        ),
    )
    return tuple(sorted(ranked[:maximum], key=_canonical))


def _prioritized_other_context(
    items: tuple[AssessmentEvidenceItemV1, ...], *, maximum: int
) -> tuple[AssessmentEvidenceItemV1, ...]:
    """Keep the focus and phase measurements ahead of display-only mappings."""

    def priority(item: AssessmentEvidenceItemV1) -> int:
        if item.item_id.startswith(("cognitive-coordinate-attention:", "temporal-attention:")):
            return 0
        if item.item_id.startswith("source-cohort-count:"):
            return 1
        if item.item_id.startswith("actor-display:"):
            return 4
        if item.kind == "deterministic_measurement":
            return 2
        return 3

    ranked = sorted(items, key=lambda item: (priority(item), _canonical(item)))
    return tuple(sorted(ranked[:maximum], key=_canonical))


def _with_compaction_invariants(
    candidate: dict[str, object],
    *,
    available: dict[str, object],
    include_source_excerpts: bool = False,
) -> dict[str, object]:
    reasons = set(tuple(candidate["missingness"]))
    for field_name in (*_COMPACTED_SELECTION_FIELDS, *(("source_excerpts",) if include_source_excerpts else ())):
        available_count = len(tuple(available.get(field_name, ())))
        selected_count = len(tuple(candidate.get(field_name, ())))
        compacted_count = available_count - selected_count
        if compacted_count > 0:
            reasons.add(
                f"assessment_pack_{field_name}_compacted:"
                f"available={available_count}:selected={selected_count}:"
                f"compacted_with_reason={compacted_count}"
            )
    return {**candidate, "missingness": tuple(sorted(reasons))}


def _compact_pack_payload(
    payload: dict[str, object],
    *,
    material_ref: CognitiveOwnerRefV1,
    policy_version: str | None = None,
) -> dict[str, object]:
    """Bound a large pack without dropping exact attributed claims.

    Attention snapshots repeat the same owner refs in the scope, source
    manifest and every metric.  The strong model needs the temporal aggregate
    values and exact claim/excerpt atoms, not hundreds of duplicate pointers.
    """

    preserve_meaning = policy_version == "cognitive_assessment_pack_assembly_v6_bounded_meaning_context"
    memory = tuple(payload["memory_items"])
    meaning_manifest = next(
        (
            item for item in tuple(payload["retrieval_manifests"])
            if preserve_meaning and payload["scope_kind"] == "source_cohort"
            and item.layer == "memory"
            and item.policy_version == MEANING_CONTEXT_POLICY_VERSION
            and 0 < len(memory) <= MEANING_CONTEXT_CAP
            and all(entry.item_id.startswith(MEANING_CONTEXT_ITEM_PREFIX) for entry in memory)
            and {_canonical(ref) for ref in item.selected_refs}
            == {_canonical(entry.source_refs[0]) for entry in memory}
        ),
        None,
    )

    def compact_memory(maximum: int) -> tuple[AssessmentEvidenceItemV1, ...]:
        return memory if meaning_manifest is not None else _prioritized_evidence_items(
            payload, "memory_items", maximum=maximum
        )

    def compact_manifests(cap: int) -> tuple[AssessmentRetrievalManifestV1, ...]:
        return tuple(
            item if item is meaning_manifest else _limit_plus_one_subset(item, cap=cap)
            for item in tuple(payload["retrieval_manifests"])
        )

    attention = _temporal_endpoints(tuple(payload["attention_snapshots"]), maximum=3)
    manifests = compact_manifests(8)
    trigger_refs = tuple(payload["trigger_refs"])
    trigger_refs = (material_ref,) + tuple(ref for ref in trigger_refs if ref != material_ref)[:11]
    compacted = {
        **payload,
        "trigger_refs": trigger_refs,
        "previous_view_refs": tuple(payload["previous_view_refs"])[:12],
        "timeline_refs": _temporal_endpoints(tuple(payload["timeline_refs"]), maximum=16),
        "attention_snapshots": tuple(_compact_attention_snapshot(item, ref_cap=8) for item in attention),
        "actor_profile_refs": tuple(payload["actor_profile_refs"])[:12],
        "semantic_neighbour_refs": tuple(payload["semantic_neighbour_refs"])[:8],
        "graph_paths": _prioritized_graph_paths(payload, maximum=8),
        "exploratory_graph_memory": _prioritized_evidence_items(
            payload, "exploratory_graph_memory", maximum=8
        ),
        "retrieval_manifests": manifests,
        "missingness": tuple(
            sorted(
                {
                    *tuple(payload["missingness"]),
                    "assessment_pack_duplicate_lineage_compacted",
                    "assessment_temporal_history_endpoint_compacted",
                }
            )
        ),
    }
    compacted = _with_compaction_invariants(compacted, available=payload, include_source_excerpts=preserve_meaning)
    if _serialized_pack_chars(compacted) <= ASSESSMENT_PACK_MAX_SERIALIZED_CHARS:
        return compacted

    exact_claims = tuple(item for item in tuple(payload["other_evidence"]) if item.kind == "attributed_claim")
    exact_source_keys = {_canonical(ref) for item in exact_claims for ref in item.source_refs}
    excerpts = tuple(payload["source_excerpts"])
    protected_excerpts = tuple(item for item in excerpts if _canonical(item.source_ref) in exact_source_keys)
    supplemental_excerpts = tuple(item for item in excerpts if _canonical(item.source_ref) not in exact_source_keys)
    other_context = tuple(item for item in tuple(payload["other_evidence"]) if item.kind != "attributed_claim")
    bounded = {
        **compacted,
        "source_excerpts": protected_excerpts + supplemental_excerpts[:8],
        "attention_snapshots": tuple(
            _compact_attention_snapshot(item, ref_cap=4) for item in _temporal_endpoints(attention, maximum=2)
        ),
        "graph_paths": _prioritized_graph_paths(payload, maximum=4),
        "exploratory_graph_memory": _prioritized_evidence_items(
            payload, "exploratory_graph_memory", maximum=6
        ),
        "memory_items": compact_memory(6),
        "market_onchain_facts": _prioritized_evidence_items(payload, "market_onchain_facts", maximum=10),
        "contradictions": tuple(payload["contradictions"])[:8],
        "other_evidence": exact_claims + _prioritized_other_context(other_context, maximum=8),
        "retrieval_manifests": compact_manifests(4),
        "missingness": tuple(
            sorted(
                {
                    *tuple(compacted["missingness"]),
                    "assessment_pack_context_budget_compacted",
                }
            )
        ),
    }
    bounded = _with_compaction_invariants(bounded, available=payload, include_source_excerpts=preserve_meaning)
    if _serialized_pack_chars(bounded) <= ASSESSMENT_PACK_MAX_SERIALIZED_CHARS:
        return bounded

    hard_bounded = {
        **bounded,
        "trigger_refs": (material_ref,)
        + tuple(ref for ref in tuple(payload["trigger_refs"]) if ref != material_ref)[:3],
        "previous_view_refs": _temporal_endpoints(tuple(payload["previous_view_refs"]), maximum=4),
        "timeline_refs": _temporal_endpoints(tuple(payload["timeline_refs"]), maximum=6),
        "source_excerpts": protected_excerpts + supplemental_excerpts[:4],
        "attention_snapshots": tuple(
            _compact_attention_snapshot(item, ref_cap=2) for item in _temporal_endpoints(attention, maximum=1)
        ),
        "actor_profile_refs": tuple(payload["actor_profile_refs"])[:6],
        "semantic_neighbour_refs": tuple(payload["semantic_neighbour_refs"])[:6],
        "graph_paths": _prioritized_graph_paths(payload, maximum=2),
        "exploratory_graph_memory": _prioritized_evidence_items(
            payload, "exploratory_graph_memory", maximum=4
        ),
        "memory_items": compact_memory(4),
        "market_onchain_facts": _prioritized_evidence_items(payload, "market_onchain_facts", maximum=6),
        "contradictions": tuple(payload["contradictions"])[:6],
        "other_evidence": exact_claims + _prioritized_other_context(other_context, maximum=4),
        "retrieval_manifests": compact_manifests(2),
        "missingness": tuple(
            sorted(
                {
                    *tuple(bounded["missingness"]),
                    "assessment_pack_hard_context_budget_compacted",
                }
            )
        ),
    }
    hard_bounded = _with_compaction_invariants(hard_bounded, available=payload, include_source_excerpts=preserve_meaning)
    if _serialized_pack_chars(hard_bounded) <= ASSESSMENT_PACK_MAX_SERIALIZED_CHARS:
        return hard_bounded

    protected_core = {
        **hard_bounded,
        "trigger_refs": (material_ref,),
        "previous_view_refs": _temporal_endpoints(tuple(payload["previous_view_refs"]), maximum=2),
        "timeline_refs": _temporal_endpoints(tuple(payload["timeline_refs"]), maximum=4),
        "source_excerpts": protected_excerpts,
        "attention_snapshots": tuple(
            _compact_attention_snapshot(item, ref_cap=1) for item in _temporal_endpoints(attention, maximum=1)
        ),
        "actor_profile_refs": tuple(payload["actor_profile_refs"])[:4],
        "semantic_neighbour_refs": tuple(payload["semantic_neighbour_refs"])[:4],
        "graph_paths": _prioritized_graph_paths(payload, maximum=1),
        "exploratory_graph_memory": _prioritized_evidence_items(
            payload, "exploratory_graph_memory", maximum=1
        ),
        "memory_items": compact_memory(1),
        "market_onchain_facts": _prioritized_evidence_items(payload, "market_onchain_facts", maximum=1),
        "contradictions": tuple(payload["contradictions"])[:4],
        "other_evidence": exact_claims,
        "retrieval_manifests": compact_manifests(1),
        "missingness": tuple(
            sorted(
                {
                    *tuple(hard_bounded["missingness"]),
                    "assessment_pack_protected_claim_core_only",
                }
            )
        ),
    }
    protected_core = _with_compaction_invariants(protected_core, available=payload, include_source_excerpts=preserve_meaning)
    if _serialized_pack_chars(protected_core) <= ASSESSMENT_PACK_MAX_SERIALIZED_CHARS:
        return protected_core
    raise CognitiveAssessmentPackBoundaryError("assessment_pack_size_limit")


_STABLE_RESOLVED_SUBJECT_KINDS = frozenset({"account", "project", "narrative", "wallet", "chain"})


def assessment_subject_uses_stable_coordinate(subject: CognitiveSubjectRefV1) -> bool:
    """Return whether history follows the canonical owner across receipt versions."""

    return subject.identity_status == "resolved" and subject.subject_kind in _STABLE_RESOLVED_SUBJECT_KINDS


def same_assessment_subject_coordinate(
    left: CognitiveSubjectRefV1,
    right: CognitiveSubjectRefV1,
) -> bool:
    """Compare already-resolved subjects without selecting a new identity.

    Exact assets remain version-exact.  Resolver-owned non-asset subjects use
    their canonical research-object coordinate so a later resolution receipt
    can continue the same project or narrative thread.
    """

    stable = assessment_subject_uses_stable_coordinate(left) and assessment_subject_uses_stable_coordinate(right)
    if stable:
        return (
            left.authority,
            left.subject_contract,
            left.subject_kind,
            left.subject_id,
        ) == (
            right.authority,
            right.subject_contract,
            right.subject_kind,
            right.subject_id,
        )
    return _canonical(left) == _canonical(right)


class AssessmentAttentionInputV1(CognitiveContractModel):
    contract: Literal["assessment_attention_input_v1"] = "assessment_attention_input_v1"
    snapshot_ref: CognitiveOwnerRefV1
    snapshot: AttentionSnapshotV1

    @model_validator(mode="after")
    def validate_snapshot_owner(self) -> AssessmentAttentionInputV1:
        if (
            self.snapshot_ref.authority != "agent_graph.cognitive_attention_snapshot"
            or self.snapshot_ref.contract != "cognitive_attention_snapshot_record_v1"
            or self.snapshot_ref.version != "cognitive_attention_measurement_v1"
            or not self.snapshot_ref.fingerprint
            or self.snapshot_ref.event_at != self.snapshot.as_of
        ):
            raise ValueError("assessment attention input requires the exact snapshot record ref")
        return self


class AssembleAssessmentPackV1(CognitiveContractModel):
    contract: Literal["assemble_assessment_pack_v1"] = "assemble_assessment_pack_v1"
    policy_version: Literal[
        "cognitive_assessment_pack_assembly_v2_compacted",
        "cognitive_assessment_pack_assembly_v3_causal_context",
        "cognitive_assessment_pack_assembly_v4_inlined_measured_context",
        "cognitive_assessment_pack_assembly_v5_unified_scope_context",
        "cognitive_assessment_pack_assembly_v6_bounded_meaning_context",
    ] = ASSESSMENT_PACK_ASSEMBLY_POLICY_VERSION
    scope_kind: Literal["subject", "source_cohort"] = "subject"
    as_of: AwareDatetime
    subject_refs: tuple[CognitiveSubjectRefV1, ...] = Field(default=(), max_length=20)
    material_decision: CognitiveMaterialDecisionV1 | None = None
    material_decision_ref: CognitiveOwnerRefV1 | None = None
    trigger_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=100)
    previous_view_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=50)
    timeline_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=40)
    source_excerpts: tuple[AssessmentSourceExcerptV1, ...] = Field(default=(), max_length=24)
    attention_inputs: tuple[AssessmentAttentionInputV1, ...] = Field(default=(), max_length=7)
    actor_keys: tuple[BoundedLabel, ...] = Field(default=(), max_length=16)
    actor_profile_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=16)
    semantic_neighbour_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=12)
    graph_paths: tuple[AssessmentGraphPathV1, ...] = Field(default=(), max_length=12)
    exploratory_graph_memory: tuple[AssessmentEvidenceItemV1, ...] = Field(default=(), max_length=12)
    memory_items: tuple[AssessmentEvidenceItemV1, ...] = Field(default=(), max_length=12)
    market_onchain_facts: tuple[AssessmentEvidenceItemV1, ...] = Field(default=(), max_length=20)
    contradictions: tuple[AssessmentEvidenceItemV1, ...] = Field(default=(), max_length=12)
    other_evidence: tuple[AssessmentEvidenceItemV1, ...] = Field(default=(), max_length=40)
    retrieval_manifests: tuple[AssessmentRetrievalManifestV1, ...] = Field(min_length=11, max_length=20)
    missingness: tuple[BoundedReason, ...] = Field(default=(), max_length=100)

    @model_validator(mode="after")
    def validate_assembly_boundary(self) -> AssembleAssessmentPackV1:
        if self.scope_kind == "subject":
            if self.subject_refs:
                raise ValueError("subject assessment derives its one focus from attention")
            if self.material_decision is None or self.material_decision_ref is None:
                raise ValueError("subject assessment requires an admitted material decision")
            if self.material_decision.decision != "admit":
                raise ValueError("assessment pack requires an admitted material decision")
            if self.material_decision.as_of > self.as_of:
                raise ValueError("assessment pack cannot precede its material decision")
            if (
                self.material_decision_ref.authority != "agent_graph.cognitive_material_decision"
                or self.material_decision_ref.contract != "cognitive_material_decision_v1"
                or self.material_decision_ref.version != "cognitive_material_policy_v2"
                or self.material_decision_ref.event_at != self.material_decision.as_of
                or not self.material_decision_ref.fingerprint
            ):
                raise ValueError("assessment pack requires the exact material decision ref")
            if not any(_canonical(ref) == _canonical(self.material_decision_ref) for ref in self.trigger_refs):
                raise ValueError("assessment trigger refs must include the material decision")
            if not self.attention_inputs:
                raise ValueError("subject assessment requires attention")
        else:
            if self.material_decision is not None or self.material_decision_ref is not None:
                raise ValueError("source cohort cannot borrow material authority")
            if len(self.subject_refs) != 1:
                raise ValueError("source cohort requires one explicit semantic scope owner")
            if self.attention_inputs:
                raise ValueError("source cohort cannot borrow subject attention snapshots")
        if any(item.snapshot.as_of > self.as_of for item in self.attention_inputs):
            raise ValueError("assessment attention input cannot be later than pack cutoff")
        if self.material_decision is not None and not any(
            item.snapshot.as_of == self.material_decision.as_of for item in self.attention_inputs
        ):
            raise ValueError("assessment pack requires the material decision attention snapshot")
        if self.material_decision is not None and any(
            not any(
                same_assessment_subject_coordinate(item.snapshot.subject_ref, subject)
                for subject in self.material_decision.subject_refs
            )
            for item in self.attention_inputs
        ):
            raise ValueError("assessment attention subject is outside the material decision")
        if self.attention_inputs:
            focus = self.attention_inputs[0].snapshot.subject_ref
            if any(
                not same_assessment_subject_coordinate(item.snapshot.subject_ref, focus)
                for item in self.attention_inputs[1:]
            ):
                raise ValueError("assessment pack requires one stable subject coordinate")
        layers = [item.layer for item in self.retrieval_manifests]
        if len(layers) != len(set(layers)):
            raise ValueError("assessment retrieval layers must be unique")
        if not ASSESSMENT_PACK_REQUIRED_LAYERS.issubset(layers):
            raise ValueError("assessment pack must report every required owner layer")
        if any(item.cutoff != self.as_of for item in self.retrieval_manifests):
            raise ValueError("assessment retrieval manifests must use the exact pack cutoff")
        refs = (
            *((self.material_decision_ref,) if self.material_decision_ref is not None else ()),
            *self.trigger_refs,
            *self.previous_view_refs,
            *self.timeline_refs,
            *self.actor_profile_refs,
            *self.semantic_neighbour_refs,
            *(item.snapshot_ref for item in self.attention_inputs),
        )
        if any(ref.known_at > self.as_of for ref in refs):
            raise ValueError("assessment pack input cannot contain future-known refs")
        return self


def _canonical_request_payload(request: AssembleAssessmentPackV1) -> dict[str, Any]:
    payload = request.model_dump(mode="python", exclude_none=False)
    payload.pop("contract", None)
    if not request.exploratory_graph_memory:
        payload.pop("exploratory_graph_memory", None)
    return payload


def assemble_assessment_pack(request: AssembleAssessmentPackV1) -> AssessmentPackV1:
    """Build one content-addressed pack for every Cognitive assessment scope."""

    request = AssembleAssessmentPackV1.model_validate(request.model_dump(mode="python", exclude_none=False))
    triggers = _ordered_unique(request.trigger_refs, key=_canonical)
    previous = _ordered_unique(request.previous_view_refs, key=_canonical)
    timeline = _ordered_unique(request.timeline_refs, key=_canonical)
    excerpts = _ordered_unique(request.source_excerpts, key=lambda item: _canonical(item.source_ref))
    attention = _ordered_unique(
        request.attention_inputs,
        key=lambda item: (item.snapshot.as_of, _canonical(item.snapshot_ref)),
    )
    # A material decision may retain related actors, narratives, or assets, but
    # one subject-scoped assessment revision has exactly one durable series
    # owner.  The latest causal attention snapshot is that already-resolved
    # owner; the full multi-subject material decision remains fingerprinted in
    # the assembly request and all related evidence stays in its typed layers.
    subjects = (
        (attention[-1].snapshot.subject_ref,)
        if request.scope_kind == "subject"
        else _ordered_unique(request.subject_refs, key=_canonical)
    )
    actors = _ordered_unique(request.actor_profile_refs, key=_canonical)
    actor_keys = tuple(sorted(set(request.actor_keys)))
    semantic = _ordered_unique(request.semantic_neighbour_refs, key=_canonical)
    graph_paths = _ordered_unique(request.graph_paths, key=lambda item: item.path_id)
    exploratory_graph = _ordered_unique(request.exploratory_graph_memory, key=lambda item: item.item_id)
    memory = _ordered_unique(request.memory_items, key=lambda item: item.item_id)
    market = _ordered_unique(request.market_onchain_facts, key=lambda item: item.item_id)
    contradictions = _ordered_unique(request.contradictions, key=lambda item: item.item_id)
    temporal_evidence = build_temporal_attention_evidence(attention)
    original_other = _ordered_unique(request.other_evidence, key=lambda item: item.item_id)
    capacity_missingness: tuple[str, ...] = ()
    if temporal_evidence is not None and len(original_other) == 40:
        # The historical reader may fill the entire accepted evidence budget.
        # Keep every attributed claim; replace the last lower-priority item
        # only when one exists in the reader's original priority order.
        replaceable = next(
            (item for item in reversed(request.other_evidence) if item.kind != "attributed_claim"),
            None,
        )
        if replaceable is None:
            temporal_evidence = None
            capacity_missingness = ("temporal_attention_evidence_omitted_for_pack_capacity",)
        else:
            original_other = tuple(item for item in original_other if item.item_id != replaceable.item_id)
            capacity_missingness = (
                f"assessment_pack_other_evidence_capacity_compacted:{replaceable.item_id[:120]}",
            )
    other = _ordered_unique(
        (
            *original_other,
            *((temporal_evidence,) if temporal_evidence is not None else ()),
        ),
        key=lambda item: item.item_id,
    )
    manifests = _ordered_unique(request.retrieval_manifests, key=lambda item: item.layer)
    missingness = tuple(sorted({*request.missingness, *capacity_missingness}))
    identity_payload = {
        "identityVersion": (
            "cognitive_assessment_pack_identity_v2_exploratory_graph_memory"
            if exploratory_graph
            else "cognitive_assessment_pack_identity_v1"
        ),
        "policyVersion": request.policy_version,
        "request": _canonical_request_payload(
            request.model_copy(
                update={
                    "trigger_refs": triggers,
                    "previous_view_refs": previous,
                    "timeline_refs": timeline,
                    "source_excerpts": excerpts,
                    "attention_inputs": attention,
                    "actor_keys": actor_keys,
                    "actor_profile_refs": actors,
                    "semantic_neighbour_refs": semantic,
                    "graph_paths": graph_paths,
                    "exploratory_graph_memory": exploratory_graph,
                    "memory_items": memory,
                    "market_onchain_facts": market,
                    "contradictions": contradictions,
                    "other_evidence": other,
                    "retrieval_manifests": manifests,
                    "missingness": missingness,
                }
            )
        ),
    }
    pack_id = "assessment-pack:" + canonical_sha256(identity_payload)
    pack_payload: dict[str, object] = {
        "pack_id": pack_id,
        "scope_kind": request.scope_kind,
        "subject_refs": subjects,
        "as_of": request.as_of,
        "trigger_refs": triggers,
        "previous_view_refs": previous,
        "timeline_refs": timeline,
        "source_excerpts": excerpts,
        "attention_snapshots": tuple(item.snapshot for item in attention),
        "actor_keys": actor_keys,
        "actor_profile_refs": actors,
        "semantic_neighbour_refs": semantic,
        "graph_paths": graph_paths,
        "memory_items": memory,
        "market_onchain_facts": market,
        "contradictions": contradictions,
        "other_evidence": other,
        "retrieval_manifests": manifests,
        "missingness": missingness,
    }
    if exploratory_graph:
        pack_payload["exploratory_graph_memory"] = exploratory_graph
    if _serialized_pack_chars(pack_payload) > ASSESSMENT_PACK_MAX_SERIALIZED_CHARS:
        pack_payload = _compact_pack_payload(
            pack_payload,
            material_ref=request.material_decision_ref or triggers[0],
            policy_version=request.policy_version,
        )
    return AssessmentPackV1.model_validate(pack_payload)


__all__ = [
    "ASSESSMENT_PACK_ASSEMBLY_POLICY_VERSION",
    "ASSESSMENT_PACK_REQUIRED_LAYERS",
    "AssembleAssessmentPackV1",
    "AssessmentAttentionInputV1",
    "CognitiveAssessmentPackBoundaryError",
    "assessment_subject_uses_stable_coordinate",
    "build_temporal_attention_evidence",
    "assemble_assessment_pack",
    "same_assessment_subject_coordinate",
]
