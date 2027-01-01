from datetime import date, datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import pytest
from pydantic import ValidationError

from app.core.business_time import add_months, today_in
from app.core.money import format_money
from app.domain.schemas.organization import OrganizationCreateIn, OrgSettingsUpdateIn
from app.domain.services.payment_integration_service import PaymentIntegrationService
from app.domain.services.workforce_attendance_service import WorkforceAttendanceService


@pytest.mark.parametrize(
    ("amount", "currency", "text"),
    [
        ("1234.5", "USD", "$1,234.50"),
        ("-1234.5", "USD", "-$1,234.50"),
        ("1234.5", "PKR", "PKR 1,234.50"),
        ("1234", "JPY", "JPY 1,234"),
    ],
)
def test_money_is_written_in_the_business_currency(amount, currency, text):
    assert format_money(Decimal(amount), currency) == text


def test_months_cross_the_year():
    assert add_months(date(2026, 12, 31), 1) == date(2027, 1, 1)
    assert add_months(date(2026, 1, 15), -2) == date(2025, 11, 1)


def test_today_depends_on_the_time_zone():
    moment = datetime(2026, 7, 31, 20, tzinfo=timezone.utc)
    assert today_in(timezone.utc, moment) == date(2026, 7, 31)
    assert today_in(ZoneInfo("Asia/Karachi"), moment) == date(2026, 8, 1)


def test_settings_only_accept_real_currencies_and_time_zones():
    body = OrgSettingsUpdateIn(currency="pkr", timezone="Asia/Karachi")
    assert (body.currency, body.timezone) == ("PKR", "Asia/Karachi")
    with pytest.raises(ValidationError):
        OrgSettingsUpdateIn(currency="XXX")
    with pytest.raises(ValidationError):
        OrganizationCreateIn(name="A", timezone="Karachi")


@pytest.mark.parametrize(("currency", "expected"), [("usd", Decimal("50.00")), ("jpy", Decimal("5000.00"))])
def test_stripe_amounts_respect_the_currency_unit(currency, expected):
    service = PaymentIntegrationService(SimpleNamespace(), SimpleNamespace(), settings=SimpleNamespace())
    payload = service._build_ledger_payload(
        event={"id": "evt", "type": "charge.succeeded", "created": 1},
        obj={"amount": 5000, "currency": currency},
        org_id="org",
        connection_id=None,
        webhook_event_id="event",
    )
    assert payload["amount"] == expected


@pytest.mark.asyncio
async def test_clock_in_uses_the_local_day_and_local_shift_time():
    """20:20 UTC on 31 July is 01:20 on 1 August in Karachi: 20 minutes late for a 01:00 shift."""
    saved = []

    async def scalar(_query):
        return "Asia/Karachi"

    async def none(**_kwargs):
        return None

    async def save(row):
        saved.append(row)
        return row

    async def employee(**_kwargs):
        return SimpleNamespace(is_active=True)

    async def assignments(**_kwargs):
        return [SimpleNamespace(id=None, shift_id=None)]

    async def shift(**_kwargs):
        start, end = datetime(2026, 1, 1, 1).time(), datetime(2026, 1, 1, 9).time()
        return SimpleNamespace(id=None, is_active=True, start_time=start, end_time=end, grace_minutes=5)

    service = WorkforceAttendanceService(
        attendance_repo=SimpleNamespace(
            db=SimpleNamespace(scalar=scalar), get_record_for_date=none, upsert_record=save
        ),
        employee_repo=SimpleNamespace(get_by_id=employee),
        shift_repo=SimpleNamespace(list_assignments=assignments, get_shift=shift),
    )
    await service.clock_in(
        org_id=None, actor_user_id=None, employee_id=None, at=datetime(2026, 7, 31, 20, 20, tzinfo=timezone.utc)
    )
    (row,) = saved
    assert (row.work_date, row.is_late, row.minutes_late) == (date(2026, 8, 1), True, 20)
