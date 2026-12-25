"""Async SQLAlchemy engine va session"""

import os

from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import DeclarativeBase

from backend.config import settings

# Server-side cap per SQL statement. A runaway query is cancelled instead of holding a
# pool connection for minutes (uvicorn keeps running a request after the client gives up).
# Startup create_all/migrations/seed take well under a second per statement.
# DB_STATEMENT_TIMEOUT_MS=0 disables it.
_STATEMENT_TIMEOUT_MS = os.getenv("DB_STATEMENT_TIMEOUT_MS", "15000")

engine = create_async_engine(
    settings.DATABASE_URL,
    echo=(settings.APP_ENV == "development"),
    # One uvicorn worker: up to 15 connections (prod Postgres max_connections=40).
    # Fail fast (10 s) instead of queueing requests for 30 s when the pool is busy.
    pool_size=10,
    max_overflow=5,
    pool_timeout=10,
    pool_pre_ping=True,
    connect_args={"server_settings": {
        "statement_timeout": _STATEMENT_TIMEOUT_MS,
        # asyncpg caches prepared statements; after 5 runs Postgres may switch to a
        # generic plan that ignores the actual filter values. For skewed filters
        # (rare subject + one school) that plan walked the whole created_at index:
        # topic-errors-all went from ~30 ms to ~1.1 s. Custom plans cost <1 ms to plan.
        "plan_cache_mode": "force_custom_plan",
    }},
)
async_session = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


async def get_db():
    """FastAPI dependency — database session"""
    async with async_session() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()
