"""Pure composition of meaning threads into the overnight digest and per-subject context.

Open world
----------
The wording is generic by construction.  A head can be any kind (a person, a
mascot, a product reveal, a narrative, an account, a token), so no sentence
names a kind on its own initiative: "chain" or "launchpad" appears only when it
is the node's own label or the relation's own predicate ("on chain NEAR").  A
headline whose label starts with a digit is prefixed with the node's majority
kind, the only kind word the text ever adds.

Text rules
----------
ASCII quotes; no em or en dashes; no "independent sources", "sample",
"confidence" or "not confirmed" in headline or details; the headline starts
with the subject label and never with a digit; every number and handle comes
from the atoms (counts are distinct accounts, market numbers are MarketFact).

Judgement calls
---------------
- Evidence is selected in the order first, link_claim, new_voice, latest so a
  claim post is labelled as the claim; it is listed in the specified order.
- A lift headline whose usual count rounds to 0 ends "almost none before"
  instead of "about 0 usually" (v1.2).
- The change type is ``new`` for a new node; ``new_links`` when the new-link part
  of the score outweighs the lift part (or lift is at most 1); else ``lift``.
- ``subject_context`` returns ``allowedClaims`` for STRONG/MEDIUM parents only.
- Additive fields beyond the v1 shape (keys on related rows, predicate/strength
  on children and lateral rows, per-item truncation) keep rows traceable.

v1.1 amendments (coordinator review of the core, 2026-09-28)
-------------------------------------------------------------
- The earliest post of the whole read horizon is evidence (``first``) only for
  a new node or a quiet family (``baseline_daily`` under
  ``QUIET_BASELINE_DAILY``).  A busy family's first post ever is old routine, so
  it shows its earliest post inside the window as ``first_in_window``.
- Under the lift floor (``SEED_MIN_LIFT``) a head can only be a new node or a
  family that gained a new containment parent type, so ``new_links`` replaces
  ``lift`` there: a churning family is never told as "picking up".

v1.2 amendments (first run over production data, 2026-09-28)
-------------------------------------------------------------
- One item per story.  ``facets`` lists the heads merged into the thread
  (``meaning_graph`` call 18) with their own change, and the details name them
  once ("Also in these posts: ..."), because the merge takes them out of every
  other bucket.  Evidence and tone are read from the posts of all the story's
  heads, each post once.
- Evidence relevance.  A post ranks by the best entity role a story head family
  has in it (``EVIDENCE_ROLE_ORDER``, then any other role, then
  ``FALLBACK_ROLES``); a post reached with no role at all ranks with the other
  roles.  Within a role, a post whose claim summaries are all about other
  families comes after one whose summaries (or text) are about the story, and
  the role of a rolled-up member (a token under its chain) after the same role
  on a head.  Every evidence category picks in that order, so an incidental
  mention is shown only when nothing more relevant is left.  With a quiet lead,
  ``first`` is read from the heads that are quiet too.
- Evidence lines.  Posts whose own summary (the claim summary or the post text;
  the "Mentions ..." fallback never groups) is identical after whitespace and
  case folding are one line with ``handles``, ``firstAt``, ``lastAt``,
  ``spreadSeconds`` and ``text`` = "@a, @b, @c within 76 seconds: <summary>".
  From two minutes up the spread is rounded up to minutes, hours or days, so
  "within" stays true.  The window posts and the chosen first post are grouped.
- Tone.  ``tone`` counts the story's window posts whose claims carry a reading,
  the negative ones among them and the risk tags (``meaning_graph`` call 20, as
  extraction wrote them; since v1.4 only claims about the story's head
  families count).  At a negative share
  of at least ``TONE_NEGATIVE_SHARE``, or with a risk tag on at least
  ``TONE_MIN_TAG_POSTS`` posts, the details carry the literal counts: "Mostly
  negative: 4 of 5 posts; risk tags: scam (3), refund (2)."  "All" and "Half"
  replace "Mostly" at the edges so the word stays literal.
- Children arrive ranked by movement (``meaning_graph`` call 19).  Each child is
  phrased by its own link, containment ("Tokens: ...") or riding ("Tokens
  mentioned with it: ..."), so a story whose heads contribute both reads right.

v1.3 amendments (lead claim and tone field, 2026-09-28)
---------------------------------------------------------
- Lead claim.  Among the story's window summaries (the same dedup units as
  evidence), the one with the most distinct handles becomes ``leadClaim``
  (``summary``, ``handles``, ``eventAt``, ``url``).  A tie goes to a unit
  where the head or a facet holds ``primary_subject`` on one of its posts,
  then the unit's latest post time, then its anchor tweet id.  The details
  gain a "Top claim: <summary>" sentence right after the market/tone
  sentences and before facets, children and parents; skipped when the window
  has no summary.  On real data the deterministic headline said "Robinhood is
  picking up: 15 accounts..." while the actual story, told by the lead claim,
  was a thread alleging serial rug pulls across 53 launches totalling $18.43M.
- Tone.  ``ClaimAtom.tone`` (``meaning_graph`` call 23) is read the same way as
  sentiment and stance; nothing changes on this side, since ``post_tones``
  already carries the fold.

v1.4 amendments (branch review, 2026-09-28)
-------------------------------------------
- Informative lead claim.  Units with at least the top handle count minus
  ``LEAD_CLAIM_HANDLE_SLACK`` compete on specifics first (digit groups,
  currency amounts, cashtags, capitalised multi-letter tokens), then on the
  v1.3 order.  On real data a two-account "Insane" reaction beat the
  one-account summary of the same thread, "53 launches totaling $18.43M".
- The lead claim's unit is not repeated in ``evidence``; when it holds the
  first post, no ``first`` line is shown rather than a later post mislabelled.
  ``leadClaim`` gains the evidence-line fields (``tweetId``, ``firstAt``,
  ``lastAt``, ``spreadSeconds``, ``postCount``, ``text``) so a copy-paste
  spread stays visible, and the details sentence ends with punctuation.
- Tone per family (``meaning_graph`` call 25).  A post counts toward a story's
  tone (reading, negativity, risk tags) only through claims whose source or
  target is a member of one of the story's head families (the head or a
  facet).  A warning about another token in the same post, a token riding the
  story or a token under a chain head included, no longer darkens the story.
- Also new (``meaning_graph`` call 27).  Fresh-token stories past the cap are
  listed once in the digest-level ``alsoNew`` rows (``key``, ``label``,
  ``kind``, ``actorsW``, ``parents``: labels of STRONG/MEDIUM containment
  parents), most accounts first, capped at ``MeaningLimits.max_also_new``;
  ``truncated.alsoNew`` says when the cap cut.

v1.5 amendments (branch re-review, 2026-09-28)
----------------------------------------------
- Lead claim from claims.  While a claim summary is among the competing units,
  only claim summaries compete; a post's own text, or the "Mentions ..." line
  of a post with neither, competes only when none is.  A one-account
  "MOO DENG $MOO $HIPPO 1000X ... SEND IT" post no longer beats a two-account
  claim.
- The slack only among several.  ``LEAD_CLAIM_HANDLE_SLACK`` applies only when
  the most corroborated unit has ``LEAD_CLAIM_SLACK_MIN_HANDLES`` handles or
  more; below that one account never competes with two.
- Relevance before specifics.  A claim about the story's head or a facet (an
  endpoint of the unit's own claim, or the primary subject of one of its posts)
  wins first, then one about another family of the story (a rolled-up member,
  seed or child); specifics come after them and no longer count contract
  addresses (base58 of 25 characters or more, 0x-hex, 64-hex), URLs or t.co
  links.  On real data the digits inside "DRKGYs...pump" made an address-heavy
  token analysis the top claim of both Robinhood and Binance.  Without a claim,
  a post's own text about the story comes before a "Mentions ..." line, so
  "$Neko on NEAR" still leads the NEAR story over "Mentions Near Protocol.",
  and an incidental reply about something else never leads.
- One lead per unit.  Items take their lead claim in rank order; a summary
  that already leads an item is not offered again, and a lower-ranked item
  takes its next-best unit.  The same post may still lead another story
  through a different claim about that story.

Subject slice for the Cognitive pack (2026-09-28)
-------------------------------------------------
- ``subject_context`` also returns ``change`` (``_change_type`` and the
  family's window counts), ``first`` (the evidence line of the earliest of the
  family's own posts in the read, grouped with the posts sharing its summary),
  ``tone`` (``_tone`` of claims about the family itself over its window posts)
  and ``leadClaim`` (``_lead_unit`` over the family's window posts with the
  family as the only head).  ``None`` stands for a subject outside the graph or
  a family without a window summary.
- ``support=True`` adds ``support`` rows (``tweetId``, ``eventAt``,
  ``knownAt``) to those keys and to every parent row; an on-chain parent also
  gets one row without a post.  Only ``meaning_pack`` reads them, to date and
  cite its items.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Callable, Iterable, Mapping
from datetime import UTC, datetime
from typing import Any, NamedTuple

from agent_analysis.cognitive.pure.meaning_graph import (
    COMENTION_PREDICATE,
    LAUNCH_PREDICATES,
    MEDIUM,
    SEED_MIN_LIFT,
    STRENGTH_RANK,
    WEAK,
    Family,
    MarketFact,
    MeaningEdge,
    MeaningGraph,
    MeaningLimits,
    MeaningThread,
    PostRef,
    ThreadLink,
    ThreadSet,
    clean_text,
    containment_parents,
    lateral_neighbors,
    predicate_human,
)

DIGEST_CONTRACT = "walpha_meaning_digest_v1"
TOPIC_MAP_MEASUREMENT_CONTRACT = "walpha_meaning_topic_map_measurement_v1"
SUMMARY_MAX_CHARS = 220
LAUNCH_GAP = "Launch venue not named yet."
LINKLESS_MIN_ACTORS = 2
EVIDENCE_ORDER = ("first", "first_in_window", "new_voice", "link_claim", "latest")
QUIET_BASELINE_DAILY = 1.0
"""Accounts per baseline day under which a family is quiet.

A quiet family or a new node shows the earliest post of the whole read horizon
as ``first``; any other family shows its earliest post in the window as
``first_in_window``.
"""
EVIDENCE_ROLE_ORDER = ("primary_subject", "related_project", "contract_identity", "comparison")
"""Entity roles that make a post evidence about a family, most relevant first.

Any other role ranks after these, and ``FALLBACK_ROLES`` rank last.
"""
FALLBACK_ROLES: frozenset[str] = frozenset({"incidental_mention"})
"""Roles that make a post evidence only when nothing more relevant is left."""
TONE_NEGATIVE_SHARE = 0.5
"""Share of the posts with a tone reading from which the details say a story reads negative."""
TONE_MIN_TAG_POSTS = 2
"""Posts a risk tag must be on before the details name it."""
TONE_MAX_RISK_TAGS = 5
"""Risk tags kept per item, most frequent first."""
LEAD_CLAIM_HANDLE_SLACK = 1
"""Units with at most this many fewer handles than the most-corroborated one compete on specifics (v1.4)."""
LEAD_CLAIM_SLACK_MIN_HANDLES = 3
"""The slack applies only when the most-corroborated unit has at least this many handles (v1.5).

Below it one account never competes with two: a one-account post beside a
two-account claim is not a near tie.
"""
_SPECIFIC_PATTERNS = (
    re.compile(r"\d+(?:[.,]\d+)*"),  # digit groups: 53, 18.43, 1,200
    re.compile(r"[$\u20ac\u00a3\u00a5]\s?\d[\d,]*(?:\.\d+)?(?:\s?[kKmMbB]\b)?"),  # currency amounts: $18.43M
    re.compile(r"(?<![\w$])\$[A-Za-z][A-Za-z0-9_]*"),  # cashtags: $KARDA
    re.compile(r"(?<![\w$#@])[A-Z][A-Za-z0-9]+"),  # capitalised multi-letter tokens: Robinhood, NEAR
)
_NOT_SPECIFIC_RE = re.compile(
    r"(?:https?://|www\.)\S+"  # URLs
    r"|\bt\.co/\S*"  # t.co links without a scheme
    r"|\b0x[0-9A-Fa-f]{4,}\b"  # 0x-hex addresses and hashes
    r"|\b[0-9A-Fa-f]{64}\b"  # 64-hex accounts and hashes
    r"|\b[1-9A-HJ-NP-Za-km-z]{25,}\b"  # base58 contract addresses: Solana, TRON
)
"""Text a summary carries that says nothing specific to a reader: removed before specifics are counted (v1.5)."""
_LEAD_CLAIM_KEYS = (
    "summary",
    "handles",
    "eventAt",
    "url",
    "tweetId",
    "firstAt",
    "lastAt",
    "spreadSeconds",
    "postCount",
    "text",
)


def compose_meaning_digest(graph: MeaningGraph, threads: ThreadSet) -> dict[str, Any]:
    """``walpha_meaning_digest_v1``: one JSON-serialisable item per thread plus an operator section."""

    limits = threads.limits
    leads = _LeadsShown()  # items take their lead claim in rank order (v1.5)
    return {
        "contract": DIGEST_CONTRACT,
        "cutoffAt": _iso(graph.cutoff_at),
        "windowHours": graph.window_hours,
        "baselineDays": graph.baseline_days,
        "dataAsOf": _iso(graph.data_as_of),
        "truncated": {
            "atoms": graph.atoms_truncated,
            "threads": threads.truncated,
            "alsoNew": len(threads.also_new) > limits.max_also_new,
        },
        "items": [_item(graph, thread, limits, leads) for thread in threads.threads],
        "alsoNew": _also_new_rows(graph, threads, limits),
        "operator": _operator(graph, threads, limits),
    }


def compose_topic_map_measurement(
    graph: MeaningGraph,
    threads: ThreadSet,
    *,
    admitted_heads: frozenset[str],
    limit: int = 8,
) -> dict[str, Any]:
    """Count real window posts for admitted, non-token stories; grant no publication authority.

    The caller must resolve head visibility through the receiving product's
    explicit aggregate admission and existing mention-policy owner before
    passing ``admitted_heads``. This pure projection cannot publish a claim.
    A capped graph/thread read cannot establish a complete share denominator.
    """

    if not 1 <= limit <= 50:
        raise ValueError("topic map limit must be within [1, 50]")
    measured: list[dict[str, Any]] = []
    for thread in threads.threads:
        head = graph.families[thread.head]
        if head.key not in admitted_heads or head.token_like:
            continue
        posts = tuple(
            post for post in _story_posts(graph, _thread_heads(thread))
            if graph.window_start < post[0] <= graph.cutoff_at
        )
        voices = len({actor for _, _, actor in posts})
        if len(posts) < 3 or voices < 3:
            continue
        if head.kind in {"person", "handle", "social_account", "account"}:
            subject_posts = sum(
                any(family == head.key and role == "primary_subject"
                    for family, role in graph.tweet_roles.get(tweet_id, ()))
                for _, tweet_id, _ in posts
            )
            if subject_posts < 2:
                continue
        measured.append({
            "threadKey": thread.key,
            "headKey": head.key,
            "label": head.label,
            "kind": head.kind,
            "mentions": len(posts),
            "voices": voices,
        })
    measured.sort(key=lambda item: (-item["mentions"], -item["voices"], item["threadKey"]))
    complete = not graph.atoms_truncated and not threads.truncated
    total = sum(item["mentions"] for item in measured) if complete else None
    shown = measured[:limit]
    return {
        "contract": TOPIC_MAP_MEASUREMENT_CONTRACT,
        "window": {"start": _iso(graph.window_start), "end": _iso(graph.cutoff_at)},
        "dataAsOf": _iso(graph.data_as_of),
        "complete": complete,
        "totalMentions": total,
        "otherMentions": sum(item["mentions"] for item in measured[limit:]) if complete else None,
        "topics": [
            {**item, "sharePercent": round(100 * item["mentions"] / total, 1) if total else None}
            for item in shown
        ],
    }


def subject_context(
    graph: MeaningGraph, subject_ref: str, limits: MeaningLimits | None = None, *, support: bool = False
) -> dict[str, Any]:
    """The meaning slice for one existing occasion subject (asset or coordinate).

    Besides the v1 keys, the slice carries ``change`` (the family's window
    change), ``first`` (the earliest of its own posts in the read, as an
    evidence line), ``tone`` (the window tone of claims about the family) and
    ``leadClaim`` (the most corroborated window summary about it), read with the
    digest's own helpers.  ``support`` adds, to those four and to every parent
    row, the supporting posts with their event and known clocks: the Cognitive
    pack cites them.  The editorial consumer copies named keys only and never
    asks for support, so its packs are unchanged.
    """

    limits = limits or graph.limits
    family = graph.family_for(subject_ref)
    if family is None:
        return {
            "subjectRef": subject_ref,
            "familyKey": None,
            "label": None,
            "parents": [],
            "mentionedWith": [],
            "summaries": [],
            "open": [],
            "allowedClaims": [],
            "change": None,
            "first": None,
            "tone": None,
            "leadClaim": None,
        }
    parents = containment_parents(graph, family.key, max_hops=limits.max_hops)[: limits.max_related]
    lateral = lateral_neighbors(graph, family.key, exclude=[link.family for link in parents])[: limits.max_related]
    focus = set(graph.rolled_keys(family.key))
    rolled = graph.rolled_posts(family.key)
    latest = sorted(rolled, key=lambda post: (post[0], post[1]), reverse=True)
    return {
        "subjectRef": subject_ref,
        "familyKey": family.key,
        "label": family.label,
        "parents": [
            {**_parent_row(graph, link), "support": _link_support(graph, link)} if support else _parent_row(graph, link)
            for link in parents
        ],
        "mentionedWith": [
            {
                **_lateral_row(graph, link),
                "support": _link_support(graph, link),
                "source": link.source,
                "disputed": link.disputed,
                "relatedIsSource": link.family_is_source,
            }
            if support
            else _lateral_row(graph, link)
            for link in lateral
        ],
        "summaries": [
            {
                "tweetId": tweet_id,
                "handle": _handle(graph, tweet_id, actor),
                "eventAt": _iso(event_at),
                "summary": _summary(graph, tweet_id, focus),
            }
            for event_at, tweet_id, actor in latest[: limits.max_evidence]
        ],
        "open": _open_gaps(graph, family, ()),
        "allowedClaims": [_allowed_claim(graph, link) for link in parents if link.strength != WEAK],
        "change": _subject_change(graph, family, rolled, support=support),
        "first": _subject_first(graph, family, focus, support=support),
        "tone": _subject_tone(graph, family, rolled, support=support),
        "leadClaim": _subject_lead_claim(graph, family, rolled, focus, support=support),
        **({"children": _subject_children(graph, family)} if support else {}),
    }


# --------------------------------------------------------------------------- subject slice extras


def _subject_change(
    graph: MeaningGraph, family: Family, rolled: tuple[PostRef, ...], *, support: bool
) -> dict[str, Any]:
    """The family's window change: the digest's change type and its measured counts."""

    metrics = family.metrics
    row: dict[str, Any] = {
        "type": _change_type(family, _new_edges(graph, family.key)),
        "windowHours": graph.window_hours,
        "actorsW": metrics.actors_w,
        "postsW": metrics.posts_w,
        "expectedW": round(metrics.expected_w, 2),
        "lift": round(metrics.lift, 2),
        "newActorsW": metrics.new_actors_w,
    }
    if support:
        row["support"] = [_support_row(graph, post) for post in rolled if post[0] > graph.window_start]
    return row


def _subject_first(graph: MeaningGraph, family: Family, focus: set[str], *, support: bool) -> dict[str, Any] | None:
    """The earliest of the family's own posts in the read, grouped with the posts sharing its summary.

    Own posts are the ones that name the family itself (a hub's children posts
    are not its first post); a family known only through its members falls back
    to its rolled posts.
    """

    own = graph.family_posts.get(family.key) or graph.rolled_posts(family.key)
    if not own:
        return None
    unit = _units(graph, own, focus)[min(own)[1]]
    row = _evidence_row(graph, unit, "first")
    if support:
        row["support"] = [_support_row(graph, post) for post in unit.posts]
    return row


def _subject_tone(graph: MeaningGraph, family: Family, rolled: tuple[PostRef, ...], *, support: bool) -> dict[str, Any]:
    """``_tone`` of the claims about the family itself on its window posts (call 25)."""

    row = {**_tone(graph, rolled, {family.key}), "windowHours": graph.window_hours}
    if support:
        row["support"] = [
            _support_row(graph, post)
            for post in rolled
            if post[0] > graph.window_start and graph.family_post_tone(post[1], {family.key}) is not None
        ]
    return row


def _subject_lead_claim(
    graph: MeaningGraph, family: Family, rolled: tuple[PostRef, ...], focus: set[str], *, support: bool
) -> dict[str, Any] | None:
    """The digest's lead claim over the family's window posts, with the family as the only head."""

    unit = _lead_unit_for(graph, (family.key,), rolled, focus, _LeadsShown())
    if unit is None:
        return None
    row = _lead_claim_row(graph, unit)
    if support:
        row["support"] = [_support_row(graph, post) for post in unit.posts]
    return row


SUBJECT_CHILDREN_MAX = 3
"""Moving children a subject slice offers (``children``, support only)."""


def _subject_children(graph: MeaningGraph, family: Family) -> list[dict[str, Any]]:
    """The family's containment children that are moving, most accounts first (support only).

    A launchpad, project or chain subject is told by the tokens moving under it
    ("Stonk: $JOLLY"): a child is moving when it is a new node or its window lift
    reaches ``SEED_MIN_LIFT`` (the digest's own test).  Each row carries the
    supporting posts of its containment edge, dated like a parent row.
    """

    best: dict[str, MeaningEdge] = {}
    for key in graph.children_of.get(family.key, ()):
        item = graph.edges[key]
        if not item.containment or item.dst != family.key or item.src == family.key:
            continue
        current = best.get(item.src)
        if current is None or (STRENGTH_RANK[item.strength], len(item.actors)) > (
            STRENGTH_RANK[current.strength],
            len(current.actors),
        ):
            best[item.src] = item
    rows = []
    for child_key, item in best.items():
        child = graph.families[child_key]
        if item.strength == WEAK or not (child.metrics.is_new_node or child.metrics.lift >= SEED_MIN_LIFT):
            continue
        link = ThreadLink(
            family=child_key,
            predicate=item.predicate,
            strength=item.strength,
            actors=len(item.actors),
            source=item.primary_source,
            disputed=item.disputed,
            hops=1,
            family_is_source=True,
            edge=item.key,
        )
        rows.append(
            {
                **_child_row(graph, link),
                "strength": item.strength,
                "actors": len(item.actors),
                "disputed": item.disputed,
                "support": _link_support(graph, link),
            }
        )
    rows.sort(key=lambda row: (-row["actorsW"], row["key"]))
    return rows[:SUBJECT_CHILDREN_MAX]


def _support_row(graph: MeaningGraph, post: PostRef) -> dict[str, Any]:
    """One supporting post: its id, event time and the latest time the graph knew anything about it."""

    event_at, tweet_id, _ = post
    known_at = graph.post_known_at.get(tweet_id, event_at)
    return {"tweetId": tweet_id, "eventAt": _iso(event_at), "knownAt": _iso(max(known_at, event_at))}


def _link_support(graph: MeaningGraph, link: ThreadLink) -> list[dict[str, Any]]:
    """The evidence behind a link's edge: its posts, and one entry without a post for an on-chain fact.

    The on-chain entry dates from the source family's first sighting, as the
    edge does (``meaning_graph`` call 5), and is known when the provider fact was
    observed, never before its own event time.
    """

    item = graph.edges[link.edge]
    rows = [_support_row(graph, (event_at, tweet_id, "")) for event_at, tweet_id in item.post_refs]
    observed = graph.onchain_known_at.get(item.key) if "onchain" in item.sources else None
    if observed is not None:
        source = graph.families.get(item.src)
        sighted = source.metrics.first_seen_at if source is not None else None
        event_at = sighted if sighted is not None else observed
        rows.append({"tweetId": None, "eventAt": _iso(event_at), "knownAt": _iso(max(observed, event_at))})
    return rows


# --------------------------------------------------------------------------- digest items


def _item(graph: MeaningGraph, thread: MeaningThread, limits: MeaningLimits, leads: _LeadsShown) -> dict[str, Any]:
    head = graph.families[thread.head]
    metrics = head.metrics
    new_edges = _new_edges(graph, head.key)
    change_type = _change_type(head, new_edges)
    posts = _story_posts(graph, _thread_heads(thread))
    focus = _thread_focus(graph, thread)
    lead = _lead_unit(graph, thread, posts, focus, leads)
    if lead is not None:
        leads.add(lead)
    evidence, evidence_truncated = _evidence(graph, thread, posts, limits, lead)
    tone = _tone(graph, posts, set(_thread_heads(thread)))
    lead_claim = _lead_claim_row(graph, lead) if lead is not None else None
    children = [graph.families[link.family] for link in thread.children]
    return {
        "threadKey": thread.key,
        "score": round(thread.score, 3),
        "head": {
            "key": head.key,
            "label": head.label,
            "kind": head.kind,
            "members": list(head.members[: limits.max_members]),
        },
        "facets": [_facet_row(graph, key) for key in thread.facets],
        "seeds": list(thread.seeds),
        "change": {
            "type": change_type,
            "actorsW": metrics.actors_w,
            "postsW": metrics.posts_w,
            "expectedW": round(metrics.expected_w, 2),
            "lift": round(metrics.lift, 2),
            "newActorsW": metrics.new_actors_w,
            "newEdges": [_edge_row(graph, item) for item in new_edges[: limits.max_new_edges]],
        },
        "headline": _headline(graph, head, change_type, new_edges),
        "details": _details(graph, thread, tone, lead_claim),
        "tone": tone,
        "leadClaim": lead_claim,
        "evidence": evidence,
        "related": {
            "parents": [_parent_row(graph, link) for link in thread.parents],
            "children": [_child_row(graph, link) for link in thread.children],
            "mentionedWith": [_lateral_row(graph, link) for link in thread.lateral],
        },
        "open": _open_gaps(graph, head, children),
        "truncated": {
            "members": len(head.members) > limits.max_members,
            "children": thread.truncated_children,
            "parents": thread.truncated_parents,
            "mentionedWith": thread.truncated_lateral,
            "evidence": evidence_truncated,
        },
    }


def _new_edges(graph: MeaningGraph, family: str) -> list[MeaningEdge]:
    found = [
        graph.edges[key]
        for key in graph.edges_by_family.get(family, ())
        if graph.edges[key].is_new and graph.edges[key].predicate != COMENTION_PREDICATE
    ]
    found.sort(key=_link_rank)
    return found


def _link_rank(item: MeaningEdge) -> tuple:
    """Containment before lateral, then strongest, most attributed, earliest."""

    return (not item.containment, -STRENGTH_RANK[item.strength], -len(item.actors), item.first_at, item.key)


def _change_type(head: Family, new_edges: list[MeaningEdge]) -> str:
    metrics = head.metrics
    if metrics.is_new_node:
        return "new"
    if new_edges and (metrics.links_component > metrics.lift_component or metrics.lift < SEED_MIN_LIFT):
        return "new_links"
    return "lift"


def _headline(graph: MeaningGraph, head: Family, change_type: str, new_edges: list[MeaningEdge]) -> str:
    label = head.label
    subject = f"{_kind_word(head.kind)} {label}" if label[:1].isdigit() else label
    hours = _hours(graph.window_hours)
    metrics = head.metrics
    if change_type == "new":
        return f"{subject} appeared: {_accounts(metrics.actors_w)} in the last {hours}h."
    if change_type == "new_links":
        item = new_edges[0]
        return (
            f"{subject}: new link, {_label(graph, item.src)} {predicate_human(item.predicate)} "
            f"{_label(graph, item.dst)}."
        )
    usual = round(metrics.expected_w)
    before = f"about {usual} usually" if usual else "almost none before"
    return f"{subject} is picking up: {_accounts(metrics.actors_w)} in the last {hours}h, {before}."


def _details(
    graph: MeaningGraph, thread: MeaningThread, tone: Mapping[str, Any], lead_claim: Mapping[str, Any] | None
) -> str:
    head = graph.families[thread.head]
    sentences: list[str] = []
    if head.token_like and head.market is not None:
        sentences.append(_market_sentence(head))
    sentences.append(_tone_sentence(tone))
    if lead_claim is not None:
        sentences.append(f"Top claim: {_full_stop(lead_claim['summary'])}")
    if thread.facets:
        sentences.append(f"Also in these posts: {', '.join(_label(graph, key) for key in thread.facets)}.")
    children = [(graph.families[link.family], link) for link in thread.children]
    contained = [(family, link) for family, link in children if graph.edges[link.edge].containment]
    tokens = [family for family, _ in contained if family.token_like]
    if tokens:
        sentences.append("Tokens: " + ", ".join(_child_phrase(family) for family in tokens) + ".")
    others = [(family, link) for family, link in contained if not family.token_like]
    sentences.extend(_grouped(others, lambda link: _capital(f"{predicate_human(link.predicate)} it")))
    riding = [(family, link) for family, link in children if not graph.edges[link.edge].containment]
    sentences.extend(_grouped(riding, _riding_lead))
    sentences.extend(_market_sentence(family) for family, _ in children if family.market is not None)
    if thread.parents:
        sentences.append(_capital(", ".join(_parent_phrase(graph, link) for link in thread.parents)) + ".")
    return " ".join(sentence for sentence in sentences if sentence)


def _grouped(pairs: list[tuple[Family, ThreadLink]], lead: Callable[[ThreadLink], str]) -> list[str]:
    groups: dict[str, list[Family]] = {}
    for family, link in pairs:
        groups.setdefault(lead(link), []).append(family)
    return [f"{text}: {', '.join(_child_phrase(family) for family in members)}." for text, members in groups.items()]


def _riding_lead(link: ThreadLink) -> str:
    phrase = predicate_human(link.predicate)
    if link.family_is_source or phrase.split(" ", 1)[0].endswith("ed"):
        return f"Tokens {phrase} it"
    return f"Tokens it {phrase}"


def _child_phrase(family: Family) -> str:
    count = family.metrics.actors_w
    return f"{family.label} ({_accounts(count)})" if count else family.label


def _parent_phrase(graph: MeaningGraph, link: ThreadLink) -> str:
    notes = [_accounts(link.actors)] if link.source == "claim" else []
    if link.disputed:
        notes.append("disputed")
    text = f"{predicate_human(link.predicate)} {_label(graph, link.family)}"
    return f"{text} ({', '.join(notes)})" if notes else text


def _market_sentence(family: Family) -> str:
    market = family.market
    if market is None:
        return ""
    parts: list[str] = []
    if market.called_mcap_usd is not None:
        parts.append(f"called at {_money(market.called_mcap_usd)}")
    if market.peak_mcap_usd is not None and market.latest_mcap_usd is not None:
        if market.peak_mcap_usd > market.latest_mcap_usd:
            parts.append(f"peak {_money(market.peak_mcap_usd)}")
    if market.latest_mcap_usd is not None:
        parts.append(f"now {_money(market.latest_mcap_usd)}")
    return f"{family.label}: {', '.join(parts)}." if parts else ""


def _open_gaps(graph: MeaningGraph, head: Family, children: Iterable[Family]) -> list[str]:
    tokens = ([head] if head.token_like else []) + [family for family in children if family.token_like]
    gaps: list[str] = []
    if any(not _has_launch_parent(graph, family.key) for family in tokens):
        gaps.append(LAUNCH_GAP)
    gaps.extend(f"No trading data yet for {family.label}." for family in tokens if family.market is None)
    gaps.extend(
        f"{family.untracked_chain_label} addresses are not tracked yet."
        for family in tokens
        if family.untracked_chain_label
    )
    return list(dict.fromkeys(gaps))


def _has_launch_parent(graph: MeaningGraph, family: str) -> bool:
    return any(graph.edges[key].predicate in LAUNCH_PREDICATES for key in graph.containment_up.get(family, ()))


# --------------------------------------------------------------------------- stories and tone


def _story_posts(graph: MeaningGraph, heads: Iterable[str]) -> tuple[PostRef, ...]:
    """Distinct posts on the story's rolled-up heads, oldest first."""

    keys = tuple(heads)
    if len(keys) == 1:
        return graph.rolled_posts(keys[0])
    best: dict[str, tuple[datetime, str]] = {}
    for key in keys:
        for event_at, tweet_id, actor in graph.rolled_posts(key):
            current = best.get(tweet_id)
            if current is None or (event_at, actor) < current:
                best[tweet_id] = (event_at, actor)
    return tuple(sorted((event_at, tweet_id, actor) for tweet_id, (event_at, actor) in best.items()))


def _facet_row(graph: MeaningGraph, key: str) -> dict[str, Any]:
    family = graph.families[key]
    return {
        "key": family.key,
        "label": family.label,
        "kind": family.kind,
        "change": {"type": _change_type(family, _new_edges(graph, key)), "actorsW": family.metrics.actors_w},
    }


def _tone(graph: MeaningGraph, posts: Iterable[PostRef], families: set[str]) -> dict[str, Any]:
    """The tone that claims about ``families`` carry on the story's window posts, with literal counts."""

    toned = negative = 0
    tags: Counter[str] = Counter()
    for event_at, tweet_id, _ in posts:
        tone = graph.family_post_tone(tweet_id, families) if event_at > graph.window_start else None
        if tone is None:
            continue
        toned += int(tone.reading)
        negative += int(tone.negative)
        tags.update(tone.risk_tags)
    ranked = sorted(tags.items(), key=lambda row: (-row[1], row[0]))[:TONE_MAX_RISK_TAGS]
    return {
        "negativeShare": round(negative / toned, 3) if toned else None,
        "negativePosts": negative,
        "tonedPosts": toned,
        "riskTags": [{"tag": tag, "count": count} for tag, count in ranked],
    }


def _tone_sentence(tone: Mapping[str, Any]) -> str:
    parts: list[str] = []
    toned, negative = tone["tonedPosts"], tone["negativePosts"]
    if toned and negative >= TONE_NEGATIVE_SHARE * toned:
        posts = "post" if toned == 1 else "posts"
        parts.append(f"{_share_word(negative, toned)} negative: {negative} of {toned} {posts}")
    tags = [row for row in tone["riskTags"] if row["count"] >= TONE_MIN_TAG_POSTS]
    if tags:
        listed = ", ".join(f"{predicate_human(row['tag'])} ({row['count']})" for row in tags)
        parts.append(f"risk tags: {listed}" if parts else f"Risk tags: {listed}")
    return "; ".join(parts) + "." if parts else ""


def _share_word(part: int, whole: int) -> str:
    if part == whole:
        return "All"
    if 2 * part > whole:
        return "Mostly"
    return "Half" if 2 * part == whole else "Partly"


# --------------------------------------------------------------------------- evidence


class _Unit(NamedTuple):
    """Posts sharing one summary, shown as one evidence line (oldest post first).

    ``own`` is true for the posts' own summary (a FreshFact claim summary or the
    post text) and false for the "Mentions ..." line; ``claim`` when it is a
    claim summary.
    """

    index: int
    posts: tuple[PostRef, ...]
    summary: str
    actors: frozenset[str]
    own: bool = False
    claim: bool = False


class _LeadsShown:
    """The summaries already leading an item: one unit leads at most one item (v1.5).

    A unit is its summary (the dedup key, case folded), so the same post may
    still lead another story through a different claim about that story.
    """

    def __init__(self) -> None:
        self.summaries: set[str] = set()

    def holds(self, unit: _Unit) -> bool:
        return unit.summary.casefold() in self.summaries

    def add(self, unit: _Unit) -> None:
        self.summaries.add(unit.summary.casefold())


def _thread_heads(thread: MeaningThread) -> tuple[str, ...]:
    return (thread.head, *thread.facets)


def _thread_focus(graph: MeaningGraph, thread: MeaningThread) -> set[str]:
    heads = _thread_heads(thread)
    return (
        {key for head in heads for key in graph.rolled_keys(head)}
        | set(thread.seeds)
        | {link.family for link in thread.children}
    )


def _evidence(
    graph: MeaningGraph,
    thread: MeaningThread,
    posts: tuple[PostRef, ...],
    limits: MeaningLimits,
    lead: _Unit | None = None,
) -> tuple[list[dict[str, Any]], bool]:
    """Evidence lines for a story; the lead claim's unit is shown as ``leadClaim`` and never here (v1.4)."""

    if not posts:
        return [], False
    heads = _thread_heads(thread)
    focus = _thread_focus(graph, thread)
    relevance = _relevance(graph, heads, focus)

    def ranked(post: PostRef) -> tuple:
        return (relevance(post[1]), post)

    window = [post for post in posts if post[0] > graph.window_start]
    first: tuple[str, PostRef] | None = None
    if _quiet(graph.families[thread.head]):
        quiet = [key for key in heads if _quiet(graph.families[key])]
        pool = posts if len(quiet) == len(heads) else _story_posts(graph, quiet)
        first = ("first", min(pool, key=ranked))
    elif window:
        first = ("first_in_window", min(window, key=ranked))
    units = _units(graph, sorted({*window, *([first[1]] if first else [])}), focus)
    shown_as_lead = {units[post[1]] for post in (lead.posts if lead is not None else ()) if post[1] in units}
    chosen: list[tuple[str, _Unit]] = []
    taken: set[int] = {unit.index for unit in shown_as_lead}
    voices: set[str] = {actor for unit in shown_as_lead for actor in unit.actors}

    def free(post: PostRef) -> bool:
        return units[post[1]].index not in taken

    def take(why: str, post: PostRef) -> None:
        unit = units[post[1]]
        chosen.append((why, unit))
        taken.add(unit.index)
        voices.update(unit.actors)

    if first is not None and free(first[1]):  # a first post inside the lead claim is not relabelled
        take(*first)
    claim = _strongest_new_claim(graph, heads)
    if claim is not None:
        by_tweet = {post[1]: post for post in window}
        claimed = sorted((by_tweet[tweet_id] for _, tweet_id in claim.post_refs if tweet_id in by_tweet), key=ranked)
        post = next((row for row in claimed if free(row)), None)
        if post is not None:
            take("link_claim", post)
    baseline = frozenset().union(*(graph.rolled_baseline_actors(head) for head in heads))
    new_voices = 0
    for post in sorted(window, key=ranked):
        if new_voices >= 2:
            break
        if post[2] not in baseline and post[2] not in voices and free(post):
            take("new_voice", post)
            new_voices += 1
    for post in sorted(reversed(window), key=lambda row: relevance(row[1])):  # newest first within a tier
        if len(chosen) >= limits.max_evidence:
            break
        if free(post):
            take("latest", post)
    shown = sorted(chosen[: limits.max_evidence], key=lambda row: EVIDENCE_ORDER.index(row[0]))
    covered = sum(len(unit.posts) for _, unit in shown) + sum(len(unit.posts) for unit in shown_as_lead)
    return [_evidence_row(graph, unit, why) for why, unit in shown], len(posts) > covered


def _quiet(family: Family) -> bool:
    return family.metrics.is_new_node or family.metrics.baseline_daily < QUIET_BASELINE_DAILY


def _relevance(graph: MeaningGraph, heads: tuple[str, ...], focus: set[str]) -> Callable[[str], tuple[int, int, int]]:
    """How squarely a post is about the story.

    The best role a head family has in it, else a rolled member's role; within a
    role, a post whose claim summaries are all about other families comes after
    a post whose summaries (or text) are about the story.
    """

    direct = set(heads)
    rolled = {key for head in heads for key in graph.rolled_keys(head)} - direct
    no_role = (len(EVIDENCE_ROLE_ORDER), 1)
    cache: dict[str, tuple[int, int, int]] = {}

    def rank(tweet_id: str) -> tuple[int, int, int]:
        found = cache.get(tweet_id)
        if found is None:
            tier, indirect = min(
                (
                    (_role_tier(role), int(family not in direct))
                    for family, role in graph.tweet_roles.get(tweet_id, ())
                    if family in direct or family in rolled
                ),
                default=no_role,
            )
            rows = graph.claim_summaries.get(tweet_id, ())
            elsewhere = int(bool(rows) and not any(focus.intersection(families) for _, families in rows))
            found = cache[tweet_id] = (tier, elsewhere, indirect)
        return found

    return rank


def _role_tier(role: str) -> int:
    if role in EVIDENCE_ROLE_ORDER:
        return EVIDENCE_ROLE_ORDER.index(role)
    return len(EVIDENCE_ROLE_ORDER) + int(role in FALLBACK_ROLES)


def _units(graph: MeaningGraph, posts: Iterable[PostRef], focus: set[str]) -> dict[str, _Unit]:
    """Posts grouped by identical own summary, whitespace and case folded; keyed by tweet id."""

    groups: dict[str, list[tuple[PostRef, str, str | None]]] = {}
    for post in posts:
        text, source = _summary_source(graph, post[1], focus)
        groups.setdefault(text.casefold() if source else f"\x00{post[1]}", []).append((post, text, source))
    units: dict[str, _Unit] = {}
    for index, rows in enumerate(groups.values()):
        unit = _Unit(
            index,
            tuple(post for post, _, _ in rows),
            rows[0][1],
            frozenset(post[2] for post, _, _ in rows),
            own=rows[0][2] is not None,
            claim=any(source == "claim" for _, _, source in rows),
        )
        for post, _, _ in rows:
            units[post[1]] = unit
    return units


def _strongest_new_claim(graph: MeaningGraph, heads: Iterable[str]) -> MeaningEdge | None:
    claims = [
        graph.edges[key]
        for head in heads
        for key in graph.edges_by_family.get(head, ())
        if graph.edges[key].is_new and "claim" in graph.edges[key].sources
    ]
    return min(claims, key=_link_rank) if claims else None


def _evidence_row(graph: MeaningGraph, unit: _Unit, why: str) -> dict[str, Any]:
    event_at, tweet_id, actor = unit.posts[0]
    handle = _handle(graph, tweet_id, actor)
    names: dict[str, str] = {}
    for _, other_id, other_actor in unit.posts:
        names.setdefault(other_actor, _handle(graph, other_id, other_actor))
    handles = list(names.values())
    last_at = unit.posts[-1][0]
    spread = round((last_at - event_at).total_seconds())
    summary = _truncate(unit.summary)
    said = f": {summary}" if summary else ""
    if len(handles) > 1:
        text = f"{', '.join(f'@{name}' for name in handles)} {_within(spread)}{said}"
    else:
        text = f"@{handle}{said}"
    return {
        "handle": handle,
        "eventAt": _iso(event_at),
        "url": f"https://x.com/{handle}/status/{tweet_id}",
        "summary": summary,
        "why": why,
        "tweetId": tweet_id,
        "handles": handles,
        "firstAt": _iso(event_at),
        "lastAt": _iso(last_at),
        "spreadSeconds": spread,
        "postCount": len(unit.posts),
        "text": text,
    }


def _summary_source(graph: MeaningGraph, tweet_id: str, focus: set[str]) -> tuple[str, str | None]:
    """The post's summary and where it comes from.

    ``claim`` for a FreshFact claim summary (one about the focus first),
    ``text`` for the post text, ``None`` for the "Mentions ..." line, which is
    not the post's own summary.
    """

    rows = graph.claim_summaries.get(tweet_id, ())
    text = next((summary for summary, families in rows if focus.intersection(families)), None)
    if own := clean_text(text or next((summary for summary, _ in rows), None)):
        return own, "claim"
    view = graph.posts.get(tweet_id)
    if own := clean_text(view.text_excerpt if view is not None else None):
        return own, "text"
    labels = graph.tweet_labels.get(tweet_id, ())
    return (clean_text(f"Mentions {', '.join(labels)}.") if labels else ""), None


def _summary(graph: MeaningGraph, tweet_id: str, focus: set[str]) -> str:
    return _truncate(_summary_source(graph, tweet_id, focus)[0])


def _handle(graph: MeaningGraph, tweet_id: str, actor: str) -> str:
    view = graph.posts.get(tweet_id)
    return view.handle if view is not None and view.handle else actor


def _lead_unit(
    graph: MeaningGraph, thread: MeaningThread, posts: tuple[PostRef, ...], focus: set[str], leads: _LeadsShown
) -> _Unit | None:
    """The window's lead claim: the most corroborated dedup unit, informative among near ties (v1.3 to v1.5).

    Units (call 18's window summaries) that lead no earlier item compete when
    they have at least the top handle count, minus ``LEAD_CLAIM_HANDLE_SLACK``
    once that count reaches ``LEAD_CLAIM_SLACK_MIN_HANDLES``.  Among those, only
    claim summaries compete while there is one; otherwise the post texts and
    "Mentions ..." lines do.  The winner is, in order: a unit about the story
    (``_story_relevance``: a head, a facet or a member of the story is an
    endpoint of its own claim or the primary subject of one of its posts); the
    posts' own words before a "Mentions ..." line; a unit about a head or facet
    itself; more specifics; more handles; a unit where the head or a facet
    holds ``primary_subject`` on one of its posts; the latest post time; the
    anchor tweet id.  Among claim summaries this is (c) of v1.5: a claim about
    a head or facet wins before specifics.  ``None`` when the window has no
    summary.
    """

    return _lead_unit_for(graph, _thread_heads(thread), posts, focus, leads)


def _lead_unit_for(
    graph: MeaningGraph, heads: tuple[str, ...], posts: tuple[PostRef, ...], focus: set[str], leads: _LeadsShown
) -> _Unit | None:
    """``_lead_unit`` for any heads: a story's head and facets, or one subject family."""

    window = [post for post in posts if post[0] > graph.window_start]
    if not window:
        return None
    units = _units(graph, window, focus)
    seen: dict[int, _Unit] = {}
    for post in window:
        unit = units[post[1]]
        seen.setdefault(unit.index, unit)
    candidates = [unit for unit in seen.values() if unit.summary and not leads.holds(unit)]
    if not candidates:
        return None
    most = max(len(unit.actors) for unit in candidates)
    slack = LEAD_CLAIM_HANDLE_SLACK if most >= LEAD_CLAIM_SLACK_MIN_HANDLES else 0
    close = [unit for unit in candidates if len(unit.actors) >= most - slack]
    pool = [unit for unit in close if unit.claim] or close
    head_set = set(heads)

    def rank(unit: _Unit) -> tuple:
        direct, story = _story_relevance(graph, unit, head_set, focus)
        return (not story, not unit.own, not direct, -specifics(unit.summary), *_lead_claim_rank(graph, unit, heads))

    return min(pool, key=rank)


def _story_relevance(graph: MeaningGraph, unit: _Unit, heads: set[str], focus: set[str]) -> tuple[bool, bool]:
    """(about a head or facet, about the story at all) for one unit (v1.5).

    A family counts when it is an endpoint of the unit's own claim (the claim
    whose summary the unit shows) or holds ``primary_subject`` on one of its
    posts: a head or facet for the first answer, any family of the story's
    focus (its heads, their rolled-up members, seeds and children) for the second.
    """

    folded = unit.summary.casefold()
    story = False
    for _, tweet_id, _ in unit.posts:
        named = {family for family, role in graph.tweet_roles.get(tweet_id, ()) if role == "primary_subject"}
        for summary, families in graph.claim_summaries.get(tweet_id, ()):
            if summary.casefold() == folded:
                named.update(families)
        if not heads.isdisjoint(named):
            return True, True
        story = story or not focus.isdisjoint(named)
    return False, story


def specifics(text: str) -> int:
    """Digit groups, currency amounts, cashtags and capitalised multi-letter tokens in a summary.

    Contract addresses, URLs and t.co links are removed first (``_NOT_SPECIFIC_RE``):
    the digits and capitals inside ``DRKGYs...pump`` tell a reader nothing.
    """

    text = _NOT_SPECIFIC_RE.sub(" ", text)
    return sum(len(pattern.findall(text)) for pattern in _SPECIFIC_PATTERNS)


def _lead_claim_rank(graph: MeaningGraph, unit: _Unit, heads: tuple[str, ...]) -> tuple:
    primary = any(
        family in heads and role == "primary_subject"
        for _, tweet_id, _ in unit.posts
        for family, role in graph.tweet_roles.get(tweet_id, ())
    )
    return (-len(unit.actors), 0 if primary else 1, -unit.posts[-1][0].timestamp(), unit.posts[0][1])


def _lead_claim_row(graph: MeaningGraph, unit: _Unit) -> dict[str, Any]:
    """``summary``, ``handles``, ``eventAt`` and ``url`` (v1.3) plus the evidence-line fields (v1.4)."""

    row = _evidence_row(graph, unit, "lead_claim")
    return {key: row[key] for key in _LEAD_CLAIM_KEYS}


# --------------------------------------------------------------------------- rows


def _parent_row(graph: MeaningGraph, link: ThreadLink) -> dict[str, Any]:
    """A containment parent; ``hops`` is 1 for a direct parent (farther ones carry their path's weakest strength)."""

    family = graph.families[link.family]
    return {
        "key": family.key,
        "label": family.label,
        "kind": family.kind,
        "predicate": link.predicate,
        "strength": link.strength,
        "actors": link.actors,
        "source": link.source,
        "disputed": link.disputed,
        "hops": link.hops,
    }


def _child_row(graph: MeaningGraph, link: ThreadLink) -> dict[str, Any]:
    family = graph.families[link.family]
    row: dict[str, Any] = {
        "key": family.key,
        "label": family.label,
        "kind": family.kind,
        "actorsW": family.metrics.actors_w,
        "predicate": link.predicate,
    }
    if family.market is not None:
        row["market"] = _market_row(family.market)
    return row


def _lateral_row(graph: MeaningGraph, link: ThreadLink) -> dict[str, Any]:
    family = graph.families[link.family]
    return {
        "key": family.key,
        "label": family.label,
        "kind": family.kind,
        "actors": link.actors,
        "predicate": link.predicate,
        "strength": link.strength,
    }


def _edge_row(graph: MeaningGraph, item: MeaningEdge) -> dict[str, Any]:
    return {
        "predicate": item.predicate,
        "source": _label(graph, item.src),
        "target": _label(graph, item.dst),
        "sourceKey": item.src,
        "targetKey": item.dst,
        "actors": len(item.actors),
        "strength": item.strength,
    }


def _market_row(market: MarketFact) -> dict[str, Any]:
    return {
        "calledMcapUsd": market.called_mcap_usd,
        "latestMcapUsd": market.latest_mcap_usd,
        "peakMcapUsd": market.peak_mcap_usd,
        "firstCalledAt": _iso(market.first_called_at),
        "firstCallerHandle": market.first_caller_handle,
    }


def _allowed_claim(graph: MeaningGraph, link: ThreadLink) -> str:
    text = f"{predicate_human(link.predicate)} {_label(graph, link.family)}"
    if link.source == "onchain":
        return f"{text} (on-chain)"
    if link.source == "claim":
        return f"claimed {text} by {_accounts(link.actors)}"
    return f"{text} (from post labels)" if link.strength == MEDIUM else text


def _also_new_rows(graph: MeaningGraph, threads: ThreadSet, limits: MeaningLimits) -> list[dict[str, Any]]:
    """Fresh-token stories past the cap (``meaning_graph`` call 27), most accounts first, then rank."""

    rank = {head: index for index, head in enumerate(threads.also_new)}
    ordered = sorted(threads.also_new, key=lambda head: (-graph.families[head].metrics.actors_w, rank[head]))
    rows: list[dict[str, Any]] = []
    for head in ordered[: limits.max_also_new]:
        family = graph.families[head]
        parents = [link for link in containment_parents(graph, head, max_hops=limits.max_hops) if link.strength != WEAK]
        rows.append(
            {
                "key": family.key,
                "label": family.label,
                "kind": family.kind,
                "actorsW": family.metrics.actors_w,
                "parents": [_label(graph, link.family) for link in parents[: limits.max_related]],
            }
        )
    return rows


def _operator(graph: MeaningGraph, threads: ThreadSet, limits: MeaningLimits) -> dict[str, Any]:
    surfaced: set[str] = set(threads.also_new)
    for thread in threads.threads:
        surfaced |= {thread.head, *thread.facets, *thread.seeds}
        surfaced |= {link.family for link in (*thread.children, *thread.parents, *thread.lateral)}
    linkless = [
        family
        for key, family in graph.families.items()
        if key not in surfaced
        and family.metrics.is_new_node
        and family.metrics.actors_w >= LINKLESS_MIN_ACTORS
        and all(graph.edges[edge].predicate == COMENTION_PREDICATE for edge in graph.edges_by_family.get(key, ()))
    ]
    linkless.sort(key=lambda family: (-family.metrics.actors_w, family.key))
    cap = limits.max_operator_rows
    return {
        "unknownChainLabels": [
            {"label": row.label, "mentions": row.mentions, "actors": row.actors}
            for row in graph.unknown_chain_labels[:cap]
        ],
        "bindingConflicts": [
            {"ticker": row.ticker, "postChain": row.post_chain, "boundChain": row.bound_chain, "tweetId": row.tweet_id}
            for row in graph.binding_conflicts[:cap]
        ],
        "newNodesWithoutLinks": [
            {"key": family.key, "label": family.label, "kind": family.kind, "actorsW": family.metrics.actors_w}
            for family in linkless[:cap]
        ],
    }


# --------------------------------------------------------------------------- text helpers


def _label(graph: MeaningGraph, family: str) -> str:
    return graph.families[family].label


def _accounts(count: int) -> str:
    return "1 account" if count == 1 else f"{count} accounts"


def _within(seconds: int) -> str:
    """Spread wording such as "within 76 seconds"; from two minutes up it rounds up so "within" stays true."""

    if seconds < 120:
        amount, unit = max(seconds, 1), "second"
    elif seconds < 7_200:
        amount, unit = -(-seconds // 60), "minute"
    elif seconds < 172_800:
        amount, unit = -(-seconds // 3_600), "hour"
    else:
        amount, unit = -(-seconds // 86_400), "day"
    return f"within {amount} {unit}{'' if amount == 1 else 's'}"


def _hours(value: float) -> str:
    number = float(value)
    return str(int(number)) if number.is_integer() else f"{number:g}"


def _kind_word(kind: str) -> str:
    return _capital(" ".join(str(kind or "").replace("_", " ").split()) or "subject")


def _capital(text: str) -> str:
    return text[:1].upper() + text[1:]


_MONEY_UNITS = ((1.0, ""), (1e3, "k"), (1e6, "M"), (1e9, "B"))


def _money(value: float) -> str:
    """Compact USD figure: 42k, 1.5M; a value that rounds up to 1000 of a unit moves to the next unit."""

    amount = float(value)
    index = max((place for place, (threshold, _) in enumerate(_MONEY_UNITS) if abs(amount) >= threshold), default=0)
    while True:
        threshold, suffix = _MONEY_UNITS[index]
        scaled = amount / threshold
        text = f"{scaled:.0f}" if index == 0 or abs(scaled) >= 10 else f"{scaled:.1f}"
        if abs(float(text)) < 1000 or index == len(_MONEY_UNITS) - 1:
            return text.removesuffix(".0") + suffix
        index += 1


def _full_stop(text: str) -> str:
    """``text`` as a sentence: a full stop is added unless it already ends with one (quotes aside)."""

    return text if text.rstrip("\"')]").endswith((".", "!", "?")) else f"{text}."


def _truncate(text: str, limit: int = SUMMARY_MAX_CHARS) -> str:
    if len(text) <= limit:
        return text
    cut = text[: limit - 3]
    space = cut.rfind(" ")
    if space > limit // 2:
        cut = cut[:space]
    return cut.rstrip(" ,;:.") + "..."


def _iso(value: datetime | None) -> str | None:
    return value.astimezone(UTC).isoformat() if value is not None else None
