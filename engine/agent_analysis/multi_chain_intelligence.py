"""Chain-neutral social/account intelligence primitives.

This module deliberately does not own an RPC firehose or canonical market
truth.  It validates compact observations from approved producer services,
projects deterministic social relationships, and exposes read models for the
Brain account dossier.  All semantic relations remain review-gated.
"""

from __future__ import annotations

import hashlib
import json
import re
from collections import Counter, defaultdict
from dataclasses import asdict, dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any, Literal, Protocol

from pydantic import BaseModel, ConfigDict, Field, model_validator

from agent_analysis.chain_identity import EVM_ADDRESS_RE, normalize_evm_address
from agent_analysis.onboarding.storage import connect
from agent_analysis.polling.extract import (
    SOLANA_ADDRESS_RE,
    extract_mints,
    extract_solana_address_mentions,
    extract_tickers,
)

MULTI_CHAIN_CONTRACT_VERSION = "multi_chain_account_intelligence_v1"
INTERACTION_PROJECTION_VERSION = "account_interaction_rollup_v1"
STANCE_PROJECTION_VERSION = "community_stance_snapshot_v1"
COMMUNITY_PERSPECTIVE_PROJECTION_VERSION = "community_perspective_snapshot_v2"

SOLANA_CHAIN_REF = "solana:mainnet"
ROBINHOOD_CHAIN_REF = "eip155:4663"
BASE_CHAIN_REF = "eip155:8453"
EVM_UNKNOWN_CHAIN_REF = "eip155:unknown"

_BASE58_RE = re.compile(r"^[A-HJ-NP-Za-km-z1-9]{32,44}$")


class ContractModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class AssetRef(ContractModel):
    """One chain-qualified asset identity or an explicitly unresolved hint."""

    asset_id: str | None = Field(default=None, max_length=512)
    chain_ref: str | None = Field(default=None, max_length=128)
    address: str | None = Field(default=None, max_length=256)
    asset_standard: str | None = Field(default=None, max_length=64)
    resolution_status: Literal["candidate", "unresolved", "resolved", "ambiguous", "invalid"]
    resolution_source: str = Field(default="explicit_text", min_length=1, max_length=128)
    symbol: str | None = Field(default=None, max_length=64)
    name: str | None = Field(default=None, max_length=256)
    decimals: int | None = Field(default=None, ge=0, le=255)
    confidence: float = Field(ge=0.0, le=1.0)
    evidence_refs: list[str] = Field(default_factory=list, max_length=100)
    observed_at: datetime

    @model_validator(mode="after")
    def validate_identity(self) -> AssetRef:
        if self.symbol:
            self.symbol = self.symbol.lstrip("$").upper()
        if self.resolution_status == "resolved":
            if not self.chain_ref or not self.address or not self.asset_standard:
                raise ValueError("resolved AssetRef requires chain_ref, address, and asset_standard")
            normalized = normalize_address_for_chain(self.chain_ref, self.address)
            expected = build_asset_id(self.chain_ref, self.asset_standard, normalized)
            if self.asset_id and self.asset_id != expected:
                raise ValueError("asset_id does not match the chain-qualified identity")
            self.address = normalized
            self.asset_id = expected
        elif self.asset_id:
            raise ValueError("only a resolved AssetRef may carry asset_id")
        if not self.address and not self.symbol:
            raise ValueError("AssetRef requires an address candidate or symbol")
        return self

    @property
    def mint(self) -> str | None:
        """Compatibility projection for existing Solana-only consumers."""

        if self.resolution_status == "resolved" and self.chain_ref == SOLANA_CHAIN_REF:
            return self.address
        return None


class ChainRegistryEntry(ContractModel):
    chain_ref: str = Field(min_length=1, max_length=128)
    display_name: str
    namespace: str
    network_kind: Literal["evm", "non_evm"]
    environment: str
    lifecycle_state: str
    native_asset: str | None = None
    address_codec: str
    asset_standards: list[str] = Field(default_factory=list)
    explorer_base_url: str | None = None
    resolver_adapter: str
    evidence_provider: str | None = None
    rpc_url: str | None = None
    deployment_lookup: bool = False
    metadata: dict[str, Any] = Field(default_factory=dict)
    config_version: str
    valid_from: datetime
    valid_to: datetime | None = None


class ChainAssetObservationInput(ContractModel):
    source_service: str = Field(min_length=1, max_length=128)
    event_id: str = Field(min_length=1, max_length=256)
    observed_at: datetime
    chain_ref: str = Field(min_length=1, max_length=128)
    address: str = Field(min_length=1, max_length=256)
    claimed_standard: str | None = Field(default=None, max_length=64)
    resolution_status: Literal["candidate", "unresolved", "resolved", "invalid", "unsupported"]
    symbol: str | None = Field(default=None, max_length=64)
    name: str | None = Field(default=None, max_length=256)
    decimals: int | None = Field(default=None, ge=0, le=255)
    project_hints: list[str] = Field(default_factory=list, max_length=25)
    account_hints: list[str] = Field(default_factory=list, max_length=25)
    evidence_refs: list[str] = Field(default_factory=list, max_length=100)
    source_hash: str = Field(min_length=8, max_length=128)
    coverage: dict[str, Any] = Field(default_factory=dict)
    freshness: dict[str, Any] = Field(default_factory=dict)


class ChainAssetObservationBatch(ContractModel):
    observations: list[ChainAssetObservationInput] = Field(min_length=1, max_length=100)


@dataclass(frozen=True)
class ObservationIngestResult:
    accepted: int = 0
    inserted: int = 0
    duplicates: int = 0
    rejected: int = 0
    queued: int = 0
    errors: tuple[dict[str, Any], ...] = ()

    def to_dict(self) -> dict[str, Any]:
        payload = asdict(self)
        payload["errors"] = list(self.errors)
        payload["contract_version"] = MULTI_CHAIN_CONTRACT_VERSION
        return payload


class ChainAdapter(Protocol):
    chain_ref: str

    def validate_address(self, address: str) -> bool: ...

    def normalize_address(self, address: str) -> str: ...

    def resolve_address_kind(self, address: str) -> str: ...

    def resolve_asset_metadata(self, address: str) -> dict[str, Any] | None: ...

    def build_explorer_links(self, address: str) -> dict[str, str]: ...

    def coverage(self) -> dict[str, Any]: ...


@dataclass(frozen=True)
class EvmReadOnlyAdapter:
    chain_ref: str
    explorer_base_url: str | None = None

    def validate_address(self, address: str) -> bool:
        try:
            normalize_evm_address(address)
        except ValueError:
            return False
        return True

    def normalize_address(self, address: str) -> str:
        return normalize_evm_address(address)

    def resolve_address_kind(self, _address: str) -> str:
        return "unknown"

    def resolve_asset_metadata(self, _address: str) -> dict[str, Any] | None:
        # Network/RPC ownership stays in the configured external producer.
        return None

    def build_explorer_links(self, address: str) -> dict[str, str]:
        normalized = self.normalize_address(address)
        return (
            {"explorer": f"{self.explorer_base_url.rstrip('/')}/address/{normalized}"} if self.explorer_base_url else {}
        )

    def coverage(self) -> dict[str, Any]:
        return {"address_validation": True, "metadata_resolution": False, "missingness": "unknown"}


@dataclass(frozen=True)
class SolanaCompatibilityAdapter:
    chain_ref: str = SOLANA_CHAIN_REF
    explorer_base_url: str | None = "https://solscan.io"

    def validate_address(self, address: str) -> bool:
        return bool(_BASE58_RE.fullmatch(str(address or "").strip()))

    def normalize_address(self, address: str) -> str:
        value = str(address or "").strip()
        if not self.validate_address(value):
            raise ValueError("invalid Solana base58 address candidate")
        return value

    def resolve_address_kind(self, _address: str) -> str:
        return "unknown"

    def resolve_asset_metadata(self, _address: str) -> dict[str, Any] | None:
        # Existing Solana mint truth is consumed through external evidence.
        return None

    def build_explorer_links(self, address: str) -> dict[str, str]:
        normalized = self.normalize_address(address)
        return (
            {"explorer": f"{self.explorer_base_url.rstrip('/')}/token/{normalized}"} if self.explorer_base_url else {}
        )

    def coverage(self) -> dict[str, Any]:
        return {"address_validation": True, "metadata_resolution": False, "missingness": "unknown"}


def build_asset_id(chain_ref: str, asset_standard: str, normalized_address: str) -> str:
    chain = str(chain_ref or "").strip().lower()
    standard = str(asset_standard or "").strip().lower()
    if not chain or not standard or not normalized_address:
        raise ValueError("chain_ref, asset_standard and normalized_address are required")
    return f"{chain}/{standard}:{normalized_address}"


def normalize_address_for_chain(chain_ref: str, address: str) -> str:
    chain = str(chain_ref or "").strip().lower()
    if chain.startswith("eip155:") or chain.startswith("arc:"):
        return normalize_evm_address(address)
    if chain.startswith("solana:"):
        return SolanaCompatibilityAdapter(chain_ref=chain).normalize_address(address)
    raise ValueError(f"unsupported chain_ref: {chain_ref}")


def supports_solana_asset_resolution(chain_ref: str | None, address: str | None) -> bool:
    """Return whether the identity owner can confirm this Solana-shaped address."""

    if str(chain_ref or "").strip().lower() not in {"solana", "solana:mainnet"}:
        return False
    value = str(address or "").strip()
    return bool(SOLANA_ADDRESS_RE.fullmatch(value))


def supports_evm_asset_resolution(chain_ref: str | None, address: str | None) -> bool:
    """Return whether the legacy EVM resolver can safely process this target."""

    if not str(chain_ref or "").strip().lower().startswith("eip155:"):
        return False
    try:
        normalize_evm_address(str(address or ""))
    except ValueError:
        return False
    return True


def adapter_for_registry_entry(entry: ChainRegistryEntry) -> ChainAdapter:
    if entry.network_kind == "evm" or entry.resolver_adapter == "evm_readonly":
        return EvmReadOnlyAdapter(entry.chain_ref, entry.explorer_base_url)
    if entry.resolver_adapter == "solana_compat" or entry.namespace == "solana":
        return SolanaCompatibilityAdapter(entry.chain_ref, entry.explorer_base_url)
    raise ValueError(f"unsupported resolver adapter: {entry.resolver_adapter}")


def load_chain_registry(db_ref: str) -> dict[str, ChainRegistryEntry]:
    conn = connect(db_ref)
    try:
        rows = conn.execute(
            """SELECT chain_ref, display_name, namespace, network_kind, environment,
                      lifecycle_state, native_asset, address_codec,
                      asset_standards::text AS asset_standards_json,
                      explorer_base_url, resolver_adapter, evidence_provider,
                      NULLIF(metadata->>'rpc_url', '') AS rpc_url,
                      COALESCE((metadata->>'deployment_lookup')::boolean, FALSE)
                          AS deployment_lookup,
                      metadata,
                      config_version, valid_from, valid_to
                 FROM public.chain_registry
                WHERE valid_to IS NULL"""
        ).fetchall()
    finally:
        conn.close()
    entries: dict[str, ChainRegistryEntry] = {}
    for row in rows:
        payload = dict(row)
        asset_standards_json = payload.pop("asset_standards_json", None)
        payload["asset_standards"] = _json_list(asset_standards_json)
        entry = ChainRegistryEntry.model_validate(payload)
        entries[entry.chain_ref] = entry
    return entries


def ingest_chain_asset_observations(
    db_ref: str,
    observations: list[ChainAssetObservationInput],
) -> ObservationIngestResult:
    from agent_analysis.token_market_snapshot import init_token_market_snapshot_schema

    init_token_market_snapshot_schema(db_ref)
    if len(observations) > 100:
        raise ValueError("at most 100 observations are accepted per batch")
    registry = load_chain_registry(db_ref)
    accepted = inserted = duplicates = rejected = queued = 0
    errors: list[dict[str, Any]] = []
    conn = connect(db_ref)
    try:
        for index, observation in enumerate(observations):
            entry = registry.get(observation.chain_ref)
            if entry is None:
                rejected += 1
                errors.append({"index": index, "code": "unexpected_chain", "chain_ref": observation.chain_ref})
                continue
            adapter = adapter_for_registry_entry(entry)
            if not adapter.validate_address(observation.address):
                rejected += 1
                errors.append({"index": index, "code": "invalid_address", "chain_ref": observation.chain_ref})
                continue
            normalized = adapter.normalize_address(observation.address)
            standard = (observation.claimed_standard or "").strip().lower() or None
            asset_id = None
            if observation.resolution_status == "resolved":
                if not standard:
                    rejected += 1
                    errors.append({"index": index, "code": "resolved_without_standard"})
                    continue
                asset_id = build_asset_id(observation.chain_ref, standard, normalized)
            accepted += 1
            row = conn.execute(
                """INSERT INTO public.chain_asset_observation (
                           source_service, event_id, observed_at, chain_ref, address,
                           normalized_address, asset_id, claimed_standard,
                           resolution_status, symbol, name, decimals, project_hints,
                           account_hints, evidence_refs, source_hash, coverage,
                           freshness, payload_json
                       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb,
                                 ?::jsonb, ?::jsonb, ?, ?::jsonb, ?::jsonb, ?::jsonb)
                       ON CONFLICT (source_service, event_id, chain_ref, normalized_address)
                       DO NOTHING RETURNING id""",
                (
                    observation.source_service,
                    observation.event_id,
                    observation.observed_at,
                    observation.chain_ref,
                    observation.address,
                    normalized,
                    asset_id,
                    standard,
                    observation.resolution_status,
                    observation.symbol.lstrip("$").upper() if observation.symbol else None,
                    observation.name,
                    observation.decimals,
                    json.dumps(observation.project_hints, ensure_ascii=False),
                    json.dumps(observation.account_hints, ensure_ascii=False),
                    json.dumps(observation.evidence_refs, ensure_ascii=False),
                    observation.source_hash,
                    json.dumps(observation.coverage, ensure_ascii=False),
                    json.dumps(observation.freshness, ensure_ascii=False),
                    observation.model_dump_json(),
                ),
            ).fetchone()
            if row is None:
                duplicates += 1
                continue
            inserted += 1
            if observation.resolution_status in {
                "candidate",
                "unresolved",
            } and supports_evm_asset_resolution(observation.chain_ref, normalized):
                job = conn.execute(
                    """INSERT INTO public.chain_asset_resolution_job (
                               chain_asset_observation_id, chain_ref, normalized_address,
                               status, coverage
                           ) VALUES (?, ?, ?, 'pending', ?::jsonb)
                           ON CONFLICT (chain_asset_observation_id, tweet_asset_ref_id)
                           DO NOTHING RETURNING id""",
                    (
                        int(row["id"]),
                        observation.chain_ref,
                        normalized,
                        json.dumps(adapter.coverage(), ensure_ascii=False),
                    ),
                ).fetchone()
                if job is not None:
                    _enqueue_chain_resolution_external_conn(
                        conn,
                        job_id=int(job["id"]),
                        address=normalized,
                        chain_ref=observation.chain_ref,
                        priority=100,
                        available_at=observation.observed_at,
                    )
                queued += int(job is not None)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    return ObservationIngestResult(
        accepted=accepted,
        inserted=inserted,
        duplicates=duplicates,
        rejected=rejected,
        queued=queued,
        errors=tuple(errors[:25]),
    )


def extract_tweet_asset_refs(
    *,
    tweet_id: str,
    text: str | None,
    observed_at: datetime,
) -> list[AssetRef]:
    """Pure extraction only: no provider, RPC, or network resolution call."""

    value = str(text or "")
    refs: list[AssetRef] = []
    tickers = extract_tickers(value)
    for ticker in tickers:
        refs.append(
            AssetRef(
                resolution_status="unresolved",
                resolution_source="explicit_text",
                symbol=ticker,
                confidence=0.45,
                evidence_refs=[f"tweet:{tweet_id}"],
                observed_at=observed_at,
            )
        )
    for match in EVM_ADDRESS_RE.finditer(value):
        address = normalize_evm_address(match.group(1))
        refs.append(
            AssetRef(
                # Social text is never canonical chain evidence.  Words such
                # as Base, BNB or Robinhood may be wrong or adversarial, so an
                # exact 0x address always enters the provider-backed resolver
                # as unknown-chain evidence.
                chain_ref=EVM_UNKNOWN_CHAIN_REF,
                address=address,
                asset_standard=None,
                resolution_status="unresolved",
                resolution_source="explicit_text",
                confidence=0.35,
                evidence_refs=[f"tweet:{tweet_id}"],
                observed_at=observed_at,
            )
        )
    affirmed_mints = set(extract_mints(value))
    for mint in sorted(affirmed_mints):
        refs.append(
            AssetRef(
                chain_ref=SOLANA_CHAIN_REF,
                address=mint,
                asset_standard="spl",
                resolution_status="candidate",
                resolution_source="explicit_text",
                confidence=0.55,
                evidence_refs=[f"tweet:{tweet_id}"],
                observed_at=observed_at,
            )
        )
    # A Solana-shaped address without a textual cue is not a mint claim and
    # not a wallet claim: it is a candidate for the identity owner, exactly like
    # an unqualified EVM address. Launchpad suffixes (pump, bonk, ...) never
    # decide coverage; the provider identity does. Explicit wallet context and
    # negated contract context keep their restriction.
    for mention in extract_solana_address_mentions(value):
        if mention.address in affirmed_mints or mention.address_kind == "wallet":
            continue
        if mention.assertion == "negated":
            continue
        refs.append(
            AssetRef(
                chain_ref=SOLANA_CHAIN_REF,
                address=mention.address,
                asset_standard=None,
                resolution_status="candidate",
                resolution_source="explicit_text_unqualified",
                confidence=0.35,
                evidence_refs=[f"tweet:{tweet_id}"],
                observed_at=observed_at,
            )
        )
    return _dedupe_asset_refs(refs)


def project_tweet_asset_refs(db_ref: str, *, tweet_id: str) -> dict[str, int]:
    from agent_analysis.token_market_snapshot import init_token_market_snapshot_schema

    init_token_market_snapshot_schema(db_ref)
    conn = connect(db_ref)
    try:
        tweet = conn.execute(
            "SELECT id, text, created_at, fetched_at FROM public.tweet WHERE id = ?",
            (str(tweet_id),),
        ).fetchone()
        if tweet is None:
            return {"seen": 0, "inserted": 0, "queued": 0}
        observed_at = _as_datetime(tweet.get("created_at") or tweet.get("fetched_at"))
        refs = extract_tweet_asset_refs(tweet_id=str(tweet_id), text=tweet.get("text"), observed_at=observed_at)
        inserted = queued = 0
        for ref in refs:
            row = conn.execute(
                """INSERT INTO public.tweet_asset_ref (
                           tweet_id, chain_ref, address, normalized_address, asset_id,
                           asset_standard, ticker, resolution_status,
                           resolution_source, confidence, evidence_refs, observed_at
                       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?)
                       ON CONFLICT (tweet_id, chain_ref, normalized_address, ticker, resolution_status)
                       DO NOTHING RETURNING id""",
                (
                    str(tweet_id),
                    ref.chain_ref,
                    ref.address,
                    ref.address,
                    ref.asset_id,
                    ref.asset_standard,
                    ref.symbol,
                    ref.resolution_status,
                    ref.resolution_source,
                    ref.confidence,
                    json.dumps(ref.evidence_refs, ensure_ascii=False),
                    ref.observed_at,
                ),
            ).fetchone()
            if row is None:
                continue
            inserted += 1
            if (
                ref.address
                and ref.chain_ref
                and ref.resolution_status in {"candidate", "unresolved"}
                and (
                    supports_evm_asset_resolution(ref.chain_ref, ref.address)
                    or supports_solana_asset_resolution(ref.chain_ref, ref.address)
                )
            ):
                job = conn.execute(
                    """INSERT INTO public.chain_asset_resolution_job (
                               tweet_asset_ref_id, chain_ref, normalized_address, status
                           ) VALUES (?, ?, ?, 'pending')
                           ON CONFLICT (chain_asset_observation_id, tweet_asset_ref_id)
                           DO NOTHING RETURNING id""",
                    (int(row["id"]), ref.chain_ref, ref.address),
                ).fetchone()
                if job is not None:
                    _enqueue_chain_resolution_external_conn(
                        conn,
                        job_id=int(job["id"]),
                        address=ref.address,
                        chain_ref=ref.chain_ref,
                        priority=100,
                        available_at=ref.observed_at,
                    )
                queued += int(job is not None)
        conn.commit()
        return {"seen": len(refs), "inserted": inserted, "queued": queued}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def repair_recent_evm_ingest_coverage(
    db_ref: str,
    *,
    since_days: int = 7,
    limit: int = 100,
    now: datetime | None = None,
) -> dict[str, int]:
    """Idempotently restore projection/queue coverage for recent exact 0x refs.

    This never assigns a concrete chain and never rewrites source tweets.  It
    first replays the pure tweet projection for rows that contain a full EVM
    address but have no EVM ref, then queues any legacy NULL/unknown refs for
    the existing provider-backed resolver.
    """

    observed = (now or datetime.now(UTC)).astimezone(UTC)
    cutoff = observed - timedelta(days=max(1, min(int(since_days), 30)))
    safe_limit = max(1, min(int(limit), 500))
    conn = connect(db_ref)
    try:
        rows = conn.execute(
            """SELECT tweet.id
                 FROM public.tweet tweet
                WHERE COALESCE(
                          public.agent_try_timestamptz(tweet.created_at),
                          public.agent_try_timestamptz(tweet.fetched_at)
                      ) >= ?
                  AND COALESCE(tweet.text, '')
                      ~* '(^|[^0-9a-f])0x[0-9a-f]{40}([^0-9a-f]|$)'
                  AND NOT EXISTS (
                      SELECT 1 FROM public.tweet_asset_ref ref
                       WHERE ref.tweet_id=tweet.id
                         AND LOWER(COALESCE(ref.normalized_address, ref.address, ''))
                             ~ '^0x[0-9a-f]{40}$'
                  )
                ORDER BY COALESCE(
                             public.agent_try_timestamptz(tweet.created_at),
                             public.agent_try_timestamptz(tweet.fetched_at)
                         ), tweet.id
                LIMIT ?""",
            (cutoff, safe_limit),
        ).fetchall()
    finally:
        conn.close()

    replayed = projected = queued = 0
    for row in rows:
        result = project_tweet_asset_refs(db_ref, tweet_id=str(row["id"]))
        replayed += 1
        projected += int(result.get("inserted") or 0)
        queued += int(result.get("queued") or 0)

    conn = connect(db_ref)
    try:
        legacy_refs = conn.execute(
            """SELECT ref.id, LOWER(COALESCE(ref.normalized_address, ref.address)) AS address,
                      COALESCE(
                          public.agent_try_timestamptz(tweet.created_at),
                          public.agent_try_timestamptz(tweet.fetched_at)
                      ) AS observed_at
                 FROM public.tweet_asset_ref ref
                 JOIN public.tweet tweet ON tweet.id=ref.tweet_id
                WHERE COALESCE(
                          public.agent_try_timestamptz(tweet.created_at),
                          public.agent_try_timestamptz(tweet.fetched_at)
                      ) >= ?
                  AND (ref.chain_ref IS NULL OR ref.chain_ref='eip155:unknown')
                  AND LOWER(COALESCE(ref.normalized_address, ref.address, ''))
                      ~ '^0x[0-9a-f]{40}$'
                  AND ref.resolution_status IN ('candidate','unresolved','ambiguous')
                  AND NOT EXISTS (
                      SELECT 1 FROM public.chain_asset_resolution_job job
                       WHERE job.tweet_asset_ref_id=ref.id
                  )
                ORDER BY COALESCE(
                             public.agent_try_timestamptz(tweet.created_at),
                             public.agent_try_timestamptz(tweet.fetched_at)
                         ), ref.id
                LIMIT ?""",
            (cutoff, safe_limit),
        ).fetchall()
        for ref in legacy_refs:
            job = conn.execute(
                """INSERT INTO public.chain_asset_resolution_job (
                           tweet_asset_ref_id, chain_ref, normalized_address, status
                       ) VALUES (?, 'eip155:unknown', ?, 'pending')
                       ON CONFLICT (chain_asset_observation_id, tweet_asset_ref_id)
                       DO NOTHING RETURNING id""",
                (int(ref["id"]), str(ref["address"])),
            ).fetchone()
            if job is None:
                continue
            _enqueue_chain_resolution_external_conn(
                conn,
                job_id=int(job["id"]),
                address=str(ref["address"]),
                chain_ref=EVM_UNKNOWN_CHAIN_REF,
                priority=100,
                available_at=ref["observed_at"],
            )
            queued += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    return {
        "tweets_replayed": replayed,
        "refs_projected": projected,
        "resolution_jobs_queued": queued,
    }


def evm_social_ingest_coverage(
    db_ref: str,
    *,
    since_days: int = 7,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Return bounded raw-to-resolution coverage for exact social 0x refs."""

    observed = (now or datetime.now(UTC)).astimezone(UTC)
    safe_days = max(1, min(int(since_days), 30))
    cutoff = observed - timedelta(days=safe_days)
    conn = connect(db_ref)
    try:
        row = conn.execute(
            """WITH recent_tweets AS (
                     SELECT id, handle
                       FROM public.tweet
                      WHERE COALESCE(
                                public.agent_try_timestamptz(created_at),
                                public.agent_try_timestamptz(fetched_at)
                            ) >= ?
                        AND COALESCE(text, '')
                            ~* '(^|[^0-9a-f])0x[0-9a-f]{40}([^0-9a-f]|$)'
                 ), evm_refs AS (
                     SELECT ref.*
                       FROM public.tweet_asset_ref ref
                       JOIN recent_tweets tweet ON tweet.id=ref.tweet_id
                      WHERE LOWER(COALESCE(ref.normalized_address, ref.address, ''))
                            ~ '^0x[0-9a-f]{40}$'
                 )
                 SELECT
                     (SELECT COUNT(*) FROM recent_tweets) AS raw_tweets,
                     (SELECT COUNT(DISTINCT handle) FROM recent_tweets) AS raw_handles,
                     (SELECT COUNT(DISTINCT tweet_id) FROM evm_refs) AS projected_tweets,
                     (SELECT COUNT(*) FROM evm_refs) AS asset_refs,
                     (SELECT COUNT(DISTINCT LOWER(COALESCE(normalized_address, address)))
                        FROM evm_refs) AS unique_addresses,
                     (SELECT COUNT(*) FROM evm_refs
                       WHERE resolution_status='resolved') AS resolved_refs,
                     (SELECT COUNT(*) FROM evm_refs
                       WHERE chain_ref IS NULL OR chain_ref='eip155:unknown') AS unknown_refs,
                     (SELECT COUNT(*) FROM evm_refs ref
                       WHERE ref.resolution_status IN ('candidate','unresolved','ambiguous')
                         AND NOT EXISTS (
                             SELECT 1 FROM public.chain_asset_resolution_job job
                              WHERE job.tweet_asset_ref_id=ref.id
                         )) AS unqueued_refs""",
            (cutoff,),
        ).fetchone()
        states = conn.execute(
            """SELECT job.status, COUNT(*) AS count
                 FROM public.chain_asset_resolution_job job
                 JOIN public.tweet_asset_ref ref ON ref.id=job.tweet_asset_ref_id
                 JOIN public.tweet tweet ON tweet.id=ref.tweet_id
                WHERE COALESCE(
                          public.agent_try_timestamptz(tweet.created_at),
                          public.agent_try_timestamptz(tweet.fetched_at)
                      ) >= ?
                GROUP BY job.status ORDER BY job.status""",
            (cutoff,),
        ).fetchall()
    finally:
        conn.close()
    payload = dict(row or {})
    raw_tweets = int(payload.get("raw_tweets") or 0)
    projected_tweets = int(payload.get("projected_tweets") or 0)
    return {
        "window_days": safe_days,
        "raw_tweets": raw_tweets,
        "raw_handles": int(payload.get("raw_handles") or 0),
        "projected_tweets": projected_tweets,
        "projection_coverage_pct": round(100.0 * projected_tweets / raw_tweets, 1) if raw_tweets else 100.0,
        "asset_refs": int(payload.get("asset_refs") or 0),
        "unique_addresses": int(payload.get("unique_addresses") or 0),
        "resolved_refs": int(payload.get("resolved_refs") or 0),
        "unknown_refs": int(payload.get("unknown_refs") or 0),
        "unqueued_refs": int(payload.get("unqueued_refs") or 0),
        "resolution_jobs": {str(item["status"]): int(item["count"] or 0) for item in states},
        "observed_at": observed.isoformat(),
    }


def _enqueue_chain_resolution_external_conn(
    conn: Any,
    *,
    job_id: int,
    address: str,
    chain_ref: str,
    priority: int,
    available_at: Any,
) -> None:
    """Dual-write the generic provider queue in the source transaction."""
    now = datetime.now(UTC).isoformat()
    due = _as_datetime(available_at).isoformat()
    entity_key = str(address) if str(chain_ref).casefold() == "solana:mainnet" else str(address).lower()
    conn.execute(
        """INSERT INTO public.external_enrichment_job (
               dedupe_key, job_type, source_table, source_id, entity_key, chain_ref,
               event_at, priority, status, attempts, max_attempts, next_attempt_at,
               payload_json, created_at, updated_at
           ) VALUES (?, 'asset_resolution', 'chain_asset_resolution_job', ?, ?, ?,
                     ?, ?, 'queued', 0, 8, ?, '{}', ?, ?)
           ON CONFLICT (dedupe_key) DO UPDATE SET
               priority=GREATEST(public.external_enrichment_job.priority, excluded.priority),
               next_attempt_at=CASE
                   WHEN public.external_enrichment_job.status IN ('running','succeeded','dead')
                   THEN public.external_enrichment_job.next_attempt_at
                   ELSE excluded.next_attempt_at END,
               status=CASE
                   WHEN public.external_enrichment_job.status IN ('running','succeeded','dead')
                   THEN public.external_enrichment_job.status
                   ELSE 'queued' END,
               updated_at=excluded.updated_at""",
        (
            f"chain_asset_resolution_job:{int(job_id)}",
            int(job_id),
            entity_key,
            str(chain_ref),
            due,
            int(priority),
            due,
            now,
            now,
        ),
    )


def project_resolved_asset_refs(
    db_ref: str,
    *,
    tweet_ids: list[str],
    object_id: str,
    chain_ref: str,
    address: str,
    asset_standard: str,
    symbol: str | None,
    name: str | None,
    source: str,
    observed_at: Any,
) -> dict[str, int]:
    """Attach provider-resolved first-touch identity to its source tweets.

    Raw extraction intentionally leaves an unqualified EVM address unresolved.
    Once Dexscreener/explorer evidence supplies the chain, this projection adds
    a resolved chain-qualified row without deleting the original audit row.
    """

    keys = sorted({str(value) for value in tweet_ids if str(value).strip()})
    if not keys:
        # Provider knowledge is also useful for Telegram-only material. Keep
        # this in the same domain observation owner without inventing a tweet.
        normalized = normalize_address_for_chain(chain_ref, address)
        payload = {"research_object_id": object_id, "provider_source": source, "facts_immutable": True}
        event_id = hashlib.sha256(f"provider|{chain_ref}|{normalized}|{source}".encode()).hexdigest()
        with connect(db_ref) as conn:
            row = conn.execute(
                """INSERT INTO public.chain_asset_observation (
                       source_service, event_id, observed_at, chain_ref, address,
                       normalized_address, asset_id, claimed_standard, resolution_status,
                       symbol, name, evidence_refs, source_hash, payload_json
                   ) VALUES ('agent-token-identity', ?, ?, ?, ?, ?, ?, ?, 'resolved',
                             ?, ?, ?::jsonb, ?, ?::jsonb)
                   ON CONFLICT (source_service, event_id, chain_ref, normalized_address)
                   DO NOTHING RETURNING id""",
                (event_id, _as_datetime(observed_at), chain_ref, normalized, normalized,
                 build_asset_id(chain_ref, asset_standard, normalized), asset_standard, symbol, name,
                 json.dumps([f"research_object:{object_id}"]), source_hash(payload), json.dumps(payload)),
            ).fetchone()
            conn.commit()
        return {"seen": 0, "inserted": 0, "observations": int(row is not None)}
    chain = str(chain_ref).strip().casefold()
    standard = str(asset_standard or "erc20").strip().casefold()
    normalized = normalize_address_for_chain(chain, address)
    canonical_asset_id = build_asset_id(chain, standard, normalized)
    observed = _as_datetime(observed_at)
    normalized_symbol = str(symbol or "").strip().lstrip("$").upper() or None
    conn = connect(db_ref)
    try:
        existing = conn.execute(
            "SELECT id FROM public.tweet WHERE id=ANY(?)",
            (keys,),
        ).fetchall()
        existing_ids = {str(row["id"]) for row in existing}
        inserted = observations = 0
        for tweet_id in keys:
            if tweet_id not in existing_ids:
                continue
            evidence_refs = [f"tweet:{tweet_id}", f"research_object:{object_id}"]
            row = conn.execute(
                """INSERT INTO public.tweet_asset_ref (
                           tweet_id, chain_ref, address, normalized_address, asset_id,
                           asset_standard, ticker, resolution_status,
                           resolution_source, confidence, evidence_refs, observed_at
                       ) VALUES (?, ?, ?, ?, ?, ?, ?, 'resolved', ?, 0.95, ?::jsonb, ?)
                       ON CONFLICT (tweet_id, chain_ref, normalized_address, ticker, resolution_status)
                       DO NOTHING RETURNING id""",
                (
                    tweet_id,
                    chain,
                    normalized,
                    normalized,
                    canonical_asset_id,
                    standard,
                    normalized_symbol,
                    f"token_identity:{source}"[:128],
                    json.dumps(evidence_refs, ensure_ascii=False),
                    observed,
                ),
            ).fetchone()
            inserted += int(row is not None)
            event_id = hashlib.sha256(f"{tweet_id}|{chain}|{normalized}|{source}".encode()).hexdigest()
            payload = {
                "research_object_id": object_id,
                "provider_source": source,
                "facts_immutable": True,
            }
            observation = conn.execute(
                """INSERT INTO public.chain_asset_observation (
                           source_service, event_id, observed_at, chain_ref, address,
                           normalized_address, asset_id, claimed_standard,
                           resolution_status, symbol, name, evidence_refs,
                           source_hash, payload_json
                       ) VALUES ('agent-token-identity', ?, ?, ?, ?, ?, ?, ?, 'resolved',
                                 ?, ?, ?::jsonb, ?, ?::jsonb)
                       ON CONFLICT (source_service, event_id, chain_ref, normalized_address)
                       DO NOTHING RETURNING id""",
                (
                    event_id,
                    observed,
                    chain,
                    normalized,
                    normalized,
                    canonical_asset_id,
                    standard,
                    normalized_symbol,
                    name,
                    json.dumps(evidence_refs, ensure_ascii=False),
                    source_hash(payload),
                    json.dumps(payload, ensure_ascii=False, sort_keys=True),
                ),
            ).fetchone()
            observations += int(observation is not None)
        conn.commit()
        projection = {"seen": len(existing_ids), "inserted": inserted, "observations": observations}
        # The identity is durable now. Hand the same posts back to the call
        # projector so a late confirmation (any chain, any launchpad) becomes a
        # social token event, its eligibility row and a chain-qualified
        # snapshot job. Idempotent: repeated confirmations add nothing.
        from agent_analysis.social_token_event import project_resolved_asset_calls

        projection["calls"] = project_resolved_asset_calls(db_ref, tweet_ids=sorted(existing_ids))
        return projection
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def materialize_account_interaction_rollups(
    db_ref: str,
    *,
    start_date: date,
    end_date: date,
    max_tweet_ids: int = 25,
) -> dict[str, int]:
    if end_date < start_date:
        raise ValueError("end_date must be >= start_date")
    conn = connect(db_ref)
    try:
        rows = conn.execute(
            """WITH interactions AS (
                    SELECT lower(t.handle) AS source_handle,
                           lower(tm.mentioned_handle) AS target_handle,
                           (t.created_at::timestamptz AT TIME ZONE 'UTC')::date AS rollup_date,
                           t.id AS tweet_id, t.created_at::timestamptz AS occurred_at,
                           t.conversation_id,
                           1 AS mention_count, 0 AS reply_count, 0 AS quote_count, 0 AS retweet_count
                      FROM public.tweet t
                      JOIN public.tweet_mention tm ON tm.tweet_id = t.id
                     WHERE t.created_at::timestamptz >= ?::date
                       AND t.created_at::timestamptz < (?::date + INTERVAL '1 day')
                    UNION ALL
                    SELECT lower(t.handle), lower(t.reply_to_handle),
                           (t.created_at::timestamptz AT TIME ZONE 'UTC')::date,
                           t.id, t.created_at::timestamptz, t.conversation_id,
                           0, 1, 0, 0
                      FROM public.tweet t
                     WHERE t.reply_to_handle IS NOT NULL
                       AND t.created_at::timestamptz >= ?::date
                       AND t.created_at::timestamptz < (?::date + INTERVAL '1 day')
                    UNION ALL
                    SELECT lower(t.handle), lower(t.quoted_handle),
                           (t.created_at::timestamptz AT TIME ZONE 'UTC')::date,
                           t.id, t.created_at::timestamptz, t.conversation_id,
                           0, 0, 1, 0
                      FROM public.tweet t
                     WHERE t.quoted_handle IS NOT NULL
                       AND t.created_at::timestamptz >= ?::date
                       AND t.created_at::timestamptz < (?::date + INTERVAL '1 day')
                    UNION ALL
                    SELECT lower(t.handle), lower(t.rt_handle),
                           (t.created_at::timestamptz AT TIME ZONE 'UTC')::date,
                           t.id, t.created_at::timestamptz, t.conversation_id,
                           0, 0, 0, 1
                      FROM public.tweet t
                     WHERE t.rt_handle IS NOT NULL
                       AND t.created_at::timestamptz >= ?::date
                       AND t.created_at::timestamptz < (?::date + INTERVAL '1 day')
                 )
                 SELECT source_handle, target_handle, rollup_date,
                        SUM(mention_count) AS mention_count,
                        SUM(reply_count) AS reply_count,
                        SUM(quote_count) AS quote_count,
                        SUM(retweet_count) AS retweet_count,
                        COUNT(DISTINCT COALESCE(conversation_id, tweet_id)) AS unique_conversations,
                        MIN(occurred_at) AS first_interaction_at,
                        MAX(occurred_at) AS last_interaction_at,
                        array_agg(DISTINCT tweet_id ORDER BY tweet_id) AS tweet_ids
                   FROM interactions
                  WHERE source_handle <> target_handle
                    AND source_handle <> '' AND target_handle <> ''
                  GROUP BY source_handle, target_handle, rollup_date""",
            (start_date, end_date, start_date, end_date, start_date, end_date, start_date, end_date),
        ).fetchall()
        upserted = 0
        for row in rows:
            mentions = int(row.get("mention_count") or 0)
            replies = int(row.get("reply_count") or 0)
            quotes = int(row.get("quote_count") or 0)
            retweets = int(row.get("retweet_count") or 0)
            weight = mentions + 2 * replies + 3 * quotes + 2 * retweets
            conn.execute(
                """INSERT INTO public.account_interaction_rollup (
                           source_handle, target_handle, rollup_date, mention_count,
                           reply_count, quote_count, retweet_count, unique_conversations,
                           interaction_weight, first_interaction_at, last_interaction_at,
                           source_tweet_ids, projection_version, updated_at
                       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, NOW())
                       ON CONFLICT (source_handle, target_handle, rollup_date)
                       DO UPDATE SET mention_count=EXCLUDED.mention_count,
                           reply_count=EXCLUDED.reply_count, quote_count=EXCLUDED.quote_count,
                           retweet_count=EXCLUDED.retweet_count,
                           unique_conversations=EXCLUDED.unique_conversations,
                           interaction_weight=EXCLUDED.interaction_weight,
                           first_interaction_at=EXCLUDED.first_interaction_at,
                           last_interaction_at=EXCLUDED.last_interaction_at,
                           source_tweet_ids=EXCLUDED.source_tweet_ids,
                           projection_version=EXCLUDED.projection_version, updated_at=NOW()""",
                (
                    row["source_handle"],
                    row["target_handle"],
                    row["rollup_date"],
                    mentions,
                    replies,
                    quotes,
                    retweets,
                    int(row.get("unique_conversations") or 0),
                    weight,
                    row.get("first_interaction_at"),
                    row.get("last_interaction_at"),
                    json.dumps(list(row.get("tweet_ids") or [])[:max_tweet_ids]),
                    INTERACTION_PROJECTION_VERSION,
                ),
            )
            upserted += 1
        conn.commit()
        return {"source_rows": len(rows), "upserted": upserted}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def interaction_projection(
    db_ref: str, handle: str, *, as_of: datetime | None = None, limit: int = 12
) -> dict[str, Any]:
    clean = str(handle or "").strip().lstrip("@").lower()
    now = (as_of or datetime.now(UTC)).astimezone(UTC)
    return {
        "by_horizon": {
            label: _interaction_horizon(db_ref, clean, now=now, days=days, limit=limit)
            for label, days in (("24h", 1), ("7d", 7), ("30d", 30))
        },
        "weight_formula": "mention + 2*reply + 2*retweet + 3*quote",
        "claim_kind": "observed_interaction",
    }


def deterministic_interaction_clusters(edges: list[tuple[str, str, int]]) -> list[list[str]]:
    """Stable connected components over positive 30d interaction weights."""

    adjacency: dict[str, set[str]] = defaultdict(set)
    for source, target, weight in sorted(edges, key=lambda item: (item[0].lower(), item[1].lower(), item[2])):
        src, dst = source.lower(), target.lower()
        if not src or not dst or src == dst or int(weight) <= 0:
            continue
        adjacency[src].add(dst)
        adjacency[dst].add(src)
    components: list[list[str]] = []
    seen: set[str] = set()
    for root in sorted(adjacency):
        if root in seen:
            continue
        stack = [root]
        component: list[str] = []
        while stack:
            node = stack.pop()
            if node in seen:
                continue
            seen.add(node)
            component.append(node)
            stack.extend(sorted(adjacency[node] - seen, reverse=True))
        components.append(sorted(component))
    return sorted(components, key=lambda values: (-len(values), values))


def classify_ecosystem_transition(
    *,
    prior_activity: float,
    new_activity: float,
    old_current_activity: float,
    evidence_classes: set[str],
    announced: bool = False,
    returned_after_decline: bool = False,
) -> str:
    authoritative = bool(evidence_classes & {"official_statement", "confirmed_deployment", "reviewed_operator_fact"})
    if returned_after_decline and old_current_activity >= 1.0 and authoritative:
        return "returned_to"
    if announced and new_activity < 1.0:
        return "claimed_only"
    if new_activity < 1.0:
        return "unknown"
    if new_activity < 3.0 or len(evidence_classes) < 2 or not authoritative:
        return "exploring"
    if old_current_activity >= max(1.0, prior_activity * 0.6):
        return "cross_chain" if prior_activity >= 3.0 else "expanded_to"
    if prior_activity >= 3.0 and old_current_activity <= prior_activity * 0.4:
        return "shifted_to"
    return "expanded_to"


def stance_summary(observations: list[dict[str, Any]]) -> dict[str, Any]:
    """Aggregate one latest approved stance per author with explicit missingness."""

    latest_by_author: dict[str, dict[str, Any]] = {}
    for row in sorted(observations, key=lambda item: str(item.get("observed_at") or "")):
        author = str(row.get("author_handle") or "").strip().lstrip("@").lower()
        stance = str(row.get("stance") or "unknown").lower()
        if author and stance in {"supportive", "critical", "skeptical", "neutral", "mixed", "unknown"}:
            latest_by_author[author] = row
    counts = Counter(str(row.get("stance") or "unknown").lower() for row in latest_by_author.values())
    authors = len(latest_by_author)
    if authors < 3:
        summary = "unknown"
    else:
        ranked = counts.most_common()
        top_label, top_count = ranked[0]
        second_count = ranked[1][1] if len(ranked) > 1 else 0
        summary = top_label if top_count / authors >= 0.6 and top_count - second_count >= 2 else "mixed"
    return {
        "summary_stance": summary,
        "independent_author_count": authors,
        "distribution": {
            label: int(counts.get(label, 0))
            for label in ("supportive", "critical", "skeptical", "neutral", "mixed", "unknown")
        },
    }


def community_perspective_summary(observations: list[dict[str, Any]]) -> dict[str, Any]:
    """Aggregate reviewed perspective without turning amplification into votes."""

    rows = [dict(row) for row in observations]
    for index, row in enumerate(rows):
        author = str(row.get("author_handle") or "").strip().lstrip("@").lower()
        row["_actor"] = str(row.get("independence_key") or f"x:{author}").strip().lower()
        row["_cluster"] = str(row.get("content_cluster_fingerprint") or f"unique:{index}")
        row["_topics"] = [str(topic) for topic in row.get("perspective_topics") or [] if str(topic)]
    rows = [row for row in rows if row["_actor"]]

    parent: dict[str, str] = {}

    def find(value: str) -> str:
        parent.setdefault(value, value)
        if parent[value] != value:
            parent[value] = find(parent[value])
        return parent[value]

    def union(left: str, right: str) -> None:
        left_root, right_root = find(left), find(right)
        if left_root != right_root:
            parent[right_root] = left_root

    cluster_owner: dict[str, str] = {}
    for row in rows:
        actor = row["_actor"]
        cluster = row["_cluster"]
        find(actor)
        if not cluster.startswith("unique:"):
            if cluster in cluster_owner:
                union(actor, cluster_owner[cluster])
            else:
                cluster_owner[cluster] = actor

    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        grouped[find(row["_actor"])].append(row)
    actor_groups: list[dict[str, Any]] = []
    representatives: list[dict[str, Any]] = []
    for group_rows in grouped.values():
        ordered = sorted(group_rows, key=lambda item: (str(item.get("observed_at") or ""), int(item.get("id") or 0)))
        representative = ordered[-1]
        representatives.append(representative)
        actor_groups.append(
            {
                "group_key": "perspective_group:" + _stable_hash(sorted({str(row["_actor"]) for row in ordered}))[:20],
                "actor_keys": sorted({str(row["_actor"]) for row in ordered}),
                "content_cluster_fingerprints": sorted(
                    {str(row["_cluster"]) for row in ordered if not str(row["_cluster"]).startswith("unique:")}
                ),
                "raw_observation_count": len(ordered),
                "representative_observation_id": representative.get("id"),
                "stance": str(representative.get("stance") or "unknown"),
                "confidence": round(float(representative.get("confidence") or 0.0), 4),
            }
        )

    vote_rows = [{**row, "author_handle": f"group-{index}"} for index, row in enumerate(representatives)]
    overall = stance_summary(vote_rows)
    topic_rows: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for group_index, group_rows in enumerate(grouped.values()):
        latest_by_topic: dict[str, dict[str, Any]] = {}
        for row in sorted(group_rows, key=lambda item: (str(item.get("observed_at") or ""), int(item.get("id") or 0))):
            for topic in row["_topics"]:
                latest_by_topic[topic] = row
        for topic, row in latest_by_topic.items():
            topic_rows[topic].append({**row, "author_handle": f"group-{group_index}"})
    topic_distribution: dict[str, Any] = {}
    for topic, topic_votes in sorted(topic_rows.items()):
        topic_summary = stance_summary(topic_votes)
        topic_distribution[topic] = {
            "summary_stance": topic_summary["summary_stance"],
            "stance_distribution": topic_summary["distribution"],
            "independent_actor_group_count": len(topic_votes),
            "mean_confidence": round(
                sum(float(row.get("confidence") or 0.0) for row in topic_votes) / len(topic_votes),
                4,
            ),
        }

    unique_actors = {str(row["_actor"]) for row in rows}
    verification = Counter(str(row.get("verification_status") or "social_claim_only") for row in rows)
    independent_groups = len(grouped)
    strength = (
        "repeated_converging" if independent_groups >= 5 else "emerging" if independent_groups >= 3 else "anecdotal"
    )
    evidence_cases = []
    for group in actor_groups[:24]:
        representative_id = group.get("representative_observation_id")
        representative = next((row for row in rows if row.get("id") == representative_id), {})
        evidence_cases.append(
            {
                **group,
                "topics": list(representative.get("_topics") or []),
                "claim_family": representative.get("claim_family"),
                "evidence_posture": representative.get("evidence_posture"),
                "verification_status": representative.get("verification_status") or "social_claim_only",
                "evidence_refs": _json_list(representative.get("evidence_refs"))[:20],
                "observed_at": str(representative.get("observed_at") or ""),
            }
        )
    raw_count = len(rows)
    mean_confidence = (
        round(sum(float(row.get("confidence") or 0.0) for row in rows) / raw_count, 4) if raw_count else 0.0
    )
    return {
        "summary_stance": overall["summary_stance"],
        "stance_distribution": overall["distribution"],
        "perspective_strength": strength,
        "topic_distribution": topic_distribution,
        "actor_groups": actor_groups,
        "independent_author_count": len(unique_actors),
        "independent_actor_group_count": independent_groups,
        "raw_observation_count": raw_count,
        "reviewed_observation_count": raw_count,
        "repeated_observation_count": max(0, raw_count - len(unique_actors)),
        "content_cluster_count": len(
            {row["_cluster"] for row in rows if not str(row["_cluster"]).startswith("unique:")}
        ),
        "verification_distribution": dict(sorted(verification.items())),
        "coverage": {
            "raw_observation_count": raw_count,
            "unique_actor_count": len(unique_actors),
            "independent_actor_group_count": independent_groups,
            "amplification_actor_count": max(0, len(unique_actors) - independent_groups),
            "mean_confidence": mean_confidence,
            "follower_weighting": "disabled",
            "authority_effect": "none",
            "missingness": "partial" if raw_count else "unknown",
        },
        "evidence_cases": evidence_cases,
    }


def materialize_stance_snapshot(
    db_ref: str,
    *,
    subject_type: str,
    subject_key: str,
    horizon_hours: Literal[24, 168, 720],
    window_end: datetime | None = None,
) -> dict[str, Any]:
    end = (window_end or datetime.now(UTC)).astimezone(UTC)
    start = end - timedelta(hours=int(horizon_hours))
    conn = connect(db_ref)
    try:
        rows = conn.execute(
            """SELECT id, author_handle, stance, confidence, observed_at,
                      evidence_refs, perspective_kind, perspective_topics,
                      claim_family, evidence_posture, independence_key,
                      content_cluster_fingerprint, verification_status
                 FROM public.community_stance_observation
                WHERE subject_type = ? AND lower(subject_key) = lower(?)
                  AND claim_status = 'confirmed'
                  AND observed_at >= ? AND observed_at < ?
                ORDER BY observed_at ASC, id ASC""",
            (subject_type, subject_key, start, end),
        ).fetchall()
        perspective = community_perspective_summary([dict(row) for row in rows])
        summary = {
            "summary_stance": perspective["summary_stance"],
            "independent_author_count": perspective["independent_author_count"],
            "distribution": perspective["stance_distribution"],
        }
        conn.execute(
            """INSERT INTO public.community_stance_snapshot (
                       subject_type, subject_key, horizon_hours, window_start,
                       window_end, stance_distribution, independent_author_count,
                       summary_stance, source_observation_ids, projection_version,
                       perspective_strength, topic_distribution, actor_groups,
                       raw_observation_count, reviewed_observation_count,
                       repeated_observation_count, content_cluster_count,
                       verification_distribution, coverage, evidence_cases
                   ) VALUES (?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?::jsonb, ?, ?,
                             ?::jsonb, ?::jsonb, ?, ?, ?, ?, ?::jsonb, ?::jsonb, ?::jsonb)
                   ON CONFLICT (subject_type, subject_key, horizon_hours, window_end)
                   DO UPDATE SET stance_distribution=EXCLUDED.stance_distribution,
                       independent_author_count=EXCLUDED.independent_author_count,
                       summary_stance=EXCLUDED.summary_stance,
                       source_observation_ids=EXCLUDED.source_observation_ids,
                       projection_version=EXCLUDED.projection_version,
                       perspective_strength=EXCLUDED.perspective_strength,
                       topic_distribution=EXCLUDED.topic_distribution,
                       actor_groups=EXCLUDED.actor_groups,
                       raw_observation_count=EXCLUDED.raw_observation_count,
                       reviewed_observation_count=EXCLUDED.reviewed_observation_count,
                       repeated_observation_count=EXCLUDED.repeated_observation_count,
                       content_cluster_count=EXCLUDED.content_cluster_count,
                       verification_distribution=EXCLUDED.verification_distribution,
                       coverage=EXCLUDED.coverage,
                       evidence_cases=EXCLUDED.evidence_cases""",
            (
                subject_type,
                subject_key,
                horizon_hours,
                start,
                end,
                json.dumps(summary["distribution"]),
                summary["independent_author_count"],
                summary["summary_stance"],
                json.dumps([int(row["id"]) for row in rows]),
                COMMUNITY_PERSPECTIVE_PROJECTION_VERSION,
                perspective["perspective_strength"],
                json.dumps(perspective["topic_distribution"]),
                json.dumps(perspective["actor_groups"]),
                perspective["raw_observation_count"],
                perspective["reviewed_observation_count"],
                perspective["repeated_observation_count"],
                perspective["content_cluster_count"],
                json.dumps(perspective["verification_distribution"]),
                json.dumps(perspective["coverage"]),
                json.dumps(perspective["evidence_cases"]),
            ),
        )
        conn.commit()
        return {
            **summary,
            **perspective,
            "horizon_hours": horizon_hours,
            "window_start": start.isoformat(),
            "window_end": end.isoformat(),
        }
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def ecosystem_activity_vector(
    *,
    official_statements: int = 0,
    confirmed_deployments: int = 0,
    release_updates: int = 0,
    social_interactions: int = 0,
    confirmed_builder_interactions: int = 0,
    independent_attention: int = 0,
    last_confirmed_at: datetime | None = None,
) -> dict[str, Any]:
    components = {
        "official_statements": max(0, int(official_statements)),
        "confirmed_deployments": max(0, int(confirmed_deployments)),
        "release_updates": max(0, int(release_updates)),
        "social_interactions": max(0, int(social_interactions)),
        "confirmed_builder_interactions": max(0, int(confirmed_builder_interactions)),
        "independent_attention": max(0, int(independent_attention)),
    }
    weighted_activity = (
        3 * components["official_statements"]
        + 4 * components["confirmed_deployments"]
        + 3 * components["release_updates"]
        + components["social_interactions"]
        + 2 * components["confirmed_builder_interactions"]
        + 2 * components["independent_attention"]
    )
    evidence_classes = [key for key, count in components.items() if count > 0]
    return {
        **components,
        "weighted_activity": weighted_activity,
        "evidence_classes": evidence_classes,
        "last_confirmed_at": last_confirmed_at.astimezone(UTC).isoformat() if last_confirmed_at else None,
        "missingness": "partial" if evidence_classes else "unknown",
    }


def multi_chain_account_projection(db_ref: str, handle: str) -> dict[str, Any]:
    clean = str(handle or "").strip().lstrip("@").lower()
    coverage = {
        "schema_version": MULTI_CHAIN_CONTRACT_VERSION,
        "external_chain_truth": "read_only_observations",
        "missing_data_policy": "unknown",
    }
    conn = connect(db_ref)
    try:
        assets = conn.execute(
            """SELECT tar.chain_ref, tar.asset_id, tar.normalized_address AS address,
                      tar.asset_standard, tar.ticker AS symbol, tar.resolution_status,
                      tar.resolution_source, tar.confidence, tar.observed_at,
                      tar.evidence_refs::text AS evidence_refs_json
                 FROM public.tweet_asset_ref tar
                 JOIN public.tweet t ON t.id = tar.tweet_id
                WHERE lower(t.handle) = ?
                ORDER BY tar.observed_at DESC NULLS LAST, tar.id DESC
                LIMIT 100""",
            (clean,),
        ).fetchall()
        ecosystems = conn.execute(
            """SELECT subject_type, subject_key, from_ecosystem_key,
                      to_ecosystem_key, transition_state, claim_status,
                      confidence, compared_windows::text AS compared_windows_json,
                      evidence_classes::text AS evidence_classes_json,
                      evidence_refs::text AS evidence_refs_json, valid_from, valid_to
                 FROM public.account_ecosystem_transition
                WHERE lower(subject_key) = ? AND valid_to IS NULL
                ORDER BY valid_from DESC LIMIT 50""",
            (clean,),
        ).fetchall()
        stances = conn.execute(
            """SELECT horizon_hours, window_start, window_end,
                      stance_distribution::text AS stance_distribution_json,
                      independent_author_count, summary_stance, projection_version,
                      perspective_strength,
                      topic_distribution::text AS topic_distribution_json,
                      actor_groups::text AS actor_groups_json,
                      raw_observation_count, reviewed_observation_count,
                      repeated_observation_count, content_cluster_count,
                      verification_distribution::text AS verification_distribution_json,
                      coverage::text AS perspective_coverage_json,
                      evidence_cases::text AS evidence_cases_json
                 FROM public.community_stance_snapshot
                WHERE lower(subject_key) = ?
                ORDER BY window_end DESC, horizon_hours ASC LIMIT 12""",
            (clean,),
        ).fetchall()
        projects = conn.execute(
            """SELECT project_key, event_kind, chain_ref, asset_id, observed_at,
                      claim_status, evidence_refs::text AS evidence_refs_json,
                      dimensions::text AS dimensions_json
                 FROM public.project_evidence_event
                WHERE lower(project_key) = ?
                   OR dimensions::text ILIKE ?
                ORDER BY observed_at DESC LIMIT 50""",
            (clean, f"%{clean}%"),
        ).fetchall()
    except Exception as exc:
        coverage["available"] = False
        coverage["error"] = f"{type(exc).__name__}: {str(exc)[:160]}"
        return _empty_account_projection(coverage)
    finally:
        conn.close()
    by_chain: dict[str, list[dict[str, Any]]] = defaultdict(list)
    unresolved: list[dict[str, Any]] = []
    for raw in assets:
        row = dict(raw)
        row["evidence_refs"] = _json_list(row.pop("evidence_refs_json", None))
        if row.get("chain_ref"):
            by_chain[str(row["chain_ref"])].append(row)
        else:
            unresolved.append(row)
    by_horizon: dict[str, dict[str, Any]] = {}
    perspective_by_horizon: dict[str, dict[str, Any]] = {}
    for raw in stances:
        label = _horizon_label(int(raw["horizon_hours"]))
        row = dict(raw)
        stance_distribution = _json_dict(row.pop("stance_distribution_json", None))
        topic_distribution = _json_dict(row.pop("topic_distribution_json", None))
        actor_groups = _json_list(row.pop("actor_groups_json", None))
        verification_distribution = _json_dict(row.pop("verification_distribution_json", None))
        perspective_coverage = _json_dict(row.pop("perspective_coverage_json", None))
        evidence_cases = _json_list(row.pop("evidence_cases_json", None))
        # Query order is newest first. Keep the first row for each horizon so
        # an older rebuild cannot overwrite the latest projection in memory.
        by_horizon.setdefault(label, {**row, "stance_distribution": stance_distribution})
        if (
            str(row.get("projection_version") or "") == COMMUNITY_PERSPECTIVE_PROJECTION_VERSION
            and label not in perspective_by_horizon
        ):
            perspective_by_horizon[label] = {
                **row,
                "stance_distribution": stance_distribution,
                "topic_distribution": topic_distribution,
                "actor_groups": actor_groups,
                "verification_distribution": verification_distribution,
                "coverage": perspective_coverage,
                "evidence_cases": evidence_cases,
            }
    transitions = []
    for raw in ecosystems:
        row = dict(raw)
        row["compared_windows"] = _json_dict(row.pop("compared_windows_json", None))
        row["evidence_classes"] = _json_list(row.pop("evidence_classes_json", None))
        row["evidence_refs"] = _json_list(row.pop("evidence_refs_json", None))
        transitions.append(row)
    linked_projects = []
    for raw in projects:
        row = dict(raw)
        row["evidence_refs"] = _json_list(row.pop("evidence_refs_json", None))
        row["dimensions"] = _json_dict(row.pop("dimensions_json", None))
        linked_projects.append(row)
    coverage.update(
        {
            "available": True,
            "asset_rows": len(assets),
            "transition_rows": len(transitions),
            "stance_snapshots": len(stances),
        }
    )
    try:
        from agent_analysis.relationship_lifecycle import relationship_account_projection

        relationship_lifecycle = relationship_account_projection(db_ref, clean)
    except Exception as exc:  # additive read model must not hide the base dossier.
        relationship_lifecycle = {
            "observations": [],
            "confirmed": [],
            "pending": [],
            "closed": [],
            "history": [],
            "error": f"{type(exc).__name__}: {str(exc)[:160]}",
        }
    return {
        "interactions": interaction_projection(db_ref, clean),
        "dossier": {"ecosystems": _ecosystem_chips(transitions), "roles": [], "affiliations": []},
        "linked_projects": linked_projects,
        "communities": {"reviewed": [], "observed_clusters": _clusters_for_handle(db_ref, clean)},
        "community_stance": {"by_horizon": by_horizon},
        "community_perspective": {
            "schema_version": "community_perspective_v2",
            "by_horizon": perspective_by_horizon,
            "authority_effect": "none",
        },
        "relationship_lifecycle": relationship_lifecycle,
        "assets": {"by_chain": dict(by_chain), "unresolved": unresolved},
        "ecosystem_timeline": transitions,
        "ecosystem_transitions": transitions,
        "coverage": coverage,
        "unresolved_claims": unresolved,
    }


def _interaction_horizon(db_ref: str, handle: str, *, now: datetime, days: int, limit: int) -> dict[str, Any]:
    current_start = now.date() - timedelta(days=days - 1)
    previous_start = current_start - timedelta(days=days)
    conn = connect(db_ref)
    try:
        rows = conn.execute(
            """SELECT source_handle, target_handle, rollup_date, mention_count,
                      reply_count, quote_count, retweet_count, unique_conversations,
                      interaction_weight, first_interaction_at, last_interaction_at,
                      source_tweet_ids::text AS source_tweet_ids_json
                 FROM public.account_interaction_rollup
                WHERE (source_handle = ? OR target_handle = ?)
                  AND rollup_date >= ?
                ORDER BY rollup_date DESC""",
            (handle, handle, previous_start),
        ).fetchall()
    finally:
        conn.close()
    current: dict[tuple[str, str], dict[str, Any]] = {}
    previous_weights: Counter[tuple[str, str]] = Counter()
    for raw in rows:
        row = dict(raw)
        direction = "outgoing" if row["source_handle"] == handle else "incoming"
        peer = row["target_handle"] if direction == "outgoing" else row["source_handle"]
        key = (direction, peer)
        if row["rollup_date"] >= current_start:
            bucket = current.setdefault(
                key,
                {
                    "handle": peer,
                    "direction": direction,
                    "mention_count": 0,
                    "reply_count": 0,
                    "quote_count": 0,
                    "retweet_count": 0,
                    "unique_conversations": 0,
                    "weight": 0,
                    "source_tweet_ids": [],
                },
            )
            for field in ("mention_count", "reply_count", "quote_count", "retweet_count", "unique_conversations"):
                bucket[field] += int(row.get(field) or 0)
            bucket["weight"] += int(row.get("interaction_weight") or 0)
            bucket["source_tweet_ids"] = list(
                dict.fromkeys(bucket["source_tweet_ids"] + _json_list(row.get("source_tweet_ids_json")))
            )[:25]
        else:
            previous_weights[key] += int(row.get("interaction_weight") or 0)
    for key, bucket in current.items():
        prior = int(previous_weights.get(key, 0))
        bucket["previous_weight"] = prior
        bucket["weight_delta"] = int(bucket["weight"]) - prior
    ordered = sorted(current.values(), key=lambda row: (-int(row["weight"]), str(row["handle"])))
    return {
        "window_start": current_start.isoformat(),
        "window_end": now.date().isoformat(),
        "outgoing": [row for row in ordered if row["direction"] == "outgoing"][:limit],
        "incoming": [row for row in ordered if row["direction"] == "incoming"][:limit],
    }


def _clusters_for_handle(db_ref: str, handle: str) -> list[dict[str, Any]]:
    cutoff = datetime.now(UTC).date() - timedelta(days=29)
    conn = connect(db_ref)
    try:
        rows = conn.execute(
            """SELECT source_handle, target_handle, SUM(interaction_weight) AS weight
                 FROM public.account_interaction_rollup
                WHERE rollup_date >= ?
                GROUP BY source_handle, target_handle""",
            (cutoff,),
        ).fetchall()
    finally:
        conn.close()
    components = deterministic_interaction_clusters(
        [(str(row["source_handle"]), str(row["target_handle"]), int(row.get("weight") or 0)) for row in rows]
    )
    return [
        {"label": "observed interaction cluster", "members": component, "review_status": "observed"}
        for component in components
        if handle in component
    ][:3]


def _ecosystem_chips(transitions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    chips: dict[str, dict[str, Any]] = {}
    for transition in transitions:
        key = str(transition.get("to_ecosystem_key") or "").strip()
        if key:
            chips[key] = {
                "ecosystem_key": key,
                "claim_status": transition.get("claim_status"),
                "transition_state": transition.get("transition_state"),
                "confidence": transition.get("confidence"),
            }
        old = str(transition.get("from_ecosystem_key") or "").strip()
        if old and old not in chips:
            chips[old] = {
                "ecosystem_key": old,
                "claim_status": "observed",
                "transition_state": "active",
                "confidence": None,
            }
    return sorted(chips.values(), key=lambda item: item["ecosystem_key"])


def _empty_account_projection(coverage: dict[str, Any]) -> dict[str, Any]:
    return {
        "interactions": {"by_horizon": {}, "claim_kind": "observed_interaction"},
        "dossier": {"ecosystems": [], "roles": [], "affiliations": []},
        "linked_projects": [],
        "communities": {"reviewed": [], "observed_clusters": []},
        "community_stance": {"by_horizon": {}},
        "community_perspective": {
            "schema_version": "community_perspective_v2",
            "by_horizon": {},
            "authority_effect": "none",
        },
        "relationship_lifecycle": {"observations": [], "confirmed": [], "pending": [], "closed": [], "history": []},
        "assets": {"by_chain": {}, "unresolved": []},
        "ecosystem_timeline": [],
        "ecosystem_transitions": [],
        "coverage": coverage,
        "unresolved_claims": [],
    }


def _dedupe_asset_refs(refs: list[AssetRef]) -> list[AssetRef]:
    out: list[AssetRef] = []
    seen: set[str] = set()
    for ref in refs:
        key = json.dumps([ref.chain_ref, ref.address, ref.symbol, ref.resolution_status], ensure_ascii=False)
        if key not in seen:
            seen.add(key)
            out.append(ref)
    return out


def _as_datetime(value: Any) -> datetime:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=UTC)
    text = str(value or "").strip().replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return datetime.now(UTC)
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def _json_list(value: Any) -> list[Any]:
    if isinstance(value, list):
        return value
    if value is None:
        return []
    try:
        parsed = json.loads(str(value))
    except (TypeError, ValueError):
        return []
    return parsed if isinstance(parsed, list) else []


def _json_dict(value: Any) -> dict[str, Any]:
    if isinstance(value, dict):
        return value
    if value is None:
        return {}
    try:
        parsed = json.loads(str(value))
    except (TypeError, ValueError):
        return {}
    return parsed if isinstance(parsed, dict) else {}


def _horizon_label(hours: int) -> str:
    return {24: "24h", 168: "7d", 720: "30d"}.get(hours, f"{hours}h")


def source_hash(payload: dict[str, Any]) -> str:
    return hashlib.sha256(
        json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()


def _stable_hash(payload: Any) -> str:
    return hashlib.sha256(
        json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()


__all__ = [
    "AssetRef",
    "ChainAssetObservationBatch",
    "ChainAssetObservationInput",
    "ChainRegistryEntry",
    "EVM_UNKNOWN_CHAIN_REF",
    "EvmReadOnlyAdapter",
    "ObservationIngestResult",
    "SolanaCompatibilityAdapter",
    "adapter_for_registry_entry",
    "build_asset_id",
    "classify_ecosystem_transition",
    "community_perspective_summary",
    "deterministic_interaction_clusters",
    "ecosystem_activity_vector",
    "extract_tweet_asset_refs",
    "evm_social_ingest_coverage",
    "ingest_chain_asset_observations",
    "interaction_projection",
    "materialize_account_interaction_rollups",
    "materialize_stance_snapshot",
    "multi_chain_account_projection",
    "normalize_address_for_chain",
    "project_tweet_asset_refs",
    "repair_recent_evm_ingest_coverage",
    "project_resolved_asset_refs",
    "source_hash",
    "stance_summary",
    "supports_evm_asset_resolution",
]
