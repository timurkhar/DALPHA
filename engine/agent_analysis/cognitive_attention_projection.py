"""Pure bounded formulas for ``AttentionSnapshotV1``.

The projector consumes only the authenticated Phase 5A query manifests.  It
does not read mutable state, resolve identity, schedule work, call a provider,
or persist the result.  Missing or truncated causal coverage remains visible
on each metric envelope.
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import datetime, timedelta
from typing import Literal

from agent_analysis.cognitive_attention_contract import (
    ATTENTION_CURRENT_CAP,
    ATTENTION_MEASUREMENT_POLICY_VERSION,
    AttentionMeasurementContributionV1,
    AttentionMeasurementScopeV1,
    AttentionQueryManifestV1,
    AttentionSnapshotV1,
    MetricEnvelopeV1,
)
from agent_analysis.cognitive_canonicalization import canonical_json_bytes
from agent_analysis.cognitive_observation_contract import CognitiveOwnerRefV1

ATTENTION_FORMULA_VERSION = "cognitive_attention_formula_v1"
_WINDOWS: tuple[int, ...] = (5, 15, 30)
_BASELINE_MINUTES = 90
_SMOOTHING_PER_MINUTE = 1 / 120
# A genuine ratio (nonzero baseline) is still bounded so a single extreme
# reading cannot dominate downstream ranking; this never fires for a zero
# baseline, which is reported as absent instead (see acceleration_ratio below).
_ACCELERATION_RATIO_CAP = 25.0


class CognitiveAttentionProjectionError(ValueError):
    """A deterministic manifest mismatch at the pure formula boundary."""

    def __init__(self, code: str) -> None:
        self.code = code
        super().__init__(code)


def _ref_key(ref: CognitiveOwnerRefV1) -> bytes:
    return canonical_json_bytes(ref.model_dump(mode="python", exclude_none=False))


def _ordered_refs(
    population: Iterable[AttentionMeasurementContributionV1],
    selected: Iterable[AttentionMeasurementContributionV1],
) -> tuple[CognitiveOwnerRefV1, ...]:
    selected_keys = {_ref_key(item.evidence_ref) for item in selected}
    return tuple(item.evidence_ref for item in population if _ref_key(item.evidence_ref) in selected_keys)


def _window(
    contributions: tuple[AttentionMeasurementContributionV1, ...],
    *,
    start: datetime,
    end: datetime,
) -> tuple[AttentionMeasurementContributionV1, ...]:
    return tuple(item for item in contributions if start < item.event_at <= end)


def _coverage_reasons(*manifests: AttentionQueryManifestV1) -> tuple[str, ...]:
    reasons: set[str] = set()
    for manifest in manifests:
        reasons.update(manifest.missing_reasons)
        if manifest.truncated:
            reasons.add(f"{manifest.range_kind}_truncated")
        if manifest.status == "partial":
            reasons.add(f"{manifest.range_kind}_partial")
        elif manifest.status == "missing":
            reasons.add(f"{manifest.range_kind}_missing")
    return tuple(sorted(reasons))


def _metric(
    *,
    value: float | int | None,
    unit: str,
    window: str,
    numerator: float | int | None,
    denominator: float | int | None,
    contributions: tuple[AttentionMeasurementContributionV1, ...],
    evidence_population: tuple[AttentionMeasurementContributionV1, ...],
    available_count: int,
    coverage_reasons: tuple[str, ...] = (),
    missing_reason: str | None = None,
    formula: str,
    known_empty_at: datetime,
) -> MetricEnvelopeV1:
    refs = _ordered_refs(evidence_population, contributions)
    if missing_reason is not None:
        reasons = tuple(sorted({*coverage_reasons, missing_reason}))
        return MetricEnvelopeV1(
            status="missing",
            value=None,
            unit=unit,
            window=window,
            numerator=numerator,
            denominator=denominator,
            event_time_through=max((item.event_at for item in contributions), default=None),
            known_at=None,
            evidence_refs=refs,
            selected_count=len(refs),
            available_count=max(available_count, len(refs)),
            truncated=any("truncated" in reason for reason in reasons),
            missing_reasons=reasons,
            formula_version=f"{ATTENTION_FORMULA_VERSION}:{formula}",
        )
    status: Literal["complete", "partial"] = "partial" if coverage_reasons else "complete"
    return MetricEnvelopeV1(
        status=status,
        value=value,
        unit=unit,
        window=window,
        numerator=numerator,
        denominator=denominator,
        event_time_through=max((item.event_at for item in contributions), default=None),
        known_at=max((item.known_at for item in contributions), default=known_empty_at),
        evidence_refs=refs,
        selected_count=len(refs),
        available_count=max(available_count, len(refs)),
        truncated=any("truncated" in reason for reason in coverage_reasons),
        missing_reasons=coverage_reasons,
        formula_version=f"{ATTENTION_FORMULA_VERSION}:{formula}",
    )


def _missing_metric(
    *,
    unit: str,
    window: str,
    reason: str,
    coverage_reasons: tuple[str, ...],
    formula: str,
) -> MetricEnvelopeV1:
    return _metric(
        value=None,
        unit=unit,
        window=window,
        numerator=None,
        denominator=None,
        contributions=(),
        evidence_population=(),
        available_count=0,
        coverage_reasons=coverage_reasons,
        missing_reason=reason,
        formula=formula,
        known_empty_at=datetime.min.replace(tzinfo=None),
    )


def _validate_manifests(
    current: AttentionQueryManifestV1,
    first_seen: AttentionQueryManifestV1,
) -> None:
    if current.range_kind != "current_baseline" or first_seen.range_kind != "first_seen":
        raise CognitiveAttentionProjectionError("attention_manifest_kind_mismatch")
    if current.subject_ref != first_seen.subject_ref or current.as_of != first_seen.as_of:
        raise CognitiveAttentionProjectionError("attention_manifest_identity_mismatch")
    if current.policy_version != ATTENTION_MEASUREMENT_POLICY_VERSION:
        raise CognitiveAttentionProjectionError("attention_policy_version_mismatch")


def project_attention_snapshot(
    current_baseline_manifest: AttentionQueryManifestV1,
    first_seen_manifest: AttentionQueryManifestV1,
) -> AttentionSnapshotV1:
    """Project the complete V1 formula set from two frozen causal manifests."""

    _validate_manifests(current_baseline_manifest, first_seen_manifest)
    current = current_baseline_manifest.contributions
    first_seen = first_seen_manifest.contributions
    as_of = current_baseline_manifest.as_of
    current_reasons = _coverage_reasons(current_baseline_manifest)

    scope = AttentionMeasurementScopeV1(
        subject_ref=current_baseline_manifest.subject_ref,
        as_of=as_of,
        window_start=as_of - timedelta(minutes=30),
        window_end=as_of,
        baseline_start=as_of - timedelta(minutes=120),
        baseline_end=as_of - timedelta(minutes=30),
        selection_policy_version=ATTENTION_MEASUREMENT_POLICY_VERSION,
        candidate_count=current_baseline_manifest.candidate_count,
        selected_refs=current_baseline_manifest.evidence_refs,
        selected_count=current_baseline_manifest.selected_count,
        cap=ATTENTION_CURRENT_CAP,
        truncated=current_baseline_manifest.truncated,
        missing_reasons=current_baseline_manifest.missing_reasons,
        event_time_through=max((item.event_at for item in current), default=None),
        known_at_through=max((item.known_at for item in current), default=None),
    )

    metrics: dict[str, MetricEnvelopeV1] = {}
    if current_baseline_manifest.status == "missing":
        for minutes in _WINDOWS:
            for name, unit in (
                ("velocity", "observations/minute"),
                ("independent_velocity", "independence_groups/minute"),
                ("new_actor_velocity", "actors/minute"),
                ("actor_overlap", "ratio"),
                ("copy_ratio", "ratio"),
                ("independence_ratio", "ratio"),
                ("novel_claim_ratio", "ratio"),
            ):
                metrics[f"{name}_{minutes}m"] = _missing_metric(
                    unit=unit,
                    window=f"{minutes}m",
                    reason="current_attention_population_unavailable",
                    coverage_reasons=current_reasons,
                    formula=name,
                )
        metrics["baseline_velocity_90m"] = _missing_metric(
            unit="observations/minute",
            window="90m_baseline",
            reason="current_attention_population_unavailable",
            coverage_reasons=current_reasons,
            formula="velocity",
        )
        metrics["acceleration_ratio"] = _missing_metric(
            unit="ratio",
            window="5m_vs_90m_baseline",
            reason="current_attention_population_unavailable",
            coverage_reasons=current_reasons,
            formula="acceleration_ratio",
        )
        return AttentionSnapshotV1(
            subject_ref=current_baseline_manifest.subject_ref,
            as_of=as_of,
            measurement_scope=scope,
            source_manifest=current_baseline_manifest.evidence_refs,
            metrics=metrics,
        )

    baseline = _window(
        current,
        start=as_of - timedelta(minutes=120),
        end=as_of - timedelta(minutes=30),
    )
    baseline_velocity = len(baseline) / _BASELINE_MINUTES
    metrics["baseline_velocity_90m"] = _metric(
        value=baseline_velocity,
        unit="observations/minute",
        window="90m_baseline",
        numerator=len(baseline),
        denominator=_BASELINE_MINUTES,
        contributions=baseline,
        evidence_population=current,
        available_count=len(baseline),
        coverage_reasons=current_reasons,
        formula="velocity",
        known_empty_at=as_of,
    )

    all_history = (*first_seen, *current)
    history_reasons = _coverage_reasons(current_baseline_manifest, first_seen_manifest)
    for minutes in _WINDOWS:
        start = as_of - timedelta(minutes=minutes)
        selected = _window(current, start=start, end=as_of)
        refs_count = len(selected)
        actors = {item.actor_key for item in selected}
        clusters = {item.cluster_key for item in selected}
        metrics[f"velocity_{minutes}m"] = _metric(
            value=refs_count / minutes,
            unit="observations/minute",
            window=f"{minutes}m",
            numerator=refs_count,
            denominator=minutes,
            contributions=selected,
            evidence_population=current,
            available_count=refs_count,
            coverage_reasons=current_reasons,
            formula="velocity",
            known_empty_at=as_of,
        )
        metrics[f"independent_velocity_{minutes}m"] = _metric(
            value=len(clusters) / minutes,
            unit="independence_groups/minute",
            window=f"{minutes}m",
            numerator=len(clusters),
            denominator=minutes,
            contributions=selected,
            evidence_population=current,
            available_count=refs_count,
            coverage_reasons=current_reasons,
            formula="independent_velocity",
            known_empty_at=as_of,
        )
        metrics[f"independence_ratio_{minutes}m"] = _metric(
            value=len(clusters) / max(len(actors), 1),
            unit="ratio",
            window=f"{minutes}m",
            numerator=len(clusters),
            denominator=max(len(actors), 1),
            contributions=selected,
            evidence_population=current,
            available_count=refs_count,
            coverage_reasons=current_reasons,
            formula="independence_ratio",
            known_empty_at=as_of,
        )

        previous = _window(current, start=start - timedelta(minutes=minutes), end=start)
        previous_actors = {item.actor_key for item in previous}
        union = actors | previous_actors
        overlap_selected = tuple(item for item in current if item in selected or item in previous)
        if not union:
            metrics[f"actor_overlap_{minutes}m"] = _metric(
                value=None,
                unit="ratio",
                window=f"{minutes}m_vs_previous_{minutes}m",
                numerator=0,
                denominator=0,
                contributions=overlap_selected,
                evidence_population=current,
                available_count=len(overlap_selected),
                coverage_reasons=current_reasons,
                missing_reason="actor_overlap_empty_union",
                formula="actor_overlap",
                known_empty_at=as_of,
            )
        else:
            metrics[f"actor_overlap_{minutes}m"] = _metric(
                value=len(actors & previous_actors) / len(union),
                unit="ratio",
                window=f"{minutes}m_vs_previous_{minutes}m",
                numerator=len(actors & previous_actors),
                denominator=len(union),
                contributions=overlap_selected,
                evidence_population=current,
                available_count=len(overlap_selected),
                coverage_reasons=current_reasons,
                formula="actor_overlap",
                known_empty_at=as_of,
            )

        if selected and first_seen_manifest.status != "complete":
            metrics[f"new_actor_velocity_{minutes}m"] = _metric(
                value=None,
                unit="actors/minute",
                window=f"{minutes}m",
                numerator=None,
                denominator=minutes,
                contributions=selected,
                evidence_population=current,
                available_count=refs_count,
                coverage_reasons=history_reasons,
                missing_reason="causal_actor_history_incomplete",
                formula="new_actor_velocity",
                known_empty_at=as_of,
            )
        else:
            prior_actor_keys = {
                item.actor_key for item in all_history if item.event_at <= start
            }
            new_actors = actors - prior_actor_keys
            metrics[f"new_actor_velocity_{minutes}m"] = _metric(
                value=len(new_actors) / minutes,
                unit="actors/minute",
                window=f"{minutes}m",
                numerator=len(new_actors),
                denominator=minutes,
                contributions=selected,
                evidence_population=current,
                available_count=refs_count,
                coverage_reasons=history_reasons if selected else current_reasons,
                formula="new_actor_velocity",
                known_empty_at=as_of,
            )

        copied_count = 0
        for item in selected:
            if any(
                prior.root_key == item.root_key
                and (prior.event_at, prior.known_at, _ref_key(prior.evidence_ref))
                < (item.event_at, item.known_at, _ref_key(item.evidence_ref))
                for prior in all_history
            ):
                copied_count += 1
        copy_reasons = history_reasons if selected else current_reasons
        if not selected:
            metrics[f"copy_ratio_{minutes}m"] = _metric(
                value=None,
                unit="ratio",
                window=f"{minutes}m",
                numerator=0,
                denominator=0,
                contributions=(),
                evidence_population=current,
                available_count=0,
                coverage_reasons=copy_reasons,
                missing_reason="copy_ratio_empty_population",
                formula="copy_ratio",
                known_empty_at=as_of,
            )
        else:
            metrics[f"copy_ratio_{minutes}m"] = _metric(
                value=copied_count / refs_count,
                unit="ratio",
                window=f"{minutes}m",
                numerator=copied_count,
                denominator=refs_count,
                contributions=selected,
                evidence_population=current,
                available_count=refs_count,
                coverage_reasons=copy_reasons,
                formula="copy_ratio",
                known_empty_at=as_of,
            )

        claim_atoms = {
            proof.semantic_fingerprint
            for item in selected
            for proof in item.selected_typed_atoms
            if proof.atom_kind == "event"
        }
        if not claim_atoms:
            metrics[f"novel_claim_ratio_{minutes}m"] = _metric(
                value=None,
                unit="ratio",
                window=f"{minutes}m",
                numerator=None,
                denominator=0,
                contributions=selected,
                evidence_population=current,
                available_count=refs_count,
                coverage_reasons=current_reasons,
                missing_reason="typed_claims_unavailable",
                formula="novel_claim_ratio",
                known_empty_at=as_of,
            )
        elif first_seen_manifest.status != "complete":
            metrics[f"novel_claim_ratio_{minutes}m"] = _metric(
                value=None,
                unit="ratio",
                window=f"{minutes}m",
                numerator=None,
                denominator=len(claim_atoms),
                contributions=selected,
                evidence_population=current,
                available_count=refs_count,
                coverage_reasons=history_reasons,
                missing_reason="causal_claim_history_incomplete",
                formula="novel_claim_ratio",
                known_empty_at=as_of,
            )
        else:
            prior_claims = {
                proof.semantic_fingerprint
                for item in all_history
                if item.event_at <= start
                for proof in item.selected_typed_atoms
                if proof.atom_kind == "event"
            }
            novel = claim_atoms - prior_claims
            metrics[f"novel_claim_ratio_{minutes}m"] = _metric(
                value=len(novel) / len(claim_atoms),
                unit="ratio",
                window=f"{minutes}m",
                numerator=len(novel),
                denominator=len(claim_atoms),
                contributions=selected,
                evidence_population=current,
                available_count=refs_count,
                coverage_reasons=history_reasons,
                formula="novel_claim_ratio",
                known_empty_at=as_of,
            )

    five = _window(current, start=as_of - timedelta(minutes=5), end=as_of)
    velocity_five = len(five) / 5
    acceleration_evidence = tuple(item for item in current if item in baseline or item in five)
    if not baseline:
        # A zero 90-minute baseline is not a measured ratio of anything -- it is
        # the absence of a prior window to compare against. Smoothing both sides
        # of the division would otherwise turn "no baseline" into a fixed, fake
        # reading (velocity_five * 120 + 1) that a single first-ever mention
        # always lands on exactly, which downstream heat/ranking code could
        # mistake for a genuine, maximal acceleration signal.
        metrics["acceleration_ratio"] = _metric(
            value=None,
            unit="ratio",
            window="5m_vs_90m_baseline",
            numerator=None,
            denominator=0,
            contributions=acceleration_evidence,
            evidence_population=current,
            available_count=len(acceleration_evidence),
            coverage_reasons=current_reasons,
            missing_reason="acceleration_ratio_empty_baseline",
            formula="acceleration_ratio",
            known_empty_at=as_of,
        )
    else:
        ratio = min(
            (velocity_five + _SMOOTHING_PER_MINUTE) / (baseline_velocity + _SMOOTHING_PER_MINUTE),
            _ACCELERATION_RATIO_CAP,
        )
        metrics["acceleration_ratio"] = _metric(
            value=ratio,
            unit="ratio",
            window="5m_vs_90m_baseline",
            numerator=velocity_five + _SMOOTHING_PER_MINUTE,
            denominator=baseline_velocity + _SMOOTHING_PER_MINUTE,
            contributions=acceleration_evidence,
            evidence_population=current,
            available_count=len(acceleration_evidence),
            coverage_reasons=current_reasons,
            formula="acceleration_ratio",
            known_empty_at=as_of,
        )
    return AttentionSnapshotV1(
        subject_ref=current_baseline_manifest.subject_ref,
        as_of=as_of,
        measurement_scope=scope,
        source_manifest=current_baseline_manifest.evidence_refs,
        metrics=metrics,
    )


__all__ = [
    "ATTENTION_FORMULA_VERSION",
    "CognitiveAttentionProjectionError",
    "project_attention_snapshot",
]
