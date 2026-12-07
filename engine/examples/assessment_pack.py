"""Assemble two real assessment packs from synthetic, fixed input."""

from datetime import datetime

from agent_analysis.cognitive_assessment_contract import (
    AssessmentEvidenceItemV1,
    AssessmentRetrievalManifestV1,
    AssessmentSourceExcerptV1,
)
from agent_analysis.cognitive_assessment_pack import (
    ASSESSMENT_PACK_REQUIRED_LAYERS,
    AssembleAssessmentPackV1,
    assemble_assessment_pack,
)
from agent_analysis.cognitive_canonicalization import canonical_sha256
from agent_analysis.cognitive_observation_contract import (
    CognitiveOwnerRefV1,
    CognitiveSubjectRefV1,
)


def clock(time: str) -> datetime:
    return datetime.fromisoformat(f"2026-01-15T{time}:00+00:00")


def reference(authority, contract, key, event_time, known_time):
    version = "fixture-v1"
    return CognitiveOwnerRefV1(
        authority=authority,
        contract=contract,
        object_id=key,
        version=version,
        fingerprint=canonical_sha256({"object_id": key, "version": version}),
        event_at=clock(event_time),
        known_at=clock(known_time),
    )


scope = reference("fixture.cohort", "cohort_v1", "orbit-source-cohort", "09:05", "09:06")
post = reference("fixture.social", "post_v1", "orbit-announcement", "09:05", "09:06")
market = reference("fixture.market", "sample_v1", "orbit-volume", "09:25", "09:38")
subject = CognitiveSubjectRefV1(
    authority=scope.authority,
    subject_contract=scope.contract,
    subject_kind="source_cohort",
    subject_id=scope.object_id,
    subject_version=scope.version,
    identity_status="exact",
    exact_identity_refs=(scope,),
)


def pack_at(cutoff):
    market_refs = (market,) if market.known_at <= cutoff else ()
    selected = {"identity": (scope,), "market": market_refs}
    manifests = tuple(
        AssessmentRetrievalManifestV1(
            layer=layer,
            policy_version="fixture-v1",
            cutoff=cutoff,
            event_time_cutoff=cutoff,
            selected_refs=refs,
            cap=4,
            candidate_count=len(refs),
            truncated=False,
            missing_reasons=() if refs else ("no_fixture_evidence_available",),
        )
        for layer in sorted(ASSESSMENT_PACK_REQUIRED_LAYERS)
        for refs in (selected.get(layer, ()),)
    )
    market_facts = tuple(
        AssessmentEvidenceItemV1(
            item_id=ref.object_id,
            kind="deterministic_measurement",
            summary="Synthetic market volume at the 09:25 observation.",
            value=1200,
            unit="demo_units",
            source_refs=(ref,),
        )
        for ref in market_refs
    )
    return assemble_assessment_pack(AssembleAssessmentPackV1(
        scope_kind="source_cohort",
        as_of=cutoff,
        subject_refs=(subject,),
        trigger_refs=(post,),
        source_excerpts=(AssessmentSourceExcerptV1(
            source_ref=post, text="Orbit Labs announced a wallet integration.",
        ),),
        market_onchain_facts=market_facts,
        retrieval_manifests=manifests,
    ))


if __name__ == "__main__":
    for cutoff in (clock("09:30"), clock("09:40")):
        print(pack_at(cutoff).model_dump_json())
