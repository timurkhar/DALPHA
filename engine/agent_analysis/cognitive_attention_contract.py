"""Storage-neutral causal attention measurement contracts."""

from __future__ import annotations

from datetime import timedelta
from typing import Annotated, Any, Literal

from pydantic import AwareDatetime, Field, StringConstraints, model_validator

from agent_analysis.cognitive_canonicalization import (
    COGNITIVE_CANONICAL_JSON_VERSION,
    canonical_json_bytes,
    canonical_sha256,
)
from agent_analysis.cognitive_observation_contract import (
    BoundedLabel,
    BoundedReason,
    CognitiveContractModel,
    CognitiveOwnerRefV1,
    CognitiveSubjectRefV1,
    SemanticNeighbourManifestV1,
    owner_refs_from_subject,
)

ATTENTION_MEASUREMENT_POLICY_VERSION = "cognitive_attention_measurement_v1"
ATTENTION_SNAPSHOT_IDENTITY_VERSION = "cognitive_attention_snapshot_identity_v1"
ATTENTION_SNAPSHOT_RECORD_VERSION = "cognitive_attention_snapshot_record_v1"
ATTENTION_CURRENT_CAP = 500
ATTENTION_FIRST_SEEN_CAP = 2_000
ATTENTION_TARGET_BINDING_CAP = 4
ATTENTION_ATOM_PROOF_CAP = 4
ATTENTION_CONTRIBUTION_MAX_BYTES = 8_192
ATTENTION_CURRENT_MANIFEST_MAX_BYTES = 4_194_304
ATTENTION_FIRST_SEEN_MANIFEST_MAX_BYTES = 16_777_216
ATTENTION_ALPHA_LINEAGE_MAX_BYTES = 262_144
ATTENTION_SEMANTIC_NEIGHBOUR_MAX_BYTES = 131_072
ATTENTION_SNAPSHOT_PAYLOAD_MAX_BYTES = 4_194_304
ATTENTION_RECORD_MAX_BYTES = 33_554_432
ATTENTION_ACCEPTED_X_PROJECTION_VERSIONS = frozenset(
    {
        "polling-projection-v2",
        "chronological-queue-v1",
    }
)

ATTENTION_HISTORY_METRICS = frozenset(
    {
        "first_seen_at",
        "new_actor_count",
        "new_actor_share",
        "new_actor_velocity_5m",
        "new_actor_velocity_15m",
        "new_actor_velocity_30m",
    }
)

_SHA256 = r"^[0-9a-f]{64}$"
_EntityAtomId = Annotated[
    str,
    StringConstraints(pattern=r"^cognitive-entity-v2:[0-9a-f]{64}$", max_length=160),
]
_SemanticAtomId = Annotated[
    str,
    StringConstraints(pattern=r"^cognitive-(?:event|relation)-v2:[0-9a-f]{64}$", max_length=160),
]
_CompactLineageKey = Annotated[str, StringConstraints(min_length=1, max_length=160)]


def _require_canonical_bound(value: Any, maximum: int, label: str) -> None:
    if len(canonical_json_bytes(value)) > maximum:
        raise ValueError(f"{label} exceeds canonical bound")


def _ref_key(ref: CognitiveOwnerRefV1) -> bytes:
    return canonical_json_bytes(ref.model_dump(mode="python", exclude_none=False))


def attention_subject_semantic_payload(subject: CognitiveSubjectRefV1) -> dict[str, Any]:
    return {
        "authority": subject.authority,
        "contract": subject.subject_contract,
        "kind": subject.subject_kind,
        "objectId": subject.subject_id,
        "version": subject.subject_version,
    }


def attention_subject_ref_fingerprint(subject: CognitiveSubjectRefV1) -> str:
    return canonical_sha256(attention_subject_semantic_payload(subject))


def cognitive_attention_snapshot_identity_payload(
    subject: CognitiveSubjectRefV1,
    *,
    as_of: AwareDatetime,
) -> dict[str, Any]:
    return {
        "canonicalizationVersion": COGNITIVE_CANONICAL_JSON_VERSION,
        "identityVersion": ATTENTION_SNAPSHOT_IDENTITY_VERSION,
        "measurementPolicyVersion": ATTENTION_MEASUREMENT_POLICY_VERSION,
        "snapshotSchemaVersion": "attention_snapshot_v1",
        "subject": attention_subject_semantic_payload(subject),
        "asOf": as_of,
    }


def cognitive_attention_snapshot_id(
    subject: CognitiveSubjectRefV1,
    *,
    as_of: AwareDatetime,
) -> str:
    return "cognitive-attention-snapshot:" + canonical_sha256(
        cognitive_attention_snapshot_identity_payload(subject, as_of=as_of)
    )


def _ordered_ref_subset(
    values: tuple[CognitiveOwnerRefV1, ...],
    population: tuple[CognitiveOwnerRefV1, ...],
) -> bool:
    population_keys = [_ref_key(item) for item in population]
    value_keys = [_ref_key(item) for item in values]
    if len(value_keys) != len(set(value_keys)):
        return False
    return value_keys == [item for item in population_keys if item in set(value_keys)]


class AttentionTargetEntityBindingV1(CognitiveContractModel):
    contract: Literal["attention_target_entity_binding_v1"] = "attention_target_entity_binding_v1"
    entity_atom_id: _EntityAtomId
    entity_semantic_fingerprint: str = Field(pattern=_SHA256)
    entity_role: Literal[
        "primary_subject",
        "contract_identity",
        "comparison",
        "quoted_context",
        "related_project",
        "incidental_mention",
        "rejected_identity",
    ]
    resolution_output_fingerprint: str = Field(pattern=_SHA256)
    subject_ref_fingerprint: str = Field(pattern=_SHA256)


class AttentionTypedAtomProofV1(CognitiveContractModel):
    contract: Literal["attention_typed_atom_proof_v1"] = "attention_typed_atom_proof_v1"
    atom_id: _SemanticAtomId
    atom_kind: Literal["event", "relation"]
    semantic_fingerprint: str = Field(pattern=_SHA256)
    atom_endpoint_entity_atom_ids: tuple[_EntityAtomId, ...] = Field(min_length=1, max_length=2)
    subject_participant_entity_atom_ids: tuple[_EntityAtomId, ...] = Field(min_length=1, max_length=2)

    @model_validator(mode="after")
    def validate_endpoints(self) -> AttentionTypedAtomProofV1:
        expected_prefix = f"cognitive-{self.atom_kind}-v2:"
        if not self.atom_id.startswith(expected_prefix):
            raise ValueError("atom proof kind does not match atom id")
        expected_endpoint_count = 1 if self.atom_kind == "event" else 2
        if len(self.atom_endpoint_entity_atom_ids) != expected_endpoint_count:
            raise ValueError("atom proof endpoint count does not match atom kind")
        if len(set(self.atom_endpoint_entity_atom_ids)) != len(self.atom_endpoint_entity_atom_ids):
            raise ValueError("atom proof endpoints must be unique")
        participants = self.subject_participant_entity_atom_ids
        if len(set(participants)) != len(participants):
            raise ValueError("subject participant endpoints must be unique")
        expected_participants = tuple(item for item in self.atom_endpoint_entity_atom_ids if item in set(participants))
        if participants != expected_participants:
            raise ValueError("subject participants must be an ordered subset of atom endpoints")
        if self.atom_kind == "event" and participants != self.atom_endpoint_entity_atom_ids:
            raise ValueError("event participation must equal its subject endpoint")
        return self


class AttentionMeasurementContributionV1(CognitiveContractModel):
    contract: Literal["attention_measurement_contribution_v1"] = "attention_measurement_contribution_v1"
    policy_version: Literal["cognitive_attention_measurement_v1"] = ATTENTION_MEASUREMENT_POLICY_VERSION
    canonicalization_version: Literal["cognitive_canonical_json_v1"] = COGNITIVE_CANONICAL_JSON_VERSION
    basis_ref: CognitiveOwnerRefV1
    decision_ref: CognitiveOwnerRefV1
    target_entity_bindings: tuple[AttentionTargetEntityBindingV1, ...] = Field(
        min_length=1, max_length=ATTENTION_TARGET_BINDING_CAP
    )
    target_binding_candidate_count: int = Field(ge=1, le=ATTENTION_TARGET_BINDING_CAP + 1)
    target_binding_selected_count: int = Field(ge=1, le=ATTENTION_TARGET_BINDING_CAP)
    target_binding_cap: Literal[4] = ATTENTION_TARGET_BINDING_CAP
    target_binding_limit_plus_one_applied: Literal[True] = True
    target_binding_truncated: bool
    selected_typed_atoms: tuple[AttentionTypedAtomProofV1, ...] = Field(
        min_length=1, max_length=ATTENTION_ATOM_PROOF_CAP
    )
    atom_candidate_count: int = Field(ge=1, le=ATTENTION_ATOM_PROOF_CAP + 1)
    atom_selected_count: int = Field(ge=1, le=ATTENTION_ATOM_PROOF_CAP)
    atom_cap: Literal[4] = ATTENTION_ATOM_PROOF_CAP
    atom_limit_plus_one_applied: Literal[True] = True
    atom_truncated: bool
    evidence_ref: CognitiveOwnerRefV1
    root_key: _CompactLineageKey
    actor_key: _CompactLineageKey
    cluster_key: _CompactLineageKey
    event_at: AwareDatetime
    known_at: AwareDatetime
    contribution_fingerprint: str = Field(pattern=_SHA256)

    def fingerprint_payload(self) -> dict[str, Any]:
        payload = self.model_dump(mode="python", exclude_none=False)
        payload.pop("contribution_fingerprint", None)
        return payload

    @model_validator(mode="after")
    def validate_contribution(self) -> AttentionMeasurementContributionV1:
        if (
            self.basis_ref.authority != "agent_graph.cognitive_material_input_basis"
            or self.basis_ref.contract != "cognitive_material_input_basis_v1"
            or self.basis_ref.version != "cognitive_material_basis_policy_v1"
            or not self.basis_ref.fingerprint
        ):
            raise ValueError("attention contribution requires the exact material basis ref")
        if (
            self.decision_ref.authority != "agent_graph.cognitive_material_decision"
            or self.decision_ref.contract != "cognitive_material_decision_v1"
            or self.decision_ref.version != "cognitive_material_policy_v2"
            or not self.decision_ref.fingerprint
        ):
            raise ValueError("attention contribution requires the exact material decision ref")
        if self.basis_ref.event_at != self.decision_ref.event_at:
            raise ValueError("basis and decision refs must share the causal as_of")
        if self.evidence_ref.authority == "public.polling_window_tweet":
            if (
                self.evidence_ref.contract != "polling_window_tweet_projection_v2"
                or self.evidence_ref.version not in ATTENTION_ACCEPTED_X_PROJECTION_VERSIONS
            ):
                raise ValueError("X contribution evidence must use the accepted window projection")
        elif self.evidence_ref.authority == "agent_graph.telegram_message_version":
            if (
                self.evidence_ref.contract != "telegram_normalized_evidence_v1"
                or self.evidence_ref.version is None
                or len(self.evidence_ref.version) != 64
            ):
                raise ValueError("Telegram contribution evidence must use the accepted message version")
        else:
            raise ValueError("attention contribution evidence owner is unsupported")
        if not self.evidence_ref.fingerprint or len(self.evidence_ref.object_id) > 240:
            raise ValueError("attention contribution evidence ref is not compact and versioned")
        if self.evidence_ref.event_at is None or self.event_at != self.evidence_ref.event_at:
            raise ValueError("contribution event_at must equal its evidence owner clock")
        if self.known_at != max(
            self.evidence_ref.known_at,
            self.basis_ref.known_at,
            self.decision_ref.known_at,
        ):
            raise ValueError("contribution known_at must be the complete causal maximum")
        bindings = self.target_entity_bindings
        binding_ids = tuple(item.entity_atom_id for item in bindings)
        if binding_ids != tuple(sorted(binding_ids)) or len(binding_ids) != len(set(binding_ids)):
            raise ValueError("target entity bindings must be canonical and unique")
        if len({item.subject_ref_fingerprint for item in bindings}) != 1:
            raise ValueError("all target bindings must resolve to the same snapshot subject")
        expected_binding_selected = min(self.target_binding_candidate_count, self.target_binding_cap)
        if (
            self.target_binding_selected_count != expected_binding_selected
            or self.target_binding_selected_count != len(bindings)
            or self.target_binding_truncated != (self.target_binding_candidate_count == self.target_binding_cap + 1)
        ):
            raise ValueError("target binding LIMIT+1 metadata mismatch")
        atoms = self.selected_typed_atoms
        atom_ids = tuple(item.atom_id for item in atoms)
        if atom_ids != tuple(sorted(atom_ids)) or len(atom_ids) != len(set(atom_ids)):
            raise ValueError("typed atom proofs must be canonical and unique")
        expected_atom_selected = min(self.atom_candidate_count, self.atom_cap)
        if (
            self.atom_selected_count != expected_atom_selected
            or self.atom_selected_count != len(atoms)
            or self.atom_truncated != (self.atom_candidate_count == self.atom_cap + 1)
        ):
            raise ValueError("atom proof LIMIT+1 metadata mismatch")
        binding_id_set = set(binding_ids)
        if any(not set(item.subject_participant_entity_atom_ids).issubset(binding_id_set) for item in atoms):
            raise ValueError("atom subject participants must have target bindings")
        if self.contribution_fingerprint != canonical_sha256(self.fingerprint_payload()):
            raise ValueError("attention contribution fingerprint mismatch")
        _require_canonical_bound(
            self.model_dump(mode="python", exclude_none=False),
            ATTENTION_CONTRIBUTION_MAX_BYTES,
            "attention contribution",
        )
        return self


class AttentionQueryManifestV1(CognitiveContractModel):
    contract: Literal["attention_query_manifest_v1"] = "attention_query_manifest_v1"
    query_version: Literal["attention_query_plan_v1"] = "attention_query_plan_v1"
    basis_contract_version: Literal["cognitive_material_input_basis_v1"] = (
        "cognitive_material_input_basis_v1"
    )
    basis_policy_version: Literal["cognitive_material_basis_policy_v1"] = (
        "cognitive_material_basis_policy_v1"
    )
    observation_contract_version: Literal["cognitive_observation_v2"] = "cognitive_observation_v2"
    observation_identity_version: Literal["cognitive_observation_identity_v2"] = (
        "cognitive_observation_identity_v2"
    )
    observation_fingerprint_version: Literal["cognitive_observation_fingerprint_v2"] = (
        "cognitive_observation_fingerprint_v2"
    )
    x_evidence_contract_version: Literal["polling_window_tweet_projection_v2"] = (
        "polling_window_tweet_projection_v2"
    )
    x_evidence_projection_version: Literal["polling-projection-v2"] = "polling-projection-v2"
    telegram_evidence_contract_version: Literal["telegram_normalized_evidence_v1"] = (
        "telegram_normalized_evidence_v1"
    )
    ordering_version: Literal["attention_contribution_order_v1"] = (
        "attention_contribution_order_v1"
    )
    policy_version: Literal["cognitive_attention_measurement_v1"] = ATTENTION_MEASUREMENT_POLICY_VERSION
    canonicalization_version: Literal["cognitive_canonical_json_v1"] = COGNITIVE_CANONICAL_JSON_VERSION
    subject_ref: CognitiveSubjectRefV1
    range_kind: Literal["current_baseline", "first_seen"]
    as_of: AwareDatetime
    known_at_cutoff: AwareDatetime
    range_start: AwareDatetime | None = None
    range_end: AwareDatetime
    start_inclusive: Literal[False] = False
    end_inclusive: Literal[True] = True
    status: Literal["complete", "partial", "missing"]
    candidate_count: int = Field(ge=0, le=ATTENTION_FIRST_SEEN_CAP + 1)
    selected_count: int = Field(ge=0, le=ATTENTION_FIRST_SEEN_CAP)
    cap: Literal[500, 2000]
    limit_plus_one_applied: Literal[True] = True
    truncated: bool
    missing_reasons: tuple[BoundedReason, ...] = Field(default=(), max_length=50)
    contributions: tuple[AttentionMeasurementContributionV1, ...] = Field(
        default=(), max_length=ATTENTION_FIRST_SEEN_CAP
    )
    query_fingerprint: str = Field(pattern=_SHA256)
    selection_fingerprint: str = Field(pattern=_SHA256)

    def query_fingerprint_payload(self) -> dict[str, Any]:
        return {
            "basisContractVersion": self.basis_contract_version,
            "basisPolicyVersion": self.basis_policy_version,
            "canonicalizationVersion": self.canonicalization_version,
            "cap": self.cap,
            "endInclusive": self.end_inclusive,
            "knownAtCutoff": self.known_at_cutoff,
            "limitPlusOneApplied": self.limit_plus_one_applied,
            "observationContractVersion": self.observation_contract_version,
            "observationFingerprintVersion": self.observation_fingerprint_version,
            "observationIdentityVersion": self.observation_identity_version,
            "orderingVersion": self.ordering_version,
            "policyVersion": self.policy_version,
            "queryVersion": self.query_version,
            "rangeEnd": self.range_end,
            "rangeKind": self.range_kind,
            "rangeStart": self.range_start,
            "startInclusive": self.start_inclusive,
            "subject": attention_subject_semantic_payload(self.subject_ref),
            "telegramEvidenceContractVersion": self.telegram_evidence_contract_version,
            "xEvidenceContractVersion": self.x_evidence_contract_version,
            "xEvidenceProjectionVersion": self.x_evidence_projection_version,
        }

    def fingerprint_payload(self) -> dict[str, Any]:
        payload = self.model_dump(mode="python", exclude_none=False)
        payload.pop("selection_fingerprint", None)
        return payload

    @property
    def evidence_refs(self) -> tuple[CognitiveOwnerRefV1, ...]:
        return tuple(item.evidence_ref for item in self.contributions)

    @model_validator(mode="after")
    def validate_manifest(self) -> AttentionQueryManifestV1:
        expected_cap = ATTENTION_CURRENT_CAP if self.range_kind == "current_baseline" else ATTENTION_FIRST_SEEN_CAP
        expected_start = self.as_of - timedelta(minutes=120)
        if self.cap != expected_cap:
            raise ValueError("attention query cap does not match range kind")
        if self.known_at_cutoff != self.as_of:
            raise ValueError("attention query known-at cutoff must equal as_of")
        if (
            self.subject_ref.identity_status not in {"exact", "resolved"}
            or self.subject_ref.subject_version is None
            or not owner_refs_from_subject(self.subject_ref)
            or any(ref.known_at > self.as_of for ref in owner_refs_from_subject(self.subject_ref))
        ):
            raise ValueError("attention query requires one causal versioned owner subject")
        if self.range_kind == "current_baseline":
            if self.range_start != expected_start or self.range_end != self.as_of:
                raise ValueError("current attention manifest must cover the exact 120 minute range")
        elif self.range_start is not None or self.range_end != expected_start:
            raise ValueError("first-seen manifest must end at the baseline boundary")
        if self.candidate_count > self.cap + 1:
            raise ValueError("attention query candidate count exceeds LIMIT+1")
        if (
            self.selected_count != min(self.candidate_count, self.cap)
            or self.selected_count != len(self.contributions)
            or self.truncated != (self.candidate_count == self.cap + 1)
        ):
            raise ValueError("attention query LIMIT+1 metadata mismatch")
        if self.status == "complete":
            if self.truncated or self.missing_reasons:
                raise ValueError("complete attention query cannot be truncated or missing")
        elif self.status == "partial":
            if not self.contributions or not self.missing_reasons:
                raise ValueError("partial attention query requires usable rows and missingness")
        elif self.contributions or not self.missing_reasons:
            raise ValueError("missing attention query requires zero usable rows and missingness")
        keys = [
            (
                item.event_at,
                item.known_at,
                _ref_key(item.evidence_ref),
                item.basis_ref.object_id,
                item.decision_ref.object_id,
            )
            for item in self.contributions
        ]
        if keys != sorted(keys) or len({_ref_key(item.evidence_ref) for item in self.contributions}) != len(
            self.contributions
        ):
            raise ValueError("attention contributions must be canonical and evidence-deduplicated")
        for item in self.contributions:
            if item.known_at > self.as_of:
                raise ValueError("attention contribution cannot be known after manifest as_of")
            if self.range_kind == "current_baseline" and not (self.range_start < item.event_at <= self.range_end):
                raise ValueError("current attention contribution is outside its event range")
            if self.range_kind == "first_seen" and item.event_at > self.range_end:
                raise ValueError("first-seen contribution is outside its event range")
        if self.query_fingerprint != canonical_sha256(self.query_fingerprint_payload()):
            raise ValueError("attention query plan fingerprint mismatch")
        if self.selection_fingerprint != canonical_sha256(self.fingerprint_payload()):
            raise ValueError("attention query manifest fingerprint mismatch")
        maximum = (
            ATTENTION_CURRENT_MANIFEST_MAX_BYTES
            if self.range_kind == "current_baseline"
            else ATTENTION_FIRST_SEEN_MANIFEST_MAX_BYTES
        )
        _require_canonical_bound(
            self.model_dump(mode="python", exclude_none=False),
            maximum,
            f"{self.range_kind} attention manifest",
        )
        return self


class AttentionAlphaLineageManifestV1(CognitiveContractModel):
    contract: Literal["attention_alpha_lineage_manifest_v1"] = "attention_alpha_lineage_manifest_v1"
    policy_version: Literal["attention_alpha_lineage_v1"] = "attention_alpha_lineage_v1"
    cutoff: AwareDatetime
    status: Literal["complete", "partial", "missing"]
    proposal_ref: CognitiveOwnerRefV1 | None = None
    admission_ref: CognitiveOwnerRefV1 | None = None
    thread_episode_ref: CognitiveOwnerRefV1 | None = None
    story_ref: CognitiveOwnerRefV1 | None = None
    transition_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=20)
    missing_reasons: tuple[BoundedReason, ...] = Field(default=(), max_length=50)
    manifest_fingerprint: str = Field(pattern=_SHA256)

    @property
    def selected_refs(self) -> tuple[CognitiveOwnerRefV1, ...]:
        optional = tuple(
            item
            for item in (
                self.proposal_ref,
                self.admission_ref,
                self.thread_episode_ref,
                self.story_ref,
            )
            if item is not None
        )
        return (*optional, *self.transition_refs)

    @model_validator(mode="after")
    def validate_manifest(self) -> AttentionAlphaLineageManifestV1:
        expected_pairs = (
            (self.proposal_ref, "agent_graph.alpha_thread_membership_proposal", "alpha_membership_proposal_v1"),
            (self.admission_ref, "agent_graph.alpha_membership_admission", "alpha_membership_admission_v1"),
            (self.thread_episode_ref, "agent_graph.alpha_thread_episode", "alpha_thread_episode_v1"),
            (self.story_ref, "agent_graph.alpha_story", "alpha_story_v1"),
        )
        for ref, authority, contract in expected_pairs:
            if ref is not None and (
                ref.authority != authority
                or ref.contract != contract
                or not ref.version
                or not ref.fingerprint
            ):
                raise ValueError("Alpha lineage ref does not match its accepted owner")
        for ref in self.transition_refs:
            if (
                ref.authority != "agent_graph.alpha_story_transition"
                or ref.contract != "alpha_story_transition_v1"
                or not ref.version
                or not ref.fingerprint
            ):
                raise ValueError("Alpha transition ref does not match its accepted owner")
        if any(item.known_at > self.cutoff for item in self.selected_refs):
            raise ValueError("Alpha lineage ref cannot be known after cutoff")
        if tuple(sorted(self.transition_refs, key=_ref_key)) != self.transition_refs or len(
            {_ref_key(item) for item in self.transition_refs}
        ) != len(self.transition_refs):
            raise ValueError("Alpha transition refs must be canonical and unique")
        if any(
            item is not None
            for item in (
                self.admission_ref,
                self.thread_episode_ref,
                self.story_ref,
            )
        ) or self.transition_refs:
            if self.proposal_ref is None:
                raise ValueError("Alpha lineage descendants require their proposal root")
        if (self.thread_episode_ref is None) != (self.story_ref is None):
            raise ValueError("Alpha story and thread episode must occur together")
        if self.admission_ref is not None and not (
            self.proposal_ref and self.thread_episode_ref and self.story_ref
        ):
            raise ValueError("Alpha admission requires proposal, episode and story refs")
        if self.transition_refs and not (
            self.proposal_ref and self.thread_episode_ref and self.story_ref
        ):
            raise ValueError("Alpha transitions require the complete proposal, episode and story chain")
        if self.status == "complete":
            if not (
                self.proposal_ref
                and self.admission_ref
                and self.thread_episode_ref
                and self.story_ref
                and self.transition_refs
            ) or self.missing_reasons:
                raise ValueError("complete Alpha lineage requires the admitted chain and a transition")
        elif self.status == "partial":
            if not self.selected_refs or not self.missing_reasons:
                raise ValueError("partial Alpha lineage requires refs and missingness")
            if (
                self.proposal_ref
                and self.thread_episode_ref
                and self.story_ref
                and self.admission_ref is None
                and "alpha_admission_version_unavailable" not in self.missing_reasons
            ):
                raise ValueError("partial Alpha lineage must expose unavailable admission version")
            if (
                self.proposal_ref
                and self.admission_ref
                and self.thread_episode_ref
                and self.story_ref
                and not self.transition_refs
                and "alpha_story_transition_missing" not in self.missing_reasons
            ):
                raise ValueError("partial Alpha lineage must expose missing story transition")
        elif self.selected_refs or not self.missing_reasons:
            raise ValueError("missing Alpha lineage requires no refs and explicit missingness")
        payload = self.model_dump(mode="python", exclude_none=False)
        payload.pop("manifest_fingerprint", None)
        if self.manifest_fingerprint != canonical_sha256(payload):
            raise ValueError("Alpha lineage manifest fingerprint mismatch")
        _require_canonical_bound(
            self.model_dump(mode="python", exclude_none=False),
            ATTENTION_ALPHA_LINEAGE_MAX_BYTES,
            "Alpha lineage manifest",
        )
        return self


class AttentionMeasurementScopeV1(CognitiveContractModel):
    contract: Literal["attention_measurement_scope_v1"] = "attention_measurement_scope_v1"
    subject_ref: CognitiveSubjectRefV1
    as_of: AwareDatetime
    window_start: AwareDatetime
    window_end: AwareDatetime
    baseline_start: AwareDatetime | None = None
    baseline_end: AwareDatetime | None = None
    selection_policy_version: str = Field(min_length=1, max_length=160)
    candidate_count: int = Field(ge=0)
    selected_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=2000)
    selected_count: int = Field(ge=0)
    cap: int = Field(ge=1, le=2000)
    limit_plus_one_applied: Literal[True] = True
    truncated: bool
    missing_reasons: tuple[BoundedReason, ...] = Field(default=(), max_length=50)
    event_time_through: AwareDatetime | None = None
    known_at_through: AwareDatetime | None = None

    @model_validator(mode="after")
    def validate_scope(self) -> AttentionMeasurementScopeV1:
        if not self.window_start < self.window_end <= self.as_of:
            raise ValueError("measurement window must end at or before as_of")
        if self.baseline_start is not None or self.baseline_end is not None:
            if not (self.baseline_start and self.baseline_end):
                raise ValueError("baseline bounds must be supplied together")
            if not self.baseline_start < self.baseline_end <= self.window_start:
                raise ValueError("baseline must precede the measurement window")
        if self.selected_count != len(self.selected_refs):
            raise ValueError("selected_count must equal selected_refs length")
        if self.candidate_count > self.cap + 1:
            raise ValueError("LIMIT+1 candidate_count cannot exceed cap + 1")
        expected_selected = min(self.candidate_count, self.cap)
        if self.selected_count != expected_selected:
            raise ValueError("selected_count and refs must equal min(candidate_count, cap)")
        if self.truncated != (self.candidate_count == self.cap + 1):
            raise ValueError("truncated is true exactly when LIMIT+1 observes cap + 1 candidates")
        refs = (*self.selected_refs, *owner_refs_from_subject(self.subject_ref))
        if any(ref.known_at > self.as_of for ref in refs):
            raise ValueError("measurement scope cannot contain future-known nested refs")
        if self.known_at_through and self.known_at_through > self.as_of:
            raise ValueError("known_at_through cannot exceed as_of")
        if self.selected_refs and self.known_at_through is None:
            raise ValueError("selected refs require known_at_through")
        if self.known_at_through and any(ref.known_at > self.known_at_through for ref in self.selected_refs):
            raise ValueError("known_at_through cannot precede selected ref known_at")
        if self.event_time_through and self.event_time_through > self.as_of:
            raise ValueError("event_time_through cannot exceed as_of")
        if self.event_time_through and any(
            ref.event_at is not None and ref.event_at > self.event_time_through for ref in self.selected_refs
        ):
            raise ValueError("event_time_through cannot precede selected ref event_at")
        return self

    @property
    def scope_fingerprint(self) -> str:
        return self.deterministic_fingerprint()


class MetricEnvelopeV1(CognitiveContractModel):
    status: Literal["complete", "partial", "missing"]
    value: float | int | None = None
    unit: str = Field(min_length=1, max_length=80)
    window: str = Field(min_length=1, max_length=80)
    numerator: float | int | None = None
    denominator: float | int | None = None
    event_time_through: AwareDatetime | None = None
    known_at: AwareDatetime | None = None
    evidence_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=500)
    selected_count: int = Field(ge=0)
    available_count: int = Field(ge=0)
    truncated: bool
    missing_reasons: tuple[BoundedReason, ...] = Field(default=(), max_length=50)
    formula_version: str = Field(min_length=1, max_length=160)

    @model_validator(mode="after")
    def validate_status(self) -> MetricEnvelopeV1:
        if self.selected_count > self.available_count:
            raise ValueError("selected_count cannot exceed available_count")
        if self.status == "missing" and (self.value is not None or not self.missing_reasons):
            raise ValueError("missing metric requires no value and explicit reasons")
        if self.status != "missing" and self.value is None:
            raise ValueError("available metric requires a value")
        if self.status != "missing" and self.known_at is None:
            raise ValueError("available metric requires an aware known_at")
        if self.status == "complete" and (self.truncated or self.missing_reasons):
            raise ValueError("complete metric cannot be truncated or have missingness")
        if self.status == "partial" and not self.missing_reasons:
            raise ValueError("partial metric requires explicit reasons")
        if self.known_at and any(ref.known_at > self.known_at for ref in self.evidence_refs):
            raise ValueError("metric known_at cannot precede evidence ref known_at")
        if self.event_time_through and any(
            ref.event_at is not None and ref.event_at > self.event_time_through for ref in self.evidence_refs
        ):
            raise ValueError("metric event_time_through cannot precede evidence ref event_at")
        return self


class AttentionSnapshotV1(CognitiveContractModel):
    contract: Literal["attention_snapshot_v1"] = "attention_snapshot_v1"
    schema_version: Literal[1] = 1
    subject_ref: CognitiveSubjectRefV1
    as_of: AwareDatetime
    measurement_scope: AttentionMeasurementScopeV1
    source_manifest: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=500)
    metrics: dict[BoundedLabel, MetricEnvelopeV1] = Field(max_length=100)

    @model_validator(mode="after")
    def validate_snapshot(self) -> AttentionSnapshotV1:
        if self.measurement_scope.subject_ref != self.subject_ref:
            raise ValueError("snapshot and measurement scope subjects must match")
        if self.measurement_scope.as_of != self.as_of:
            raise ValueError("snapshot and measurement scope as_of must match")
        refs = (*self.source_manifest, *owner_refs_from_subject(self.subject_ref))
        for metric in self.metrics.values():
            refs += metric.evidence_refs
            if metric.known_at and metric.known_at > self.as_of:
                raise ValueError("metric known_at cannot exceed snapshot as_of")
            if metric.event_time_through and metric.event_time_through > self.as_of:
                raise ValueError("metric event_time_through cannot exceed snapshot as_of")
        if any(ref.known_at > self.as_of for ref in refs):
            raise ValueError("snapshot cannot contain future-known nested refs")
        return self

    @property
    def snapshot_fingerprint(self) -> str:
        return self.deterministic_fingerprint()


class CognitiveAttentionSnapshotRecordV1(CognitiveContractModel):
    contract: Literal["cognitive_attention_snapshot_record_v1"] = ATTENTION_SNAPSHOT_RECORD_VERSION
    identity_version: Literal["cognitive_attention_snapshot_identity_v1"] = ATTENTION_SNAPSHOT_IDENTITY_VERSION
    policy_version: Literal["cognitive_attention_measurement_v1"] = ATTENTION_MEASUREMENT_POLICY_VERSION
    canonicalization_version: Literal["cognitive_canonical_json_v1"] = COGNITIVE_CANONICAL_JSON_VERSION
    snapshot_id: str = Field(pattern=r"^cognitive-attention-snapshot:[0-9a-f]{64}$")
    trigger_intent_ref: CognitiveOwnerRefV1
    material_decision_ref: CognitiveOwnerRefV1
    material_basis_ref: CognitiveOwnerRefV1
    subject_ref: CognitiveSubjectRefV1
    as_of: AwareDatetime
    projected_at: AwareDatetime
    current_baseline_manifest: AttentionQueryManifestV1
    first_seen_manifest: AttentionQueryManifestV1
    alpha_lineage_manifest: AttentionAlphaLineageManifestV1
    semantic_neighbour_manifest: SemanticNeighbourManifestV1
    snapshot: AttentionSnapshotV1
    record_fingerprint: str = Field(pattern=_SHA256)

    def fingerprint_payload(self) -> dict[str, Any]:
        payload = self.model_dump(mode="python", exclude_none=False)
        payload.pop("record_fingerprint", None)
        return payload

    @model_validator(mode="after")
    def validate_record(self) -> CognitiveAttentionSnapshotRecordV1:
        if self.projected_at < self.as_of:
            raise ValueError("attention snapshot projected_at cannot precede as_of")
        if self.snapshot_id != cognitive_attention_snapshot_id(self.subject_ref, as_of=self.as_of):
            raise ValueError("attention snapshot id does not match its canonical identity")
        if (
            self.trigger_intent_ref.authority != "agent_graph.cognitive_material_downstream_intent"
            or self.trigger_intent_ref.contract != "cognitive_material_downstream_intent_v1"
            or self.trigger_intent_ref.version != "cognitive_material_downstream_intent_v1"
            or not self.trigger_intent_ref.fingerprint
        ):
            raise ValueError("attention snapshot requires the exact material intent ref")
        if (
            self.material_decision_ref.authority != "agent_graph.cognitive_material_decision"
            or self.material_decision_ref.contract != "cognitive_material_decision_v1"
            or self.material_decision_ref.version != "cognitive_material_policy_v2"
            or not self.material_decision_ref.fingerprint
        ):
            raise ValueError("attention snapshot requires the exact material decision ref")
        if (
            self.material_basis_ref.authority != "agent_graph.cognitive_material_input_basis"
            or self.material_basis_ref.contract != "cognitive_material_input_basis_v1"
            or self.material_basis_ref.version != "cognitive_material_basis_policy_v1"
            or not self.material_basis_ref.fingerprint
        ):
            raise ValueError("attention snapshot requires the exact material basis ref")
        refs = (
            self.trigger_intent_ref,
            self.material_decision_ref,
            self.material_basis_ref,
        )
        if any(item.event_at != self.as_of or item.known_at > self.as_of for item in refs):
            raise ValueError("attention trigger chain must share the exact causal as_of")
        if self.trigger_intent_ref.known_at != self.material_decision_ref.known_at:
            raise ValueError("attention intent and decision must share the knowledge clock")
        if (
            self.current_baseline_manifest.range_kind != "current_baseline"
            or self.first_seen_manifest.range_kind != "first_seen"
            or self.current_baseline_manifest.as_of != self.as_of
            or self.first_seen_manifest.as_of != self.as_of
            or self.current_baseline_manifest.subject_ref != self.subject_ref
            or self.first_seen_manifest.subject_ref != self.subject_ref
        ):
            raise ValueError("attention record manifests do not match snapshot as_of")
        subject_fingerprint = attention_subject_ref_fingerprint(self.subject_ref)
        contributions = (
            *self.current_baseline_manifest.contributions,
            *self.first_seen_manifest.contributions,
        )
        if any(
            binding.subject_ref_fingerprint != subject_fingerprint
            for contribution in contributions
            for binding in contribution.target_entity_bindings
        ):
            raise ValueError("attention contribution subject does not match record subject")
        if self.alpha_lineage_manifest.cutoff != self.as_of:
            raise ValueError("Alpha lineage cutoff must equal snapshot as_of")
        if self.semantic_neighbour_manifest.cutoff != self.as_of:
            raise ValueError("semantic neighbour cutoff must equal snapshot as_of")
        if self.snapshot.subject_ref != self.subject_ref or self.snapshot.as_of != self.as_of:
            raise ValueError("attention snapshot payload does not match record subject/as_of")
        current_refs = self.current_baseline_manifest.evidence_refs
        if (
            self.snapshot.source_manifest != current_refs
            or self.snapshot.measurement_scope.selected_refs != current_refs
        ):
            raise ValueError("snapshot source manifest must equal the current contribution refs")
        scope = self.snapshot.measurement_scope
        expected_event_time = max(
            (item.event_at for item in self.current_baseline_manifest.contributions),
            default=None,
        )
        expected_known_at = max(
            (item.known_at for item in self.current_baseline_manifest.contributions),
            default=None,
        )
        if (
            scope.window_start != self.as_of - timedelta(minutes=30)
            or scope.window_end != self.as_of
            or scope.baseline_start != self.as_of - timedelta(minutes=120)
            or scope.baseline_end != self.as_of - timedelta(minutes=30)
            or scope.selection_policy_version != self.policy_version
            or scope.candidate_count != self.current_baseline_manifest.candidate_count
            or scope.selected_count != self.current_baseline_manifest.selected_count
            or scope.cap != ATTENTION_CURRENT_CAP
            or scope.truncated != self.current_baseline_manifest.truncated
            or scope.missing_reasons != self.current_baseline_manifest.missing_reasons
            or scope.event_time_through != expected_event_time
            or scope.known_at_through != expected_known_at
        ):
            raise ValueError("AttentionSnapshotV1 scope mapping is not the exact V1 policy")
        current_keys = {_ref_key(item) for item in current_refs}
        first_seen_refs = self.first_seen_manifest.evidence_refs
        first_seen_keys = {_ref_key(item) for item in first_seen_refs}
        for name, metric in self.snapshot.metrics.items():
            allowed = (*first_seen_refs, *current_refs) if name in ATTENTION_HISTORY_METRICS else current_refs
            if not _ordered_ref_subset(metric.evidence_refs, allowed):
                raise ValueError("metric evidence refs are outside their applicable manifest")
            metric_keys = {_ref_key(item) for item in metric.evidence_refs}
            if name not in ATTENTION_HISTORY_METRICS and metric_keys.intersection(first_seen_keys - current_keys):
                raise ValueError("first-seen refs are record-only outside history metrics")
        _require_canonical_bound(
            self.snapshot.model_dump(mode="python", exclude_none=False),
            ATTENTION_SNAPSHOT_PAYLOAD_MAX_BYTES,
            "AttentionSnapshotV1 payload",
        )
        _require_canonical_bound(
            self.semantic_neighbour_manifest.model_dump(mode="python", exclude_none=False),
            ATTENTION_SEMANTIC_NEIGHBOUR_MAX_BYTES,
            "semantic neighbour manifest",
        )
        if self.record_fingerprint != canonical_sha256(self.fingerprint_payload()):
            raise ValueError("attention snapshot record fingerprint mismatch")
        _require_canonical_bound(
            self.model_dump(mode="python", exclude_none=False),
            ATTENTION_RECORD_MAX_BYTES,
            "attention snapshot record",
        )
        return self


__all__ = [
    "ATTENTION_ALPHA_LINEAGE_MAX_BYTES",
    "ATTENTION_ATOM_PROOF_CAP",
    "ATTENTION_CONTRIBUTION_MAX_BYTES",
    "ATTENTION_CURRENT_CAP",
    "ATTENTION_CURRENT_MANIFEST_MAX_BYTES",
    "ATTENTION_FIRST_SEEN_CAP",
    "ATTENTION_FIRST_SEEN_MANIFEST_MAX_BYTES",
    "ATTENTION_HISTORY_METRICS",
    "ATTENTION_MEASUREMENT_POLICY_VERSION",
    "ATTENTION_RECORD_MAX_BYTES",
    "ATTENTION_SEMANTIC_NEIGHBOUR_MAX_BYTES",
    "ATTENTION_SNAPSHOT_IDENTITY_VERSION",
    "ATTENTION_SNAPSHOT_PAYLOAD_MAX_BYTES",
    "ATTENTION_SNAPSHOT_RECORD_VERSION",
    "ATTENTION_TARGET_BINDING_CAP",
    "AttentionAlphaLineageManifestV1",
    "AttentionMeasurementContributionV1",
    "AttentionMeasurementScopeV1",
    "AttentionQueryManifestV1",
    "AttentionSnapshotV1",
    "AttentionTargetEntityBindingV1",
    "AttentionTypedAtomProofV1",
    "CognitiveAttentionSnapshotRecordV1",
    "MetricEnvelopeV1",
    "attention_subject_ref_fingerprint",
    "attention_subject_semantic_payload",
    "cognitive_attention_snapshot_id",
    "cognitive_attention_snapshot_identity_payload",
]
