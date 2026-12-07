from __future__ import annotations

import logging
import os
import re
import threading
import time
from collections.abc import Iterable
from contextlib import contextmanager
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

from agent_analysis.config import Settings

try:
    import psycopg
except ImportError:  # pragma: no cover - dependency bootstrap failure
    psycopg = None

try:
    from psycopg_pool import ConnectionPool
except ImportError:  # pragma: no cover - dependency bootstrap failure
    ConnectionPool = None


POSTGRES_PREFIXES = ("postgres://", "postgresql://")
SCHEMA_BOOTSTRAP_ADVISORY_LOCK_KEY = 0x4147454E_5453434D  # "AGENTSCM"
SCHEMA_BOOTSTRAP_LOCK_TIMEOUT_SECONDS = 300.0
SCHEMA_BOOTSTRAP_LOCK_RETRY_SECONDS = 10.0
_POOL_LOCK = threading.Lock()
_POOLS: dict[tuple[str, str, int, int, float], Any] = {}
_POOL_WAIT_LOCK = threading.Lock()
_POOL_WAIT_SAMPLES_MS: list[float] = []
_POOL_ACQUIRE_TIMEOUTS = 0
_OPTIONAL_SESSION_WARNING_LOCK = threading.Lock()
_OPTIONAL_SESSION_WARNED: set[str] = set()
_LOGGER = logging.getLogger(__name__)


@dataclass(frozen=True)
class PoolConfiguration:
    service_role: str
    min_size: int
    max_size: int
    acquire_timeout_seconds: float
    global_connection_budget: int

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


class BootstrapLockTimeout(RuntimeError):
    """Raised when another process holds the schema bootstrap advisory lock too long."""


class HybridRow(dict):
    """Row object compatible with mapping and positional access."""

    def __init__(self, columns: list[str], values: tuple[Any, ...]) -> None:
        super().__init__(zip(columns, values, strict=False))
        self._values = values

    def __getitem__(self, key):
        if isinstance(key, int):
            return self._values[key]
        return super().__getitem__(key)


class PgCursor:
    def __init__(self, cursor) -> None:
        self._cursor = cursor
        self.rowcount: int = -1

    def execute(self, sql: str, params: Iterable[Any] | None = None):
        prepared = _prepare_sql(sql)
        self._cursor.execute(prepared, tuple(params or ()))
        self.rowcount = self._cursor.rowcount
        return self

    def executemany(self, sql: str, seq_of_params: Iterable[Iterable[Any]]):
        prepared = _prepare_sql(sql)
        self._cursor.executemany(prepared, [tuple(params) for params in seq_of_params])
        self.rowcount = self._cursor.rowcount
        return self

    def fetchone(self):
        row = self._cursor.fetchone()
        return self._wrap_row(row) if row is not None else None

    def fetchall(self):
        return [self._wrap_row(row) for row in self._cursor.fetchall()]

    def _wrap_row(self, row):
        columns = [item.name for item in self._cursor.description or []]
        return HybridRow(columns, tuple(row))


class PgConnection:
    def __init__(self, database_url: str, *, pooled: bool = True, deadline_at: float | None = None) -> None:
        if psycopg is None:
            raise RuntimeError("psycopg is not installed; install project dependencies first")
        self._deadline_at = deadline_at
        self._pool = _pool_for(database_url) if pooled else None
        if self._pool is not None:
            started = time.perf_counter()
            try:
                timeout = _pool_configuration().acquire_timeout_seconds
                if deadline_at is not None:
                    timeout = min(timeout, self._deadline_remaining())
                self._conn = self._pool.getconn(timeout=timeout)
            except Exception:
                _record_pool_wait(started, timed_out=True)
                raise
            _record_pool_wait(started, timed_out=False)
        else:
            if deadline_at is not None:
                # Do not bypass the bounded, existing pool with a blocking connect.
                raise RuntimeError("deadline-bound database access requires the existing connection pool")
            self._conn = psycopg.connect(database_url)
            _configure_postgres_connection(self._conn)
        self._closed = False
        self._schema_lock_held = False

    def _deadline_remaining(self) -> float:
        remaining = self._deadline_at - time.perf_counter()
        if remaining <= 0:
            raise TimeoutError("database_operation_deadline_exceeded")
        return remaining

    def _apply_statement_deadline(self) -> None:
        if getattr(self, "_deadline_at", None) is None:
            return
        remaining_ms = max(1, int(self._deadline_remaining() * 1000))
        # SET LOCAL expires with this transaction, never leaking into the pool.
        # Preserve a stricter statement timeout chosen by an existing owner.
        self._conn.execute(
            """SELECT set_config('statement_timeout',
                 CASE WHEN current_setting('statement_timeout')::interval = interval '0'
                   THEN %s
                   ELSE least(%s, extract(epoch FROM current_setting('statement_timeout')::interval)*1000)::text
                 END, true)""",
            (str(remaining_ms), remaining_ms),
        )

    def execute(self, sql: str, params: Iterable[Any] | None = None) -> PgCursor:
        self._apply_statement_deadline()
        if _is_schema_ddl(sql):
            self._ensure_schema_bootstrap_lock()
        return PgCursor(self._conn.cursor()).execute(sql, params)

    def executemany(self, sql: str, seq_of_params: Iterable[Iterable[Any]]) -> PgCursor:
        if _is_schema_ddl(sql):
            self._ensure_schema_bootstrap_lock()
        return PgCursor(self._conn.cursor()).executemany(sql, seq_of_params)

    def executescript(self, script: str) -> None:
        statements = _split_sql_script(script)
        if any(_is_schema_ddl(statement) for statement in statements):
            self._ensure_schema_bootstrap_lock()
        if not statements:
            return
        # Schema bootstrap runs against remote Postgres in staging and
        # production. Sending every statement as a separate extended-query
        # round trip makes a fresh database take minutes and increases the
        # chance of proxy timeouts. Psycopg's simple-query protocol accepts a
        # multi-statement script when ``prepare=False``; keep the existing
        # parser/normalizer, then execute the normalized batch atomically.
        prepared_statements = [_prepare_sql(statement) for statement in statements]
        # Bound each simple-query payload. One giant schema string can be held
        # open long enough for a public TCP proxy to reset the TLS record; a
        # small number of batches keeps round trips low without creating a
        # multi-minute single network write.
        batch_size = 20
        for offset in range(0, len(prepared_statements), batch_size):
            prepared_script = ";\n".join(prepared_statements[offset : offset + batch_size])
            self._conn.execute(prepared_script, prepare=False)

    def cursor(self) -> PgCursor:
        return PgCursor(self._conn.cursor())

    def commit(self) -> None:
        try:
            self._apply_statement_deadline()
            self._conn.commit()
        except Exception:
            self._safe_rollback()
            self._release_schema_bootstrap_lock()
            raise
        self._release_schema_bootstrap_lock()

    def rollback(self) -> None:
        self._safe_rollback()
        self._release_schema_bootstrap_lock()

    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        if self._pool is None:
            self._safe_rollback()
            self._release_schema_bootstrap_lock()
            self._conn.close()
            return
        try:
            if not self._conn.closed:
                self._safe_rollback()
                self._release_schema_bootstrap_lock()
        finally:
            self._pool.putconn(self._conn)

    def _ensure_schema_bootstrap_lock(self) -> None:
        if self._schema_lock_held:
            return
        _try_acquire_schema_bootstrap_lock(self._conn)
        self._schema_lock_held = True

    def _release_schema_bootstrap_lock(self) -> None:
        if not self._schema_lock_held:
            return
        _release_schema_bootstrap_lock(self._conn)
        self._schema_lock_held = False

    def _safe_rollback(self) -> None:
        if self._conn.closed:
            return
        try:
            self._conn.rollback()
        except Exception:
            pass

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        if exc_type is not None:
            self.rollback()
        self.close()


@contextmanager
def schema_bootstrap_lock(
    conn: Any,
    *,
    timeout_seconds: float = SCHEMA_BOOTSTRAP_LOCK_TIMEOUT_SECONDS,
    retry_seconds: float = SCHEMA_BOOTSTRAP_LOCK_RETRY_SECONDS,
):
    """Hold the global schema bootstrap advisory lock on one Postgres session."""
    raw_conn = conn._conn if isinstance(conn, PgConnection) else conn
    _try_acquire_schema_bootstrap_lock(
        raw_conn,
        timeout_seconds=timeout_seconds,
        retry_seconds=retry_seconds,
    )
    try:
        yield conn
    except Exception:
        _safe_rollback(raw_conn)
        raise
    finally:
        _release_schema_bootstrap_lock(raw_conn)


def is_postgres_ref(db_ref: Path | str) -> bool:
    return str(db_ref).startswith(POSTGRES_PREFIXES)


def database_kind(db_ref: Path | str) -> str:
    return "postgres" if is_postgres_ref(db_ref) else "invalid"


def assert_runtime_database_allowed(settings: Settings) -> None:
    if is_postgres_ref(settings.agent_analysis_db_url):
        return
    raise RuntimeError("AGENT_ANALYSIS_DB_URL must point at the agent-owned Postgres database.")


def connect(db_ref: Path | str, *, deadline_at: float | None = None):
    if is_postgres_ref(db_ref):
        return PgConnection(str(db_ref), deadline_at=deadline_at)
    raise RuntimeError(
        "AGENT_ANALYSIS_DB_URL must be a postgres:// or postgresql:// URL "
        "pointing at the agent-owned Postgres database."
    )


def close_all_pools() -> None:
    with _POOL_LOCK:
        pools = list(_POOLS.values())
        _POOLS.clear()
    for pool in pools:
        pool.close()


def _pool_for(database_url: str):
    if ConnectionPool is None:
        return None
    config = _pool_configuration()
    key = (
        database_url,
        config.service_role,
        config.min_size,
        config.max_size,
        config.acquire_timeout_seconds,
    )
    with _POOL_LOCK:
        pool = _POOLS.get(key)
        if pool is None:
            pool = ConnectionPool(
                conninfo=database_url,
                min_size=config.min_size,
                max_size=config.max_size,
                timeout=config.acquire_timeout_seconds,
                configure=_configure_postgres_connection,
                open=True,
            )
            _POOLS[key] = pool
        return pool


def _configure_postgres_connection(conn: Any) -> None:
    """Keep database clocks canonical regardless of the host locale.

    PostgreSQL renders ``TIMESTAMPTZ`` in the session timezone. Production and
    replay contracts serialize clocks as UTC, so every owned connection must
    establish that session invariant instead of inheriting the database host's
    locale. The explicit commit also leaves psycopg-pool configuration in the
    required idle transaction state.
    """

    role = str(os.environ.get("SERVICE_ROLE") or "default").strip().casefold() or "default"
    safe_role = re.sub(r"[^a-z0-9._-]+", "-", role).strip("-") or "default"
    application_name = f"walpha:{safe_role}"[:63]
    conn.execute("SET TIME ZONE 'UTC'")
    conn.execute("SELECT set_config('application_name', %s, false)", (application_name,))
    _set_optional_session_parameter(conn, "compute_query_id", "on")
    conn.commit()


def _warn_optional_session_parameter(name: str) -> None:
    with _OPTIONAL_SESSION_WARNING_LOCK:
        if name in _OPTIONAL_SESSION_WARNED:
            return
        _OPTIONAL_SESSION_WARNED.add(name)
    _LOGGER.warning(
        "Optional PostgreSQL session parameter %s left unchanged: role lacks SET privilege; session remains usable",
        name,
    )


def _set_optional_session_parameter(conn: Any, name: str, value: str) -> None:
    """Keep diagnostics optional without leaving the connection in failed state."""
    allowed = conn.execute("SELECT has_parameter_privilege(current_user, %s, 'SET')", (name,)).fetchone()[0]
    if not allowed:
        _warn_optional_session_parameter(name)
        return
    try:
        # UTC/application_name already opened a transaction. Roll back only this
        # savepoint if SET is revoked between the privilege check and the write.
        with conn.transaction():
            conn.execute("SELECT set_config(%s, %s, false)", (name, value))
    except psycopg.errors.InsufficientPrivilege:
        _warn_optional_session_parameter(name)


_ROLE_DEFAULT_MAX = {
    "api": 3,
    "public-read-api": 2,
    "analysis-worker": 6,
    "twitterapi-webhook-normalizer-worker": 8,
    "external-enrichment-worker": 2,
    "call-checkpoint-worker": 2,
    "brain-reducer-retry-worker": 2,
    "brain-correction-worker": 2,
    "brain-maintenance-worker": 2,
    "brain-state-publisher-worker": 2,
    # Three assessment slots can each retain a database lease while waiting on
    # MiniMax. Keep one additional connection available for deterministic
    # attention/progression work and the resident heartbeat.
    "cognitive-shadow-worker": 4,
    "walpha-runtime-worker": 5,
    "walpha-reward-source-worker": 2,
    "walpha-contribution-agent": 2,
    "walpha-treasury-agent": 2,
    "agent-schema-migrate": 2,
}


def _pool_configuration(env: dict[str, str] | None = None) -> PoolConfiguration:
    values = env if env is not None else os.environ
    role = str(values.get("SERVICE_ROLE") or "default").strip().casefold() or "default"
    role_env = re.sub(r"[^A-Z0-9]+", "_", role.upper()).strip("_")
    default_max = _ROLE_DEFAULT_MAX.get(role, 3)
    min_size = _positive_int(
        values.get(f"AGENT_DB_POOL_MIN_{role_env}") or values.get("AGENT_DB_POOL_MIN"),
        default=1,
    )
    max_size = _positive_int(
        values.get(f"AGENT_DB_POOL_MAX_{role_env}") or values.get("AGENT_DB_POOL_MAX"),
        default=default_max,
    )
    timeout_seconds = _positive_float(
        values.get(f"AGENT_DB_POOL_TIMEOUT_SECONDS_{role_env}") or values.get("AGENT_DB_POOL_TIMEOUT_SECONDS"),
        default=10.0,
    )
    global_budget = _positive_int(
        values.get("AGENT_DB_GLOBAL_CONNECTION_BUDGET"),
        default=80,
    )
    if min_size > max_size:
        raise RuntimeError("AGENT_DB_POOL_MIN cannot exceed AGENT_DB_POOL_MAX")
    if max_size > global_budget:
        raise RuntimeError("service-role pool exceeds AGENT_DB_GLOBAL_CONNECTION_BUDGET")
    return PoolConfiguration(
        service_role=role,
        min_size=min_size,
        max_size=max_size,
        acquire_timeout_seconds=timeout_seconds,
        global_connection_budget=global_budget,
    )


def pool_runtime_status() -> dict[str, Any]:
    """Return sanitized pool budget/wait telemetry for readiness gates."""

    with _POOL_WAIT_LOCK:
        samples = list(_POOL_WAIT_SAMPLES_MS)
        timeouts = int(_POOL_ACQUIRE_TIMEOUTS)
    samples.sort()
    p95 = samples[min(len(samples) - 1, int(len(samples) * 0.95))] if samples else 0.0
    with _POOL_LOCK:
        pools = list(_POOLS.values())
    pool_stats: list[dict[str, Any]] = []
    for pool in pools:
        try:
            stats = dict(pool.get_stats())
        except Exception:
            stats = {}
        pool_stats.append(
            {
                key: value
                for key, value in stats.items()
                if key
                in {
                    "pool_min",
                    "pool_max",
                    "pool_size",
                    "pool_available",
                    "requests_waiting",
                    "requests_num",
                    "requests_errors",
                    "requests_wait_ms",
                }
            }
        )
    return {
        "configuration": _pool_configuration().to_dict(),
        "pool_count": len(pools),
        "acquire_samples": len(samples),
        "acquire_wait_p95_ms": round(float(p95), 3),
        "acquire_timeouts": timeouts,
        "pools": pool_stats,
    }


def validate_declared_connection_budget(
    role_replicas: dict[str, int],
    *,
    env: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Validate a deployment replica plan against one explicit global budget."""

    values = dict(env or os.environ)
    global_budget = _positive_int(
        values.get("AGENT_DB_GLOBAL_CONNECTION_BUDGET"),
        default=80,
    )
    reserved = _positive_int(
        values.get("AGENT_DB_RESERVED_CONNECTIONS"),
        default=10,
        allow_zero=True,
    )
    allocations: dict[str, int] = {}
    for role, replicas in role_replicas.items():
        role_values = {**values, "SERVICE_ROLE": role}
        config = _pool_configuration(role_values)
        allocations[role] = max(0, int(replicas)) * config.max_size
    declared = sum(allocations.values())
    available = max(0, global_budget - reserved)
    return {
        "ok": declared <= available,
        "global_budget": global_budget,
        "reserved": reserved,
        "available": available,
        "declared": declared,
        "allocations": allocations,
    }


def _record_pool_wait(started: float, *, timed_out: bool) -> None:
    global _POOL_ACQUIRE_TIMEOUTS
    elapsed_ms = max(0.0, (time.perf_counter() - started) * 1000)
    with _POOL_WAIT_LOCK:
        _POOL_WAIT_SAMPLES_MS.append(elapsed_ms)
        if len(_POOL_WAIT_SAMPLES_MS) > 2_000:
            del _POOL_WAIT_SAMPLES_MS[:1_000]
        if timed_out:
            _POOL_ACQUIRE_TIMEOUTS += 1


def _positive_int(value: Any, *, default: int, allow_zero: bool = False) -> int:
    try:
        parsed = int(value) if value not in {None, ""} else int(default)
    except (TypeError, ValueError) as exc:
        raise RuntimeError("database pool integer setting is invalid") from exc
    floor = 0 if allow_zero else 1
    if parsed < floor:
        raise RuntimeError("database pool integer setting is below its minimum")
    return parsed


def _positive_float(value: Any, *, default: float) -> float:
    try:
        parsed = float(value) if value not in {None, ""} else float(default)
    except (TypeError, ValueError) as exc:
        raise RuntimeError("database pool timeout setting is invalid") from exc
    if parsed <= 0:
        raise RuntimeError("database pool timeout must be positive")
    return parsed


def _try_acquire_schema_bootstrap_lock(
    conn: Any,
    *,
    timeout_seconds: float = SCHEMA_BOOTSTRAP_LOCK_TIMEOUT_SECONDS,
    retry_seconds: float = SCHEMA_BOOTSTRAP_LOCK_RETRY_SECONDS,
) -> None:
    deadline = time.monotonic() + timeout_seconds
    while True:
        row = conn.execute(
            "SELECT pg_try_advisory_lock(%s)",
            (SCHEMA_BOOTSTRAP_ADVISORY_LOCK_KEY,),
        ).fetchone()
        if row and bool(row[0]):
            return
        if time.monotonic() >= deadline:
            raise BootstrapLockTimeout(
                f"schema bootstrap advisory lock was held for more than {timeout_seconds:g}s by another process"
            )
        time.sleep(retry_seconds)


def _release_schema_bootstrap_lock(conn: Any) -> None:
    try:
        conn.execute(
            "SELECT pg_advisory_unlock(%s)",
            (SCHEMA_BOOTSTRAP_ADVISORY_LOCK_KEY,),
        ).fetchone()
    except Exception:
        _safe_rollback(conn)
        conn.execute(
            "SELECT pg_advisory_unlock(%s)",
            (SCHEMA_BOOTSTRAP_ADVISORY_LOCK_KEY,),
        ).fetchone()


def _safe_rollback(conn: Any) -> None:
    try:
        conn.rollback()
    except Exception:
        pass


def _is_schema_ddl(sql: str) -> bool:
    normalized = _strip_leading_sql_comments(sql).lstrip().lower()
    return normalized.startswith(
        (
            "alter table",
            "alter index",
            "create extension",
            "create index",
            "create schema",
            "create table",
            "create unique index",
            "drop view",
            "do $$",
        )
    )


def _strip_leading_sql_comments(sql: str) -> str:
    remaining = sql.lstrip()
    while remaining.startswith("--"):
        newline = remaining.find("\n")
        if newline == -1:
            return ""
        remaining = remaining[newline + 1 :].lstrip()
    return remaining


def _split_sql_script(script: str) -> list[str]:
    statements: list[str] = []
    current: list[str] = []
    in_single = False
    in_double = False
    in_line_comment = False
    i = 0
    while i < len(script):
        char = script[i]
        next_char = script[i + 1] if i + 1 < len(script) else ""

        if in_line_comment:
            current.append(char)
            if char == "\n":
                in_line_comment = False
            i += 1
            continue

        if char == "-" and next_char == "-" and not in_single and not in_double:
            current.append(char)
            current.append(next_char)
            in_line_comment = True
            i += 2
            continue

        if char == "'" and not in_double:
            in_single = not in_single
        elif char == '"' and not in_single:
            in_double = not in_double

        if char == ";" and not in_single and not in_double:
            statement = "".join(current).strip()
            if statement:
                statements.append(statement)
            current = []
        else:
            current.append(char)
        i += 1

    statement = "".join(current).strip()
    if statement:
        statements.append(statement)
    return statements


def _prepare_sql(sql: str) -> str:
    stripped = sql.strip()
    _reject_legacy_sql(stripped)
    prepared = _replace_qmark_placeholders(stripped)
    prepared = prepared.replace("MAX(is_must_have, %s)", "GREATEST(is_must_have, %s)")
    prepared = prepared.replace("MAX(is_non_twitter, %s)", "GREATEST(is_non_twitter, %s)")
    return prepared


def _reject_legacy_sql(sql: str) -> None:
    legacy_catalog = "sqli" + "te_master"
    legacy_pragma = "PRA" + "GMA"
    legacy_autoinc = "AUTOIN" + "CREMENT"
    forbidden = (
        rf"\b{legacy_pragma}\b",
        rf"\b{legacy_catalog}\b",
        rf"\b{legacy_autoinc}\b",
        r"\bINSERT\s+OR\s+IGNORE\b",
        r"\bINSERT\s+OR\s+REPLACE\b",
    )
    for pattern in forbidden:
        if re.search(pattern, sql, re.I):
            raise RuntimeError(f"Postgres-only runtime rejected legacy SQL fragment: {pattern}")


def _replace_qmark_placeholders(sql: str) -> str:
    out: list[str] = []
    in_single = False
    in_double = False
    for char in sql:
        if char == "'" and not in_double:
            in_single = not in_single
        elif char == '"' and not in_single:
            in_double = not in_double
        if char == "?" and not in_single and not in_double:
            out.append("%s")
        else:
            out.append(char)
    return "".join(out)
