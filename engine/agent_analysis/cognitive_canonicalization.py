"""Dependency-neutral canonical JSON owner for cognitive contracts."""

from __future__ import annotations

import hashlib
import json
import unicodedata
from datetime import UTC, datetime
from typing import Any

COGNITIVE_CANONICAL_JSON_VERSION = "cognitive_canonical_json_v1"


def _normalized_text(value: str) -> str:
    return unicodedata.normalize("NFC", value)


def _utc_timestamp(value: datetime) -> str:
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError("cognitive canonical JSON requires timezone-aware datetime values")
    return value.astimezone(UTC).isoformat(timespec="microseconds").replace("+00:00", "Z")


def _canonical_value(value: Any) -> Any:
    if isinstance(value, datetime):
        return _utc_timestamp(value)
    if isinstance(value, str):
        return _normalized_text(value)
    if isinstance(value, dict):
        normalized: dict[str, Any] = {}
        for key, item in value.items():
            if not isinstance(key, str):
                raise TypeError("cognitive canonical JSON requires string object keys")
            normalized_key = _normalized_text(key)
            if normalized_key in normalized:
                raise ValueError("cognitive canonical JSON keys collide after NFC normalization")
            normalized[normalized_key] = _canonical_value(item)
        return normalized
    if isinstance(value, (list, tuple)):
        return [_canonical_value(item) for item in value]
    return value


def canonical_json_bytes(
    payload: Any,
    *,
    canonicalization_version: str = COGNITIVE_CANONICAL_JSON_VERSION,
) -> bytes:
    """Encode v1 canonical JSON as sorted UTF-8 with NFC and explicit nulls."""

    if canonicalization_version != COGNITIVE_CANONICAL_JSON_VERSION:
        raise ValueError(f"unsupported cognitive canonicalization version: {canonicalization_version}")
    normalized = _canonical_value(payload)
    return json.dumps(
        normalized,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
        allow_nan=False,
    ).encode("utf-8")


def canonical_sha256(
    payload: Any,
    *,
    canonicalization_version: str = COGNITIVE_CANONICAL_JSON_VERSION,
) -> str:
    return hashlib.sha256(canonical_json_bytes(payload, canonicalization_version=canonicalization_version)).hexdigest()


__all__ = [
    "COGNITIVE_CANONICAL_JSON_VERSION",
    "canonical_json_bytes",
    "canonical_sha256",
]
