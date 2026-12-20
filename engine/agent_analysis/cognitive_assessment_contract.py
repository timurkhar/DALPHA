"""Storage-neutral enrichment, assessment, revision, and renderer contracts."""

from __future__ import annotations

import hashlib
import json
from typing import Literal

from pydantic import AwareDatetime, Field, model_validator

from agent_analysis.cognitive.pure.review_material import CognitiveReviewMaterialV1
from agent_analysis.cognitive_attention_contract import AttentionSnapshotV1
from agent_analysis.cognitive_observation_contract import (
    BoundedLabel,
    BoundedReason,
    BoundedRefText,
    CognitiveContractModel,
    CognitiveOwnerRefV1,
    CognitiveSubjectRefV1,
    owner_refs_from_subject,
)

# Storage/serialization ceiling for the pack itself. The complete provider
# request is independently bounded at 64k estimated tokens after adding the
# system prompt, case schema and closed manifest.
ASSESSMENT_PACK_MAX_SERIALIZED_CHARS = 96_000
COGNITIVE_ASSESSMENT_SCHEMA_VERSION = "cognitive_assessment_v1"
COGNITIVE_ASSESSMENT_PROMPT_VERSION = "cognitive-assessment-m3-v1"
COGNITIVE_ASSESSMENT_VALIDATOR_VERSION = "cognitive_assessment_validator_v1"
COGNITIVE_ASSESSMENT_VALIDATOR_V2_VERSION = "cognitive_assessment_validator_v2"
# Historical V1-V9 persisted-contract default. Runtime bootstrap and every new
# caller use COGNITIVE_ASSESSMENT_DEEPSEEK_MODEL_ROUTE; this value remains only
# so old rows deserialize without pretending MiniMax is a fallback.
COGNITIVE_ASSESSMENT_MODEL_ROUTE = "minimax:MiniMax-M3"
COGNITIVE_ASSESSMENT_QWEN_PLUS_PROMPT_VERSION = "cognitive-assessment-qwen37plus-v1"
COGNITIVE_ASSESSMENT_QWEN_PLUS_MODEL_ROUTE = "openrouter:qwen/qwen3.7-plus"
# Primary contract for the active V10 lineage (2026-09-19): DeepSeek reached
# through OpenRouter. MiniMax route/client/policy shapes remain readable only
# for persisted history and are rejected before every new network call. See
# cognitive_assessment_minimax_transport.py for the shared OpenRouter
# transport options (no reasoning_split — MiniMax-only and every other
# provider rejects it; reasoning arrives in a separate response field instead
# of an inline <think> wrapper).
COGNITIVE_ASSESSMENT_DEEPSEEK_MODEL_ROUTE = "openrouter:deepseek/deepseek-v4.1-flash"
# Historical readers accept the closed route shapes below, but active runtime
# resolution is exact DeepSeek-only. Duplicated as a plain string
# (not imported) in cognitive_assessment_minimax_transport.py, which this
# module is imported by and cannot import back from.
ASSESSMENT_PRIMARY_ROUTE_PATTERN = (
    r"^(?:minimax:MiniMax-M3|openrouter:[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?"
    r"/[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?)$"
)
ASSESSMENT_POLICY_VERSION_PATTERN = r"^[a-z][a-z0-9_]{2,159}$"
COGNITIVE_ASSESSMENT_M3_V2_PROMPT_VERSION = "cognitive-assessment-m3-v2"
COGNITIVE_ASSESSMENT_M3_V3_PROMPT_VERSION = "cognitive-assessment-m3-v3"
COGNITIVE_ASSESSMENT_VALIDATOR_V3_VERSION = "cognitive_assessment_validator_v3"
COGNITIVE_ASSESSMENT_M3_V4_PROMPT_VERSION = "cognitive-assessment-m3-v4-entity-relations"
COGNITIVE_ASSESSMENT_VALIDATOR_V4_VERSION = "cognitive_assessment_validator_v4"
COGNITIVE_ASSESSMENT_M3_V5_PROMPT_VERSION = "cognitive-assessment-m3-v5-attributed-market-language"
COGNITIVE_ASSESSMENT_VALIDATOR_V5_VERSION = "cognitive_assessment_validator_v5"
COGNITIVE_ASSESSMENT_M3_V6_PROMPT_VERSION = "cognitive-assessment-m3-v6-semantic-provider-projection"
COGNITIVE_ASSESSMENT_VALIDATOR_V6_VERSION = "cognitive_assessment_validator_v6"
COGNITIVE_ASSESSMENT_M3_V7_PROMPT_VERSION = "cognitive-assessment-m3-v7-citable-semantic-projection"
COGNITIVE_ASSESSMENT_VALIDATOR_V7_VERSION = "cognitive_assessment_validator_v7"
COGNITIVE_REVISION_SCHEMA_VERSION = "cognitive_revision_v1"
RESEARCH_CARD_SCHEMA_VERSION = "research_card_v1"
RESEARCH_CARD_RENDERER_VERSION = "research_card_renderer_v4_evidence_text"
RESEARCH_CARD_V2_SCHEMA_VERSION = "research_card_v2"
RESEARCH_CARD_V2_RENDERER_VERSION = "research_card_renderer_v5_structured_items"


class AssessmentEvidenceItemV1(CognitiveContractModel):
    item_id: str = Field(min_length=1, max_length=240)
    kind: Literal[
        "verified_fact",
        "attributed_claim",
        "deterministic_measurement",
        "historical_context",
        "hypothesis",
        "unknown",
    ]
    summary: str = Field(min_length=1, max_length=1200)
    value: BoundedReason | int | float | bool | None = None
    unit: str | None = Field(default=None, max_length=80)
    source_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=20)


ASSESSMENT_SOURCE_EXCERPT_MAX_CHARS = 2400


class AssessmentSourceSemanticAnnotationV1(CognitiveContractModel):
    """Exact material semantics colocated with one selected source excerpt."""

    atom_id: str = Field(min_length=1, max_length=240)
    atom_kind: Literal["event", "relation"]
    source_mode: Literal["original", "reply", "quote", "retweet", "news"]
    claim_kind: BoundedLabel
    claim_mode: BoundedLabel | None = None
    speech_act: BoundedLabel | None = None
    tone: BoundedLabel | None = None
    intent: BoundedLabel | None = None
    stance: BoundedLabel | None = None

    @model_validator(mode="after")
    def validate_atom_shape(self) -> AssessmentSourceSemanticAnnotationV1:
        if self.atom_kind == "event":
            if not all((self.claim_mode, self.speech_act)) or self.stance is not None:
                raise ValueError("event source annotation requires event semantics only")
        elif any((self.claim_mode, self.speech_act, self.tone, self.intent)) or self.stance is None:
            raise ValueError("relation source annotation requires relation semantics only")
        return self


class AssessmentSourceExcerptV1(CognitiveContractModel):
    source_ref: CognitiveOwnerRefV1
    text: str = Field(min_length=1, max_length=ASSESSMENT_SOURCE_EXCERPT_MAX_CHARS)
    # Optional for backwards-compatible loading of immutable packs created
    # before exact per-excerpt semantics were projected.  New owner reads fill
    # all four fields from the same validated attention contribution/material
    # basis pair; none is inferred from source prose.
    actor_key: BoundedLabel | None = None
    root_key: BoundedLabel | None = None
    cluster_key: BoundedLabel | None = None
    semantic_annotations: tuple[AssessmentSourceSemanticAnnotationV1, ...] | None = Field(
        default=None,
        min_length=1,
        max_length=4,
    )

    @model_validator(mode="after")
    def validate_exact_context(self) -> AssessmentSourceExcerptV1:
        context = (self.actor_key, self.root_key, self.cluster_key, self.semantic_annotations)
        if any(value is not None for value in context) and any(value is None for value in context):
            raise ValueError("source excerpt exact context must be complete or absent")
        return self


class AssessmentGraphPathV1(CognitiveContractModel):
    path_id: str = Field(min_length=1, max_length=240)
    node_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=2, max_length=4)
    relation_types: tuple[BoundedLabel, ...] = Field(min_length=1, max_length=3)
    evidence_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=20)

    @model_validator(mode="after")
    def validate_depth(self) -> AssessmentGraphPathV1:
        if len(self.node_refs) != len(self.relation_types) + 1:
            raise ValueError("graph path requires one more node than relations")
        return self


class AssessmentRetrievalManifestV1(CognitiveContractModel):
    layer: Literal[
        "identity",
        "metadata",
        "market",
        "onchain",
        "actor",
        "reputation",
        "semantic",
        "relationship",
        "graph",
        "exploratory_graph",
        "memory",
        "outcome",
    ]
    policy_version: str = Field(min_length=1, max_length=160)
    cutoff: AwareDatetime = Field(description="Inclusive known-at cutoff for retrieval selection")
    event_time_cutoff: AwareDatetime | None = None
    selected_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=2000)
    cap: int = Field(ge=1, le=2000)
    candidate_count: int = Field(ge=0)
    truncated: bool
    missing_reasons: tuple[BoundedReason, ...] = Field(default=(), max_length=50)

    @model_validator(mode="after")
    def validate_manifest(self) -> AssessmentRetrievalManifestV1:
        if self.candidate_count > self.cap + 1:
            raise ValueError("LIMIT+1 retrieval candidate_count cannot exceed cap + 1")
        if len(self.selected_refs) != min(self.candidate_count, self.cap):
            raise ValueError("selected refs must equal min(candidate_count, cap)")
        if self.truncated != (self.candidate_count == self.cap + 1):
            raise ValueError("retrieval truncation must use LIMIT+1 semantics")
        if any(ref.known_at > self.cutoff for ref in self.selected_refs):
            raise ValueError("retrieval ref cannot be known after cutoff")
        if self.event_time_cutoff and any(
            ref.event_at is not None and ref.event_at > self.event_time_cutoff for ref in self.selected_refs
        ):
            raise ValueError("retrieval event cannot be later than event_time_cutoff")
        return self


class AssessmentPackV1(CognitiveContractModel):
    contract: Literal["assessment_pack_v1"] = "assessment_pack_v1"
    pack_id: str = Field(min_length=1, max_length=240)
    scope_kind: Literal["subject", "window", "portfolio", "source_cohort"]
    subject_refs: tuple[CognitiveSubjectRefV1, ...] = Field(min_length=1, max_length=20)
    as_of: AwareDatetime
    trigger_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=100)
    previous_view_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=50)
    timeline_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=40)
    source_excerpts: tuple[AssessmentSourceExcerptV1, ...] = Field(default=(), max_length=24)
    attention_snapshots: tuple[AttentionSnapshotV1, ...] = Field(default=(), max_length=7)
    actor_keys: tuple[BoundedLabel, ...] = Field(default=(), max_length=16)
    actor_profile_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=16)
    semantic_neighbour_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=12)
    graph_paths: tuple[AssessmentGraphPathV1, ...] = Field(default=(), max_length=12)
    # Graphiti is a derived associative memory, not canonical relationship
    # state. Keep it physically separate from graph_paths so a retrieved
    # hypothesis can enrich reasoning without acquiring fact authority.
    exploratory_graph_memory: tuple[AssessmentEvidenceItemV1, ...] = Field(default=(), max_length=12)
    memory_items: tuple[AssessmentEvidenceItemV1, ...] = Field(default=(), max_length=12)
    market_onchain_facts: tuple[AssessmentEvidenceItemV1, ...] = Field(default=(), max_length=20)
    contradictions: tuple[AssessmentEvidenceItemV1, ...] = Field(default=(), max_length=12)
    other_evidence: tuple[AssessmentEvidenceItemV1, ...] = Field(default=(), max_length=40)
    retrieval_manifests: tuple[AssessmentRetrievalManifestV1, ...] = Field(default=(), max_length=20)
    missingness: tuple[BoundedReason, ...] = Field(default=(), max_length=100)

    @model_validator(mode="after")
    def validate_causal_pack(self) -> AssessmentPackV1:
        refs = (
            *self.trigger_refs,
            *self.previous_view_refs,
            *self.timeline_refs,
            *self.actor_profile_refs,
            *self.semantic_neighbour_refs,
        )
        refs += tuple(ref for subject in self.subject_refs for ref in owner_refs_from_subject(subject))
        refs += tuple(excerpt.source_ref for excerpt in self.source_excerpts)
        refs += tuple(ref for path in self.graph_paths for ref in (*path.node_refs, *path.evidence_refs))
        evidence = (
            *self.exploratory_graph_memory,
            *self.memory_items,
            *self.market_onchain_facts,
            *self.contradictions,
            *self.other_evidence,
        )
        refs += tuple(ref for item in evidence for ref in item.source_refs)
        refs += tuple(ref for manifest in self.retrieval_manifests for ref in manifest.selected_refs)
        if any(ref.known_at > self.as_of for ref in refs):
            raise ValueError("assessment pack cannot contain future-known nested refs")
        if any(manifest.cutoff > self.as_of for manifest in self.retrieval_manifests):
            raise ValueError("retrieval cutoff cannot exceed pack as_of")
        if any(snapshot.as_of > self.as_of for snapshot in self.attention_snapshots):
            raise ValueError("attention snapshot cannot be later than pack as_of")
        serialized = self.model_dump_json(exclude_none=True)
        if len(serialized) > ASSESSMENT_PACK_MAX_SERIALIZED_CHARS:
            raise ValueError(f"serialized assessment pack exceeds {ASSESSMENT_PACK_MAX_SERIALIZED_CHARS} characters")
        return self

    @property
    def assessment_pack_fingerprint(self) -> str:
        payload = self.model_dump(mode="json", exclude_none=True)
        if not self.exploratory_graph_memory:
            payload.pop("exploratory_graph_memory", None)
        encoded = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()
        return hashlib.sha256(encoded).hexdigest()

    @property
    def legacy_assessment_pack_fingerprint_without_actor_keys(self) -> str | None:
        """Return the pre-actor_keys identity only for an empty actor-key set."""

        if self.actor_keys:
            return None
        payload = self.model_dump(mode="json", exclude_none=True)
        payload.pop("actor_keys", None)
        if not self.exploratory_graph_memory:
            payload.pop("exploratory_graph_memory", None)
        encoded = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()
        return hashlib.sha256(encoded).hexdigest()


class CognitiveAssessmentDraftV1(CognitiveContractModel):
    """Provider response schema without server-owned identity or lineage."""

    contract: Literal["cognitive_assessment_draft_v1"] = "cognitive_assessment_draft_v1"
    what_changed: str = Field(min_length=1, max_length=4000)
    why_now: str = Field(min_length=1, max_length=4000)
    attention_shape: str = Field(min_length=1, max_length=3000)
    non_obvious_connections: tuple[BoundedReason, ...] = Field(default=(), max_length=20)
    competing_explanations: tuple[BoundedReason, ...] = Field(default=(), max_length=20)
    supporting_claim_refs: tuple[BoundedRefText, ...] = Field(default=(), max_length=100)
    contradicting_claim_refs: tuple[BoundedRefText, ...] = Field(default=(), max_length=100)
    unknowns: tuple[BoundedReason, ...] = Field(default=(), max_length=50)
    red_flags: tuple[BoundedReason, ...] = Field(default=(), max_length=50)
    what_to_watch: tuple[BoundedReason, ...] = Field(default=(), max_length=50)
    what_changes_the_view: tuple[BoundedReason, ...] = Field(default=(), max_length=50)
    research_posture: str = Field(min_length=1, max_length=160)
    research_posture_reason: str = Field(min_length=1, max_length=2000)
    confidence: float = Field(ge=0, le=1)
    confidence_reasons: tuple[BoundedReason, ...] = Field(default=(), max_length=50)


class AssessmentAnalyticalAtomV2(CognitiveContractModel):
    """One explicitly non-established synthesis grounded in closed manifest atoms."""

    kind: Literal["attributed", "hypothesis", "unknown"]
    statement: str = Field(min_length=1, max_length=1200)
    fact_refs: tuple[BoundedRefText, ...] = Field(min_length=1, max_length=20)
    evidence_refs: tuple[BoundedRefText, ...] = Field(min_length=1, max_length=40)
    subject_ids: tuple[BoundedRefText, ...] = Field(default=(), max_length=20)
    numeric_values: tuple[str, ...] = Field(default=(), max_length=20)


class AssessmentTemporalComparisonV2(CognitiveContractModel):
    left_fact_ref: BoundedRefText
    right_fact_ref: BoundedRefText
    relation: Literal["before", "same_time", "after"]


class CognitiveAssessmentDraftV2(CognitiveContractModel):
    """MiniMax v2 response: exact facts plus typed, non-established analysis."""

    contract: Literal["cognitive_assessment_draft_v2"] = "cognitive_assessment_draft_v2"
    subject_ids: tuple[BoundedRefText, ...] = Field(min_length=1, max_length=20)
    what_changed_fact_refs: tuple[BoundedRefText, ...] = Field(min_length=1, max_length=20)
    why_now_fact_refs: tuple[BoundedRefText, ...] = Field(min_length=1, max_length=20)
    attention_shape_fact_refs: tuple[BoundedRefText, ...] = Field(min_length=1, max_length=20)
    analytical_connections: tuple[AssessmentAnalyticalAtomV2, ...] = Field(default=(), max_length=20)
    competing_explanations: tuple[AssessmentAnalyticalAtomV2, ...] = Field(default=(), max_length=20)
    uncertainties: tuple[AssessmentAnalyticalAtomV2, ...] = Field(default=(), max_length=50)
    red_flags: tuple[AssessmentAnalyticalAtomV2, ...] = Field(default=(), max_length=50)
    what_to_watch: tuple[AssessmentAnalyticalAtomV2, ...] = Field(default=(), max_length=50)
    invalidation_conditions: tuple[AssessmentAnalyticalAtomV2, ...] = Field(default=(), max_length=50)
    temporal_comparisons: tuple[AssessmentTemporalComparisonV2, ...] = Field(default=(), max_length=40)
    research_posture: Literal[
        "monitor_only",
        "insufficient_evidence",
        "contradictory_evidence",
    ]
    research_posture_reason: AssessmentAnalyticalAtomV2
    confidence: float = Field(ge=0, le=1)
    confidence_reasons: tuple[AssessmentAnalyticalAtomV2, ...] = Field(default=(), max_length=50)


class AssessmentFactBindingV3(CognitiveContractModel):
    """One exact fact and only the evidence refs server-linked to that fact."""

    fact_ref: BoundedRefText
    evidence_refs: tuple[BoundedRefText, ...] = Field(min_length=1, max_length=40)


class AssessmentAnalyticalAtomV3(CognitiveContractModel):
    """Rich final analysis grounded through case-specific fact/evidence bindings."""

    kind: Literal["attributed", "hypothesis", "unknown"]
    statement: str = Field(min_length=1, max_length=1600)
    fact_bindings: tuple[AssessmentFactBindingV3, ...] = Field(min_length=1, max_length=20)
    subject_ids: tuple[BoundedRefText, ...] = Field(default=(), max_length=20)
    numeric_values: tuple[str, ...] = Field(default=(), max_length=20)


class CognitiveAssessmentDraftV3(CognitiveContractModel):
    """MiniMax v3 response with per-case closed vocabulary and rich final analysis."""

    contract: Literal["cognitive_assessment_draft_v3"] = "cognitive_assessment_draft_v3"
    subject_ids: tuple[BoundedRefText, ...] = Field(min_length=1, max_length=20)
    what_changed_fact_refs: tuple[BoundedRefText, ...] = Field(min_length=1, max_length=20)
    why_now_fact_refs: tuple[BoundedRefText, ...] = Field(min_length=1, max_length=20)
    attention_shape_fact_refs: tuple[BoundedRefText, ...] = Field(min_length=1, max_length=20)
    analytical_connections: tuple[AssessmentAnalyticalAtomV3, ...] = Field(default=(), max_length=20)
    competing_explanations: tuple[AssessmentAnalyticalAtomV3, ...] = Field(default=(), max_length=20)
    uncertainties: tuple[AssessmentAnalyticalAtomV3, ...] = Field(default=(), max_length=50)
    red_flags: tuple[AssessmentAnalyticalAtomV3, ...] = Field(default=(), max_length=50)
    what_to_watch: tuple[AssessmentAnalyticalAtomV3, ...] = Field(default=(), max_length=50)
    invalidation_conditions: tuple[AssessmentAnalyticalAtomV3, ...] = Field(default=(), max_length=50)
    temporal_comparisons: tuple[AssessmentTemporalComparisonV2, ...] = Field(default=(), max_length=40)
    research_posture: Literal[
        "monitor_only",
        "insufficient_evidence",
        "contradictory_evidence",
    ]
    research_posture_reason: AssessmentAnalyticalAtomV3
    confidence: float = Field(ge=0, le=1)
    confidence_reasons: tuple[AssessmentAnalyticalAtomV3, ...] = Field(default=(), max_length=50)


class SemanticEntityRelationHypothesisV1(CognitiveContractModel):
    """Non-authoritative relation proposal between two exact semantic candidate facts."""

    left_candidate_fact_ref: BoundedRefText
    right_candidate_fact_ref: BoundedRefText
    relation: Literal["same", "different", "related", "unknown"]
    evidence_refs: tuple[BoundedRefText, ...] = Field(min_length=2, max_length=40)
    rationale: str = Field(min_length=1, max_length=1200)
    confidence: float = Field(ge=0, le=1)
    identity_authority: Literal[False] = False

    @model_validator(mode="after")
    def validate_distinct_candidates(self) -> SemanticEntityRelationHypothesisV1:
        if self.left_candidate_fact_ref == self.right_candidate_fact_ref:
            raise ValueError("semantic relation hypothesis requires two distinct candidate facts")
        return self


class CognitiveAssessmentDraftV4(CognitiveAssessmentDraftV3):
    """MiniMax v4 response with typed, evidence-bound semantic relation hypotheses."""

    contract: Literal["cognitive_assessment_draft_v4"] = "cognitive_assessment_draft_v4"
    entity_relation_hypotheses: tuple[SemanticEntityRelationHypothesisV1, ...] = Field(default=(), max_length=20)


class CognitiveAssessmentDraftV7(CognitiveContractModel):
    """MiniMax v7 response with separate established and attributed ref roles."""

    contract: Literal["cognitive_assessment_draft_v7"] = "cognitive_assessment_draft_v7"
    subject_ids: tuple[BoundedRefText, ...] = Field(min_length=1, max_length=20)
    what_changed_established_fact_refs: tuple[BoundedRefText, ...] = Field(default=(), max_length=20)
    what_changed_attributed_claim_refs: tuple[BoundedRefText, ...] = Field(default=(), max_length=20)
    why_now_established_fact_refs: tuple[BoundedRefText, ...] = Field(default=(), max_length=20)
    why_now_attributed_claim_refs: tuple[BoundedRefText, ...] = Field(default=(), max_length=20)
    attention_shape_fact_refs: tuple[BoundedRefText, ...] = Field(default=(), max_length=20)
    analytical_connections: tuple[AssessmentAnalyticalAtomV3, ...] = Field(default=(), max_length=20)
    competing_explanations: tuple[AssessmentAnalyticalAtomV3, ...] = Field(default=(), max_length=20)
    uncertainties: tuple[AssessmentAnalyticalAtomV3, ...] = Field(default=(), max_length=50)
    red_flags: tuple[AssessmentAnalyticalAtomV3, ...] = Field(default=(), max_length=50)
    what_to_watch: tuple[AssessmentAnalyticalAtomV3, ...] = Field(default=(), max_length=50)
    invalidation_conditions: tuple[AssessmentAnalyticalAtomV3, ...] = Field(default=(), max_length=50)
    temporal_comparisons: tuple[AssessmentTemporalComparisonV2, ...] = Field(default=(), max_length=40)
    research_posture: Literal[
        "monitor_only",
        "insufficient_evidence",
        "contradictory_evidence",
    ]
    research_posture_reason: AssessmentAnalyticalAtomV3
    confidence: float = Field(ge=0, le=1)
    confidence_reasons: tuple[AssessmentAnalyticalAtomV3, ...] = Field(default=(), max_length=50)
    entity_relation_hypotheses: tuple[SemanticEntityRelationHypothesisV1, ...] = Field(default=(), max_length=20)

    @model_validator(mode="after")
    def validate_citable_summary_refs(self) -> CognitiveAssessmentDraftV7:
        if not (self.what_changed_established_fact_refs or self.what_changed_attributed_claim_refs):
            raise ValueError("what_changed requires an established fact or attributed claim ref")
        if not (self.why_now_established_fact_refs or self.why_now_attributed_claim_refs):
            raise ValueError("why_now requires an established fact or attributed claim ref")
        return self


ShortFieldName = Literal["what_changed", "why_now", "attention_shape", "non_obvious_connections", "uncertainty"]
SHORT_FIELD_NAMES = ("what_changed", "why_now", "attention_shape", "non_obvious_connections", "uncertainty")
COGNITIVE_ASSESSMENT_M3_V8_PROMPT_VERSION = "cognitive-assessment-m3-v8-short-fields"
COGNITIVE_ASSESSMENT_VALIDATOR_V8_VERSION = "cognitive_assessment_validator_v8_short_fields"
COGNITIVE_ASSESSMENT_M3_V9_PROMPT_VERSION = "cognitive-assessment-m3-v9-server-bound-evidence"
COGNITIVE_ASSESSMENT_VALIDATOR_V9_VERSION = "cognitive_assessment_validator_v9_server_bound_evidence"
COGNITIVE_ASSESSMENT_M3_V10_PROMPT_VERSION = "cognitive-assessment-m3-v10-full-report"
COGNITIVE_ASSESSMENT_VALIDATOR_V10_VERSION = "cognitive_assessment_validator_v10_full_report"
COGNITIVE_ASSESSMENT_M3_V11_PROMPT_VERSION = "cognitive-assessment-m3-v11-grounded-stories"
COGNITIVE_ASSESSMENT_VALIDATOR_V11_VERSION = "cognitive_assessment_validator_v11_grounded_stories"
COGNITIVE_ASSESSMENT_M3_V12_PROMPT_VERSION = "cognitive-assessment-m3-v12-publication-story"
COGNITIVE_ASSESSMENT_VALIDATOR_V12_VERSION = "cognitive_assessment_validator_v12_publication_story"


class CognitiveShortDraftFieldsV1(CognitiveContractModel):
    what_changed: AssessmentAnalyticalAtomV3 | None = None
    why_now: AssessmentAnalyticalAtomV3 | None = None
    attention_shape: AssessmentAnalyticalAtomV3 | None = None
    non_obvious_connections: AssessmentAnalyticalAtomV3 | None = None
    uncertainty: AssessmentAnalyticalAtomV3 | None = None


class CognitiveAssessmentDraftV8(CognitiveAssessmentDraftV7):
    contract: Literal["cognitive_assessment_draft_v8_short_fields"] = "cognitive_assessment_draft_v8_short_fields"
    short_fields: CognitiveShortDraftFieldsV1


class CognitiveAssessmentDraftV10(CognitiveAssessmentDraftV7):
    """Full M3/V7 report on the V10 server-bound evidence wire.

    V10 intentionally has no presentation-only short fields: provider output is
    the complete citable report, while the server restores the selected facts'
    exact evidence refs before the unchanged V7 semantic validation runs.
    """

    contract: Literal["cognitive_assessment_draft_v10_full_report"] = "cognitive_assessment_draft_v10_full_report"


class CognitiveStoryTermV1(CognitiveContractModel):
    """One human-facing name or market value copied from one selected fact."""

    surface: str = Field(min_length=1, max_length=320)
    role: Literal[
        "actor",
        "asset",
        "ticker",
        "address",
        "chain",
        "amount",
        "multiple",
        "loss",
        "time",
        "other",
    ]
    fact_ref: BoundedRefText


class CognitiveStoryItemV1(CognitiveContractModel):
    """A complete grounded market thought retained as one downstream selection unit."""

    kind: Literal["attributed", "hypothesis", "unknown"]
    claim: str = Field(min_length=1, max_length=4000)
    trader_payoff: str = Field(min_length=1, max_length=2400)
    counterpoint: str | None = Field(default=None, min_length=1, max_length=2400)
    open_question: str | None = Field(default=None, min_length=1, max_length=2400)
    fact_bindings: tuple[AssessmentFactBindingV3, ...] = Field(min_length=1, max_length=20)
    subject_ids: tuple[BoundedRefText, ...] = Field(min_length=1, max_length=20)
    actor_keys: tuple[BoundedRefText, ...] = Field(default=(), max_length=20)
    terms: tuple[CognitiveStoryTermV1, ...] = Field(min_length=1, max_length=40)


class CognitiveAssessmentDraftV11(CognitiveAssessmentDraftV10):
    """V10 report plus complete, source-bound story units for held consumers."""

    contract: Literal["cognitive_assessment_draft_v11_grounded_stories"] = (
        "cognitive_assessment_draft_v11_grounded_stories"
    )
    story_items: tuple[CognitiveStoryItemV1, ...] = Field(default=(), max_length=8)


class CognitivePublicationStoryV1(CognitiveContractModel):
    """One DeepSeek-authored story selected for exact held channel rendering."""

    source_story_index: int = Field(ge=0, le=7)
    telegram_text: str = Field(min_length=1, max_length=4000)
    x_text: str | None = Field(default=None, min_length=1, max_length=280)
    fact_bindings: tuple[AssessmentFactBindingV3, ...] = Field(min_length=1, max_length=20)
    subject_ids: tuple[BoundedRefText, ...] = Field(min_length=1, max_length=20)
    actor_keys: tuple[BoundedRefText, ...] = Field(default=(), max_length=20)
    terms: tuple[CognitiveStoryTermV1, ...] = Field(min_length=1, max_length=40)


class CognitiveAssessmentDraftV12(CognitiveAssessmentDraftV11):
    """V11 evidence report plus one optional channel-ready authored story."""

    contract: Literal["cognitive_assessment_draft_v12_publication_story"] = (
        "cognitive_assessment_draft_v12_publication_story"
    )
    publication_story: CognitivePublicationStoryV1 | None = None


class CognitiveShortFieldV1(CognitiveContractModel):
    field_name: ShortFieldName
    status: Literal["available", "missing"]
    content: str | None = Field(default=None, min_length=1, max_length=160)
    missing_reason: Literal["not_supplied", "too_long", "multiple_sentences", "duplicate_prefix"] | None = None
    fact_bindings: tuple[AssessmentFactBindingV3, ...] = Field(default=(), max_length=20)
    display_semantics: Literal["attributed", "inference", "hypothesis", "unknown"] = "unknown"

    @model_validator(mode="after")
    def validate_presence(self) -> CognitiveShortFieldV1:
        if self.status == "available":
            if self.content is None or self.missing_reason is not None or not self.fact_bindings:
                raise ValueError("available short field requires content and evidence without missingness")
        elif self.content is not None or self.missing_reason is None or self.fact_bindings:
            raise ValueError("missing short field cannot contain substituted content or evidence")
        return self


class CognitiveReportFieldBindingV1(CognitiveContractModel):
    """Exact provider-supplied fact bindings for one finalized report field."""

    field_path: str = Field(min_length=1, max_length=240)
    fact_bindings: tuple[AssessmentFactBindingV3, ...] = Field(min_length=1, max_length=20)


class CognitiveAssessmentV1(CognitiveAssessmentDraftV1):
    contract: Literal["cognitive_assessment_v1"] = "cognitive_assessment_v1"
    schema_version: Literal["cognitive_assessment_v1"] = COGNITIVE_ASSESSMENT_SCHEMA_VERSION
    prompt_version: Literal[
        "cognitive-assessment-m3-v1",
        "cognitive-assessment-m3-v2",
        "cognitive-assessment-qwen37plus-v1",
    ] = COGNITIVE_ASSESSMENT_PROMPT_VERSION
    validator_version: Literal[
        "cognitive_assessment_validator_v1",
        "cognitive_assessment_validator_v2",
    ] = COGNITIVE_ASSESSMENT_VALIDATOR_VERSION
    model_route: Literal[
        "minimax:MiniMax-M3",
        "openrouter:qwen/qwen3.7-plus",
    ] = COGNITIVE_ASSESSMENT_MODEL_ROUTE
    assessment_id: str = Field(min_length=1, max_length=240)
    scope_kind: Literal["subject", "window", "portfolio"]
    subject_refs: tuple[CognitiveSubjectRefV1, ...] = Field(min_length=1, max_length=20)
    pack_fingerprint: str = Field(min_length=64, max_length=64)
    as_of: AwareDatetime
    lineage: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=20)
    publication_authority: Literal["none"] = "none"

    @model_validator(mode="after")
    def validate_assessment_refs(self) -> CognitiveAssessmentV1:
        refs = (*self.lineage,)
        refs += tuple(ref for subject in self.subject_refs for ref in owner_refs_from_subject(subject))
        if any(ref.known_at > self.as_of for ref in refs):
            raise ValueError("assessment cannot contain future-known nested refs")
        return self


class CognitiveAssessmentM3V3(CognitiveAssessmentV1):
    """V1 semantic assessment populated by the separately versioned M3 v3 policy."""

    prompt_version: Literal["cognitive-assessment-m3-v3"] = COGNITIVE_ASSESSMENT_M3_V3_PROMPT_VERSION
    validator_version: Literal["cognitive_assessment_validator_v3"] = COGNITIVE_ASSESSMENT_VALIDATOR_V3_VERSION


class CognitiveAssessmentM3V4(CognitiveAssessmentV1):
    """Existing assessment semantics plus non-authoritative entity-relation proposals."""

    prompt_version: Literal["cognitive-assessment-m3-v4-entity-relations"] = COGNITIVE_ASSESSMENT_M3_V4_PROMPT_VERSION
    validator_version: Literal["cognitive_assessment_validator_v4"] = COGNITIVE_ASSESSMENT_VALIDATOR_V4_VERSION
    entity_relation_hypotheses: tuple[SemanticEntityRelationHypothesisV1, ...] = Field(default=(), max_length=20)


class CognitiveAssessmentM3V5(CognitiveAssessmentM3V4):
    """M3 v5 preserves attributed market language without granting trade authority."""

    prompt_version: Literal["cognitive-assessment-m3-v5-attributed-market-language"] = (
        COGNITIVE_ASSESSMENT_M3_V5_PROMPT_VERSION
    )
    validator_version: Literal["cognitive_assessment_validator_v5"] = COGNITIVE_ASSESSMENT_VALIDATOR_V5_VERSION


class CognitiveAssessmentM3V6(CognitiveAssessmentM3V4):
    """M3 v6 receives one lossless semantic projection instead of triplicated context."""

    prompt_version: Literal["cognitive-assessment-m3-v6-semantic-provider-projection"] = (
        COGNITIVE_ASSESSMENT_M3_V6_PROMPT_VERSION
    )
    validator_version: Literal["cognitive_assessment_validator_v6"] = COGNITIVE_ASSESSMENT_VALIDATOR_V6_VERSION


class CognitiveAssessmentM3V7(CognitiveAssessmentM3V4):
    """M3 v7 separates citable claim roles and excludes state context from facts."""

    prompt_version: Literal["cognitive-assessment-m3-v7-citable-semantic-projection"] = (
        COGNITIVE_ASSESSMENT_M3_V7_PROMPT_VERSION
    )
    validator_version: Literal["cognitive_assessment_validator_v7"] = COGNITIVE_ASSESSMENT_VALIDATOR_V7_VERSION
    # Widened for the same reason as CognitiveAssessmentM3V9 below:
    # finalize_cognitive_assessment() builds a CognitiveAssessmentM3V7 as an
    # internal report scaffold even when finalizing a V9/OpenRouter-routed
    # draft (it re-derives the V9 identity from that intermediate V7 report),
    # so it must accept the exact same route shapes V9 does. Direct M3 v7
    # policy usage never carries an OpenRouter route; only the V9 recursive
    # path does.
    model_route: str = Field(pattern=ASSESSMENT_PRIMARY_ROUTE_PATTERN, default=COGNITIVE_ASSESSMENT_MODEL_ROUTE)
    # V10 finalization uses this model as an internal report scaffold.  V13
    # source-trigger packs therefore need their exact source_cohort scope here
    # without mutating the frozen CognitiveAssessmentV1 schema.
    scope_kind: Literal["subject", "window", "portfolio", "source_cohort"]


class CognitiveAssessmentM3V8(CognitiveAssessmentM3V4):
    prompt_version: Literal["cognitive-assessment-m3-v8-short-fields"] = COGNITIVE_ASSESSMENT_M3_V8_PROMPT_VERSION
    validator_version: Literal["cognitive_assessment_validator_v8_short_fields"] = (
        COGNITIVE_ASSESSMENT_VALIDATOR_V8_VERSION
    )
    short_fields: tuple[CognitiveShortFieldV1, ...] = Field(min_length=5, max_length=5)
    report_field_bindings: tuple[CognitiveReportFieldBindingV1, ...] = Field(default=(), max_length=300)

    @model_validator(mode="after")
    def validate_short_field_order(self) -> CognitiveAssessmentM3V8:
        if tuple(field.field_name for field in self.short_fields) != SHORT_FIELD_NAMES:
            raise ValueError("short fields must preserve the complete versioned presentation order")
        return self


class CognitiveAssessmentM3V9(CognitiveAssessmentM3V8):
    """V8 semantics with server-owned evidence expansion on the provider wire."""

    prompt_version: Literal["cognitive-assessment-m3-v9-server-bound-evidence"] = (
        COGNITIVE_ASSESSMENT_M3_V9_PROMPT_VERSION
    )
    validator_version: Literal["cognitive_assessment_validator_v9_server_bound_evidence"] = (
        COGNITIVE_ASSESSMENT_VALIDATOR_V9_VERSION
    )
    # Widened here rather than on the frozen CognitiveAssessmentV1 base: only
    # the M3 v9 lineage gained OpenRouter routes, and widening the base's
    # model_route enum would change CognitiveAssessmentV1.model_json_schema()
    # and trip _assert_frozen_schema_fingerprints() for every other,
    # unrelated draft version. DeepSeek is the primary contract's default
    # here (2026-09-18). Historical MiniMax and other OpenRouter values remain
    # parseable for stored V9 rows only; active runtime resolution is exact
    # DeepSeek and finalize_cognitive_assessment always passes it explicitly.
    model_route: str = Field(
        pattern=ASSESSMENT_PRIMARY_ROUTE_PATTERN,
        default=COGNITIVE_ASSESSMENT_DEEPSEEK_MODEL_ROUTE,
    )


class CognitiveAssessmentM3V10(CognitiveAssessmentM3V4):
    """Full V7/M3 assessment with server-owned evidence bindings.

    This deliberately does not inherit the V8 presentation contract.  The
    durable V10 artifact contains the complete report and its deterministic
    report-field bindings, not a lossy short-field projection.
    """

    prompt_version: Literal["cognitive-assessment-m3-v10-full-report"] = COGNITIVE_ASSESSMENT_M3_V10_PROMPT_VERSION
    validator_version: Literal["cognitive_assessment_validator_v10_full_report"] = (
        COGNITIVE_ASSESSMENT_VALIDATOR_V10_VERSION
    )
    report_field_bindings: tuple[CognitiveReportFieldBindingV1, ...] = Field(default=(), max_length=300)
    model_route: str = Field(
        pattern=ASSESSMENT_PRIMARY_ROUTE_PATTERN,
        default=COGNITIVE_ASSESSMENT_DEEPSEEK_MODEL_ROUTE,
    )
    scope_kind: Literal["subject", "window", "portfolio", "source_cohort"]


class CognitiveAssessmentM3V11(CognitiveAssessmentM3V10):
    """Full V10 report plus coherent grounded stories, without a lossy summary layer."""

    prompt_version: Literal["cognitive-assessment-m3-v11-grounded-stories"] = (
        COGNITIVE_ASSESSMENT_M3_V11_PROMPT_VERSION
    )
    validator_version: Literal["cognitive_assessment_validator_v11_grounded_stories"] = (
        COGNITIVE_ASSESSMENT_VALIDATOR_V11_VERSION
    )
    story_items: tuple[CognitiveStoryItemV1, ...] = Field(default=(), max_length=8)


class CognitiveAssessmentM3V12(CognitiveAssessmentM3V11):
    """V11 history plus the exact DeepSeek-authored held publication text."""

    prompt_version: Literal["cognitive-assessment-m3-v12-publication-story"] = (
        COGNITIVE_ASSESSMENT_M3_V12_PROMPT_VERSION
    )
    validator_version: Literal["cognitive_assessment_validator_v12_publication_story"] = (
        COGNITIVE_ASSESSMENT_VALIDATOR_V12_VERSION
    )
    publication_story: CognitivePublicationStoryV1 | None = None


CognitiveAssessment = (
    CognitiveAssessmentM3V12
    | CognitiveAssessmentM3V11
    | CognitiveAssessmentM3V10
    |
    CognitiveAssessmentM3V9
    | CognitiveAssessmentM3V8
    | CognitiveAssessmentM3V7
    | CognitiveAssessmentM3V6
    | CognitiveAssessmentM3V5
    | CognitiveAssessmentM3V4
    | CognitiveAssessmentM3V3
    | CognitiveAssessmentV1
)


class CognitiveReviewMaterialRevisionV1(CognitiveContractModel):
    contract: Literal["cognitive_review_material_revision_v1"] = "cognitive_review_material_revision_v1"
    schema_version: Literal["cognitive_review_material_revision_v1"] = "cognitive_review_material_revision_v1"
    revision_id: str = Field(min_length=1, max_length=240)
    revision_number: Literal[1] = 1
    review_material: CognitiveReviewMaterialV1
    supersedes_revision_id: None = None
    trigger_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=100)
    changed_fields: tuple[BoundedLabel, ...] = ("review_material",)
    reason: Literal["review"] = "review"
    revised_at: AwareDatetime

    @model_validator(mode="after")
    def validate_material_revision(self) -> CognitiveReviewMaterialRevisionV1:
        if self.review_material.as_of > self.revised_at or any(ref.known_at > self.revised_at for ref in self.trigger_refs):
            raise ValueError("review material revision cannot use future evidence")
        return self


class CognitiveRevisionV1(CognitiveContractModel):
    contract: Literal["cognitive_revision_v1"] = "cognitive_revision_v1"
    schema_version: Literal["cognitive_revision_v1"] = COGNITIVE_REVISION_SCHEMA_VERSION
    revision_id: str = Field(min_length=1, max_length=240)
    revision_number: int = Field(ge=1)
    assessment: CognitiveAssessmentV1
    supersedes_revision_id: str | None = Field(default=None, max_length=240)
    trigger_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=100)
    changed_fields: tuple[BoundedLabel, ...] = Field(min_length=1, max_length=100)
    reason: Literal["new_evidence", "identity_correction", "contradiction", "review", "outcome"]
    revised_at: AwareDatetime

    @model_validator(mode="after")
    def validate_revision(self) -> CognitiveRevisionV1:
        if self.revision_number == 1 and self.supersedes_revision_id is not None:
            raise ValueError("first revision cannot supersede another revision")
        if self.revision_number > 1 and self.supersedes_revision_id is None:
            raise ValueError("later revision requires supersedes_revision_id")
        if self.assessment.as_of > self.revised_at or any(ref.known_at > self.revised_at for ref in self.trigger_refs):
            raise ValueError("revision cannot use future assessment or trigger refs")
        return self


class CognitiveRevisionM3V3(CognitiveRevisionV1):
    """Revision subtype preserving the M3 v3 assessment policy on reload."""

    assessment: CognitiveAssessmentM3V3


class CognitiveRevisionM3V4(CognitiveRevisionV1):
    """Revision subtype preserving M3 v4 entity-relation hypotheses on reload."""

    assessment: CognitiveAssessmentM3V4


class CognitiveRevisionM3V5(CognitiveRevisionV1):
    assessment: CognitiveAssessmentM3V5


class CognitiveRevisionM3V6(CognitiveRevisionV1):
    assessment: CognitiveAssessmentM3V6


class CognitiveRevisionM3V7(CognitiveRevisionV1):
    assessment: CognitiveAssessmentM3V7


class CognitiveRevisionM3V8(CognitiveRevisionV1):
    assessment: CognitiveAssessmentM3V8


class CognitiveRevisionM3V9(CognitiveRevisionV1):
    assessment: CognitiveAssessmentM3V9


class CognitiveRevisionM3V10(CognitiveRevisionV1):
    assessment: CognitiveAssessmentM3V10


class CognitiveRevisionM3V11(CognitiveRevisionV1):
    assessment: CognitiveAssessmentM3V11


class CognitiveRevisionM3V12(CognitiveRevisionV1):
    assessment: CognitiveAssessmentM3V12


CognitiveRevision = (
    CognitiveReviewMaterialRevisionV1
    | CognitiveRevisionV1
    | CognitiveRevisionM3V3
    | CognitiveRevisionM3V4
    | CognitiveRevisionM3V5
    | CognitiveRevisionM3V6
    | CognitiveRevisionM3V7
    | CognitiveRevisionM3V8
    | CognitiveRevisionM3V9
    | CognitiveRevisionM3V10
    | CognitiveRevisionM3V11
    | CognitiveRevisionM3V12
)


def validate_cognitive_revision(value: object) -> CognitiveRevision:
    payload = value.model_dump(mode="python", exclude_none=False) if hasattr(value, "model_dump") else value
    if isinstance(payload, dict) and payload.get("contract") == "cognitive_review_material_revision_v1":
        return CognitiveReviewMaterialRevisionV1.model_validate(payload)
    if (
        isinstance(payload, dict)
        and isinstance(payload.get("assessment"), dict)
        and payload["assessment"].get("prompt_version") == COGNITIVE_ASSESSMENT_M3_V12_PROMPT_VERSION
    ):
        return CognitiveRevisionM3V12.model_validate(payload)
    if (
        isinstance(payload, dict)
        and isinstance(payload.get("assessment"), dict)
        and payload["assessment"].get("prompt_version") == COGNITIVE_ASSESSMENT_M3_V11_PROMPT_VERSION
    ):
        return CognitiveRevisionM3V11.model_validate(payload)
    if (
        isinstance(payload, dict)
        and isinstance(payload.get("assessment"), dict)
        and payload["assessment"].get("prompt_version") == COGNITIVE_ASSESSMENT_M3_V10_PROMPT_VERSION
    ):
        return CognitiveRevisionM3V10.model_validate(payload)
    if (
        isinstance(payload, dict)
        and isinstance(payload.get("assessment"), dict)
        and payload["assessment"].get("prompt_version") == COGNITIVE_ASSESSMENT_M3_V9_PROMPT_VERSION
    ):
        return CognitiveRevisionM3V9.model_validate(payload)
    if (
        isinstance(payload, dict)
        and isinstance(payload.get("assessment"), dict)
        and payload["assessment"].get("prompt_version") == COGNITIVE_ASSESSMENT_M3_V8_PROMPT_VERSION
    ):
        return CognitiveRevisionM3V8.model_validate(payload)
    if (
        isinstance(payload, dict)
        and isinstance(payload.get("assessment"), dict)
        and payload["assessment"].get("prompt_version") == COGNITIVE_ASSESSMENT_M3_V7_PROMPT_VERSION
    ):
        return CognitiveRevisionM3V7.model_validate(payload)
    if (
        isinstance(payload, dict)
        and isinstance(payload.get("assessment"), dict)
        and payload["assessment"].get("prompt_version") == COGNITIVE_ASSESSMENT_M3_V6_PROMPT_VERSION
    ):
        return CognitiveRevisionM3V6.model_validate(payload)
    if (
        isinstance(payload, dict)
        and isinstance(payload.get("assessment"), dict)
        and payload["assessment"].get("prompt_version") == COGNITIVE_ASSESSMENT_M3_V5_PROMPT_VERSION
    ):
        return CognitiveRevisionM3V5.model_validate(payload)
    if (
        isinstance(payload, dict)
        and isinstance(payload.get("assessment"), dict)
        and payload["assessment"].get("prompt_version") == "cognitive-assessment-m3-v4-entity-relations"
    ):
        return CognitiveRevisionM3V4.model_validate(payload)
    if (
        isinstance(payload, dict)
        and isinstance(payload.get("assessment"), dict)
        and payload["assessment"].get("prompt_version") == "cognitive-assessment-m3-v3"
    ):
        return CognitiveRevisionM3V3.model_validate(payload)
    return CognitiveRevisionV1.model_validate(payload)


class RenderedFieldV1(CognitiveContractModel):
    field_name: str = Field(min_length=1, max_length=120)
    content: str = Field(min_length=1, max_length=4000)
    evidence_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=50)


class ResearchCardV1(CognitiveContractModel):
    """Deterministic renderer payload for one exact assessment revision."""

    contract: Literal["research_card_v1"] = "research_card_v1"
    schema_version: Literal["research_card_v1"] = RESEARCH_CARD_SCHEMA_VERSION
    card_id: str = Field(min_length=1, max_length=240)
    as_of: AwareDatetime
    revision_ref: CognitiveOwnerRefV1
    assessment_id: str = Field(min_length=1, max_length=240)
    subject_refs: tuple[CognitiveSubjectRefV1, ...] = Field(min_length=1, max_length=20)
    attention_snapshot_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=20)
    state_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=20)
    timeline_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=100)
    rendered_fields: tuple[RenderedFieldV1, ...] = Field(default=(), max_length=30)
    renderer_version: str = Field(min_length=1, max_length=160)
    publication_authority: Literal["none"] = "none"

    @model_validator(mode="after")
    def validate_renderer_refs(self) -> ResearchCardV1:
        refs = (self.revision_ref, *self.attention_snapshot_refs, *self.state_refs, *self.timeline_refs)
        refs += tuple(ref for subject in self.subject_refs for ref in owner_refs_from_subject(subject))
        refs += tuple(ref for field in self.rendered_fields for ref in field.evidence_refs)
        if any(ref.known_at > self.as_of for ref in refs):
            raise ValueError("research card cannot contain future-known nested refs")
        return self


class RenderedFieldItemV1(CognitiveContractModel):
    """One preserved assessment item with its exact item-level provenance."""

    item_path: str = Field(min_length=1, max_length=240)
    content: str = Field(min_length=1, max_length=4000)
    evidence_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=20)


class RenderedFieldV2(CognitiveContractModel):
    field_name: str = Field(min_length=1, max_length=120)
    content: str = Field(min_length=1, max_length=4000)
    evidence_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=50)
    items: tuple[RenderedFieldItemV1, ...] = Field(default=(), max_length=50)

    @model_validator(mode="after")
    def validate_items(self) -> RenderedFieldV2:
        if len({item.item_path for item in self.items}) != len(self.items):
            raise ValueError("rendered field item paths must be unique")
        return self


class ResearchCardV2(CognitiveContractModel):
    """Structured deterministic renderer payload for one exact v8 revision."""

    contract: Literal["research_card_v2"] = "research_card_v2"
    schema_version: Literal["research_card_v2"] = RESEARCH_CARD_V2_SCHEMA_VERSION
    card_id: str = Field(min_length=1, max_length=240)
    as_of: AwareDatetime
    revision_ref: CognitiveOwnerRefV1
    assessment_id: str = Field(min_length=1, max_length=240)
    subject_refs: tuple[CognitiveSubjectRefV1, ...] = Field(min_length=1, max_length=20)
    attention_snapshot_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=20)
    state_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=20)
    timeline_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=100)
    rendered_fields: tuple[RenderedFieldV2, ...] = Field(default=(), max_length=30)
    renderer_version: Literal[
        "research_card_renderer_v5_structured_items"
    ] = RESEARCH_CARD_V2_RENDERER_VERSION
    publication_authority: Literal["none"] = "none"

    @model_validator(mode="after")
    def validate_renderer_refs(self) -> ResearchCardV2:
        refs = (self.revision_ref, *self.attention_snapshot_refs, *self.state_refs, *self.timeline_refs)
        refs += tuple(ref for subject in self.subject_refs for ref in owner_refs_from_subject(subject))
        refs += tuple(ref for field in self.rendered_fields for ref in field.evidence_refs)
        refs += tuple(ref for field in self.rendered_fields for item in field.items for ref in item.evidence_refs)
        if any(ref.known_at > self.as_of for ref in refs):
            raise ValueError("research card cannot contain future-known nested refs")
        return self


class ResearchReviewMaterialCardV1(CognitiveContractModel):
    contract: Literal["research_review_material_card_v1"] = "research_review_material_card_v1"
    card_id: str = Field(min_length=1, max_length=240)
    revision_ref: CognitiveOwnerRefV1
    material_id: str = Field(pattern=r"^cognitive-review-material:[0-9a-f]{64}$")
    as_of: AwareDatetime
    renderer_version: Literal["research_card_renderer_v6_review_material"] = "research_card_renderer_v6_review_material"
    review_material: CognitiveReviewMaterialV1
    publication_authority: Literal["none"] = "none"

    @model_validator(mode="after")
    def validate_material_card(self) -> ResearchReviewMaterialCardV1:
        if self.material_id != self.review_material.material_id or self.review_material.as_of > self.as_of:
            raise ValueError("review material card identity or clock diverges")
        if self.revision_ref.known_at > self.as_of:
            raise ValueError("review material card uses a future revision")
        return self


ResearchCard = ResearchReviewMaterialCardV1 | ResearchCardV2 | ResearchCardV1


def validate_research_card(value: object) -> ResearchCard:
    payload = (
        value.model_dump(mode="python", exclude_none=False)
        if isinstance(value, CognitiveContractModel)
        else value
    )
    if isinstance(payload, dict) and payload.get("contract") == "research_review_material_card_v1":
        return ResearchReviewMaterialCardV1.model_validate(payload)
    if isinstance(payload, dict) and payload.get("contract") == RESEARCH_CARD_V2_SCHEMA_VERSION:
        return ResearchCardV2.model_validate(payload)
    return ResearchCardV1.model_validate(payload)


__all__ = [
    "CognitiveAssessment",
    "CognitiveAssessmentM3V10",
    "CognitiveAssessmentM3V11",
    "CognitiveAssessmentM3V12",
    "CognitiveAssessmentM3V8",
    "CognitiveAssessmentM3V9",
    "CognitiveRevisionM3V8",
    "CognitiveRevisionM3V9",
    "CognitiveAssessmentDraftV8",
    "CognitiveAssessmentDraftV10",
    "CognitiveAssessmentDraftV11",
    "CognitiveAssessmentDraftV12",
    "CognitivePublicationStoryV1",
    "CognitiveStoryItemV1",
    "CognitiveStoryTermV1",
    "CognitiveShortFieldV1",
    "CognitiveReportFieldBindingV1",
    "CognitiveShortDraftFieldsV1",
    "SHORT_FIELD_NAMES",
    "COGNITIVE_ASSESSMENT_M3_V8_PROMPT_VERSION",
    "COGNITIVE_ASSESSMENT_VALIDATOR_V8_VERSION",
    "COGNITIVE_ASSESSMENT_M3_V9_PROMPT_VERSION",
    "COGNITIVE_ASSESSMENT_VALIDATOR_V9_VERSION",
    "COGNITIVE_ASSESSMENT_M3_V10_PROMPT_VERSION",
    "COGNITIVE_ASSESSMENT_VALIDATOR_V10_VERSION",
    "COGNITIVE_ASSESSMENT_M3_V11_PROMPT_VERSION",
    "COGNITIVE_ASSESSMENT_VALIDATOR_V11_VERSION",
    "COGNITIVE_ASSESSMENT_M3_V12_PROMPT_VERSION",
    "COGNITIVE_ASSESSMENT_VALIDATOR_V12_VERSION",
    "ASSESSMENT_PACK_MAX_SERIALIZED_CHARS",
    "AssessmentEvidenceItemV1",
    "AssessmentGraphPathV1",
    "AssessmentAnalyticalAtomV2",
    "AssessmentAnalyticalAtomV3",
    "AssessmentFactBindingV3",
    "AssessmentTemporalComparisonV2",
    "AssessmentPackV1",
    "AssessmentRetrievalManifestV1",
    "AssessmentSourceExcerptV1",
    "AssessmentSourceSemanticAnnotationV1",
    "CognitiveAssessmentV1",
    "CognitiveAssessmentDraftV1",
    "CognitiveAssessmentDraftV2",
    "CognitiveAssessmentDraftV3",
    "CognitiveAssessmentDraftV4",
    "CognitiveAssessmentDraftV7",
    "CognitiveAssessmentM3V3",
    "CognitiveAssessmentM3V4",
    "CognitiveAssessmentM3V5",
    "CognitiveAssessmentM3V6",
    "CognitiveAssessmentM3V7",
    "COGNITIVE_ASSESSMENT_M3_V2_PROMPT_VERSION",
    "COGNITIVE_ASSESSMENT_M3_V3_PROMPT_VERSION",
    "COGNITIVE_ASSESSMENT_M3_V4_PROMPT_VERSION",
    "COGNITIVE_ASSESSMENT_M3_V5_PROMPT_VERSION",
    "COGNITIVE_ASSESSMENT_M3_V6_PROMPT_VERSION",
    "COGNITIVE_ASSESSMENT_M3_V7_PROMPT_VERSION",
    "COGNITIVE_ASSESSMENT_MODEL_ROUTE",
    "COGNITIVE_ASSESSMENT_PROMPT_VERSION",
    "COGNITIVE_ASSESSMENT_QWEN_PLUS_MODEL_ROUTE",
    "COGNITIVE_ASSESSMENT_QWEN_PLUS_PROMPT_VERSION",
    "COGNITIVE_ASSESSMENT_SCHEMA_VERSION",
    "COGNITIVE_ASSESSMENT_VALIDATOR_VERSION",
    "COGNITIVE_ASSESSMENT_VALIDATOR_V2_VERSION",
    "COGNITIVE_ASSESSMENT_VALIDATOR_V3_VERSION",
    "COGNITIVE_ASSESSMENT_VALIDATOR_V4_VERSION",
    "COGNITIVE_ASSESSMENT_VALIDATOR_V5_VERSION",
    "COGNITIVE_ASSESSMENT_VALIDATOR_V6_VERSION",
    "COGNITIVE_ASSESSMENT_VALIDATOR_V7_VERSION",
    "COGNITIVE_REVISION_SCHEMA_VERSION",
    "CognitiveRevisionV1",
    "CognitiveRevisionM3V3",
    "CognitiveRevisionM3V4",
    "CognitiveRevisionM3V5",
    "CognitiveRevisionM3V6",
    "CognitiveRevisionM3V7",
    "CognitiveRevisionM3V10",
    "CognitiveRevisionM3V11",
    "CognitiveRevisionM3V12",
    "SemanticEntityRelationHypothesisV1",
    "CognitiveRevision",
    "validate_cognitive_revision",
    "RenderedFieldItemV1",
    "RenderedFieldV1",
    "RenderedFieldV2",
    "ResearchCard",
    "ResearchCardV1",
    "ResearchCardV2",
    "RESEARCH_CARD_RENDERER_VERSION",
    "RESEARCH_CARD_SCHEMA_VERSION",
    "RESEARCH_CARD_V2_RENDERER_VERSION",
    "RESEARCH_CARD_V2_SCHEMA_VERSION",
    "validate_research_card",
]
