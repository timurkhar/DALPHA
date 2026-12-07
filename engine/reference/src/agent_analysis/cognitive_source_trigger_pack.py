"""Assessment pack projection for authority-free source-cohort triggers."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass, replace
from datetime import datetime

from agent_analysis.alpha_story_policy import determine_temporal_attention_phase
from agent_analysis.cognitive.pure.meaning_pack import (
    MEANING_CONTEXT_ITEM_PREFIX,
    MEANING_CONTEXT_POLICY_VERSION,
    RELATION_ITEM_PREFIX,
)
from agent_analysis.cognitive.pure.pack_stations import (
    CENTRAL_POST_PREFIX,
    EXCERPT_MAX_CHARS,
    STATION_MARKET_AUTHORITIES,
    STATION_PREFIXES,
    STATION_RELATION_AUTHORITIES,
    STATION_RELATION_PREFIX,
    CentralPost,
    DisplayClass,
    PackStations,
    SourceDisplayPlan,
    StationAsset,
    central_post,
    central_post_item,
    copy_cluster_items,
    display_plan_ref,
    excerpt_items,
    history_digest_item,
    plan_source_display,
    recent_authors_item,
    select_station_assets,
    station_asset_candidates,
    ticker_collision_item,
    zone_summary_item,
)
from agent_analysis.cognitive.pure.stance_changes import STANCE_PREFIX
from agent_analysis.cognitive.pure.thread_anchors import (
    ANCHOR_PREFIX,
    ThreadAnchor,
    thread_anchor_item,
    thread_anchors,
)
from agent_analysis.cognitive_assessment_contract import (
    AssessmentEvidenceItemV1,
    AssessmentGraphPathV1,
    AssessmentPackV1,
    AssessmentRetrievalManifestV1,
    AssessmentSourceExcerptV1,
)
from agent_analysis.cognitive_assessment_pack import AssembleAssessmentPackV1, assemble_assessment_pack
from agent_analysis.cognitive_canonicalization import canonical_sha256
from agent_analysis.cognitive_coordinate_attention import CognitiveCoordinatePeerFlowV1
from agent_analysis.cognitive_observation_contract import CognitiveOwnerRefV1, CognitiveSubjectRefV1
from agent_analysis.cognitive_source_corpus import CognitiveAssessmentSourceCorpusV1, SourceCorpusItemV1
from agent_analysis.cognitive_source_trigger import CognitiveSourceTriggerReceiptV1


def source_trigger_owner_ref(receipt: CognitiveSourceTriggerReceiptV1) -> CognitiveOwnerRefV1:
    receipt = CognitiveSourceTriggerReceiptV1.model_validate(receipt)
    return CognitiveOwnerRefV1(
        authority="agent_graph.cognitive_source_trigger_receipt",
        contract=receipt.contract,
        object_id=receipt.trigger_id,
        version="cognitive_source_trigger_v1",
        fingerprint=receipt.trigger_fingerprint,
        event_at=receipt.event_cutoff_at,
        known_at=receipt.knowledge_cutoff_at,
    )


def source_trigger_subject_ref(receipt: CognitiveSourceTriggerReceiptV1) -> CognitiveSubjectRefV1:
    """Return the exact owner of the research scope, never an inferred asset."""

    receipt = CognitiveSourceTriggerReceiptV1.model_validate(receipt)
    if receipt.scope.scope_kind == "subject":
        assert receipt.scope.subject_ref is not None
        return receipt.scope.subject_ref
    scope_key = receipt.scope.scope_key()
    owner = CognitiveOwnerRefV1(
        authority="agent_graph.cognitive_source_cohort",
        contract="cognitive_source_trigger_scope_v1",
        object_id=f"source-cohort:{scope_key}",
        version="cognitive_source_cohort_v1",
        fingerprint=scope_key,
        event_at=receipt.event_cutoff_at,
        known_at=receipt.knowledge_cutoff_at,
    )
    label = (
        receipt.scope.normalized_ticker
        or (
            receipt.scope.semantic_coordinate.display_label
            if receipt.scope.semantic_coordinate is not None
            else None
        )
        or scope_key[:12]
    )
    return CognitiveSubjectRefV1(
        authority=owner.authority,
        subject_contract=owner.contract,
        subject_kind="source_cohort",
        subject_id=owner.object_id,
        subject_version=owner.version,
        identity_status="exact",
        exact_identity_refs=(owner,),
        unresolved_reasons=(f"asset_identity_not_asserted_for_discovery_scope:{label}",),
    )


@dataclass(frozen=True)
class SourceTriggerDisplay:
    """What one source-cohort pack and its provider selection show, decided once for both.

    ``plan`` omits history, noise and compressed overflow and ranks the rest;
    ``central`` is the story's central post; ``anchors`` are the loud research
    threads (attributed claims whose posts the plan never omits); claims whose
    every source lies in the history zone retain their own attributed items,
    while their raw posts stay omitted.
    """

    plan: SourceDisplayPlan
    central: CentralPost | None
    shown_claims: tuple[AssessmentEvidenceItemV1, ...]
    history_claims: tuple[AssessmentEvidenceItemV1, ...]
    blocked_handles: frozenset[str] = frozenset()
    anchors: tuple[ThreadAnchor, ...] = ()


def build_source_trigger_display(
    corpus: CognitiveAssessmentSourceCorpusV1,
    *,
    semantic_claims: tuple[AssessmentEvidenceItemV1, ...] = (),
    noise_classes: Mapping[str, DisplayClass] | None = None,
    blocked_handles: Iterable[str] = (),
    missing_reasons: Iterable[str] = (),
    first_call: CentralPost | None = None,
    first_call_ids: Iterable[str] = (),
    reputation: Mapping[str, int] | None = None,
    project_handles: Iterable[str] = (),
    trigger_after: datetime | None = None,
    in_play_assets: Iterable[tuple[str, str]] | None = None,
    fresh_source_item_ids: Iterable[str] = (),
) -> SourceTriggerDisplay:
    """Zones, noise, rank and central post of one source cohort (``cognitive.pure.pack_stations``)."""

    blocked = frozenset(str(handle).casefold().lstrip("@") for handle in blocked_handles)
    zones = plan_source_display(corpus).zones
    by_ref = {item.source_ref: item.source_item_id for item in corpus.source_items}
    shown: list[AssessmentEvidenceItemV1] = []
    history: list[AssessmentEvidenceItemV1] = []
    for claim in semantic_claims:
        cited = [by_ref[ref] for ref in claim.source_refs if ref in by_ref]
        if cited and all(zones.get(source_item_id) == "history" for source_item_id in cited):
            history.append(claim)
        else:
            shown.append(claim)
    carriers = {
        by_ref[ref]
        for claim in shown
        for ref in claim.source_refs
        if ref in by_ref and zones.get(by_ref[ref]) != "history"
    }
    central = central_post(corpus, first_call=first_call, blocked_handles=blocked)
    anchors = thread_anchors(
        corpus,
        zones=zones,
        classes=noise_classes,
        blocked_handles=blocked,
        central=central,
        reputation=reputation,
        project_handles=project_handles,
    )
    exempt = {
        *fresh_source_item_ids,
        *carriers,
        *((central.source_item_id,) if central is not None and central.source_item_id else ()),
        *(anchor.source_item_id for anchor in anchors if anchor.source_item_id is not None),
    }
    plan = plan_source_display(
        corpus,
        classes=noise_classes,
        exempt_ids=exempt,
        first_call_ids=first_call_ids,
        reputation=reputation,
        trigger_after=trigger_after,
        blocked_handles=blocked,
        missing_reasons=missing_reasons,
        in_play_assets=in_play_assets,
    )
    fresh_ids = set(fresh_source_item_ids)
    plan = replace(plan, order=tuple(sorted(plan.order, key=lambda source_id: source_id not in fresh_ids)))
    return SourceTriggerDisplay(
        plan=plan,
        central=central,
        shown_claims=tuple(shown),
        history_claims=tuple(history),
        blocked_handles=blocked,
        anchors=anchors,
    )


def build_source_trigger_assessment_pack(
    receipt: CognitiveSourceTriggerReceiptV1,
    corpus: CognitiveAssessmentSourceCorpusV1,
    *,
    graph_paths: tuple[AssessmentGraphPathV1, ...] = (),
    exploratory_graph_memory: tuple[AssessmentEvidenceItemV1, ...] = (),
    exploratory_graph_manifest: AssessmentRetrievalManifestV1 | None = None,
    semantic_claims: tuple[AssessmentEvidenceItemV1, ...] = (),
    semantic_claims_truncated: bool = False,
    market_facts: tuple[AssessmentEvidenceItemV1, ...] = (),
    market_candidates_truncated: bool = False,
    meaning_items: tuple[AssessmentEvidenceItemV1, ...] = (),
    meaning_manifest: AssessmentRetrievalManifestV1 | None = None,
    relation_items: tuple[AssessmentEvidenceItemV1, ...] = (),
    display: SourceTriggerDisplay | None = None,
    stations: PackStations | None = None,
) -> AssessmentPackV1:
    """Build a source-cohort pack through the canonical assessment assembler.

    ``display`` is the cohort's display decision (``build_source_trigger_display``,
    shared with the provider selection); without one every post is unread and
    no station input is used.  Excerpts come from the shown posts in rank
    order, the history zone becomes one digest item, and copy clusters and the
    central post become items.

    ``stations`` are the cohort's station facts (``cognitive.pure.pack_stations
    .build_pack_stations``): the call chain, fixed-horizon outcomes and the
    on-chain snapshot go to ``market_onchain_facts``; caller records, the token
    identity and the Project Brief go to ``other_evidence``; their refs fill
    the reputation, market, onchain, outcome and metadata manifests.

    ``meaning_items`` and ``meaning_manifest`` are the meaning combine's slice
    (``cognitive.pure.meaning_pack``): the manifest replaces the always-empty
    cohort ``memory`` manifest and the items become ``memory_items``.  Only a
    ``walpha_meaning_context_v1`` memory manifest that selects exactly its
    items' combine refs is accepted.

    ``relation_items`` are the combine's relation facts (``meaning_relation_items``);
    with the stations' creator and admitted-relationship items they become
    ``other_evidence`` and fill the ``relationship`` manifest.
    """

    receipt = CognitiveSourceTriggerReceiptV1.model_validate(receipt)
    corpus = CognitiveAssessmentSourceCorpusV1.model_validate(corpus)
    if receipt.disposition != "eligible":
        raise ValueError("source trigger assessment pack requires an eligible receipt")
    if receipt.source_corpus_id != corpus.corpus_id:
        raise ValueError("source trigger assessment pack requires its exact source corpus")
    if receipt.knowledge_cutoff_at != corpus.causal_cutoff_at:
        raise ValueError("source trigger assessment pack cutoff diverges from its source corpus")
    trigger_ref = source_trigger_owner_ref(receipt)
    subject_ref = source_trigger_subject_ref(receipt)
    if display is None:
        display = build_source_trigger_display(corpus, semantic_claims=semantic_claims)
    elif display.plan.cutoff != corpus.causal_cutoff_at or set(display.plan.zones) != {
        item.source_item_id for item in corpus.source_items
    }:
        raise ValueError("source trigger display plan belongs to another corpus")
    elif {claim.item_id for claim in (*display.shown_claims, *display.history_claims)} != {
        claim.item_id for claim in semantic_claims
    }:
        raise ValueError("source trigger display plan was built from other semantic claims")
    stations = stations or PackStations()
    measurement = receipt.coordinate_attention
    zone_posts, zone_accounts = _zone_counts(corpus, display.plan)
    evidence: list[AssessmentEvidenceItemV1] = [
        AssessmentEvidenceItemV1(
            item_id=f"source-cohort-count:{receipt.trigger_id}:sources",
            kind="deterministic_measurement",
            summary=(
                f"The exact source cohort contains {receipt.coalesced_source_count} source versions known at "
                f"this cutoff: {zone_posts['detail']} from the last 7 days, {zone_posts['compressed']} from 8 to "
                f"30 days, {zone_posts['history']} older."
            ),
            value=receipt.coalesced_source_count,
            unit="source_records",
            source_refs=(trigger_ref,),
        ),
        AssessmentEvidenceItemV1(
            item_id=f"source-cohort-count:{receipt.trigger_id}:actors",
            kind="deterministic_measurement",
            summary=(
                f"The exact source cohort contains {receipt.coalesced_author_count} independent canonical "
                f"actors known at this cutoff; accounts posting in the last 7 days: {zone_accounts['detail']}, "
                f"from 8 to 30 days: {zone_accounts['compressed']}, older: {zone_accounts['history']}."
            ),
            value=receipt.coalesced_author_count,
            unit="independent_actors",
            source_refs=(trigger_ref,),
        ),
    ]
    if receipt.readiness is not None:
        evidence.insert(0, AssessmentEvidenceItemV1(
            item_id=f"source-readiness:{receipt.trigger_id}",
            kind="deterministic_measurement",
            summary="; ".join(receipt.readiness.reasons),
            value=len(receipt.readiness.changed_source_item_ids),
            unit="changed_source_versions",
            source_refs=(trigger_ref, *(tuple(item.source_ref for item in corpus.source_items
                if item.source_item_id in receipt.readiness.changed_source_item_ids)[:19])),
        ))
    peer_evidence: list[AssessmentEvidenceItemV1] = []
    actor_keys: tuple[str, ...] = ()
    measurement_missingness: tuple[str, ...] = ()
    if measurement is not None:
        phase = receipt.temporal_attention or determine_temporal_attention_phase(
            current_independent_count=measurement.focus_current_actor_count,
            prior_independent_count=measurement.focus_prior_actor_count,
            fresh=True,
            previous_phase=None,
            forming_eligible=measurement.focus_current_actor_count >= 2,
            accelerating_eligible=False,
            resume_eligible=False,
            coverage=("partial" if measurement.coverage_status == "truncated_bounded_projection" else "complete"),
        )
        # A window measurement is not an event to order among the facts: it cites
        # the owner without its event time, like the display-plan items.
        attention_ref = _clock_free(trigger_ref)
        phase_refs = tuple(
            _clock_free(ref) for ref in (trigger_ref, receipt.temporal_predecessor_ref) if ref is not None
        )
        window = _window_words(measurement.window_seconds)
        # The attention owner counts only coordinate-labelled mentions inside its own
        # window; where that reads zero while accounts posted this week, say so.
        window_note = (
            f" The cohort had {zone_accounts['detail']} accounts posting in the last 7 days; "
            "this window counts only coordinate-labelled mentions."
            if measurement.focus_current_actor_count == 0 and zone_accounts["detail"] > 0
            else ""
        )
        evidence.append(
            AssessmentEvidenceItemV1(
                item_id=f"temporal-attention:{measurement.measurement_fingerprint}",
                kind="deterministic_measurement",
                summary=(
                    f"Temporal attention phase {phase.phase} for {measurement.focus.semantic_kind} "
                    f"{measurement.focus.display_label} over coordinate-labelled mentions in {window} windows; "
                    f"current independent actors {measurement.focus_current_actor_count}, prior independent "
                    f"actors {measurement.focus_prior_actor_count}, current sources "
                    f"{measurement.focus_current_source_count}, prior sources "
                    f"{measurement.focus_prior_source_count}; coverage {phase.coverage}; "
                    f"reasons {', '.join(phase.reason_codes)}.{window_note}"
                ),
                value=phase.phase,
                unit="temporal_attention_phase",
                source_refs=phase_refs,
            )
        )
        evidence.append(
            AssessmentEvidenceItemV1(
                item_id=measurement.measurement_id,
                kind="deterministic_measurement",
                summary=(
                    f"Coordinate-labelled mentions of {measurement.focus.semantic_kind} "
                    f"{measurement.focus.display_label} in the latest {window} window: current unique actors "
                    f"{measurement.focus_current_actor_count}, prior unique actors "
                    f"{measurement.focus_prior_actor_count}, current sources "
                    f"{measurement.focus_current_source_count}, prior sources "
                    f"{measurement.focus_prior_source_count}."
                ),
                source_refs=(attention_ref,),
            )
        )
        relational_peers = tuple(flow for flow in measurement.peer_flows if _has_relational_signal(flow))[:8]
        for flow in relational_peers:
            peer_evidence.append(
                AssessmentEvidenceItemV1(
                    item_id=f"{measurement.measurement_id}:peer:{flow.peer.stable_key()[:24]}",
                    kind="deterministic_measurement",
                    summary=(
                        f"Same-dimension peer {flow.peer.display_label} (coordinate-labelled mentions, "
                        f"{window} windows): focus-to-peer actors "
                        f"{flow.focus_to_peer_actor_count} (share {flow.focus_to_peer_share}), "
                        f"peer-to-focus actors {flow.peer_to_focus_actor_count} "
                        f"(share {flow.peer_to_focus_share}), current overlap "
                        f"{flow.current_overlap_actor_count} (ratio {flow.current_overlap_ratio}), "
                        f"peer new-actor share {flow.peer_new_actor_share}."
                    ),
                    source_refs=(attention_ref,),
                )
            )
        actor_keys = tuple(sorted(set((*measurement.current_actor_keys, *measurement.prior_actor_keys))))[:16]
        measurement_missingness = measurement.missingness
    changed_ids = set(receipt.readiness.changed_source_item_ids) if receipt.readiness is not None else set()
    source_excerpts = tuple(
        AssessmentSourceExcerptV1(source_ref=item.source_ref, text=item.full_text[:EXCERPT_MAX_CHARS])
        for item in sorted(excerpt_items(corpus, display.plan), key=lambda item: item.source_item_id not in changed_ids)
    )
    actor_evidence = _actor_display_evidence(corpus)
    semantic_evidence = _semantic_scope_evidence(receipt, corpus, trigger_ref)
    hint_assets = stations.assets or select_station_assets(station_asset_candidates(corpus))
    asset_hint_evidence, asset_hint_groups_truncated, asset_hint_refs_truncated = (
        _asset_hint_source_evidence(corpus, hint_assets)
    )
    if any(item.kind != "attributed_claim" for item in semantic_claims):
        raise ValueError("source cohort semantic memory requires attributed claims")
    claim_source_refs = {item.source_ref for item in corpus.source_items}
    if any(not any(ref in claim_source_refs for ref in claim.source_refs) for claim in semantic_claims):
        raise ValueError("source cohort semantic claim is not bound to its source corpus")
    if len(market_facts) > 20 or any(
        fact.kind != "deterministic_measurement"
        or not any(ref.authority == "public.token_market_snapshot" for ref in fact.source_refs)
        or not any(ref in claim_source_refs for ref in fact.source_refs)
        for fact in market_facts
    ):
        raise ValueError("source cohort market facts require an exact snapshot and corpus source")
    if any(
        (
            item.item_id.startswith(STATION_PREFIXES)
            and not any(ref.authority in STATION_MARKET_AUTHORITIES for ref in item.source_refs)
            and not item.item_id.startswith("station-identity:")
        )
        or (
            item.item_id.startswith("causal-outcome:")
            and not any(ref.authority == "public.social_call_outcome_job" for ref in item.source_refs)
        )
        or not item.item_id.startswith((*STATION_PREFIXES, "causal-outcome:"))
        for item in stations.market_items
    ):
        raise ValueError("source cohort station facts require their market or outcome owner ref")
    if any(
        not item.item_id.startswith(STATION_RELATION_PREFIX)
        or not any(ref.authority in STATION_RELATION_AUTHORITIES for ref in item.source_refs)
        for item in stations.relation_items
    ):
        raise ValueError("source cohort station relations require their relationship or snapshot owner ref")
    if any(
        not item.item_id.startswith(RELATION_ITEM_PREFIX)
        or item.kind not in {"attributed_claim", "deterministic_measurement"}
        for item in relation_items
    ):
        raise ValueError("source cohort relation items must be meaning relation claims or measurements")
    market_all = (*market_facts, *stations.market_items)[:20]
    plan_ref = display_plan_ref(corpus, display.plan)
    evidence.extend(semantic_evidence)
    changed_claim_refs = set(receipt.readiness.changed_claim_refs) if receipt.readiness is not None else set()
    selected_semantic_claims = tuple(sorted(
        (*display.shown_claims, *display.history_claims),
        key=lambda claim: claim.item_id not in changed_claim_refs,
    ))
    evidence.extend(selected_semantic_claims)
    # After the source claims, show what was trimmed and who posted: the central post, the
    # zone summary, the recent accounts not shown as posts, the other-token
    # collision, the history digest and the copy clusters.
    signal_evidence = tuple(
        item
        for item in (
            *((central_post_item(display.central, cutoff=corpus.causal_cutoff_at),) if display.central else ()),
            *(thread_anchor_item(anchor) for anchor in display.anchors),
            zone_summary_item(corpus, display.plan, plan_ref=plan_ref),
            recent_authors_item(corpus, display.plan, plan_ref=plan_ref),
            ticker_collision_item(corpus, display.plan, ticker=receipt.scope.normalized_ticker),
            history_digest_item(
                corpus,
                display.plan,
                plan_ref=plan_ref,
                statistics_only=True,
                blocked_handles=display.blocked_handles,
            ),
            *copy_cluster_items(corpus, display.plan),
        )
        if item is not None
    )
    selected_signal_evidence = signal_evidence[:max(0, 40 - len(evidence))]
    evidence.extend(selected_signal_evidence)
    station_all = (*stations.other_items, *stations.stance_items)
    selected_station_evidence = station_all[:max(0, 40 - len(evidence))]
    evidence.extend(selected_station_evidence)
    relation_all = (*stations.relation_items, *relation_items)
    selected_relation_evidence = relation_all[:max(0, 40 - len(evidence))]
    evidence.extend(selected_relation_evidence)
    selected_asset_hint_evidence = asset_hint_evidence[:max(0, 40 - len(evidence))]
    evidence.extend(selected_asset_hint_evidence)
    selected_peer_evidence = peer_evidence[:max(0, 40 - len(evidence))]
    evidence.extend(selected_peer_evidence)
    selected_actor_evidence = actor_evidence[:max(0, 40 - len(evidence))]
    evidence.extend(selected_actor_evidence)
    # Station actors (chain callers, measured profiles) are the names the model may use first.
    fallback_actors = tuple(
        sorted({item.canonical_actor_key or _display_actor_key(item) for item in corpus.source_items})
    )
    actor_keys = tuple(
        dict.fromkeys((*stations.actor_keys, *sorted(stations.profiled_actor_keys), *actor_keys, *fallback_actors))
    )[:16]
    manifests = _source_cohort_retrieval_manifests(
        receipt=receipt,
        subject_ref=subject_ref,
        trigger_ref=trigger_ref,
        corpus=corpus,
        graph_paths=graph_paths,
        semantic_claims=selected_semantic_claims,
        anchor_refs=tuple(
            item.source_refs[0]
            for item in selected_signal_evidence
            if item.item_id.startswith((CENTRAL_POST_PREFIX, ANCHOR_PREFIX))
        ),
        market_facts=market_facts,
        market_candidates_truncated=market_candidates_truncated,
        stations=stations,
        relation_refs=tuple(dict.fromkeys(item.source_refs[0] for item in selected_relation_evidence)),
        stance_refs=tuple(
            ref
            for item in selected_station_evidence
            if item.item_id.startswith(STANCE_PREFIX)
            for ref in item.source_refs
        ),
    )
    if exploratory_graph_manifest is not None:
        if exploratory_graph_manifest.layer != "exploratory_graph":
            raise ValueError("source cohort exploratory graph manifest has wrong layer")
        manifests = (*manifests, exploratory_graph_manifest)
    if meaning_manifest is not None:
        if meaning_manifest.layer != "memory" or meaning_manifest.policy_version != MEANING_CONTEXT_POLICY_VERSION:
            raise ValueError("source cohort memory manifest must be the walpha meaning context")
        if any(
            not item.item_id.startswith(MEANING_CONTEXT_ITEM_PREFIX)
            or item.kind not in {"attributed_claim", "deterministic_measurement"}
            for item in meaning_items
        ):
            raise ValueError("source cohort memory items must be meaning context claims or measurements")
        if meaning_manifest.selected_refs != tuple(item.source_refs[0] for item in meaning_items):
            raise ValueError("source cohort meaning items must match their memory manifest")
        manifests = tuple(manifest for manifest in manifests if manifest.layer != "memory")
    elif meaning_items:
        raise ValueError("source cohort meaning items require their memory manifest")
    missingness = (
        "source_trigger_has_no_material_or_attention_authority",
        "asset_identity_remains_unresolved" if receipt.scope.scope_kind == "discovery" else "material_not_required",
        *(("source_cohort_asset_hint_groups_truncated",) if asset_hint_groups_truncated else ()),
        *(("source_cohort_asset_hint_source_refs_truncated",) if asset_hint_refs_truncated else ()),
        *(("source_cohort_asset_hint_pack_capacity_truncated",)
          if len(selected_asset_hint_evidence) < len(asset_hint_evidence) else ()),
        *(("source_cohort_station_pack_capacity_truncated",)
          if len(selected_station_evidence) < len(station_all) else ()),
        *(("source_cohort_relation_pack_capacity_truncated",)
          if len(selected_relation_evidence) < len(relation_all) else ()),
        *(("source_cohort_station_market_capacity_truncated",)
          if len(market_all) < len(market_facts) + len(stations.market_items) else ()),
        *(("source_cohort_signal_pack_capacity_truncated",)
          if len(selected_signal_evidence) < len(signal_evidence) else ()),
        *display.plan.missing_reasons,
        *(("source_cohort_peer_pack_capacity_truncated",)
          if len(selected_peer_evidence) < len(peer_evidence) else ()),
        *(("source_cohort_actor_display_pack_capacity_truncated",)
          if len(selected_actor_evidence) < len(actor_evidence) else ()),
        *measurement_missingness,
        *(receipt.readiness.missingness if receipt.readiness is not None else ()),
        *(("semantic_source_claim_read_truncated",) if semantic_claims_truncated else ()),
        *(("source_cohort_market_candidate_pairs_truncated",) if market_candidates_truncated else ()),
    )

    def assemble(
        items: tuple[AssessmentEvidenceItemV1, ...],
        memory_manifest: AssessmentRetrievalManifestV1 | None,
    ) -> AssessmentPackV1:
        return assemble_assessment_pack(AssembleAssessmentPackV1(
            scope_kind="source_cohort",
            as_of=receipt.knowledge_cutoff_at,
            subject_refs=(subject_ref,),
            trigger_refs=(trigger_ref,),
            source_excerpts=source_excerpts,
            actor_keys=actor_keys,
            graph_paths=graph_paths,
            exploratory_graph_memory=exploratory_graph_memory,
            memory_items=items,
            market_onchain_facts=market_all,
            other_evidence=tuple(evidence),
            retrieval_manifests=(*manifests, *((memory_manifest,) if memory_manifest is not None else ())),
            missingness=missingness,
        ))

    return assemble(meaning_items, meaning_manifest)


def _display_actor_key(item: SourceCorpusItemV1) -> str:
    platform = "telegram" if item.native_source_ref.startswith("telegram:") else "x"
    return f"{platform}:{item.author.casefold().lstrip('@')}"


def _actor_display_evidence(
    corpus: CognitiveAssessmentSourceCorpusV1,
) -> tuple[AssessmentEvidenceItemV1, ...]:
    grouped: dict[tuple[str, str, str], list[CognitiveOwnerRefV1]] = {}
    for item in corpus.source_items:
        platform = "telegram" if item.native_source_ref.startswith("telegram:") else "x"
        canonical = item.canonical_actor_key or _display_actor_key(item)
        grouped.setdefault((canonical, platform, item.author), []).append(item.source_ref)
    result = []
    differing = [
        key for key in sorted(grouped) if key[0].split(":", 1)[-1].casefold() != key[2].strip().lstrip("@").casefold()
    ]
    for canonical, platform, display in differing[:16]:
        refs = tuple(dict.fromkeys(grouped[(canonical, platform, display)]))[:3]
        result.append(
            AssessmentEvidenceItemV1(
                item_id="actor-display:" + canonical_sha256(
                    {"canonical": canonical, "platform": platform, "display": display}
                ),
                kind="deterministic_measurement",
                summary=f"{canonical} is displayed as {display}.",
                value=display,
                unit=platform,
                source_refs=refs,
            )
        )
    return tuple(result)


def _clock_free(ref: CognitiveOwnerRefV1) -> CognitiveOwnerRefV1:
    return ref.model_copy(update={"event_at": None})


def _zone_counts(
    corpus: CognitiveAssessmentSourceCorpusV1, plan: SourceDisplayPlan
) -> tuple[dict[str, int], dict[str, int]]:
    """Posts and posting accounts per time zone of the display plan."""

    posts = {"detail": 0, "compressed": 0, "history": 0}
    accounts: dict[str, set[str]] = {"detail": set(), "compressed": set(), "history": set()}
    for item in corpus.source_items:
        zone = plan.zones[item.source_item_id]
        posts[zone] += 1
        accounts[zone].add(item.canonical_actor_key or _display_actor_key(item))
    return posts, {zone: len(values) for zone, values in accounts.items()}


def _window_words(seconds: int) -> str:
    if seconds % 3_600 == 0:
        hours = seconds // 3_600
        return "1-hour" if hours == 1 else f"{hours}-hour"
    return f"{seconds // 60}-minute"


def _semantic_scope_evidence(
    receipt: CognitiveSourceTriggerReceiptV1,
    corpus: CognitiveAssessmentSourceCorpusV1,
    trigger_ref: CognitiveOwnerRefV1,
) -> tuple[AssessmentEvidenceItemV1, ...]:
    exact_candidates = sorted(
        {
            f"{hint.chain_ref}:{hint.asset_address}"
            for item in corpus.source_items
            for hint in item.asset_hints
            if hint.exact_coordinate is not None
        }
    )
    ticker = receipt.scope.normalized_ticker
    coordinate = receipt.scope.semantic_coordinate
    label = ticker or (coordinate.display_label if coordinate is not None else receipt.scope.scope_key()[:12])
    kind = "ticker" if ticker else (coordinate.semantic_kind if coordinate is not None else "source_cohort")
    candidate_text = ", ".join(exact_candidates[:8]) if exact_candidates else "none"
    return (
        AssessmentEvidenceItemV1(
            item_id="semantic-scope:" + receipt.scope.scope_key(),
            kind="deterministic_measurement",
            # The one place that says a ticker or label never fixes a contract: the
            # per-item copies of this caveat were dropped from the facts below.
            summary=(
                f"Discussion scope: {kind} {label}. Exact contracts seen: {candidate_text}. A ticker or label "
                "connects discussion; it never proves which contract a post means."
            ),
            value=label,
            unit=kind,
            source_refs=(trigger_ref,),
        ),
    )


def _asset_hint_source_evidence(
    corpus: CognitiveAssessmentSourceCorpusV1,
    assets: tuple[StationAsset, ...],
) -> tuple[tuple[AssessmentEvidenceItemV1, ...], bool, bool]:
    """Attribute each station contract to the sources that carry it, without resolving identity."""

    stations = {asset.coordinate for asset in assets}
    grouped: dict[tuple[str, str], set[CognitiveOwnerRefV1]] = {}
    for item in corpus.source_items:
        for hint in item.asset_hints:
            if hint.exact_coordinate is not None:
                grouped.setdefault(hint.exact_coordinate, set()).add(item.source_ref)
    selected = sorted(item for item in grouped.items() if item[0] in stations)[:3]
    evidence = []
    refs_truncated = False
    for (chain, address), refs in selected:
        ordered_refs = tuple(
            sorted(refs, key=lambda ref: (ref.event_at or ref.known_at, ref.object_id), reverse=True)
        )
        refs_truncated |= len(ordered_refs) > 3
        evidence.append(AssessmentEvidenceItemV1(
            item_id="source-asset-hint:" + canonical_sha256({"chain": chain, "address": address}),
            kind="attributed_claim",
            summary=(
                f"Contract {chain}:{address} is attached to {len(ordered_refs)} source posts; "
                f"the {min(len(ordered_refs), 3)} newest are cited."
            ),
            source_refs=ordered_refs[:3],
        ))
    return tuple(evidence), len(stations) > len(selected), refs_truncated


_STATION_LAYERS = frozenset({"market", "onchain", "outcome", "metadata", "reputation"})
_STATION_FAILURES = (
    "station_read_unavailable",
    "station_deadline_exceeded",
    "station_render_failed",
    "station_pack_rejected",
    "station_mention_policy_unavailable",
)
_MANIFEST_SELECTED_CAP = 32


def _station_receipt(
    layer: str, candidates: tuple[CognitiveOwnerRefV1, ...], stations: PackStations
) -> str | None:
    """One per-layer receipt: empty with its reason, failed with its cause, or selected with its shortfall.

    A layer that selected every candidate and hit no failure has no line: its
    ``selected_refs`` and ``candidate_count`` are the receipt, and every manifest
    line reaches the provider prompt as a gap, so a healthy layer must not add one.
    """

    reasons = stations.layer_missing.get(layer, ())
    failure = next((reason for reason in reasons if reason.startswith(_STATION_FAILURES)), None)
    if candidates:
        truncated = len(candidates) > _MANIFEST_SELECTED_CAP
        if not truncated and failure is None:
            return None
        state = f"selected:candidates={len(candidates)}:selected={min(len(candidates), _MANIFEST_SELECTED_CAP)}"
        if truncated:
            state += ":truncated"
        if failure is not None:
            state += f":partial={failure}"
        return f"station_receipt:{layer}:{state}"[:1000]
    if failure is not None:
        return f"station_receipt:{layer}:failed:{failure}"[:1000]
    if layer not in stations.layer_refs:
        return f"station_receipt:{layer}:empty:station_not_read"
    return f"station_receipt:{layer}:empty:{reasons[0] if reasons else 'station_none_found'}"[:1000]


_V2_POLICIES = {
    "metadata": "cognitive_source_cohort_metadata_v2_asset_identity",
    "market": "cognitive_source_cohort_market_v2_chain",
    "onchain": "cognitive_source_cohort_onchain_v2_holder_snapshot",
    "actor": "cognitive_source_cohort_actor_v2_distinct_authors",
    "reputation": "cognitive_source_cohort_reputation_v2_participant_profile",
    "semantic": "cognitive_source_cohort_semantic_v2_claims",
    "outcome": "cognitive_source_cohort_outcome_v2_fixed_horizon",
    "relationship": "cognitive_source_cohort_relationship_v2_relations",
}


def _source_cohort_retrieval_manifests(
    *,
    receipt: CognitiveSourceTriggerReceiptV1,
    subject_ref: CognitiveSubjectRefV1,
    trigger_ref: CognitiveOwnerRefV1,
    corpus: CognitiveAssessmentSourceCorpusV1,
    graph_paths: tuple[AssessmentGraphPathV1, ...],
    semantic_claims: tuple[AssessmentEvidenceItemV1, ...],
    anchor_refs: tuple[CognitiveOwnerRefV1, ...],
    market_facts: tuple[AssessmentEvidenceItemV1, ...],
    market_candidates_truncated: bool,
    stations: PackStations,
    relation_refs: tuple[CognitiveOwnerRefV1, ...] = (),
    stance_refs: tuple[CognitiveOwnerRefV1, ...] = (),
) -> tuple[AssessmentRetrievalManifestV1, ...]:
    identity_refs = subject_ref.exact_identity_refs
    profile_refs = stations.layer_refs.get("reputation", ())
    latest_by_author: dict[str, CognitiveOwnerRefV1] = {}
    for item in sorted(corpus.source_items, key=lambda value: (value.published_at, value.source_item_id)):
        latest_by_author[item.canonical_actor_key or _display_actor_key(item)] = item.source_ref
    newest_first = sorted(latest_by_author.items(), key=lambda row: row[1].event_at or row[1].known_at, reverse=True)
    unprofiled = [ref for actor, ref in newest_first if actor.casefold() not in stations.profiled_actor_keys]
    selected_by_layer: dict[str, tuple[CognitiveOwnerRefV1, ...]] = {
        "identity": identity_refs,
        "metadata": stations.layer_refs.get("metadata", ()),
        "market": tuple(dict.fromkeys((
            *(ref for fact in market_facts for ref in fact.source_refs
              if ref.authority == "public.token_market_snapshot"),
            *stations.layer_refs.get("market", ()),
        ))),
        "onchain": stations.layer_refs.get("onchain", ()),
        "actor": tuple(dict.fromkeys((*profile_refs, *unprofiled)))[:16],
        "reputation": profile_refs,
        "semantic": tuple(dict.fromkeys((
            trigger_ref,
            *(ref for claim in semantic_claims for ref in claim.source_refs),
            *anchor_refs,
            *stance_refs,
        ))),
        "relationship": relation_refs,
        "graph": tuple(ref for path in graph_paths for ref in path.evidence_refs),
        "memory": (),
        "outcome": stations.layer_refs.get("outcome", ()),
    }
    manifests = []
    for layer in sorted(selected_by_layer):
        candidates = selected_by_layer[layer]
        selected = candidates[:_MANIFEST_SELECTED_CAP]
        manifests.append(
            AssessmentRetrievalManifestV1(
                layer=layer,
                policy_version=_V2_POLICIES.get(layer, f"cognitive_source_cohort_{layer}_v1"),
                cutoff=receipt.knowledge_cutoff_at,
                event_time_cutoff=receipt.event_cutoff_at,
                selected_refs=selected,
                cap=_MANIFEST_SELECTED_CAP,
                candidate_count=min(len(candidates), 33),
                truncated=len(candidates) > len(selected),
                missing_reasons=tuple(
                    dict.fromkeys(
                        (
                            *(
                                ()
                                if selected
                                else (
                                    f"{layer}_evidence_unavailable_for_source_cohort",
                                    *(("source_cohort_market_candidate_pairs_truncated",)
                                      if layer == "market" and market_candidates_truncated else ()),
                                )
                            ),
                            *(
                                (station_line,)
                                if layer in _STATION_LAYERS
                                and (station_line := _station_receipt(layer, candidates, stations)) is not None
                                else ()
                            ),
                            *(reason[:1000] for reason in stations.layer_missing.get(layer, ())),
                        )
                    )
                )[:50],
            )
        )
    return tuple(manifests)


def _has_relational_signal(flow: CognitiveCoordinatePeerFlowV1) -> bool:
    """Keep only peers connected by a source or an observed actor transition."""

    return any(
        int(getattr(flow, field, 0) or 0) > 0
        for field in (
            "shared_source_count",
            "current_overlap_actor_count",
            "focus_to_peer_actor_count",
            "peer_to_focus_actor_count",
        )
    )


__all__ = [
    "SourceTriggerDisplay",
    "build_source_trigger_assessment_pack",
    "build_source_trigger_display",
    "source_trigger_owner_ref",
    "source_trigger_subject_ref",
]
