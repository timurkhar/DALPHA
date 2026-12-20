"""Storage-neutral contracts for cognitive observations and admission decisions."""

from __future__ import annotations

import hashlib
import json
from collections.abc import Mapping
from typing import Annotated, ClassVar, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints, model_validator

from agent_analysis.cognitive_canonicalization import (
    COGNITIVE_CANONICAL_JSON_VERSION,
    canonical_json_bytes,
    canonical_sha256,
)

BoundedLabel = Annotated[str, StringConstraints(min_length=1, max_length=160)]
BoundedRefText = Annotated[str, StringConstraints(min_length=1, max_length=500)]
BoundedReason = Annotated[str, StringConstraints(min_length=1, max_length=1000)]


class CognitiveContractModel(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    def deterministic_fingerprint(self) -> str:
        payload = self.model_dump(mode="json", exclude_none=True)
        encoded = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()
        return hashlib.sha256(encoded).hexdigest()


class CognitiveOwnerRefV1(CognitiveContractModel):
    authority: str = Field(min_length=1, max_length=160)
    contract: str = Field(min_length=1, max_length=160)
    object_id: str = Field(min_length=1, max_length=500)
    version: str | None = Field(default=None, max_length=160)
    fingerprint: str | None = Field(default=None, min_length=1, max_length=256)
    event_at: AwareDatetime | None = None
    known_at: AwareDatetime

    @model_validator(mode="after")
    def validate_owner_clock(self) -> CognitiveOwnerRefV1:
        if self.event_at is not None and self.event_at > self.known_at:
            raise ValueError("owner event_at cannot be later than known_at")
        return self


class ClaimAtomV1(CognitiveContractModel):
    atom_id: str = Field(min_length=1, max_length=240)
    claim_type: str = Field(min_length=1, max_length=120)
    statement: str = Field(min_length=1, max_length=1200)
    evidence_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=20)


class RelationAtomV1(CognitiveContractModel):
    atom_id: str = Field(min_length=1, max_length=240)
    relation_type: str = Field(min_length=1, max_length=120)
    source_ref: CognitiveOwnerRefV1
    target_ref: CognitiveOwnerRefV1
    evidence_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=20)


class PostureAtomV1(CognitiveContractModel):
    atom_id: str = Field(min_length=1, max_length=240)
    posture: str = Field(min_length=1, max_length=120)
    evidence_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=20)


class CognitiveObservationV1(CognitiveContractModel):
    fingerprint_canonicalization_version: ClassVar[str] = COGNITIVE_CANONICAL_JSON_VERSION
    contract: Literal["cognitive_observation_v1"] = "cognitive_observation_v1"
    observation_id: str = Field(min_length=1, max_length=240)
    observation_kind: str = Field(min_length=1, max_length=120)
    source: CognitiveOwnerRefV1
    event_at: AwareDatetime
    observed_at: AwareDatetime
    known_at: AwareDatetime
    actor_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=100)
    subject_hints: tuple[BoundedRefText, ...] = Field(default=(), max_length=100)
    entity_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=100)
    typed_claim_atoms: tuple[ClaimAtomV1, ...] = Field(default=(), max_length=100)
    relation_atoms: tuple[RelationAtomV1, ...] = Field(default=(), max_length=100)
    posture_atoms: tuple[PostureAtomV1, ...] = Field(default=(), max_length=100)
    content_fingerprint: str = Field(min_length=64, max_length=64)
    extraction_manifest: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=100)
    confidence: float | None = Field(default=None, ge=0, le=1)
    missingness: tuple[BoundedReason, ...] = Field(default=(), max_length=100)

    def deterministic_fingerprint(self) -> str:
        envelope = {
            "canonicalizationVersion": self.fingerprint_canonicalization_version,
            "payload": self.model_dump(mode="python", exclude_none=False),
        }
        return canonical_sha256(
            envelope,
            canonicalization_version=self.fingerprint_canonicalization_version,
        )

    @model_validator(mode="after")
    def validate_causal_clocks(self) -> CognitiveObservationV1:
        if self.observed_at < self.event_at:
            raise ValueError("observed_at cannot precede event_at")
        if self.known_at < self.observed_at:
            raise ValueError("known_at cannot precede observed_at")
        atom_refs = tuple(ref for atom in self.typed_claim_atoms for ref in atom.evidence_refs)
        atom_refs += tuple(
            ref for atom in self.relation_atoms for ref in (atom.source_ref, atom.target_ref, *atom.evidence_refs)
        )
        atom_refs += tuple(ref for atom in self.posture_atoms for ref in atom.evidence_refs)
        refs = (self.source, *self.actor_refs, *self.entity_refs, *self.extraction_manifest, *atom_refs)
        if any(ref.known_at > self.known_at for ref in refs):
            raise ValueError("observation cannot contain future-known nested refs")
        return self


COGNITIVE_OBSERVATION_V2_CONTRACT = "cognitive_observation_v2"
COGNITIVE_OBSERVATION_V2_IDENTITY_VERSION = "cognitive_observation_identity_v2"
COGNITIVE_OBSERVATION_V2_FINGERPRINT_VERSION = "cognitive_observation_fingerprint_v2"


class CognitiveSemanticEntityAtomV2(CognitiveContractModel):
    atom_id: str = Field(pattern=r"^cognitive-entity-v2:[0-9a-f]{64}$", max_length=160)
    source_ref: CognitiveOwnerRefV1
    entity_index: int = Field(ge=0, le=79)
    entity_kind: str = Field(min_length=1, max_length=120)
    entity_role: Literal[
        "primary_subject",
        "contract_identity",
        "comparison",
        "quoted_context",
        "related_project",
        "incidental_mention",
        "rejected_identity",
    ]
    value: str = Field(min_length=1, max_length=160)
    normalized_value: str | None = Field(default=None, min_length=1, max_length=160)
    chain_ref: str | None = Field(default=None, min_length=1, max_length=128)
    asset_standard: str | None = Field(default=None, min_length=1, max_length=64)
    evidence_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=8)

    @model_validator(mode="after")
    def validate_atom_id(self) -> CognitiveSemanticEntityAtomV2:
        if self.atom_id != cognitive_semantic_entity_atom_v2_id(self.source_ref, self.entity_index):
            raise ValueError("observation v2 entity atom id does not match its canonical preimage")
        return self


class CognitiveSemanticEventAtomV2(CognitiveContractModel):
    atom_id: str = Field(pattern=r"^cognitive-event-v2:[0-9a-f]{64}$", max_length=160)
    subject_entity_atom_id: str = Field(pattern=r"^cognitive-entity-v2:[0-9a-f]{64}$", max_length=160)
    event_type: str = Field(min_length=1, max_length=120)
    speech_act: str = Field(min_length=1, max_length=120)
    source_mode: Literal["original", "reply", "quote", "retweet", "news"]
    source_tweet_id: str | None = Field(default=None, max_length=64)
    parent_tweet_id: str | None = Field(default=None, max_length=64)
    quoted_tweet_id: str | None = Field(default=None, max_length=64)
    authored_endorsement: bool
    sentiment: str = Field(min_length=1, max_length=120)
    tone: str = Field(min_length=1, max_length=120)
    intent: str = Field(min_length=1, max_length=120)
    claim_mode: str = Field(min_length=1, max_length=120)
    risk_tags: tuple[BoundedLabel, ...] = Field(default=(), max_length=16)
    evidence_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=8)

    @model_validator(mode="after")
    def validate_atom_id(self) -> CognitiveSemanticEventAtomV2:
        if self.atom_id != cognitive_semantic_event_atom_v2_id(self):
            raise ValueError("observation v2 event atom id does not match its canonical preimage")
        return self


class CognitiveSemanticRelationAtomV2(CognitiveContractModel):
    atom_id: str = Field(pattern=r"^cognitive-relation-v2:[0-9a-f]{64}$", max_length=160)
    source_entity_atom_id: str = Field(pattern=r"^cognitive-entity-v2:[0-9a-f]{64}$", max_length=160)
    target_entity_atom_id: str = Field(pattern=r"^cognitive-entity-v2:[0-9a-f]{64}$", max_length=160)
    source_entity_type: str = Field(min_length=1, max_length=120)
    target_entity_type: str = Field(min_length=1, max_length=120)
    relation_type: str = Field(min_length=1, max_length=120)
    source_mode: Literal["original", "reply", "quote", "retweet", "news"]
    authored: bool
    stance: str = Field(min_length=1, max_length=120)
    interaction_kind: str = Field(min_length=1, max_length=120)
    evidence_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=8)

    @model_validator(mode="after")
    def validate_atom_id(self) -> CognitiveSemanticRelationAtomV2:
        if self.atom_id != cognitive_semantic_relation_atom_v2_id(self):
            raise ValueError("observation v2 relation atom id does not match its canonical preimage")
        return self


class CognitiveEvidenceRootV2(CognitiveContractModel):
    root_key: BoundedRefText
    actor_key: BoundedRefText
    cluster_key: BoundedRefText
    evidence_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=20)


class CognitiveObservationV2(CognitiveContractModel):
    """Source semantics whose identity is independent of later owner resolution."""

    contract: Literal["cognitive_observation_v2"] = COGNITIVE_OBSERVATION_V2_CONTRACT
    identity_version: Literal["cognitive_observation_identity_v2"] = COGNITIVE_OBSERVATION_V2_IDENTITY_VERSION
    fingerprint_version: Literal["cognitive_observation_fingerprint_v2"] = COGNITIVE_OBSERVATION_V2_FINGERPRINT_VERSION
    canonicalization_version: Literal["cognitive_canonical_json_v1"] = COGNITIVE_CANONICAL_JSON_VERSION
    adapter_policy_version: Literal["cognitive_fresh_fact_observation_adapter_v2"] = (
        "cognitive_fresh_fact_observation_adapter_v2"
    )
    observation_id: str = Field(pattern=r"^cognitive-observation-v2:[0-9a-f]{64}$", max_length=160)
    observation_kind: Literal["fresh_social_fact_v2"] = "fresh_social_fact_v2"
    source: CognitiveOwnerRefV1
    event_at: AwareDatetime
    observed_at: AwareDatetime
    known_at: AwareDatetime
    semantic_entity_atoms: tuple[CognitiveSemanticEntityAtomV2, ...] = Field(default=(), max_length=80)
    semantic_event_atoms: tuple[CognitiveSemanticEventAtomV2, ...] = Field(default=(), max_length=24)
    semantic_relation_atoms: tuple[CognitiveSemanticRelationAtomV2, ...] = Field(default=(), max_length=48)
    evidence_roots: tuple[CognitiveEvidenceRootV2, ...] = Field(min_length=1, max_length=100)
    content_fingerprint: str = Field(pattern=r"^[0-9a-f]{64}$")
    extraction_manifest: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=100)
    missingness: tuple[BoundedReason, ...] = Field(default=(), max_length=100)

    def deterministic_fingerprint(self) -> str:
        return canonical_sha256(
            {
                "canonicalizationVersion": self.canonicalization_version,
                "fingerprintVersion": self.fingerprint_version,
                "payload": self.model_dump(mode="python", exclude_none=False),
            },
            canonicalization_version=self.canonicalization_version,
        )

    @model_validator(mode="after")
    def validate_source_semantics(self) -> CognitiveObservationV2:
        if self.event_at > self.observed_at or self.observed_at > self.known_at:
            raise ValueError("observation v2 clocks are not causally ordered")
        refs = (
            self.source,
            *self.extraction_manifest,
            *(ref for atom in self.semantic_entity_atoms for ref in atom.evidence_refs),
            *(ref for atom in self.semantic_event_atoms for ref in atom.evidence_refs),
            *(ref for atom in self.semantic_relation_atoms for ref in atom.evidence_refs),
            *(ref for root in self.evidence_roots for ref in root.evidence_refs),
        )
        if any(ref.known_at > self.known_at for ref in refs):
            raise ValueError("observation v2 cannot contain future-known refs")
        if any(atom.source_ref != self.source for atom in self.semantic_entity_atoms):
            raise ValueError("observation v2 entity atom source does not match observation source")
        entity_ids = [atom.atom_id for atom in self.semantic_entity_atoms]
        if len(entity_ids) != len(set(entity_ids)):
            raise ValueError("observation v2 entity atom ids must be unique")
        known_entities = set(entity_ids)
        endpoints = [atom.subject_entity_atom_id for atom in self.semantic_event_atoms]
        endpoints.extend(
            endpoint
            for atom in self.semantic_relation_atoms
            for endpoint in (atom.source_entity_atom_id, atom.target_entity_atom_id)
        )
        if any(endpoint not in known_entities for endpoint in endpoints):
            raise ValueError("observation v2 semantic endpoint is not an emitted entity")
        atom_ids = (
            entity_ids
            + [atom.atom_id for atom in self.semantic_event_atoms]
            + [atom.atom_id for atom in self.semantic_relation_atoms]
        )
        if len(atom_ids) != len(set(atom_ids)):
            raise ValueError("observation v2 atom ids must be globally unique")
        semantic_refs = [
            ref
            for atom in (*self.semantic_entity_atoms, *self.semantic_event_atoms, *self.semantic_relation_atoms)
            for ref in atom.evidence_refs
        ]
        root_refs = [ref for root in self.evidence_roots for ref in root.evidence_refs]
        root_keys = [canonical_json_bytes(ref.model_dump(mode="python", exclude_none=False)) for ref in root_refs]
        semantic_keys = {
            canonical_json_bytes(ref.model_dump(mode="python", exclude_none=False)) for ref in semantic_refs
        }
        if len(root_keys) != len(set(root_keys)):
            raise ValueError("one evidence ref must map to exactly one v2 root")
        if set(root_keys) != semantic_keys:
            raise ValueError("v2 root manifest must exactly cover semantic evidence")
        manifest_keys = {
            canonical_json_bytes(ref.model_dump(mode="python", exclude_none=False))
            for ref in self.extraction_manifest
        }
        if canonical_json_bytes(self.source.model_dump(mode="python", exclude_none=False)) not in manifest_keys:
            raise ValueError("v2 extraction manifest must contain its source")
        if not semantic_keys.issubset(manifest_keys):
            raise ValueError("v2 extraction manifest must contain semantic evidence")
        semantic_payload = cognitive_observation_v2_semantic_payload(
            adapter_policy_version=self.adapter_policy_version,
            entities=self.semantic_entity_atoms,
            events=self.semantic_event_atoms,
            relations=self.semantic_relation_atoms,
            evidence_roots=self.evidence_roots,
        )
        if self.content_fingerprint != cognitive_observation_v2_content_fingerprint(semantic_payload):
            raise ValueError("observation v2 content fingerprint does not match canonical semantics")
        if self.observation_id != cognitive_observation_v2_id(self.source, semantic_payload):
            raise ValueError("observation v2 id does not match canonical source semantics")
        if len(canonical_json_bytes(self.model_dump(mode="python", exclude_none=False))) > 256_000:
            raise ValueError("observation v2 exceeds its canonical serialized bound")
        return self


def cognitive_semantic_entity_atom_v2_id(source_ref: CognitiveOwnerRefV1, entity_index: int) -> str:
    return "cognitive-entity-v2:" + canonical_sha256(
        {
            "identityVersion": "cognitive_entity_atom_identity_v2",
            "sourceRef": source_ref.model_dump(mode="python", exclude_none=False),
            "entityIndex": entity_index,
        }
    )


def cognitive_semantic_event_atom_v2_id(atom: CognitiveSemanticEventAtomV2 | Mapping[str, object]) -> str:
    payload = atom if isinstance(atom, Mapping) else atom.model_dump(mode="python", exclude_none=False)
    return "cognitive-event-v2:" + canonical_sha256(
        {
            "identityVersion": "cognitive_event_atom_identity_v2",
            "payload": {key: value for key, value in payload.items() if key != "atom_id"},
        }
    )


def cognitive_semantic_relation_atom_v2_id(atom: CognitiveSemanticRelationAtomV2 | Mapping[str, object]) -> str:
    payload = atom if isinstance(atom, Mapping) else atom.model_dump(mode="python", exclude_none=False)
    return "cognitive-relation-v2:" + canonical_sha256(
        {
            "identityVersion": "cognitive_relation_atom_identity_v2",
            "payload": {key: value for key, value in payload.items() if key != "atom_id"},
        }
    )


def cognitive_observation_v2_semantic_payload(
    *,
    adapter_policy_version: str,
    entities: tuple[CognitiveSemanticEntityAtomV2, ...] | list[CognitiveSemanticEntityAtomV2],
    events: tuple[CognitiveSemanticEventAtomV2, ...] | list[CognitiveSemanticEventAtomV2],
    relations: tuple[CognitiveSemanticRelationAtomV2, ...] | list[CognitiveSemanticRelationAtomV2],
    evidence_roots: tuple[CognitiveEvidenceRootV2, ...] | list[CognitiveEvidenceRootV2],
) -> dict[str, object]:
    return {
        "adapterPolicyVersion": adapter_policy_version,
        "entities": [
            atom.model_dump(mode="python", exclude_none=False) for atom in sorted(entities, key=lambda row: row.atom_id)
        ],
        "events": [
            atom.model_dump(mode="python", exclude_none=False) for atom in sorted(events, key=lambda row: row.atom_id)
        ],
        "relations": [
            atom.model_dump(mode="python", exclude_none=False)
            for atom in sorted(relations, key=lambda row: row.atom_id)
        ],
        "evidenceRoots": [
            root.model_dump(mode="python", exclude_none=False)
            for root in sorted(evidence_roots, key=lambda row: canonical_json_bytes(row.model_dump(mode="python")))
        ],
    }


def cognitive_observation_v2_content_fingerprint(semantic_payload: Mapping[str, object]) -> str:
    return canonical_sha256(semantic_payload)


def cognitive_observation_v2_id(source_ref: CognitiveOwnerRefV1, semantic_payload: Mapping[str, object]) -> str:
    return "cognitive-observation-v2:" + canonical_sha256(
        {
            "canonicalizationVersion": COGNITIVE_CANONICAL_JSON_VERSION,
            "identityVersion": COGNITIVE_OBSERVATION_V2_IDENTITY_VERSION,
            "sourceRef": source_ref.model_dump(mode="python", exclude_none=False),
            "sourceSemanticPayload": semantic_payload,
        }
    )


class CognitiveSubjectRefV1(CognitiveContractModel):
    """Typed pointer to a domain owner; it never creates cognitive identity."""

    authority: str = Field(min_length=1, max_length=160)
    subject_contract: str = Field(min_length=1, max_length=160)
    subject_kind: str = Field(min_length=1, max_length=120)
    subject_id: str = Field(min_length=1, max_length=500)
    subject_version: str | None = Field(default=None, max_length=160)
    chain_ref: str | None = Field(default=None, min_length=1, max_length=120)
    asset_address: str | None = Field(default=None, min_length=1, max_length=160)
    parent_ref: CognitiveOwnerRefV1 | None = None
    relation_ref: CognitiveOwnerRefV1 | None = None
    identity_status: Literal["exact", "resolved", "ambiguous", "unresolved"]
    exact_identity_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=20)
    confidence: float | None = Field(default=None, ge=0, le=1)
    unresolved_reasons: tuple[BoundedReason, ...] = Field(default=(), max_length=50)

    @model_validator(mode="after")
    def validate_identity(self) -> CognitiveSubjectRefV1:
        is_asset = self.subject_kind in {"asset", "token", "exact_asset"}
        if self.identity_status == "exact" and is_asset and not (self.chain_ref and self.asset_address):
            raise ValueError("exact asset identity requires chain_ref and asset_address")
        if self.identity_status == "exact" and not self.exact_identity_refs:
            raise ValueError("exact identity requires a domain-owner exact_identity_ref")
        for ref in self.exact_identity_refs:
            if (ref.authority, ref.contract, ref.object_id) != (
                self.authority,
                self.subject_contract,
                self.subject_id,
            ):
                raise ValueError("exact identity ref must match subject authority, contract, and object identity")
        if self.identity_status in {"ambiguous", "unresolved"} and not self.unresolved_reasons:
            raise ValueError("ambiguous or unresolved identity requires reasons")
        return self


def owner_refs_from_subject(subject: CognitiveSubjectRefV1) -> tuple[CognitiveOwnerRefV1, ...]:
    optional = tuple(ref for ref in (subject.parent_ref, subject.relation_ref) if ref is not None)
    return (*subject.exact_identity_refs, *optional)


def subject_coordinate_owner_ref(subject: CognitiveSubjectRefV1) -> CognitiveOwnerRefV1:
    """Return the versioned owner coordinate represented by a subject.

    Subject provenance and subject identity are deliberately separate. Exact
    identities already contain their owner ref. Resolver-owned subjects derive
    their coordinate from the resolution receipt while that receipt remains in
    the pack as provenance.
    """

    subject = CognitiveSubjectRefV1.model_validate(subject)
    exact = tuple(
        ref for ref in subject.exact_identity_refs if ref.version == subject.subject_version
    )
    if subject.identity_status == "exact":
        if len(exact) != 1:
            raise ValueError("subject_coordinate_exact_owner_ref_missing")
        return exact[0]
    if subject.identity_status != "resolved" or not subject.subject_version:
        raise ValueError("subject_coordinate_versioned_owner_ref_missing")
    receipt = subject.relation_ref
    if receipt is None:
        raise ValueError("subject_coordinate_resolution_receipt_missing")
    return CognitiveOwnerRefV1(
        authority=subject.authority,
        contract=subject.subject_contract,
        object_id=subject.subject_id,
        version=subject.subject_version,
        fingerprint=canonical_sha256(subject.model_dump(mode="python", exclude_none=False)),
        event_at=receipt.event_at,
        known_at=receipt.known_at,
    )


class SemanticNeighbourManifestV1(CognitiveContractModel):
    """Identity/membership explanation only; never an attention sample."""

    contract: Literal["semantic_neighbour_manifest_v1"] = "semantic_neighbour_manifest_v1"
    policy_version: str = Field(min_length=1, max_length=160)
    cutoff: AwareDatetime = Field(description="Inclusive known-at cutoff for semantic selection")
    event_time_cutoff: AwareDatetime | None = None
    neighbour_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=100)
    truncated: bool = False
    missing_reasons: tuple[BoundedReason, ...] = Field(default=(), max_length=50)

    @model_validator(mode="after")
    def validate_manifest_clocks(self) -> SemanticNeighbourManifestV1:
        if any(ref.known_at > self.cutoff for ref in self.neighbour_refs):
            raise ValueError("semantic neighbour ref cannot be known after cutoff")
        if self.event_time_cutoff and any(
            ref.event_at is not None and ref.event_at > self.event_time_cutoff for ref in self.neighbour_refs
        ):
            raise ValueError("semantic neighbour event cannot be later than event_time_cutoff")
        return self


class MaterialFeatureV1(CognitiveContractModel):
    name: str = Field(min_length=1, max_length=120)
    value: float | int | bool | None = None
    evidence_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=20)


class CognitiveMaterialDecisionV1(CognitiveContractModel):
    contract: Literal["cognitive_material_decision_v1"] = "cognitive_material_decision_v1"
    decision: Literal["admit", "append_only", "hold", "reject"]
    reason_code: str = Field(min_length=1, max_length=160)
    subject_refs: tuple[CognitiveSubjectRefV1, ...] = Field(default=(), max_length=20)
    observation_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=100)
    novelty_features: tuple[MaterialFeatureV1, ...] = Field(default=(), max_length=50)
    independence_features: tuple[MaterialFeatureV1, ...] = Field(default=(), max_length=50)
    semantic_neighbour_manifest: SemanticNeighbourManifestV1 | None = None
    policy_version: str = Field(min_length=1, max_length=160)
    as_of: AwareDatetime
    input_fingerprint: str = Field(min_length=64, max_length=64)

    @model_validator(mode="after")
    def validate_cutoffs(self) -> CognitiveMaterialDecisionV1:
        if self.decision in {"admit", "append_only"} and not self.subject_refs:
            raise ValueError("admit and append_only decisions require a resolved subject")
        if self.decision in {"admit", "append_only"} and any(
            subject.identity_status not in {"exact", "resolved"} for subject in self.subject_refs
        ):
            raise ValueError("admit and append_only decisions require exact or resolved owner subjects")
        feature_refs = tuple(
            ref for feature in (*self.novelty_features, *self.independence_features) for ref in feature.evidence_refs
        )
        subject_refs = tuple(ref for subject in self.subject_refs for ref in owner_refs_from_subject(subject))
        semantic_refs = self.semantic_neighbour_manifest.neighbour_refs if self.semantic_neighbour_manifest else ()
        refs = (*self.observation_refs, *feature_refs, *subject_refs, *semantic_refs)
        if any(ref.known_at > self.as_of for ref in refs):
            raise ValueError("material decision cannot use future-known nested refs")
        if self.semantic_neighbour_manifest and self.semantic_neighbour_manifest.cutoff > self.as_of:
            raise ValueError("semantic neighbour cutoff cannot exceed as_of")
        return self


__all__ = [
    "BoundedLabel",
    "BoundedReason",
    "BoundedRefText",
    "ClaimAtomV1",
    "CognitiveContractModel",
    "CognitiveMaterialDecisionV1",
    "CognitiveObservationV1",
    "CognitiveObservationV2",
    "CognitiveEvidenceRootV2",
    "CognitiveOwnerRefV1",
    "CognitiveSemanticEntityAtomV2",
    "CognitiveSemanticEventAtomV2",
    "CognitiveSemanticRelationAtomV2",
    "CognitiveSubjectRefV1",
    "MaterialFeatureV1",
    "PostureAtomV1",
    "RelationAtomV1",
    "SemanticNeighbourManifestV1",
    "cognitive_observation_v2_content_fingerprint",
    "cognitive_observation_v2_id",
    "cognitive_observation_v2_semantic_payload",
    "cognitive_semantic_entity_atom_v2_id",
    "cognitive_semantic_event_atom_v2_id",
    "cognitive_semantic_relation_atom_v2_id",
    "owner_refs_from_subject",
    "subject_coordinate_owner_ref",
]
