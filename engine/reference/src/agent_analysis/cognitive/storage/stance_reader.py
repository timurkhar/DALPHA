"""The extraction's own readings of the station contracts, by author, over 90 days (one bounded read).

``read_stance_rows`` runs inside the stations read (its savepoint reader and its budget).  Three
statements:

1. the newest ``ROWS_PER_ASSET`` event annotations whose canonical ``subject_refs`` name the
   station contract, known by the receipt's cutoff and within ``HISTORY_DAYS`` (the GIN index on
   ``subject_refs``);
2. the authors and post times of the posts those annotations cite (primary key lookups, ingested by the cutoff);
3. FreshFact's own ``sentiment``, ``tone`` and risk tags of those events
   (``meaning_reader._read_event_tones``).

An annotation is a reading of its post's author only when it names exactly one post and its
evidence is the post's own text (``source-mode:tweet_text`` and nothing else): a quote or reply
context is someone else's words.  The subject binding is the annotation's canonical subject ref,
so a reading the extractor attached to a narrative, a meta or the author's own account never
reaches the contract.  Nothing here raises past the caller's layer runner.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from datetime import datetime, timedelta
from typing import Any, Protocol

from agent_analysis.cognitive.pure.pack_stations import StationAsset
from agent_analysis.cognitive.pure.stance_changes import HISTORY_DAYS, StanceRow
from agent_analysis.cognitive.storage.meaning_reader import (
    _ANNOTATION_COLUMNS,
    READ_DISPOSITIONS,
    _atom_key,
    _is_claim_row,
    _read_event_tones,
    _source_modes,
    _tweet_refs,
)
from agent_analysis.cognitive_observation_contract import CognitiveOwnerRefV1

ROWS_PER_ASSET = 1_500
MAX_HANDLES = 40
FACT_CONTRACT = "fresh_fact_extraction_v2"


class _Fetcher(Protocol):
    def fetch(self, sql: str, params: tuple[Any, ...] | list[Any] = ()) -> list[Mapping[str, Any]]: ...

    def execute(self, sql: str, params: tuple[Any, ...] | list[Any] = ()) -> Any: ...


def read_stance_rows(
    reader: _Fetcher,
    *,
    assets: Iterable[StationAsset],
    handles: Iterable[str],
    cutoff: datetime,
    event_cutoff: datetime,
    schema: str,
) -> tuple[tuple[StanceRow, ...], bool]:
    """(readings of the given authors, whether an asset's newest-annotation limit cut the history)."""

    coordinates = {f"asset:{asset.chain_ref}:{asset.address}": asset.coordinate for asset in assets}
    wanted = tuple(dict.fromkeys(str(handle).casefold().lstrip("@") for handle in handles if handle))[:MAX_HANDLES]
    if not coordinates or not wanted:
        return (), False
    horizon = cutoff - timedelta(days=HISTORY_DAYS)
    hits = reader.fetch(
        f"""SELECT wanted.ref AS wanted_ref, hit.*
              FROM unnest(?::text[]) AS wanted(ref)
              CROSS JOIN LATERAL (
                   SELECT {_ANNOTATION_COLUMNS},
                          fact.created_at AS fact_created_at, fact.prompt_version AS fact_prompt,
                          fact.fact_hash AS fact_hash
                     FROM "{schema}".cognitive_semantic_annotation a
                     JOIN public.fresh_fact_extraction fact ON fact.id = a.fact_extraction_id
                    WHERE a.subject_refs @> jsonb_build_array(wanted.ref)
                      AND a.atom_kind = 'event'
                      AND a.observation_disposition = ANY(?::text[])
                      AND a.known_at >= ? AND a.known_at <= ?
                      AND a.created_at <= ? AND fact.created_at <= ?
                    ORDER BY a.known_at DESC, a.annotation_id DESC
                    LIMIT ?
              ) hit""",
        (list(coordinates), list(READ_DISPOSITIONS), horizon, cutoff, cutoff, cutoff, ROWS_PER_ASSET + 1),
    )
    truncated = False
    per_ref: dict[str, int] = {}
    kept: list[Mapping[str, Any]] = []
    for row in hits:
        ref = str(row["wanted_ref"])
        per_ref[ref] = per_ref.get(ref, 0) + 1
        if per_ref[ref] > ROWS_PER_ASSET:
            truncated = True
            continue
        if not _is_claim_row(row):
            continue
        tweets = _tweet_refs(row.get("source_evidence_refs"))
        if len(tweets) == 1 and _source_modes(row.get("source_evidence_refs")) == frozenset({"tweet_text"}):
            kept.append(row)
    if not kept:
        return (), truncated
    tweet_ids = sorted({_tweet_refs(row.get("source_evidence_refs"))[0] for row in kept})
    posts = {
        str(post["id"]): post
        for post in reader.fetch(
            """SELECT t.id, t.handle,
                      COALESCE(t.event_created_at, public.agent_try_timestamptz(t.created_at)) AS event_at
                 FROM public.tweet t
                WHERE t.id = ANY(?::text[]) AND lower(t.handle) = ANY(?::text[]) AND t.first_ingested_at <= ?""",
            (tweet_ids, list(wanted), cutoff),
        )
    }
    tones = _read_event_tones(reader, kept, cutoff)
    rows: list[StanceRow] = []
    for row in kept:
        tweet_id = _tweet_refs(row.get("source_evidence_refs"))[0]
        post = posts.get(tweet_id)
        tone = tones.get(_atom_key(row))
        if post is None or tone is None:
            continue
        posted_at = post["event_at"]
        if posted_at is None or posted_at > event_cutoff:
            continue
        rows.append(
            StanceRow(
                handle=str(post["handle"]).casefold().lstrip("@"),
                asset=coordinates[str(row["wanted_ref"])],
                tweet_id=tweet_id,
                event_at=posted_at,
                tone=tone.tone,
                sentiment=tone.sentiment,
                risk_tags=tone.risk_tags,
                ref=CognitiveOwnerRefV1(
                    authority="public.fresh_fact_extraction",
                    contract=FACT_CONTRACT,
                    object_id=str(row["fact_extraction_id"]),
                    version=str(row.get("fact_prompt") or "unknown"),
                    fingerprint=str(row.get("fact_hash") or "") or None,
                    event_at=posted_at,
                    known_at=max(row["fact_created_at"], posted_at),
                ),
            )
        )
    return tuple(rows), truncated


__all__ = ["MAX_HANDLES", "ROWS_PER_ASSET", "read_stance_rows"]
