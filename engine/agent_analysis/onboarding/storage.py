import json
import os
import threading
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path

from agent_analysis import db_compat
from agent_analysis.onboarding.parse import RawMention

EXPECTED_TABLES = (
    "twitter_handle",
    "twitter_handle_source",
    "twitter_profile",
    "twitter_activity",
    "twitter_handle_classification",
    "onboarding_run",
)
_SCHEMA_INIT_LOCK = threading.Lock()
_SCHEMA_INIT_DONE: set[str] = set()

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS twitter_handle (
    handle TEXT PRIMARY KEY,
    display_handle TEXT,
    is_must_have INTEGER NOT NULL DEFAULT 0,
    is_non_twitter INTEGER NOT NULL DEFAULT 0,
    first_seen_at TEXT,
    last_seen_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_twitter_handle_lower_prefix
    ON twitter_handle(LOWER(handle) text_pattern_ops);

CREATE TABLE IF NOT EXISTS twitter_handle_source (
    id BIGSERIAL PRIMARY KEY,
    handle TEXT NOT NULL REFERENCES twitter_handle(handle),
    source_file TEXT NOT NULL,
    source_section TEXT,
    line_number INTEGER,
    raw_text TEXT,
    notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_handle_source_handle
    ON twitter_handle_source(handle);

CREATE TABLE IF NOT EXISTS twitter_profile (
    handle TEXT PRIMARY KEY REFERENCES twitter_handle(handle),
    fetched_at TEXT,
    user_id TEXT,
    username TEXT,
    name TEXT,
    bio TEXT,
    followers INTEGER,
    following INTEGER,
    statuses_count INTEGER,
    account_created_at TEXT,
    is_blue_verified INTEGER,
    verified_type TEXT,
    is_protected INTEGER,
    http_status INTEGER,
    raw_json TEXT
);

CREATE TABLE IF NOT EXISTS twitter_profile_snapshot (
    handle TEXT NOT NULL REFERENCES twitter_handle(handle),
    observed_at TIMESTAMPTZ NOT NULL,
    source TEXT NOT NULL,
    user_id TEXT,
    followers INTEGER,
    following INTEGER,
    statuses_count INTEGER,
    is_blue_verified BOOLEAN,
    verified_type TEXT,
    raw_profile JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (handle, observed_at, source)
);

CREATE TABLE IF NOT EXISTS twitter_account_quality (
    handle TEXT PRIMARY KEY REFERENCES twitter_handle(handle),
    as_of TIMESTAMPTZ NOT NULL,
    window_hours INTEGER NOT NULL DEFAULT 24,
    followers INTEGER,
    following INTEGER,
    follower_following_ratio DOUBLE PRECISION,
    tweet_count INTEGER NOT NULL DEFAULT 0,
    total_views BIGINT NOT NULL DEFAULT 0,
    total_engagement BIGINT NOT NULL DEFAULT 0,
    avg_views DOUBLE PRECISION,
    avg_engagement DOUBLE PRECISION,
    engagement_rate DOUBLE PRECISION,
    last_tweet_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS twitter_activity (
    handle TEXT PRIMARY KEY REFERENCES twitter_handle(handle),
    fetched_at TEXT,
    tweets_returned INTEGER,
    newest_tweet_at TEXT,
    oldest_tweet_at TEXT,
    raw_json TEXT
);

CREATE TABLE IF NOT EXISTS twitter_handle_classification (
    handle TEXT PRIMARY KEY REFERENCES twitter_handle(handle),
    label TEXT,
    activity_status TEXT,
    classified_at TEXT,
    reasoning TEXT
);

CREATE TABLE IF NOT EXISTS onboarding_run (
    id BIGSERIAL PRIMARY KEY,
    started_at TEXT,
    finished_at TEXT,
    step TEXT,
    input_files TEXT,
    handles_total INTEGER,
    handles_processed INTEGER,
    api_calls_made INTEGER,
    usd_spent_estimate REAL,
    errors_count INTEGER,
    notes TEXT
);
"""


def init_schema(db_path: Path | str) -> None:
    """Create all onboarding tables. Idempotent."""
    key = str(db_path)
    with _SCHEMA_INIT_LOCK:
        if key in _SCHEMA_INIT_DONE:
            return
        if db_compat.is_postgres_ref(db_path):
            # Postgres runtime schema is migration-owned. Every independently
            # deployed worker starts with an empty process-local sentinel, so
            # gating the readiness probe on `_SCHEMA_INIT_DONE` caused the
            # first live job in every process to execute the full DDL script.
            if _expected_tables_exist(db_path):
                _SCHEMA_INIT_DONE.add(key)
                return
            if os.getenv("APP_ENV", "").strip().casefold() == "production":
                raise RuntimeError("production onboarding schema migration is incomplete")
        conn = db_compat.connect(db_path)
        try:
            conn.executescript(SCHEMA_SQL)
            conn.commit()
            _SCHEMA_INIT_DONE.add(key)
        finally:
            conn.close()


def connect(db_path: Path | str, *, deadline_at: float | None = None):
    """Open an owned connection, optionally bounded by a caller's deadline."""
    if deadline_at is None:
        return db_compat.connect(db_path)
    return db_compat.connect(db_path, deadline_at=deadline_at)


def _expected_tables_exist(db_path: Path | str) -> bool:
    conn = db_compat.connect(db_path)
    try:
        for table in EXPECTED_TABLES:
            if not _table_exists(conn, table):
                return False
        return True
    finally:
        conn.close()


def _table_exists(conn, table: str) -> bool:
    return (
        conn.execute(
            """SELECT 1
               FROM information_schema.tables
               WHERE table_schema = current_schema()
                 AND table_name = ?""",
            (table,),
        ).fetchone()
        is not None
    )


@dataclass
class ProfileSnapshot:
    handle: str
    fetched_at: str
    user_id: str | None
    username: str | None
    name: str | None
    bio: str | None
    followers: int | None
    following: int | None
    statuses_count: int | None
    account_created_at: str | None
    is_blue_verified: bool | None
    verified_type: str | None
    is_protected: bool | None
    http_status: int
    raw_json: str


@dataclass
class ActivitySnapshot:
    handle: str
    fetched_at: str
    tweets_returned: int
    newest_tweet_at: str | None
    oldest_tweet_at: str | None
    raw_json: str


@dataclass
class Classification:
    handle: str
    label: str
    activity_status: str
    classified_at: str
    reasoning: str


@dataclass
class HandleForFetch:
    handle: str
    display_handle: str


def upsert_handle_with_sources(
    db_path: Path | str,
    mentions: Iterable[RawMention],
    *,
    now: str,
) -> None:
    """Insert handles (or update last_seen_at) and append source rows."""
    conn = connect(db_path)
    try:
        for m in mentions:
            existing = conn.execute("SELECT 1 FROM twitter_handle WHERE handle = ?", (m.handle,)).fetchone()
            if existing is None:
                conn.execute(
                    """INSERT INTO twitter_handle
                       (handle, display_handle, is_must_have, is_non_twitter,
                        first_seen_at, last_seen_at)
                       VALUES (?, ?, ?, ?, ?, ?)""",
                    (
                        m.handle,
                        m.display_handle,
                        1 if m.source_section == "MustHave" else 0,
                        1 if m.is_non_twitter else 0,
                        now,
                        now,
                    ),
                )
            else:
                conn.execute(
                    """UPDATE twitter_handle
                       SET display_handle = ?,
                           is_must_have = MAX(is_must_have, ?),
                           is_non_twitter = MAX(is_non_twitter, ?),
                           last_seen_at = ?
                       WHERE handle = ?""",
                    (
                        m.display_handle,
                        1 if m.source_section == "MustHave" else 0,
                        1 if m.is_non_twitter else 0,
                        now,
                        m.handle,
                    ),
                )
            conn.execute(
                """INSERT INTO twitter_handle_source
                   (handle, source_file, source_section, line_number, raw_text, notes)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (m.handle, m.source_file, m.source_section, m.line_number, m.raw_text, m.notes),
            )
        conn.commit()
    finally:
        conn.close()


def upsert_profile(db_path: Path | str, p: ProfileSnapshot) -> None:
    conn = connect(db_path)
    try:
        conn.execute(
            """INSERT INTO twitter_profile (
                handle, fetched_at, user_id, username, name, bio,
                followers, following, statuses_count, account_created_at,
                is_blue_verified, verified_type, is_protected,
                http_status, raw_json
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(handle) DO UPDATE SET
                fetched_at = excluded.fetched_at,
                user_id = excluded.user_id,
                username = excluded.username,
                name = excluded.name,
                bio = excluded.bio,
                followers = excluded.followers,
                following = excluded.following,
                statuses_count = excluded.statuses_count,
                account_created_at = excluded.account_created_at,
                is_blue_verified = excluded.is_blue_verified,
                verified_type = excluded.verified_type,
                is_protected = excluded.is_protected,
                http_status = excluded.http_status,
                raw_json = excluded.raw_json""",
            (
                p.handle,
                p.fetched_at,
                p.user_id,
                p.username,
                p.name,
                p.bio,
                p.followers,
                p.following,
                p.statuses_count,
                p.account_created_at,
                int(p.is_blue_verified) if p.is_blue_verified is not None else None,
                p.verified_type,
                int(p.is_protected) if p.is_protected is not None else None,
                p.http_status,
                p.raw_json,
            ),
        )
        conn.commit()
    finally:
        conn.close()


def upsert_activity(db_path: Path | str, a: ActivitySnapshot) -> None:
    conn = connect(db_path)
    try:
        conn.execute(
            """INSERT INTO twitter_activity (
                handle, fetched_at, tweets_returned, newest_tweet_at,
                oldest_tweet_at, raw_json
            ) VALUES (?,?,?,?,?,?)
            ON CONFLICT(handle) DO UPDATE SET
                fetched_at = excluded.fetched_at,
                tweets_returned = excluded.tweets_returned,
                newest_tweet_at = excluded.newest_tweet_at,
                oldest_tweet_at = excluded.oldest_tweet_at,
                raw_json = excluded.raw_json""",
            (a.handle, a.fetched_at, a.tweets_returned, a.newest_tweet_at, a.oldest_tweet_at, a.raw_json),
        )
        conn.commit()
    finally:
        conn.close()


def upsert_classification(db_path: Path | str, c: Classification) -> None:
    conn = connect(db_path)
    try:
        conn.execute(
            """INSERT INTO twitter_handle_classification
                (handle, label, activity_status, classified_at, reasoning)
                VALUES (?,?,?,?,?)
                ON CONFLICT(handle) DO UPDATE SET
                    label = excluded.label,
                    activity_status = excluded.activity_status,
                    classified_at = excluded.classified_at,
                    reasoning = excluded.reasoning""",
            (c.handle, c.label, c.activity_status, c.classified_at, c.reasoning),
        )
        conn.commit()
    finally:
        conn.close()


def list_handles_for_fetch(
    db_path: Path | str,
    *,
    refresh_hours: int,
    force: bool,
    only_must_have: bool = False,
    only_source: str | None = None,
    limit: int | None = None,
) -> list[HandleForFetch]:
    """Return handles eligible for fetch.

    Excludes is_non_twitter handles. Skips handles whose profile.fetched_at is
    within `refresh_hours` unless `force` is True. `only_source`, if given,
    restricts to handles that appear in `twitter_handle_source.source_file`
    (must-have handles are always included regardless of source).
    """
    cutoff = (datetime.now(UTC) - timedelta(hours=refresh_hours)).isoformat()
    conn = connect(db_path)
    try:
        sql = """SELECT h.handle, h.display_handle, p.fetched_at AS p_fetched
                 FROM twitter_handle h
                 LEFT JOIN twitter_profile p ON p.handle = h.handle
                 WHERE h.is_non_twitter = 0"""
        params: list = []
        if only_source:
            sql += """ AND (h.is_must_have = 1 OR h.handle IN (
                          SELECT DISTINCT handle FROM twitter_handle_source
                          WHERE source_file = ?))"""
            params.append(only_source)
        if only_must_have:
            sql += " AND h.is_must_have = 1"
        sql += " ORDER BY h.is_must_have DESC, h.handle"
        rows = conn.execute(sql, params).fetchall()
    finally:
        conn.close()

    out: list[HandleForFetch] = []
    for r in rows:
        if not force:
            if r["p_fetched"] is not None and r["p_fetched"] >= cutoff:
                continue
        out.append(HandleForFetch(handle=r["handle"], display_handle=r["display_handle"]))
        if limit is not None and len(out) >= limit:
            break
    return out


def insert_run(
    db_path: Path | str,
    *,
    step: str,
    started_at: str,
    finished_at: str,
    input_files: list[str],
    handles_total: int,
    handles_processed: int,
    api_calls_made: int,
    usd_spent_estimate: float,
    errors_count: int,
    notes: str,
) -> int:
    conn = connect(db_path)
    try:
        cur = conn.execute(
            """INSERT INTO onboarding_run
               (started_at, finished_at, step, input_files,
                handles_total, handles_processed, api_calls_made,
                usd_spent_estimate, errors_count, notes)
               VALUES (?,?,?,?,?,?,?,?,?,?)
               RETURNING id""",
            (
                started_at,
                finished_at,
                step,
                json.dumps(input_files),
                handles_total,
                handles_processed,
                api_calls_made,
                usd_spent_estimate,
                errors_count,
                notes,
            ),
        )
        row = cur.fetchone()
        conn.commit()
        return int(row["id"]) if row is not None else 0
    finally:
        conn.close()
