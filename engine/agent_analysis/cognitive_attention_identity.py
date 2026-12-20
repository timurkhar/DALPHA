"""Pure canonical identities and builders for the Phase 5A attention seam.

This module does not read SQL or schedule work.  Durable repositories must
reconstruct the same inputs from their authoritative rows before using these
builders.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any, Literal

from pydantic import AwareDatetime, model_validator

from agent_analysis.cognitive_assessment_pack import same_assessment_subject_coordinate
from agent_analysis.cognitive_attention_contract import (
    ATTENTION_ATOM_PROOF_CAP,
    ATTENTION_CURRENT_CAP,
    ATTENTION_FIRST_SEEN_CAP,
    ATTENTION_MEASUREMENT_POLICY_VERSION,
    ATTENTION_SNAPSHOT_IDENTITY_VERSION,
    ATTENTION_TARGET_BINDING_CAP,
    AttentionAlphaLineageManifestV1,
    AttentionMeasurementContributionV1,
    AttentionQueryManifestV1,
    AttentionSnapshotV1,
    AttentionTargetEntityBindingV1,
    AttentionTypedAtomProofV1,
    CognitiveAttentionSnapshotRecordV1,
    attention_subject_ref_fingerprint,
    attention_subject_semantic_payload,
    cognitive_attention_snapshot_id,
    cognitive_attention_snapshot_identity_payload,
)
from agent_analysis.cognitive_canonicalization import (
    COGNITIVE_CANONICAL_JSON_VERSION,
    canonical_json_bytes,
    canonical_sha256,
)
from agent_analysis.cognitive_material_basis import (
    MATERIAL_BASIS_AUTHORITY,
    MATERIAL_BASIS_CONTRACT_VERSION,
    MATERIAL_BASIS_POLICY_VERSION,
    CognitiveMaterialInputBasisV1,
)
from agent_analysis.cognitive_observation_contract import (
    CognitiveContractModel,
    CognitiveOwnerRefV1,
    CognitiveSubjectRefV1,
    SemanticNeighbourManifestV1,
    owner_refs_from_subject,
)

ATTENTION_SNAPSHOT_SCHEMA_VERSION = "attention_snapshot_v1"
ATTENTION_SNAPSHOT_AUTHORITY = "agent_graph.cognitive_attention_snapshot"

_SHA256 = r"^[0-9a-f]{64}$"


class AttentionContractBoundaryError(ValueError):
    """Expected deterministic input mismatch at the pure attention boundary."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


class CognitiveAttentionSnapshotIdentityV1(CognitiveContractModel):
    contract: Literal["cognitive_attention_snapshot_identity_v1"] = ATTENTION_SNAPSHOT_IDENTITY_VERSION
    snapshot_schema_version: Literal["attention_snapshot_v1"] = ATTENTION_SNAPSHOT_SCHEMA_VERSION
    measurement_policy_version: Literal["cognitive_attention_measurement_v1"] = ATTENTION_MEASUREMENT_POLICY_VERSION
    canonicalization_version: Literal["cognitive_canonical_json_v1"] = COGNITIVE_CANONICAL_JSON_VERSION
    subject_ref: CognitiveSubjectRefV1
    as_of: AwareDatetime

    @model_validator(mode="after")
    def validate_subject(self) -> CognitiveAttentionSnapshotIdentityV1:
        owner_refs = owner_refs_from_subject(self.subject_ref)
        if (
            self.subject_ref.identity_status not in {"exact", "resolved"}
            or self.subject_ref.subject_version is None
            or not owner_refs
        ):
            raise ValueError("attention snapshot identity requires one versioned owner subject")
        if any(ref.known_at > self.as_of for ref in owner_refs):
            raise ValueError("attention snapshot subject cannot be known after as_of")
        return self

    def identity_payload(self) -> dict[str, Any]:
        return cognitive_attention_snapshot_identity_payload(self.subject_ref, as_of=self.as_of)

    @property
    def identity_fingerprint(self) -> str:
        return canonical_sha256(self.identity_payload())

    @property
    def snapshot_id(self) -> str:
        return cognitive_attention_snapshot_id(self.subject_ref, as_of=self.as_of)

    @property
    def advisory_lock_key(self) -> int:
        return int.from_bytes(bytes.fromhex(self.identity_fingerprint)[:8], byteorder="big", signed=True)


def build_attention_snapshot_ref(
    identity: CognitiveAttentionSnapshotIdentityV1,
    *,
    record_fingerprint: str,
    projected_at: AwareDatetime,
) -> CognitiveOwnerRefV1:
    return CognitiveOwnerRefV1(
        authority=ATTENTION_SNAPSHOT_AUTHORITY,
        contract="cognitive_attention_snapshot_record_v1",
        object_id=identity.snapshot_id,
        version=identity.measurement_policy_version,
        fingerprint=record_fingerprint,
        event_at=identity.as_of,
        known_at=projected_at,
    )


def _basis_ref(basis: CognitiveMaterialInputBasisV1) -> CognitiveOwnerRefV1:
    return CognitiveOwnerRefV1(
        authority=MATERIAL_BASIS_AUTHORITY,
        contract=MATERIAL_BASIS_CONTRACT_VERSION,
        object_id=basis.basis_id,
        version=MATERIAL_BASIS_POLICY_VERSION,
        fingerprint=basis.basis_payload_fingerprint,
        event_at=basis.as_of,
        known_at=basis.known_at,
    )


def _same_subject(first: CognitiveSubjectRefV1, second: CognitiveSubjectRefV1) -> bool:
    return same_assessment_subject_coordinate(first, second)


def _semantic_fingerprint(value: Any) -> str:
    return canonical_sha256(value.model_dump(mode="python", exclude_none=False))


def _evidence_key(ref: CognitiveOwnerRefV1) -> bytes:
    return canonical_json_bytes(ref.model_dump(mode="python", exclude_none=False))


def build_attention_measurement_contribution(
    basis: CognitiveMaterialInputBasisV1,
    decision_ref: CognitiveOwnerRefV1,
    *,
    subject_ref: CognitiveSubjectRefV1,
    evidence_ref: CognitiveOwnerRefV1,
) -> AttentionMeasurementContributionV1:
    """Build one subject/evidence contribution from a fully validated material basis."""

    if basis.resolution_terminal != "resolved" or subject_ref.identity_status not in {
        "exact",
        "resolved",
    }:
        raise AttentionContractBoundaryError("subject_not_resolved")
    if basis.as_of != decision_ref.event_at or decision_ref.known_at > basis.as_of:
        raise AttentionContractBoundaryError("decision_clock_mismatch")
    evidence_key = _evidence_key(evidence_ref)
    lineage_entries = {_evidence_key(item.evidence_ref): item for item in basis.lineage_manifest.entries}
    lineage = lineage_entries.get(evidence_key)
    if lineage is None:
        raise AttentionContractBoundaryError("evidence_not_in_lineage_manifest")
    evidence_by_atom = {
        item.atom_id: {_evidence_key(ref) for ref in item.evidence_refs}
        for item in basis.lineage_manifest.atom_evidence_entries
    }
    binding_by_id = {item.entity_atom_id: item for item in basis.resolution_payload.entity_bindings}
    exact_entities = {item.atom_id: item for item in basis.exact_atom_manifest.entity_atoms}
    selected_ids = set(basis.selected_atom_ids)
    proof_candidates: list[AttentionTypedAtomProofV1] = []
    participant_ids: set[str] = set()

    def participants(endpoints: tuple[str, ...]) -> tuple[str, ...]:
        values: list[str] = []
        for endpoint in endpoints:
            binding = binding_by_id.get(endpoint)
            if (
                binding is not None
                and binding.required_for_material
                and binding.terminal in {"exact", "resolved"}
                and binding.subject_ref is not None
                and _same_subject(binding.subject_ref, subject_ref)
            ):
                values.append(endpoint)
        return tuple(values)

    for item in basis.exact_atom_manifest.event_atoms:
        if item.atom_id not in selected_ids or evidence_key not in evidence_by_atom[item.atom_id]:
            continue
        endpoints = (item.subject_entity_atom_id,)
        subject_participants = participants(endpoints)
        if subject_participants:
            participant_ids.update(subject_participants)
            proof_candidates.append(
                AttentionTypedAtomProofV1(
                    atom_id=item.atom_id,
                    atom_kind="event",
                    semantic_fingerprint=_semantic_fingerprint(item.semantic),
                    atom_endpoint_entity_atom_ids=endpoints,
                    subject_participant_entity_atom_ids=subject_participants,
                )
            )
    for item in basis.exact_atom_manifest.relation_atoms:
        if item.atom_id not in selected_ids or evidence_key not in evidence_by_atom[item.atom_id]:
            continue
        endpoints = (item.source_entity_atom_id, item.target_entity_atom_id)
        if len(set(endpoints)) != len(endpoints):
            raise AttentionContractBoundaryError("atom_endpoint_not_unique")
        subject_participants = participants(endpoints)
        if subject_participants:
            participant_ids.update(subject_participants)
            proof_candidates.append(
                AttentionTypedAtomProofV1(
                    atom_id=item.atom_id,
                    atom_kind="relation",
                    semantic_fingerprint=_semantic_fingerprint(item.semantic),
                    atom_endpoint_entity_atom_ids=endpoints,
                    subject_participant_entity_atom_ids=subject_participants,
                )
            )
    if not proof_candidates or not participant_ids:
        raise AttentionContractBoundaryError("subject_not_in_selected_atom")
    missing_endpoints = {
        endpoint
        for proof in proof_candidates
        for endpoint in proof.atom_endpoint_entity_atom_ids
        if endpoint not in exact_entities
    }
    if missing_endpoints:
        raise AttentionContractBoundaryError("atom_endpoint_missing")

    subject_fingerprint = attention_subject_ref_fingerprint(subject_ref)
    binding_candidates = []
    for entity_id in sorted(participant_ids):
        binding = binding_by_id[entity_id]
        binding_candidates.append(
            AttentionTargetEntityBindingV1(
                entity_atom_id=entity_id,
                entity_semantic_fingerprint=binding.entity_semantic_fingerprint,
                entity_role=binding.entity_role,
                resolution_output_fingerprint=basis.resolution_output_fingerprint,
                subject_ref_fingerprint=subject_fingerprint,
            )
        )
    binding_observed = min(len(binding_candidates), ATTENTION_TARGET_BINDING_CAP + 1)
    selected_bindings = tuple(binding_candidates[:ATTENTION_TARGET_BINDING_CAP])
    selected_binding_ids = {item.entity_atom_id for item in selected_bindings}
    proof_candidates.sort(key=lambda item: item.atom_id)
    eligible_proofs = [
        item
        for item in proof_candidates
        if set(item.subject_participant_entity_atom_ids).issubset(selected_binding_ids)
    ]
    if not eligible_proofs:
        raise AttentionContractBoundaryError("subject_atom_proof_truncated")
    atom_observed = min(len(eligible_proofs), ATTENTION_ATOM_PROOF_CAP + 1)
    selected_proofs = tuple(eligible_proofs[:ATTENTION_ATOM_PROOF_CAP])
    values = {
        "basis_ref": _basis_ref(basis),
        "decision_ref": decision_ref,
        "target_entity_bindings": selected_bindings,
        "target_binding_candidate_count": binding_observed,
        "target_binding_selected_count": len(selected_bindings),
        "target_binding_truncated": binding_observed == ATTENTION_TARGET_BINDING_CAP + 1,
        "selected_typed_atoms": selected_proofs,
        "atom_candidate_count": atom_observed,
        "atom_selected_count": len(selected_proofs),
        "atom_truncated": atom_observed == ATTENTION_ATOM_PROOF_CAP + 1,
        "evidence_ref": evidence_ref,
        "root_key": lineage.root_key,
        "actor_key": lineage.actor_key,
        "cluster_key": lineage.cluster_key,
        "event_at": evidence_ref.event_at,
        "known_at": max(evidence_ref.known_at, basis.known_at, decision_ref.known_at),
    }
    provisional = AttentionMeasurementContributionV1.model_construct(
        **values,
        contract="attention_measurement_contribution_v1",
        policy_version=ATTENTION_MEASUREMENT_POLICY_VERSION,
        canonicalization_version=COGNITIVE_CANONICAL_JSON_VERSION,
        target_binding_cap=ATTENTION_TARGET_BINDING_CAP,
        target_binding_limit_plus_one_applied=True,
        atom_cap=ATTENTION_ATOM_PROOF_CAP,
        atom_limit_plus_one_applied=True,
        contribution_fingerprint="0" * 64,
    )
    return AttentionMeasurementContributionV1(
        **values,
        contribution_fingerprint=canonical_sha256(provisional.fingerprint_payload()),
    )


def validate_attention_contribution_against_basis(
    contribution: AttentionMeasurementContributionV1,
    basis: CognitiveMaterialInputBasisV1,
    *,
    subject_ref: CognitiveSubjectRefV1,
) -> None:
    rebuilt = build_attention_measurement_contribution(
        basis,
        contribution.decision_ref,
        subject_ref=subject_ref,
        evidence_ref=contribution.evidence_ref,
    )
    if canonical_json_bytes(rebuilt.model_dump(mode="python", exclude_none=False)) != canonical_json_bytes(
        contribution.model_dump(mode="python", exclude_none=False)
    ):
        raise AttentionContractBoundaryError("contribution_payload_mismatch")


def build_attention_query_manifest(
    *,
    subject_ref: CognitiveSubjectRefV1,
    range_kind: Literal["current_baseline", "first_seen"],
    as_of: AwareDatetime,
    contributions: tuple[AttentionMeasurementContributionV1, ...],
    observed_candidate_count: int,
    missing_reasons: tuple[str, ...] = (),
) -> AttentionQueryManifestV1:
    cap = ATTENTION_CURRENT_CAP if range_kind == "current_baseline" else ATTENTION_FIRST_SEEN_CAP
    if observed_candidate_count < 0 or observed_candidate_count > cap + 1:
        raise AttentionContractBoundaryError("attention_candidate_count_exceeds_limit_plus_one")
    if len(contributions) > cap + 1:
        raise AttentionContractBoundaryError("attention_input_population_exceeds_limit_plus_one")
    if observed_candidate_count != len(contributions):
        raise AttentionContractBoundaryError("attention_candidate_count_mismatch")
    ordered = tuple(
        sorted(
            contributions,
            key=lambda item: (
                item.event_at,
                item.known_at,
                _evidence_key(item.evidence_ref),
                item.basis_ref.object_id,
                item.decision_ref.object_id,
            ),
        )
    )
    if len({_evidence_key(item.evidence_ref) for item in ordered}) != len(ordered):
        raise AttentionContractBoundaryError("duplicate_attention_evidence")
    observed = observed_candidate_count
    selected = ordered[:cap]
    if len(selected) != min(observed, cap):
        raise AttentionContractBoundaryError("attention_candidate_count_mismatch")
    truncated = observed == cap + 1
    effective_missing = missing_reasons
    if truncated and "query_truncated" not in effective_missing:
        effective_missing = (*effective_missing, "query_truncated")
    if selected:
        status = "partial" if effective_missing else "complete"
    else:
        status = "missing" if effective_missing else "complete"
    values = {
        "subject_ref": subject_ref,
        "range_kind": range_kind,
        "as_of": as_of,
        "known_at_cutoff": as_of,
        "range_start": as_of - timedelta(minutes=120) if range_kind == "current_baseline" else None,
        "range_end": as_of if range_kind == "current_baseline" else as_of - timedelta(minutes=120),
        "candidate_count": observed,
        "selected_count": len(selected),
        "cap": cap,
        "status": status,
        "truncated": truncated,
        "missing_reasons": effective_missing,
        "contributions": selected,
    }
    provisional = AttentionQueryManifestV1.model_construct(
        **values,
        contract="attention_query_manifest_v1",
        query_version="attention_query_plan_v1",
        basis_contract_version="cognitive_material_input_basis_v1",
        basis_policy_version="cognitive_material_basis_policy_v1",
        observation_contract_version="cognitive_observation_v2",
        observation_identity_version="cognitive_observation_identity_v2",
        observation_fingerprint_version="cognitive_observation_fingerprint_v2",
        x_evidence_contract_version="polling_window_tweet_projection_v2",
        x_evidence_projection_version="polling-projection-v2",
        telegram_evidence_contract_version="telegram_normalized_evidence_v1",
        ordering_version="attention_contribution_order_v1",
        policy_version=ATTENTION_MEASUREMENT_POLICY_VERSION,
        canonicalization_version=COGNITIVE_CANONICAL_JSON_VERSION,
        start_inclusive=False,
        end_inclusive=True,
        limit_plus_one_applied=True,
        query_fingerprint="0" * 64,
        selection_fingerprint="0" * 64,
    )
    query_fingerprint = canonical_sha256(provisional.query_fingerprint_payload())
    provisional = provisional.model_copy(update={"query_fingerprint": query_fingerprint})
    return AttentionQueryManifestV1(
        **values,
        query_fingerprint=query_fingerprint,
        selection_fingerprint=canonical_sha256(provisional.fingerprint_payload()),
    )


def build_alpha_lineage_manifest(
    *,
    cutoff: AwareDatetime,
    proposal_ref: CognitiveOwnerRefV1 | None = None,
    admission_ref: CognitiveOwnerRefV1 | None = None,
    thread_episode_ref: CognitiveOwnerRefV1 | None = None,
    story_ref: CognitiveOwnerRefV1 | None = None,
    transition_refs: tuple[CognitiveOwnerRefV1, ...] = (),
    missing_reasons: tuple[str, ...] = (),
) -> AttentionAlphaLineageManifestV1:
    ordered_transitions = tuple(sorted(transition_refs, key=_evidence_key))
    selected_refs = tuple(
        item
        for item in (proposal_ref, admission_ref, thread_episode_ref, story_ref)
        if item is not None
    ) + ordered_transitions
    effective_missing = missing_reasons
    if proposal_ref and thread_episode_ref and story_ref and admission_ref is None:
        if "alpha_admission_version_unavailable" not in effective_missing:
            effective_missing = (*effective_missing, "alpha_admission_version_unavailable")
    if proposal_ref and admission_ref and thread_episode_ref and story_ref and not ordered_transitions:
        if "alpha_story_transition_missing" not in effective_missing:
            effective_missing = (*effective_missing, "alpha_story_transition_missing")
    if selected_refs:
        status = "partial" if effective_missing else "complete"
    else:
        status = "missing"
        if not effective_missing:
            raise AttentionContractBoundaryError("alpha_lineage_missing_reason_required")
    values = {
        "policy_version": "attention_alpha_lineage_v1",
        "cutoff": cutoff,
        "status": status,
        "proposal_ref": proposal_ref,
        "admission_ref": admission_ref,
        "thread_episode_ref": thread_episode_ref,
        "story_ref": story_ref,
        "transition_refs": ordered_transitions,
        "missing_reasons": effective_missing,
    }
    provisional = AttentionAlphaLineageManifestV1.model_construct(
        **values,
        contract="attention_alpha_lineage_manifest_v1",
        manifest_fingerprint="0" * 64,
    )
    payload = provisional.model_dump(mode="python", exclude_none=False)
    payload.pop("manifest_fingerprint", None)
    return AttentionAlphaLineageManifestV1(
        **values,
        manifest_fingerprint=canonical_sha256(payload),
    )


def build_attention_snapshot_record(
    *,
    trigger_intent_ref: CognitiveOwnerRefV1,
    material_decision_ref: CognitiveOwnerRefV1,
    material_basis_ref: CognitiveOwnerRefV1,
    subject_ref: CognitiveSubjectRefV1,
    as_of: AwareDatetime,
    projected_at: AwareDatetime,
    current_baseline_manifest: AttentionQueryManifestV1,
    first_seen_manifest: AttentionQueryManifestV1,
    alpha_lineage_manifest: AttentionAlphaLineageManifestV1,
    semantic_neighbour_manifest: SemanticNeighbourManifestV1,
    snapshot: AttentionSnapshotV1,
) -> CognitiveAttentionSnapshotRecordV1:
    identity = CognitiveAttentionSnapshotIdentityV1(subject_ref=subject_ref, as_of=as_of)
    values = {
        "snapshot_id": identity.snapshot_id,
        "trigger_intent_ref": trigger_intent_ref,
        "material_decision_ref": material_decision_ref,
        "material_basis_ref": material_basis_ref,
        "subject_ref": subject_ref,
        "as_of": as_of,
        "projected_at": projected_at,
        "current_baseline_manifest": current_baseline_manifest,
        "first_seen_manifest": first_seen_manifest,
        "alpha_lineage_manifest": alpha_lineage_manifest,
        "semantic_neighbour_manifest": semantic_neighbour_manifest,
        "snapshot": snapshot,
    }
    provisional = CognitiveAttentionSnapshotRecordV1.model_construct(
        **values,
        contract="cognitive_attention_snapshot_record_v1",
        identity_version=ATTENTION_SNAPSHOT_IDENTITY_VERSION,
        policy_version=ATTENTION_MEASUREMENT_POLICY_VERSION,
        canonicalization_version=COGNITIVE_CANONICAL_JSON_VERSION,
        record_fingerprint="0" * 64,
    )
    return CognitiveAttentionSnapshotRecordV1(
        **values,
        record_fingerprint=canonical_sha256(provisional.fingerprint_payload()),
    )


__all__ = [
    "ATTENTION_SNAPSHOT_AUTHORITY",
    "ATTENTION_SNAPSHOT_SCHEMA_VERSION",
    "AttentionContractBoundaryError",
    "CognitiveAttentionSnapshotIdentityV1",
    "attention_subject_ref_fingerprint",
    "attention_subject_semantic_payload",
    "build_alpha_lineage_manifest",
    "build_attention_measurement_contribution",
    "build_attention_query_manifest",
    "build_attention_snapshot_record",
    "build_attention_snapshot_ref",
    "validate_attention_contribution_against_basis",
]
