"""Pure Phase 4B2A2 material-basis contracts and deterministic builders.

The basis compares source semantics without treating concrete evidence lineage as
meaning.  It contains no SQL, gateway, provider, scheduler, or runtime caller.
"""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import AwareDatetime, Field, StringConstraints, model_validator

from agent_analysis.cognitive_canonicalization import (
    COGNITIVE_CANONICAL_JSON_VERSION,
    canonical_json_bytes,
    canonical_sha256,
)
from agent_analysis.cognitive_observation_contract import (
    CognitiveContractModel,
    CognitiveObservationV2,
    CognitiveOwnerRefV1,
    CognitiveSubjectRefV1,
    cognitive_semantic_entity_atom_v2_id,
    cognitive_semantic_event_atom_v2_id,
    cognitive_semantic_relation_atom_v2_id,
)
from agent_analysis.cognitive_subject_resolution import CognitiveSubjectResolutionV2

MATERIAL_BASIS_CONTRACT_VERSION = "cognitive_material_input_basis_v1"
MATERIAL_BASIS_POLICY_VERSION = "cognitive_material_basis_policy_v1"
MATERIAL_BASIS_IDENTITY_VERSION = "cognitive_material_basis_identity_v1"
MATERIAL_COMPARISON_VERSION = "cognitive_semantic_comparison_v1"
MATERIAL_LINEAGE_VERSION = "cognitive_material_lineage_v1"
MATERIAL_POLICY_V2_VERSION = "cognitive_material_policy_v2"
MATERIAL_BASIS_AUTHORITY = "agent_graph.cognitive_material_input_basis"
MATERIAL_EXACT_ATOMS_MAX_BYTES = 196_608
MATERIAL_EVIDENCE_MAX_BYTES = 131_072
MATERIAL_LINEAGE_KEYS_MAX_BYTES = 65_536
MATERIAL_RESOLUTION_MAX_BYTES = 131_072
MATERIAL_COMPONENT_MAX_BYTES = 32_768
MATERIAL_BASIS_MAX_BYTES = 524_288

_SHA256 = r"^[0-9a-f]{64}$"
_SemanticText = Annotated[str, StringConstraints(min_length=1, max_length=160)]
_OptionalSemanticText = Annotated[str, StringConstraints(min_length=1, max_length=160)] | None
_LineageKey = Annotated[str, StringConstraints(min_length=1, max_length=500)]
_EntityAtomId = Annotated[
    str,
    StringConstraints(pattern=r"^cognitive-entity-v2:[0-9a-f]{64}$", max_length=160),
]
_SemanticAtomId = Annotated[
    str,
    StringConstraints(pattern=r"^cognitive-(?:event|relation)-v2:[0-9a-f]{64}$", max_length=160),
]


def _require_canonical_bound(value: Any, maximum: int, label: str) -> None:
    if len(canonical_json_bytes(value)) > maximum:
        raise ValueError(f"{label} exceeds canonical bound")

EVENT_ELIGIBILITY: dict[str, bool] = {
    "first_mention": True,
    "launch_claim": True,
    "call": True,
    "warning": True,
    "rebuttal": True,
    "identity_correction": True,
    "recommendation": True,
    "narrative_shift": True,
    "news": True,
    "quote": False,
    "retweet": False,
    "banter": False,
    "unknown": False,
}

RELATION_ELIGIBILITY: dict[str, bool] = {
    "MENTIONED": False,
    "AMPLIFIES": False,
    "WARNS_ABOUT": True,
    "CALLS": True,
    "REPLIES_TO": False,
    "QUOTED": False,
    "RETWEETED": False,
    "RECOMMENDS": True,
    "ASSOCIATED_WITH": True,
    "COMPARED_WITH": True,
    "ATTENTION_ROTATES_TO": True,
    "DERIVED_FROM": True,
    "INSPIRED_BY": True,
    "SUCCESSOR_TO": True,
    "LAUNCHED_ON": True,
    "MIGRATED_TO": True,
    "COMPETES_WITH": True,
    "FORKED_FROM": True,
    "MERGED_INTO": True,
    "CONTRIBUTES_TO": True,
    "CONTRADICTS": True,
    "SUPPORTS": True,
    "CRITICIZES": True,
    "ATTACKS": True,
    "DISAVOWS": True,
    "COLLABORATES_WITH": True,
    "PARTNERS_WITH": True,
    "AFFILIATED_WITH": True,
    "MEMBER_OF": True,
    "RECOMMENDS_FOLLOWING": True,
    "CREDITS": True,
    "LEARNED_FROM": True,
    "TRUSTS": True,
    "DEFENDS": True,
    "QUESTIONS_CREDIBILITY": True,
    "ALLEGES_BEHAVIOUR_PATTERN": True,
    "CONTROLS_WALLET_CANDIDATE": True,
    "FOUNDER_WALLET_CANDIDATE": True,
    "DEVELOPER_WALLET_CANDIDATE": True,
    "FEE_RECIPIENT_WALLET_CANDIDATE": True,
    "SUPPLY_RECIPIENT_WALLET_CANDIDATE": True,
    "SIDE_WALLET_CANDIDATE": True,
    "INSIDER_WALLET_CANDIDATE": True,
}


class CognitiveMaterialEntitySemanticV1(CognitiveContractModel):
    kind: Literal["entity"] = "entity"
    entity_kind: _SemanticText
    entity_role: _SemanticText
    value: _SemanticText
    normalized_value: _OptionalSemanticText = None
    chain_ref: _OptionalSemanticText = None
    asset_standard: _OptionalSemanticText = None


class CognitiveMaterialEventSemanticV1(CognitiveContractModel):
    kind: Literal["event"] = "event"
    subject: CognitiveMaterialEntitySemanticV1
    event_type: _SemanticText
    speech_act: _SemanticText
    source_mode: Literal["original", "reply", "quote", "retweet", "news"]
    authored_endorsement: bool
    sentiment: _SemanticText
    tone: _SemanticText
    intent: _SemanticText
    claim_mode: _SemanticText
    risk_tags: tuple[_SemanticText, ...] = Field(default=(), max_length=16)


class CognitiveMaterialRelationSemanticV1(CognitiveContractModel):
    kind: Literal["relation"] = "relation"
    source: CognitiveMaterialEntitySemanticV1
    target: CognitiveMaterialEntitySemanticV1
    source_entity_type: _SemanticText
    target_entity_type: _SemanticText
    relation_type: _SemanticText
    source_mode: Literal["original", "reply", "quote", "retweet", "news"]
    authored: bool
    stance: _SemanticText
    interaction_kind: _SemanticText


MaterialSemanticAtomV1 = CognitiveMaterialEventSemanticV1 | CognitiveMaterialRelationSemanticV1


class CognitiveExactEntityAtomV1(CognitiveContractModel):
    atom_id: _EntityAtomId
    source_ref: CognitiveOwnerRefV1
    entity_index: int = Field(ge=0, le=79)
    semantic: CognitiveMaterialEntitySemanticV1


class CognitiveExactEventAtomV1(CognitiveContractModel):
    atom_id: _SemanticAtomId
    subject_entity_atom_id: _EntityAtomId
    source_tweet_id: _OptionalSemanticText = None
    parent_tweet_id: _OptionalSemanticText = None
    quoted_tweet_id: _OptionalSemanticText = None
    semantic: CognitiveMaterialEventSemanticV1


class CognitiveExactRelationAtomV1(CognitiveContractModel):
    atom_id: _SemanticAtomId
    source_entity_atom_id: _EntityAtomId
    target_entity_atom_id: _EntityAtomId
    semantic: CognitiveMaterialRelationSemanticV1


class CognitiveExactAtomManifestV1(CognitiveContractModel):
    contract: Literal["cognitive_exact_atom_manifest_v1"] = "cognitive_exact_atom_manifest_v1"
    entity_atoms: tuple[CognitiveExactEntityAtomV1, ...] = Field(default=(), max_length=80)
    event_atoms: tuple[CognitiveExactEventAtomV1, ...] = Field(default=(), max_length=24)
    relation_atoms: tuple[CognitiveExactRelationAtomV1, ...] = Field(default=(), max_length=48)
    fingerprint: str = Field(pattern=_SHA256)

    @model_validator(mode="after")
    def validate_exact_atoms(self) -> CognitiveExactAtomManifestV1:
        payload = {
            "contract": self.contract,
            "entityAtoms": [item.model_dump(mode="python", exclude_none=False) for item in self.entity_atoms],
            "eventAtoms": [item.model_dump(mode="python", exclude_none=False) for item in self.event_atoms],
            "relationAtoms": [item.model_dump(mode="python", exclude_none=False) for item in self.relation_atoms],
        }
        if any(
            item.atom_id
            != cognitive_semantic_entity_atom_v2_id(item.source_ref, item.entity_index)
            for item in self.entity_atoms
        ):
            raise ValueError("exact entity atom identity mismatch")
        _require_canonical_bound(payload, MATERIAL_EXACT_ATOMS_MAX_BYTES, "exact atom manifest")
        if self.fingerprint != canonical_sha256(payload):
            raise ValueError("exact atom manifest fingerprint mismatch")
        return self


class CognitiveSemanticComparisonManifestV1(CognitiveContractModel):
    contract: Literal["cognitive_semantic_comparison_manifest_v1"] = (
        "cognitive_semantic_comparison_manifest_v1"
    )
    comparison_version: Literal["cognitive_semantic_comparison_v1"] = MATERIAL_COMPARISON_VERSION
    entity_semantics: tuple[CognitiveMaterialEntitySemanticV1, ...] = Field(default=(), max_length=80)
    event_semantics: tuple[CognitiveMaterialEventSemanticV1, ...] = Field(default=(), max_length=24)
    relation_semantics: tuple[CognitiveMaterialRelationSemanticV1, ...] = Field(default=(), max_length=48)
    selected_atom_semantics: tuple[MaterialSemanticAtomV1, ...] = Field(default=(), max_length=72)
    selected_atom_fingerprint: str = Field(pattern=_SHA256)
    semantic_comparison_fingerprint: str = Field(pattern=_SHA256)

    @model_validator(mode="after")
    def validate_fingerprints(self) -> CognitiveSemanticComparisonManifestV1:
        selected_payload = [_semantic_payload(item) for item in self.selected_atom_semantics]
        if self.selected_atom_fingerprint != canonical_sha256(selected_payload):
            raise ValueError("selected semantic atom fingerprint mismatch")
        if self.semantic_comparison_fingerprint != canonical_sha256(
            {
                "comparisonVersion": self.comparison_version,
                "entities": [_semantic_payload(item) for item in self.entity_semantics],
                "events": [_semantic_payload(item) for item in self.event_semantics],
                "relations": [_semantic_payload(item) for item in self.relation_semantics],
                "selected": selected_payload,
            }
        ):
            raise ValueError("semantic comparison fingerprint mismatch")
        return self


class CognitiveEvidenceLineageEntryV1(CognitiveContractModel):
    evidence_ref: CognitiveOwnerRefV1
    root_key: _LineageKey
    actor_key: _LineageKey
    cluster_key: _LineageKey


class CognitiveAtomEvidenceEntryV1(CognitiveContractModel):
    atom_id: Annotated[
        str,
        StringConstraints(
            pattern=r"^cognitive-(?:entity|event|relation)-v2:[0-9a-f]{64}$",
            max_length=160,
        ),
    ]
    evidence_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=8)


class CognitiveEvidenceLineageManifestV1(CognitiveContractModel):
    contract: Literal["cognitive_evidence_lineage_manifest_v1"] = (
        "cognitive_evidence_lineage_manifest_v1"
    )
    lineage_version: Literal["cognitive_material_lineage_v1"] = MATERIAL_LINEAGE_VERSION
    source_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=20)
    entries: tuple[CognitiveEvidenceLineageEntryV1, ...] = Field(min_length=1, max_length=100)
    atom_evidence_entries: tuple[CognitiveAtomEvidenceEntryV1, ...] = Field(
        min_length=1, max_length=152
    )
    observation_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=100)
    root_keys: tuple[_LineageKey, ...] = Field(min_length=1, max_length=100)
    actor_keys: tuple[_LineageKey, ...] = Field(min_length=1, max_length=100)
    cluster_keys: tuple[_LineageKey, ...] = Field(min_length=1, max_length=100)
    evidence_fingerprint: str = Field(pattern=_SHA256)
    root_fingerprint: str = Field(pattern=_SHA256)
    actor_fingerprint: str = Field(pattern=_SHA256)
    cluster_fingerprint: str = Field(pattern=_SHA256)

    @model_validator(mode="after")
    def validate_manifest(self) -> CognitiveEvidenceLineageManifestV1:
        for values in (self.root_keys, self.actor_keys, self.cluster_keys):
            if values != tuple(sorted(set(values))):
                raise ValueError("lineage manifest keys must be canonical and unique")
        source_refs = tuple(_ordered_refs(self.source_refs))
        entries = tuple(
            sorted(
                self.entries,
                key=lambda item: canonical_json_bytes(
                    item.evidence_ref.model_dump(mode="python", exclude_none=False)
                ),
            )
        )
        evidence_ref_keys = [
            canonical_json_bytes(item.evidence_ref.model_dump(mode="python", exclude_none=False))
            for item in entries
        ]
        if source_refs != self.source_refs or entries != self.entries:
            raise ValueError("lineage observation refs must be canonical and unique")
        if len(evidence_ref_keys) != len(set(evidence_ref_keys)):
            raise ValueError("each evidence ref must map to exactly one lineage entry")
        atom_entries = tuple(sorted(self.atom_evidence_entries, key=lambda item: item.atom_id))
        if atom_entries != self.atom_evidence_entries:
            raise ValueError("atom evidence entries must be canonical")
        atom_ids = [item.atom_id for item in atom_entries]
        if len(atom_ids) != len(set(atom_ids)):
            raise ValueError("each atom must have exactly one evidence mapping")
        known_evidence_keys = set(evidence_ref_keys)
        for item in atom_entries:
            ref_keys = [
                canonical_json_bytes(ref.model_dump(mode="python", exclude_none=False))
                for ref in item.evidence_refs
            ]
            if len(ref_keys) != len(set(ref_keys)) or not set(ref_keys).issubset(
                known_evidence_keys
            ):
                raise ValueError("atom evidence mapping must use unique authoritative refs")
        source_ref_keys = {
            canonical_json_bytes(ref.model_dump(mode="python", exclude_none=False))
            for ref in source_refs
        }
        if source_ref_keys.intersection(evidence_ref_keys):
            raise ValueError("evidence refs must be represented only by their lineage entries")
        refs = tuple(_ordered_refs((*source_refs, *(item.evidence_ref for item in entries))))
        if refs != self.observation_refs:
            raise ValueError("lineage observation refs must exactly cover source and evidence refs")
        if self.root_keys != tuple(sorted({item.root_key for item in entries})):
            raise ValueError("root keys must be derived from exact evidence mappings")
        if self.actor_keys != tuple(sorted({item.actor_key for item in entries})):
            raise ValueError("actor keys must be derived from exact evidence mappings")
        if self.cluster_keys != tuple(sorted({item.cluster_key for item in entries})):
            raise ValueError("cluster keys must be derived from exact evidence mappings")
        mapping_payload = {
            "lineageEntries": [
                item.model_dump(mode="python", exclude_none=False) for item in entries
            ],
            "atomEvidenceEntries": [
                item.model_dump(mode="python", exclude_none=False) for item in atom_entries
            ],
        }
        expected = (
            canonical_sha256(mapping_payload),
            canonical_sha256(self.root_keys),
            canonical_sha256(self.actor_keys),
            canonical_sha256(self.cluster_keys),
        )
        actual = (
            self.evidence_fingerprint,
            self.root_fingerprint,
            self.actor_fingerprint,
            self.cluster_fingerprint,
        )
        if actual != expected:
            raise ValueError("lineage manifest fingerprint mismatch")
        _require_canonical_bound(
            self.model_dump(mode="python", exclude_none=False),
            MATERIAL_EVIDENCE_MAX_BYTES,
            "evidence lineage manifest",
        )
        _require_canonical_bound(
            mapping_payload,
            MATERIAL_LINEAGE_KEYS_MAX_BYTES,
            "evidence lineage mapping",
        )
        return self


class CognitiveStructuredSourceManifestV1(CognitiveContractModel):
    contract: Literal["cognitive_structured_source_manifest_v1"] = (
        "cognitive_structured_source_manifest_v1"
    )
    state: Literal["not_structured"] = "not_structured"
    source_refs: tuple[CognitiveOwnerRefV1, ...] = ()
    fingerprint: str = Field(pattern=_SHA256)

    @model_validator(mode="after")
    def validate_not_structured(self) -> CognitiveStructuredSourceManifestV1:
        if self.source_refs or self.fingerprint != canonical_sha256(
            {"contract": self.contract, "state": self.state, "sourceRefs": []}
        ):
            raise ValueError("Phase A2B supports only the typed not_structured manifest")
        return self


class CognitiveMaterialPredecessorManifestV1(CognitiveContractModel):
    contract: Literal["cognitive_material_predecessor_manifest_v1"] = (
        "cognitive_material_predecessor_manifest_v1"
    )
    cutoff_as_of: AwareDatetime
    observed_candidate_count: int = Field(ge=0, le=2)
    selected_count: int = Field(ge=0, le=1)
    truncated: bool
    predecessor_basis_ref: CognitiveOwnerRefV1 | None = None
    predecessor_comparison_fingerprint: str | None = Field(default=None, pattern=_SHA256)

    @model_validator(mode="after")
    def validate_limit_plus_one(self) -> CognitiveMaterialPredecessorManifestV1:
        if self.selected_count != min(self.observed_candidate_count, 1):
            raise ValueError("predecessor selected_count violates LIMIT+1 semantics")
        if self.truncated != (self.observed_candidate_count == 2):
            raise ValueError("predecessor truncation violates LIMIT+1 semantics")
        if (self.predecessor_basis_ref is None) != (self.selected_count == 0):
            raise ValueError("predecessor ref presence does not match selected_count")
        if (self.predecessor_comparison_fingerprint is None) != (self.selected_count == 0):
            raise ValueError("predecessor comparison presence does not match selection")
        if self.predecessor_basis_ref and self.predecessor_basis_ref.known_at > self.cutoff_as_of:
            raise ValueError("future-known predecessor is forbidden")
        return self


class CognitiveMaterialInputBasisV1(CognitiveContractModel):
    contract: Literal["cognitive_material_input_basis_v1"] = MATERIAL_BASIS_CONTRACT_VERSION
    basis_id: str = Field(pattern=r"^cognitive-material-basis:[0-9a-f]{64}$", max_length=160)
    identity_version: Literal["cognitive_material_basis_identity_v1"] = MATERIAL_BASIS_IDENTITY_VERSION
    policy_version: Literal["cognitive_material_basis_policy_v1"] = MATERIAL_BASIS_POLICY_VERSION
    canonicalization_version: Literal["cognitive_canonical_json_v1"] = COGNITIVE_CANONICAL_JSON_VERSION
    scope_series_key: str = Field(pattern=r"^cognitive-material-series:[0-9a-f]{64}$", max_length=160)
    observation_id: str = Field(pattern=r"^cognitive-observation-v2:[0-9a-f]{64}$", max_length=160)
    observation_fingerprint: str = Field(pattern=_SHA256)
    observation_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=100)
    resolution_terminal: Literal["resolved", "unresolved", "ambiguous", "rejected"]
    resolution_input_fingerprint: str = Field(pattern=_SHA256)
    resolution_output_fingerprint: str = Field(pattern=_SHA256)
    resolution_payload: CognitiveSubjectResolutionV2
    subject_refs: tuple[CognitiveSubjectRefV1, ...] = Field(default=(), max_length=20)
    required_entity_atom_ids: tuple[_EntityAtomId, ...] = Field(default=(), max_length=80)
    selected_atom_ids: tuple[_SemanticAtomId, ...] = Field(default=(), max_length=72)
    selected_atom_set_fingerprint: str = Field(pattern=_SHA256)
    exact_atom_manifest: CognitiveExactAtomManifestV1
    semantic_manifest: CognitiveSemanticComparisonManifestV1
    lineage_manifest: CognitiveEvidenceLineageManifestV1
    comparison_fingerprint: str = Field(pattern=_SHA256)
    lineage_fingerprint: str = Field(pattern=_SHA256)
    structured_source_manifest: CognitiveStructuredSourceManifestV1
    predecessor_manifest: CognitiveMaterialPredecessorManifestV1
    lineage_kind: Literal[
        "first_original", "continuation_original", "exact_replay", "copy", "crosspost", "evidence_only"
    ]
    semantic_delta: bool
    structured_change: Literal["not_structured"] = "not_structured"
    as_of: AwareDatetime
    known_at: AwareDatetime
    basis_payload_fingerprint: str = Field(pattern=_SHA256)

    @model_validator(mode="after")
    def validate_basis(self) -> CognitiveMaterialInputBasisV1:
        _require_canonical_bound(
            self.model_dump(mode="python", exclude_none=False),
            MATERIAL_BASIS_MAX_BYTES,
            "material basis",
        )
        if self.known_at < self.as_of:
            raise ValueError("basis known_at cannot precede as_of")
        refs = (*self.observation_refs, *(ref for subject in self.subject_refs for ref in subject.exact_identity_refs))
        if any(ref.known_at > self.as_of for ref in refs):
            raise ValueError("basis contains future-known refs")
        if self.observation_refs != self.lineage_manifest.observation_refs:
            raise ValueError("basis observation refs must equal lineage authority refs")
        _require_canonical_bound(
            self.resolution_payload.model_dump(mode="python", exclude_none=False),
            MATERIAL_RESOLUTION_MAX_BYTES,
            "resolution payload",
        )
        if (
            self.resolution_payload.observation_id != self.observation_id
            or self.resolution_payload.observation_fingerprint != self.observation_fingerprint
            or self.resolution_payload.terminal != self.resolution_terminal
            or self.resolution_payload.input_fingerprint != self.resolution_input_fingerprint
            or self.resolution_payload.output_fingerprint != self.resolution_output_fingerprint
            or self.resolution_payload.subject_refs != self.subject_refs
            or self.resolution_payload.required_entity_atom_ids
            != self.required_entity_atom_ids
            or self.resolution_payload.as_of != self.as_of
        ):
            raise ValueError("basis resolution payload does not match first-class components")
        if self.selected_atom_ids != tuple(sorted(set(self.selected_atom_ids))):
            raise ValueError("selected atom ids must be canonical and unique")
        exact_atom_ids = {
            *(item.atom_id for item in self.exact_atom_manifest.entity_atoms),
            *(item.atom_id for item in self.exact_atom_manifest.event_atoms),
            *(item.atom_id for item in self.exact_atom_manifest.relation_atoms),
        }
        evidence_by_atom = {
            item.atom_id: item.evidence_refs
            for item in self.lineage_manifest.atom_evidence_entries
        }
        if set(evidence_by_atom) != exact_atom_ids:
            raise ValueError("atom evidence mapping must exactly cover the exact atom manifest")
        for item in self.exact_atom_manifest.event_atoms:
            semantic = item.semantic
            expected_id = cognitive_semantic_event_atom_v2_id(
                {
                    "subject_entity_atom_id": item.subject_entity_atom_id,
                    "event_type": semantic.event_type,
                    "speech_act": semantic.speech_act,
                    "source_mode": semantic.source_mode,
                    "source_tweet_id": item.source_tweet_id,
                    "parent_tweet_id": item.parent_tweet_id,
                    "quoted_tweet_id": item.quoted_tweet_id,
                    "authored_endorsement": semantic.authored_endorsement,
                    "sentiment": semantic.sentiment,
                    "tone": semantic.tone,
                    "intent": semantic.intent,
                    "claim_mode": semantic.claim_mode,
                    "risk_tags": semantic.risk_tags,
                    "evidence_refs": [
                        ref.model_dump(mode="python", exclude_none=False)
                        for ref in evidence_by_atom[item.atom_id]
                    ],
                }
            )
            if item.atom_id != expected_id:
                raise ValueError("exact event atom identity mismatch")
        for item in self.exact_atom_manifest.relation_atoms:
            semantic = item.semantic
            expected_id = cognitive_semantic_relation_atom_v2_id(
                {
                    "source_entity_atom_id": item.source_entity_atom_id,
                    "target_entity_atom_id": item.target_entity_atom_id,
                    "source_entity_type": semantic.source_entity_type,
                    "target_entity_type": semantic.target_entity_type,
                    "relation_type": semantic.relation_type,
                    "source_mode": semantic.source_mode,
                    "authored": semantic.authored,
                    "stance": semantic.stance,
                    "interaction_kind": semantic.interaction_kind,
                    "evidence_refs": [
                        ref.model_dump(mode="python", exclude_none=False)
                        for ref in evidence_by_atom[item.atom_id]
                    ],
                }
            )
            if item.atom_id != expected_id:
                raise ValueError("exact relation atom identity mismatch")
        exact_selected_ids = tuple(
            sorted(
                (
                    *(
                        item.atom_id
                        for item in self.exact_atom_manifest.event_atoms
                        if EVENT_ELIGIBILITY[item.semantic.event_type]
                    ),
                    *(
                        item.atom_id
                        for item in self.exact_atom_manifest.relation_atoms
                        if RELATION_ELIGIBILITY[item.semantic.relation_type]
                    ),
                )
            )
        )
        exact_selected_semantics_by_bytes = {
            canonical_json_bytes(_semantic_payload(item)): item
            for item in (
                    *(
                        item.semantic
                        for item in self.exact_atom_manifest.event_atoms
                        if EVENT_ELIGIBILITY[item.semantic.event_type]
                    ),
                    *(
                        item.semantic
                        for item in self.exact_atom_manifest.relation_atoms
                        if RELATION_ELIGIBILITY[item.semantic.relation_type]
                    ),
            )
        }
        exact_selected_semantics = tuple(
            exact_selected_semantics_by_bytes[key]
            for key in sorted(exact_selected_semantics_by_bytes)
        )
        if self.selected_atom_ids != exact_selected_ids:
            raise ValueError("selected atom ids do not match the eligible exact atom manifest")
        if self.semantic_manifest.selected_atom_semantics != exact_selected_semantics:
            raise ValueError("semantic comparison does not match eligible exact atoms")
        exact_event_map = {
            canonical_json_bytes(_semantic_payload(item.semantic)): item.semantic
            for item in self.exact_atom_manifest.event_atoms
            if EVENT_ELIGIBILITY[item.semantic.event_type]
        }
        exact_relation_map = {
            canonical_json_bytes(_semantic_payload(item.semantic)): item.semantic
            for item in self.exact_atom_manifest.relation_atoms
            if RELATION_ELIGIBILITY[item.semantic.relation_type]
        }
        exact_event_semantics = tuple(exact_event_map[key] for key in sorted(exact_event_map))
        exact_relation_semantics = tuple(
            exact_relation_map[key] for key in sorted(exact_relation_map)
        )
        entity_semantic_map = {
            canonical_json_bytes(_semantic_payload(entity)): entity
            for item in (*exact_event_semantics, *exact_relation_semantics)
            for entity in (
                (item.subject,)
                if isinstance(item, CognitiveMaterialEventSemanticV1)
                else (item.source, item.target)
            )
        }
        exact_entity_semantics = tuple(entity_semantic_map[key] for key in sorted(entity_semantic_map))
        if (
            self.semantic_manifest.event_semantics != exact_event_semantics
            or self.semantic_manifest.relation_semantics != exact_relation_semantics
            or self.semantic_manifest.entity_semantics != exact_entity_semantics
        ):
            raise ValueError("semantic comparison contains non-selected or missing exact semantics")
        if self.selected_atom_set_fingerprint != canonical_sha256(self.selected_atom_ids):
            raise ValueError("selected atom set fingerprint mismatch")
        if self.lineage_fingerprint != canonical_sha256(
            self.lineage_manifest.model_dump(mode="python", exclude_none=False)
        ):
            raise ValueError("lineage fingerprint mismatch")
        if self.comparison_fingerprint != canonical_sha256(
            {
                "semantic": self.semantic_manifest.model_dump(mode="python", exclude_none=False),
                "lineage": self.lineage_manifest.model_dump(mode="python", exclude_none=False),
            }
        ):
            raise ValueError("complete comparison fingerprint mismatch")
        for component in (self.predecessor_manifest, self.structured_source_manifest):
            _require_canonical_bound(
                component.model_dump(mode="python", exclude_none=False),
                MATERIAL_COMPONENT_MAX_BYTES,
                "bounded basis component",
            )
        if self.basis_id != cognitive_material_basis_id(self):
            raise ValueError("basis id mismatch")
        if self.basis_payload_fingerprint != cognitive_material_basis_payload_fingerprint(self):
            raise ValueError("basis payload fingerprint mismatch")
        return self


class MaterialPolicyInputV2(CognitiveContractModel):
    contract: Literal["material_policy_input_v2"] = "material_policy_input_v2"
    basis_ref: CognitiveOwnerRefV1
    basis_fingerprint: str = Field(pattern=_SHA256)
    resolution_terminal: Literal["resolved", "unresolved", "ambiguous", "rejected"]
    subject_refs: tuple[CognitiveSubjectRefV1, ...] = Field(default=(), max_length=20)
    observation_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=100)
    lineage_kind: Literal[
        "first_original", "continuation_original", "exact_replay", "copy", "crosspost", "evidence_only"
    ]
    material_atom_ids: tuple[_SemanticAtomId, ...] = Field(default=(), max_length=72)
    semantic_delta: bool
    structured_change: Literal["not_structured"] = "not_structured"
    independent_actor_count: int = Field(ge=0, le=100)
    source_cluster_count: int = Field(ge=0, le=100)
    as_of: AwareDatetime
    input_fingerprint: str = Field(pattern=_SHA256)

    @model_validator(mode="after")
    def validate_policy_input(self) -> MaterialPolicyInputV2:
        if (
            self.basis_ref.authority != MATERIAL_BASIS_AUTHORITY
            or self.basis_ref.contract != MATERIAL_BASIS_CONTRACT_VERSION
            or self.basis_ref.version != MATERIAL_BASIS_POLICY_VERSION
            or self.basis_ref.fingerprint != self.basis_fingerprint
            or self.basis_ref.event_at != self.as_of
            or self.basis_ref.known_at < self.as_of
        ):
            raise ValueError("policy input requires the exact durable basis ref")
        if len(canonical_json_bytes(self.model_dump(mode="python", exclude_none=False))) > 196_608:
            raise ValueError("material policy v2 input exceeds its serialized bound")
        return self


def required_material_entity_ids(observation: CognitiveObservationV2) -> tuple[str, ...]:
    required: set[str] = set()
    for event in observation.semantic_event_atoms:
        if EVENT_ELIGIBILITY.get(event.event_type) is None:
            raise ValueError(f"unsupported event_type: {event.event_type}")
        if EVENT_ELIGIBILITY[event.event_type]:
            required.add(event.subject_entity_atom_id)
    for relation in observation.semantic_relation_atoms:
        if RELATION_ELIGIBILITY.get(relation.relation_type) is None:
            raise ValueError(f"unsupported relation_type: {relation.relation_type}")
        if RELATION_ELIGIBILITY[relation.relation_type]:
            required.update((relation.source_entity_atom_id, relation.target_entity_atom_id))
    return tuple(sorted(required))


def selected_material_atom_ids(observation: CognitiveObservationV2) -> tuple[str, ...]:
    values = [
        event.atom_id for event in observation.semantic_event_atoms if EVENT_ELIGIBILITY[event.event_type]
    ]
    values.extend(
        relation.atom_id
        for relation in observation.semantic_relation_atoms
        if RELATION_ELIGIBILITY[relation.relation_type]
    )
    return tuple(sorted(values))


def semantic_comparison_manifest_v1(
    observation: CognitiveObservationV2,
) -> CognitiveSemanticComparisonManifestV1:
    entity_by_id = {atom.atom_id: atom for atom in observation.semantic_entity_atoms}
    selected_events = tuple(
        atom for atom in observation.semantic_event_atoms if EVENT_ELIGIBILITY[atom.event_type]
    )
    selected_relations = tuple(
        atom
        for atom in observation.semantic_relation_atoms
        if RELATION_ELIGIBILITY[atom.relation_type]
    )
    selected_entity_ids = {
        *(atom.subject_entity_atom_id for atom in selected_events),
        *(atom.source_entity_atom_id for atom in selected_relations),
        *(atom.target_entity_atom_id for atom in selected_relations),
    }
    entity_map = {
        canonical_json_bytes(_semantic_payload(item)): item
        for item in (_entity_semantics(entity_by_id[atom_id]) for atom_id in selected_entity_ids)
    }
    entity_semantics = tuple(entity_map[key] for key in sorted(entity_map))
    event_map = {
        canonical_json_bytes(_semantic_payload(item)): item
        for item in (
                CognitiveMaterialEventSemanticV1(
                    subject=_entity_semantics(entity_by_id[atom.subject_entity_atom_id]),
                    event_type=atom.event_type,
                    speech_act=atom.speech_act,
                    source_mode=atom.source_mode,
                    authored_endorsement=atom.authored_endorsement,
                    sentiment=atom.sentiment,
                    tone=atom.tone,
                    intent=atom.intent,
                    claim_mode=atom.claim_mode,
                    risk_tags=tuple(sorted(atom.risk_tags)),
                )
                for atom in selected_events
        )
    }
    events = tuple(event_map[key] for key in sorted(event_map))
    relation_map = {
        canonical_json_bytes(_semantic_payload(item)): item
        for item in (
                CognitiveMaterialRelationSemanticV1(
                    source=_entity_semantics(entity_by_id[atom.source_entity_atom_id]),
                    target=_entity_semantics(entity_by_id[atom.target_entity_atom_id]),
                    source_entity_type=atom.source_entity_type,
                    target_entity_type=atom.target_entity_type,
                    relation_type=atom.relation_type,
                    source_mode=atom.source_mode,
                    authored=atom.authored,
                    stance=atom.stance,
                    interaction_kind=atom.interaction_kind,
                )
                for atom in selected_relations
        )
    }
    relations = tuple(relation_map[key] for key in sorted(relation_map))
    selected_map = {
        canonical_json_bytes(_semantic_payload(item)): item for item in (*events, *relations)
    }
    selected = tuple(selected_map[key] for key in sorted(selected_map))
    payload = {
        "comparisonVersion": MATERIAL_COMPARISON_VERSION,
        "entities": [_semantic_payload(item) for item in entity_semantics],
        "events": [_semantic_payload(item) for item in events],
        "relations": [_semantic_payload(item) for item in relations],
        "selected": [_semantic_payload(item) for item in selected],
    }
    return CognitiveSemanticComparisonManifestV1(
        entity_semantics=entity_semantics,
        event_semantics=events,
        relation_semantics=relations,
        selected_atom_semantics=selected,
        selected_atom_fingerprint=canonical_sha256(
            [_semantic_payload(item) for item in selected]
        ),
        semantic_comparison_fingerprint=canonical_sha256(payload),
    )


def exact_atom_manifest_v1(observation: CognitiveObservationV2) -> CognitiveExactAtomManifestV1:
    entity_by_id = {atom.atom_id: atom for atom in observation.semantic_entity_atoms}
    entity_atoms = tuple(
        CognitiveExactEntityAtomV1(
            atom_id=atom.atom_id,
            source_ref=atom.source_ref,
            entity_index=atom.entity_index,
            semantic=_entity_semantics(atom),
        )
        for atom in observation.semantic_entity_atoms
    )
    event_atoms = tuple(
        CognitiveExactEventAtomV1(
            atom_id=atom.atom_id,
            subject_entity_atom_id=atom.subject_entity_atom_id,
            source_tweet_id=atom.source_tweet_id,
            parent_tweet_id=atom.parent_tweet_id,
            quoted_tweet_id=atom.quoted_tweet_id,
            semantic=CognitiveMaterialEventSemanticV1(
                subject=_entity_semantics(entity_by_id[atom.subject_entity_atom_id]),
                event_type=atom.event_type,
                speech_act=atom.speech_act,
                source_mode=atom.source_mode,
                authored_endorsement=atom.authored_endorsement,
                sentiment=atom.sentiment,
                tone=atom.tone,
                intent=atom.intent,
                claim_mode=atom.claim_mode,
                risk_tags=tuple(sorted(atom.risk_tags)),
            ),
        )
        for atom in observation.semantic_event_atoms
    )
    relation_atoms = tuple(
        CognitiveExactRelationAtomV1(
            atom_id=atom.atom_id,
            source_entity_atom_id=atom.source_entity_atom_id,
            target_entity_atom_id=atom.target_entity_atom_id,
            semantic=CognitiveMaterialRelationSemanticV1(
                source=_entity_semantics(entity_by_id[atom.source_entity_atom_id]),
                target=_entity_semantics(entity_by_id[atom.target_entity_atom_id]),
                source_entity_type=atom.source_entity_type,
                target_entity_type=atom.target_entity_type,
                relation_type=atom.relation_type,
                source_mode=atom.source_mode,
                authored=atom.authored,
                stance=atom.stance,
                interaction_kind=atom.interaction_kind,
            ),
        )
        for atom in observation.semantic_relation_atoms
    )
    payload = {
        "contract": "cognitive_exact_atom_manifest_v1",
        "entityAtoms": [item.model_dump(mode="python", exclude_none=False) for item in entity_atoms],
        "eventAtoms": [item.model_dump(mode="python", exclude_none=False) for item in event_atoms],
        "relationAtoms": [item.model_dump(mode="python", exclude_none=False) for item in relation_atoms],
    }
    return CognitiveExactAtomManifestV1(
        entity_atoms=entity_atoms,
        event_atoms=event_atoms,
        relation_atoms=relation_atoms,
        fingerprint=canonical_sha256(payload),
    )


def evidence_lineage_manifest_v1(observation: CognitiveObservationV2) -> CognitiveEvidenceLineageManifestV1:
    evidence_keys = {
        canonical_json_bytes(ref.model_dump(mode="python", exclude_none=False))
        for root in observation.evidence_roots
        for ref in root.evidence_refs
    }
    source_refs = tuple(
        _ordered_refs(
            tuple(
                ref
                for ref in observation.extraction_manifest
                if canonical_json_bytes(ref.model_dump(mode="python", exclude_none=False))
                not in evidence_keys
            )
        )
    )
    entries = tuple(
        sorted(
            (
                CognitiveEvidenceLineageEntryV1(
                    evidence_ref=ref,
                    root_key=root.root_key,
                    actor_key=root.actor_key,
                    cluster_key=root.cluster_key,
                )
                for root in observation.evidence_roots
                for ref in root.evidence_refs
            ),
            key=lambda item: canonical_json_bytes(
                item.evidence_ref.model_dump(mode="python", exclude_none=False)
            ),
        )
    )
    atom_evidence_entries = tuple(
        sorted(
            (
                CognitiveAtomEvidenceEntryV1(
                    atom_id=atom.atom_id,
                    evidence_refs=tuple(_ordered_refs(atom.evidence_refs)),
                )
                for atom in (
                    *observation.semantic_entity_atoms,
                    *observation.semantic_event_atoms,
                    *observation.semantic_relation_atoms,
                )
            ),
            key=lambda item: item.atom_id,
        )
    )
    refs = tuple(_ordered_refs((*source_refs, *(item.evidence_ref for item in entries))))
    roots = tuple(sorted({item.root_key for item in entries}))
    actors = tuple(sorted({item.actor_key for item in entries}))
    clusters = tuple(sorted({item.cluster_key for item in entries}))
    return CognitiveEvidenceLineageManifestV1(
        source_refs=source_refs,
        entries=entries,
        atom_evidence_entries=atom_evidence_entries,
        observation_refs=refs,
        root_keys=roots,
        actor_keys=actors,
        cluster_keys=clusters,
        evidence_fingerprint=canonical_sha256(
            {
                "lineageEntries": [
                    item.model_dump(mode="python", exclude_none=False) for item in entries
                ],
                "atomEvidenceEntries": [
                    item.model_dump(mode="python", exclude_none=False)
                    for item in atom_evidence_entries
                ],
            }
        ),
        root_fingerprint=canonical_sha256(roots),
        actor_fingerprint=canonical_sha256(actors),
        cluster_fingerprint=canonical_sha256(clusters),
    )


def not_structured_manifest_v1() -> CognitiveStructuredSourceManifestV1:
    return CognitiveStructuredSourceManifestV1(
        fingerprint=canonical_sha256(
            {"contract": "cognitive_structured_source_manifest_v1", "state": "not_structured", "sourceRefs": []}
        )
    )


def cognitive_material_basis_id(value: CognitiveMaterialInputBasisV1) -> str:
    return "cognitive-material-basis:" + canonical_sha256(
        {
            "canonicalizationVersion": value.canonicalization_version,
            "identityVersion": value.identity_version,
            "observationFingerprint": value.observation_fingerprint,
            "resolutionOutputFingerprint": value.resolution_output_fingerprint,
            "scopeSeriesKey": value.scope_series_key,
            "asOf": value.as_of,
        }
    )


def cognitive_material_basis_payload_fingerprint(value: CognitiveMaterialInputBasisV1) -> str:
    payload = value.model_dump(mode="python", exclude_none=False)
    payload.pop("basis_payload_fingerprint", None)
    return canonical_sha256(payload)


def build_material_policy_input_v2(basis: CognitiveMaterialInputBasisV1) -> MaterialPolicyInputV2:
    basis_ref = CognitiveOwnerRefV1(
        authority=MATERIAL_BASIS_AUTHORITY,
        contract=MATERIAL_BASIS_CONTRACT_VERSION,
        object_id=basis.basis_id,
        version=basis.policy_version,
        fingerprint=basis.basis_payload_fingerprint,
        event_at=basis.as_of,
        known_at=basis.known_at,
    )
    values = {
        "basis_ref": basis_ref,
        "basis_fingerprint": basis.basis_payload_fingerprint,
        "resolution_terminal": basis.resolution_terminal,
        "subject_refs": basis.subject_refs,
        "observation_refs": basis.observation_refs,
        "lineage_kind": basis.lineage_kind,
        "material_atom_ids": basis.selected_atom_ids,
        "semantic_delta": basis.semantic_delta,
        "structured_change": basis.structured_change,
        "independent_actor_count": len(basis.lineage_manifest.actor_keys),
        "source_cluster_count": len(basis.lineage_manifest.cluster_keys),
        "as_of": basis.as_of,
    }
    return MaterialPolicyInputV2(
        **values,
        input_fingerprint=canonical_sha256(
            {
                "canonicalizationVersion": COGNITIVE_CANONICAL_JSON_VERSION,
                "policyVersion": MATERIAL_POLICY_V2_VERSION,
                "basisRef": basis_ref.model_dump(mode="python", exclude_none=False),
                "basisFingerprint": basis.basis_payload_fingerprint,
                "resolutionTerminal": basis.resolution_terminal,
                "subjectRefs": [
                    item.model_dump(mode="python", exclude_none=False)
                    for item in basis.subject_refs
                ],
                "observationRefs": [
                    item.model_dump(mode="python", exclude_none=False)
                    for item in basis.observation_refs
                ],
                "lineageKind": basis.lineage_kind,
                "materialAtomIds": values["material_atom_ids"],
                "semanticDelta": basis.semantic_delta,
                "structuredChange": basis.structured_change,
                "independentActorCount": values["independent_actor_count"],
                "sourceClusterCount": values["source_cluster_count"],
                "asOf": basis.as_of,
            }
        ),
    )


def build_cognitive_material_basis_v1(
    observation: CognitiveObservationV2,
    resolution: CognitiveSubjectResolutionV2,
    *,
    predecessor: CognitiveMaterialInputBasisV1 | None,
    observed_candidate_count: int,
    known_at: AwareDatetime,
) -> CognitiveMaterialInputBasisV1:
    if observation.observation_id != resolution.observation_id:
        raise ValueError("resolution observation id mismatch")
    if observation.deterministic_fingerprint() != resolution.observation_fingerprint:
        raise ValueError("resolution observation fingerprint mismatch")
    if observation.source != resolution.observation_ref or observation.known_at > resolution.as_of:
        raise ValueError("resolution is not bound to the causal observation")
    semantic = semantic_comparison_manifest_v1(observation)
    exact_atoms = exact_atom_manifest_v1(observation)
    lineage = evidence_lineage_manifest_v1(observation)
    selected_ids = selected_material_atom_ids(observation)
    lineage_fingerprint = canonical_sha256(
        lineage.model_dump(mode="python", exclude_none=False)
    )
    comparison_fingerprint = canonical_sha256(
        {
            "semantic": semantic.model_dump(mode="python", exclude_none=False),
            "lineage": lineage.model_dump(mode="python", exclude_none=False),
        }
    )
    predecessor_ref = None
    predecessor_comparison = None
    if predecessor is not None:
        predecessor_ref = CognitiveOwnerRefV1(
            authority=MATERIAL_BASIS_AUTHORITY,
            contract=MATERIAL_BASIS_CONTRACT_VERSION,
            object_id=predecessor.basis_id,
            version=predecessor.policy_version,
            fingerprint=predecessor.basis_payload_fingerprint,
            event_at=predecessor.as_of,
            known_at=predecessor.known_at,
        )
        predecessor_comparison = canonical_sha256(
            {
                "semantic": predecessor.semantic_manifest.model_dump(mode="python", exclude_none=False),
                "lineage": predecessor.lineage_manifest.model_dump(mode="python", exclude_none=False),
            }
        )
    predecessor_manifest = CognitiveMaterialPredecessorManifestV1(
        cutoff_as_of=resolution.as_of,
        observed_candidate_count=observed_candidate_count,
        selected_count=0 if predecessor is None else 1,
        truncated=observed_candidate_count == 2,
        predecessor_basis_ref=predecessor_ref,
        predecessor_comparison_fingerprint=predecessor_comparison,
    )
    lineage_kind, semantic_delta = _classify_lineage(
        observation,
        semantic,
        lineage,
        predecessor,
    )
    values = {
        "scope_series_key": resolution.scope_series_key,
        "observation_id": observation.observation_id,
        "observation_fingerprint": observation.deterministic_fingerprint(),
        "observation_refs": lineage.observation_refs,
        "resolution_terminal": resolution.terminal,
        "resolution_input_fingerprint": resolution.input_fingerprint,
        "resolution_output_fingerprint": resolution.output_fingerprint,
        "resolution_payload": resolution,
        "subject_refs": resolution.subject_refs,
        "required_entity_atom_ids": resolution.required_entity_atom_ids,
        "selected_atom_ids": selected_ids,
        "selected_atom_set_fingerprint": canonical_sha256(selected_ids),
        "exact_atom_manifest": exact_atoms,
        "semantic_manifest": semantic,
        "lineage_manifest": lineage,
        "comparison_fingerprint": comparison_fingerprint,
        "lineage_fingerprint": lineage_fingerprint,
        "structured_source_manifest": not_structured_manifest_v1(),
        "predecessor_manifest": predecessor_manifest,
        "lineage_kind": lineage_kind,
        "semantic_delta": semantic_delta,
        "as_of": resolution.as_of,
        "known_at": known_at,
    }
    provisional = CognitiveMaterialInputBasisV1.model_construct(
        **values,
        contract=MATERIAL_BASIS_CONTRACT_VERSION,
        identity_version=MATERIAL_BASIS_IDENTITY_VERSION,
        policy_version=MATERIAL_BASIS_POLICY_VERSION,
        canonicalization_version=COGNITIVE_CANONICAL_JSON_VERSION,
        structured_change="not_structured",
        basis_id="cognitive-material-basis:" + "0" * 64,
        basis_payload_fingerprint="0" * 64,
    )
    basis_id = cognitive_material_basis_id(provisional)
    with_id = provisional.model_copy(update={"basis_id": basis_id})
    return CognitiveMaterialInputBasisV1(
        **values,
        basis_id=basis_id,
        basis_payload_fingerprint=cognitive_material_basis_payload_fingerprint(with_id),
    )


def _classify_lineage(
    observation: CognitiveObservationV2,
    semantic: CognitiveSemanticComparisonManifestV1,
    lineage: CognitiveEvidenceLineageManifestV1,
    predecessor: CognitiveMaterialInputBasisV1 | None,
) -> tuple[str, bool]:
    if predecessor is None:
        return "first_original", True
    if observation.deterministic_fingerprint() == predecessor.observation_fingerprint:
        return "exact_replay", False
    same_semantics = (
        semantic.semantic_comparison_fingerprint
        == predecessor.semantic_manifest.semantic_comparison_fingerprint
    )
    same_root = lineage.root_fingerprint == predecessor.lineage_manifest.root_fingerprint
    same_cluster = lineage.cluster_fingerprint == predecessor.lineage_manifest.cluster_fingerprint
    if same_semantics:
        if same_root:
            return "evidence_only", False
        if same_cluster:
            return "crosspost", False
        return "evidence_only", False
    if same_cluster and not same_root:
        raise ValueError("copied source cannot introduce a semantic expansion")
    return "continuation_original", True


def semantic_atom_fingerprint(atom: MaterialSemanticAtomV1) -> str:
    return canonical_sha256(_semantic_payload(atom))


def _entity_semantics(atom: Any) -> CognitiveMaterialEntitySemanticV1:
    return CognitiveMaterialEntitySemanticV1(
        entity_kind=atom.entity_kind,
        entity_role=atom.entity_role,
        value=atom.value,
        normalized_value=atom.normalized_value,
        chain_ref=atom.chain_ref,
        asset_standard=atom.asset_standard,
    )


def _semantic_payload(atom: Any) -> dict[str, Any]:
    return atom.model_dump(mode="python", exclude_none=False)


def _ref_payload(ref: CognitiveOwnerRefV1) -> dict[str, Any]:
    return ref.model_dump(mode="python", exclude_none=False)


def _ordered_refs(refs: tuple[CognitiveOwnerRefV1, ...]) -> list[CognitiveOwnerRefV1]:
    keyed = {canonical_json_bytes(_ref_payload(ref)): ref for ref in refs}
    return [keyed[key] for key in sorted(keyed)]


__all__ = [
    "EVENT_ELIGIBILITY",
    "MATERIAL_BASIS_AUTHORITY",
    "MATERIAL_BASIS_CONTRACT_VERSION",
    "MATERIAL_BASIS_IDENTITY_VERSION",
    "MATERIAL_BASIS_POLICY_VERSION",
    "MATERIAL_COMPARISON_VERSION",
    "MATERIAL_LINEAGE_VERSION",
    "MATERIAL_POLICY_V2_VERSION",
    "RELATION_ELIGIBILITY",
    "CognitiveAtomEvidenceEntryV1",
    "CognitiveExactAtomManifestV1",
    "CognitiveEvidenceLineageEntryV1",
    "CognitiveEvidenceLineageManifestV1",
    "CognitiveMaterialEntitySemanticV1",
    "CognitiveMaterialEventSemanticV1",
    "CognitiveMaterialInputBasisV1",
    "CognitiveMaterialPredecessorManifestV1",
    "CognitiveSemanticComparisonManifestV1",
    "CognitiveMaterialRelationSemanticV1",
    "CognitiveStructuredSourceManifestV1",
    "MaterialPolicyInputV2",
    "build_material_policy_input_v2",
    "build_cognitive_material_basis_v1",
    "cognitive_material_basis_id",
    "cognitive_material_basis_payload_fingerprint",
    "evidence_lineage_manifest_v1",
    "not_structured_manifest_v1",
    "required_material_entity_ids",
    "selected_material_atom_ids",
    "semantic_comparison_manifest_v1",
    "semantic_atom_fingerprint",
]
