"""Project deterministic attention from six synthetic inputs without DB or provider calls."""

from datetime import UTC, datetime, timedelta
import json

from agent_analysis.cognitive_attention_contract import (
    AttentionMeasurementContributionV1,
    AttentionTargetEntityBindingV1,
    AttentionTypedAtomProofV1,
    attention_subject_ref_fingerprint,
)
from agent_analysis.cognitive_attention_identity import build_attention_query_manifest
from agent_analysis.cognitive_attention_projection import project_attention_snapshot
from agent_analysis.cognitive_canonicalization import canonical_sha256
from agent_analysis.cognitive_observation_contract import CognitiveOwnerRefV1, CognitiveSubjectRefV1

AS_OF = datetime(2026, 8, 20, 12, tzinfo=UTC)
ENTITY_ID = "cognitive-entity-v2:" + canonical_sha256("synthetic-example-orchard")
METRICS = (
    "velocity_5m", "independent_velocity_5m", "independence_ratio_5m",
    "copy_ratio_5m", "baseline_velocity_90m", "acceleration_ratio",
)


def owner(authority: str, contract: str, object_id: str, version: str, *, event_at=AS_OF):
    return CognitiveOwnerRefV1(
        authority=authority, contract=contract, object_id=object_id, version=version,
        fingerprint=canonical_sha256({"synthetic_ref": object_id}),
        event_at=event_at, known_at=AS_OF,
    )


def contribution(subject, index, minutes_ago, actor, cluster, root, claim):
    event_at = AS_OF - timedelta(minutes=minutes_ago)
    binding = AttentionTargetEntityBindingV1(
        entity_atom_id=ENTITY_ID,
        entity_semantic_fingerprint=canonical_sha256("synthetic-example-orchard"),
        entity_role="primary_subject",
        resolution_output_fingerprint=canonical_sha256("synthetic-resolution"),
        subject_ref_fingerprint=attention_subject_ref_fingerprint(subject),
    )
    kind = "event" if claim is not None else "relation"
    endpoints = (ENTITY_ID,) if claim is not None else (
        ENTITY_ID, "cognitive-entity-v2:" + canonical_sha256("synthetic-related-project"),
    )
    proof = AttentionTypedAtomProofV1(
        atom_id=f"cognitive-{kind}-v2:{index:064x}", atom_kind=kind,
        semantic_fingerprint=canonical_sha256(claim or "synthetic-relation"),
        atom_endpoint_entity_atom_ids=endpoints,
        subject_participant_entity_atom_ids=(ENTITY_ID,),
    )
    values = {
        "contract": "attention_measurement_contribution_v1",
        "policy_version": "cognitive_attention_measurement_v1",
        "canonicalization_version": "cognitive_canonical_json_v1",
        "basis_ref": owner(
            "agent_graph.cognitive_material_input_basis", "cognitive_material_input_basis_v1",
            f"synthetic-basis-{index}", "cognitive_material_basis_policy_v1",
        ).model_dump(mode="python"),
        "decision_ref": owner(
            "agent_graph.cognitive_material_decision", "cognitive_material_decision_v1",
            f"synthetic-decision-{index}", "cognitive_material_policy_v2",
        ).model_dump(mode="python"),
        "target_entity_bindings": (binding.model_dump(mode="python"),),
        "target_binding_candidate_count": 1, "target_binding_selected_count": 1,
        "target_binding_cap": 4, "target_binding_limit_plus_one_applied": True,
        "target_binding_truncated": False,
        "selected_typed_atoms": (proof.model_dump(mode="python"),),
        "atom_candidate_count": 1, "atom_selected_count": 1,
        "atom_cap": 4, "atom_limit_plus_one_applied": True, "atom_truncated": False,
        "evidence_ref": owner(
            "public.polling_window_tweet", "polling_window_tweet_projection_v2",
            f"synthetic-evidence-{index}", "polling-projection-v2", event_at=event_at,
        ).model_dump(mode="python"),
        "root_key": f"synthetic-{root}", "actor_key": f"synthetic-{actor}",
        "cluster_key": f"synthetic-{cluster}", "event_at": event_at, "known_at": AS_OF,
    }
    return AttentionMeasurementContributionV1.model_validate({
        **values, "contribution_fingerprint": canonical_sha256(values),
    })


def main() -> None:
    subject_owner = owner(
        "public.research_object", "research_object_v1", "synthetic:example-orchard", "synthetic-v1",
    )
    subject = CognitiveSubjectRefV1(
        authority=subject_owner.authority, subject_contract=subject_owner.contract,
        subject_kind="project", subject_id=subject_owner.object_id,
        subject_version=subject_owner.version, identity_status="exact",
        exact_identity_refs=(subject_owner,),
    )
    scenario = (
        (1, 60, "actor-a", "cluster-a", "old", "old-claim"),
        (2, 7, "actor-a", "cluster-a", "root-a", "old-claim"),
        (3, 4, "actor-a", "cluster-a", "root-a", "old-claim"),
        (4, 3, "actor-b", "cluster-b", "root-b", "new-claim"),
        (5, 2, "actor-c", "cluster-b", "root-b", "new-claim"),
        (6, 1, "actor-d", "cluster-d", "root-d", None),
    )
    contributions = tuple(contribution(subject, *row) for row in scenario)
    current = build_attention_query_manifest(
        subject_ref=subject, range_kind="current_baseline", as_of=AS_OF,
        contributions=contributions, observed_candidate_count=len(contributions),
    )
    first_seen = build_attention_query_manifest(
        subject_ref=subject, range_kind="first_seen", as_of=AS_OF,
        contributions=(), observed_candidate_count=0,
    )
    snapshot = project_attention_snapshot(current, first_seen)
    print(json.dumps({
        "example": "synthetic_attention_only",
        "source_note": "All refs and typed atoms are synthetic schema-valid inputs, not stored owner rows.",
        "history_note": "Earlier history is known empty only within this controlled synthetic population.",
        "as_of": AS_OF.isoformat(),
        "current_range": [current.range_start.isoformat(), current.range_end.isoformat()],
        "first_seen_through": first_seen.range_end.isoformat(),
        "query_fingerprint": current.query_fingerprint,
        "selection_fingerprint": current.selection_fingerprint,
        "metric_count": len(snapshot.metrics),
        "metrics": {
            name: {key: snapshot.metrics[name].model_dump(mode="json")[key]
                   for key in ("value", "status", "unit", "formula_version", "missing_reasons")}
            for name in METRICS
        },
        "source_manifest": [ref.model_dump(mode="json") for ref in snapshot.source_manifest],
    }, indent=2))


if __name__ == "__main__":
    main()
