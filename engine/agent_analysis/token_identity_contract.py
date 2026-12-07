"""Typed token identity contract and pure normalization helpers."""

from __future__ import annotations

import ipaddress
import json
import re
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlencode, urlsplit, urlunsplit

from agent_analysis.config import Settings

_URL_PATTERN = re.compile(r"https?://[^\s\"'<>]+", re.IGNORECASE)


@dataclass(frozen=True)
class TokenProjectLink:
    kind: str
    label: str
    url: str


@dataclass(frozen=True)
class TokenIdentityIntelResult:
    available: bool
    mint: str
    observed_at: str
    source: str = "none"
    chain_ref: str | None = None
    chain_slug: str | None = None
    asset_standard: str | None = None
    explorer_url: str | None = None
    name: str | None = None
    symbol: str | None = None
    decimals: int | None = None
    total_supply_raw: str | None = None
    description: str | None = None
    image_url: str | None = None
    website_url: str | None = None
    twitter_url: str | None = None
    telegram_url: str | None = None
    metadata_uri: str | None = None
    market_context: dict[str, Any] = field(default_factory=dict)
    project_links: list[TokenProjectLink] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _identity_from_flat_payload(payload: dict[str, Any]) -> dict[str, Any]:
    return {
        "name": _text(payload.get("name")),
        "symbol": _text(payload.get("symbol")),
        "description": _text(payload.get("description")),
        "image_url": _public_url(payload.get("image") or payload.get("image_url")),
        "website_url": _public_url(payload.get("website") or payload.get("website_url")),
        "twitter_url": _public_url(payload.get("twitter") or payload.get("twitter_url")),
        "telegram_url": _public_url(payload.get("telegram") or payload.get("telegram_url")),
        "metadata_uri": _normalized_uri(
            payload.get("jsonUri")
            or payload.get("json_uri")
            or payload.get("metadataUri")
            or payload.get("metadata_uri")
        ),
    }


def _merge_identity(payloads: list[dict[str, Any]]) -> dict[str, Any]:
    merged: dict[str, Any] = {}
    for payload in payloads:
        for key, value in payload.items():
            if value and not merged.get(key):
                merged[key] = value
    return merged


def _has_core_identity(payloads: list[dict[str, Any]]) -> bool:
    merged = _merge_identity(payloads)
    return bool(merged.get("name") and merged.get("symbol") and merged.get("image_url"))


def _has_complete_identity(payloads: list[dict[str, Any]]) -> bool:
    merged = _merge_identity(payloads)
    return _has_core_identity(payloads) and bool(merged.get("website_url") and merged.get("twitter_url"))


def _project_links(payload: dict[str, Any]) -> list[TokenProjectLink]:
    candidates: list[tuple[str, str, Any]] = [
        ("website", "Website", payload.get("website_url")),
        ("twitter", "X / Twitter", payload.get("twitter_url")),
        ("telegram", "Telegram", payload.get("telegram_url")),
    ]
    description = str(payload.get("description") or "")
    for raw in _URL_PATTERN.findall(description):
        url = _public_url(raw.rstrip("),.;!?"))
        if not url:
            continue
        host = (urlsplit(url).hostname or "").lower().removeprefix("www.")
        if host == "github.com":
            candidates.append(("github", "GitHub", url))
        elif "docs" in host or "/docs" in url.lower():
            candidates.append(("docs", "Docs", url))
    rows: list[TokenProjectLink] = []
    seen: set[str] = set()
    for kind, label, raw_url in candidates:
        url = _public_url(raw_url)
        if not url or url in seen:
            continue
        seen.add(url)
        rows.append(TokenProjectLink(kind=kind, label=label, url=url))
    return rows[:8]


def _helius_rpc_url(settings: Settings) -> str | None:
    base = str(settings.helius_rpc_url or "").strip()
    api_key = str(settings.helius_api_key or "").strip()
    if not base:
        return None
    if "api-key=" in base:
        return base
    if not api_key:
        return None
    parts = urlsplit(base)
    query = parts.query
    query = f"{query}&{urlencode({'api-key': api_key})}" if query else urlencode({"api-key": api_key})
    return urlunsplit((parts.scheme, parts.netloc, parts.path, query, parts.fragment))


def _normalized_uri(value: Any) -> str | None:
    text = _text(value)
    if not text:
        return None
    if text.startswith("ipfs://"):
        return f"https://ipfs.io/ipfs/{text.removeprefix('ipfs://').removeprefix('ipfs/')}"
    if text.startswith("ar://"):
        return f"https://arweave.net/{text.removeprefix('ar://')}"
    return _public_url(text)


def _public_url(value: Any) -> str | None:
    text = str(value or "").strip()
    if not text.lower().startswith(("https://", "http://")):
        return None
    try:
        parsed = urlsplit(text)
    except ValueError:
        return None
    hostname = (parsed.hostname or "").lower()
    if not hostname or hostname == "localhost" or hostname.endswith((".localhost", ".local")):
        return None
    try:
        address = ipaddress.ip_address(hostname)
    except ValueError:
        address = None
    if address and not address.is_global:
        return None
    return text


def _text(value: Any) -> str | None:
    text = str(value or "").replace("\x00", "").strip()
    return text or None


def _json_object(value: Any) -> dict[str, Any]:
    if isinstance(value, dict):
        return value
    try:
        parsed = json.loads(value or "{}")
    except (TypeError, ValueError):
        return {}
    return parsed if isinstance(parsed, dict) else {}


def _json_string_list(value: Any) -> list[str]:
    if isinstance(value, list):
        return [str(item) for item in value if str(item or "").strip()]
    try:
        parsed = json.loads(value or "[]")
    except (TypeError, ValueError):
        return []
    return [str(item) for item in parsed if str(item or "").strip()] if isinstance(parsed, list) else []


def _float_or_none(value: Any) -> float | None:
    try:
        return float(value) if value is not None else None
    except (TypeError, ValueError):
        return None


def _int_or_none(value: Any) -> int | None:
    try:
        return int(value) if value is not None else None
    except (TypeError, ValueError):
        return None


def _numeric_map(value: Any) -> dict[str, float]:
    payload = _json_object(value)
    return {str(key): number for key, raw in payload.items() if (number := _float_or_none(raw)) is not None}


def _transactions_map(value: Any) -> dict[str, dict[str, int]]:
    payload = _json_object(value)
    rows: dict[str, dict[str, int]] = {}
    for horizon, raw in payload.items():
        bucket = _json_object(raw)
        buys = _float_or_none(bucket.get("buys"))
        sells = _float_or_none(bucket.get("sells"))
        if buys is not None or sells is not None:
            rows[str(horizon)] = {"buys": int(buys or 0), "sells": int(sells or 0)}
    return rows


def _dex_timestamp(value: Any) -> str | None:
    raw = _float_or_none(value)
    if raw is None:
        return None
    # Dexscreener uses Unix milliseconds for pairCreatedAt.
    if raw > 10_000_000_000:
        raw /= 1000
    try:
        return datetime.fromtimestamp(raw, tz=UTC).isoformat()
    except (OSError, OverflowError, ValueError):
        return None


def _datetime_or_none(value: Any) -> datetime | None:
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


def _chain_ref_from_dex_slug(value: str | None) -> str | None:
    slug = str(value or "").strip().casefold()
    return {
        "solana": "solana:mainnet",
        "robinhood": "eip155:4663",
        "stable": "eip155:988",
        "arc-testnet": "eip155:5042002",
        "ethereum": "eip155:1",
        "base": "eip155:8453",
        "bsc": "eip155:56",
        "polygon": "eip155:137",
        "arbitrum": "eip155:42161",
        "optimism": "eip155:10",
        "avalanche": "eip155:43114",
    }.get(slug)


def canonical_token_chain_ref(value: Any) -> str | None:
    """Collapse provider and legacy aliases to the canonical chain identity."""

    normalized = str(value or "").strip().casefold()
    if not normalized:
        return None
    return {
        "sol": "solana:mainnet",
        "solana": "solana:mainnet",
        "base": "eip155:8453",
        "eth": "eip155:1",
        "ethereum": "eip155:1",
        "bsc": "eip155:56",
        "bsc chain": "eip155:56",
        "bnb": "eip155:56",
        "bnb-chain": "eip155:56",
        "bnb chain": "eip155:56",
        "bnbchain": "eip155:56",
        "binance smart chain": "eip155:56",
        "robinhood": "eip155:4663",
        "rh chain": "eip155:4663",
        "rhchain": "eip155:4663",
        "robinhood_chain": "eip155:4663",
        "robinhood-chain": "eip155:4663",
        "robinhood chain": "eip155:4663",
        "robinhoodchain": "eip155:4663",
        "stable": "eip155:988",
        "stablechain": "eip155:988",
        "arc": "eip155:5042002",
        "arc-testnet": "eip155:5042002",
    }.get(normalized, normalized)


def _dex_slug_from_chain_ref(value: str | None) -> str | None:
    chain_ref = canonical_token_chain_ref(value)
    return {
        "solana:mainnet": "solana",
        "eip155:4663": "robinhood",
        "eip155:988": "stable",
        "eip155:5042002": "arc-testnet",
        "eip155:1": "ethereum",
        "eip155:8453": "base",
        "eip155:56": "bsc",
        "eip155:137": "polygon",
        "eip155:42161": "arbitrum",
        "eip155:10": "optimism",
        "eip155:43114": "avalanche",
    }.get(chain_ref)


def _looks_like_solana_mint(value: str) -> bool:
    alphabet = set("123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz")
    return 32 <= len(value) <= 44 and all(char in alphabet for char in value)


def _looks_like_evm_address(value: str) -> bool:
    return re.fullmatch(r"0x[0-9a-fA-F]{40}", value) is not None
