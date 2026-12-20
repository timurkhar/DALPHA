"""Typed Alpha Story and thread-episode contracts independent of persistence."""

from __future__ import annotations

import hashlib
import json
import re
from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

ALPHA_STORY_SCHEMA_VERSION = "alpha_story_v2"
ALPHA_STORY_PROJECTOR_VERSION = "alpha_horizon_projector_v2"
ALPHA_STORY_HORIZONS_MINUTES = (30, 120, 360, 720, 1440)
ALPHA_ATTENTION_BUCKET_MINUTES = (5, 15, 30)
ALPHA_EPISODE_RELATIONS = frozenset(
    {
        "root",
        "continues",
        "confirms",
        "expands",
        "branches",
        "repeats",
        "contradicts",
        "revives",
    }
)
ALPHA_STORY_MATERIAL_STATES = frozenset(
    {"accelerating", "confirmed", "contested", "rotating", "resumed", "cooling", "faded"}
)
_SLUG_RE = re.compile(r"[^a-z0-9]+")
_GRAPH_SCHEMA_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,62}$")


class AlphaStoryRelation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    entity_type: Literal[
        "network",
        "launchpad",
        "project",
        "token",
        "account",
        "wallet",
        "narrative",
        "ecosystem",
    ]
    entity_key: str = Field(min_length=1, max_length=240)
    display_name: str = Field(min_length=1, max_length=240)
    relation_type: str = Field(min_length=1, max_length=120)
    authority: Literal["social", "metadata", "onchain", "reviewed"]
    status: Literal["observed", "candidate", "confirmed", "contradicted", "review_required"]
    confidence: float = Field(ge=0, le=1)
    evidence_refs: list[str] = Field(default_factory=list, max_length=100)


class AlphaStoryEvidenceCell(BaseModel):
    """One bounded social, semantic, market or deep on-chain contribution."""

    model_config = ConfigDict(extra="forbid")

    story_key: str = Field(min_length=1, max_length=360)
    source_layer: Literal["social", "metadata", "market", "onchain"]
    source_ref: str = Field(min_length=1, max_length=500)
    source_sequence: int | None = Field(default=None, ge=0)
    root_entity_type: Literal["network", "launchpad", "project", "token", "narrative", "ecosystem"]
    root_entity_key: str = Field(min_length=1, max_length=240)
    root_display_name: str = Field(min_length=1, max_length=240)
    event_at: datetime
    expires_at: datetime | None = None
    payload: dict[str, Any] = Field(default_factory=dict)
    evidence_refs: list[str] = Field(default_factory=list, max_length=200)

    def normalized(self) -> AlphaStoryEvidenceCell:
        event_at = _as_utc(self.event_at)
        expires_at = _as_utc(self.expires_at) if self.expires_at else None
        return self.model_copy(
            update={
                "story_key": self.story_key.strip(),
                "source_ref": self.source_ref.strip(),
                "root_entity_key": self.root_entity_key.strip(),
                "root_display_name": self.root_display_name.strip(),
                "event_at": event_at,
                "expires_at": expires_at,
                "evidence_refs": sorted({_bounded_text(item, 500) for item in self.evidence_refs if str(item).strip()}),
            }
        )

    @property
    def fingerprint(self) -> str:
        cell = self.normalized()
        return stable_fingerprint(
            {
                "schema": ALPHA_STORY_SCHEMA_VERSION,
                "story_key": cell.story_key,
                "source_layer": cell.source_layer,
                "source_ref": cell.source_ref,
                "source_sequence": cell.source_sequence,
                "root_entity_type": cell.root_entity_type,
                "root_entity_key": cell.root_entity_key,
                "event_at": cell.event_at,
                "expires_at": cell.expires_at,
                "payload": cell.payload,
                "evidence_refs": cell.evidence_refs,
            }
        )


class AlphaStoryMetadataRelationSnapshot(BaseModel):
    """Versioned compact input owned by the metadata integration boundary."""

    model_config = ConfigDict(extra="forbid")

    producer: str = Field(min_length=1, max_length=120)
    producer_sequence: int = Field(ge=0)
    story_key: str = Field(min_length=1, max_length=360)
    root_entity_type: Literal["network", "launchpad", "project", "token", "narrative", "ecosystem"]
    root_entity_key: str = Field(min_length=1, max_length=240)
    root_display_name: str = Field(min_length=1, max_length=240)
    identity_status: str = Field(min_length=1, max_length=80)
    identity_confidence: float = Field(ge=0, le=1)
    relations: list[AlphaStoryRelation] = Field(min_length=1, max_length=200)
    evidence_refs: list[str] = Field(default_factory=list, max_length=200)
    event_at: datetime
    data_as_of: datetime

    @property
    def fingerprint(self) -> str:
        return stable_fingerprint(self.model_dump(mode="json"))


class AlphaStoryOnchainSnapshot(BaseModel):
    """Versioned PF Volume/on-chain confirmation already persisted locally."""

    model_config = ConfigDict(extra="forbid")

    producer: str = Field(min_length=1, max_length=120)
    producer_sequence: int = Field(ge=0)
    story_key: str = Field(min_length=1, max_length=360)
    root_entity_type: Literal["network", "launchpad", "project", "token", "narrative", "ecosystem"]
    root_entity_key: str = Field(min_length=1, max_length=240)
    root_display_name: str = Field(min_length=1, max_length=240)
    token_key: str = Field(min_length=1, max_length=300)
    confirmed: bool = False
    volume_ratio: float = Field(default=0, ge=0)
    holder_growth_ratio: float = 0
    smart_wallet_count: int = Field(default=0, ge=0)
    evidence_refs: list[str] = Field(default_factory=list, max_length=200)
    event_at: datetime
    data_as_of: datetime

    @property
    def fingerprint(self) -> str:
        return stable_fingerprint(self.model_dump(mode="json"))


class AlphaStoryScore(BaseModel):
    model_config = ConfigDict(extra="forbid")

    total: float = Field(ge=0, le=100)
    materiality: float = Field(ge=0, le=100)
    components: dict[str, float]
    penalties: dict[str, float]
    reason_codes: list[str]


class AlphaStoryProjection(BaseModel):
    model_config = ConfigDict(extra="forbid")

    story_id: str
    story_key: str
    slug: str
    root_entity_type: str
    root_entity_key: str
    root_display_name: str
    horizon_minutes: int
    observed_until: datetime
    state: Literal[
        "seed",
        "forming",
        "accelerating",
        "confirmed",
        "cooling",
        "faded",
        "contested",
        "rotating",
        "resumed",
    ]
    score: AlphaStoryScore
    social: dict[str, Any]
    metadata: dict[str, Any]
    market: dict[str, Any]
    onchain: dict[str, Any]
    freshness: dict[str, Any]
    relations: list[AlphaStoryRelation]
    evidence_refs: list[str]
    evidence_fingerprint: str
    state_hash: str


class AlphaAttentionBucket(BaseModel):
    """One inspectable attention measurement; market data is only an overlay."""

    model_config = ConfigDict(extra="forbid")

    story_id: str
    bucket_minutes: Literal[5, 15, 30]
    bucket_at: datetime
    observed_until: datetime
    attention_index: float = Field(ge=0, le=100)
    components: dict[str, float]
    penalties: dict[str, float]
    independent_actor_count: int = Field(ge=0)
    social_cluster_count: int = Field(ge=0)
    semantic_novelty: float = Field(ge=0, le=1)
    new_information_rate: float = Field(ge=0, le=1)
    contradiction_count: int = Field(ge=0)
    market_overlay: dict[str, Any]
    evidence_refs: list[str]
    source_fingerprint: str


class AlphaThreadEpisode(BaseModel):
    """A durable semantic development inside one attention thread."""

    model_config = ConfigDict(extra="forbid")

    episode_id: str
    episode_key: str
    story_id: str
    parent_episode_id: str | None = None
    branch_key: str
    relation_type: Literal[
        "root",
        "continues",
        "confirms",
        "expands",
        "branches",
        "repeats",
        "contradicts",
        "revives",
    ]
    state_version: int = Field(gt=0)
    observed_at: datetime
    semantic_fingerprint: str
    previous_frame: str | None = None
    new_observation: str
    changed_interpretation: str
    public_material: bool
    evidence_refs: list[str]
    payload: dict[str, Any]


def stable_fingerprint(value: Any) -> str:
    canonical = json.dumps(_jsonable(value), ensure_ascii=True, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def story_id_for_key(story_key: str) -> str:
    return f"story_{stable_fingerprint(story_key.strip())[:24]}"


def slug_for_story(story_key: str, display_name: str) -> str:
    base = _SLUG_RE.sub("-", display_name.casefold()).strip("-")[:70] or "alpha-story"
    return f"{base}-{stable_fingerprint(story_key)[:8]}"


def synthesis_fingerprint(
    *,
    story_id: str,
    previous_state_version: int | None,
    current_state_version: int,
    horizon_minutes: int,
    prompt_version: str,
) -> str:
    return stable_fingerprint(
        {
            "story_id": story_id,
            "previous_state_version": previous_state_version,
            "current_state_version": current_state_version,
            "horizon_minutes": horizon_minutes,
            "schema_version": ALPHA_STORY_SCHEMA_VERSION,
            "prompt_version": prompt_version,
        }
    )


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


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


def _bounded_text(value: Any, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]
