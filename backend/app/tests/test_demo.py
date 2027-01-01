"""The one-click demo on a real database: what a visitor gets, what is closed to them, and that it all goes away."""
import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import pytest
from fastapi import HTTPException
from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.demo import refuse_in_demo
from app.db.base import Base
from app.domain.models.ai_daily_usage import AIDailyUsage
from app.domain.models.alert import Alert
from app.domain.models.organization import Organization
from app.domain.models.transaction import Transaction
from app.domain.models.user import User
from app.domain.repos.alerts_repo import AlertRepo
from app.domain.repos.analytics_repo import AnalyticsRepo
from app.domain.repos.org_repo import OrgRepo
from app.domain.repos.outbox_repo import OutboxRepo
from app.domain.services.ai_usage_service import AIUsageService
from app.domain.services.alerts_service import AlertsService
from app.domain.services.analytics_service import AnalyticsService
from app.domain.services.demo_data import DemoBusiness
from app.domain.services.demo_service import DemoService
from app.domain.services.errors import LimitExceededError, NotFoundError, UnavailableError
from app.utils.time import utc_now


@pytest.fixture(autouse=True)
def demo_on(monkeypatch):
    for key, value in {
        "demo_enabled": True, "demo_hours": 24, "demo_max_active": 10_000, "demo_starts_per_visitor": 10,
        "ai_daily_questions_per_user": 2,
    }.items():
        monkeypatch.setattr(get_settings(), key, value)


def an_ip():
    return f"test-{uuid.uuid4()}"


async def start(db, **kwargs):
    user = await DemoService(db).start(**{"ip_address": an_ip(), "timezone_name": "UTC", **kwargs})
    ((org, member),) = await OrgRepo(db).list_orgs_for_user(user.id)
    assert member.role == "OWNER"
    return user, org


async def test_a_visitor_gets_a_business_that_has_something_to_show(db):
    user, org = await start(db, timezone_name="Asia/Karachi")
    assert (await OrgRepo(db).get_settings(org.id)).timezone == "Asia/Karachi"
    runway = await AnalyticsService(AnalyticsRepo(db)).runway(org.id)
    assert runway["status"] == "BURNING" and 120 < runway["runway_days"] < 700
    titles = set(await db.scalars(select(Alert.title).where(Alert.org_id == org.id, Alert.status == "OPEN")))
    assert {"Marketing is over budget", "People are often late", "Contracts ending soon"} <= titles
    assert any("may run out soon" in title for title in titles)
    assert "Payroll is overdue" not in titles
    assert user.demo_visitor and "test-" not in user.demo_visitor


@pytest.mark.parametrize(
    "today", [date(2027, 1, 1), date(2027, 1, 31), date(2027, 2, 28), date(2027, 3, 1), date(2028, 2, 29), date(2027, 6, 16)]
)
async def test_the_story_holds_on_any_day(db, monkeypatch, today):
    for module in ("app.domain.services.demo_service", "app.core.business_time"):
        monkeypatch.setattr(f"{module}.today_in", lambda *_args, **_kwargs: today)
    _, org = await start(db)
    newest = await db.scalar(select(func.max(Transaction.date)).where(Transaction.org_id == org.id))
    assert today - timedelta(days=3) <= newest <= today
    summary = await AnalyticsService(AnalyticsRepo(db)).summary(org.id, today - timedelta(days=29), today)
    assert summary["revenue"] > 20_000 and summary["cash_balance"] > 10_000
    titles = list(await db.scalars(select(Alert.title).where(Alert.org_id == org.id, Alert.status == "OPEN")))
    assert "Marketing is over budget" in titles
    assert 4 <= len(titles) <= 12, titles


def test_history_does_not_change_overnight():
    def month(today):
        rows = DemoBusiness(org_id=uuid.uuid4(), user_id=uuid.uuid4(), today=today, tz=ZoneInfo("UTC")).rows()
        sold = next(rows for model, rows in rows if model is Transaction)
        return [(r["date"], r["amount"], r["vendor"]) for r in sold if r["date"].month == 4]

    assert month(date(2027, 6, 16)) == month(date(2027, 6, 17)) != []


async def test_visitors_do_not_share_a_business(db):
    (_, first), (_, second) = await start(db), await start(db)
    assert first.id != second.id


async def test_it_can_be_switched_off_and_has_limits(db, monkeypatch):
    settings = get_settings()
    same = an_ip()
    monkeypatch.setattr(settings, "demo_starts_per_visitor", 1)
    await start(db, ip_address=same)
    with pytest.raises(LimitExceededError):
        await start(db, ip_address=same)
    monkeypatch.setattr(settings, "demo_max_active", 1)
    with pytest.raises(UnavailableError):
        await start(db)
    monkeypatch.setattr(settings, "demo_enabled", False)
    with pytest.raises(NotFoundError):
        await start(db)


async def test_a_new_demo_does_not_give_more_questions(db):
    same = an_ip()
    (one, _), (two, _) = await start(db, ip_address=same), await start(db, ip_address=same)
    usage = AIUsageService(db)
    await usage.take_visitor_question(one.demo_visitor)
    await usage.take_visitor_question(two.demo_visitor)
    with pytest.raises(LimitExceededError):
        await usage.take_visitor_question(two.demo_visitor)
    scopes = await db.scalars(select(AIDailyUsage.scope))
    assert not any(same in scope for scope in scopes)


async def test_a_demo_never_sends_email(db):
    _, org = await start(db)
    real = await OrgRepo(db).create_org("Real business")
    sent = {}
    for name, org_id in {"demo": org.id, "real": real.id}.items():
        event = await OutboxRepo(db).create_event(event_type="email.send", payload={"to": "a@b.example"}, org_id=org_id)
        sent[name] = event.status
    assert sent == {"demo": "SENT_DRY_RUN", "real": "PENDING"}


async def test_expired_demos_disappear_completely_and_nothing_else_does(db, monkeypatch):
    gone, gone_org = await start(db)
    _, kept_org = await start(db)
    real = User(email=f"{uuid.uuid4()}@real.example", password_hash="x")
    db.add(real)
    await db.flush()
    real_org = await OrgRepo(db).create_org("Real business")
    await OrgRepo(db).add_membership(real.id, real_org.id, "OWNER")
    gone.demo_expires_at = gone_org.demo_expires_at = utc_now() - timedelta(minutes=1)
    await db.flush()
    gone_id, gone_org_id, kept_org_id, real_id, real_org_id = gone.id, gone_org.id, kept_org.id, real.id, real_org.id

    async def rows_of(org_id):
        found = {}
        for table in Base.metadata.sorted_tables:
            if "org_id" in table.c:
                count = await db.scalar(select(func.count()).select_from(table).where(table.c.org_id == org_id))
                if count:
                    found[table.name] = count
        return found

    before = await rows_of(kept_org_id)
    assert len(before) > 20 and before == await rows_of(gone_org_id)
    while await DemoService(db).delete_expired(limit=50):
        pass
    db.expire_all()
    assert await rows_of(gone_org_id) == {}
    assert await db.get(User, gone_id) is None and await db.get(Organization, gone_org_id) is None
    assert await rows_of(kept_org_id) == before
    assert await db.get(User, real_id) is not None and await db.get(Organization, real_org_id) is not None


def ask(method, path, *, expires_in=60):
    user = SimpleNamespace(demo_expires_at=datetime.now(tz=UTC) + timedelta(minutes=expires_in))
    refuse_in_demo(user, SimpleNamespace(method=method, url=SimpleNamespace(path=path)))


@pytest.mark.parametrize(
    "method,path",
    [
        ("POST", "/api/v1/organizations"),
        ("POST", "/api/v1/organizations/1/invite"),
        ("PUT", "/api/v1/organizations/1/billing"),
        ("POST", "/api/v1/organizations/1/billing/checkout"),
        ("POST", "/api/v1/organizations/1/delete"),
        ("POST", "/api/v1/integrations/banks/plaid/link-token"),
        ("POST", "/api/v1/integrations/payments/stripe/connect"),
        ("POST", "/api/v1/admin/schedules/weekly-reports/pause"),
        ("POST", "/api/v1/auth/mfa/setup"),
        ("POST", "/api/v1/auth/delete-account"),
        ("POST", "/api/v1/workforce/documents/upload"),
        ("POST", "/api/v1/workforce/announcements/attachments/upload"),
    ],
)
def test_what_reaches_outside_the_demo_is_closed(method, path):
    with pytest.raises(HTTPException) as error:
        ask(method, path)
    assert error.value.status_code == 403


def test_the_rest_works_until_time_is_up():
    ask("POST", "/api/v1/transactions")
    ask("PUT", "/api/v1/organizations/1/settings")
    ask("POST", "/api/v1/auth/logout")
    ask("GET", "/api/v1/integrations/banks")
    with pytest.raises(HTTPException) as error:
        ask("GET", "/api/v1/auth/me", expires_in=-1)
    assert error.value.status_code == 401
    refuse_in_demo(SimpleNamespace(), None)


def test_the_closed_list_matches_real_routes():
    """A renamed route must not quietly open up."""
    from app.core.demo import _CLOSED, READ_ONLY
    from app.main import app

    closed = {
        path
        for path, methods in app.openapi()["paths"].items()
        if {method.upper() for method in methods} - READ_ONLY and _CLOSED.match(path)
    }
    for ending in ("/invite", "/billing", "/checkout", "/portal", "/link-token", "/exchange", "/connect", "/pause", "/upload", "/mfa/setup"):
        assert any(path.endswith(ending) for path in closed), ending


async def test_detection_runs_again_without_new_alerts(db):
    _, org = await start(db)
    assert await AlertsService(db, AlertRepo(db)).detect_and_create(org.id) == 0
    assert Decimal(0) < (await OrgRepo(db).get_settings(org.id)).starting_cash
