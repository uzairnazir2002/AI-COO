import uuid
from datetime import date
from types import SimpleNamespace

import pytest
from cryptography.fernet import Fernet
from fastapi import HTTPException
from pydantic import ValidationError

from app.core import rate_limit, secret_crypto
from app.core.config import Settings, get_settings
from app.domain.schemas.workforce_intelligence import (
    WorkforceAttendanceSummaryOut,
    WorkforceLaborCostPeriodOut,
    WorkforceLeaveSummaryOut,
    WorkforcePayrollSummaryOut,
    WorkforceReportsSummaryOut,
)
from app.domain.services.ai_chat_service import AIChatService
from app.domain.services.errors import NotFoundError
from app.domain.services.payment_integration_service import PaymentIntegrationService

SAFE = {
    "ENV": "production",
    "SECRET_KEY": "k" * 40,
    "DATABASE_URL": "postgresql+asyncpg://u:p@db/app",
    "REDIS_URL": "redis://cache:6379/0",
    "MINIO_ACCESS_KEY": "app",
    "MINIO_SECRET_KEY": "a-long-random-value",
    "PII_ENCRYPTION_KEYS": "primary:" + Fernet.generate_key().decode(),
    "EXPOSE_INVITE_TOKEN_IN_RESPONSE": False,
}


def _settings(**overrides) -> Settings:
    return Settings(_env_file=None, **{**SAFE, **overrides})


def test_safe_production_settings_start():
    assert _settings().is_local is False


@pytest.mark.parametrize(
    ("override", "message"),
    [
        ({"SECRET_KEY": "change-me"}, "SECRET_KEY"),
        ({"MINIO_SECRET_KEY": "minioadmin"}, "MINIO"),
        ({"PII_ENCRYPTION_KEYS": ""}, "PII_ENCRYPTION_KEYS"),
        ({"AUTH_COOKIE_MODE": True, "COOKIE_SECURE": False}, "COOKIE_SECURE"),
        ({"EXPOSE_INVITE_TOKEN_IN_RESPONSE": True}, "EXPOSE_INVITE"),
        ({"STRIPE_SECRET_KEY": "x", "STRIPE_WEBHOOK_SECRET": ""}, "STRIPE_WEBHOOK_SECRET"),
    ],
)
def test_unsafe_settings_refuse_to_start_unless_local(override, message):
    for env in ("production", "staging"):
        with pytest.raises(ValidationError, match=message):
            _settings(**override, ENV=env)
    assert _settings(**override, ENV="development").is_local


def test_missing_env_is_treated_as_production(monkeypatch):
    monkeypatch.delenv("ENV", raising=False)
    values = {k: v for k, v in SAFE.items() if k != "ENV"}
    assert Settings(_env_file=None, **values).is_local is False


def test_secret_encryption_round_trip_and_key_rotation(monkeypatch):
    settings = SimpleNamespace(secret_key="app", pii_encryption_keys="", pii_encryption_active_key_id="new")
    monkeypatch.setattr(secret_crypto, "get_settings", lambda: settings)
    monkeypatch.setattr("app.core.pii_crypto.get_settings", lambda: settings)

    stored = secret_crypto.encrypt_secret("access-token")
    assert "access-token" not in stored
    assert secret_crypto.decrypt_secret(stored) == "access-token"

    settings.pii_encryption_keys = "new:" + Fernet.generate_key().decode()
    rotated = secret_crypto.reencrypt_secret(stored)
    assert rotated.startswith("sec:v1:new:")
    assert secret_crypto.decrypt_secret(rotated) == "access-token"

    settings.pii_encryption_keys = "new:" + Fernet.generate_key().decode()
    with pytest.raises(secret_crypto.SecretDecryptionError):
        secret_crypto.decrypt_secret(rotated)
    with pytest.raises(secret_crypto.SecretDecryptionError):
        secret_crypto.decrypt_secret("plain-token")


async def test_auth_limit_still_applies_without_redis(monkeypatch):
    class _DownRedis:
        async def incr(self, _key):
            raise ConnectionError

    monkeypatch.setattr(rate_limit, "redis_client", _DownRedis())
    monkeypatch.setattr(rate_limit, "_local_counts", {})
    request = SimpleNamespace(client=SimpleNamespace(host="10.0.0.1"))
    for _ in range(3):
        await rate_limit.enforce_auth_rate_limit(request, "login", per_minute=3)
    with pytest.raises(HTTPException) as exc:
        await rate_limit.enforce_auth_rate_limit(request, "login", per_minute=3)
    assert exc.value.status_code == 429


@pytest.mark.parametrize(("env", "blocked"), [("development", False), ("production", True)])
async def test_raised_limit_lifts_the_strict_ones_only_in_development(monkeypatch, env, blocked):
    class _DownRedis:
        async def incr(self, _key):
            raise ConnectionError

    monkeypatch.setattr(rate_limit, "redis_client", _DownRedis())
    monkeypatch.setattr(rate_limit, "_local_counts", {})
    monkeypatch.setattr(rate_limit, "get_settings", lambda: SimpleNamespace(env=env, rate_limit_per_minute=1000))
    request = SimpleNamespace(client=SimpleNamespace(host="10.0.0.2"))
    try:
        for _ in range(4):
            await rate_limit.enforce_auth_rate_limit(request, "login", per_minute=3)
        assert not blocked
    except HTTPException as exc:
        assert blocked and exc.status_code == 429


async def test_redis_outage_fails_fast_then_recovers(monkeypatch):
    from app.infra import cache

    calls = []

    async def fake_execute(self, *args, **_options):
        calls.append(args)
        if len(calls) == 1:
            raise cache.RedisConnectionError("down")
        return "ok"

    now = [100.0]
    monkeypatch.setattr(cache.redis.Redis, "execute_command", fake_execute)
    monkeypatch.setattr(cache, "time", SimpleNamespace(monotonic=lambda: now[0]))
    client = cache.FailFastRedis()
    for _ in range(3):
        with pytest.raises(cache.RedisConnectionError):
            await client.get("key")
    assert len(calls) == 1
    now[0] += 6
    assert await client.get("key") == "ok"


def test_unsigned_stripe_webhook_is_rejected_when_secret_is_missing():
    settings = SimpleNamespace(stripe_secret_key="x", stripe_webhook_secret="")
    service = PaymentIntegrationService(None, None, settings=settings)
    with pytest.raises(ValueError, match="not configured"):
        service._construct_stripe_event(payload=b'{"id":"evt_1"}', signature_header=None)


def test_billing_webhook_is_rejected_when_secret_is_missing(monkeypatch):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from app.api.v1 import organizations
    from app.db.session import get_db

    monkeypatch.setattr(
        organizations, "get_app_settings", lambda: SimpleNamespace(stripe_secret_key="x", stripe_webhook_secret="")
    )
    app = FastAPI()
    app.include_router(organizations.router, prefix="/orgs")
    app.dependency_overrides[get_db] = lambda: None
    res = TestClient(app).post("/orgs/billing/webhook", json={"type": "customer.subscription.updated"})
    assert res.status_code == 400


def _pay_summary() -> WorkforceReportsSummaryOut:
    day = date(2026, 4, 1)
    return WorkforceReportsSummaryOut(
        org_id=uuid.uuid4(),
        from_date=day,
        to_date=day,
        attendance=WorkforceAttendanceSummaryOut(),
        leave=WorkforceLeaveSummaryOut(),
        payroll=WorkforcePayrollSummaryOut(periods_overlapping=1, total_net_pay_in_range="98765.43"),
        labor_cost_by_period=[
            WorkforceLaborCostPeriodOut(
                payroll_period_id=uuid.uuid4(), period_start=day, period_end=day, total_net_pay="98765.43"
            )
        ],
        summary_lines=["Leave: 0 pending.", "Payroll: 1 periods overlap range; net pay total 98765.43"],
    )


def test_pay_amounts_are_removed_everywhere():
    redacted = _pay_summary().without_pay()
    assert "98765" not in redacted.model_dump_json()
    assert redacted.payroll.periods_overlapping == 1
    assert len(redacted.summary_lines) == 2


@pytest.mark.parametrize(("role", "sees_pay"), [("OWNER", True), ("EDITOR", True), ("MANAGER", False), ("VIEWER", False)])
async def test_payroll_totals_depend_on_role(monkeypatch, role, sees_pay):
    from app.api.v1.workforce import intelligence

    async def fake_org(*_a, **_k):
        return uuid.uuid4()

    async def fake_ctx(**_k):
        return SimpleNamespace(role=role)

    async def fake_summary(self, **_k):
        return _pay_summary()

    monkeypatch.setattr(intelligence, "resolve_workforce_org_id_from_request", fake_org)
    monkeypatch.setattr(intelligence, "get_org_context", fake_ctx)
    monkeypatch.setattr(intelligence.WorkforceIntelligenceService, "reports_summary", fake_summary)
    out = await intelligence.workforce_reports_summary(
        request=None, org_id=None, from_date=date(2026, 4, 1), to_date=date(2026, 4, 1), user=None, db=None
    )
    assert ("98765.43" in out.model_dump_json()) is sees_pay


async def test_colleagues_chat_is_hidden_from_people_who_cannot_see_pay():
    owner, viewer = uuid.uuid4(), uuid.uuid4()

    class _Repo:
        async def get_session(self, **_k):
            return SimpleNamespace(created_by_user_id=owner)

        async def list_messages(self, **_k):
            return []

    service = AIChatService(_Repo())
    ids = {"org_id": uuid.uuid4(), "session_id": uuid.uuid4()}
    with pytest.raises(NotFoundError):
        await service.get_session_with_messages(**ids, only_created_by=viewer)
    with pytest.raises(NotFoundError):
        await service.chat(**ids, actor_user_id=viewer, role="VIEWER", message="hi", from_date=None, to_date=None)
    assert await service.get_session_with_messages(**ids, only_created_by=owner)


def test_project_settings_still_load():
    get_settings.cache_clear()
    assert get_settings().is_local
