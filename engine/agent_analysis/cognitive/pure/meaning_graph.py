"""Pure meaning combine: one attributed graph over the meaning the stations already stored.

Open world
----------
Every example in the design (chains, launchpads, mascots, product reveals,
model launches, tokenized content, creators earning fees, trading agents) is an
illustration, never a qualification.  A thread head can be any kind FreshFact
produces: a person, a character or mascot, a narrative, a cultural or media
object, a real-world event, a mechanism, a project, a hashtag, an account or a
token.  Kinds and predicates travel as the strings extraction wrote, and no list
of kinds or predicates gates detection.  The single piece of structural
knowledge is ``CONTAINMENT_PREDICATES`` (child -> parent); every other predicate
flows as a lateral edge under its own name.  Token-likeness is read from the
node key (``asset:``, ``asset-candidate:``, ``ticker:``) and only decides which
families can ride a head and which open gaps apply.

Pipeline
--------
atoms -> node keys -> family merge -> attributed edges -> change of every family
against its own baseline -> seeds (``build_meaning_graph``) -> threads
(``grow_threads``).  ``meaning_compose`` turns threads into text.  Nothing here
reads storage, calls a provider, keeps global state or reads a clock; every
ordering is explicit, so shuffled input gives identical output.

Membership taxonomy (family merge, as amended by call 24)
--------------------------------------------------------
- STRONG, merges: a chain alias name equal to the core label of a node that is
  itself a chain (a ``chain:`` key, or a key of a kind in ``CHAIN_LIKE_KINDS``);
  a project label that is exactly a registry display name (call 30);
  a registry native ticker (``ChainAlias.tickers``) equal to the symbol of a
  ticker that is unscoped or scoped to that same chain; equal canonical refs; a
  post that names exactly one contract and exactly one ticker scoped to the same
  chain ("contract pairing").
- MEDIUM, merges only into an unregistered chain node: equal core labels, for
  nodes of a kind in ``MEDIUM_MERGE_KINDS`` and for unscoped tickers whose
  symbol is never paired with a contract or address in the read horizon
  (call 16).
- MEDIUM, merges label keys of one kind that differ only in punctuation
  (call 32), outside any chain family.
- A ticker paired with two or more contracts joins none of them (call 31).
- A ticker scoped to one chain never merges into another chain.
- WEAK, never merges: co-mention and label similarity short of core equality.
- Address identities (``asset:``, ``asset-candidate:``) never merge by label.

Judgement calls where the v1 specification was silent or ambiguous
------------------------------------------------------------------
1. ``baseline_daily`` is actor-days / B (distinct actors per baseline day,
   summed).  Distinct-over-B / B under-counts a loyal daily audience up to B
   times and turns every hub into a seed.  ``new_actors_W`` is the set
   difference A_W minus A_B, so it is never negative.
2. ``new_edges_W`` counts relation groups (direction, predicate) that the family
   gained inside the window.  A group with baseline evidence is routine (a hub
   gains new tokens every day) and is not new.  Single edges are new when their
   first evidence is inside the window.
3. Seed rule two ("a STRONG new containment edge") applies to the child side: a
   parent does not become a seed because it gained a child.
4. ``is_new_node`` and ``first_seen_at`` use the family's own atoms (a token's
   chain label is an atom of that chain); actor counts roll up through
   STRONG/MEDIUM containment.
5. An on-chain fact is a standing property: its edge dates from the subject's
   first social sighting (else ``observed_at``), so a snapshot refresh never
   looks like a new link.
6. The head is the seed ancestor at the greatest hop distance (ties: score,
   key); the heads of a containment cycle collapse to its best-scored member.
7. A token-like seed that rides an occasion head (a non-token head without
   containment children) joins that head's thread when the occasion ranks
   above it; a token that outscores the occasion keeps its own thread and is
   still listed as the occasion's child.  Token heads do not collect riders;
   related tokens stay in ``lateral``.
8. Co-mention skips any pair already joined by a typed edge.  The per-post pair
   cap takes pairs between the most discussed families first.
9. A claim endpoint resolves by ref, then by an equal label (exact, then core)
   among the same post's mentions, then by ``<kind>:<slug>``.  Family activity
   counts post authors; edge attribution counts claim actors.
10. A negating stance (``NEGATING_STANCES``) makes claim evidence WEAK and the
    edge disputed; on-chain or chain-label evidence on the same edge keeps its
    own strength.
11. A chain label is registered when it matches a registry alias or carries a
    resolver namespace.  An address on an unregistered chain is STRONG on that
    chain only when it ends with ``.<chain>`` (the address names its chain).
12. The atom cap keeps the newest annotation atoms by ``known_at``, so a cut eats
    the oldest baseline first.
13. The ticker guard fires when a post names chains and none of them is the
    bound chain.  The post chain is the smallest address chain, else the
    smallest chain ref.  Contract pairing then binds the guarded ticker to the
    post's single contract on that chain.
14. On-chain targets written as a namespaced key (``account:x:<handle>``) are
    used as keys; a plain label becomes ``<target_kind or 'launchpad'>:<slug>``.

v1.1 amendments (coordinator review of the core, 2026-09-28)
-------------------------------------------------------------
15. Lift floor.  A family is a seed only when its lift is at least
    ``SEED_MIN_LIFT``, it is a new node, or it gained a new containment parent
    type in the window: a STRONG or MEDIUM containment edge from the family whose
    (direction, predicate) group has no baseline evidence.  The floor gates both
    seed rules.  Like call 3 it is read on the child side, so a hub does not
    clear it because a new kind of child link reached it.
16. Contract-free ticker merge.  A ticker symbol is paired when, anywhere in the
    read horizon, a mention carrying it also carries an ``asset:`` ref or an
    address (an asset binding), a post names exactly that one symbol and exactly
    one address whatever their chain labels (an in-post pairing), or a claim ties
    it to an endpoint that is an address (a claim link; a claim between two
    tokens pairs neither).  A paired ticker never merges into a chain by its
    label; a registry native ticker always does.  Pairing is read per symbol
    because a bound mention is keyed by its asset, not by its ticker.  The
    same-chain contract pairing of the taxonomy still decides which address a
    ticker joins.
17. ``ChainAlias.chain_ref`` carries the registry chain ref.  A chain label, the
    chain of an asset ref or a ``chain:`` key equal to it resolves to the alias
    slug, so ``names`` holds spellings only.

v1.2 amendments (first run over production data, 2026-09-28)
-------------------------------------------------------------
18. Story clustering.  Once seeds are grouped under heads, threads whose window
    posts (the rolled posts of the head and of its seeds inside the window)
    overlap by at least ``STORY_MIN_JACCARD`` are one story; the overlap is read
    against the story's lead only (call 28).  The best-ranked thread leads and
    the other heads become its ``facets``.  Children and lateral neighbours are
    merged across the story's heads and deduplicated (the lead's link wins);
    parents stay the lead's own, because the text reads them as properties of
    the headline subject.  The thread cap counts stories.
19. Children ranking.  A child is moving when it is a new node or its lift
    reaches ``SEED_MIN_LIFT``.  Moving children come first, then the child's own
    score, actors_W and key; with at least ``CHILDREN_MOVING_MIN`` moving
    children the others are dropped and ``truncated_children`` is set.
20. Tone.  ``ClaimAtom.sentiment`` and ``risk_tags`` travel as extraction wrote
    them.  Every in-scope claim adds to its post's ``PostTone``, even one whose
    endpoints do not resolve: a stance or sentiment outside ``TONE_NO_READING``
    is a reading, and ``NEGATIVE_STANCES`` / ``NEGATIVE_SENTIMENTS`` make the
    post negative.  "critical" is not negative: extraction writes it for
    rivalry (``COMPETES_WITH``) inside bullish posts.
21. Roles.  ``tweet_roles`` keeps each post's (family, entity role) pairs so the
    composition can rank evidence by how squarely a post is about a story.
22. Hygiene.  ``lateral_neighbors`` skips a neighbour whose label has more than
    ``MENTIONED_WITH_MAX_WORDS`` words: such labels are open, sentence-like
    extraction phrases ("community forming around urmom"), not names.

v1.3 amendments (tone field, 2026-09-28)
------------------------------------------
23. Tone.  ``ClaimAtom.tone`` (FreshFact's own event tone) feeds the post tone
    the same way as ``stance``/``sentiment``: ``NEGATIVE_TONES`` names the
    negative-leaning values of the schema's closed enum (``negative``,
    ``cautionary``); ``mixed`` and ``unknown`` do not count, like call 20's
    "critical" stays out of ``NEGATIVE_STANCES``.

v1.4 amendments (branch review, 2026-09-28)
-------------------------------------------
24. Registry-safe merges.  Registered chain names are ordinary words
    (Optimism, Stable, Base, Robinhood), so a registry alias merges only a node
    that is itself a chain: a ``chain:`` key or a key of a kind in
    ``CHAIN_LIKE_KINDS``.  A ticker joins a registered chain only as that
    chain's native ticker, unscoped or scoped to the same chain, so
    ``ticker:<chain X>:T`` never lands on another chain.  The MEDIUM core-label
    merge targets unregistered chain nodes only.  Such a node is in the read
    because an address-backed chain label (the identity station keeps no other
    unregistered label) or a network/ecosystem entity named it, so a project
    with the same core names the same thing: "Near Protocol" joins
    ``chain:near``, while "Robinhood" the brokerage, "Base Protocol", the
    narrative "optimism", the mechanism "stable" and ``@base`` stay apart.  A
    registered chain family is labelled by its registry display (the alias's
    first spelling), never by a member label such as "$BASE".
25. Tone per family.  A claim's tone counts for a family only when one of its
    endpoints (source or target) is a member of that family; a story reads the
    tone of its head families.
    ``MeaningGraph.claim_tones`` keeps each claim's reading, negativity and risk
    tags with the families of its endpoints, and ``family_post_tone`` folds one
    post for a set of families.  ``post_tones`` still folds every claim.
26. Born-with links and the new-node floor.  A new node's links whose first
    evidence is at or before its own first sighting (the chain label and the
    launchpad of a token's first post, a claim made in that post) are its birth,
    not news: they do not count in ``new_edges_w``.  A link it gains afterwards
    does.  Under the containment rule a new node needs ``SEED_MIN_ACTORS``
    accounts, as under the score rule; ``CONTAINMENT_SEED_MIN_ACTORS`` stays
    for families with a history.
27. Fresh-token diversity.  At most ``FRESH_TOKEN_ITEMS`` stories may be led by
    a fresh token: a token-like new node with fewer than
    ``FRESH_TOKEN_ACTORS`` window accounts.  Later ones leave the story list
    (and the thread cap) for ``ThreadSet.also_new``, in rank order, so a normal
    night on a launchpad cannot crowd the stories out of the digest.
28. Stories are stars.  A thread joins the best-ranked story whose lead it
    overlaps by ``STORY_MIN_JACCARD``; overlap with another member does not
    chain threads together, so A~B and B~C with A and C apart are two stories.

v1.5 amendments (branch re-review, 2026-09-28)
----------------------------------------------
29. A path is as strong as its weakest edge.  ``containment_parents`` reports a
    farther ancestor with the weakest strength along the path that reached it
    (predicate, source and actors stay the last edge's), and a node reached by
    several paths at the same hop keeps the strongest of them.  One account's
    claim that $KARDA launched on UsePaid (MEDIUM) and two accounts saying
    UsePaid is deployed on Base (STRONG) make Base a MEDIUM ancestor of $KARDA,
    not a STRONG one.
30. An exact registry display name joins its chain.  A node of a kind in
    ``REGISTRY_DISPLAY_KINDS`` (``project``) joins a registered chain when one
    of its labels equals that chain's registry display name, case-insensitive,
    whole: not an alias spelling and not a core label.  Call 24 left the chains
    "Solana" and "Robinhood Chain", typed as projects, outside their families;
    "Robinhood" the brokerage, "Solana Labs" and "Base Protocol" stay apart.

v1.6 amendments (Cognitive pack integration, 2026-09-28)
--------------------------------------------------------
31. One ticker, several contracts.  A scoped ticker that contract pairing ties
    to two or more different contracts (chain and address) within the read
    horizon joins none of them and stays ``ticker:<chain>:<T>``.  A copycat
    minted under the same ticker therefore never lends its launchpad, creator
    or claims to the original, nor the original to it; each contract keeps its
    own family.
32. Punctuation-only spellings.  Label keys of one kind whose names differ
    only in characters other than letters and digits (``project:pumpfun``,
    ``project:pump-fun``, ``project:pump.fun``) merge (MEDIUM).  Keys of
    different kinds never merge this way, a key already joined to a chain
    pulls no sibling into it (the registry rules of calls 24 and 30 decide
    chain membership alone), and identities, addresses, chains and tickers
    (``PUNCTUATION_FOLD_EXCLUDED_KINDS``, and any key with a namespace such as
    ``account:x:<handle>``) never fold: a handle's underscore names another
    account.

Pack clocks (Cognitive pack slice, 2026-09-28)
----------------------------------------------
The graph keeps two clocks for the assessment pack's causal refs, and nothing
else reads them: ``post_known_at`` (per post, the latest ``known_at`` of the
atoms kept for it) and ``onchain_known_at`` (per family-level on-chain edge,
the latest ``observed_at`` of its provider facts).  Families, edges, threads
and every composed text are unchanged.
"""

from __future__ import annotations

import hashlib
import math
import re
from collections import Counter, defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field, fields
from datetime import UTC, datetime, timedelta
from typing import NamedTuple

CONTAINMENT_PREDICATES: frozenset[str] = frozenset(
    {"launched_on", "launched_via", "migrated_to", "on_chain", "deployed_on", "built_on", "part_of"}
)
"""The only structural knowledge in the combine.

An edge whose predicate (case-insensitive) is in this set points from a child
(source) to its parent (target): a token launched on a launchpad, an asset on a
chain, a project part of an ecosystem.  Containment drives actor roll-up, head
selection and the children/parents buckets.  Every other predicate, including
ones no one has seen yet, is a lateral edge that keeps its own name.
"""

LAUNCH_PREDICATES: frozenset[str] = frozenset(p for p in CONTAINMENT_PREDICATES if p.startswith("launched_"))
COMENTION_PREDICATE = "mentioned_with"
ON_CHAIN_PREDICATE = "on_chain"
CHAIN_KEY_PREFIX = "chain:"
TICKER_KEY_PREFIX = "ticker:"
ASSET_CANDIDATE_PREFIX = "asset-candidate:"
TOKEN_KEY_PREFIXES = ("asset:", ASSET_CANDIDATE_PREFIX, TICKER_KEY_PREFIX)
ADDRESS_KEY_PREFIXES = ("asset:", ASSET_CANDIDATE_PREFIX)
REGISTRY_ALIAS_SOURCE = "chain_registry"
# Mirrors polling.entity_resolver._REGISTERED_CHAIN_PREFIXES: the resolver stores
# only these namespaces as chain_ref and discards every other label.
REGISTERED_CHAIN_NAMESPACES = ("eip155:", "solana:")
# FreshFact stances: supportive, critical, skeptical, neutral, mixed, unknown.
# "critical" asserts a relation critically (WARNS_ABOUT); "skeptical" doubts it.
NEGATING_STANCES: frozenset[str] = frozenset({"negated", "skeptical"})
NEGATIVE_STANCES: frozenset[str] = frozenset({"skeptical", "negated", "negative"})
"""Claim stances that make a post read negative (call 20); "critical" is not one of them."""
NEGATIVE_SENTIMENTS: frozenset[str] = frozenset({"negative", "bearish"})
"""Claim sentiments that make a post read negative (call 20)."""
NEGATIVE_TONES: frozenset[str] = frozenset({"negative", "cautionary"})
"""Claim tones that make a post read negative (call 23).

Source: FreshFact's own enum, ``FactEvent.tone`` in
``agent_analysis/polling/fact_extract_schema.py`` (~L262): positive, negative,
cautionary, neutral, mixed, unknown.  Only "negative" and "cautionary" lean
negative; "mixed" reads both ways and "unknown" is the schema's own no-reading
value, so neither counts, the same way call 20 keeps "critical" out.
"""
TONE_NO_READING: frozenset[str] = frozenset({"unknown"})
"""The extraction's own "no reading" value: such a stance or sentiment says nothing about tone."""
GENERIC_TAIL_WORDS: frozenset[str] = frozenset(
    {"protocol", "network", "chain", "blockchain", "mainnet", "ecosystem", "foundation", "labs"}
)
CHAIN_LIKE_KINDS: frozenset[str] = frozenset({"network", "ecosystem"})
"""Key kinds that name a chain in their own right: only they (and ``chain:`` keys) join a chain alias (call 24).

The resolver keys a resolved network or ecosystem entity as ``chain:<slug>``;
an unresolved one keeps its kind as the key prefix (``network:near``).
"""
REGISTRY_DISPLAY_KINDS: frozenset[str] = frozenset({"project"})
"""Key kinds that join a registered chain when a label is exactly its registry display name (call 30).

"Solana" or "Robinhood Chain" typed as a project is the chain; "Robinhood" (the
brokerage), "Solana Labs" or the alias spelling "robinhoodchain" is not.
"""
MEDIUM_MERGE_KINDS: frozenset[str] = frozenset({"project", "network", "ecosystem"})
"""Key kinds whose core label may join an unregistered chain node (call 24); tickers follow call 16.

A narrative, a mechanism, a person or an account that shares a chain's core
label ("optimism", "stable", ``@base``) is a different subject.
"""
PUNCTUATION_FOLD_EXCLUDED_KINDS: frozenset[str] = frozenset(
    {"account", "person", "handle", "social_account", "wallet", "chain", "ticker", "asset", "asset-candidate"}
)
"""Key kinds whose spellings never merge by punctuation (call 32): identities, addresses, chains and tickers."""

MEANING_CORE_VERSION = "meaning_core_v1.6"
"""The amendment level of this core (the docstring's calls); consumers that cite the combine carry it."""

STRONG, MEDIUM, WEAK = "strong", "medium", "weak"
STRENGTH_RANK: Mapping[str, int] = {WEAK: 0, MEDIUM: 1, STRONG: 2}
SOURCE_PRIORITY = ("onchain", "claim", "chain_label", "comention")

# Code-owned baseline constants of the change formula (specification section 5).
DEFAULT_WINDOW_HOURS = 12
DEFAULT_BASELINE_DAYS = 7
SEED_MIN_ACTORS = 3
SEED_MIN_SCORE = 3.0
SEED_MIN_LIFT = 1.5
"""Lift floor of both seed rules (call 15).

Below it a family is a seed only as a new node or with a new containment parent
type.  A churning hub (expected 250 accounts, 300 in the window, 150 of them new)
has a lift of 1.2 and still reaches ``SEED_MIN_SCORE`` on its new accounts alone.
"""
CONTAINMENT_SEED_MIN_ACTORS = 2
NEW_EDGE_WEIGHT = 1.5
NEW_EDGE_CAP = 5
NEW_NODE_BONUS = 2.0
STRONG_CLAIM_MIN_ACTORS = 2
RIDER_MIN_COMENTION_ACTORS = 2
STORY_MIN_JACCARD = 0.5
"""Window-post overlap (Jaccard) at which two threads are one story (call 18).

On the first production run one conversation (three accounts proposing a bowtie
mascot for NEAR) came out as separate items headed "NEAR Protocol", "Muse Agent"
and "Henry Bowtie Mascot", each built from the same three posts (Jaccard 1.0).
Half the posts shared is the point where a second item stops adding a story.
"""
CHILDREN_MOVING_MIN = 3
"""With this many moving children, children that are not moving are dropped (call 19)."""
FRESH_TOKEN_ACTORS = 5
"""A token-like new node with fewer window accounts than this is a fresh token (call 27).

Three shill accounts on a token minted tonight are a normal night on a launchpad
(15 such tokens took 11 of the 12 digest slots in the review's replay); five
distinct accounts on a new token is where it starts to be a story of its own.
"""
FRESH_TOKEN_ITEMS = 3
"""At most this many stories may be led by a fresh token; later ones are listed as also new (call 27)."""
MENTIONED_WITH_MAX_WORDS = 3
"""A lateral neighbour label with more words than this is a sentence-like phrase, not a name (call 22).

Names run to three words ("Henry Bowtie Mascot", "Tesla robotaxi reveal");
extraction's open labels run longer ("community forming around urmom",
"Meta completely changed overnight").
"""

EdgeKey = tuple[str, str, str]
PostRef = tuple[datetime, str, str]


@dataclass(frozen=True, slots=True)
class MeaningLimits:
    """Bounds for graph assembly, thread growth and composition."""

    max_atoms: int = 80_000
    comention_pairs_per_post: int = 20
    max_hops: int = 3
    max_threads: int = 12
    max_evidence: int = 4
    max_children: int = 5
    max_related: int = 3
    max_new_edges: int = 5
    max_members: int = 20
    max_operator_rows: int = 20
    max_also_new: int = 12

    def __post_init__(self) -> None:
        for item in fields(self):
            if getattr(self, item.name) < 1:
                raise ValueError(f"meaning limit {item.name} must be positive")


DEFAULT_LIMITS = MeaningLimits()


# --------------------------------------------------------------------------- atoms


@dataclass(frozen=True, slots=True)
class PostAtom:
    tweet_id: str
    handle: str
    event_at: datetime
    known_at: datetime
    url: str | None = None
    text_excerpt: str | None = None


@dataclass(frozen=True, slots=True)
class EntityMention:
    """One entity annotation.  ``kind`` is any string and is never validated."""

    tweet_id: str
    handle: str
    event_at: datetime
    known_at: datetime
    label: str
    normalized_label: str
    kind: str
    role: str | None = None
    canonical_ref: str | None = None
    chain_label: str | None = None
    address: str | None = None
    resolution_status: str | None = None


@dataclass(frozen=True, slots=True)
class ClaimAtom:
    """One FreshFact relation or event.  ``predicate`` is any string.

    ``stance`` (relations), ``sentiment``, ``tone`` and ``risk_tags`` (events)
    are the extraction's own values; they only feed the post tone (call 20,
    call 23).
    """

    tweet_id: str
    event_at: datetime
    known_at: datetime
    actor_handles: tuple[str, ...]
    predicate: str
    summary: str | None = None
    source_label: str | None = None
    source_kind: str | None = None
    source_ref: str | None = None
    target_label: str | None = None
    target_kind: str | None = None
    target_ref: str | None = None
    authored: bool | None = None
    stance: str | None = None
    sentiment: str | None = None
    risk_tags: tuple[str, ...] = ()
    tone: str | None = None


@dataclass(frozen=True, slots=True)
class OnchainFact:
    """A provider fact about a subject, e.g. launched_via pump or created_by account:x:<handle>."""

    subject_ref: str
    predicate: str
    target_label: str
    observed_at: datetime
    provider: str
    target_kind: str | None = None


@dataclass(frozen=True, slots=True)
class MarketFact:
    subject_ref: str
    first_called_at: datetime | None
    first_caller_handle: str | None
    called_mcap_usd: float | None
    latest_mcap_usd: float | None
    peak_mcap_usd: float | None
    observed_at: datetime


@dataclass(frozen=True, slots=True)
class ChainAlias:
    """Spellings of one chain.

    ``names`` carries the spellings that should resolve to ``slug`` (``Solana``)
    and ``tickers`` its native tickers (``SOL``).  ``chain_ref`` is the registry
    chain ref (``solana:mainnet``, ``eip155:8453``): a chain label, the chain of
    an asset ref or a ``chain:`` key equal to it resolves to ``slug``.
    ``source`` equal to ``REGISTRY_ALIAS_SOURCE`` marks a registered chain; any
    other source is an observed label.
    """

    slug: str
    names: tuple[str, ...] = ()
    tickers: tuple[str, ...] = ()
    source: str = REGISTRY_ALIAS_SOURCE
    chain_ref: str | None = None


# --------------------------------------------------------------------------- graph


@dataclass(frozen=True, slots=True)
class FamilyMetrics:
    actors_w: int
    posts_w: int
    actors_b: int
    baseline_daily: float
    expected_w: float
    lift: float
    new_actors_w: int
    is_new_node: bool
    first_seen_at: datetime | None
    new_edges_w: int
    lift_component: float
    links_component: float
    new_node_component: float
    score: float
    is_seed: bool


@dataclass(frozen=True, slots=True)
class Family:
    key: str
    members: tuple[str, ...]
    label: str
    kind: str
    token_like: bool
    addresses: tuple[str, ...]
    untracked_chain_label: str | None
    market: MarketFact | None
    metrics: FamilyMetrics


class MeaningEdge(NamedTuple):
    """One family-level edge with its attribution (a tuple: cheap for 100k edges)."""

    src: str
    predicate: str
    dst: str
    containment: bool
    actors: tuple[str, ...]
    post_refs: tuple[tuple[datetime, str], ...]
    first_at: datetime
    last_at: datetime
    sources: tuple[str, ...]
    strength: str
    disputed: bool
    is_new: bool

    @property
    def key(self) -> EdgeKey:
        return (self.src, self.predicate, self.dst)

    @property
    def primary_source(self) -> str:
        return self.sources[0] if self.sources else "comention"


@dataclass(frozen=True, slots=True)
class PostView:
    tweet_id: str
    handle: str
    event_at: datetime
    url: str | None
    text_excerpt: str | None


@dataclass(frozen=True, slots=True)
class BindingConflict:
    ticker: str
    post_chain: str
    bound_chain: str
    tweet_id: str


@dataclass(frozen=True, slots=True)
class ChainLabelStat:
    slug: str
    label: str
    mentions: int
    actors: int


@dataclass(frozen=True, slots=True)
class PostTone:
    """What the claims on one post say about its tone, as extraction wrote it (call 20).

    ``reading`` is true when a claim carries a stance or sentiment, ``negative``
    when one of them is negative; ``risk_tags`` is the union of the claims' tags.
    """

    reading: bool
    negative: bool
    risk_tags: tuple[str, ...] = ()


@dataclass(frozen=True, slots=True)
class ClaimTone:
    """One claim's tone reading and the families its endpoints belong to (call 25)."""

    families: tuple[str, ...]
    reading: bool
    negative: bool
    risk_tags: tuple[str, ...] = ()


@dataclass(frozen=True)
class MeaningGraph:
    cutoff_at: datetime
    window_hours: float
    baseline_days: int
    window_start: datetime
    horizon_start: datetime
    limits: MeaningLimits
    families: Mapping[str, Family]
    family_of: Mapping[str, str]
    edges: Mapping[EdgeKey, MeaningEdge]
    edges_by_family: Mapping[str, tuple[EdgeKey, ...]]
    parents_of: Mapping[str, tuple[EdgeKey, ...]]
    children_of: Mapping[str, tuple[EdgeKey, ...]]
    containment_up: Mapping[str, tuple[EdgeKey, ...]]
    descendants: Mapping[str, tuple[str, ...]]
    posts: Mapping[str, PostView]
    family_posts: Mapping[str, tuple[PostRef, ...]]
    family_baseline_actors: Mapping[str, frozenset[str]]
    tweet_labels: Mapping[str, tuple[str, ...]]
    claim_summaries: Mapping[str, tuple[tuple[str, tuple[str, ...]], ...]]
    binding_conflicts: tuple[BindingConflict, ...]
    unknown_chain_labels: tuple[ChainLabelStat, ...]
    atoms_truncated: bool
    data_as_of: datetime | None
    tweet_roles: Mapping[str, tuple[tuple[str, str], ...]] = field(default_factory=dict)
    """Per post: the (family, entity role) pairs of its mentions (call 21)."""
    post_tones: Mapping[str, PostTone] = field(default_factory=dict)
    """Per post: the tone its claims carry (call 20)."""
    claim_tones: Mapping[str, tuple[ClaimTone, ...]] = field(default_factory=dict)
    """Per post: each claim's tone with the families of its endpoints (call 25)."""
    post_known_at: Mapping[str, datetime] = field(default_factory=dict)
    """Per post: the latest ``known_at`` among the atoms the graph kept for it (the post and its annotations)."""
    onchain_known_at: Mapping[EdgeKey, datetime] = field(default_factory=dict)
    """Per family-level on-chain edge: the latest ``observed_at`` of the provider facts behind it."""

    def family_post_tone(self, tweet_id: str, families: Iterable[str]) -> PostTone | None:
        """The tone of one post's claims about ``families`` (call 25); ``None`` when none of them says anything."""

        wanted = families if isinstance(families, (set, frozenset)) else set(families)
        reading = negative = False
        tags: set[str] = set()
        for tone in self.claim_tones.get(tweet_id, ()):
            if wanted.isdisjoint(tone.families):
                continue
            reading = reading or tone.reading
            negative = negative or tone.negative
            tags.update(tone.risk_tags)
        if not (reading or tags):
            return None
        return PostTone(reading, negative, tuple(sorted(tags)))

    def family_for(self, ref: str) -> Family | None:
        key = self.family_of.get(str(ref or "").strip())
        return self.families.get(key) if key is not None else None

    def rolled_keys(self, family: str) -> tuple[str, ...]:
        """The family and its STRONG/MEDIUM containment descendants."""

        return (family, *self.descendants.get(family, ()))

    def rolled_posts(self, family: str) -> tuple[PostRef, ...]:
        """Distinct posts on the rolled-up family, oldest first: (event_at, tweet_id, actor)."""

        best: dict[str, tuple[datetime, str]] = {}
        for key in self.rolled_keys(family):
            for event_at, tweet_id, actor in self.family_posts.get(key, ()):
                current = best.get(tweet_id)
                if current is None or (event_at, actor) < current:
                    best[tweet_id] = (event_at, actor)
        return tuple(sorted((event_at, tweet_id, actor) for tweet_id, (event_at, actor) in best.items()))

    def rolled_baseline_actors(self, family: str) -> frozenset[str]:
        actors: set[str] = set()
        for key in self.rolled_keys(family):
            actors |= self.family_baseline_actors.get(key, frozenset())
        return frozenset(actors)


@dataclass(frozen=True, slots=True)
class ThreadLink:
    """One related family and the edge that links it to the thread."""

    family: str
    predicate: str
    strength: str
    actors: int
    source: str
    disputed: bool
    hops: int
    family_is_source: bool
    edge: EdgeKey


@dataclass(frozen=True, slots=True)
class MeaningThread:
    """One story.  ``facets`` are the heads of the threads merged into it (call 18), best first.

    ``children_mode`` is ``containment``, ``riding``, ``mixed`` (a story whose
    heads contribute both kinds) or ``none``.
    """

    key: str
    head: str
    score: float
    seeds: tuple[str, ...]
    children_mode: str
    children: tuple[ThreadLink, ...]
    parents: tuple[ThreadLink, ...]
    lateral: tuple[ThreadLink, ...]
    truncated_children: bool
    truncated_parents: bool
    truncated_lateral: bool
    facets: tuple[str, ...] = ()


@dataclass(frozen=True, slots=True)
class ThreadSet:
    """Ranked stories.  ``also_new`` lists, in rank order, the heads of fresh-token stories past the cap (call 27)."""

    threads: tuple[MeaningThread, ...]
    truncated: bool
    limits: MeaningLimits
    also_new: tuple[str, ...] = ()


# --------------------------------------------------------------------------- text helpers

_SLUG_RE = re.compile(r"[^a-z0-9]+")
_WORD_RE = re.compile(r"[^\W_]+")
_NAMESPACED_RE = re.compile(r"^[a-z][a-z0-9_-]*:\S+$")
_TEXT_TABLE = str.maketrans(
    {
        "\u2010": "-",
        "\u2011": "-",
        "\u2012": "-",
        "\u2013": "-",
        "\u2014": "-",
        "\u2015": "-",
        "\u2212": "-",
        "\u2018": "'",
        "\u2019": "'",
        "\u201a": "'",
        "\u201b": "'",
        "\u2032": "'",
        "\u201c": '"',
        "\u201d": '"',
        "\u201e": '"',
        "\u201f": '"',
        "\u2033": '"',
        "\u00ab": '"',
        "\u00bb": '"',
        "\u2026": "...",
    }
)


def clean_text(value: object) -> str:
    """Collapse whitespace, keep ASCII quotes and replace em/en dashes."""

    if value is None:
        return ""
    return " ".join(str(value).translate(_TEXT_TABLE).split())


def slugify(value: str) -> str:
    """Same slug rule as the entity resolver, so ``<kind>:<slug>`` keys meet its refs."""

    text = str(value or "")
    slug = _SLUG_RE.sub("-", text.casefold()).strip("-")
    return slug[:100] or hashlib.sha256(text.encode()).hexdigest()[:24]


def core_label(value: str) -> str:
    """Casefolded words without ``$``/``#`` and without generic trailing words."""

    words = _WORD_RE.findall(str(value or "").casefold())
    while len(words) > 1 and words[-1] in GENERIC_TAIL_WORDS:
        words.pop()
    return " ".join(words)


def predicate_human(predicate: str) -> str:
    return " ".join(str(predicate).replace("_", " ").casefold().split())


def actor_key(handle: object) -> str:
    text = str(handle or "").strip()
    if text.casefold().startswith("x:"):
        text = text[2:]
    return text.lstrip("@").casefold()


def is_token_like(key: str) -> bool:
    return key.startswith(TOKEN_KEY_PREFIXES)


def _utc(value: datetime) -> datetime:
    if isinstance(value, datetime) and value.tzinfo is UTC:
        return value
    if not isinstance(value, datetime) or value.utcoffset() is None:
        raise ValueError("meaning atoms require timezone-aware datetimes")
    return value.astimezone(UTC)


def _tweet_id(value: object) -> str:
    text = str(value or "").strip()
    if ":" not in text:
        return text
    for prefix in ("tweet:", "x:"):
        if text.casefold().startswith(prefix):
            return text[len(prefix) :]
    return text


def _kind(value: object) -> str:
    return str(value or "").strip().casefold().replace(":", "_") or "unknown"


def _predicate(value: object) -> str:
    return "_".join(str(value or "").strip().casefold().split())


def _tone_value(value: object) -> str:
    """A stance, sentiment or risk tag as written, folded; the "no reading" value becomes empty."""

    text = _predicate(value)
    return "" if text in TONE_NO_READING else text


def _clean_ref(value: object) -> str:
    return str(value or "").strip()


def _norm_address(value: object) -> str:
    text = str(value or "").strip()
    return text.casefold() if text.casefold().startswith("0x") else text


def _ticker_symbol(label: object, kind: str) -> str | None:
    text = str(label or "").strip()
    if not (text.startswith("$") or kind == "ticker"):
        return None
    symbol = "".join(text.lstrip("$").split()).replace(":", "").upper()
    return symbol or None


def _asset_ref_chain(ref: str) -> str | None:
    """``asset:<namespace>:<reference>:<address>`` -> ``<namespace>:<reference>``."""

    parts = ref.split(":")
    if len(parts) >= 4 and parts[0] == "asset":
        return f"{parts[1]}:{parts[2]}"
    return None


def _label_part(key: str) -> str:
    return key.rsplit(":", 1)[-1]


def _short(text: str) -> str:
    if len(text) > 16 and " " not in text:
        return f"{text[:4]}...{text[-4:]}"
    return text


def _lookup_keys(text: str) -> tuple[str, ...]:
    exact = str(text or "").strip().casefold()
    core = core_label(exact)
    return tuple(dict.fromkeys(key for key in (exact, core) if key))


# --------------------------------------------------------------------------- builder internals


class _AliasBook:
    """Chain aliases as lookup tables from a spelling or a chain ref to one chain slug."""

    def __init__(self, aliases: Iterable[ChainAlias]) -> None:
        self._names: dict[str, tuple[set[str], set[str]]] = {}
        self._tickers: dict[str, tuple[set[str], set[str]]] = {}
        self._refs: dict[str, tuple[set[str], set[str]]] = {}
        self.registered: set[str] = set()
        self._display: dict[str, str] = {}
        self._registry_display: dict[str, set[str]] = {}  # casefolded registry display name -> slugs
        self._resolved: dict[str, tuple[str, bool]] = {}
        ordered = sorted(
            aliases,
            key=lambda row: (
                row.source != REGISTRY_ALIAS_SOURCE,
                row.slug,
                row.names,
                row.tickers,
                row.source,
                row.chain_ref or "",
            ),
        )
        for alias in ordered:
            slug = slugify(alias.slug)
            registry = alias.source == REGISTRY_ALIAS_SOURCE
            if registry:
                self.registered.add(slug)
            for text in (alias.slug, *alias.names):
                self._add(self._names, _lookup_keys(text), slug, registry)
            for text in alias.tickers:
                self._add(self._tickers, _lookup_keys(text), slug, registry)
            if chain_ref := str(alias.chain_ref or "").strip().casefold():
                self._add(self._refs, (chain_ref,), slug, registry)
            display = next((clean_text(name) for name in alias.names if ":" not in name and clean_text(name)), None)
            if display and slug not in self._display:
                self._display[slug] = display
            if display and registry:
                self._registry_display.setdefault(display.casefold(), set()).add(slug)

    @staticmethod
    def _add(index: dict[str, tuple[set[str], set[str]]], keys: Iterable[str], slug: str, registry: bool) -> None:
        for key in keys:
            registry_slugs, all_slugs = index.setdefault(key, (set(), set()))
            all_slugs.add(slug)
            if registry:
                registry_slugs.add(slug)

    @staticmethod
    def _pick(entry: tuple[set[str], set[str]] | None) -> str | None:
        if entry is None:
            return None
        registry_slugs, all_slugs = entry
        if registry_slugs:
            return next(iter(registry_slugs)) if len(registry_slugs) == 1 else None
        return next(iter(all_slugs)) if len(all_slugs) == 1 else None

    def lookup(self, text: str, *, names: bool = True, tickers: bool = True) -> str | None:
        """A spelling -> slug through alias names and/or native tickers."""

        indexes = [index for index, wanted in ((self._names, names), (self._tickers, tickers)) if wanted]
        for key in _lookup_keys(text):
            for index in indexes:
                slug = self._pick(index.get(key))
                if slug is not None:
                    return slug
        return None

    def resolve(self, label: str) -> tuple[str, bool]:
        """A chain label or chain ref -> (slug, registered); memoised per build."""

        found = self._resolved.get(label)
        if found is None:
            text = str(label or "").strip()
            slug = self._pick(self._refs.get(text.casefold())) or self.lookup(text)
            if slug is None:
                slug = slugify(core_label(text) or text)
            registered = slug in self.registered or text.casefold().startswith(REGISTERED_CHAIN_NAMESPACES)
            found = self._resolved[label] = (slug, registered)
        return found

    def chain_key_slug(self, key: str) -> str:
        return self.resolve(key[len(CHAIN_KEY_PREFIX) :])[0]

    def display(self, slug: str) -> str | None:
        return self._display.get(slug)

    def display_slug(self, label: str) -> str | None:
        """The one registered chain whose registry display name is exactly ``label`` (case-insensitive)."""

        slugs = self._registry_display.get(clean_text(label).casefold(), set())
        return next(iter(slugs)) if len(slugs) == 1 else None


class _Node:
    __slots__ = ("labels", "kinds", "touches", "from_ref", "addresses", "mentions", "untracked_chain")

    def __init__(self) -> None:
        self.labels: Counter[str] = Counter()
        self.kinds: Counter[str] = Counter()
        self.touches: list[tuple[datetime, str, str]] = []
        self.from_ref = False
        self.addresses: set[str] = set()
        self.mentions = 0
        self.untracked_chain: str | None = None


class _Own:
    """A family's own activity, before roll-up."""

    __slots__ = ("actors_w", "posts_w", "actors_b", "days", "first_at", "posts")

    def __init__(self) -> None:
        self.actors_w: set[str] = set()
        self.posts_w: set[str] = set()
        self.actors_b: set[str] = set()
        self.days: dict[int, set[str]] = defaultdict(set)
        self.first_at: datetime | None = None
        self.posts: dict[str, tuple[datetime, str]] = {}


class _EdgeAcc:
    """Evidence for one family-level edge; claim stances are kept apart for strength."""

    __slots__ = ("sources", "actors", "supporting", "negating", "strong_chain", "posts", "first", "last")

    def __init__(self, source: str) -> None:
        self.sources = {source}
        self.actors: set[str] = set()
        self.supporting: set[str] | None = None
        self.negating: set[str] | None = None
        self.strong_chain = False
        self.posts: dict[str, datetime] = {}
        self.first: datetime | None = None
        self.last: datetime | None = None

    def add(self, tweet_id: str | None, at: datetime, actors: Iterable[str] = ()) -> None:
        self.actors.update(actors)
        if self.first is None or at < self.first:
            self.first = at
        if self.last is None or at > self.last:
            self.last = at
        if tweet_id:
            current = self.posts.get(tweet_id)
            if current is None or at < current:
                self.posts[tweet_id] = at

    def claim(self, actors: Iterable[str], *, negating: bool) -> None:
        if negating:
            self.negating = (self.negating or set()) | set(actors)
        else:
            self.supporting = (self.supporting or set()) | set(actors)

    def freeze(self, key: EdgeKey, window_start: datetime) -> MeaningEdge:
        sources = self.sources
        rank = 2 if "onchain" in sources else 0
        if "chain_label" in sources:
            rank = max(rank, 2 if self.strong_chain else 1)
        if "claim" in sources:
            supporting = len(self.supporting or ())
            if self.negating:
                claim_rank = 0
            elif supporting >= STRONG_CLAIM_MIN_ACTORS:
                claim_rank = 2
            else:
                claim_rank = 1 if supporting else 0
            rank = max(rank, claim_rank)
        if self.first is None or self.last is None:
            raise ValueError("an edge needs at least one piece of evidence")
        src, predicate, dst = key
        posts = self.posts
        return MeaningEdge(
            src,
            predicate,
            dst,
            predicate in CONTAINMENT_PREDICATES,
            tuple(sorted(self.actors)) if len(self.actors) > 1 else tuple(self.actors),
            tuple(sorted((at, tweet_id) for tweet_id, at in posts.items()))
            if len(posts) > 1
            else tuple((at, tweet_id) for tweet_id, at in posts.items()),
            self.first,
            self.last,
            tuple(source for source in SOURCE_PRIORITY if source in sources),
            (WEAK, MEDIUM, STRONG)[rank],
            bool(self.negating),
            self.first > window_start,
        )


class _UnionFind:
    def __init__(self) -> None:
        self.parent: dict[str, str] = {}

    def find(self, key: str) -> str:
        parent = self.parent
        root = key
        while parent.setdefault(root, root) != root:
            root = parent[root]
        while parent[key] != root:
            parent[key], key = root, parent[key]
        return root

    def union(self, left: str, right: str) -> None:
        a, b = self.find(left), self.find(right)
        if a != b:
            if b < a:
                a, b = b, a
            self.parent[b] = a


def _freeze_index(index: Mapping[str, list[EdgeKey]]) -> dict[str, tuple[EdgeKey, ...]]:
    return {key: tuple(value) for key, value in index.items()}


def _walk(
    start: str,
    edge_keys: Mapping[str, tuple[EdgeKey, ...]],
    edges: Mapping[EdgeKey, MeaningEdge],
    *,
    upward: bool,
    max_hops: int,
) -> list[tuple[str, int, MeaningEdge]]:
    """Breadth-first containment walk, cycle-safe and bounded by ``max_hops``."""

    seen = {start}
    frontier = [start]
    found: list[tuple[str, int, MeaningEdge]] = []
    for hop in range(1, max_hops + 1):
        following: list[str] = []
        for node in frontier:
            for key in edge_keys.get(node, ()):
                edge = edges[key]
                other = edge.dst if upward else edge.src
                if other in seen:
                    continue
                seen.add(other)
                found.append((other, hop, edge))
                following.append(other)
        if not following:
            break
        frontier = following
    return found


class _GraphBuilder:
    def __init__(
        self,
        *,
        cutoff: datetime,
        window_hours: float,
        baseline_days: int,
        limits: MeaningLimits,
        aliases: Iterable[ChainAlias],
    ) -> None:
        self.cutoff = cutoff
        self.window_hours = window_hours
        self.baseline_days = baseline_days
        self.window_start = cutoff - timedelta(hours=window_hours)
        self.horizon_start = self.window_start - timedelta(days=baseline_days)
        self.limits = limits
        self.book = _AliasBook(aliases)
        self.nodes: dict[str, _Node] = {}
        self.posts: dict[str, PostView] = {}
        self.tweet_meta: dict[str, tuple[str, datetime]] = {}
        self.tweet_keys: dict[str, list[str]] = {}
        self.tweet_labels: dict[str, tuple[str, ...]] = {}
        self.tweet_index: dict[str, tuple[dict[str, str], dict[str, str]]] = {}
        self.rekeyed: dict[tuple[str, str], str] = {}
        self.pairings: set[tuple[str, str]] = set()
        self.paired_symbols: set[str] = set()
        self.chain_obs: list[tuple[str, str, bool, str, str, datetime]] = []
        self.claim_obs: list[tuple[str | None, str, str, tuple[str, ...], bool, str, datetime]] = []
        self.onchain_obs: list[tuple[str, str, str, datetime]] = []
        self.claim_texts: dict[str, list[tuple[str, tuple[str, ...]]]] = defaultdict(list)
        self.tweet_roles: dict[str, set[tuple[str, str]]] = {}
        self.tones: dict[str, tuple[bool, bool, frozenset[str]]] = {}
        self.claim_tones: dict[str, list[tuple[tuple[str, ...], bool, bool, frozenset[str]]]] = defaultdict(list)
        self.markets: dict[str, MarketFact] = {}
        self.conflicts: set[BindingConflict] = set()
        self.chain_stats: dict[str, tuple[Counter[str], set[str], list[int]]] = {}
        self.data_as_of: datetime | None = None
        self.post_known: dict[str, datetime] = {}
        self.onchain_seen: dict[EdgeKey, datetime] = {}
        self._texts: dict[object, str] = {}
        self._cores: dict[str, str] = {}
        self._actors: dict[object, str] = {}
        self._kinds: dict[object, str] = {}
        self._roles: dict[object, str] = {}
        self._symbols: dict[tuple[object, str], str | None] = {}

    # -- reading ---------------------------------------------------------------

    def _in_scope(self, event_at: datetime, known_at: datetime) -> bool:
        return known_at <= self.cutoff and self.horizon_start < event_at <= self.cutoff

    def _known(self, at: datetime) -> None:
        if self.data_as_of is None or at > self.data_as_of:
            self.data_as_of = at

    def _post_known(self, tweet_id: str, at: datetime) -> None:
        current = self.post_known.get(tweet_id)
        if current is None or at > current:
            self.post_known[tweet_id] = at

    def node(self, key: str) -> _Node:
        node = self.nodes.get(key)
        if node is None:
            node = self.nodes[key] = _Node()
        return node

    def read_posts(self, posts: Iterable[PostAtom]) -> None:
        scoped: list[tuple[datetime, datetime, str, tuple, PostAtom]] = []
        for post in posts:
            event_at, known_at = _utc(post.event_at), _utc(post.known_at)
            if self._in_scope(event_at, known_at):
                scoped.append((known_at, event_at, _tweet_id(post.tweet_id), _post_order(post), post))
        for known_at, event_at, tweet_id, _, post in sorted(scoped, key=lambda row: row[:4]):
            if not tweet_id or tweet_id in self.posts:
                continue
            handle = str(post.handle or "").strip().lstrip("@")
            self.posts[tweet_id] = PostView(tweet_id, handle, event_at, post.url, clean_text(post.text_excerpt) or None)
            self.tweet_meta.setdefault(tweet_id, (actor_key(handle), event_at))
            self._known(known_at)
            self._post_known(tweet_id, known_at)

    def read_annotations(self, mentions: Iterable[EntityMention], claims: Iterable[ClaimAtom]) -> bool:
        ranked: list[tuple[tuple, EntityMention | ClaimAtom]] = []
        for mention in mentions:
            event_at, known_at = _utc(mention.event_at), _utc(mention.known_at)
            if self._in_scope(event_at, known_at):
                ranked.append(((known_at, event_at, _tweet_id(mention.tweet_id), 0, _mention_order(mention)), mention))
        for claim in claims:
            event_at, known_at = _utc(claim.event_at), _utc(claim.known_at)
            if self._in_scope(event_at, known_at):
                ranked.append(((known_at, event_at, _tweet_id(claim.tweet_id), 1, _claim_order(claim)), claim))
        truncated = len(ranked) > self.limits.max_atoms
        if truncated:
            ranked.sort(key=lambda row: row[0], reverse=True)
            ranked = ranked[: self.limits.max_atoms]
        ranked.sort(key=lambda row: row[0])
        groups: dict[str, list[tuple[datetime, EntityMention]]] = {}
        kept_claims: list[tuple[str, datetime, ClaimAtom]] = []
        for rank, atom in ranked:
            self._known(rank[0])
            if rank[2]:
                self._post_known(rank[2], rank[0])
            if isinstance(atom, EntityMention):
                groups.setdefault(rank[2], []).append((rank[1], atom))
            else:
                kept_claims.append((rank[2], rank[1], atom))
        for tweet_id, group in groups.items():
            self._read_post_mentions(tweet_id, group)
        for tweet_id, event_at, claim in kept_claims:
            self._read_claim(tweet_id, event_at, claim)
        return truncated

    def _text(self, value: object) -> str:
        """``clean_text`` memoised for the build: labels repeat across thousands of atoms."""

        if not value:
            return ""
        found = self._texts.get(value)
        if found is None:
            found = self._texts[value] = clean_text(value)
        return found

    def _core(self, text: str) -> str:
        found = self._cores.get(text)
        if found is None:
            found = self._cores[text] = core_label(text)
        return found

    def _actor(self, handle: object) -> str:
        found = self._actors.get(handle)
        if found is None:
            found = self._actors[handle] = actor_key(handle)
        return found

    def _kind_of(self, value: object) -> str:
        found = self._kinds.get(value)
        if found is None:
            found = self._kinds[value] = _kind(value)
        return found

    def _role(self, value: object) -> str:
        if not value:
            return ""
        found = self._roles.get(value)
        if found is None:
            found = self._roles[value] = _predicate(value)
        return found

    def _symbol(self, label: object, kind: str) -> str | None:
        """``_ticker_symbol`` memoised for the build (``""`` marks a missing entry)."""

        cache_key = (label, kind)
        symbol = self._symbols.get(cache_key, "")
        if symbol == "":
            symbol = self._symbols[cache_key] = _ticker_symbol(label, kind)
        return symbol

    def _read_post_mentions(self, tweet_id: str, group: list[tuple[datetime, EntityMention]]) -> None:
        rows: list[tuple[datetime, EntityMention, str, str, str]] = []
        address_chains: set[str] = set()
        ref_chains: set[str] = set()
        post_addresses: set[str] = set()
        for event_at, mention in group:
            ref = _clean_ref(mention.canonical_ref)
            address = _norm_address(mention.address)
            chain_label = self._text(mention.chain_label)
            if ref.startswith(CHAIN_KEY_PREFIX):
                ref_chains.add(self.book.chain_key_slug(ref))
            if address:
                post_addresses.add(address)
            if address and (chain_text := _asset_ref_chain(ref) or chain_label):
                address_chains.add(self.book.resolve(chain_text)[0])
            rows.append((event_at, mention, ref, address, chain_label))
        named = address_chains | ref_chains
        guard_chain = min(address_chains) if address_chains else (min(ref_chains) if ref_chains else None)

        self.tweet_meta.setdefault(tweet_id, (self._actor(group[0][1].handle), group[0][0]))
        keys: dict[str, None] = {}
        labels: dict[str, None] = {}
        exact: dict[str, str] = {}
        cores: dict[str, str] = {}
        address_keys: set[str] = set()
        ticker_keys: set[str] = set()
        post_symbols: set[str] = set()
        roles: set[tuple[str, str]] = set()
        for event_at, mention, ref, address, chain_label in rows:
            kind = self._kind_of(mention.kind)
            label = self._text(mention.label) or self._text(mention.normalized_label)
            key, from_ref, edge_chain, edge_strong = self._mention_key(
                tweet_id, mention, ref, kind, label, address, chain_label, named, guard_chain
            )
            if role := self._role(mention.role):
                roles.add((key, role))
            if symbol := self._symbol(mention.label, kind):
                post_symbols.add(symbol)
                if address or ref.startswith(ADDRESS_KEY_PREFIXES):  # asset binding: it carries its contract
                    self.paired_symbols.add(symbol)
            who = self._actor(mention.handle)
            node = self.node(key)
            node.mentions += 1
            node.kinds[kind] += 1
            node.touches.append((event_at, who, tweet_id))
            node.from_ref = node.from_ref or from_ref
            if label:
                node.labels[label] += 1
                labels.setdefault(label)
                exact.setdefault(label.casefold(), key)
                if core := self._core(label):
                    cores.setdefault(core, key)
            if address:
                node.addresses.add(address)
                if key.startswith(ADDRESS_KEY_PREFIXES):
                    address_keys.add(key)
            if key.startswith(TICKER_KEY_PREFIX) and key.split(":")[1] != "unknown":
                ticker_keys.add(key)
            if chain_label:
                self._note_chain_label(chain_label, key, node, who)
            if edge_chain and edge_chain != "unknown" and is_token_like(key):
                # The chain label is itself an atom naming the chain: it dates the
                # chain's first sighting (counts are unchanged, roll-up has them).
                self.node(CHAIN_KEY_PREFIX + edge_chain).touches.append((event_at, who, tweet_id))
                self.chain_obs.append((key, edge_chain, edge_strong, who, tweet_id, event_at))
            keys.setdefault(key)
        self.tweet_keys[tweet_id] = list(keys)
        self.tweet_labels[tweet_id] = tuple(labels)
        self.tweet_index[tweet_id] = (exact, cores)
        if roles:
            self.tweet_roles[tweet_id] = roles
        if len(post_symbols) == 1 and len(post_addresses) == 1:  # in-post pairing, whatever the chain labels
            self.paired_symbols |= post_symbols
        if len(address_keys) == 1 and len(ticker_keys) == 1:
            address_key, ticker_key = next(iter(address_keys)), next(iter(ticker_keys))
            if self._address_chain(address_key) == ticker_key.split(":")[1]:
                self.pairings.add((address_key, ticker_key))

    def _mention_key(
        self,
        tweet_id: str,
        mention: EntityMention,
        ref: str,
        kind: str,
        label: str,
        address: str,
        chain_label: str,
        named: set[str],
        guard_chain: str | None,
    ) -> tuple[str, bool, str | None, bool]:
        """Node key, whether it is a canonical ref, the chain the token sits on and how firmly."""

        symbol = self._symbol(mention.label, kind)
        if ref:
            bound = _asset_ref_chain(ref)
            if bound is None:
                return ref, True, None, False
            bound_slug, bound_registered = self.book.resolve(bound)
            if symbol and guard_chain is not None and bound_slug not in named:
                key = f"{TICKER_KEY_PREFIX}{guard_chain}:{symbol}"
                self.rekeyed[(tweet_id, ref)] = key
                self.conflicts.add(BindingConflict(label, guard_chain, bound_slug, tweet_id))
                return key, False, guard_chain, False
            return ref, True, bound_slug, bound_registered
        if address and chain_label:
            slug, registered = self.book.resolve(chain_label)
            strong = registered or address.casefold().endswith("." + slug)
            return f"{ASSET_CANDIDATE_PREFIX}{slug}:{address}", False, slug, strong
        if symbol:
            if chain_label:
                slug, registered = self.book.resolve(chain_label)
                return f"{TICKER_KEY_PREFIX}{slug}:{symbol}", False, slug, registered
            return f"{TICKER_KEY_PREFIX}unknown:{symbol}", False, None, False
        return f"{kind}:{slugify(mention.normalized_label or mention.label)}", False, None, False

    def _address_chain(self, key: str) -> str | None:
        if key.startswith(ASSET_CANDIDATE_PREFIX):
            return key.split(":")[1]
        bound = _asset_ref_chain(key)
        return self.book.resolve(bound)[0] if bound else None

    def _note_chain_label(self, label: str, key: str, node: _Node, who: str) -> None:
        slug, registered = self.book.resolve(label)
        self.node(CHAIN_KEY_PREFIX + slug).labels[label] += 1
        if registered:
            return
        if key.startswith(ASSET_CANDIDATE_PREFIX) and node.untracked_chain is None:
            node.untracked_chain = label
        labels, actors, mentions = self.chain_stats.setdefault(slug, (Counter(), set(), [0]))
        labels[label] += 1
        actors.add(who)
        mentions[0] += 1

    def _endpoint(self, tweet_id: str, label: object, kind: object, ref: object) -> tuple[str, bool] | None:
        clean = _clean_ref(ref)
        if clean:
            return self.rekeyed.get((tweet_id, clean), clean), True
        text = self._text(label)
        if not text:
            return None
        exact, cores = self.tweet_index.get(tweet_id, ({}, {}))
        core = self._core(text)
        hit = exact.get(text.casefold()) or (cores.get(core) if core else None)
        if hit:
            return hit, False
        symbol = _ticker_symbol(text, _kind(kind))
        if symbol:
            return f"{TICKER_KEY_PREFIX}unknown:{symbol}", False
        return f"{_kind(kind)}:{slugify(text)}", False

    def _note_tone(self, tweet_id: str, claim: ClaimAtom, endpoints: Iterable[str]) -> None:
        """Fold one claim's stance, sentiment, tone and risk tags into its post's tone (calls 20, 23, 25).

        The post tone takes every claim; the per-claim record keeps the
        endpoint keys, so a family's tone is read only from claims about it.
        """

        stance, sentiment = _tone_value(claim.stance), _tone_value(claim.sentiment)
        tone = _tone_value(claim.tone)
        tags = frozenset(tag for tag in map(_tone_value, claim.risk_tags or ()) if tag)
        reading = bool(stance or sentiment or tone)
        if not reading and not tags:
            return
        negative = stance in NEGATIVE_STANCES or sentiment in NEGATIVE_SENTIMENTS or tone in NEGATIVE_TONES
        seen, dark, known = self.tones.get(tweet_id, (False, False, frozenset()))
        self.tones[tweet_id] = (seen or reading, dark or negative, known | tags)
        if keys := tuple(dict.fromkeys(endpoints)):
            self.claim_tones[tweet_id].append((keys, reading, negative, tags))

    def _read_claim(self, tweet_id: str, event_at: datetime, claim: ClaimAtom) -> None:
        predicate = _predicate(claim.predicate)
        target = self._endpoint(tweet_id, claim.target_label, claim.target_kind, claim.target_ref)
        source = self._endpoint(tweet_id, claim.source_label, claim.source_kind, claim.source_ref)
        self._note_tone(tweet_id, claim, (endpoint[0] for endpoint in (source, target) if endpoint))
        if target is None or not predicate:
            return
        actors = tuple(sorted({actor for actor in map(self._actor, claim.actor_handles) if actor}))
        meta = self.tweet_meta.get(tweet_id)
        author = meta[0] if meta else (actors[0] if actors else "")
        if not author:
            return
        self.tweet_meta.setdefault(tweet_id, (author, event_at))
        actors = actors or (author,)
        endpoints = ((source, claim.source_label, claim.source_kind), (target, claim.target_label, claim.target_kind))
        for endpoint, label, kind in endpoints:
            if endpoint is None:
                continue
            node = self.node(endpoint[0])
            if text := self._text(label):
                node.labels[text] += 1
            if kind:
                node.kinds[_kind(kind)] += 1
            node.touches.append((event_at, author, tweet_id))
            node.from_ref = node.from_ref or endpoint[1]
        self._note_claim_pairing(endpoints)
        negating = str(claim.stance or "").strip().casefold() in NEGATING_STANCES
        source_key = source[0] if source else None
        self.claim_obs.append((source_key, predicate, target[0], actors, negating, tweet_id, event_at))
        if summary := self._text(claim.summary):
            touched = tuple(key for key in (source_key, target[0]) if key)
            self.claim_texts[tweet_id].append((summary, touched))

    def _note_claim_pairing(
        self, endpoints: tuple[tuple[tuple[str, bool] | None, str | None, str | None], ...]
    ) -> None:
        """A claim pairs a ticker symbol when it binds the symbol to an asset or ties it to an address.

        The other endpoint must be the address itself, so a claim between two
        tokens ("$A outperforms $B") pairs neither of them.
        """

        keys = [endpoint[0] if endpoint else None for endpoint, _, _ in endpoints]
        for index, (_, label, kind) in enumerate(endpoints):
            key, other = keys[index], keys[1 - index]
            if key is None:
                continue
            if key.startswith(TICKER_KEY_PREFIX):
                symbol = _label_part(key)
            else:
                symbol = self._symbol(label, self._kind_of(kind))
            if not symbol:
                continue
            other_label = endpoints[1 - index][1]
            if key.startswith(ADDRESS_KEY_PREFIXES) or (other is not None and self._names_address(other, other_label)):
                self.paired_symbols.add(symbol)

    def _names_address(self, key: str, label: object) -> bool:
        """Whether a claim endpoint is an address: its label is the address its key or its mentions carry."""

        text = _norm_address(label)
        if not text:
            return False
        if key.startswith(ADDRESS_KEY_PREFIXES) and _norm_address(_label_part(key)) == text:
            return True
        node = self.nodes.get(key)
        return node is not None and text in node.addresses

    def read_onchain(self, facts: Iterable[OnchainFact]) -> None:
        scoped = [fact for fact in facts if _utc(fact.observed_at) <= self.cutoff]
        for fact in sorted(scoped, key=_onchain_order):
            subject = _clean_ref(fact.subject_ref)
            predicate = _predicate(fact.predicate)
            label = clean_text(fact.target_label)
            if not subject or not predicate or not label:
                continue
            if _NAMESPACED_RE.match(label):
                target_key, display, kind = label, None, (_kind(fact.target_kind) if fact.target_kind else None)
            else:
                kind = _kind(fact.target_kind) if fact.target_kind else "launchpad"
                target_key, display = f"{kind}:{slugify(label)}", label
            self.node(subject).from_ref = True
            target = self.node(target_key)
            target.from_ref = target.from_ref or display is None
            if display:
                target.labels[display] += 1
            if kind:
                target.kinds[kind] += 1
            observed = _utc(fact.observed_at)
            self.onchain_obs.append((subject, predicate, target_key, observed))
            self._known(observed)
            seen = self.onchain_seen.get((subject, predicate, target_key))
            if seen is None or observed > seen:
                self.onchain_seen[(subject, predicate, target_key)] = observed

    def read_markets(self, facts: Iterable[MarketFact]) -> None:
        for fact in sorted(facts, key=_market_order):
            observed = _utc(fact.observed_at)
            subject = _clean_ref(fact.subject_ref)
            if observed > self.cutoff or not subject:
                continue
            current = self.markets.get(subject)
            if current is None or observed >= _utc(current.observed_at):
                self.markets[subject] = fact
            self._known(observed)

    # -- assembly --------------------------------------------------------------

    def _alias_slug(self, key: str) -> str | None:
        """The chain a label node joins by registry alias (STRONG), or ``None`` (calls 24 and 30).

        Only a node that is itself a chain (a key of a kind in ``CHAIN_LIKE_KINDS``)
        joins by name; a ticker joins only a registered chain whose native ticker
        its symbol is, while it is unscoped or scoped to that same chain; a
        project joins only when one of its labels is exactly a registry display
        name.
        """

        if key.startswith(TICKER_KEY_PREFIX):
            scope, _, symbol = key[len(TICKER_KEY_PREFIX) :].rpartition(":")
            slug = self.book.lookup(symbol, names=False)
            if slug is None or slug not in self.book.registered or scope not in ("unknown", slug):
                return None
            return slug
        kind = key.split(":", 1)[0]
        if kind in REGISTRY_DISPLAY_KINDS:
            slugs = {slug for label in self.nodes[key].labels if (slug := self.book.display_slug(label))}
            return next(iter(slugs)) if len(slugs) == 1 else None
        if kind not in CHAIN_LIKE_KINDS:
            return None
        core = core_label(_label_part(key))
        return self.book.lookup(core) if core else None

    def _core_merge_allowed(self, key: str) -> bool:
        """Whether a label node may join an unregistered chain by its core label (MEDIUM, calls 16 and 24).

        Project, network and ecosystem nodes may; so may an unscoped ticker whose
        symbol never travelled with a contract.  A scoped ticker never does.
        """

        if key.startswith(TICKER_KEY_PREFIX):
            return key.startswith(f"{TICKER_KEY_PREFIX}unknown:") and _label_part(key) not in self.paired_symbols
        return key.split(":", 1)[0] in MEDIUM_MERGE_KINDS

    @staticmethod
    def _punctuation_fold(key: str) -> tuple[str, str] | None:
        """(kind, letters and digits of the name) for a ``<kind>:<name>`` label key, else ``None`` (call 32).

        Namespaced keys (``ticker:<chain>:<symbol>``, ``account:x:<handle>``,
        ``wallet:<chain>:<address>``) and people keys never fold: a handle's
        underscore and an address's case name different things.
        """

        kind, _, name = key.partition(":")
        if not name or ":" in name or kind in PUNCTUATION_FOLD_EXCLUDED_KINDS:
            return None
        folded = _SLUG_RE.sub("", name.casefold())
        return (kind, folded) if folded else None

    def _merge_families(self) -> dict[str, str]:
        union = _UnionFind()
        canonical: set[str] = set()
        for key in sorted(self.nodes):
            union.find(key)
            if key.startswith(CHAIN_KEY_PREFIX):
                chain = CHAIN_KEY_PREFIX + self.book.chain_key_slug(key)
                self.node(chain)
                canonical.add(chain)
                union.union(key, chain)
        label_nodes = [
            key for key in sorted(self.nodes) if not key.startswith((CHAIN_KEY_PREFIX, *ADDRESS_KEY_PREFIXES))
        ]
        for key in label_nodes:  # STRONG: a chain-like node's alias name, a native ticker's symbol
            slug = self._alias_slug(key)
            if slug is not None:
                chain = CHAIN_KEY_PREFIX + slug
                self.node(chain)
                canonical.add(chain)
                union.union(key, chain)
        chain_cores: dict[str, str] = {}
        for chain in sorted(canonical):
            slug = chain[len(CHAIN_KEY_PREFIX) :]
            if slug not in self.book.registered:
                chain_cores.setdefault(core_label(slug), chain)
        chain_roots = {union.find(chain) for chain in canonical}
        for key in label_nodes:  # MEDIUM: equal core label, only into an unregistered chain node
            if union.find(key) in chain_roots or not self._core_merge_allowed(key):
                continue
            chain = chain_cores.get(core_label(_label_part(key)))
            if chain is not None:
                union.union(key, chain)
        chain_roots = {union.find(chain) for chain in canonical}
        spellings: dict[tuple[str, str], str] = {}
        for key in label_nodes:  # MEDIUM: one kind, keys equal but for punctuation (call 32)
            folded = self._punctuation_fold(key)
            if folded is None or union.find(key) in chain_roots:
                continue
            union.union(spellings.setdefault(folded, key), key)
        contracts: dict[str, set[tuple[str | None, str]]] = defaultdict(set)
        for address_key, ticker_key in self.pairings:
            contracts[ticker_key].add((self._address_chain(address_key), _norm_address(_label_part(address_key))))
        for address_key, ticker_key in sorted(self.pairings):  # STRONG: contract pairing
            if len(contracts[ticker_key]) > 1:  # one ticker on several contracts joins none of them (call 31)
                continue
            if union.find(address_key) not in chain_roots and union.find(ticker_key) not in chain_roots:
                union.union(address_key, ticker_key)
        components: dict[str, list[str]] = defaultdict(list)
        for key in sorted(self.nodes):
            components[union.find(key)].append(key)
        family_of: dict[str, str] = {}
        for keys in components.values():
            family = min(
                keys,
                key=lambda key: (
                    key not in canonical,
                    not self.nodes[key].from_ref,
                    not key.startswith(ADDRESS_KEY_PREFIXES),
                    -self.nodes[key].mentions,
                    key,
                ),
            )
            for key in keys:
                family_of[key] = family
        return family_of

    def _aggregate(self, family_of: Mapping[str, str]) -> dict[str, _Own]:
        own: dict[str, _Own] = {family: _Own() for family in sorted(set(family_of.values()))}
        day = timedelta(days=1)
        last_day = self.baseline_days - 1
        for key in sorted(self.nodes):
            data = own[family_of[key]]
            for event_at, actor, tweet_id in self.nodes[key].touches:
                if event_at > self.window_start:
                    data.actors_w.add(actor)
                    data.posts_w.add(tweet_id)
                else:
                    data.actors_b.add(actor)
                    data.days[min(int((self.window_start - event_at) // day), last_day)].add(actor)
                if data.first_at is None or event_at < data.first_at:
                    data.first_at = event_at
                current = data.posts.get(tweet_id)
                if current is None or (event_at, actor) < current:
                    data.posts[tweet_id] = (event_at, actor)
        return own

    def _build_edges(self, family_of: Mapping[str, str], own: Mapping[str, _Own]) -> dict[EdgeKey, MeaningEdge]:
        acc: dict[EdgeKey, _EdgeAcc] = {}

        def edge(key: EdgeKey, source: str) -> _EdgeAcc:
            found = acc.get(key)
            if found is None:
                found = acc[key] = _EdgeAcc(source)
            else:
                found.sources.add(source)
            return found

        for source, predicate, target, actors, negating, tweet_id, event_at in self.claim_obs:
            if source is None or family_of[source] == family_of[target]:
                continue
            item = edge((family_of[source], predicate, family_of[target]), "claim")
            item.claim(actors, negating=negating)
            item.add(tweet_id, event_at, actors)
        for key, slug, strong, actor, tweet_id, event_at in self.chain_obs:
            src, dst = family_of[key], family_of[CHAIN_KEY_PREFIX + slug]
            if src == dst:
                continue
            item = edge((src, ON_CHAIN_PREDICATE, dst), "chain_label")
            item.strong_chain = item.strong_chain or strong
            item.add(tweet_id, event_at, (actor,))
        for subject, predicate, target, observed in self.onchain_obs:
            src, dst = family_of[subject], family_of[target]
            if src == dst:
                continue
            edge((src, predicate, dst), "onchain").add(None, own[src].first_at or observed)

        typed = {(min(src, dst), max(src, dst)) for src, _, dst in acc}
        weight = {family: len(data.actors_w) + len(data.actors_b) for family, data in own.items()}
        cap = self.limits.comention_pairs_per_post
        for tweet_id, keys in self.tweet_keys.items():
            if len(keys) < 2:
                continue
            families = sorted({family_of[key] for key in keys}, key=lambda family: (-weight[family], family))
            if len(families) < 2:
                continue
            actor, event_at = self.tweet_meta[tweet_id]
            made = 0
            for index, left in enumerate(families):
                for right in families[index + 1 :]:
                    pair = (left, right) if left < right else (right, left)
                    if pair in typed:
                        continue
                    edge((pair[0], COMENTION_PREDICATE, pair[1]), "comention").add(tweet_id, event_at, (actor,))
                    made += 1
                    if made >= cap:
                        break
                if made >= cap:
                    break
        return {key: acc[key].freeze(key, self.window_start) for key in sorted(acc)}

    def finish(self, *, atoms_truncated: bool) -> MeaningGraph:
        family_of = self._merge_families()
        own = self._aggregate(family_of)
        edges = self._build_edges(family_of, own)

        by_family: dict[str, list[EdgeKey]] = defaultdict(list)
        parents: dict[str, list[EdgeKey]] = defaultdict(list)
        children: dict[str, list[EdgeKey]] = defaultdict(list)
        upward: dict[str, list[EdgeKey]] = defaultdict(list)
        for key, item in edges.items():
            by_family[item.src].append(key)
            by_family[item.dst].append(key)
            if item.containment:
                upward[item.src].append(key)
                if item.strength != WEAK:
                    parents[item.src].append(key)
                    children[item.dst].append(key)
        edges_by_family = _freeze_index(by_family)
        parents_of = _freeze_index(parents)
        children_of = _freeze_index(children)
        hops = self.limits.max_hops
        descendants = {
            family: tuple(node for node, _, _ in _walk(family, children_of, edges, upward=False, max_hops=hops))
            for family in own
        }
        families = self._measure(family_of, own, edges, edges_by_family, parents_of, descendants)
        onchain_known: dict[EdgeKey, datetime] = {}
        for (subject, predicate, target), observed in self.onchain_seen.items():
            key = (family_of[subject], predicate, family_of[target])
            if key in edges and (key not in onchain_known or observed > onchain_known[key]):
                onchain_known[key] = observed
        return MeaningGraph(
            cutoff_at=self.cutoff,
            window_hours=self.window_hours,
            baseline_days=self.baseline_days,
            window_start=self.window_start,
            horizon_start=self.horizon_start,
            limits=self.limits,
            families=families,
            family_of=family_of,
            edges=edges,
            edges_by_family=edges_by_family,
            parents_of=parents_of,
            children_of=children_of,
            containment_up=_freeze_index(upward),
            descendants=descendants,
            posts=self.posts,
            family_posts={
                family: tuple(sorted((at, tweet_id, actor) for tweet_id, (at, actor) in data.posts.items()))
                for family, data in own.items()
            },
            family_baseline_actors={family: frozenset(data.actors_b) for family, data in own.items()},
            tweet_labels=self.tweet_labels,
            claim_summaries={
                tweet_id: tuple(
                    (summary, tuple(dict.fromkeys(family_of[key] for key in keys))) for summary, keys in rows
                )
                for tweet_id, rows in sorted(self.claim_texts.items())
            },
            binding_conflicts=tuple(sorted(self.conflicts, key=lambda row: (row.tweet_id, row.ticker, row.post_chain))),
            unknown_chain_labels=self._chain_label_stats(),
            atoms_truncated=atoms_truncated,
            data_as_of=self.data_as_of,
            tweet_roles={
                tweet_id: tuple(sorted({(family_of[key], role) for key, role in pairs}))
                for tweet_id, pairs in sorted(self.tweet_roles.items())
            },
            post_tones={
                tweet_id: PostTone(reading, negative, tuple(sorted(tags)))
                for tweet_id, (reading, negative, tags) in sorted(self.tones.items())
            },
            claim_tones={
                tweet_id: tuple(
                    ClaimTone(
                        tuple(dict.fromkeys(family_of[key] for key in keys if key in family_of)),
                        reading,
                        negative,
                        tuple(sorted(tags)),
                    )
                    for keys, reading, negative, tags in rows
                )
                for tweet_id, rows in sorted(self.claim_tones.items())
            },
            post_known_at=dict(sorted(self.post_known.items())),
            onchain_known_at=dict(sorted(onchain_known.items())),
        )

    def _chain_label_stats(self) -> tuple[ChainLabelStat, ...]:
        rows = []
        for slug, (labels, actors, mentions) in self.chain_stats.items():
            label = min(labels, key=lambda text: (-labels[text], text))
            rows.append(ChainLabelStat(slug, label, mentions[0], len(actors)))
        return tuple(sorted(rows, key=lambda row: (-row.mentions, row.label, row.slug)))

    def _measure(
        self,
        family_of: Mapping[str, str],
        own: Mapping[str, _Own],
        edges: Mapping[EdgeKey, MeaningEdge],
        by_family: Mapping[str, tuple[EdgeKey, ...]],
        parents_of: Mapping[str, tuple[EdgeKey, ...]],
        descendants: Mapping[str, tuple[str, ...]],
    ) -> dict[str, Family]:
        members: dict[str, list[str]] = defaultdict(list)
        for key in sorted(family_of):
            members[family_of[key]].append(key)
        families: dict[str, Family] = {}
        for family in sorted(members):
            metrics = self._metrics(family, own, edges, by_family, parents_of, descendants)
            keys = members[family]
            labels: Counter[str] = Counter()
            kinds: Counter[str] = Counter()
            addresses: set[str] = set()
            for key in keys:
                labels.update(self.nodes[key].labels)
                kinds.update(self.nodes[key].kinds)
                addresses |= self.nodes[key].addresses
            ordered = [family, *(key for key in keys if key != family)]
            untracked = next(
                (self.nodes[key].untracked_chain for key in ordered if self.nodes[key].untracked_chain), None
            )
            markets = [self.markets[key] for key in ordered if key in self.markets]
            market = max(markets, key=lambda fact: _utc(fact.observed_at)) if markets else None
            families[family] = Family(
                key=family,
                members=tuple(keys),
                label=self._label(family, labels, addresses),
                kind=min(kinds, key=lambda kind: (-kinds[kind], kind)) if kinds else family.split(":", 1)[0],
                token_like=is_token_like(family),
                addresses=tuple(sorted(addresses)),
                untracked_chain_label=untracked,
                market=market,
                metrics=metrics,
            )
        return families

    def _label(self, family: str, labels: Counter[str], addresses: set[str]) -> str:
        folded = {address.casefold() for address in addresses}

        def address_like(text: str) -> bool:
            return ":" in text or text.casefold() in folded

        candidates = [(address_like(text), -count, text) for text, count in labels.items() if text]
        if family.startswith(CHAIN_KEY_PREFIX):
            slug = family[len(CHAIN_KEY_PREFIX) :]
            display = self.book.display(slug)
            if display and slug in self.book.registered:  # a registered chain reads as the registry names it
                return display
            if display:
                candidates.append((address_like(display), 0, display))
        if candidates:
            return min(candidates)[2]
        return _short(_label_part(family))

    def _metrics(
        self,
        family: str,
        own: Mapping[str, _Own],
        edges: Mapping[EdgeKey, MeaningEdge],
        by_family: Mapping[str, tuple[EdgeKey, ...]],
        parents_of: Mapping[str, tuple[EdgeKey, ...]],
        descendants: Mapping[str, tuple[str, ...]],
    ) -> FamilyMetrics:
        base = own[family]
        rolled = [own[key] for key in (family, *descendants[family])]
        if len(rolled) == 1:
            actors_w, posts_w, actors_b = base.actors_w, base.posts_w, base.actors_b
            actor_days = sum(len(actors) for actors in base.days.values())
        else:
            actors_w = set().union(*(data.actors_w for data in rolled))
            posts_w = set().union(*(data.posts_w for data in rolled))
            actors_b = set().union(*(data.actors_b for data in rolled))
            per_day: dict[int, set[str]] = defaultdict(set)
            for data in rolled:
                for index, actors in data.days.items():
                    per_day[index] |= actors
            actor_days = sum(len(actors) for actors in per_day.values())
        baseline_daily = actor_days / self.baseline_days
        expected_w = baseline_daily * self.window_hours / 24
        lift = (len(actors_w) + 1) / (expected_w + 1)
        new_actors = len(actors_w - actors_b)
        is_new = base.first_at is not None and base.first_at > self.window_start

        groups: dict[tuple[str, str], datetime] = {}
        for key in by_family.get(family, ()):
            item = edges[key]
            if item.predicate == COMENTION_PREDICATE:
                continue
            group = ("out" if item.src == family else "in", item.predicate)
            groups[group] = min(groups.get(group, item.first_at), item.first_at)
        # A new node's links are news only when they came after its own first sighting (call 26).
        news_after = base.first_at if is_new and base.first_at is not None else self.window_start
        new_groups = {group for group, first_at in groups.items() if first_at > news_after}
        new_edges = len(new_groups)

        lift_component = math.log2(lift) * math.sqrt(new_actors + 1)
        links_component = NEW_EDGE_WEIGHT * min(new_edges, NEW_EDGE_CAP)
        new_node_component = NEW_NODE_BONUS if is_new and len(actors_w) >= SEED_MIN_ACTORS else 0.0
        score = lift_component + links_component + new_node_component
        parent_edges = [edges[key] for key in parents_of.get(family, ())]
        new_parent = any(item.strength == STRONG and item.is_new for item in parent_edges)
        new_parent_type = any(("out", item.predicate) in new_groups for item in parent_edges)
        over_floor = lift >= SEED_MIN_LIFT or is_new or new_parent_type
        parent_rule_actors = SEED_MIN_ACTORS if is_new else CONTAINMENT_SEED_MIN_ACTORS  # call 26
        is_seed = over_floor and (
            (len(actors_w) >= SEED_MIN_ACTORS and score >= SEED_MIN_SCORE)
            or (new_parent and len(actors_w) >= parent_rule_actors)
        )
        return FamilyMetrics(
            actors_w=len(actors_w),
            posts_w=len(posts_w),
            actors_b=len(actors_b),
            baseline_daily=baseline_daily,
            expected_w=expected_w,
            lift=lift,
            new_actors_w=new_actors,
            is_new_node=is_new,
            first_seen_at=base.first_at,
            new_edges_w=new_edges,
            lift_component=lift_component,
            links_component=links_component,
            new_node_component=new_node_component,
            score=score,
            is_seed=is_seed,
        )


def _post_order(post: PostAtom) -> tuple:
    return (post.tweet_id, post.handle, post.url or "", post.text_excerpt or "")


def _mention_order(mention: EntityMention) -> tuple:
    return (
        mention.handle,
        mention.label,
        mention.normalized_label,
        mention.kind,
        mention.role or "",
        mention.canonical_ref or "",
        mention.chain_label or "",
        mention.address or "",
        mention.resolution_status or "",
    )


def _claim_order(claim: ClaimAtom) -> tuple:
    return (
        claim.predicate,
        claim.source_label or "",
        claim.source_kind or "",
        claim.source_ref or "",
        claim.target_label or "",
        claim.target_kind or "",
        claim.target_ref or "",
        tuple(claim.actor_handles),
        claim.summary or "",
        claim.stance or "",
        -1 if claim.authored is None else int(claim.authored),
        claim.sentiment or "",
        tuple(claim.risk_tags or ()),
    )


def _onchain_order(fact: OnchainFact) -> tuple:
    return (
        _utc(fact.observed_at),
        fact.subject_ref,
        fact.predicate,
        fact.target_label,
        fact.provider,
        fact.target_kind or "",
    )


def _market_order(fact: MarketFact) -> tuple:
    return (
        _utc(fact.observed_at),
        fact.subject_ref,
        fact.first_caller_handle or "",
        fact.called_mcap_usd if fact.called_mcap_usd is not None else -1.0,
        fact.latest_mcap_usd if fact.latest_mcap_usd is not None else -1.0,
        fact.peak_mcap_usd if fact.peak_mcap_usd is not None else -1.0,
    )


# --------------------------------------------------------------------------- public entry points


def build_meaning_graph(
    *,
    posts: Iterable[PostAtom] = (),
    mentions: Iterable[EntityMention] = (),
    claims: Iterable[ClaimAtom] = (),
    onchain_facts: Iterable[OnchainFact] = (),
    market_facts: Iterable[MarketFact] = (),
    chain_aliases: Iterable[ChainAlias] = (),
    cutoff_at: datetime,
    window_hours: float = DEFAULT_WINDOW_HOURS,
    baseline_days: int = DEFAULT_BASELINE_DAYS,
    limits: MeaningLimits = DEFAULT_LIMITS,
    atoms_truncated: bool = False,
) -> MeaningGraph:
    """Assemble the attributed graph and measure every family against its own baseline.

    Only atoms known at ``cutoff_at`` are used; windows use event time.  The
    window is (cutoff - W, cutoff], the baseline the B days before it.
    ``atoms_truncated`` carries the reader's own cap flag into the digest.
    """

    if not 0 < window_hours <= 24 * 14:
        raise ValueError("window_hours must be within (0, 336]")
    if isinstance(baseline_days, bool) or not isinstance(baseline_days, int) or not 1 <= baseline_days <= 90:
        raise ValueError("baseline_days must be an integer within [1, 90]")
    builder = _GraphBuilder(
        cutoff=_utc(cutoff_at),
        window_hours=window_hours,
        baseline_days=baseline_days,
        limits=limits,
        aliases=tuple(chain_aliases),
    )
    builder.read_posts(posts)
    truncated = builder.read_annotations(mentions, claims)
    builder.read_onchain(onchain_facts)
    builder.read_markets(market_facts)
    return builder.finish(atoms_truncated=truncated or bool(atoms_truncated))


def containment_parents(graph: MeaningGraph, family: str, *, max_hops: int | None = None) -> list[ThreadLink]:
    """Containment ancestors: every strength is listed, only STRONG/MEDIUM are walked through.

    A farther ancestor carries the weakest strength along its path (call 29); its
    predicate, source and actors are those of the path's last edge.  Nearest
    first, then strongest, then hard facts before claims before chain labels.
    """

    hops = max_hops or graph.limits.max_hops
    seen = {family}
    frontier: dict[str, str] = {family: STRONG}  # node -> weakest strength on the path that reached it
    found: list[ThreadLink] = []
    for hop in range(1, hops + 1):
        candidates = sorted(
            (
                (item, _weaker(path, item.strength))
                for node, path in frontier.items()
                for item in (graph.edges[key] for key in graph.containment_up.get(node, ()))
            ),
            key=lambda row: (
                -STRENGTH_RANK[row[1]],
                -STRENGTH_RANK[row[0].strength],
                -len(row[0].actors),
                row[0].dst,
                row[0].key,
            ),
        )
        following: dict[str, str] = {}
        for item, strength in candidates:
            if item.dst in seen:
                continue
            seen.add(item.dst)
            found.append(_link(item.dst, item, hop, family_is_source=False, strength=strength))
            if strength != WEAK:
                following[item.dst] = strength
        if not following:
            break
        frontier = following
    found.sort(
        key=lambda link: (
            link.hops,
            -STRENGTH_RANK[link.strength],
            SOURCE_PRIORITY.index(link.source),
            -link.actors,
            link.family,
        )
    )
    return found


def lateral_neighbors(graph: MeaningGraph, family: str, *, exclude: Iterable[str] = ()) -> list[ThreadLink]:
    """Non-containment neighbours, MEDIUM/STRONG first, then WEAK; each through its best edge.

    A neighbour with a sentence-like label (more than ``MENTIONED_WITH_MAX_WORDS``
    words) is skipped (call 22).
    """

    skip = set(exclude) | {family}
    best: dict[str, MeaningEdge] = {}
    for key in graph.edges_by_family.get(family, ()):
        item = graph.edges[key]
        if item.containment:
            continue
        other = item.dst if item.src == family else item.src
        if other in skip:
            continue
        current = best.get(other)
        if current is None or _edge_rank(item) < _edge_rank(current):
            best[other] = item
    links = [
        _link(other, item, 1, family_is_source=item.src == other)
        for other, item in best.items()
        if not _open_label(graph.families[other].label)
    ]
    links.sort(key=_lateral_rank)
    return links


def riding_links(graph: MeaningGraph, head: str) -> list[ThreadLink]:
    """Token-like families riding a head through a STRONG edge or a 2+ actor co-mention."""

    best: dict[str, MeaningEdge] = {}
    for key in graph.edges_by_family.get(head, ()):
        item = graph.edges[key]
        if item.containment:
            continue
        other = item.dst if item.src == head else item.src
        if other == head or not graph.families[other].token_like:
            continue
        if item.predicate == COMENTION_PREDICATE:
            if len(item.actors) < RIDER_MIN_COMENTION_ACTORS:
                continue
        elif item.strength != STRONG:
            continue
        current = best.get(other)
        if current is None or _edge_rank(item) < _edge_rank(current):
            best[other] = item
    links = [_link(other, item, 1, family_is_source=item.src == other) for other, item in best.items()]
    links.sort(key=lambda link: (-graph.families[link.family].metrics.actors_w, link.family))
    return links


def grow_threads(graph: MeaningGraph, limits: MeaningLimits | None = None) -> ThreadSet:
    """Seeds -> heads -> threads -> stories, ranked by their strongest seed.

    Threads that share most of their window posts with a story's lead are one
    story (calls 18, 28).  Fresh-token stories past ``FRESH_TOKEN_ITEMS`` move to
    ``also_new`` (call 27); the thread cap and the truncation flag count the
    stories that remain.
    """

    limits = limits or graph.limits
    families = graph.families
    seeds = sorted(
        (family.key for family in families.values() if family.metrics.is_seed),
        key=lambda key: (-families[key].metrics.score, key),
    )
    seed_set = set(seeds)
    order = {key: index for index, key in enumerate(seeds)}
    head_of = {key: _highest_seed_ancestor(graph, key, seed_set, limits.max_hops) for key in seeds}
    groups: dict[str, list[str]] = {}
    for key in seeds:
        groups.setdefault(_resolve_head(head_of, key, order), []).append(key)

    position = {head: index for index, head in enumerate(groups)}
    riders = {head: riding_links(graph, head) for head in groups if _rides(graph, head)}
    absorbed: dict[str, str] = {}
    for head in position:
        for link in riders.get(head, ()):
            token = link.family
            if token in position and token not in absorbed and position[token] > position[head]:
                absorbed[token] = head
    for token, head in absorbed.items():
        groups[head].extend(groups.pop(token))

    ranked = sorted(
        ((head, max(families[key].metrics.score for key in keys), keys) for head, keys in groups.items()),
        key=lambda row: (-row[1], row[0]),
    )
    stories, also_new = _fresh_token_diversity(graph, _stories(graph, ranked))
    threads = tuple(_thread(graph, story, riders, limits) for story in stories[: limits.max_threads])
    return ThreadSet(threads=threads, truncated=len(stories) > limits.max_threads, limits=limits, also_new=also_new)


# --------------------------------------------------------------------------- thread internals


def _edge_rank(item: MeaningEdge) -> tuple:
    return (-STRENGTH_RANK[item.strength], -len(item.actors), item.predicate, item.key)


def _lateral_rank(link: ThreadLink) -> tuple:
    return (link.strength == WEAK, -link.actors, link.family)


def _open_label(label: str) -> bool:
    return len(str(label or "").split()) > MENTIONED_WITH_MAX_WORDS


def _moving(family: Family) -> bool:
    return family.metrics.is_new_node or family.metrics.lift >= SEED_MIN_LIFT


def _weaker(left: str, right: str) -> str:
    return left if STRENGTH_RANK[left] <= STRENGTH_RANK[right] else right


def _link(
    family: str, item: MeaningEdge, hops: int, *, family_is_source: bool, strength: str | None = None
) -> ThreadLink:
    return ThreadLink(
        family=family,
        predicate=item.predicate,
        strength=strength or item.strength,
        actors=len(item.actors),
        source=item.primary_source,
        disputed=item.disputed,
        hops=hops,
        family_is_source=family_is_source,
        edge=item.key,
    )


def _rides(graph: MeaningGraph, head: str) -> bool:
    return not graph.families[head].token_like and not graph.children_of.get(head)


def _highest_seed_ancestor(graph: MeaningGraph, seed: str, seeds: set[str], max_hops: int) -> str:
    ancestors = _walk(seed, graph.parents_of, graph.edges, upward=True, max_hops=max_hops)
    candidates = [(node, hop) for node, hop, _ in ancestors if node in seeds]
    if not candidates:
        return seed
    return min(candidates, key=lambda row: (-row[1], -graph.families[row[0]].metrics.score, row[0]))[0]


def _resolve_head(head_of: Mapping[str, str], start: str, order: Mapping[str, int]) -> str:
    """Follow head pointers to a fixpoint; a cycle resolves to its best-ranked member."""

    path: list[str] = []
    position: dict[str, int] = {}
    head = start
    while head not in position:
        position[head] = len(path)
        path.append(head)
        following = head_of[head]
        if following == head:
            return head
        head = following
    return min(path[position[head] :], key=order.__getitem__)


_Ranked = tuple[str, float, list[str]]


def _stories(graph: MeaningGraph, ranked: list[_Ranked]) -> list[list[_Ranked]]:
    """Ranked threads grouped by window-post overlap with a story's lead (calls 18, 28).

    Each thread, best-ranked first, joins the best-ranked story whose lead it
    overlaps by ``STORY_MIN_JACCARD``, else leads a story of its own.  Only a
    lead's posts are indexed, so overlap never chains through a member.  Each
    story lists its lead first.
    """

    window_start = graph.window_start
    lead_posts: dict[int, frozenset[str]] = {}
    holders: dict[str, list[int]] = defaultdict(list)
    members: dict[int, list[int]] = {}
    for index, (head, _, keys) in enumerate(ranked):
        tweets = frozenset(
            tweet_id
            for key in dict.fromkeys((head, *keys))
            for event_at, tweet_id, _ in graph.rolled_posts(key)
            if event_at > window_start
        )
        shared = Counter(lead for tweet_id in tweets for lead in holders.get(tweet_id, ()))
        joined = next(
            (
                lead
                for lead in sorted(shared)
                if shared[lead] >= STORY_MIN_JACCARD * (len(tweets) + len(lead_posts[lead]) - shared[lead])
            ),
            None,
        )
        if joined is not None:
            members[joined].append(index)
            continue
        lead_posts[index] = tweets
        members[index] = [index]
        for tweet_id in tweets:
            holders[tweet_id].append(index)
    return [[ranked[index] for index in rows] for _, rows in sorted(members.items())]


def _fresh_token(graph: MeaningGraph, head: str) -> bool:
    """A token-like new node with fewer than ``FRESH_TOKEN_ACTORS`` window accounts (call 27)."""

    family = graph.families[head]
    return family.token_like and family.metrics.is_new_node and family.metrics.actors_w < FRESH_TOKEN_ACTORS


def _fresh_token_diversity(
    graph: MeaningGraph, stories: list[list[_Ranked]]
) -> tuple[list[list[_Ranked]], tuple[str, ...]]:
    """Keep the first ``FRESH_TOKEN_ITEMS`` fresh-token stories; later ones become ``also_new`` heads (call 27)."""

    kept: list[list[_Ranked]] = []
    also_new: list[str] = []
    fresh = 0
    for story in stories:
        head = story[0][0]
        if _fresh_token(graph, head):
            if fresh >= FRESH_TOKEN_ITEMS:
                also_new.append(head)
                continue
            fresh += 1
        kept.append(story)
    return kept, tuple(also_new)


def _member_children(
    graph: MeaningGraph,
    head: str,
    seeds: list[str],
    riders: list[ThreadLink] | None,
    limits: MeaningLimits,
) -> list[ThreadLink]:
    """Containment children (hop one plus deeper seeds) when the head has any, else the tokens riding it."""

    if not graph.children_of.get(head):
        return list(riders or ())
    below = _walk(head, graph.children_of, graph.edges, upward=False, max_hops=limits.max_hops)
    reached = {node: (hop, item) for node, hop, item in below}
    chosen = sorted({node for node, hop, _ in below if hop == 1} | {key for key in seeds if key in reached})
    return [_link(node, reached[node][1], reached[node][0], family_is_source=True) for node in chosen]


def _rank_children(graph: MeaningGraph, links: Iterable[ThreadLink]) -> tuple[list[ThreadLink], bool]:
    """Moving children first, then own score, actors_W and key; settled ones drop behind enough movers (call 19)."""

    families = graph.families
    ordered = sorted(
        links,
        key=lambda link: (
            not _moving(families[link.family]),
            -families[link.family].metrics.score,
            -families[link.family].metrics.actors_w,
            link.family,
        ),
    )
    moving = [link for link in ordered if _moving(families[link.family])]
    if CHILDREN_MOVING_MIN <= len(moving) < len(ordered):
        return moving, True
    return ordered, False


def _children_mode(graph: MeaningGraph, children: Iterable[ThreadLink]) -> str:
    kinds = {graph.edges[link.edge].containment for link in children}
    if not kinds:
        return "none"
    if len(kinds) > 1:
        return "mixed"
    return "containment" if True in kinds else "riding"


def _thread(
    graph: MeaningGraph,
    story: list[_Ranked],
    riders: Mapping[str, list[ThreadLink]],
    limits: MeaningLimits,
) -> MeaningThread:
    families = graph.families
    head, score, _ = story[0]
    heads = tuple(row[0] for row in story)
    seeds = list(dict.fromkeys(key for _, _, keys in story for key in keys))
    ordered_seeds = tuple(sorted(seeds, key=lambda key: (-families[key].metrics.score, key)))
    found: dict[str, ThreadLink] = {}
    for member in heads:
        for link in _member_children(graph, member, seeds, riders.get(member), limits):
            if link.family not in heads:
                found.setdefault(link.family, link)
    children, dropped = _rank_children(graph, found.values())
    shown = children[: limits.max_children]
    parents = containment_parents(graph, head, max_hops=limits.max_hops)
    exclude = {*heads, *seeds, *found, *(link.family for link in parents)}
    best: dict[str, ThreadLink] = {}
    for member in heads:
        for link in lateral_neighbors(graph, member, exclude=exclude):
            current = best.get(link.family)
            if current is None or _lateral_rank(link) < _lateral_rank(current):
                best[link.family] = link
    lateral = sorted(best.values(), key=_lateral_rank)
    return MeaningThread(
        key=f"thread:{head}",
        head=head,
        score=score,
        seeds=ordered_seeds,
        children_mode=_children_mode(graph, shown),
        children=tuple(shown),
        parents=tuple(parents[: limits.max_related]),
        lateral=tuple(lateral[: limits.max_related]),
        truncated_children=dropped or len(children) > limits.max_children,
        truncated_parents=len(parents) > limits.max_related,
        truncated_lateral=len(lateral) > limits.max_related,
        facets=heads[1:],
    )
