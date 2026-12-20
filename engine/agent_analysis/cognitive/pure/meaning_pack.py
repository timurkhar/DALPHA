"""The meaning combine's subject slice as items of the assessment pack's ``memory`` layer.

``meaning_pack_slice`` turns the policy-filtered ``subject_context`` of one or
more subjects (``meaning_policy.subject_slice(..., support=True)``) into
``AssessmentEvidenceItemV1`` items and one ``AssessmentRetrievalManifestV1``
with ``layer="memory"`` and ``policy_version="walpha_meaning_context_v1"``.  It
is pure: no storage, no clock, no provider.  The existing pack contract carries
it unchanged; there is no new layer, field or table.

What becomes an item
--------------------
- A direct (``hops`` 1) STRONG parent whose basis is an on-chain provider fact
  (``deterministic_measurement``: "PONS launched via bonk.").  The slice never
  carries a token's default containment (``launched via pump``, ``on Solana``;
  ``meaning_policy.is_default_containment``), so a token that did launch on pump
  has no such item and its copycat on another launchpad has one.
- A direct STRONG parent claimed by at least ``STRONG_CLAIM_MIN_ACTORS``
  accounts and not disputed (``attributed_claim``: "PONS is said to be launched
  on UsePaid.").
- ``leadClaim``: the most corroborated claim about the subject in the window
  (``attributed_claim``), naming at most ``MAX_HANDLES_SHOWN`` of its accounts.
- ``first``: the earliest of the subject's own posts in the read
  (``attributed_claim``), naming its accounts.
- ``change``: the window change against the family's own baseline
  (``deterministic_measurement``; the value is the lift).  A family at its usual
  level has no change item: only "first seen", "gained a new link", "picking
  up" and "quieter" are told.
- ``tone``: the window tone of the claims about the subject itself, with the
  FreshFact risk tags on at least ``TONE_MIN_TAG_POSTS`` posts
  (``deterministic_measurement``; the value is the negative share).
MEDIUM parents, parents known only from post labels, farther parents and
lateral links (``mentionedWith``, the ``created_by`` creator among them) are
never items.

Wording
-------
Summaries carry no account or post count and no "on-chain" or method word:
the count sits in ``value`` and the basis in ``kind``.  The subject is named by
its family label; when two subjects of one slice share a label, each name adds
its short contract (``$PONS (7xKX...pump)``), or its full contract where the
short forms collide, so two tokens behind one ticker are never read as one.  A
window length ("in the last 12 hours") is a duration, not a count.

Clocks and refs
---------------
Every item's first source ref is the combine's own ref
(``authority="walpha.meaning_combine"``, ``object_id`` the item id,
``fingerprint`` the sha256 of the context row it came from), dated by the
latest supporting post at or before ``event_cutoff`` and known at the latest
supporting ``knownAt`` at or before ``cutoff``, never before its event.  The
corpus source refs of the supporting posts in ``corpus_refs`` follow: the
newest ``MAX_CORPUS_REFS`` of them, the oldest for ``first``.  An item whose support lies only after
``event_cutoff`` is dropped.  Ids are stable: the item kind plus a digest of
the family and the item's own key (``meaning-context:parent:<sha16>``).

Manifest
--------
At most ``MEANING_CONTEXT_CAP`` items, in round order: lead claims, on-chain
parents, claimed parents, first posts, changes, tones, the subjects' order
within each kind.  ``candidate_count`` follows LIMIT+1 semantics over the
qualifying items.  A caller's failures (``NO_COMBINE_REF``,
``READ_UNAVAILABLE``, ``READ_TRUNCATED``, ``SLICE_FAILED``, ``PACK_REJECTED``)
arrive as ``missing_reasons``; the slice adds ``SUBJECT_NOT_IN_GRAPH`` when no
subject has a family and ``NO_QUALIFYING_ITEMS`` when a found family yields no
item.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from agent_analysis.cognitive.pure.meaning_compose import TONE_MIN_TAG_POSTS
from agent_analysis.cognitive.pure.meaning_graph import (
    ADDRESS_KEY_PREFIXES,
    COMENTION_PREDICATE,
    MEANING_CORE_VERSION,
    MEDIUM,
    SEED_MIN_LIFT,
    STRONG,
    STRONG_CLAIM_MIN_ACTORS,
    clean_text,
    predicate_human,
)
from agent_analysis.cognitive_assessment_contract import AssessmentEvidenceItemV1, AssessmentRetrievalManifestV1
from agent_analysis.cognitive_canonicalization import canonical_sha256
from agent_analysis.cognitive_observation_contract import CognitiveOwnerRefV1

MEANING_CONTEXT_POLICY_VERSION = "walpha_meaning_context_v2"
MEANING_COMBINE_AUTHORITY = "walpha.meaning_combine"
MEANING_CONTEXT_ITEM_PREFIX = "meaning-context:"
MEANING_CONTEXT_CAP = 8
MAX_CORPUS_REFS = 3
"""Corpus sources cited per item, besides the combine's own ref.

A corpus ref serializes to about 300 characters, so eight items citing the 19
the contract allows would nearly double a small pack and push a large one into
compaction, which cuts source excerpts first.  Three name the evidence; the
combine's ref dates and fingerprints the whole support.
"""
SUMMARY_MAX_CHARS = 300
MAX_HANDLES_SHOWN = 3
OFFERED_HOPS = 1

NO_COMBINE_REF = "meaning_context_no_combine_ref"
SUBJECT_NOT_IN_GRAPH = "meaning_context_subject_not_in_graph"
READ_UNAVAILABLE = "meaning_context_read_unavailable"
READ_TRUNCATED = "meaning_context_read_truncated"
NO_QUALIFYING_ITEMS = "meaning_context_no_qualifying_items"
SLICE_FAILED = "meaning_context_slice_failed"
"""The read succeeded but composing the slice failed (a fault, never a data condition)."""
PACK_REJECTED = "meaning_context_pack_rejected"
"""The source trigger rebuilt the pack without meaning items because the pack, selection or job refused them."""
PACK_BUDGET = "meaning_context_pack_budget"
"""Items were cut because the pack had no room for them without compacting its other context."""
MAX_MISSING_REASONS = 50

RELATION_CONTRACT = "walpha_meaning_relations_v1"
RELATION_ITEM_PREFIX = "meaning-relation:"
RELATION_CAP = 6
RELATION_MIN_ACTORS = 2
"""Accounts a lateral link needs before it is offered as a relation."""
RELATION_NAMED_KINDS = frozenset(
    {"project", "launchpad", "network", "ecosystem", "ticker", "organization", "platform", "community"}
)
"""Family kinds a co-mention may join: an unknown, wallet, mint or narrative label is not a named family."""

STATED_VERBS: Mapping[str, str] = {
    "launched_on": "launched on",
    "launched_via": "launched via",
    "migrated_to": "migrated to",
    "deployed_on": "is deployed on",
    "built_on": "is built on",
    "part_of": "is part of",
    "on_chain": "is on",
}
"""A containment fact after the subject; another predicate reads as ``predicate_human``."""
REPORTED_VERBS: Mapping[str, str] = {
    "launched_on": "is said to be launched on",
    "launched_via": "is said to be launched via",
    "migrated_to": "is said to have migrated to",
    "deployed_on": "is said to be deployed on",
    "built_on": "is said to be built on",
    "part_of": "is said to be part of",
    "on_chain": "is said to be on",
}
"""A containment claim by accounts, attributed without method words."""

_KIND_ROUNDS = ("lead-claim", "onchain_parent", "claim_parent", "first", "change", "tone")


@dataclass(frozen=True)
class _Candidate:
    round: int
    subject: int
    position: int
    kind: str
    evidence_kind: str
    family: str
    key: object
    summary: str
    value: str | int | float | None
    unit: str | None
    support: tuple[Mapping[str, Any], ...]
    row: Mapping[str, Any]


def meaning_pack_slice(
    context: Mapping[str, Any] | Sequence[Mapping[str, Any]],
    *,
    corpus_refs: Mapping[str, CognitiveOwnerRefV1],
    cutoff: datetime,
    event_cutoff: datetime,
    missing_reasons: Iterable[str] = (),
) -> tuple[tuple[AssessmentEvidenceItemV1, ...], AssessmentRetrievalManifestV1]:
    """Items and the ``memory`` manifest for one or more subject slices (module docstring).

    ``context`` is one slice or a sequence of them, in the caller's subject
    order; ``corpus_refs`` maps an X post id to the corpus source ref of that
    post.  ``cutoff`` is the pack's knowledge cutoff and ``event_cutoff`` its
    event cutoff.
    """

    known_cutoff, event_bound = _utc(cutoff), _utc(event_cutoff)
    if event_bound > known_cutoff:
        raise ValueError("meaning pack event cutoff cannot follow its knowledge cutoff")
    reasons = list(dict.fromkeys(text for text in (str(reason).strip() for reason in missing_reasons) if text))
    slices = [context] if isinstance(context, Mapping) else [row for row in context if isinstance(row, Mapping)]
    found: dict[str, Mapping[str, Any]] = {}
    for row in slices:
        family = str(row.get("familyKey") or "").strip()
        if family and family not in found:
            found[family] = row
    if slices and not found:
        reasons.append(SUBJECT_NOT_IN_GRAPH)
    names = _subject_names(found)
    candidates = sorted(
        (
            candidate
            for index, (family, row) in enumerate(found.items())
            for candidate in _candidates(row, family, index, names[family])
        ),
        key=lambda candidate: (candidate.round, candidate.subject, candidate.position),
    )
    items: list[AssessmentEvidenceItemV1] = []
    for candidate in candidates:
        item = _item(candidate, corpus_refs, known_cutoff, event_bound)
        if item is not None:
            items.append(item)
    if found and not items:
        reasons.append(NO_QUALIFYING_ITEMS)
    selected = tuple(items[:MEANING_CONTEXT_CAP])
    candidate_count = min(len(items), MEANING_CONTEXT_CAP + 1)
    manifest = AssessmentRetrievalManifestV1(
        layer="memory",
        policy_version=MEANING_CONTEXT_POLICY_VERSION,
        cutoff=known_cutoff,
        event_time_cutoff=event_bound,
        selected_refs=tuple(item.source_refs[0] for item in selected),
        cap=MEANING_CONTEXT_CAP,
        candidate_count=candidate_count,
        truncated=candidate_count == MEANING_CONTEXT_CAP + 1,
        missing_reasons=tuple(dict.fromkeys(reason[:1000] for reason in reasons))[:MAX_MISSING_REASONS],
    )
    return selected, manifest


def meaning_pack_budget(
    items: tuple[AssessmentEvidenceItemV1, ...],
    manifest: AssessmentRetrievalManifestV1,
    keep: int,
) -> tuple[tuple[AssessmentEvidenceItemV1, ...], AssessmentRetrievalManifestV1]:
    """The slice cut to its first ``keep`` items because the pack has no room for the rest.

    The manifest keeps LIMIT+1 semantics at the cut: its cap becomes ``keep``
    and it reports that more existed; with nothing kept it selects nothing.
    ``PACK_BUDGET`` records how many were kept of how many.
    """

    keep = max(0, min(int(keep), len(items)))
    if keep == len(items):
        return items, manifest
    kept = tuple(items[:keep])
    reason = f"{PACK_BUDGET}:kept={keep}:available={len(items)}"
    cap, candidate_count = (keep, keep + 1) if keep else (manifest.cap, 0)
    return kept, AssessmentRetrievalManifestV1(
        layer=manifest.layer,
        policy_version=manifest.policy_version,
        cutoff=manifest.cutoff,
        event_time_cutoff=manifest.event_time_cutoff,
        selected_refs=tuple(item.source_refs[0] for item in kept),
        cap=cap,
        candidate_count=candidate_count,
        truncated=candidate_count == cap + 1,
        missing_reasons=tuple(dict.fromkeys((*manifest.missing_reasons, reason)))[:MAX_MISSING_REASONS],
    )


def meaning_relation_items(
    context: Mapping[str, Any] | Sequence[Mapping[str, Any]],
    *,
    corpus_refs: Mapping[str, CognitiveOwnerRefV1],
    cutoff: datetime,
    event_cutoff: datetime,
) -> tuple[AssessmentEvidenceItemV1, ...]:
    """Relation facts of one or more subject slices (``support=True``), at most ``RELATION_CAP``.

    - ``relation``: a lateral claim edge that is STRONG or MEDIUM, undisputed and
      claimed by at least ``RELATION_MIN_ACTORS`` accounts ("Accounts describe
      SI derived from Government AI Integration.", ``attributed_claim``); or a
      co-mention by at least that many accounts between two named families
      ("Pons and Stonk are mentioned together.", ``deterministic_measurement``).
    - ``children``: the moving tokens under a launchpad, project or chain
      ("Tokens moving under Stonk: $JOLLY.", ``deterministic_measurement``).

    Every count sits in ``value``.  Ids and refs follow the memory items
    (``meaning-relation:<kind>:<sha16>``; the first ref is the combine's own,
    contract ``walpha_meaning_relations_v1``); a link whose support lies only
    after ``event_cutoff`` is dropped.
    """

    known_cutoff, event_bound = _utc(cutoff), _utc(event_cutoff)
    if event_bound > known_cutoff:
        raise ValueError("meaning pack event cutoff cannot follow its knowledge cutoff")
    slices = [context] if isinstance(context, Mapping) else [row for row in context if isinstance(row, Mapping)]
    found: dict[str, Mapping[str, Any]] = {}
    for row in slices:
        family = str(row.get("familyKey") or "").strip()
        if family and family not in found:
            found[family] = row
    names = _subject_names(found)
    candidates = sorted(
        (
            candidate
            for index, (family, row) in enumerate(found.items())
            for candidate in _relation_candidates(row, family, index, names[family])
        ),
        key=lambda candidate: (candidate.round, candidate.subject, candidate.position),
    )
    items: list[AssessmentEvidenceItemV1] = []
    seen: set[str] = set()
    for candidate in candidates:
        item = _item(
            candidate, corpus_refs, known_cutoff, event_bound, prefix=RELATION_ITEM_PREFIX, contract=RELATION_CONTRACT
        )
        if item is not None and item.item_id not in seen:
            seen.add(item.item_id)
            items.append(item)
    return tuple(items[:RELATION_CAP])


def _relation_candidates(row: Mapping[str, Any], family: str, index: int, name: str) -> list[_Candidate]:
    found: list[_Candidate] = []
    laterals = [entry for entry in row.get("mentionedWith") or () if isinstance(entry, Mapping)]
    for position, entry in enumerate(laterals):
        label = clean_text(entry.get("label"))
        predicate = str(entry.get("predicate") or "").strip().casefold()
        actors = _count(entry.get("actors"))
        if not label or not predicate or entry.get("disputed") or actors < RELATION_MIN_ACTORS:
            continue
        support = tuple(item for item in entry.get("support") or () if isinstance(item, Mapping))
        if predicate == COMENTION_PREDICATE:
            if str(entry.get("kind") or "").casefold() not in RELATION_NAMED_KINDS:
                continue
            found.append(
                _Candidate(
                    round=1,
                    subject=index,
                    position=position,
                    kind="relation",
                    evidence_kind="deterministic_measurement",
                    family=family,
                    key=(predicate, str(entry.get("key") or "")),
                    summary=f"{name} and {label} are mentioned together.",
                    value=actors,
                    unit="accounts",
                    support=support,
                    row=entry,
                )
            )
        elif entry.get("strength") in {STRONG, MEDIUM}:
            source, target = (label, name) if entry.get("relatedIsSource") else (name, label)
            found.append(
                _Candidate(
                    round=0,
                    subject=index,
                    position=position,
                    kind="relation",
                    evidence_kind="attributed_claim",
                    family=family,
                    key=(predicate, str(entry.get("key") or ""), bool(entry.get("relatedIsSource"))),
                    summary=f"Accounts describe {source} {predicate_human(predicate)} {target}.",
                    value=actors,
                    unit="accounts",
                    support=support,
                    row=entry,
                )
            )
    children = [entry for entry in row.get("children") or () if isinstance(entry, Mapping) and entry.get("label")]
    if children:
        labels = ", ".join(clean_text(entry.get("label")) for entry in children)
        support = tuple(item for entry in children for item in entry.get("support") or () if isinstance(item, Mapping))
        found.append(
            _Candidate(
                round=2,
                subject=index,
                position=0,
                kind="children",
                evidence_kind="deterministic_measurement",
                family=family,
                key=tuple(str(entry.get("key") or "") for entry in children),
                summary=f"Tokens moving under {name}: {labels}.",
                value=len(children),
                unit="tokens",
                support=support,
                row={"children": children},
            )
        )
    return found


# --------------------------------------------------------------------------- candidates


def _candidates(row: Mapping[str, Any], family: str, index: int, name: str) -> list[_Candidate]:
    found: list[_Candidate] = []

    def add(
        round_name: str,
        position: int,
        kind: str,
        evidence_kind: str,
        key: object,
        summary: str,
        value: str | int | float | None,
        unit: str | None,
        source: Mapping[str, Any],
    ) -> None:
        support = tuple(entry for entry in source.get("support") or () if isinstance(entry, Mapping))
        found.append(
            _Candidate(
                round=_KIND_ROUNDS.index(round_name),
                subject=index,
                position=position,
                kind=kind,
                evidence_kind=evidence_kind,
                family=family,
                key=key,
                summary=summary,
                value=value,
                unit=unit,
                support=support,
                row=source,
            )
        )

    for position, parent in enumerate(row.get("parents") or ()):
        if not isinstance(parent, Mapping) or parent.get("hops") != OFFERED_HOPS or parent.get("strength") != STRONG:
            continue
        label = clean_text(parent.get("label"))
        predicate = str(parent.get("predicate") or "").strip().casefold()
        if not label or not predicate:
            continue
        key = (predicate, str(parent.get("key") or ""))
        if parent.get("source") == "onchain":
            verb = STATED_VERBS.get(predicate) or predicate_human(predicate)
            add("onchain_parent", position, "parent", "deterministic_measurement", key, f"{name} {verb} {label}.",
                None, None, parent)
        elif parent.get("source") == "claim" and not parent.get("disputed"):
            actors = _count(parent.get("actors"))
            if actors >= STRONG_CLAIM_MIN_ACTORS:
                verb = REPORTED_VERBS.get(predicate) or f"is said to be {predicate_human(predicate)}"
                add("claim_parent", position, "parent", "attributed_claim", key, f"{name} {verb} {label}.",
                    actors, "accounts", parent)
    lead = row.get("leadClaim")
    said = clean_text(lead.get("summary")) if isinstance(lead, Mapping) else ""
    if isinstance(lead, Mapping) and said:
        handles = _handles(lead)
        add("lead-claim", 0, "lead-claim", "attributed_claim", said.casefold(),
            f"Top claim about {name}{_from(handles)}: {said}", len(handles) or None,
            "accounts" if handles else None, lead)
    first = row.get("first")
    if isinstance(first, Mapping) and first.get("tweetId"):
        said = clean_text(first.get("summary"))
        text = f"Earliest post about {name} in the read window{_from(_handles(first))}"
        add("first", 0, "first", "attributed_claim", str(first["tweetId"]), f"{text}: {said}" if said else f"{text}.",
            None, None, first)
    change = row.get("change")
    lift = _number(change.get("lift")) if isinstance(change, Mapping) else None
    summary = _change_summary(name, change, lift) if isinstance(change, Mapping) and change.get("type") else None
    if isinstance(change, Mapping) and summary:
        add("change", 0, "change", "deterministic_measurement", "change", summary,
            lift, "lift_vs_baseline" if lift is not None else None, change)
    tone = row.get("tone")
    summary = _tone_summary(name, tone) if isinstance(tone, Mapping) else None
    if isinstance(tone, Mapping) and summary:
        share = _number(tone.get("negativeShare"))
        add("tone", 0, "tone", "deterministic_measurement", "tone", summary, share,
            "negative_share" if share is not None else None, tone)
    return found


def _change_summary(name: str, change: Mapping[str, Any], lift: float | None) -> str | None:
    window = _window(change.get("windowHours"))
    kind = str(change.get("type") or "")
    if kind == "new":
        return f"{name} was first seen in the last {window}."
    if kind == "new_links":
        return f"{name} gained a new link in the last {window}."
    if lift is not None and lift >= SEED_MIN_LIFT:
        return f"{name} is picking up: more accounts in the last {window} than usual."
    if lift is not None and lift * SEED_MIN_LIFT <= 1:
        return f"{name} is quieter than usual in the last {window}."
    return None


def _tone_summary(name: str, tone: Mapping[str, Any]) -> str | None:
    """The tone without counts: a share word for the negative readings, then the risk tag names."""

    toned, negative = _count(tone.get("tonedPosts")), _count(tone.get("negativePosts"))
    tags = [
        predicate_human(str(row.get("tag") or ""))
        for row in tone.get("riskTags") or ()
        if isinstance(row, Mapping)
        and str(row.get("tag") or "").strip()
        and _count(row.get("count")) >= TONE_MIN_TAG_POSTS
    ]
    listed = ", ".join(dict.fromkeys(tags))
    window = _window(tone.get("windowHours"))
    if not toned:
        return f"Risk tags on posts about {name} in the last {window}: {listed}." if listed else None
    if not negative:
        reading = f"Posts about {name} in the last {window} carry no negative reading"
    else:
        share = _share_word(negative, toned)
        reading = f"{share} of the posts about {name} with a reading in the last {window} read negative"
    return f"{reading}; risk tags: {listed}." if listed else f"{reading}."


def _share_word(part: int, whole: int) -> str:
    if part >= whole:
        return "All"
    if 2 * part > whole:
        return "Most"
    return "Half" if 2 * part == whole else "Some"


# --------------------------------------------------------------------------- items


def _item(
    candidate: _Candidate,
    corpus_refs: Mapping[str, CognitiveOwnerRefV1],
    cutoff: datetime,
    event_cutoff: datetime,
    *,
    prefix: str = MEANING_CONTEXT_ITEM_PREFIX,
    contract: str = MEANING_CONTEXT_POLICY_VERSION,
) -> AssessmentEvidenceItemV1 | None:
    support = [
        (event_at, known_at, str(entry.get("tweetId") or ""))
        for entry in candidate.support
        if (event_at := _clock(entry.get("eventAt"))) is not None
        and (known_at := _clock(entry.get("knownAt"))) is not None
        and event_at <= event_cutoff
        and known_at <= cutoff
    ]
    if not support:
        return None
    event_at = max(row[0] for row in support)
    known_at = min(max(max(row[1] for row in support), event_at), cutoff)
    item_id = prefix + candidate.kind + ":" + canonical_sha256(
        {"family": candidate.family, "kind": candidate.kind, "key": _plain(candidate.key)}
    )[:16]
    owner = CognitiveOwnerRefV1(
        authority=MEANING_COMBINE_AUTHORITY,
        contract=contract,
        object_id=item_id,
        version=MEANING_CORE_VERSION,
        fingerprint=canonical_sha256(
            {"family": candidate.family, "kind": candidate.kind, "row": _plain(candidate.row)}
        ),
        event_at=event_at,
        known_at=known_at,
    )
    sources: dict[tuple[str, str, str, str | None, datetime], CognitiveOwnerRefV1] = {}
    for _, _, tweet_id in support:
        ref = corpus_refs.get(tweet_id) if tweet_id else None
        if ref is None or ref.known_at > cutoff or (ref.event_at is not None and ref.event_at > event_cutoff):
            continue
        sources.setdefault((ref.authority, ref.contract, ref.object_id, ref.version, ref.known_at), ref)
    ordered = sorted(sources.values(), key=lambda ref: (ref.event_at or ref.known_at, ref.known_at, ref.object_id))
    cited = ordered[:MAX_CORPUS_REFS] if candidate.kind == "first" else ordered[-MAX_CORPUS_REFS:]
    return AssessmentEvidenceItemV1(
        item_id=item_id,
        kind=candidate.evidence_kind,
        summary=_bounded(candidate.summary),
        value=candidate.value,
        unit=candidate.unit,
        source_refs=(owner, *cited),
    )


# --------------------------------------------------------------------------- names and text


def _subject_names(found: Mapping[str, Mapping[str, Any]]) -> dict[str, str]:
    """Each subject's display name, unique within the slice.

    A label that is the family's own contract is shortened.  Subjects sharing a
    label add their short contract (or key); where even that collides, the
    full contract (or key) names them.
    """

    labels = {family: clean_text(row.get("label")) or family for family, row in found.items()}
    own_address = {family: _is_own_address(family, label) for family, label in labels.items()}
    shown = {family: _short(label) if own_address[family] else label for family, label in labels.items()}
    shared = Counter(label.casefold() for label in shown.values())
    names = {
        family: f"{label} ({_family_tag(family, short=True)})" if shared[label.casefold()] > 1 else label
        for family, label in shown.items()
    }
    still = Counter(name.casefold() for name in names.values())
    for family, name in names.items():
        if still[name.casefold()] > 1:
            full = _family_tag(family, short=False)
            names[family] = full if own_address[family] else f"{labels[family]} ({full})"
    return names


def _is_own_address(family: str, label: str) -> bool:
    address = _family_address(family)
    return address is not None and label.casefold() == address.casefold()


def _family_tag(family: str, *, short: bool) -> str:
    address = _family_address(family)
    if address is None:
        return family
    return _short(address) if short else address


def _family_address(family: str) -> str | None:
    return family.rsplit(":", 1)[-1] if family.startswith(ADDRESS_KEY_PREFIXES) else None


def _short(text: str) -> str:
    return f"{text[:4]}...{text[-4:]}" if len(text) > 16 and " " not in text else text


def _handles(row: Mapping[str, Any]) -> list[str]:
    names = [str(handle).strip().lstrip("@") for handle in row.get("handles") or ()]
    if not names and row.get("handle"):
        names = [str(row["handle"]).strip().lstrip("@")]
    return list(dict.fromkeys(name for name in names if name))


def _from(handles: list[str]) -> str:
    if not handles:
        return ""
    shown = ", ".join(handles[:MAX_HANDLES_SHOWN])
    return f", from {shown} and others" if len(handles) > MAX_HANDLES_SHOWN else f", from {shown}"


def _window(hours: object) -> str:
    number = _number(hours)
    if number is None or number <= 0:
        return "window"
    text = str(int(number)) if float(number).is_integer() else f"{number:g}"
    return f"{text} hour" if text == "1" else f"{text} hours"


def _bounded(text: str) -> str:
    text = clean_text(text)
    if len(text) <= SUMMARY_MAX_CHARS:
        return text
    cut = text[: SUMMARY_MAX_CHARS - 3]
    space = cut.rfind(" ")
    if space > SUMMARY_MAX_CHARS // 2:
        cut = cut[:space]
    return cut.rstrip(" ,;:.") + "..."


# --------------------------------------------------------------------------- values


def _count(value: object) -> int:
    try:
        return max(0, int(value)) if value is not None and not isinstance(value, bool) else 0
    except (TypeError, ValueError):
        return 0


def _number(value: object) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _clock(value: object) -> datetime | None:
    if isinstance(value, datetime):
        return _utc(value) if value.utcoffset() is not None else None
    try:
        parsed = datetime.fromisoformat(str(value or "").replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed.astimezone(UTC) if parsed.utcoffset() is not None else None


def _plain(value: object) -> object:
    """A JSON-safe copy for fingerprints: tuples become lists, clocks become ISO text."""

    if isinstance(value, Mapping):
        return {str(key): _plain(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_plain(item) for item in value]
    if isinstance(value, datetime):
        return value.astimezone(UTC).isoformat()
    return value


def _utc(value: datetime) -> datetime:
    if not isinstance(value, datetime) or value.utcoffset() is None:
        raise ValueError("meaning pack cutoffs must be timezone-aware")
    return value.astimezone(UTC)


__all__ = [
    "RELATION_CAP",
    "RELATION_CONTRACT",
    "RELATION_ITEM_PREFIX",
    "meaning_relation_items",
    "MEANING_COMBINE_AUTHORITY",
    "MEANING_CONTEXT_CAP",
    "MEANING_CONTEXT_ITEM_PREFIX",
    "MEANING_CONTEXT_POLICY_VERSION",
    "NO_COMBINE_REF",
    "NO_QUALIFYING_ITEMS",
    "PACK_BUDGET",
    "PACK_REJECTED",
    "READ_TRUNCATED",
    "READ_UNAVAILABLE",
    "SLICE_FAILED",
    "SUBJECT_NOT_IN_GRAPH",
    "meaning_pack_budget",
    "meaning_pack_slice",
]
