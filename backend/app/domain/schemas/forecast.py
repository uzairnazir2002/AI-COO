import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.domain.schemas.analytics import Explanation


class ForecastPoint(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    month: date
    revenue_pred: Decimal
    expense_pred: Decimal
    confidence_low: Decimal
    confidence_high: Decimal
    revenue_calculated: Decimal
    expense_calculated: Decimal
    revenue_override: Decimal | None
    expense_override: Decimal | None


class ForecastOut(BaseModel):
    scenarios: dict[str, list[ForecastPoint]]
    generated_at: datetime
    cash_today: Decimal
    months_used: int
    enough_data: bool
    explain: Explanation


class ForecastOverrideIn(BaseModel):
    org_id: uuid.UUID
    month: date
    revenue_override: Decimal | None = Field(default=None, ge=0, lt=Decimal("1e12"))
    expense_override: Decimal | None = Field(default=None, ge=0, lt=Decimal("1e12"))
    scenario: Literal["BASE", "HIGH", "LOW"]
