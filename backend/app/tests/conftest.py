"""Pytest fixtures and bootstrap.

`app.db.session` loads settings at import time. Set minimal env before any test module
imports application code so collection succeeds without a local `.env`.
"""
from __future__ import annotations

import os

os.environ.setdefault("ENV", "development")
os.environ.setdefault("SECRET_KEY", "pytest-secret-key-not-for-production")
os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://ai_coo:ai_coo@localhost:5432/ai_coo")
os.environ.setdefault("REDIS_URL", "redis://localhost:6379/1")

from decimal import Decimal

import pytest
import pytest_asyncio
from cryptography.fernet import Fernet


@pytest.fixture
def production_env(monkeypatch):
    """A valid production configuration; anything weaker refuses to start."""
    monkeypatch.setenv("ENV", "production")
    monkeypatch.setenv("SECRET_KEY", "pytest-production-secret-key-0123456789")
    monkeypatch.setenv("MINIO_ACCESS_KEY", "pytest-app")
    monkeypatch.setenv("MINIO_SECRET_KEY", "pytest-storage-secret")
    monkeypatch.setenv("PII_ENCRYPTION_KEYS", "primary:" + Fernet.generate_key().decode())
    monkeypatch.setenv("EXPOSE_INVITE_TOKEN_IN_RESPONSE", "false")


@pytest_asyncio.fixture
async def db():
    """A real Postgres session. Everything a test writes is rolled back.

    Set TEST_DATABASE_URL to a migrated database. It is never guessed, so tests cannot touch a real one.
    """
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        pytest.skip("TEST_DATABASE_URL is not set")
    from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

    engine = create_async_engine(url)
    try:
        async with engine.connect() as connection:
            outer = await connection.begin()
            async with AsyncSession(
                connection, expire_on_commit=False, join_transaction_mode="create_savepoint"
            ) as session:
                yield session
            await outer.rollback()
    finally:
        await engine.dispose()


@pytest.fixture
def sample_monthly_aggregates():
    class M:
        def __init__(self, rev, exp):
            self.revenue_total = Decimal(rev)
            self.expense_total = Decimal(exp)

    return [M("1000", "1400"), M("1200", "1800"), M("900", "1500")]


@pytest.fixture
def sample_metrics():
    return {
        "kpis": {"revenue": "1200", "expenses": "900", "net_profit": "300", "revenue_mtd": "1200", "expenses_mtd": "900"},
        "alerts": [{"title": "Runway low", "severity": "HIGH"}],
    }
