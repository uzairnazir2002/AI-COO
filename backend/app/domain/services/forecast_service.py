"""Forecast worked out from the latest transactions every time it is read, so it can never be out of date.

Only the owner's own figures (overrides) are stored. They are laid over the calculated ones.
"""
import uuid
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from decimal import Decimal
from statistics import stdev

from app.core.business_time import add_months, month_start
from app.domain.models.forecast import Forecast
from app.domain.repos.analytics_repo import AnalyticsRepo
from app.domain.repos.forecast_repo import ForecastRepo
from app.domain.services.analytics_service import AnalyticsService, MonthlyHistory, round_money

SCENARIOS = ("BASE", "HIGH", "LOW")
# With fewer months than this, the real ups and downs of the business cannot be measured.
MIN_MONTHS_FOR_RANGE = 3
ASSUMED_SWING = Decimal("0.10")

_ZERO = Decimal("0")


@dataclass(slots=True)
class ForecastRow:
    month: date
    scenario: str
    revenue_pred: Decimal
    expense_pred: Decimal
    confidence_low: Decimal
    confidence_high: Decimal
    revenue_calculated: Decimal
    expense_calculated: Decimal
    revenue_override: Decimal | None = None
    expense_override: Decimal | None = None


@dataclass(slots=True)
class ForecastResult:
    rows: list[ForecastRow]
    cash_today: Decimal
    months_used: int
    enough_data: bool
    explain: dict = field(default_factory=dict)


def _swing(values: list[Decimal], average: Decimal) -> Decimal:
    if len(values) >= MIN_MONTHS_FOR_RANGE:
        return Decimal(stdev(values))
    return average * ASSUMED_SWING


def _override(row: Forecast | None, key: str) -> Decimal | None:
    value = (row.overrides or {}).get(key) if row else None
    return Decimal(value) if value is not None else None


class ForecastService:
    def __init__(self, forecast_repo: ForecastRepo, analytics_repo: AnalyticsRepo):
        self.forecast_repo = forecast_repo
        self.analytics_repo = analytics_repo

    async def forecast(self, org_id: uuid.UUID, months: int) -> ForecastResult:
        today = await self.analytics_repo.today(org_id)
        analytics = AnalyticsService(self.analytics_repo)
        history = await analytics.history(org_id, today=today)
        first = add_months(today, 1)
        saved = {
            (row.month, row.scenario): row
            for row in await self.forecast_repo.list_from(org_id, first)
            if row.overrides
        }

        revenue, expense = history.average_revenue, history.average_expense
        revenue_swing, expense_swing = _swing(history.revenue, revenue), _swing(history.expense, expense)
        calculated = {
            "BASE": (revenue, expense),
            "HIGH": (revenue + revenue_swing, max(_ZERO, expense - expense_swing)),
            "LOW": (max(_ZERO, revenue - revenue_swing), expense + expense_swing),
        }

        rows = []
        for offset in range(months):
            month = add_months(first, offset)
            for scenario in SCENARIOS:
                own = saved.get((month, scenario))
                own_revenue = _override(own, "revenue_override")
                own_expense = _override(own, "expense_override")
                calc_revenue, calc_expense = (round_money(v) for v in calculated[scenario])
                shown_revenue = calc_revenue if own_revenue is None else own_revenue
                rows.append(
                    ForecastRow(
                        month=month,
                        scenario=scenario,
                        revenue_pred=shown_revenue,
                        expense_pred=calc_expense if own_expense is None else own_expense,
                        confidence_low=round_money(max(_ZERO, shown_revenue - revenue_swing)),
                        confidence_high=round_money(shown_revenue + revenue_swing),
                        revenue_calculated=calc_revenue,
                        expense_calculated=calc_expense,
                        revenue_override=own_revenue,
                        expense_override=own_expense,
                    )
                )
        return ForecastResult(
            rows=rows,
            cash_today=await analytics.cash_today(org_id),
            months_used=len(history.months),
            enough_data=bool(history.months),
            explain=self._explain(history, revenue_swing, expense_swing),
        )

    @staticmethod
    def _explain(history: MonthlyHistory, revenue_swing: Decimal, expense_swing: Decimal) -> dict:
        if not history.months:
            return {
                "formula": "It needs at least one complete month of transactions. Until then you can enter your own figures.",
                "inputs": [],
            }
        measured = len(history.months) >= MIN_MONTHS_FOR_RANGE
        swing = (
            "The range shows how much your months normally go up and down."
            if measured
            else "There are fewer than 3 complete months, so the range is a plain 10% either way."
        )

        def money(label: str, value: Decimal) -> dict:
            return {"label": label, "value": str(round_money(value)), "kind": "money"}

        return {
            "formula": (
                "Each future month is the average of your last complete months. "
                f"{swing} Better than usual means more money in and less out by that much; worse than usual is the opposite. "
                "It does not know about seasons or one-time events, so type your own figure for those months."
            ),
            "inputs": [
                {"label": "Months used", "value": history.label, "kind": "text"},
                money("Average money in per month", history.average_revenue),
                money("Average money out per month", history.average_expense),
                money("Money in goes up or down by", revenue_swing),
                money("Money out goes up or down by", expense_swing),
            ],
        }

    async def _require_future_month(self, org_id: uuid.UUID, month: date, scenario: str) -> tuple[date, str]:
        scenario = scenario.strip().upper()
        if scenario not in SCENARIOS:
            raise ValueError("scenario must be BASE, HIGH or LOW")
        month = month_start(month)
        if month <= month_start(await self.analytics_repo.today(org_id)):
            raise ValueError("Only future months can be changed")
        return month, scenario

    async def override(
        self,
        org_id: uuid.UUID,
        month: date,
        scenario: str,
        revenue_override: Decimal | None,
        expense_override: Decimal | None,
    ) -> None:
        if revenue_override is None and expense_override is None:
            raise ValueError("Enter a revenue or an expense figure")
        month, scenario = await self._require_future_month(org_id, month, scenario)
        row = await self.forecast_repo.get_one(org_id, month, scenario)
        # A new dict each time: SQLAlchemy does not notice changes made inside a stored one.
        overrides = dict(row.overrides or {}) if row else {}
        if revenue_override is not None:
            overrides["revenue_override"] = str(round_money(revenue_override))
        if expense_override is not None:
            overrides["expense_override"] = str(round_money(expense_override))
        now = datetime.now(tz=timezone.utc)
        overrides["updated_at"] = now.isoformat()
        if row is None:
            row = Forecast(org_id=org_id, month=month, scenario=scenario)
        revenue = Decimal(overrides.get("revenue_override", "0"))
        row.revenue_pred = row.confidence_low = row.confidence_high = revenue
        row.expense_pred = Decimal(overrides.get("expense_override", "0"))
        row.overrides = overrides
        row.generated_at = now
        await self.forecast_repo.save(row)

    async def clear_override(self, org_id: uuid.UUID, month: date, scenario: str) -> bool:
        month, scenario = await self._require_future_month(org_id, month, scenario)
        return await self.forecast_repo.delete_one(org_id, month, scenario)

    async def recompute(self, org_id: uuid.UUID, months: int = 6) -> int:
        """Remove rows left by older versions, which stored calculated figures. Overrides stay."""
        await self.forecast_repo.delete_calculated(org_id)
        return len((await self.forecast(org_id, months)).rows)
