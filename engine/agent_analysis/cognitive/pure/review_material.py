"""Lossless held model material; never an accepted assessment or memory fact."""

from __future__ import annotations

import hashlib
from typing import Literal

from pydantic import AwareDatetime, Field, JsonValue, model_validator

from agent_analysis.cognitive_canonicalization import canonical_sha256
from agent_analysis.cognitive_observation_contract import CognitiveContractModel, CognitiveSubjectRefV1


class CognitiveReviewRemarkV1(CognitiveContractModel):
    category: str
    code: str
    json_path: str
    message: str
    value: JsonValue = None
    reference: JsonValue = None


class CognitiveReviewMaterialV1(CognitiveContractModel):
    contract: Literal["cognitive_review_material_v1"] = "cognitive_review_material_v1"
    qualification_mode: Literal["remarks"] = "remarks"
    material_id: str = Field(pattern=r"^cognitive-review-material:[0-9a-f]{64}$")
    job_id: str = Field(pattern=r"^cognitive-assessment-job:[0-9a-f]{64}$")
    pack_id: str = Field(pattern=r"^assessment-pack:[0-9a-f]{64}$")
    pack_fingerprint: str = Field(pattern=r"^[0-9a-f]{64}$")
    scope_kind: Literal["subject", "window", "portfolio", "source_cohort"]
    subject_refs: tuple[CognitiveSubjectRefV1, ...] = Field(min_length=1, max_length=20)
    as_of: AwareDatetime
    original_text: str = Field(min_length=1)
    original_text_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    parsed_payload: JsonValue = None
    parse_error: str | None = None
    normalized_payload: JsonValue = None
    repaired_text: str | None = None
    remarks: tuple[CognitiveReviewRemarkV1, ...] = ()

    @model_validator(mode="after")
    def validate_original(self) -> CognitiveReviewMaterialV1:
        encoded = self.original_text.encode("utf-8")
        if len(encoded) > 1_048_576:
            raise ValueError("review material original exceeds visible message byte cap")
        if hashlib.sha256(encoded).hexdigest() != self.original_text_sha256:
            raise ValueError("review material original fingerprint diverges")
        expected = "cognitive-review-material:" + canonical_sha256(
            self.model_dump(mode="python", exclude={"material_id"}, exclude_none=False)
        )
        if self.material_id != expected:
            raise ValueError("review material identity diverges")
        return self


def build_cognitive_review_material(**payload: object) -> CognitiveReviewMaterialV1:
    provisional = CognitiveReviewMaterialV1.model_construct(
        material_id="cognitive-review-material:" + "0" * 64, **payload
    )
    body = provisional.model_dump(mode="python", exclude={"material_id"}, exclude_none=False)
    return CognitiveReviewMaterialV1(
        material_id="cognitive-review-material:" + canonical_sha256(body), **payload
    )


__all__ = ["CognitiveReviewMaterialV1", "CognitiveReviewRemarkV1", "build_cognitive_review_material"]
