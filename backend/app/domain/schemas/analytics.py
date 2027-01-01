from datetime import date
from decimal import Decimal
from typing import Literal
import uuid

from pydantic import BaseModel


class ExplainInput(BaseModel):
    label: str
    value: str
    kind: Literal["money", "text"]


class Explanation(BaseModel):
    formula: str
    inputs: list[ExplainInput]


class SummaryOut(BaseModel):
    as_of: date
    cash_balance: Decimal
    # The selected dates.
    revenue: Decimal
    expenses: Decimal
    net_profit: Decimal
    net_margin_pct: Decimal | None
    # From the 1st of the last selected month.
    revenue_mtd: Decimal
    expenses_mtd: Decimal
    net_profit_mtd: Decimal
    # None until there is one complete month of transactions.
    burn_rate_monthly: Decimal | None
    alerts_count_open: int
    explain: dict[str, Explanation]


class CashPoint(BaseModel):
    date: date
    revenue: Decimal
    expense: Decimal
    net: Decimal


class CashflowOut(BaseModel):
    points: list[CashPoint]


class RunwayOut(BaseModel):
    status: Literal["BURNING", "NOT_BURNING", "OUT_OF_CASH", "NOT_ENOUGH_DATA", "WHOLE_BUSINESS_ONLY"]
    runway_days: int | None
    monthly_burn: Decimal | None
    cash_balance: Decimal
    months_used: int
    threshold_days: int
    alert: bool
    explain: Explanation


class AnalyticsRecomputeOut(BaseModel):
    ok: bool
    job_id: str
    status: str
    result: dict | None = None


class LocationBenchmarkTotalsOut(BaseModel):
    revenue: Decimal
    expense: Decimal
    net: Decimal


class LocationBenchmarkItemOut(BaseModel):
    location_id: uuid.UUID | None = None
    location_name: str
    transaction_count: int
    revenue: Decimal
    expense: Decimal
    net: Decimal
    margin_pct: Decimal | None = None
    revenue_share_pct: Decimal | None = None
    expense_share_pct: Decimal | None = None


class LocationBenchmarkOut(BaseModel):
    org_id: uuid.UUID
    from_date: date
    to_date: date
    totals: LocationBenchmarkTotalsOut
    locations: list[LocationBenchmarkItemOut]
