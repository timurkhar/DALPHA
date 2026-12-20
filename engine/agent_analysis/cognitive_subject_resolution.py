"""Provider-free subject resolution over explicit domain-owner lookup results.

This facade never searches for, creates, or persists identity.  It binds an
already validated observation to pointers returned by the existing identity
owners and keeps ambiguous/unresolved hints fail-visible.
"""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints, model_validator

from agent_analysis.cognitive_canonicalization import (
    COGNITIVE_CANONICAL_JSON_VERSION,
    canonical_json_bytes,
    canonical_sha256,
)
from agent_analysis.cognitive_observation_contract import (
    BoundedReason,
    CognitiveObservationV1,
    CognitiveObservationV2,
    CognitiveOwnerRefV1,
    CognitiveSemanticEntityAtomV2,
    CognitiveSubjectRefV1,
    owner_refs_from_subject,
)
from agent_analysis.multi_chain_intelligence import normalize_address_for_chain
from agent_analysis.token_identity_contract import canonical_token_chain_ref

SUBJECT_RESOLUTION_POLICY_VERSION = "cognitive_subject_resolution_v1"
SUBJECT_RESOLUTION_V2_POLICY_VERSION = "cognitive_subject_resolution_v2"
SUBJECT_SCOPE_SERIES_V2_VERSION = "cognitive_subject_scope_series_v2"
SUBJECT_SCOPE_SERIES_V3_VERSION = "cognitive_subject_scope_series_v3"
# Compatibility alias for callers that explicitly construct historical V2 payloads.
SUBJECT_SCOPE_SERIES_VERSION = SUBJECT_SCOPE_SERIES_V2_VERSION
RESOLVED_ASSET_ALIAS_AUTHORITY = "public.fact_entity_resolution"
RESOLVED_ASSET_ALIAS_CONTRACT = "canonical_entity_resolution_asset_alias_v1"

LookupKey = Annotated[str, StringConstraints(min_length=1, max_length=500)]
LookupBasis = Literal[
    "owner_exact",
    "owner_resolved",
    "hint_only",
]
LocatorKind = Literal[
    "exact_owner_ref",
    "exact_asset",
    "ticker_hint",
    "name_hint",
    "similarity_hint",
    "reputation_hint",
    "market_activity_hint",
]
LookupTerminal = Literal["resolved", "ambiguous", "unresolved", "not_found"]
ResolutionTerminal = Literal["resolved", "ambiguous", "unresolved", "rejected"]


class SubjectResolutionBoundaryError(ValueError):
    """Typed caller-boundary failure that cannot be encoded with causal refs."""

    def __init__(self, code: str) -> None:
        self.code = code
        super().__init__(code)


class ResolutionModel(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class SubjectLookupLocatorV1(ResolutionModel):
    """Observation-bound input locator; it cannot claim a resolution result."""

    contract: Literal["subject_lookup_locator_v1"] = "subject_lookup_locator_v1"
    locator_kind: LocatorKind
    lookup_key: LookupKey
    owner_ref: CognitiveOwnerRefV1 | None = None
    chain_ref: str | None = Field(default=None, min_length=1, max_length=120)
    asset_address: str | None = Field(default=None, min_length=1, max_length=160)

    @model_validator(mode="after")
    def validate_locator(self) -> SubjectLookupLocatorV1:
        if self.locator_kind == "exact_owner_ref":
            if self.owner_ref is None or self.chain_ref is not None or self.asset_address is not None:
                raise ValueError("exact_owner_ref locator requires only owner_ref")
            if self.lookup_key != self.owner_ref.object_id:
                raise ValueError("exact_owner_ref lookup_key must equal owner_ref.object_id")
            if not self.owner_ref.version:
                raise ValueError("exact_owner_ref locator requires owner version")
        elif self.locator_kind == "exact_asset":
            if self.owner_ref is not None or not (self.chain_ref and self.asset_address):
                raise ValueError("exact_asset locator requires only chain_ref and asset_address")
            if self.lookup_key != f"{self.chain_ref}:{self.asset_address}":
                raise ValueError("exact_asset lookup_key must be canonical chain_ref:asset_address")
        elif self.owner_ref is not None or self.chain_ref is not None or self.asset_address is not None:
            raise ValueError("hint locator cannot carry exact owner or asset identity")
        return self


class OwnerSubjectLookupV1(ResolutionModel):
    """One explicit result supplied by an existing identity owner/search facade."""

    contract: Literal["owner_subject_lookup_v1"] = "owner_subject_lookup_v1"
    locator: SubjectLookupLocatorV1
    basis: LookupBasis
    terminal: LookupTerminal
    subject_ref: CognitiveSubjectRefV1 | None = None
    owner_evidence_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=20)
    reasons: tuple[BoundedReason, ...] = Field(default=(), max_length=20)
    as_of: AwareDatetime

    @model_validator(mode="after")
    def validate_owner_result(self) -> OwnerSubjectLookupV1:
        is_exact_locator = self.locator.locator_kind in {"exact_owner_ref", "exact_asset"}
        if is_exact_locator and self.basis == "hint_only":
            raise ValueError("exact locator requires owner result basis")
        if not is_exact_locator and self.basis != "hint_only":
            raise ValueError("hint locator requires hint_only result basis")
        if self.terminal == "resolved":
            if self.subject_ref is None:
                raise ValueError("only an owner-backed lookup may resolve a subject")
            if self.locator.locator_kind not in {"exact_owner_ref", "exact_asset"}:
                raise ValueError("hint locator cannot select a resolved subject")
            if self.subject_ref.identity_status not in {"exact", "resolved"}:
                raise ValueError("resolved lookup requires an exact or resolved owner subject")
            if not self.subject_ref.subject_version:
                raise ValueError("resolved owner subject requires subject_version")
            if self.basis == "owner_exact" and self.subject_ref.identity_status != "exact":
                raise ValueError("owner_exact basis requires exact subject identity")
            if self.basis == "owner_resolved" and self.subject_ref.identity_status == "exact":
                raise ValueError("exact identity must use owner_exact basis")
            if self.locator.locator_kind == "exact_asset":
                if self.basis != "owner_exact" or self.subject_ref.identity_status != "exact":
                    raise ValueError("exact_asset locator may return only owner_exact identity")
                if (self.locator.chain_ref, self.locator.asset_address) != (
                    self.subject_ref.chain_ref,
                    self.subject_ref.asset_address,
                ):
                    raise ValueError("exact asset locator must match returned chain/address")
            if self.locator.locator_kind == "exact_owner_ref":
                owner_ref = self.locator.owner_ref
                if owner_ref is None or (
                    owner_ref.authority,
                    owner_ref.contract,
                    owner_ref.object_id,
                    owner_ref.version,
                ) != (
                    self.subject_ref.authority,
                    self.subject_ref.subject_contract,
                    self.subject_ref.subject_id,
                    self.subject_ref.subject_version,
                ):
                    raise ValueError("exact owner locator must match returned subject and version")
            if self.reasons:
                raise ValueError("resolved lookup cannot carry unresolved reasons")
            matching_owner_refs = (
                *self.owner_evidence_refs,
                *owner_refs_from_subject(self.subject_ref),
            )
            if not any(
                (ref.authority, ref.contract, ref.object_id, ref.version)
                == (
                    self.subject_ref.authority,
                    self.subject_ref.subject_contract,
                    self.subject_ref.subject_id,
                    self.subject_ref.subject_version,
                )
                for ref in matching_owner_refs
            ):
                raise ValueError("resolved lookup requires an exact matching owner ref")
        else:
            if self.subject_ref is not None:
                raise ValueError("non-resolved lookup cannot carry a selected subject")
            if not self.reasons:
                raise ValueError("non-resolved lookup requires a bounded reason")
        refs = (
            *((self.locator.owner_ref,) if self.locator.owner_ref else ()),
            *self.owner_evidence_refs,
            *(owner_refs_from_subject(self.subject_ref) if self.subject_ref else ()),
        )
        if any(ref.known_at > self.as_of for ref in refs):
            raise ValueError("owner lookup cannot use future-known refs")
        if any(not ref.version for ref in refs):
            raise ValueError("owner lookup refs require explicit versions")
        return self


class CognitiveSubjectResolutionV1(ResolutionModel):
    contract: Literal["cognitive_subject_resolution_v1"] = "cognitive_subject_resolution_v1"
    policy_version: Literal["cognitive_subject_resolution_v1"] = SUBJECT_RESOLUTION_POLICY_VERSION
    canonicalization_version: Literal["cognitive_canonical_json_v1"] = COGNITIVE_CANONICAL_JSON_VERSION
    observation_id: str = Field(min_length=1, max_length=240)
    observation_fingerprint: str = Field(min_length=64, max_length=64, pattern=r"^[0-9a-f]{64}$")
    observation_ref: CognitiveOwnerRefV1
    terminal: ResolutionTerminal
    subject_refs: tuple[CognitiveSubjectRefV1, ...] = Field(default=(), max_length=20)
    unresolved_lookup_keys: tuple[LookupKey, ...] = Field(default=(), max_length=100)
    evidence_root_refs: tuple[CognitiveOwnerRefV1, ...] = Field(min_length=1, max_length=100)
    evidence_root_fingerprint: str = Field(min_length=64, max_length=64, pattern=r"^[0-9a-f]{64}$")
    reasons: tuple[BoundedReason, ...] = Field(default=(), max_length=20)
    as_of: AwareDatetime
    input_fingerprint: str = Field(min_length=64, max_length=64, pattern=r"^[0-9a-f]{64}$")
    output_fingerprint: str = Field(min_length=64, max_length=64, pattern=r"^[0-9a-f]{64}$")

    @model_validator(mode="after")
    def validate_terminal_shape(self) -> CognitiveSubjectResolutionV1:
        if self.terminal == "resolved" and not self.subject_refs:
            raise ValueError("resolved terminal requires at least one owner subject")
        if any(
            subject.identity_status not in {"exact", "resolved"} or not subject.subject_version
            for subject in self.subject_refs
        ):
            raise ValueError("resolution output may carry only versioned owner-resolved subjects")
        if self.terminal != "resolved" and not self.reasons:
            raise ValueError("non-resolved terminal requires a bounded reason")
        if self.terminal == "resolved" and self.unresolved_lookup_keys:
            raise ValueError("resolved terminal cannot hide unresolved lookup keys")
        refs = (
            self.observation_ref,
            *self.evidence_root_refs,
            *(ref for subject in self.subject_refs for ref in owner_refs_from_subject(subject)),
        )
        if any(ref.known_at > self.as_of for ref in refs):
            raise ValueError("subject resolution cannot use future-known refs")
        if any(not ref.version for ref in refs):
            raise ValueError("subject resolution refs require explicit versions")
        if self.evidence_root_fingerprint != _refs_fingerprint(self.evidence_root_refs):
            raise ValueError("subject resolution evidence-root fingerprint mismatch")
        if self.output_fingerprint != _resolution_output_fingerprint(self):
            raise ValueError("subject resolution output fingerprint mismatch")
        return self


def resolve_observation_subjects(
    observation: CognitiveObservationV1,
    lookups: tuple[OwnerSubjectLookupV1, ...],
    *,
    as_of: AwareDatetime,
) -> CognitiveSubjectResolutionV1:
    """Bind an observation to existing owner pointers without guessing identity."""

    if observation.known_at > as_of:
        # Returning the observation ref here would itself violate the causal
        # DTO invariant.  The future runtime contains this typed item failure.
        raise SubjectResolutionBoundaryError("observation_known_after_as_of")
    if len(lookups) > 100:
        raise SubjectResolutionBoundaryError("owner_lookup_limit_exceeded")
    if len(
        canonical_json_bytes(
            {
                "observation": observation.model_dump(mode="python", exclude_none=False),
                "lookups": [item.model_dump(mode="python", exclude_none=False) for item in lookups],
                "asOf": as_of,
            }
        )
    ) > 256_000:
        raise SubjectResolutionBoundaryError("subject_resolution_input_too_large")
    ordered = tuple(sorted(lookups, key=_lookup_sort_key))
    keys = [item.locator.lookup_key for item in ordered]
    if len(set(keys)) != len(keys):
        return _resolution(
            observation,
            ordered,
            terminal="rejected",
            reasons=("duplicate_owner_lookup_key",),
            as_of=as_of,
        )
    expected_keys = {*observation.subject_hints, *(ref.object_id for ref in observation.entity_refs)}
    if any(key not in expected_keys for key in keys):
        return _resolution(
            observation,
            ordered,
            terminal="rejected",
            reasons=("owner_lookup_not_bound_to_observation",),
            as_of=as_of,
        )
    if any(
        item.locator.locator_kind == "exact_owner_ref"
        and item.locator.owner_ref not in observation.entity_refs
        for item in ordered
    ):
        return _resolution(
            observation,
            ordered,
            terminal="rejected",
            reasons=("exact_owner_locator_not_bound_to_observation",),
            as_of=as_of,
        )
    if any(item.as_of > as_of for item in ordered):
        return _resolution(
            observation,
            ordered,
            terminal="rejected",
            reasons=("owner_lookup_after_as_of",),
            as_of=as_of,
        )
    resolved = tuple(item.subject_ref for item in ordered if item.subject_ref is not None)
    if _has_identity_collision(resolved):
        return _resolution(
            observation,
            ordered,
            terminal="rejected",
            reasons=("impossible_owner_identity_collision",),
            as_of=as_of,
        )
    unresolved = tuple(
        sorted(
            {item.locator.lookup_key for item in ordered if item.terminal != "resolved"}
            | (expected_keys - set(keys))
        )
    )
    terminals = {item.terminal for item in ordered}
    if "ambiguous" in terminals:
        return _resolution(
            observation,
            ordered,
            terminal="ambiguous",
            subject_refs=resolved,
            unresolved_lookup_keys=unresolved,
            reasons=("owner_lookup_ambiguous",),
            as_of=as_of,
        )
    if unresolved or not resolved:
        return _resolution(
            observation,
            ordered,
            terminal="unresolved",
            subject_refs=resolved,
            unresolved_lookup_keys=unresolved or tuple(observation.subject_hints),
            reasons=("owner_lookup_unresolved",),
            as_of=as_of,
        )
    return _resolution(
        observation,
        ordered,
        terminal="resolved",
        subject_refs=resolved,
        as_of=as_of,
    )


def _resolution(
    observation: CognitiveObservationV1,
    lookups: tuple[OwnerSubjectLookupV1, ...],
    *,
    terminal: ResolutionTerminal,
    as_of: AwareDatetime,
    subject_refs: tuple[CognitiveSubjectRefV1, ...] = (),
    unresolved_lookup_keys: tuple[str, ...] = (),
    reasons: tuple[str, ...] = (),
) -> CognitiveSubjectResolutionV1:
    ordered_subjects = _ordered_unique_subjects(subject_refs)
    roots = _ordered_unique_refs((observation.source, *observation.extraction_manifest))
    fingerprint = canonical_sha256(
        {
            "canonicalizationVersion": COGNITIVE_CANONICAL_JSON_VERSION,
            "policyVersion": SUBJECT_RESOLUTION_POLICY_VERSION,
            "observationFingerprint": observation.deterministic_fingerprint(),
            "lookups": [item.model_dump(mode="python", exclude_none=False) for item in lookups],
            "asOf": as_of,
        }
    )
    values = {
        "observation_id": observation.observation_id,
        "observation_fingerprint": observation.deterministic_fingerprint(),
        "observation_ref": observation.source,
        "terminal": terminal,
        "subject_refs": ordered_subjects,
        "unresolved_lookup_keys": tuple(sorted(set(unresolved_lookup_keys))),
        "evidence_root_refs": roots,
        "evidence_root_fingerprint": _refs_fingerprint(roots),
        "reasons": reasons,
        "as_of": as_of,
        "input_fingerprint": fingerprint,
    }
    provisional = CognitiveSubjectResolutionV1.model_construct(
        **values,
        output_fingerprint="0" * 64,
    )
    return CognitiveSubjectResolutionV1(
        **values,
        output_fingerprint=_resolution_output_fingerprint(provisional),
    )


def _lookup_sort_key(item: OwnerSubjectLookupV1) -> bytes:
    return canonical_json_bytes(item.model_dump(mode="python", exclude_none=False))


def _ordered_unique_subjects(
    subjects: tuple[CognitiveSubjectRefV1, ...],
) -> tuple[CognitiveSubjectRefV1, ...]:
    keyed = {
        canonical_json_bytes(subject.model_dump(mode="python", exclude_none=False)): subject
        for subject in subjects
    }
    return tuple(keyed[key] for key in sorted(keyed))


def _ordered_unique_refs(refs: tuple[CognitiveOwnerRefV1, ...]) -> tuple[CognitiveOwnerRefV1, ...]:
    keyed = {canonical_json_bytes(ref.model_dump(mode="python", exclude_none=False)): ref for ref in refs}
    return tuple(keyed[key] for key in sorted(keyed))


def _has_identity_collision(subjects: tuple[CognitiveSubjectRefV1, ...]) -> bool:
    by_asset: dict[tuple[str, str], bytes] = {}
    by_owner: dict[tuple[str, str, str], bytes] = {}
    for subject in subjects:
        payload = canonical_json_bytes(subject.model_dump(mode="python", exclude_none=False))
        owner_key = (subject.authority, subject.subject_contract, subject.subject_id)
        prior_owner = by_owner.setdefault(owner_key, payload)
        if prior_owner != payload:
            return True
        if subject.subject_kind in {"asset", "token", "exact_asset"} and subject.chain_ref and subject.asset_address:
            # Address canonicalization belongs to the chain/domain owner.  In
            # particular, Solana addresses are case-sensitive here.
            asset_key = (subject.chain_ref, subject.asset_address)
            prior_asset = by_asset.setdefault(asset_key, payload)
            if prior_asset != payload:
                return True
    return False


def _refs_fingerprint(refs: tuple[CognitiveOwnerRefV1, ...]) -> str:
    return canonical_sha256(
        [ref.model_dump(mode="python", exclude_none=False) for ref in refs]
    )


def _resolution_output_fingerprint(resolution: CognitiveSubjectResolutionV1) -> str:
    return canonical_sha256(
        {
            "canonicalizationVersion": resolution.canonicalization_version,
            "policyVersion": resolution.policy_version,
            "inputFingerprint": resolution.input_fingerprint,
            "observationId": resolution.observation_id,
            "observationFingerprint": resolution.observation_fingerprint,
            "observationRef": resolution.observation_ref.model_dump(mode="python", exclude_none=False),
            "terminal": resolution.terminal,
            "subjectRefs": [
                subject.model_dump(mode="python", exclude_none=False)
                for subject in resolution.subject_refs
            ],
            "unresolvedLookupKeys": list(resolution.unresolved_lookup_keys),
            "evidenceRootRefs": [
                ref.model_dump(mode="python", exclude_none=False)
                for ref in resolution.evidence_root_refs
            ],
            "evidenceRootFingerprint": resolution.evidence_root_fingerprint,
            "reasons": list(resolution.reasons),
            "asOf": resolution.as_of,
        }
    )


EntityBindingTerminalV2 = Literal["exact", "resolved", "unresolved", "ambiguous", "invalid"]
ResolutionTerminalV2 = Literal["resolved", "unresolved", "ambiguous", "rejected"]
EntityAtomIdV2 = Annotated[
    str,
    StringConstraints(pattern=r"^cognitive-entity-v2:[0-9a-f]{64}$", max_length=160),
]


class CognitiveEntitySubjectBindingV2(ResolutionModel):
    contract: Literal["cognitive_entity_subject_binding_v2"] = "cognitive_entity_subject_binding_v2"
    entity_atom_id: EntityAtomIdV2
    entity_semantic_fingerprint: str = Field(pattern=r"^[0-9a-f]{64}$")
    entity_role: str = Field(min_length=1, max_length=120)
    required_for_material: bool
    terminal: EntityBindingTerminalV2
    subject_ref: CognitiveSubjectRefV1 | None = None
    owner_evidence_refs: tuple[CognitiveOwnerRefV1, ...] = Field(default=(), max_length=20)
    reasons: tuple[BoundedReason, ...] = Field(default=(), max_length=20)
    as_of: AwareDatetime

    @model_validator(mode="after")
    def validate_binding(self) -> CognitiveEntitySubjectBindingV2:
        if self.terminal == "exact":
            subject = self.subject_ref
            if subject is None or subject.identity_status != "exact":
                raise ValueError("exact V2 binding requires one exact subject")
            if (
                subject.authority != "public.research_object_identity_version"
                or subject.subject_contract != "research_object_identity_version_v1"
                or not subject.subject_version
                or not subject.chain_ref
                or not subject.asset_address
            ):
                raise ValueError("V2 exact asset binding requires the accepted identity-version owner")
            refs = (*self.owner_evidence_refs, *owner_refs_from_subject(subject))
            if not any(
                (ref.authority, ref.contract, ref.object_id, ref.version, ref.fingerprint)
                == (
                    subject.authority,
                    subject.subject_contract,
                    subject.subject_id,
                    subject.subject_version,
                    subject.exact_identity_refs[0].fingerprint,
                )
                for ref in refs
            ):
                raise ValueError("V2 exact binding lacks its byte-matching owner ref")
            if self.reasons:
                raise ValueError("exact V2 binding cannot carry unresolved reasons")
        elif self.terminal == "resolved":
            subject = self.subject_ref
            if subject is None or subject.identity_status != "resolved":
                raise ValueError("resolved V2 binding requires one resolved subject")
            if subject.subject_kind in {"asset", "token", "exact_asset"}:
                raise ValueError("resolved V2 binding cannot weaken exact asset identity")
            if not self.owner_evidence_refs or subject.relation_ref not in self.owner_evidence_refs:
                raise ValueError("resolved V2 binding requires its causal owner receipt")
            if self.reasons:
                raise ValueError("resolved V2 binding cannot carry unresolved reasons")
        else:
            if self.subject_ref is not None:
                raise ValueError("non-exact V2 binding cannot select a subject")
            if not self.reasons:
                raise ValueError("non-exact V2 binding requires a bounded reason")
        refs = (*self.owner_evidence_refs, *(owner_refs_from_subject(self.subject_ref) if self.subject_ref else ()))
        if any(not ref.version or ref.known_at > self.as_of for ref in refs):
            raise ValueError("V2 binding owner refs must be versioned and causal")
        return self


class CognitiveSubjectResolutionV2(ResolutionModel):
    contract: Literal["cognitive_subject_resolution_v2"] = "cognitive_subject_resolution_v2"
    policy_version: Literal["cognitive_subject_resolution_v2"] = SUBJECT_RESOLUTION_V2_POLICY_VERSION
    scope_series_version: Literal[
        "cognitive_subject_scope_series_v2",
        "cognitive_subject_scope_series_v3",
    ] = SUBJECT_SCOPE_SERIES_V2_VERSION
    canonicalization_version: Literal["cognitive_canonical_json_v1"] = COGNITIVE_CANONICAL_JSON_VERSION
    observation_id: str = Field(pattern=r"^cognitive-observation-v2:[0-9a-f]{64}$", max_length=160)
    observation_fingerprint: str = Field(pattern=r"^[0-9a-f]{64}$")
    observation_ref: CognitiveOwnerRefV1
    terminal: ResolutionTerminalV2
    entity_bindings: tuple[CognitiveEntitySubjectBindingV2, ...] = Field(min_length=1, max_length=80)
    subject_refs: tuple[CognitiveSubjectRefV1, ...] = Field(default=(), max_length=20)
    required_entity_atom_ids: tuple[EntityAtomIdV2, ...] = Field(default=(), max_length=80)
    unresolved_entity_atom_ids: tuple[EntityAtomIdV2, ...] = Field(default=(), max_length=80)
    source_authorization_fingerprint: str = Field(pattern=r"^[0-9a-f]{64}$")
    scope_series_key: str = Field(pattern=r"^cognitive-material-series:[0-9a-f]{64}$", max_length=160)
    reasons: tuple[BoundedReason, ...] = Field(default=(), max_length=20)
    as_of: AwareDatetime
    input_fingerprint: str = Field(pattern=r"^[0-9a-f]{64}$")
    output_fingerprint: str = Field(pattern=r"^[0-9a-f]{64}$")

    @model_validator(mode="after")
    def validate_resolution(self) -> CognitiveSubjectResolutionV2:
        binding_ids = [item.entity_atom_id for item in self.entity_bindings]
        if binding_ids != sorted(binding_ids) or len(binding_ids) != len(set(binding_ids)):
            raise ValueError("V2 resolution bindings must be unique and canonically ordered")
        required = set(self.required_entity_atom_ids)
        if not required.issubset(binding_ids):
            raise ValueError("V2 resolution required participants must be complete")
        if any(item.required_for_material != (item.entity_atom_id in required) for item in self.entity_bindings):
            raise ValueError("V2 binding required flag does not match required participant manifest")
        unresolved = tuple(
            item.entity_atom_id
            for item in self.entity_bindings
            if item.required_for_material and item.terminal not in {"exact", "resolved"}
        )
        if self.unresolved_entity_atom_ids != unresolved:
            raise ValueError("V2 resolution unresolved participant manifest mismatch")
        exact_subjects = _ordered_unique_subjects(
            tuple(item.subject_ref for item in self.entity_bindings if item.subject_ref is not None)
        )
        if self.subject_refs != exact_subjects:
            raise ValueError("V2 resolution subject manifest mismatch")
        required_terminals = {
            item.terminal for item in self.entity_bindings if item.required_for_material
        }
        expected_terminal: ResolutionTerminalV2
        if "invalid" in required_terminals or _has_identity_collision(self.subject_refs):
            expected_terminal = "rejected"
        elif "ambiguous" in required_terminals:
            expected_terminal = "ambiguous"
        elif "unresolved" in required_terminals:
            expected_terminal = "unresolved"
        else:
            expected_terminal = "resolved"
        if self.terminal != expected_terminal:
            raise ValueError("V2 resolution terminal does not match required participants")
        if self.terminal != "resolved" and not self.reasons:
            raise ValueError("non-resolved V2 resolution requires reasons")
        if any(ref.known_at > self.as_of for ref in owner_refs_from_subjects_v2(self.subject_refs)):
            raise ValueError("V2 resolution cannot use future-known subjects")
        if self.scope_series_key != cognitive_subject_scope_series_key_v2(
            self.entity_bindings,
            observation_fingerprint=self.observation_fingerprint,
            scope_series_version=self.scope_series_version,
        ):
            raise ValueError("V2 scope series key mismatch")
        if self.output_fingerprint != cognitive_subject_resolution_v2_output_fingerprint(self):
            raise ValueError("V2 resolution output fingerprint mismatch")
        return self


def cognitive_entity_semantic_fingerprint_v2(atom: CognitiveSemanticEntityAtomV2) -> str:
    return canonical_sha256(
        {
            "entityKind": atom.entity_kind,
            "entityRole": atom.entity_role,
            "value": atom.value,
            "normalizedValue": atom.normalized_value,
            "chainRef": atom.chain_ref,
            "assetStandard": atom.asset_standard,
        }
    )


def cognitive_subject_scope_series_key_v2(
    bindings: tuple[CognitiveEntitySubjectBindingV2, ...],
    *,
    observation_fingerprint: str,
    scope_series_version: Literal[
        "cognitive_subject_scope_series_v2",
        "cognitive_subject_scope_series_v3",
    ] = SUBJECT_SCOPE_SERIES_V2_VERSION,
) -> str:
    components: list[dict[str, object]] = []
    for binding in bindings:
        if not binding.required_for_material:
            continue
        if binding.subject_ref is not None:
            subject = binding.subject_ref
            component: dict[str, object] = {
                "kind": "exact_owner" if subject.identity_status == "exact" else "resolved_owner",
                "authority": subject.authority,
                "contract": subject.subject_contract,
                "objectId": subject.subject_id,
            }
            if scope_series_version == SUBJECT_SCOPE_SERIES_V3_VERSION and _stable_resolved_owner(subject):
                component["subjectKind"] = subject.subject_kind
            else:
                component["version"] = subject.subject_version
            components.append(component)
        else:
            components.append(
                {
                    "kind": binding.terminal,
                    "entitySemanticFingerprint": binding.entity_semantic_fingerprint,
                }
            )
    components = list(
        {
            canonical_json_bytes(component): component
            for component in components
        }.values()
    )
    components.sort(key=canonical_json_bytes)
    payload: dict[str, object] = {
        "scopeSeriesVersion": scope_series_version,
        "components": components,
    }
    if not components:
        payload["emptyMaterialObservationFingerprint"] = observation_fingerprint
    return "cognitive-material-series:" + canonical_sha256(payload)


def _stable_resolved_owner(subject: CognitiveSubjectRefV1) -> bool:
    return (
        subject.identity_status == "resolved"
        and subject.authority == "public.research_object"
        and subject.subject_contract == "research_object_v1"
        and subject.subject_kind in {"account", "project", "chain", "narrative"}
    )


def resolve_observation_subjects_v2(
    observation: CognitiveObservationV2,
    bindings: tuple[CognitiveEntitySubjectBindingV2, ...],
    *,
    required_entity_atom_ids: tuple[str, ...],
    source_authorization_fingerprint: str,
    as_of: AwareDatetime,
) -> CognitiveSubjectResolutionV2:
    if observation.known_at > as_of:
        raise SubjectResolutionBoundaryError("observation_known_after_as_of")
    by_id = {item.atom_id: item for item in observation.semantic_entity_atoms}
    if len(by_id) != len(observation.semantic_entity_atoms):
        raise SubjectResolutionBoundaryError("duplicate_observation_entity")
    ordered = tuple(sorted(bindings, key=lambda item: item.entity_atom_id))
    if {item.entity_atom_id for item in ordered} != set(by_id):
        raise SubjectResolutionBoundaryError("entity_binding_coverage_mismatch")
    required = tuple(sorted(set(required_entity_atom_ids)))
    if not set(required).issubset(by_id):
        raise SubjectResolutionBoundaryError("required_entity_manifest_invalid")
    normalized: list[CognitiveEntitySubjectBindingV2] = []
    for item in ordered:
        atom = by_id[item.entity_atom_id]
        if (
            item.entity_semantic_fingerprint != cognitive_entity_semantic_fingerprint_v2(atom)
            or item.entity_role != atom.entity_role
            or item.as_of != as_of
        ):
            raise SubjectResolutionBoundaryError("entity_binding_payload_mismatch")
        if item.terminal == "exact" and (
            item.subject_ref is None
            or not _exact_binding_matches_observation_entity(item, atom)
        ):
            raise SubjectResolutionBoundaryError("exact_binding_source_identity_mismatch")
        normalized.append(item.model_copy(update={"required_for_material": item.entity_atom_id in required}))
    ordered = tuple(normalized)
    required_terminals = {item.terminal for item in ordered if item.required_for_material}
    if "invalid" in required_terminals:
        terminal: ResolutionTerminalV2 = "rejected"
        reasons = ("invalid_required_owner_binding",)
    elif "ambiguous" in required_terminals:
        terminal = "ambiguous"
        reasons = ("required_owner_binding_ambiguous",)
    elif "unresolved" in required_terminals:
        terminal = "unresolved"
        reasons = ("required_owner_binding_unresolved",)
    else:
        terminal = "resolved"
        reasons = ()
    subjects = _ordered_unique_subjects(tuple(item.subject_ref for item in ordered if item.subject_ref))
    scope_series_version = (
        SUBJECT_SCOPE_SERIES_V3_VERSION
        if any(
            item.required_for_material
            and item.subject_ref is not None
            and _stable_resolved_owner(item.subject_ref)
            for item in ordered
        )
        else SUBJECT_SCOPE_SERIES_V2_VERSION
    )
    input_fingerprint = canonical_sha256(
        {
            "canonicalizationVersion": COGNITIVE_CANONICAL_JSON_VERSION,
            "policyVersion": SUBJECT_RESOLUTION_V2_POLICY_VERSION,
            "observationFingerprint": observation.deterministic_fingerprint(),
            "observationRef": observation.source.model_dump(mode="python", exclude_none=False),
            "bindings": [item.model_dump(mode="python", exclude_none=False) for item in ordered],
            "requiredEntityAtomIds": list(required),
            "sourceAuthorizationFingerprint": source_authorization_fingerprint,
            "asOf": as_of,
        }
    )
    values = {
        "observation_id": observation.observation_id,
        "observation_fingerprint": observation.deterministic_fingerprint(),
        "observation_ref": observation.source,
        "terminal": terminal,
        "entity_bindings": ordered,
        "subject_refs": subjects,
        "required_entity_atom_ids": required,
        "unresolved_entity_atom_ids": tuple(
            item.entity_atom_id
            for item in ordered
            if item.required_for_material and item.terminal not in {"exact", "resolved"}
        ),
        "source_authorization_fingerprint": source_authorization_fingerprint,
        "scope_series_version": scope_series_version,
        "scope_series_key": cognitive_subject_scope_series_key_v2(
            ordered,
            observation_fingerprint=observation.deterministic_fingerprint(),
            scope_series_version=scope_series_version,
        ),
        "reasons": reasons,
        "as_of": as_of,
        "input_fingerprint": input_fingerprint,
    }
    provisional = CognitiveSubjectResolutionV2.model_construct(**values, output_fingerprint="0" * 64)
    return CognitiveSubjectResolutionV2(
        **values,
        output_fingerprint=cognitive_subject_resolution_v2_output_fingerprint(provisional),
    )


def _exact_binding_matches_source_asset(
    subject: CognitiveSubjectRefV1,
    atom: CognitiveSemanticEntityAtomV2,
) -> bool:
    """Compare semantic aliases with the canonical exact-owner identity."""

    try:
        subject_chain = canonical_token_chain_ref(subject.chain_ref)
        atom_chain = canonical_token_chain_ref(atom.chain_ref)
        if not subject_chain or subject_chain != atom_chain:
            return False
        subject_address = normalize_address_for_chain(
            subject_chain, str(subject.asset_address)
        )
        atom_address = normalize_address_for_chain(
            atom_chain, str(atom.normalized_value or atom.value)
        )
        return subject_address == atom_address
    except (AttributeError, TypeError, ValueError):
        return False


def cognitive_resolved_asset_alias_owner_ref_v1(
    atom: CognitiveSemanticEntityAtomV2,
    subject: CognitiveSubjectRefV1,
    *,
    resolver_version: str,
    resolved_at: AwareDatetime,
) -> CognitiveOwnerRefV1:
    """Bind one resolver-owned semantic ticker alias to an exact asset owner."""

    payload = {
        "contract": RESOLVED_ASSET_ALIAS_CONTRACT,
        "extractionRef": atom.source_ref.model_dump(mode="python", exclude_none=False),
        "entityAtomId": atom.atom_id,
        "entityIndex": atom.entity_index,
        "entitySemanticFingerprint": cognitive_entity_semantic_fingerprint_v2(atom),
        "researchObjectId": subject.subject_id,
        "identityVersion": subject.subject_version,
        "resolverVersion": resolver_version,
        "resolvedAt": resolved_at,
    }
    return CognitiveOwnerRefV1(
        authority=RESOLVED_ASSET_ALIAS_AUTHORITY,
        contract=RESOLVED_ASSET_ALIAS_CONTRACT,
        object_id=f"{atom.source_ref.object_id}:{atom.entity_index}",
        version=resolver_version,
        fingerprint=canonical_sha256(payload),
        event_at=None,
        known_at=resolved_at,
    )


def _exact_binding_matches_observation_entity(
    binding: CognitiveEntitySubjectBindingV2,
    atom: CognitiveSemanticEntityAtomV2,
) -> bool:
    subject = binding.subject_ref
    if subject is None:
        return False
    if atom.entity_kind in {"mint", "asset", "wallet", "chain_account", "evm_address"}:
        if atom.chain_ref in {None, "unknown", "eip155:unknown"}:
            refs = tuple(ref for ref in binding.owner_evidence_refs
                         if ref.contract == "cognitive_late_asset_identity_binding_v1")
            if len(refs) != 1:
                return False
            try:
                expected = cognitive_late_asset_identity_owner_ref_v1(atom, subject)
            except (TypeError, ValueError):
                return False
            return canonical_json_bytes(refs[0].model_dump(mode="python")) == canonical_json_bytes(
                expected.model_dump(mode="python")
            )
        return _exact_binding_matches_source_asset(subject, atom)
    if atom.entity_kind != "ticker" or atom.entity_role != "primary_subject":
        return False
    try:
        subject_chain = canonical_token_chain_ref(subject.chain_ref)
        atom_chain = canonical_token_chain_ref(atom.chain_ref)
    except (AttributeError, TypeError, ValueError):
        return False
    if not subject_chain or atom_chain != subject_chain:
        return False
    alias_refs = tuple(
        ref
        for ref in binding.owner_evidence_refs
        if (ref.authority, ref.contract)
        == (RESOLVED_ASSET_ALIAS_AUTHORITY, RESOLVED_ASSET_ALIAS_CONTRACT)
    )
    if len(alias_refs) != 1:
        return False
    alias_ref = alias_refs[0]
    if alias_ref.event_at is not None or alias_ref.known_at > binding.as_of:
        return False
    expected = cognitive_resolved_asset_alias_owner_ref_v1(
        atom,
        subject,
        resolver_version=str(alias_ref.version or ""),
        resolved_at=alias_ref.known_at,
    )
    return canonical_json_bytes(
        alias_ref.model_dump(mode="python", exclude_none=False)
    ) == canonical_json_bytes(expected.model_dump(mode="python", exclude_none=False))


def cognitive_late_asset_identity_owner_ref_v1(
    atom: CognitiveSemanticEntityAtomV2, subject: CognitiveSubjectRefV1,
) -> CognitiveOwnerRefV1:
    """Derived receipt binding source uncertainty to a later exact domain owner.

    The repository must prove there is exactly one causal identity candidate.
    This receipt does not alter source semantics or claim the source named a chain.
    """
    if (
        atom.entity_kind not in {"mint", "asset", "wallet", "chain_account", "evm_address"}
        or (
            atom.entity_kind in {"wallet", "chain_account", "evm_address"}
            and atom.entity_role != "contract_identity"
        )
        or atom.chain_ref not in {None, "unknown", "eip155:unknown"}
        or not str(subject.chain_ref).startswith("eip155:")
        or str(atom.normalized_value or atom.value).lower() != str(subject.asset_address).lower()
        or not subject.exact_identity_refs
    ):
        raise ValueError("late_asset_identity_mismatch")
    identity_ref = subject.exact_identity_refs[0]
    return CognitiveOwnerRefV1(
        authority="public.research_object_identity_version",
        contract="cognitive_late_asset_identity_binding_v1",
        object_id=f"{atom.source_ref.object_id}:{atom.entity_index}:{subject.subject_id}",
        version=subject.subject_version,
        fingerprint=canonical_sha256({
            "entity": cognitive_entity_semantic_fingerprint_v2(atom),
            "source": atom.source_ref.model_dump(mode="python"),
            "identity": identity_ref.model_dump(mode="python"),
        }),
        event_at=None,
        known_at=max(atom.source_ref.known_at, identity_ref.known_at),
    )


def cognitive_subject_resolution_v2_output_fingerprint(
    resolution: CognitiveSubjectResolutionV2,
) -> str:
    payload = resolution.model_dump(mode="python", exclude_none=False)
    payload.pop("output_fingerprint", None)
    return canonical_sha256(payload)


def owner_refs_from_subjects_v2(
    subjects: tuple[CognitiveSubjectRefV1, ...],
) -> tuple[CognitiveOwnerRefV1, ...]:
    return tuple(ref for subject in subjects for ref in owner_refs_from_subject(subject))


__all__ = [
    "CognitiveEntitySubjectBindingV2",
    "CognitiveSubjectResolutionV1",
    "CognitiveSubjectResolutionV2",
    "OwnerSubjectLookupV1",
    "SUBJECT_RESOLUTION_POLICY_VERSION",
    "SUBJECT_RESOLUTION_V2_POLICY_VERSION",
    "SUBJECT_SCOPE_SERIES_V2_VERSION",
    "SUBJECT_SCOPE_SERIES_V3_VERSION",
    "SUBJECT_SCOPE_SERIES_VERSION",
    "SubjectResolutionBoundaryError",
    "SubjectLookupLocatorV1",
    "cognitive_entity_semantic_fingerprint_v2",
    "cognitive_resolved_asset_alias_owner_ref_v1",
    "cognitive_subject_scope_series_key_v2",
    "resolve_observation_subjects",
    "resolve_observation_subjects_v2",
]
