"""The one place where the key business numbers are defined.

Every screen, report, alert and AI answer reads them from here, so the same number is never worked out twice.
Each result carries `explain`: the rule in plain words and the exact amounts that went into it.
"""
import uuid
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal

from app.core.business_time import add_months, month_start
from app.domain.repos.analytics_repo import AnalyticsRepo
from app.domain.repos.transaction_repo import TransactionRepo

HISTORY_MONTHS = 6
DAYS_PER_MONTH = 30

RUNWAY_OK = "BURNING"
RUNWAY_NOT_BURNING = "NOT_BURNING"
RUNWAY_OUT_OF_CASH = "OUT_OF_CASH"
RUNWAY_NOT_ENOUGH_DATA = "NOT_ENOUGH_DATA"
RUNWAY_WHOLE_BUSINESS_ONLY = "WHOLE_BUSINESS_ONLY"

_ZERO = Decimal("0")
_CENT = Decimal("0.01")


def round_money(value: Decimal) -> Decimal:
    return value.quantize(_CENT, rounding=ROUND_HALF_UP)


def _money(label: str, value: Decimal) -> dict:
    return {"label": label, "value": str(value), "kind": "money"}


def _text(label: str, value: object) -> dict:
    return {"label": label, "value": str(value), "kind": "text"}


def _dates(start: date, end: date) -> str:
    return f"{start:%b} {start.day}, {start.year} to {end:%b} {end.day}, {end.year}"


@dataclass(frozen=True, slots=True)
class MonthlyHistory:
    """The last complete months: never the current one, which is still filling up.

    Starts at the business's first month with data. A month without transactions in between counts as zero.
    """

    months: list[date]
    revenue: list[Decimal]
    expense: list[Decimal]

    @property
    def average_revenue(self) -> Decimal:
        return sum(self.revenue, _ZERO) / len(self.months) if self.months else _ZERO

    @property
    def average_expense(self) -> Decimal:
        return sum(self.expense, _ZERO) / len(self.months) if self.months else _ZERO

    @property
    def burn(self) -> Decimal | None:
        """Average money lost per month. Zero when the business earns more than it spends."""
        if not self.months:
            return None
        return round_money(max(_ZERO, self.average_expense - self.average_revenue))

    @property
    def label(self) -> str:
        if not self.months:
            return "No complete month yet"
        last_day = add_months(self.months[-1], 1) - timedelta(days=1)
        return f"{_dates(self.months[0], last_day)} ({len(self.months)} complete months)"


class AnalyticsService:
    def __init__(self, repo: AnalyticsRepo):
        self.repo = repo

    async def history(
        self, org_id: uuid.UUID, *, today: date, months: int = HISTORY_MONTHS, location_id: uuid.UUID | None = None
    ) -> MonthlyHistory:
        this_month = month_start(today)
        first = await self.repo.first_transaction_date(org_id, location_id=location_id)
        start = max(add_months(this_month, -months), month_start(first)) if first else this_month
        if start >= this_month:
            return MonthlyHistory([], [], [])
        totals = await self.repo.totals_by_month(
            org_id, from_month=start, before_month=this_month, location_id=location_id
        )
        window = []
        while start < this_month:
            window.append(start)
            start = add_months(start, 1)
        return MonthlyHistory(
            window,
            [totals.get(m, (_ZERO, _ZERO))[0] for m in window],
            [totals.get(m, (_ZERO, _ZERO))[1] for m in window],
        )

    async def _cash(self, org_id: uuid.UUID, *, today: date, location_id: uuid.UUID | None) -> tuple[Decimal, dict]:
        revenue, expense = await self.repo.totals(org_id, to_date=today, location_id=location_id)
        moves = [
            _money(f"Revenue received up to {today.isoformat()}", revenue),
            _money(f"Expenses paid up to {today.isoformat()}", expense),
        ]
        if location_id is not None:
            return revenue - expense, {
                "formula": "Revenue - expenses of this location. Starting cash belongs to the whole business, so it is not included.",
                "inputs": moves,
            }
        starting = await self.repo.starting_cash(org_id)
        return starting + revenue - expense, {
            "formula": "Starting cash + all revenue - all expenses, up to today. Transactions dated in the future are not counted yet.",
            "inputs": [_money("Starting cash (from Settings)", starting), *moves],
        }

    async def cash_today(self, org_id: uuid.UUID) -> Decimal:
        cash, _ = await self._cash(org_id, today=await self.repo.today(org_id), location_id=None)
        return cash

    @staticmethod
    def _explain_burn(history: MonthlyHistory) -> dict:
        if history.burn is None:
            return {
                "formula": "Average money out - average money in per month. It needs at least one complete month of transactions.",
                "inputs": [],
            }
        return {
            "formula": "Average money out - average money in per month, over the last complete months. The current month is left out because it is not finished. Zero means the business earns more than it spends.",
            "inputs": [
                _text("Months used", history.label),
                _money("Average money out per month", round_money(history.average_expense)),
                _money("Average money in per month", round_money(history.average_revenue)),
            ],
        }

    async def summary(
        self,
        org_id: uuid.UUID,
        from_date: date,
        to_date: date,
        *,
        location_id: uuid.UUID | None = None,
    ) -> dict:
        today = await self.repo.today(org_id)
        month_first = month_start(to_date)
        revenue, expense = await self.repo.totals(
            org_id, from_date=from_date, to_date=to_date, location_id=location_id
        )
        revenue_mtd, expense_mtd = await self.repo.totals(
            org_id, from_date=month_first, to_date=to_date, location_id=location_id
        )
        cash, cash_explain = await self._cash(org_id, today=today, location_id=location_id)
        history = await self.history(org_id, today=today, location_id=location_id)
        net = revenue - expense
        margin = (net / revenue * 100).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP) if revenue > 0 else None
        period = _dates(from_date, to_date)
        totals = [_money("Revenue", revenue), _money("Expenses", expense)]
        return {
            "as_of": today,
            "cash_balance": cash,
            "revenue": revenue,
            "expenses": expense,
            "net_profit": net,
            "net_margin_pct": margin,
            "revenue_mtd": revenue_mtd,
            "expenses_mtd": expense_mtd,
            "net_profit_mtd": revenue_mtd - expense_mtd,
            "burn_rate_monthly": history.burn,
            "alerts_count_open": await self.repo.alerts_open_count(org_id, location_id=location_id),
            "explain": {
                "cash_balance": cash_explain,
                "revenue": {
                    "formula": "Sum of all revenue transactions in the selected dates.",
                    "inputs": [_text("Dates", period), _money("Revenue", revenue)],
                },
                "expenses": {
                    "formula": "Sum of all expense transactions in the selected dates.",
                    "inputs": [_text("Dates", period), _money("Expenses", expense)],
                },
                "net_profit": {
                    "formula": "Revenue - expenses in the selected dates.",
                    "inputs": [_text("Dates", period), *totals],
                },
                "net_margin_pct": {
                    "formula": "(Revenue - expenses) / revenue x 100, in the selected dates. It needs some revenue.",
                    "inputs": [_text("Dates", period), *totals],
                },
                "burn_rate_monthly": self._explain_burn(history),
            },
        }

    async def runway(
        self,
        org_id: uuid.UUID,
        lookback_months: int = HISTORY_MONTHS,
        *,
        location_id: uuid.UUID | None = None,
    ) -> dict:
        today = await self.repo.today(org_id)
        history = await self.history(org_id, today=today, months=lookback_months, location_id=location_id)
        cash, _ = await self._cash(org_id, today=today, location_id=location_id)
        threshold = await self.repo.runway_threshold_days(org_id)
        burn = history.burn

        days: int | None = None
        if location_id is not None:
            status = RUNWAY_WHOLE_BUSINESS_ONLY
        elif cash < 0 or (cash == 0 and burn):
            status, days = RUNWAY_OUT_OF_CASH, 0
        elif burn is None:
            status = RUNWAY_NOT_ENOUGH_DATA
        elif burn == 0:
            status = RUNWAY_NOT_BURNING
        else:
            status, days = RUNWAY_OK, round(cash / burn * DAYS_PER_MONTH)

        formulas = {
            RUNWAY_OK: f"Cash / average loss per month x {DAYS_PER_MONTH} days.",
            RUNWAY_NOT_BURNING: "The business earns at least as much as it spends, so cash is not running out.",
            RUNWAY_OUT_OF_CASH: "There is no cash left. If that looks wrong, check the starting cash in Settings.",
            RUNWAY_NOT_ENOUGH_DATA: "It needs at least one complete month of transactions.",
            RUNWAY_WHOLE_BUSINESS_ONLY: "Cash belongs to the whole business. Choose all locations to see it.",
        }
        inputs = [] if location_id is not None else [_money("Cash today", cash)]
        if burn is not None:
            inputs += [_money("Average loss per month", burn), _text("Months used", history.label)]
        inputs.append(_text("Warn me below", f"{threshold} days"))
        return {
            "status": status,
            "runway_days": days,
            "monthly_burn": burn,
            "cash_balance": cash,
            "months_used": len(history.months),
            "threshold_days": threshold,
            "alert": days is not None and days < threshold,
            "explain": {"formula": formulas[status], "inputs": inputs},
        }

    async def recompute_monthly_aggregates(self, org_id, *, location_id: uuid.UUID | None = None) -> int:
        months = await self.repo.transaction_month_starts(org_id, location_id=location_id)
        tx_repo = TransactionRepo(self.repo.db)
        for month in months:
            await tx_repo.upsert_monthly_aggregate(org_id, month)
        return len(months)

    async def location_benchmark(self, org_id: uuid.UUID, from_date: date, to_date: date) -> dict:
        return await self.repo.location_benchmark(org_id=org_id, from_date=from_date, to_date=to_date)


def kpis_for_ai(summary: dict) -> dict:
    """The summary as plain values the AI request can carry. Unknown numbers are left out, never sent as zero."""
    return {
        key: value if isinstance(value, int) else str(value)
        for key, value in summary.items()
        if key != "explain" and value is not None
    }
