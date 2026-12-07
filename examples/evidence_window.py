"""Run a synthetic evidence-selection example with Python 3.11+."""

from dataclasses import dataclass
from datetime import datetime
import json


@dataclass(frozen=True)
class Observation:
    id: str
    origin: str
    kind: str
    occurred_at: datetime
    learned_at: datetime


def clock(value: str) -> datetime:
    return datetime.fromisoformat(f"2026-01-15T{value}:00+00:00")


def evidence_at(observations: list[Observation], cutoff: datetime) -> dict:
    eligible = [row for row in observations if max(row.occurred_at, row.learned_at) <= cutoff]
    posts = [row for row in eligible if row.kind == "social"]
    return {
        "as_of": cutoff.isoformat(),
        "available": [row.id for row in eligible],
        "social_observations": len(posts),
        "distinct_origins": len({row.origin for row in posts}),
        "market_observations": [row.id for row in eligible if row.kind == "market"],
    }


if __name__ == "__main__":
    examples = [
        Observation("post", "author-a", "social", clock("09:05"), clock("09:06")),
        Observation("quote", "author-a", "social", clock("09:09"), clock("09:10")),
        Observation("verification", "author-b", "social", clock("09:15"), clock("09:16")),
        Observation("market-snapshot", "market", "market", clock("09:25"), clock("09:38")),
    ]
    print(json.dumps([evidence_at(examples, clock(value)) for value in ("09:12", "09:30", "09:40")], indent=2))
