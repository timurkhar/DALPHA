"""Deterministic Alpha Story projection, scoring and episode state policy."""

from __future__ import annotations

import json
import math
import re
from collections.abc import Iterable, Mapping, Sequence
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from pydantic import BaseModel

from agent_analysis.alpha_story_contracts import (
    ALPHA_ATTENTION_BUCKET_MINUTES,
    ALPHA_STORY_HORIZONS_MINUTES,
    ALPHA_STORY_MATERIAL_STATES,
    ALPHA_STORY_PROJECTOR_VERSION,
    AlphaAttentionBucket,
    AlphaStoryEvidenceCell,
    AlphaStoryProjection,
    AlphaStoryRelation,
    AlphaStoryScore,
    AlphaThreadEpisode,
    slug_for_story,
    stable_fingerprint,
    story_id_for_key,
)
from agent_analysis.config import Settings

_SLUG_RE = re.compile(r"[^a-z0-9]+")

TEMPORAL_ATTENTION_POLICY_VERSION = "temporal_attention_phase_v1"
TemporalAttentionPhase = Literal[
    "unknown",
    "seed",
    "forming",
    "accelerating",
    "cooling",
    "faded",
    "resumed",
]


class TemporalAttentionProjection(BaseModel):
    """Provider-free temporal reading shared by Alpha and Cognitive.

    The projection owns no identity, persistence, or evidence truth. Callers
    supply already-measured counts and eligibility predicates; this owner only
    applies temporal ordering. Missing coverage can never become ``faded``.
    """

    policy_version: Literal["temporal_attention_phase_v1"] = TEMPORAL_ATTENTION_POLICY_VERSION
    phase: TemporalAttentionPhase
    coverage: Literal["complete", "partial", "missing"]
    reason_codes: tuple[str, ...] = ()


def determine_temporal_attention_phase(
    *,
    current_independent_count: int | None,
    prior_independent_count: int | None,
    fresh: bool | None,
    previous_phase: str | None,
    forming_eligible: bool,
    accelerating_eligible: bool,
    resume_eligible: bool,
    coverage: Literal["complete", "partial", "missing"] = "complete",
) -> TemporalAttentionProjection:
    """Apply the common temporal state ordering to owner-measured inputs."""

    if coverage == "missing" or fresh is None or current_independent_count is None:
        return TemporalAttentionProjection(
            phase="unknown",
            coverage="missing",
            reason_codes=("temporal_attention_coverage_missing",),
        )

    current = max(0, int(current_independent_count))
    prior = None if prior_independent_count is None else max(0, int(prior_independent_count))
    reasons: list[str] = []
    if coverage == "partial":
        reasons.append("temporal_attention_coverage_partial")

    if not fresh or current == 0:
        reasons.append("current_attention_absent_or_stale")
        phase: TemporalAttentionPhase = "faded" if previous_phase in {"cooling", "faded"} else "cooling"
    elif previous_phase in {"cooling", "faded"} and resume_eligible:
        reasons.append("attention_resumed_after_cooling")
        phase = "resumed"
    elif accelerating_eligible:
        reasons.append("attention_accelerating")
        phase = "accelerating"
    elif forming_eligible:
        reasons.append("attention_forming")
        phase = "forming"
    else:
        reasons.append("attention_seed")
        phase = "seed"

    if prior == 0 and current > 0:
        reasons.append("first_measured_attention_in_bounded_history")
    return TemporalAttentionProjection(
        phase=phase,
        coverage=coverage,
        reason_codes=tuple(reasons),
    )


def infer_story_identity(
    *,
    object_type: str,
    object_key: str,
    display_name: str,
    metadata: Mapping[str, Any] | None,
) -> tuple[str, str, str, str] | None:
    """Resolve a durable root without guessing token equivalence."""

    payload = dict(metadata or {})
    network = _first_text(payload, "network_key", "network", "chain_name", "chain")
    launchpad = _first_text(payload, "launchpad_key", "launchpad_name", "launchpad")
    project = _first_text(payload, "project_key", "project_name", "project")
    narrative = _first_text(payload, "narrative_key", "narrative")

    if network and launchpad:
        key = f"network:{_key(network)}/launchpad:{_key(launchpad)}"
        return key, "launchpad", _key(launchpad), f"{launchpad} on {network}"
    if launchpad:
        key = f"launchpad:{_key(launchpad)}"
        return key, "launchpad", _key(launchpad), launchpad
    if project:
        key = f"project:{_key(project)}"
        return key, "project", _key(project), project
    if narrative:
        key = f"narrative:{_key(narrative)}"
        return key, "narrative", _key(narrative), narrative

    normalized_type = object_type.strip().casefold()
    if normalized_type == "chain":
        return f"network:{_key(object_key)}", "network", object_key, display_name
    if normalized_type == "project":
        return f"project:{_key(object_key)}", "project", object_key, display_name
    if normalized_type == "narrative":
        return f"narrative:{_key(object_key)}", "narrative", object_key, display_name
    # A bare ticker or mint cannot become a broad story without a confirmed
    # metadata/project relation. It stays available to the exact-token layer.
    return None


def build_alpha_story_projection(
    cells: Sequence[AlphaStoryEvidenceCell],
    *,
    horizon_minutes: int,
    observed_until: datetime,
    previous_state: str | None = None,
    previous_score: float | None = None,
) -> AlphaStoryProjection:
    if not cells:
        raise ValueError("at least one Alpha Story evidence cell is required")
    if horizon_minutes not in ALPHA_STORY_HORIZONS_MINUTES:
        raise ValueError(f"unsupported Alpha Story horizon: {horizon_minutes}")

    through = _as_utc(observed_until)
    lower = through - timedelta(minutes=horizon_minutes)
    eligible = [
        cell.normalized()
        for cell in cells
        if lower <= _as_utc(cell.event_at) <= through
        and (cell.expires_at is None or _as_utc(cell.expires_at) > through)
    ]
    if not eligible:
        # Keep the identity and emit a cooling/faded state from the most recent
        # bounded cell; do not silently expand the evidence window.
        eligible = [max((cell.normalized() for cell in cells), key=lambda item: item.event_at)]

    identity = eligible[0]
    if any(cell.story_key != identity.story_key for cell in eligible):
        raise ValueError("all Alpha Story cells must share one story_key")

    social = _aggregate_social(eligible)
    metadata = _aggregate_metadata(eligible)
    market = _aggregate_market(eligible)
    onchain = _aggregate_onchain(eligible)
    relations = _aggregate_relations(eligible)
    freshness = _freshness(eligible, through)
    score = score_alpha_story(
        social=social,
        metadata=metadata,
        market=market,
        onchain=onchain,
        freshness=freshness,
        previous_score=previous_score,
    )
    state = determine_alpha_story_state(
        social=social,
        metadata=metadata,
        market=market,
        onchain=onchain,
        freshness=freshness,
        score=score.total,
        previous_state=previous_state,
    )
    evidence_refs = sorted(
        {reference for cell in eligible for reference in [cell.source_ref, *cell.evidence_refs] if reference}
    )
    evidence_fingerprint = stable_fingerprint([cell.fingerprint for cell in eligible])
    state_hash = stable_fingerprint(
        {
            "projector": ALPHA_STORY_PROJECTOR_VERSION,
            "story_key": identity.story_key,
            "horizon_minutes": horizon_minutes,
            "state": state,
            "score": round(score.total, 4),
            "social": social,
            "metadata": metadata,
            "market": market,
            "onchain": onchain,
            "relations": [item.model_dump(mode="json") for item in relations],
            "evidence_fingerprint": evidence_fingerprint,
        }
    )
    return AlphaStoryProjection(
        story_id=story_id_for_key(identity.story_key),
        story_key=identity.story_key,
        slug=slug_for_story(identity.story_key, identity.root_display_name),
        root_entity_type=identity.root_entity_type,
        root_entity_key=identity.root_entity_key,
        root_display_name=identity.root_display_name,
        horizon_minutes=horizon_minutes,
        observed_until=through,
        state=state,
        score=score,
        social=social,
        metadata=metadata,
        market=market,
        onchain=onchain,
        freshness=freshness,
        relations=relations,
        evidence_refs=evidence_refs,
        evidence_fingerprint=evidence_fingerprint,
        state_hash=state_hash,
    )


def build_attention_bucket(
    cells: Sequence[AlphaStoryEvidenceCell],
    *,
    bucket_minutes: Literal[5, 15, 30],
    observed_until: datetime,
) -> AlphaAttentionBucket:
    """Build a bounded social-attention candle without market-derived scoring."""

    if not cells:
        raise ValueError("at least one Alpha Story evidence cell is required")
    if bucket_minutes not in ALPHA_ATTENTION_BUCKET_MINUTES:
        raise ValueError(f"unsupported attention bucket: {bucket_minutes}")
    through = _as_utc(observed_until)
    lower = through - timedelta(minutes=bucket_minutes)
    eligible = [
        cell.normalized()
        for cell in cells
        if lower <= _as_utc(cell.event_at) <= through
        and (cell.expires_at is None or _as_utc(cell.expires_at) > through)
    ]
    if not eligible:
        identity = max((cell.normalized() for cell in cells), key=lambda item: item.event_at)
        social: dict[str, Any] = _aggregate_social([])
        market: dict[str, Any] = _aggregate_market([])
        refs: list[str] = []
        source_fingerprint = stable_fingerprint([])
    else:
        identity = eligible[0]
        if any(cell.story_key != identity.story_key for cell in eligible):
            raise ValueError("all attention cells must share one story_key")
        social = _aggregate_social(eligible)
        market = _aggregate_market(eligible)
        refs = sorted(
            {reference for cell in eligible for reference in [cell.source_ref, *cell.evidence_refs] if reference}
        )
        source_fingerprint = stable_fingerprint([cell.fingerprint for cell in eligible])

    independent = max(0, _int(social.get("independent_source_count")))
    clusters = max(0, _int(social.get("social_cluster_count")))
    velocity = _bounded_float(social.get("velocity_ratio"), 0, 8)
    share = _bounded_float(social.get("attention_share_pct"), 0, 100)
    novelty = _bounded_float(social.get("semantic_novelty"), 0, 1)
    information = _bounded_float(social.get("new_information_rate"), 0, 1)
    propagation = _bounded_float(social.get("propagation_rate"), 0, 1)
    repetition = _bounded_float(social.get("repetition_ratio"), 0, 1)
    coordination = _bounded_float(social.get("coordination_risk"), 0, 1)
    saturation = _bounded_float(social.get("saturation_ratio"), 0, 1)
    contradictions = max(0, _int(social.get("contradiction_count")))
    components = {
        "independent_actors": min(24.0, independent * 6.0),
        "cluster_breadth": min(18.0, clusters * 6.0),
        "burst_intensity": min(18.0, max(0.0, velocity - 1.0) * 7.0 + share * 0.08),
        "semantic_novelty": novelty * 16.0,
        "new_information": information * 14.0,
        "propagation": propagation * 10.0,
    }
    penalties = {
        "repetition": repetition * 15.0,
        "coordination": coordination * 18.0,
        "saturation": saturation * 12.0,
        "contradiction": min(18.0, contradictions * 4.5),
    }
    attention_index = max(0.0, min(100.0, sum(components.values()) - sum(penalties.values())))
    market_overlay = {
        key: market.get(key)
        for key in (
            "available",
            "current_price_usd",
            "current_market_cap_usd",
            "liquidity_usd",
            "source",
            "data_as_of",
        )
    }
    return AlphaAttentionBucket(
        story_id=story_id_for_key(identity.story_key),
        bucket_minutes=bucket_minutes,
        bucket_at=_floor_minutes(through, bucket_minutes),
        observed_until=through,
        attention_index=round(attention_index, 4),
        components={key: round(value, 4) for key, value in components.items()},
        penalties={key: round(value, 4) for key, value in penalties.items()},
        independent_actor_count=independent,
        social_cluster_count=clusters,
        semantic_novelty=round(novelty, 4),
        new_information_rate=round(information, 4),
        contradiction_count=contradictions,
        market_overlay=market_overlay,
        evidence_refs=refs,
        source_fingerprint=source_fingerprint,
    )


def build_thread_episode(
    projection: AlphaStoryProjection,
    *,
    state_version: int,
    previous_state: str | None,
    parent_episode: Mapping[str, Any] | None = None,
) -> AlphaThreadEpisode:
    """Create a deterministic episode envelope for later cognitive membership."""

    social = projection.social
    parent_id = str(parent_episode.get("episode_id")) if parent_episode and parent_episode.get("episode_id") else None
    relation_type = (
        _episode_relation(
            previous_state=previous_state,
            current_state=projection.state,
            social=social,
        )
        if parent_id
        else "root"
    )
    parent_branch = (
        str(parent_episode.get("branch_key")) if parent_episode and parent_episode.get("branch_key") else "root"
    )
    semantic_values = [
        *[str(item) for item in _list(social.get("signal_headlines"))],
        *[str(item) for item in _list(social.get("theses"))],
    ]
    semantic_fingerprint = stable_fingerprint(
        {
            "story_id": projection.story_id,
            "semantic_values": semantic_values,
            "relations": [item.model_dump(mode="json") for item in projection.relations],
            "evidence": projection.evidence_fingerprint,
        }
    )
    episode_key = stable_fingerprint(
        {
            "story_id": projection.story_id,
            "state_version": state_version,
            "semantic_fingerprint": semantic_fingerprint,
        }
    )
    episode_id = f"alpha_ep_{episode_key[:24]}"
    branch_key = f"branch_{episode_key[:16]}" if relation_type == "branches" else parent_branch
    headline = next(
        (value.strip() for value in semantic_values if value.strip()),
        f"New evidence for {projection.root_display_name}",
    )
    changed = {
        "root": "A new attention hypothesis has enough independent evidence to be tracked.",
        "continues": "The same hypothesis gained material new evidence.",
        "confirms": "Independent evidence strengthened the existing interpretation.",
        "expands": "The hypothesis expanded to a new entity or mechanism.",
        "branches": "A related but distinct interpretation emerged from the parent thread.",
        "repeats": "Attention increased without enough new information to change the interpretation.",
        "contradicts": "New evidence weakened or challenged the current interpretation.",
        "revives": "New independent evidence reactivated a dormant hypothesis.",
    }[relation_type]
    public_material = bool(
        relation_type not in {"repeats"}
        and projection.state != "seed"
        and _int(social.get("independent_source_count")) >= 2
        and (
            _bounded_float(social.get("new_information_rate"), 0, 1) > 0
            or relation_type in {"root", "confirms", "contradicts", "revives"}
        )
    )
    return AlphaThreadEpisode(
        episode_id=episode_id,
        episode_key=episode_key,
        story_id=projection.story_id,
        parent_episode_id=parent_id,
        branch_key=branch_key,
        relation_type=relation_type,
        state_version=state_version,
        observed_at=projection.observed_until,
        semantic_fingerprint=semantic_fingerprint,
        previous_frame=(
            str(parent_episode.get("changed_interpretation"))
            if parent_episode and parent_episode.get("changed_interpretation")
            else None
        ),
        new_observation=headline[:900],
        changed_interpretation=changed,
        public_material=public_material,
        evidence_refs=projection.evidence_refs,
        payload={
            "membershipAuthority": "deterministic_v1",
            "requiresCognitiveReview": True,
            "currentState": projection.state,
            "score": projection.score.model_dump(mode="json"),
            "social": projection.social,
            "relations": [item.model_dump(mode="json") for item in projection.relations],
        },
    )


def _episode_relation(
    *,
    previous_state: str | None,
    current_state: str,
    social: Mapping[str, Any],
) -> str:
    if previous_state is None:
        return "root"
    if current_state == "resumed" or (
        previous_state in {"cooling", "faded"} and current_state in {"forming", "accelerating", "confirmed"}
    ):
        return "revives"
    if current_state == "contested" or _int(social.get("contradiction_count")) > 0:
        return "contradicts"
    if current_state == "rotating" or bool(social.get("rotation_detected")):
        return "branches"
    if current_state == "confirmed" and previous_state != "confirmed":
        return "confirms"
    if _int(social.get("new_entity_count")) > 0:
        return "expands"
    if _bounded_float(social.get("new_information_rate"), 0, 1) <= 0.05:
        return "repeats"
    return "continues"


def score_alpha_story(
    *,
    social: Mapping[str, Any],
    metadata: Mapping[str, Any],
    market: Mapping[str, Any],
    onchain: Mapping[str, Any],
    freshness: Mapping[str, Any],
    previous_score: float | None = None,
) -> AlphaStoryScore:
    independent = max(0, _int(social.get("independent_source_count")))
    measured = max(0, _int(social.get("measured_source_count")))
    reputation = _bounded_float(social.get("reputation_weighted_mean"), 0, 100)
    velocity = _bounded_float(social.get("velocity_ratio"), 0, 8)
    attention_delta = _bounded_float(social.get("attention_delta"), -1, 4)
    semantic_novelty = _bounded_float(social.get("semantic_novelty"), 0, 1)
    new_information = _bounded_float(social.get("new_information_rate"), 0, 1)
    social_clusters = max(0, _int(social.get("social_cluster_count")))
    persistence = max(0, _int(social.get("active_bucket_count")))
    confirmed_relations = max(0, _int(metadata.get("confirmed_relation_count")))
    expansion = max(0, _int(metadata.get("project_count"))) + max(0, _int(metadata.get("token_count")))
    onchain_confirmed = bool(onchain.get("confirmed"))
    volume_ratio = _bounded_float(onchain.get("volume_ratio"), 0, 10)
    holder_growth = _bounded_float(onchain.get("holder_growth_ratio"), -1, 5)
    smart_wallets = max(0, _int(onchain.get("smart_wallet_count")))
    market_available = bool(market.get("available"))
    current_multiple = _bounded_float(market.get("current_multiple"), 0, 20)
    peak_multiple = _bounded_float(market.get("peak_multiple"), 0, 50)
    positive_market_response = bool(market.get("positive_response"))

    components = {
        "source_diversity": min(22.0, independent * 5.0),
        "measured_reputation": min(8.0, (reputation / 100.0) * min(1.0, measured / 3.0) * 8.0),
        "attention_acceleration": min(20.0, max(0.0, velocity - 1.0) * 6.0 + max(0.0, attention_delta) * 4.0),
        "semantic_novelty": semantic_novelty * 10.0,
        "new_information": new_information * 8.0,
        "cluster_breadth": min(6.0, social_clusters * 2.0),
        "metadata_resolution": min(
            12.0,
            confirmed_relations * 5.0 + float(metadata.get("identity_confidence") or 0) * 3.0,
        ),
        "entity_expansion": min(8.0, expansion * 2.0),
        "market_response": min(
            15.0,
            (3.0 if market_available else 0.0)
            + (4.0 if positive_market_response else 0.0)
            + max(0.0, current_multiple - 1.0) * 3.0
            + max(0.0, peak_multiple - 1.0) * 1.5,
        ),
        "onchain_confirmation": min(
            8.0,
            (3.0 if onchain_confirmed else 0.0)
            + max(0.0, volume_ratio - 1.0)
            + max(0.0, holder_growth)
            + min(3.0, smart_wallets),
        ),
        "persistence": min(7.0, persistence * 2.0),
    }
    penalties = {
        "single_source": 12.0 if independent <= 1 else 0.0,
        "identity_uncertain": 8.0 if metadata.get("identity_status") in {"unknown", "review_required"} else 0.0,
        "contradiction": min(20.0, _int(social.get("contradiction_count")) * 6.0),
        "stale": 15.0 if freshness.get("status") == "stale" else 0.0,
        "critical_media_pending": 10.0 if social.get("critical_media_ready") is False else 0.0,
    }
    total = max(0.0, min(100.0, sum(components.values()) - sum(penalties.values())))
    delta = abs(total - float(previous_score if previous_score is not None else 0.0))
    state_bonus = (
        15.0 if independent >= 3 and (onchain_confirmed or market_available or confirmed_relations >= 1) else 0.0
    )
    materiality = min(
        100.0,
        delta * 2.0 + components["attention_acceleration"] + components["market_response"] + state_bonus,
    )
    reasons: list[str] = []
    if independent >= 3:
        reasons.append("independent_source_expansion")
    if components["attention_acceleration"] >= 8:
        reasons.append("attention_accelerating")
    if semantic_novelty >= 0.55:
        reasons.append("semantic_novelty_present")
    if new_information >= 0.45:
        reasons.append("new_information_present")
    if confirmed_relations:
        reasons.append("metadata_relation_confirmed")
    if onchain_confirmed:
        reasons.append("onchain_confirmation")
    if market_available:
        reasons.append("market_evidence_available")
    if positive_market_response:
        reasons.append("market_response_positive")
    if penalties["contradiction"]:
        reasons.append("contradictory_evidence")
    if freshness.get("status") == "stale":
        reasons.append("evidence_stale")
    return AlphaStoryScore(
        total=round(total, 4),
        materiality=round(materiality, 4),
        components={key: round(value, 4) for key, value in components.items()},
        penalties={key: round(value, 4) for key, value in penalties.items()},
        reason_codes=reasons,
    )


def determine_alpha_story_state(
    *,
    social: Mapping[str, Any],
    metadata: Mapping[str, Any],
    market: Mapping[str, Any],
    onchain: Mapping[str, Any],
    freshness: Mapping[str, Any],
    score: float,
    previous_state: str | None,
) -> Literal[
    "seed",
    "forming",
    "accelerating",
    "confirmed",
    "cooling",
    "faded",
    "contested",
    "rotating",
    "resumed",
]:
    independent = _int(social.get("independent_source_count"))
    velocity = _bounded_float(social.get("velocity_ratio"), 0, 8)
    semantic_novelty = _bounded_float(social.get("semantic_novelty"), 0, 1)
    new_information = _bounded_float(social.get("new_information_rate"), 0, 1)
    confirmed_relations = _int(metadata.get("confirmed_relation_count"))
    onchain_confirmed = bool(onchain.get("confirmed"))
    market_available = bool(market.get("available"))
    market_accelerating = bool(market.get("positive_response"))
    contradictions = _int(social.get("contradiction_count"))
    critical_media_ready = social.get("critical_media_ready") is not False
    fresh = freshness.get("status") != "stale"

    if contradictions >= 2 and contradictions >= independent:
        return "contested"
    if bool(social.get("rotation_detected")) and independent >= 2:
        return "rotating"
    identity_resolved = metadata.get("identity_status") in {"resolved", "confirmed", "verified"}
    temporal_boundary = determine_temporal_attention_phase(
        current_independent_count=independent,
        prior_independent_count=None,
        fresh=fresh,
        previous_phase=previous_state,
        resume_eligible=bool(
            independent >= 2 and (velocity >= 1.5 or market_accelerating or onchain_confirmed)
        ),
        accelerating_eligible=False,
        forming_eligible=False,
    )
    if temporal_boundary.phase in {"cooling", "faded", "resumed"}:
        return temporal_boundary.phase
    if score >= 65 and independent >= 2 and confirmed_relations >= 1 and onchain_confirmed and critical_media_ready:
        return "confirmed"
    temporal = determine_temporal_attention_phase(
        current_independent_count=independent,
        prior_independent_count=None,
        fresh=fresh,
        previous_phase=previous_state,
        resume_eligible=False,
        accelerating_eligible=bool(
            independent >= 3
            and velocity >= 1.5
            and (confirmed_relations >= 1 or market_available or identity_resolved or score >= 50)
        ),
        forming_eligible=bool(
            independent >= 2 and (score >= 25 or (semantic_novelty >= 0.55 and new_information >= 0.35))
        ),
    )
    assert temporal.phase != "unknown"
    return temporal.phase


def is_material_transition(
    *,
    previous_state: str | None,
    current_state: str,
    previous_score: float | None,
    current_score: float,
    materiality: float,
    evidence_changed: bool,
    threshold: float = 25.0,
) -> bool:
    if previous_state is None:
        # A single raw mention remains queryable as a candidate, but does not
        # spend editorial capacity or become a public product thread.
        return current_state != "seed"
    if current_state != previous_state and current_state in ALPHA_STORY_MATERIAL_STATES:
        return True
    score_delta = abs(current_score - float(previous_score or 0.0))
    return bool(evidence_changed and (materiality >= threshold or score_delta >= 12.0))


def is_internal_synthesis_candidate(
    projection: AlphaStoryProjection,
    *,
    settings: Settings,
) -> bool:
    """Apply cheap evidence gates before spending an editorial model call."""

    semantic_headlines = [
        str(value).strip()
        for value in [
            *_list(projection.social.get("signal_headlines")),
            *_list(projection.social.get("theses")),
        ]
        if str(value).strip()
    ]
    has_meaningful_semantic_evidence = bool(
        semantic_headlines
        and float(projection.social.get("semantic_novelty") or 0.0) >= 0.55
        and float(projection.social.get("new_information_rate") or 0.0) >= 0.35
    )
    has_verified_asset_outcome = bool(
        (
            projection.root_entity_type == "token"
            or int(projection.metadata.get("confirmed_relation_count") or 0) > 0
            or int(projection.metadata.get("token_count") or 0) > 0
        )
        and (
            projection.market.get("available") is True
            or projection.onchain.get("confirmed") is True
        )
    )
    has_product_evidence = bool(
        projection.root_entity_type == "token"
        or int(projection.metadata.get("confirmed_relation_count") or 0) > 0
        or int(projection.metadata.get("project_count") or 0) > 0
        or int(projection.metadata.get("token_count") or 0) > 0
        or projection.market.get("available") is True
        or projection.onchain.get("confirmed") is True
        or has_meaningful_semantic_evidence
    )
    required_independent_sources = (
        1
        if has_verified_asset_outcome
        else max(1, int(settings.alpha_story_review_min_independent_sources))
    )
    eligible_state = bool(
        projection.state in {"forming", "accelerating", "confirmed", "rotating", "resumed"}
        or (projection.state == "seed" and has_verified_asset_outcome)
    )
    return bool(
        eligible_state
        and projection.score.total >= max(0.0, float(settings.alpha_story_review_min_score))
        and int(projection.social.get("independent_source_count") or 0) >= required_independent_sources
        and str(projection.freshness.get("status") or "unknown") == "fresh"
        and projection.social.get("critical_media_ready") is not False
        and has_product_evidence
    )


def _aggregate_social(cells: Sequence[AlphaStoryEvidenceCell]) -> dict[str, Any]:
    social_cells = [cell for cell in cells if cell.source_layer == "social"]
    authors: dict[str, dict[str, Any]] = {}
    active_buckets: set[str] = set()
    mentions = 0
    contradiction_count = 0
    velocity_values: list[float] = []
    attention_values: list[float] = []
    critical_ready = True
    rotation = False
    independent_hint = 0
    active_bucket_hint = 0
    signal_headlines: set[str] = set()
    theses: set[str] = set()
    stages: set[str] = set()
    social_clusters: set[str] = set()
    semantic_novelty_values: list[float] = []
    new_information_values: list[float] = []
    propagation_values: list[float] = []
    repetition_values: list[float] = []
    coordination_values: list[float] = []
    saturation_values: list[float] = []
    attention_share_values: list[float] = []
    new_entity_count = 0
    for cell in social_cells:
        payload = cell.payload
        mentions += _int(payload.get("mentions"))
        contradiction_count += _int(payload.get("contradiction_count"))
        velocity_values.append(_bounded_float(payload.get("velocity_ratio"), 0, 8))
        attention_values.append(_bounded_float(payload.get("attention_delta"), -1, 4))
        semantic_novelty_values.append(_bounded_float(payload.get("semantic_novelty"), 0, 1))
        new_information_values.append(_bounded_float(payload.get("new_information_rate"), 0, 1))
        propagation_values.append(_bounded_float(payload.get("propagation_rate"), 0, 1))
        repetition_values.append(_bounded_float(payload.get("repetition_ratio"), 0, 1))
        coordination_values.append(_bounded_float(payload.get("coordination_risk"), 0, 1))
        saturation_values.append(_bounded_float(payload.get("saturation_ratio"), 0, 1))
        attention_share_values.append(_bounded_float(payload.get("attention_share_pct"), 0, 100))
        new_entity_count += max(0, _int(payload.get("new_entity_count")))
        active_buckets.add(_floor_five_minutes(cell.event_at).isoformat())
        critical_ready = critical_ready and payload.get("critical_media_ready") is not False
        rotation = rotation or bool(payload.get("rotation_detected"))
        independent_hint = max(
            independent_hint,
            _int(payload.get("independent_source_count_hint")),
        )
        active_bucket_hint = max(
            active_bucket_hint,
            _int(payload.get("active_bucket_count")),
        )
        for value, target in (
            (payload.get("signal_headline"), signal_headlines),
            (payload.get("thesis"), theses),
            (payload.get("signal_stage"), stages),
        ):
            bounded = _bounded_text(value, 500)
            if bounded:
                target.add(bounded)
        for raw_author in _list(payload.get("authors")):
            author = _dict(raw_author)
            handle = _normalize_handle(author.get("handle"))
            if not handle:
                continue
            group = str(author.get("independence_group") or handle).casefold()
            cluster = str(author.get("social_cluster") or "").strip().casefold()
            if cluster:
                social_clusters.add(cluster)
            prior = authors.get(group)
            if prior is None or _float(author.get("reputation")) > _float(prior.get("reputation")):
                authors[group] = author | {"handle": handle, "independence_group": group}
    reputations = [
        _bounded_float(item.get("reputation"), 0, 100)
        for item in authors.values()
        if item.get("reputation") is not None
    ]
    measured = sum(bool(item.get("measured")) for item in authors.values())
    return {
        "independent_source_count": max(len(authors), independent_hint),
        "measured_source_count": measured,
        "reputation_weighted_mean": round(sum(reputations) / len(reputations), 4) if reputations else 0.0,
        "mentions": mentions,
        "velocity_ratio": round(max(velocity_values, default=0.0), 4),
        "attention_delta": round(sum(attention_values), 4),
        "active_bucket_count": max(len(active_buckets), active_bucket_hint),
        "contradiction_count": contradiction_count,
        "critical_media_ready": critical_ready,
        "rotation_detected": rotation,
        "authors": sorted(authors.values(), key=lambda item: item["handle"]),
        "signal_headlines": sorted(signal_headlines)[:12],
        "theses": sorted(theses)[:8],
        "signal_stages": sorted(stages),
        "social_cluster_count": max(
            len(social_clusters),
            max((_int(cell.payload.get("social_cluster_count")) for cell in social_cells), default=0),
        ),
        "semantic_novelty": round(max(semantic_novelty_values, default=0.0), 4),
        "new_information_rate": round(max(new_information_values, default=0.0), 4),
        "propagation_rate": round(max(propagation_values, default=0.0), 4),
        "repetition_ratio": round(max(repetition_values, default=0.0), 4),
        "coordination_risk": round(max(coordination_values, default=0.0), 4),
        "saturation_ratio": round(max(saturation_values, default=0.0), 4),
        "attention_share_pct": round(max(attention_share_values, default=0.0), 4),
        "new_entity_count": new_entity_count,
    }


def _aggregate_metadata(cells: Sequence[AlphaStoryEvidenceCell]) -> dict[str, Any]:
    items = [cell.payload for cell in cells if cell.source_layer == "metadata"]
    if not items:
        return {
            "identity_status": "unknown",
            "identity_confidence": 0.0,
            "confirmed_relation_count": 0,
            "project_count": 0,
            "token_count": 0,
        }
    relations: dict[tuple[str, str, str], AlphaStoryRelation] = {}
    for item in items:
        for raw in _list(item.get("relations")):
            try:
                relation = AlphaStoryRelation.model_validate(raw)
            except Exception:
                continue
            relations[(relation.entity_type, relation.entity_key, relation.relation_type)] = relation
    confirmed_relations = sum(relation.status == "confirmed" for relation in relations.values())
    projects = len({relation.entity_key for relation in relations.values() if relation.entity_type == "project"})
    tokens = len({relation.entity_key for relation in relations.values() if relation.entity_type == "token"})
    return {
        "identity_status": _best_identity_status(str(item.get("identity_status") or "unknown") for item in items),
        "identity_confidence": round(max((_float(item.get("identity_confidence")) for item in items), default=0.0), 4),
        "confirmed_relation_count": max(
            confirmed_relations,
            max(_int(item.get("confirmed_relation_count")) for item in items),
        ),
        "project_count": max(
            projects,
            max(_int(item.get("project_count")) for item in items),
        ),
        "token_count": max(
            tokens,
            max(_int(item.get("token_count")) for item in items),
        ),
    }


def _aggregate_market(cells: Sequence[AlphaStoryEvidenceCell]) -> dict[str, Any]:
    items = [cell.payload for cell in cells if cell.source_layer == "market"]
    available = [item for item in items if bool(item.get("available"))]
    latest = max(
        available,
        key=lambda item: str(item.get("data_as_of") or ""),
        default={},
    )
    return {
        "available": bool(available),
        "status": str(latest.get("status") or ("available" if available else "unavailable")),
        "called_price_usd": _optional_float(latest.get("called_price_usd")),
        "current_price_usd": _optional_float(latest.get("current_price_usd")),
        "peak_price_usd": _optional_float(latest.get("peak_price_usd")),
        "called_market_cap_usd": _optional_float(latest.get("called_market_cap_usd")),
        "current_market_cap_usd": _optional_float(latest.get("current_market_cap_usd")),
        "peak_market_cap_usd": _optional_float(latest.get("peak_market_cap_usd")),
        "current_multiple": round(
            max((_float(item.get("current_multiple")) for item in available), default=0.0),
            4,
        ),
        "peak_multiple": round(
            max((_float(item.get("peak_multiple")) for item in available), default=0.0),
            4,
        ),
        "positive_response": any(bool(item.get("positive_response")) for item in available),
        "liquidity_usd": _optional_float(latest.get("liquidity_usd")),
        "source": latest.get("source"),
        "data_as_of": latest.get("data_as_of"),
    }


def _aggregate_onchain(cells: Sequence[AlphaStoryEvidenceCell]) -> dict[str, Any]:
    items = [cell.payload for cell in cells if cell.source_layer == "onchain"]
    return {
        "confirmed": any(bool(item.get("confirmed")) for item in items),
        "volume_ratio": round(max((_float(item.get("volume_ratio")) for item in items), default=0.0), 4),
        "holder_growth_ratio": round(
            max((_float(item.get("holder_growth_ratio")) for item in items), default=0.0),
            4,
        ),
        "smart_wallet_count": max((_int(item.get("smart_wallet_count")) for item in items), default=0),
        "token_count": len({str(item.get("token_key")) for item in items if item.get("token_key")}),
        "data_as_of": max(
            (str(item.get("data_as_of")) for item in items if item.get("data_as_of")),
            default=None,
        ),
    }


def _aggregate_relations(cells: Sequence[AlphaStoryEvidenceCell]) -> list[AlphaStoryRelation]:
    relations: dict[tuple[str, str, str], AlphaStoryRelation] = {}
    for cell in cells:
        for raw in _list(cell.payload.get("relations")):
            try:
                relation = AlphaStoryRelation.model_validate(raw)
            except Exception:
                continue
            key = (relation.entity_type, relation.entity_key, relation.relation_type)
            prior = relations.get(key)
            if prior is None or _relation_rank(relation) > _relation_rank(prior):
                relations[key] = relation
    return sorted(relations.values(), key=lambda item: (item.entity_type, item.entity_key, item.relation_type))


def _freshness(cells: Sequence[AlphaStoryEvidenceCell], through: datetime) -> dict[str, Any]:
    latest_by_layer: dict[str, datetime] = {}
    for cell in cells:
        latest_by_layer[cell.source_layer] = max(latest_by_layer.get(cell.source_layer, cell.event_at), cell.event_at)
    ages = {layer: max(0.0, (through - _as_utc(value)).total_seconds()) for layer, value in latest_by_layer.items()}
    # Social/semantic evidence owns story freshness. Optional market and deep
    # on-chain cells expose their own age but cannot stale an otherwise current
    # thread merely because those integrations update at a different cadence.
    primary_age = ages.get("social", min(ages.values(), default=math.inf))
    status = "fresh" if primary_age <= 7_200 else "stale"
    return {
        "status": status,
        "layer_age_seconds": {key: round(value, 3) for key, value in ages.items()},
        "layer_status": {key: "fresh" if value <= 7_200 else "stale" for key, value in ages.items()},
        "latest_event_at": max(latest_by_layer.values()).isoformat() if latest_by_layer else None,
    }


def _relation_rank(relation: AlphaStoryRelation) -> tuple[int, int, float]:
    authority = {
        "social": 0,
        "onchain": 1,
        "metadata": 2,
        "reviewed": 3,
    }[relation.authority]
    status = {
        "contradicted": 0,
        "observed": 1,
        "candidate": 2,
        "review_required": 3,
        "confirmed": 4,
    }[relation.status]
    return authority, status, relation.confidence


def _best_identity_status(values: Iterable[str]) -> str:
    order = {"unknown": 0, "observed": 1, "review_required": 2, "resolved": 3, "confirmed": 4, "verified": 5}
    return max(values, key=lambda value: order.get(value, 0), default="unknown")


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def _datetime(value: Any) -> datetime:
    if isinstance(value, datetime):
        return _as_utc(value)
    parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    return _as_utc(parsed)


def _floor_five_minutes(value: datetime) -> datetime:
    return _floor_minutes(value, 5)


def _floor_minutes(value: datetime, minutes: int) -> datetime:
    normalized = _as_utc(value)
    return normalized.replace(
        minute=normalized.minute - normalized.minute % minutes,
        second=0,
        microsecond=0,
    )


def _json(value: Any) -> str:
    return json.dumps(_jsonable(value), ensure_ascii=True, sort_keys=True, separators=(",", ":"))


def _jsonable(value: Any) -> Any:
    if isinstance(value, datetime):
        return _as_utc(value).isoformat()
    if isinstance(value, BaseModel):
        return value.model_dump(mode="json")
    if isinstance(value, Mapping):
        return {str(key): _jsonable(item) for key, item in value.items()}
    if isinstance(value, (list, tuple, set, frozenset)):
        return [_jsonable(item) for item in value]
    return value


def _dict(value: Any) -> dict[str, Any]:
    if isinstance(value, Mapping):
        return dict(value)
    if isinstance(value, str) and value:
        parsed = json.loads(value)
        return dict(parsed) if isinstance(parsed, Mapping) else {}
    return {}


def _list(value: Any) -> list[Any]:
    if isinstance(value, list):
        return value
    if isinstance(value, tuple):
        return list(value)
    if isinstance(value, str) and value:
        parsed = json.loads(value)
        return parsed if isinstance(parsed, list) else []
    return []


def _first_text(mapping: Mapping[str, Any], *keys: str) -> str | None:
    for key in keys:
        value = mapping.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


def _key(value: Any) -> str:
    normalized = _SLUG_RE.sub("-", str(value).casefold()).strip("-")
    return normalized[:160] or stable_fingerprint(str(value))[:16]


def _normalize_handle(value: Any) -> str:
    return str(value or "").strip().lstrip("@").casefold()[:64]


def _normalize_x_identity(value: Any) -> str:
    identity = str(value or "").strip().casefold()
    for prefix in ("https://x.com/", "https://twitter.com/", "x:", "twitter:"):
        if identity.startswith(prefix):
            identity = identity[len(prefix) :]
            break
    return _normalize_handle(identity.split("?", 1)[0].rstrip("/"))


def _iso_datetime(value: Any) -> str:
    return _datetime(value).isoformat()


def _bounded_text(value: Any, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _int(value: Any) -> int:
    try:
        return int(value or 0)
    except (TypeError, ValueError):
        return 0


def _float(value: Any) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def _optional_float(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _max_optional_float(*values: Any) -> float | None:
    usable = [number for value in values if (number := _optional_float(value)) is not None]
    return max(usable) if usable else None


def _bounded_float(value: Any, lower: float, upper: float) -> float:
    return max(lower, min(upper, _float(value)))
