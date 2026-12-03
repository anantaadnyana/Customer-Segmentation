"""SQLAlchemy engine/session wrapper for the optional PostgreSQL path."""

from __future__ import annotations

from contextlib import contextmanager
from typing import Iterator

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

try:
    from ..config import (
        DATABASE_CONNECT_TIMEOUT,
        DATABASE_POOL_MAX,
        DATABASE_POOL_MIN,
        DATABASE_URL,
    )
except ImportError:  # Allows running `uvicorn main:app` from backend/.
    from config import (  # type: ignore[no-redef]
        DATABASE_CONNECT_TIMEOUT,
        DATABASE_POOL_MAX,
        DATABASE_POOL_MIN,
        DATABASE_URL,
    )


class DatabaseUnavailable(RuntimeError):
    """Raised when a configured database cannot be used."""


def sqlalchemy_url(raw_url: str) -> str:
    """Force SQLAlchemy to use the psycopg 3 driver for postgres URLs."""
    url = raw_url.strip()
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    return url


class Database:
    """Own the process-wide SQLAlchemy engine and session factory.

    A missing ``DATABASE_URL`` is intentionally valid: the API then keeps
    reading the local clustered CSV.  The engine is only created when a URL is
    configured, and failures are surfaced to endpoints as 503 responses.
    """

    def __init__(
        self,
        conninfo: str,
        *,
        pool_min: int = 1,
        pool_max: int = 5,
        connect_timeout: int = 10,
    ) -> None:
        self._conninfo = conninfo.strip()
        self._pool_min = int(pool_min)
        self._pool_max = int(pool_max)
        self._connect_timeout = int(connect_timeout)
        self._engine: Engine | None = None
        self._session_factory: sessionmaker[Session] | None = None
        self._last_error: str | None = None

    @classmethod
    def from_settings(cls) -> "Database":
        return cls(
            DATABASE_URL,
            pool_min=DATABASE_POOL_MIN,
            pool_max=DATABASE_POOL_MAX,
            connect_timeout=DATABASE_CONNECT_TIMEOUT,
        )

    @property
    def is_configured(self) -> bool:
        return bool(self._conninfo)

    @property
    def is_available(self) -> bool:
        return self._engine is not None and self._session_factory is not None

    @property
    def last_error(self) -> str | None:
        return self._last_error

    def open(self) -> None:
        """Create and verify the engine.  No-op when DATABASE_URL is empty."""
        if not self.is_configured or self._engine is not None:
            return

        pool_size = max(1, self._pool_min)
        max_overflow = max(0, self._pool_max - pool_size)

        engine = create_engine(
            sqlalchemy_url(self._conninfo),
            pool_pre_ping=True,
            pool_recycle=300,
            pool_size=pool_size,
            max_overflow=max_overflow,
            connect_args={
                # Required for Supabase's transaction pooler (port 6543).
                # Harmless on direct/session-pooler connections.
                "prepare_threshold": None,
                "connect_timeout": self._connect_timeout,
            },
        )

        try:
            with engine.connect() as conn:
                conn.execute(text("select 1"))
        except Exception as exc:  # pragma: no cover - depends on external DB
            engine.dispose()
            self._last_error = str(exc)
            raise DatabaseUnavailable(
                f"Could not connect to PostgreSQL: {exc}"
            ) from exc

        self._engine = engine
        self._session_factory = sessionmaker(
            bind=engine,
            autoflush=False,
            expire_on_commit=False,
        )
        self._last_error = None

    def close(self) -> None:
        engine = self._engine
        self._engine = None
        self._session_factory = None
        if engine is not None:
            engine.dispose()

    @contextmanager
    def session(self) -> Iterator[Session]:
        factory = self._session_factory
        if factory is None:
            raise DatabaseUnavailable(
                self._last_error or "PostgreSQL is configured but unavailable"
            )

        with factory() as session:
            try:
                yield session
            except Exception:
                session.rollback()
                raise
            else:
                session.commit()
