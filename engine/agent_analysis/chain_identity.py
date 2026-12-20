from __future__ import annotations

import re
from dataclasses import dataclass

EVM_ADDRESS_RE = re.compile(r"(?<![A-Fa-f0-9])(0x[A-Fa-f0-9]{40})(?![A-Fa-f0-9])")
ROBINHOOD_CHAIN_ID = 4663
ROBINHOOD_CHAIN_REF = "eip155:4663"
STABLE_CHAIN_ID = 988
STABLE_CHAIN_REF = "eip155:988"
ARC_TESTNET_CHAIN_ID = 5_042_002
ARC_TESTNET_CHAIN_REF = "eip155:5042002"

_ROBINHOOD_HINT_RE = re.compile(
    r"(?:robinhood\s*chain|robinhoodchain|chain\.robinhood\.com|"
    r"robinhoodchain\.blockscout\.com|coinbarrel|usecoinbarrel)",
    re.IGNORECASE,
)
_STABLE_HINT_RE = re.compile(
    r"(?:\bstable\s+(?:chain|mainnet|network)\b|\bstablechain\b|"
    r"stablescan\.xyz|rpc\.stable\.xyz|\bdyorswap\b)",
    re.IGNORECASE,
)
_ARC_HINT_RE = re.compile(
    r"(?:\barc\s+(?:chain|network|testnet)\b|rpc\.testnet\.arc\.network|"
    r"testnet\.arcscan\.app)",
    re.IGNORECASE,
)
_EVM_CHAIN_HINTS: tuple[tuple[int, str, re.Pattern[str]], ...] = (
    (
        ROBINHOOD_CHAIN_ID,
        "robinhood",
        _ROBINHOOD_HINT_RE,
    ),
    (
        8453,
        "base",
        re.compile(
            r"(?:\bbase\s+(?:chain|network|mainnet)\b|\bon\s+base\b|basescan\.org|"
            r"base\.org|base\.app|\bclanker\b|\bvirtuals(?:\s+protocol)?\b|\bflaunch\b)",
            re.IGNORECASE,
        ),
    ),
    (
        STABLE_CHAIN_ID,
        "stable",
        _STABLE_HINT_RE,
    ),
    (
        ARC_TESTNET_CHAIN_ID,
        "arc-testnet",
        _ARC_HINT_RE,
    ),
    (1, "ethereum", re.compile(r"(?:\bethereum\b|\beth\s+(?:chain|mainnet)\b|etherscan\.io)", re.IGNORECASE)),
    (56, "bnb", re.compile(r"(?:\bbnb\s+chain\b|\bbsc\b|bscscan\.com|four\.meme)", re.IGNORECASE)),
    (42161, "arbitrum", re.compile(r"(?:\barbitrum\b|arbiscan\.io)", re.IGNORECASE)),
    (10, "optimism", re.compile(r"(?:\boptimism\b|\bop\s+mainnet\b|optimistic\.etherscan\.io)", re.IGNORECASE)),
    (137, "polygon", re.compile(r"(?:\bpolygon\b|polygonscan\.com)", re.IGNORECASE)),
    (43114, "avalanche", re.compile(r"(?:\bavalanche\b|\bavax\b|snowtrace\.io)", re.IGNORECASE)),
)


@dataclass(frozen=True)
class ChainAddressCandidate:
    address: str
    chain_namespace: str = "eip155"
    chain_id: int | None = None
    claimed_chain: str | None = None
    confidence: float = 0.35

    @property
    def chain_ref(self) -> str:
        return f"{self.chain_namespace}:{self.chain_id}" if self.chain_id is not None else "eip155:unknown"

    @property
    def canonical_key(self) -> str:
        return f"{self.chain_ref}:{self.address}"

    def to_dict(self) -> dict[str, object | None]:
        return {
            "address": self.address,
            "chain_namespace": self.chain_namespace,
            "chain_id": self.chain_id,
            "chain_ref": self.chain_ref,
            "canonical_key": self.canonical_key,
            "claimed_chain": self.claimed_chain,
            "resolution_status": "candidate",
            "address_kind": "unknown",
            "confidence": self.confidence,
        }


def extract_evm_address_candidates(text: str | None) -> list[ChainAddressCandidate]:
    """Extract EVM candidates without pretending their chain or role is known."""

    if not text:
        return []
    chain_hint = infer_evm_chain_hint(text)
    seen: set[str] = set()
    result: list[ChainAddressCandidate] = []
    for match in EVM_ADDRESS_RE.finditer(text):
        address = match.group(1).lower()
        if address in seen:
            continue
        seen.add(address)
        result.append(
            ChainAddressCandidate(
                address=address,
                chain_id=chain_hint[0] if chain_hint else None,
                claimed_chain=chain_hint[1] if chain_hint else None,
                confidence=chain_hint[2] if chain_hint else 0.35,
            )
        )
    return result


def infer_evm_chain_hint(text: str | None) -> tuple[int, str, float] | None:
    """Resolve one explicit EVM chain hint, returning no guess if ambiguous."""

    value = str(text or "")
    matches = [(chain_id, slug) for chain_id, slug, pattern in _EVM_CHAIN_HINTS if pattern.search(value)]
    if len(matches) != 1:
        return None
    chain_id, slug = matches[0]
    return chain_id, slug, 0.72


def normalize_evm_address(value: str) -> str:
    text = str(value or "").strip()
    if not re.fullmatch(r"0x[A-Fa-f0-9]{40}", text):
        raise ValueError("address must be 0x followed by exactly 40 hexadecimal characters")
    return text.lower()


__all__ = [
    "ChainAddressCandidate",
    "EVM_ADDRESS_RE",
    "ARC_TESTNET_CHAIN_ID",
    "ARC_TESTNET_CHAIN_REF",
    "ROBINHOOD_CHAIN_ID",
    "ROBINHOOD_CHAIN_REF",
    "STABLE_CHAIN_ID",
    "STABLE_CHAIN_REF",
    "extract_evm_address_candidates",
    "infer_evm_chain_hint",
    "normalize_evm_address",
]
