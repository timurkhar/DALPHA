"""Pure text extraction with fail-closed Solana address identity.

A Solana wallet and a token mint share the same base58 address shape.  Shape
alone is therefore never token identity authority.  This module keeps the raw
address candidates, their asserted role, and whether the surrounding text
affirms or rejects that role.  Downstream market jobs consume only affirmed
token contracts.
"""

import re
from dataclasses import dataclass

# $X — 2-10 letters, must start with letter (avoid $1, $$, etc).
TICKER_RE = re.compile(r"\$([A-Za-z][A-Za-z0-9]{1,9})\b")

# Solana account address candidate: base58, 32-44 chars.  This deliberately
# does not call the value a mint: wallets and token contracts have the same
# textual shape.
SOLANA_ADDRESS_RE = re.compile(r"\b[A-HJ-NP-Za-km-z1-9]{32,44}\b")
# Backward-compatible name for callers that imported the regex directly.
SOLANA_MINT_RE = SOLANA_ADDRESS_RE

_NEGATED_TOKEN_CUE_RE = re.compile(
    r"(?:wrong|fake|scam|invalid|incorrect|old|deprecated|do\s+not\s+use|dont\s+use|not\s+the)"
    r"(?:\s+(?:official|correct|new))?\s+(?:ca|c\.a\.|contract(?:\s+address)?|mint)",
    re.IGNORECASE,
)
_AFFIRMED_TOKEN_CUE_RE = re.compile(
    r"(?:correct|official|new|real|verified|updated)?\s*"
    r"(?:ca|c\.a\.|contract(?:\s+address)?|mint|token\s+address)\s*(?:is|:|=|-|below|here)?\s*$",
    re.IGNORECASE,
)
_CHAIN_QUALIFIED_TOKEN_CUE_RE = re.compile(r"(?:^|\s)solana\s*:\s*$", re.IGNORECASE)
_NEGATED_WALLET_CUE_RE = re.compile(
    r"(?:wrong|fake|scam|invalid|incorrect|not\s+the)\s+"
    r"(?:dev\s+|developer\s+|buyer\s+|holder\s+|insider\s+)?wallet(?:\s+address)?",
    re.IGNORECASE,
)
_AFFIRMED_WALLET_CUE_RE = re.compile(
    r"(?:the\s+)?(?:dev\s+|developer\s+|buyer\s+|holder\s+|insider\s+|his\s+|her\s+|their\s+)?"
    r"wallet(?:\s+address)?\s*(?:is|:|=|-)?\s*$",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class SolanaAddressMention:
    address: str
    address_kind: str
    assertion: str
    confidence: float
    reason: str
    span_start: int
    span_end: int

HASHTAG_RE = re.compile(r"#([A-Za-z0-9_]{1,32})")
MENTION_RE = re.compile(r"(?<![A-Za-z0-9_])@([A-Za-z0-9_]{1,32})")


def extract_tickers(text: str | None) -> list[str]:
    """Return uppercase, deduped tickers."""
    if not text:
        return []
    seen: set[str] = set()
    out: list[str] = []
    for m in TICKER_RE.finditer(text):
        ticker = m.group(1).upper()
        if ticker not in seen:
            seen.add(ticker)
            out.append(ticker)
    return out


def extract_mints(text: str | None) -> list[str]:
    """Return only affirmed token contracts, never bare address candidates."""

    return [
        row.address
        for row in extract_solana_address_mentions(text)
        if row.address_kind == "token_contract" and row.assertion == "affirmed"
    ]


def extract_wallets(text: str | None) -> list[str]:
    """Return addresses explicitly asserted as wallets in the current text."""

    return [
        row.address
        for row in extract_solana_address_mentions(text)
        if row.address_kind == "wallet" and row.assertion == "affirmed"
    ]


def extract_solana_address_mentions(text: str | None) -> list[SolanaAddressMention]:
    """Classify every Solana-shaped address using local semantic cues.

    The classifier intentionally prefers ``unknown`` over a guessed mint.  A
    Pump.fun ``pump`` suffix is positive token evidence; otherwise an explicit
    CA/contract/mint or wallet cue is required.  A local negative cue is
    retained as ``assertion=negated`` so repair and audit tooling can invalidate
    the rejected address instead of silently forgetting it.
    """

    if not text:
        return []
    matches = list(SOLANA_ADDRESS_RE.finditer(text))
    out: list[SolanaAddressMention] = []
    seen: set[str] = set()
    for index, match in enumerate(matches):
        address = match.group(0)
        if address in seen:
            continue
        seen.add(address)
        previous_end = matches[index - 1].end() if index else 0
        next_start = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        prefix = text[max(previous_end, match.start() - 120) : match.start()].strip()
        suffix = text[match.end() : min(next_start, match.end() + 40)].strip()
        kind, assertion, confidence, reason = _classify_solana_address(
            address,
            prefix=prefix,
            suffix=suffix,
        )
        out.append(
            SolanaAddressMention(
                address=address,
                address_kind=kind,
                assertion=assertion,
                confidence=confidence,
                reason=reason,
                span_start=match.start(),
                span_end=match.end(),
            )
        )
    return out


def _classify_solana_address(
    address: str,
    *,
    prefix: str,
    suffix: str,
) -> tuple[str, str, float, str]:
    local_prefix = re.sub(r"\s+", " ", prefix).strip()
    local_suffix = re.sub(r"\s+", " ", suffix).strip()
    # The nearest pre-address statement is authoritative.  Keeping the context
    # between adjacent addresses prevents ``CORRECT CA <x> WRONG CA <y>`` from
    # applying the second cue to the first address.
    if _NEGATED_WALLET_CUE_RE.search(local_prefix):
        return "wallet", "negated", 0.98, "explicit_negated_wallet_context"
    if _NEGATED_TOKEN_CUE_RE.search(local_prefix):
        return "token_contract", "negated", 0.99, "explicit_negated_token_context"
    if _AFFIRMED_WALLET_CUE_RE.search(local_prefix):
        return "wallet", "affirmed", 0.98, "explicit_wallet_context"
    if _AFFIRMED_TOKEN_CUE_RE.search(local_prefix):
        return "token_contract", "affirmed", 0.98, "explicit_token_contract_context"
    if _CHAIN_QUALIFIED_TOKEN_CUE_RE.search(local_prefix):
        return "token_contract", "affirmed", 0.98, "explicit_solana_asset_context"
    if address.casefold().endswith("pump"):
        return "token_contract", "affirmed", 0.92, "pumpfun_mint_suffix"
    # Some posts put the label immediately after the address (``<addr> CA``).
    if re.match(r"^(?:is\s+the\s+)?(?:correct|official|new|real)?\s*(?:ca|contract|mint)\b", local_suffix, re.I):
        return "token_contract", "affirmed", 0.90, "postfixed_token_contract_context"
    return "unknown", "unresolved", 0.25, "address_shape_without_identity_authority"


def extract_hashtags(text: str | None) -> list[str]:
    if not text:
        return []
    seen: set[str] = set()
    out: list[str] = []
    for m in HASHTAG_RE.finditer(text):
        tag = m.group(1).lower()
        if tag not in seen:
            seen.add(tag)
            out.append(tag)
    return out


def extract_mentions(text: str | None) -> list[str]:
    if not text:
        return []
    seen: set[str] = set()
    out: list[str] = []
    for m in MENTION_RE.finditer(text):
        handle = m.group(1).lower()
        if handle not in seen:
            seen.add(handle)
            out.append(handle)
    return out


def extract_urls_from_entities(entities: dict | None) -> list[str]:
    """Extract expanded URLs from TwitterAPI's entities.urls array."""
    if not isinstance(entities, dict):
        return []
    urls_block = entities.get("urls")
    if not isinstance(urls_block, list):
        return []
    out: list[str] = []
    seen: set[str] = set()
    for u in urls_block:
        if not isinstance(u, dict):
            continue
        expanded = u.get("expanded_url") or u.get("url")
        if expanded and expanded not in seen:
            seen.add(expanded)
            out.append(expanded)
    return out


def total_engagement(tweet: dict) -> int:
    """Sum of retweet+reply+like+quote counts. Views excluded — too dominant."""
    return (
        (tweet.get("retweet_count") or 0)
        + (tweet.get("reply_count") or 0)
        + (tweet.get("like_count") or 0)
        + (tweet.get("quote_count") or 0)
    )
