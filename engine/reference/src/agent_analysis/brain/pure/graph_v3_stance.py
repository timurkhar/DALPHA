"""Stance observations and the invalidation rule of the deterministic stance graph.

``derive_stance_observations`` reads one immutable FreshFact and returns who took
which position on which subject, in which post, at which time.  ``plan_stance``
applies one observation to the stance runs of an (author, subject) pair.

A *run* is a stretch of time in which one author held one class of position on
one subject (SUPPORT or OPPOSE).  The rule is ours and involves no model:

* the same class extends the run, so promote -> call -> recommend never closes anything;
* the opposite class closes the open run at the new post time and opens a new one;
* an observation older than the pair's first run is inserted already closed at that run;
* an opposite observation inside a run that is already closed is skipped and counted,
  because splitting a settled run would rewrite history;
* neutral, question, banter, retweet and quoted context never open or close a run;
* a run is never deleted: the flips are the data.

Everything is pure and deterministic; the same fact planned twice yields the same runs.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import datetime
from typing import Final, Literal

from agent_analysis.brain.pure.graph_v3_schema import (
    MIN_CONFIDENCE,
    STANCE_ACTS,
    AliasLink,
    AuthoredPost,
    FactMeta,
    NodeRef,
    StanceClass,
    account_ref,
    alias_target,
    authored_posts,
    classify_event,
    classify_relation,
    edge_uuid,
    event_source_admitted,
    evidence_post_ids,
    node_ref,
    resolve_endpoint,
)
from agent_analysis.polling.fact_extract_schema import FactEntity, FreshFactExtractionV2

POST_ID_MEMORY: Final = 32
REASON_CHARS: Final = 160
_CONTRACT_KINDS: Final = frozenset({"mint", "evm_address", "asset"})
_UNUSABLE_RESOLUTIONS: Final = frozenset({"invalid", "ambiguous"})

PlanOutcome = Literal[
    "opened",
    "extended",
    "extended_back",
    "flipped",
    "inserted_closed",
    "duplicate",
    "skipped_late_opposite",
    "skipped_same_instant",
]


@dataclass(frozen=True)
class StanceObservation:
    """One author's position on one subject in one post."""

    author: NodeRef
    subject: NodeRef
    stance_class: StanceClass
    act: str
    valid_at: datetime
    post_id: str
    url: str
    reason: str
    confidence: float
    doubt: bool
    episode_key: str
    source_ref: str
    learned_at: datetime


@dataclass(frozen=True)
class StanceDerivation:
    observations: tuple[StanceObservation, ...]
    nodes: tuple[NodeRef, ...]
    aliases: tuple[AliasLink, ...]
    skipped: Mapping[str, int] = field(default_factory=dict)


@dataclass(frozen=True)
class StanceRun:
    """The full state of one STANCE relationship; every upsert writes it whole."""

    uuid: str
    author_key: str
    subject_key: str
    stance_class: StanceClass
    act: str
    valid_at: datetime
    invalid_at: datetime | None
    created_at: datetime
    expired_at: datetime | None
    last_seen_at: datetime
    post_count: int
    first_post_id: str
    last_post_id: str
    post_ids: tuple[str, ...]
    url: str
    reason: str
    confidence: float
    doubt: bool
    # The episode of the observation that defines ``valid_at``.  It is immutable in
    # meaning: a reader asking as of an earlier cutoff must find the run's first episode.
    episode_key: str
    last_episode_key: str
    source_ref: str

    @property
    def is_open(self) -> bool:
        return self.invalid_at is None


@dataclass(frozen=True)
class StancePlan:
    outcome: PlanOutcome
    # Full state of every run this observation created or changed.
    changed: tuple[StanceRun, ...]
    # The pair's runs after the plan, so the next observation of the pair sees them.
    runs_after: tuple[StanceRun, ...]


# --- derivation -------------------------------------------------------------


@dataclass
class _Candidate:
    author: NodeRef
    subject: NodeRef
    post: AuthoredPost
    classes: set[str]
    act: str
    reason: str
    confidence: float
    doubt: bool


def _reason(text: str) -> str:
    return " ".join(text.split())[:REASON_CHARS]


def bind_subject(
    entity: FactEntity,
    entities: Sequence[FactEntity],
    post_ids: frozenset[str],
    *,
    meta: FactMeta,
) -> tuple[NodeRef | None, tuple[AliasLink, ...], str | None]:
    """The node a stance ends on, plus the aliases proven by the same post.

    A ticker stays a ticker unless exactly one contract the same post names is
    attached to it; an alias-only subject (a bare mint) ends on the asset it names.
    """

    ref = node_ref(entity)
    if ref is None:
        return None, (), "subject_kind_not_a_node"
    if ref.kind in {"mint", "evm_address"}:
        target = alias_target(ref)
        if target is None:
            return None, (), "alias_subject_unresolved"
        return target, (alias_link(ref, target, meta),), None
    if ref.kind == "chain_account":
        return None, (), "alias_subject_unresolved"
    if ref.kind != "ticker":
        return ref, (), None
    contracts: dict[str, tuple[NodeRef, NodeRef]] = {}
    ticker_posts = evidence_post_ids(entity.evidence)
    rival_tickers = [
        (rival_ref.key, evidence_post_ids(rival.evidence))
        for rival in entities
        if rival.kind == "ticker" and (rival_ref := node_ref(rival)) is not None and rival_ref.key != ref.key
    ]
    for other in entities:
        if other.entity_role != "contract_identity" or other.kind not in _CONTRACT_KINDS:
            continue
        other_ref = node_ref(other)
        if other_ref is None:
            continue
        # Only an exact contract binds: an asset named without chain and address is a label.
        asset = other_ref if other_ref.kind == "asset" and other_ref.chain_ref else alias_target(other_ref)
        if asset is None:
            continue
        shared = ticker_posts & evidence_post_ids(other.evidence) & post_ids
        # A post naming two tickers and one contract does not say which one the contract belongs to.
        if shared and not any(shared & rival_posts for _key, rival_posts in rival_tickers):
            contracts[asset.key] = (asset, other_ref)
    if len(contracts) != 1:
        return ref, (), None
    ((asset, source),) = contracts.values()
    aliases = [alias_link(ref, asset, meta)]
    if source.key != asset.key:
        aliases.append(alias_link(source, asset, meta))
    return asset, tuple(aliases), None


def alias_link(alias: NodeRef, target: NodeRef, meta: FactMeta) -> AliasLink:
    return AliasLink(
        alias=alias,
        target=target,
        resolution="attributed_claim",
        source_ref=meta.source_ref,
        episode_key=meta.episode_key,
        seen_at=meta.learned_at,
    )


def derive_stance_observations(fact: FreshFactExtractionV2, meta: FactMeta) -> StanceDerivation:
    """Every admitted position in the fact, with the reason each other atom was left out."""

    skipped: Counter[str] = Counter()
    candidates: dict[tuple[str, str, str], _Candidate] = {}
    nodes: dict[str, NodeRef] = {}
    aliases: dict[tuple[str, str], AliasLink] = {}
    entities = list(fact.entities)

    def admit(
        *,
        subject_entity: FactEntity | None,
        evidence: Sequence,
        classification: tuple[StanceClass | None, bool],
        act: str,
        reason: str,
        confidence: float,
        required_author: NodeRef | None = None,
    ) -> None:
        if subject_entity is None:
            skipped["subject_unbound"] += 1
            return
        if subject_entity.entity_role != "primary_subject":
            skipped["subject_not_primary"] += 1
            return
        if subject_entity.confidence < MIN_CONFIDENCE or subject_entity.resolution_status in _UNUSABLE_RESOLUTIONS:
            skipped["subject_low_confidence"] += 1
            return
        stance_class, doubt = classification
        if stance_class is None:
            skipped["neutral"] += 1
            return
        posts, why = authored_posts(evidence)
        if why is not None:
            skipped[why] += 1
            return
        author = posts[0].author
        if required_author is not None and required_author.key != author.key:
            skipped["relation_source_not_author"] += 1
            return
        subject, links, why = bind_subject(subject_entity, entities, evidence_post_ids(evidence), meta=meta)
        if subject is None:
            skipped[why or "subject_kind_not_a_node"] += 1
            return
        nodes[subject.key] = subject
        nodes[author.key] = author
        for link in links:
            nodes[link.alias.key] = link.alias
            nodes[link.target.key] = link.target
            aliases[(link.alias.key, link.target.key)] = link
        for post in posts:
            key = (author.key, subject.key, post.post_id)
            existing = candidates.get(key)
            if existing is None:
                candidates[key] = _Candidate(
                    author=author,
                    subject=subject,
                    post=post,
                    classes={stance_class},
                    act=act,
                    reason=reason,
                    confidence=confidence,
                    doubt=doubt,
                )
                continue
            existing.classes.add(stance_class)
            existing.confidence = max(existing.confidence, confidence)
            if act in STANCE_ACTS:
                existing.act = act

    for event in fact.events:
        why = event_source_admitted(event)
        if why is not None:
            skipped[why] += 1
            continue
        if event.confidence < MIN_CONFIDENCE:
            skipped["event_low_confidence"] += 1
            continue
        admit(
            subject_entity=resolve_endpoint(entities, event.subject),
            evidence=event.evidence,
            classification=classify_event(event),
            act=event.event_type,
            reason=_reason(event.summary),
            confidence=event.confidence,
        )
    for relation in fact.relations:
        if relation.relation not in STANCE_ACTS:
            continue
        if not relation.authored or relation.source_mode in {"retweet", "news"}:
            skipped["relation_not_authored"] += 1
            continue
        if relation.confidence < MIN_CONFIDENCE:
            skipped["relation_low_confidence"] += 1
            continue
        source_entity = resolve_endpoint(entities, relation.source)
        source_ref = node_ref(source_entity) if source_entity is not None else account_ref(relation.source)
        if source_ref is None or source_ref.kind != "social_account":
            skipped["relation_source_not_author"] += 1
            continue
        admit(
            subject_entity=resolve_endpoint(entities, relation.target),
            evidence=relation.evidence,
            classification=classify_relation(relation),
            act=relation.relation,
            reason=_reason(f"{relation.source} {relation.relation} {relation.target}"),
            confidence=relation.confidence,
            required_author=source_ref,
        )

    observations: list[StanceObservation] = []
    for (_author, _subject, _post), candidate in candidates.items():
        if len(candidate.classes) != 1:
            skipped["conflicting_stance_atoms"] += 1
            continue
        (stance_class,) = candidate.classes
        observations.append(
            StanceObservation(
                author=candidate.author,
                subject=candidate.subject,
                stance_class=stance_class,  # type: ignore[arg-type]
                act=candidate.act,
                valid_at=candidate.post.posted_at,
                post_id=candidate.post.post_id,
                url=candidate.post.url,
                reason=candidate.reason,
                confidence=candidate.confidence,
                doubt=candidate.doubt,
                episode_key=meta.episode_key,
                source_ref=meta.source_ref,
                learned_at=meta.learned_at,
            )
        )
    observations.sort(key=lambda item: (item.valid_at, item.post_id, item.author.key, item.subject.key))
    return StanceDerivation(
        observations=tuple(observations),
        nodes=tuple(sorted(nodes.values(), key=lambda node: node.key)),
        aliases=tuple(sorted(aliases.values(), key=lambda link: (link.alias.key, link.target.key))),
        skipped=dict(sorted(skipped.items())),
    )


# --- the invalidation rule --------------------------------------------------


def _new_run(
    observation: StanceObservation,
    *,
    graph_id: str,
    invalid_at: datetime | None = None,
) -> StanceRun:
    return StanceRun(
        uuid=edge_uuid(
            graph_id,
            "STANCE",
            observation.author.key,
            observation.subject.key,
            observation.stance_class,
            observation.post_id,
        ),
        author_key=observation.author.key,
        subject_key=observation.subject.key,
        stance_class=observation.stance_class,
        act=observation.act,
        valid_at=observation.valid_at,
        invalid_at=invalid_at,
        created_at=observation.learned_at,
        # A run that is born closed is known to be closed from the moment it is known at all.
        expired_at=observation.learned_at if invalid_at is not None else None,
        last_seen_at=observation.valid_at,
        post_count=1,
        first_post_id=observation.post_id,
        last_post_id=observation.post_id,
        post_ids=(observation.post_id,),
        url=observation.url,
        reason=observation.reason,
        confidence=observation.confidence,
        doubt=observation.doubt,
        episode_key=observation.episode_key,
        last_episode_key=observation.episode_key,
        source_ref=observation.source_ref,
    )


def _extend(run: StanceRun, observation: StanceObservation) -> StanceRun:
    latest = observation.valid_at >= run.last_seen_at
    return replace(
        run,
        last_seen_at=max(run.last_seen_at, observation.valid_at),
        post_count=run.post_count + 1,
        last_post_id=observation.post_id if latest else run.last_post_id,
        last_episode_key=observation.episode_key if latest else run.last_episode_key,
        post_ids=(*run.post_ids, observation.post_id)[-POST_ID_MEMORY:],
    )


def _extend_back(run: StanceRun, observation: StanceObservation) -> StanceRun:
    """The same stance was held earlier than the run's first post: the run began earlier."""

    return replace(
        run,
        act=observation.act,
        valid_at=observation.valid_at,
        first_post_id=observation.post_id,
        url=observation.url,
        reason=observation.reason,
        confidence=observation.confidence,
        doubt=observation.doubt,
        episode_key=observation.episode_key,
        post_count=run.post_count + 1,
        post_ids=(*run.post_ids, observation.post_id)[-POST_ID_MEMORY:],
    )


def _close(run: StanceRun, observation: StanceObservation) -> StanceRun:
    return replace(run, invalid_at=observation.valid_at, expired_at=observation.learned_at)


def plan_stance(
    observation: StanceObservation,
    runs: Iterable[StanceRun],
    *,
    graph_id: str,
) -> StancePlan:
    """Apply one observation to the runs of its (author, subject) pair."""

    author, subject = observation.author.key, observation.subject.key
    pair = sorted(
        (run for run in runs if run.author_key == author and run.subject_key == subject),
        key=lambda run: (run.valid_at, run.uuid),
    )
    if any(observation.post_id in run.post_ids for run in pair):
        return StancePlan("duplicate", (), tuple(pair))
    at = observation.valid_at
    predecessor = next((run for run in reversed(pair) if run.valid_at <= at), None)
    if predecessor is not None and predecessor.invalid_at is not None and at >= predecessor.invalid_at:
        # Runs are contiguous by construction; a gap only means the predecessor does not cover this instant.
        predecessor = None
    successor = next((run for run in pair if run.valid_at > at), None)

    def result(outcome: PlanOutcome, *changed: StanceRun) -> StancePlan:
        by_uuid = {run.uuid: run for run in pair}
        for run in changed:
            by_uuid[run.uuid] = run
        after = tuple(sorted(by_uuid.values(), key=lambda run: (run.valid_at, run.uuid)))
        return StancePlan(outcome, tuple(changed), after)

    if predecessor is None:
        if successor is None:
            return result("opened", _new_run(observation, graph_id=graph_id))
        if successor.stance_class == observation.stance_class:
            return result("extended_back", _extend_back(successor, observation))
        return result(
            "inserted_closed",
            _new_run(observation, graph_id=graph_id, invalid_at=successor.valid_at),
        )
    if predecessor.stance_class == observation.stance_class:
        return result("extended", _extend(predecessor, observation))
    if predecessor.valid_at == at:
        return result("skipped_same_instant")
    if not predecessor.is_open:
        return result("skipped_late_opposite")
    return result(
        "flipped",
        _close(predecessor, observation),
        _new_run(observation, graph_id=graph_id),
    )


class StanceBook:
    """The runs of every (author, subject) pair a batch touches, planned one observation at a time."""

    def __init__(self, runs: Iterable[StanceRun] = (), *, graph_id: str) -> None:
        self.graph_id = graph_id
        self._pairs: dict[tuple[str, str], tuple[StanceRun, ...]] = {}
        for run in runs:
            key = (run.author_key, run.subject_key)
            self._pairs[key] = (*self._pairs.get(key, ()), run)
        self._changed: dict[str, StanceRun] = {}
        self.outcomes: Counter[str] = Counter()

    def apply(self, observation: StanceObservation) -> StancePlan:
        key = (observation.author.key, observation.subject.key)
        plan = plan_stance(observation, self._pairs.get(key, ()), graph_id=self.graph_id)
        self._pairs[key] = plan.runs_after
        for run in plan.changed:
            self._changed[run.uuid] = run
        self.outcomes[plan.outcome] += 1
        return plan

    def apply_many(self, observations: Iterable[StanceObservation]) -> tuple[tuple[StanceRun, ...], Counter[str]]:
        """Plan several observations in order.

        Returns the final state of every run they touched, and how many observations ended in each outcome.
        """

        touched: dict[str, StanceRun] = {}
        outcomes: Counter[str] = Counter()
        for observation in observations:
            plan = self.apply(observation)
            outcomes[plan.outcome] += 1
            for run in plan.changed:
                touched[run.uuid] = run
        # A run may have been changed again by a later observation of the same batch.
        runs = tuple(
            sorted(
                (self._changed[uuid] for uuid in touched),
                key=lambda run: (run.valid_at, run.uuid),
            )
        )
        return runs, outcomes

    def checkpoint(self) -> tuple[dict[tuple[str, str], tuple[StanceRun, ...]], dict[str, StanceRun], Counter[str]]:
        """A copy of the book, so a fact whose graph write failed can be planned again from before it."""

        return dict(self._pairs), dict(self._changed), Counter(self.outcomes)

    def restore(
        self, state: tuple[dict[tuple[str, str], tuple[StanceRun, ...]], dict[str, StanceRun], Counter[str]]
    ) -> None:
        self._pairs, self._changed, self.outcomes = dict(state[0]), dict(state[1]), Counter(state[2])

    @property
    def changed(self) -> tuple[StanceRun, ...]:
        """The final state of every run created or changed so far, in a stable order."""

        return tuple(sorted(self._changed.values(), key=lambda run: (run.valid_at, run.uuid)))


__all__ = [
    "POST_ID_MEMORY",
    "StanceBook",
    "PlanOutcome",
    "StanceDerivation",
    "StanceObservation",
    "StancePlan",
    "StanceRun",
    "alias_link",
    "bind_subject",
    "derive_stance_observations",
    "plan_stance",
]
