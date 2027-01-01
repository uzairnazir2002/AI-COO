"""Proof for every key number, on a real database, with amounts small enough to check by hand."""
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal

import pytest
import pytest_asyncio
from sqlalchemy import func, select

from app.core import business_time
from app.domain.models.alert import Alert
from app.domain.models.forecast import Forecast
from app.domain.models.location import Location
from app.domain.models.organization_setting import OrganizationSetting
from app.domain.models.transaction import Transaction
from app.domain.models.user import User
from app.domain.models.workforce_employee import WorkforceEmployee
from app.domain.models.workforce_payroll_entry import WorkforcePayrollEntry
from app.domain.models.workforce_payroll_period import WorkforcePayrollPeriod
from app.domain.repos.alerts_repo import AlertRepo
from app.domain.repos.analytics_repo import AnalyticsRepo
from app.domain.repos.forecast_repo import ForecastRepo
from app.domain.repos.org_repo import OrgRepo
from app.domain.repos.workforce_attendance_repo import WorkforceAttendanceRepo
from app.domain.repos.workforce_employee_repo import WorkforceEmployeeRepo
from app.domain.repos.workforce_leave_request_repo import WorkforceLeaveRequestRepo
from app.domain.repos.workforce_payroll_repo import WorkforcePayrollRepo
from app.domain.services.alerts_service import AlertsService
from app.domain.services.analytics_service import AnalyticsService
from app.domain.services.forecast_service import ForecastService
from app.domain.services.workforce_payroll_service import WorkforcePayrollService

NOW = datetime(2026, 7, 15, 12, tzinfo=timezone.utc)
TODAY = NOW.date()


class Business:
    def __init__(self, db, org_id, user_id):
        self.db, self.org_id, self.user_id = db, org_id, user_id
        self.analytics = AnalyticsService(AnalyticsRepo(db))
        self.forecasts = ForecastService(ForecastRepo(db), AnalyticsRepo(db))
        self.alerts = AlertsService(db, AlertRepo(db))

    async def add(self, day, amount, kind="EXPENSE", category="Rent", **extra):
        self.db.add(
            Transaction(
                org_id=self.org_id, date=date.fromisoformat(day), amount=Decimal(amount), type=kind,
                category=category, created_by=self.user_id, **extra,
            )
        )
        await self.db.flush()

    async def settings(self, **values):
        row = await self.db.scalar(select(OrganizationSetting).where(OrganizationSetting.org_id == self.org_id))
        for key, value in values.items():
            setattr(row, key, value)
        await self.db.flush()

    async def summary(self, start="2026-07-01", end="2026-07-15", **kwargs):
        return await self.analytics.summary(
            self.org_id, date.fromisoformat(start), date.fromisoformat(end), **kwargs
        )

    async def alert_rows(self, **filters):
        query = select(Alert).where(Alert.org_id == self.org_id).order_by(Alert.created_at)
        for key, value in filters.items():
            query = query.where(getattr(Alert, key) == value)
        return list((await self.db.scalars(query.execution_options(populate_existing=True))).all())


@pytest.fixture
def clock(monkeypatch):
    """Fix the moment "now" is, for everything that asks the business calendar."""
    real = business_time.today_in
    state = {"now": NOW}
    monkeypatch.setattr(business_time, "today_in", lambda tz, now=None: real(tz, now or state["now"]))
    return state


@pytest_asyncio.fixture
async def biz(db, clock):
    user = User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
    db.add(user)
    org = await OrgRepo(db).create_org("Test business")
    await db.flush()
    return Business(db, org.id, user.id)


async def three_months(biz):
    """April: +1000 -1600, May: +1000 -2000, June: +1200 -1500. Average loss: (5100 - 3200) / 3 = 633.33"""
    for day, revenue, expense in (("2026-04-10", 1000, 1600), ("2026-05-10", 1000, 2000), ("2026-06-10", 1200, 1500)):
        await biz.add(day, revenue, "REVENUE", "Sales")
        await biz.add(day, expense)


# --- cash -----------------------------------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_cash_is_starting_cash_plus_revenue_minus_expenses_up_to_today(biz):
    await biz.settings(starting_cash=Decimal("5000"))
    await biz.add("2026-07-01", 800, "REVENUE")
    await biz.add("2026-07-15", 300)
    await biz.add("2026-07-16", 9999)  # Tomorrow's bill is not paid yet.
    out = await biz.summary()
    assert out["cash_balance"] == Decimal("5500")
    values = [Decimal(i["value"]) for i in out["explain"]["cash_balance"]["inputs"]]
    assert values == [5000, 800, 300]
    assert values[0] + values[1] - values[2] == out["cash_balance"]


@pytest.mark.asyncio
async def test_cash_does_not_depend_on_the_selected_dates(biz):
    await biz.add("2026-05-01", 800, "REVENUE")
    assert (await biz.summary("2026-07-01", "2026-07-02"))["cash_balance"] == Decimal("800")


# --- selected period ------------------------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_period_totals_follow_the_selected_dates_and_month_to_date_does_not(biz):
    await biz.add("2026-06-30", 100, "REVENUE")
    await biz.add("2026-07-01", 200, "REVENUE")
    await biz.add("2026-07-10", 50)
    await biz.add("2026-07-20", 999, "REVENUE")
    out = await biz.summary("2026-06-30", "2026-07-15")
    assert (out["revenue"], out["expenses"], out["net_profit"]) == (300, 50, 250)
    assert (out["revenue_mtd"], out["expenses_mtd"], out["net_profit_mtd"]) == (200, 50, 150)
    assert out["net_margin_pct"] == Decimal("83.3")


@pytest.mark.asyncio
async def test_margin_is_unknown_without_revenue(biz):
    await biz.add("2026-07-10", 50)
    assert (await biz.summary())["net_margin_pct"] is None


# --- burn and runway ------------------------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_burn_is_the_same_on_dashboard_and_runway_and_ignores_the_current_month(biz):
    await three_months(biz)
    await biz.add("2026-07-01", 50000)  # A big bill early this month is not an average month.
    await biz.settings(starting_cash=Decimal("58239.99"))  # Leaves 6339.99 today.
    summary, runway = await biz.summary(), await biz.analytics.runway(biz.org_id)
    assert summary["burn_rate_monthly"] == runway["monthly_burn"] == Decimal("633.33")
    assert summary["cash_balance"] == runway["cash_balance"] == Decimal("6339.99")
    assert runway["runway_days"] == 300  # 6339.99 / 633.33 x 30 = 300.3
    assert (runway["status"], runway["months_used"]) == ("BURNING", 3)


@pytest.mark.asyncio
async def test_good_months_offset_bad_months(biz):
    await biz.add("2026-05-10", 1000)
    await biz.add("2026-06-10", 1500, "REVENUE")
    await biz.settings(starting_cash=Decimal("100"))
    runway = await biz.analytics.runway(biz.org_id)
    assert runway["monthly_burn"] == 0
    assert (runway["status"], runway["runway_days"], runway["alert"]) == ("NOT_BURNING", None, False)


@pytest.mark.asyncio
async def test_a_month_without_transactions_counts_as_zero(biz):
    await biz.add("2026-04-10", 900)
    await biz.add("2026-06-10", 600)
    assert (await biz.summary())["burn_rate_monthly"] == Decimal("500.00")  # (900 + 0 + 600) / 3


@pytest.mark.asyncio
async def test_new_business_gets_unknown_instead_of_a_made_up_runway(biz):
    await biz.settings(starting_cash=Decimal("1000"))
    await biz.add("2026-07-02", 400)
    runway = await biz.analytics.runway(biz.org_id)
    assert (runway["status"], runway["runway_days"], runway["monthly_burn"]) == ("NOT_ENOUGH_DATA", None, None)
    assert (await biz.summary())["burn_rate_monthly"] is None


@pytest.mark.asyncio
async def test_negative_cash_is_zero_days_not_a_negative_number(biz):
    await three_months(biz)
    runway = await biz.analytics.runway(biz.org_id)
    assert (runway["status"], runway["runway_days"], runway["alert"]) == ("OUT_OF_CASH", 0, True)


@pytest.mark.asyncio
async def test_location_numbers_only_use_that_location(biz):
    shop = Location(org_id=biz.org_id, created_by_user_id=biz.user_id, name="Shop")
    biz.db.add(shop)
    await biz.db.flush()
    await biz.settings(starting_cash=Decimal("5000"))
    await biz.add("2026-07-02", 100, "REVENUE", location_id=shop.id)
    await biz.add("2026-07-02", 700, "REVENUE")
    out = await biz.summary(location_id=shop.id)
    assert (out["revenue"], out["cash_balance"]) == (100, 100)
    runway = await biz.analytics.runway(biz.org_id, location_id=shop.id)
    assert (runway["status"], runway["runway_days"], runway["alert"]) == ("WHOLE_BUSINESS_ONLY", None, False)


# --- time zone ------------------------------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_today_is_the_business_day_not_the_server_day(biz, clock):
    clock["now"] = datetime(2026, 7, 31, 20, tzinfo=timezone.utc)  # Already 1 am on 1 August in Karachi.
    await biz.add("2026-08-01", 70)
    assert (await biz.summary())["cash_balance"] == 0
    await biz.settings(timezone="Asia/Karachi")
    out = await biz.summary()
    assert (out["as_of"], out["cash_balance"]) == (date(2026, 8, 1), -70)


# --- forecast -------------------------------------------------------------------------------------------------------


def base(result, month="2026-08-01", scenario="BASE"):
    return next(r for r in result.rows if r.month == date.fromisoformat(month) and r.scenario == scenario)


@pytest.mark.asyncio
async def test_forecast_is_the_average_of_complete_months_with_a_measured_range(biz):
    await three_months(biz)
    result = await biz.forecasts.forecast(biz.org_id, 3)
    row = base(result)
    assert [r.month.month for r in result.rows if r.scenario == "BASE"] == [8, 9, 10]
    assert (row.revenue_pred, row.expense_pred) == (Decimal("1066.67"), Decimal("1700.00"))
    # Standard deviation of 1000, 1000, 1200 is 115.47; of 1600, 2000, 1500 it is 264.58.
    assert (row.confidence_low, row.confidence_high) == (Decimal("951.20"), Decimal("1182.14"))
    high, low = base(result, scenario="HIGH"), base(result, scenario="LOW")
    assert (high.revenue_pred, high.expense_pred) == (Decimal("1182.14"), Decimal("1435.42"))
    assert (low.revenue_pred, low.expense_pred) == (Decimal("951.20"), Decimal("1964.58"))


@pytest.mark.asyncio
async def test_forecast_changes_as_soon_as_a_transaction_does(biz):
    await three_months(biz)
    before = base(await biz.forecasts.forecast(biz.org_id, 3)).expense_pred
    await biz.add("2026-06-20", 300)
    assert base(await biz.forecasts.forecast(biz.org_id, 3)).expense_pred == before + 100


@pytest.mark.asyncio
async def test_a_longer_forecast_really_is_longer(biz):
    await three_months(biz)
    assert len((await biz.forecasts.forecast(biz.org_id, 3)).rows) == 9
    assert len((await biz.forecasts.forecast(biz.org_id, 12)).rows) == 36


@pytest.mark.asyncio
async def test_own_figures_survive_recalculation_and_can_be_removed(biz):
    await three_months(biz)
    month = date(2026, 9, 1)
    await biz.forecasts.override(biz.org_id, month, "BASE", Decimal("5000"), None)
    await biz.forecasts.override(biz.org_id, month, "BASE", None, Decimal("2500"))
    biz.db.add(  # A calculated row saved by the old version.
        Forecast(
            org_id=biz.org_id, month=date(2026, 8, 1), scenario="BASE", revenue_pred=1, expense_pred=1,
            confidence_low=1, confidence_high=1,
        )
    )
    await biz.db.flush()
    await biz.forecasts.recompute(biz.org_id)
    biz.db.expire_all()
    assert await biz.db.scalar(select(func.count()).select_from(Forecast).where(Forecast.org_id == biz.org_id)) == 1

    row = base(await biz.forecasts.forecast(biz.org_id, 3), "2026-09-01")
    assert (row.revenue_pred, row.expense_pred) == (5000, 2500)
    assert (row.revenue_calculated, row.expense_calculated) == (Decimal("1066.67"), 1700)

    assert await biz.forecasts.clear_override(biz.org_id, month, "BASE")
    assert base(await biz.forecasts.forecast(biz.org_id, 3), "2026-09-01").revenue_pred == Decimal("1066.67")


@pytest.mark.asyncio
async def test_past_months_cannot_be_overridden(biz):
    with pytest.raises(ValueError, match="future months"):
        await biz.forecasts.override(biz.org_id, date(2026, 7, 1), "BASE", Decimal("1"), None)


@pytest.mark.asyncio
async def test_forecast_says_when_there_is_not_enough_data(biz):
    result = await biz.forecasts.forecast(biz.org_id, 3)
    assert (result.enough_data, result.months_used) == (False, 0)


# --- payroll --------------------------------------------------------------------------------------------------------


async def approved_payroll(biz, *net):
    period = WorkforcePayrollPeriod(
        org_id=biz.org_id, created_by_user_id=biz.user_id, start_date=date(2026, 7, 1), end_date=date(2026, 7, 14),
        status="APPROVED",
    )
    biz.db.add(period)
    await biz.db.flush()
    for amount in net:
        employee = WorkforceEmployee(
            org_id=biz.org_id, created_by_user_id=biz.user_id, employee_code=uuid.uuid4().hex[:12],
            first_name="Sam", last_name="Lee",
        )
        biz.db.add(employee)
        await biz.db.flush()
        biz.db.add(
            WorkforcePayrollEntry(
                org_id=biz.org_id, created_by_user_id=biz.user_id, payroll_period_id=period.id,
                employee_id=employee.id, gross_pay=Decimal(amount), net_pay=Decimal(amount), status="APPROVED",
            )
        )
    await biz.db.flush()
    service = WorkforcePayrollService(
        payroll_repo=WorkforcePayrollRepo(biz.db),
        employee_repo=WorkforceEmployeeRepo(biz.db),
        attendance_repo=WorkforceAttendanceRepo(biz.db),
        leave_request_repo=WorkforceLeaveRequestRepo(biz.db),
    )

    async def pay(**kwargs):
        return await service.mark_paid(
            org_id=biz.org_id, actor_user_id=biz.user_id, payroll_period_id=period.id, **kwargs
        )

    return pay


@pytest.mark.asyncio
async def test_paid_payroll_lowers_cash_exactly_once(biz):
    await biz.settings(starting_cash=Decimal("5000"))
    pay = await approved_payroll(biz, "1200.50", "800.25")
    paid = await pay()
    out = await biz.summary()
    assert (out["expenses"], out["cash_balance"]) == (Decimal("2000.75"), Decimal("2999.25"))
    tx = await biz.db.get(Transaction, paid.expense_transaction_id)
    assert (tx.date, tx.category, tx.type) == (TODAY, "Payroll", "EXPENSE")
    assert "Sam" not in tx.notes  # Everyone who sees transactions sees this note.
    with pytest.raises(ValueError):
        await pay()
    assert (await biz.summary())["expenses"] == Decimal("2000.75")


@pytest.mark.asyncio
async def test_payroll_already_in_the_bank_feed_is_not_counted_twice(biz):
    pay = await approved_payroll(biz, "1000")
    paid = await pay(record_expense=False)
    assert (paid.status, paid.expense_transaction_id) == ("PAID", None)
    assert (await biz.summary())["expenses"] == 0


# --- alerts ---------------------------------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_low_runway_alert_is_updated_then_closed_when_solved(biz):
    await three_months(biz)
    await biz.settings(starting_cash=Decimal("2900"))  # 1000 left, losing 633 a month: 47 days.
    assert await biz.alerts.detect_and_create(biz.org_id) == 1
    (alert,) = await biz.alert_rows(kind="RUNWAY")
    assert (alert.title, alert.severity) == ("Cash lasts about 47 days", "MEDIUM")

    await biz.settings(starting_cash=Decimal("2400"))
    assert await biz.alerts.detect_and_create(biz.org_id) == 0
    (same,) = await biz.alert_rows(kind="RUNWAY")
    assert (same.id, same.title, same.severity) == (alert.id, "Cash lasts about 24 days", "HIGH")

    await biz.settings(starting_cash=Decimal("90000"))
    await biz.alerts.detect_and_create(biz.org_id)
    (closed,) = await biz.alert_rows(kind="RUNWAY")
    assert closed.status == "RESOLVED" and closed.resolved_at is not None


@pytest.mark.asyncio
async def test_dismissed_alert_stays_dismissed_until_the_problem_ends_and_returns(biz):
    await three_months(biz)
    await biz.settings(starting_cash=Decimal("2900"))
    await biz.alerts.detect_and_create(biz.org_id)
    (alert,) = await biz.alert_rows(kind="RUNWAY")
    await biz.alerts.dismiss(alert)
    for cash in ("2800", "2500"):
        await biz.settings(starting_cash=Decimal(cash))
        assert await biz.alerts.detect_and_create(biz.org_id) == 0
    assert [a.status for a in await biz.alert_rows(kind="RUNWAY")] == ["DISMISSED"]

    await biz.settings(starting_cash=Decimal("90000"))
    await biz.alerts.detect_and_create(biz.org_id)
    await biz.settings(starting_cash=Decimal("2500"))
    assert await biz.alerts.detect_and_create(biz.org_id) == 1
    assert [a.status for a in await biz.alert_rows(kind="RUNWAY")] == ["DISMISSED", "OPEN"]


@pytest.mark.asyncio
async def test_alerts_from_the_old_version_are_closed(biz):
    biz.db.add(Alert(org_id=biz.org_id, kind="ANOMALY", severity="LOW", title="Old (3)", description="", meta={}))
    await biz.db.flush()
    await biz.alerts.detect_and_create(biz.org_id)
    assert [a.status for a in await biz.alert_rows()] == ["RESOLVED"]


@pytest.mark.asyncio
async def test_no_profit_alarm_just_because_a_new_month_started(biz, clock):
    for month in ("04", "05", "06"):
        await biz.add(f"2026-{month}-10", 3000, "REVENUE")
        await biz.add(f"2026-{month}-10", 1000)
    clock["now"] = datetime(2026, 7, 1, 12, tzinfo=timezone.utc)
    await biz.add("2026-07-01", 1000)  # Rent is paid, nothing is earned yet.
    await biz.alerts.detect_and_create(biz.org_id)
    assert await biz.alert_rows(kind="PROFIT_LEAK", status="OPEN") == [
        a for a in await biz.alert_rows(kind="PROFIT_LEAK") if a.title.startswith("Vendor")
    ]


@pytest.mark.asyncio
async def test_overdue_payroll_alert_closes_when_payroll_is_paid(biz):
    pay = await approved_payroll(biz, "10")
    await biz.alerts.detect_and_create(biz.org_id)
    assert [a.title for a in await biz.alert_rows(kind="WORKFORCE", status="OPEN")] == ["Payroll is overdue"]
    await pay()
    await biz.alerts.detect_and_create(biz.org_id)
    assert await biz.alert_rows(kind="WORKFORCE", status="OPEN") == []
