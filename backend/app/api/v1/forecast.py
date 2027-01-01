import uuid
from datetime import date, datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_org_context
from app.db.session import get_db
from app.domain.models.user import User
from app.domain.repos.analytics_repo import AnalyticsRepo
from app.domain.repos.audit_repo import AuditRepo
from app.domain.repos.forecast_repo import ForecastRepo
from app.domain.schemas.forecast import ForecastOut, ForecastOverrideIn, ForecastPoint
from app.domain.services.forecast_service import ForecastService

router = APIRouter()


async def _require_editor(org_id: uuid.UUID, user: User, db: AsyncSession) -> None:
    ctx = await get_org_context(org_id=org_id, user=user, db=db)
    if ctx.role not in {"OWNER", "EDITOR"}:
        raise HTTPException(status_code=403, detail="Forbidden")


@router.get("", response_model=ForecastOut)
async def get_forecast(
    org_id: uuid.UUID = Query(...),
    months: int = Query(default=3, ge=1, le=24),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_org_context(org_id=org_id, user=user, db=db)
    result = await ForecastService(ForecastRepo(db), AnalyticsRepo(db)).forecast(org_id, months)
    scenarios: dict[str, list[ForecastPoint]] = {"base": [], "high": [], "low": []}
    for row in result.rows:
        scenarios[row.scenario.lower()].append(ForecastPoint.model_validate(row))
    return ForecastOut(
        scenarios=scenarios,
        generated_at=datetime.now(tz=timezone.utc),
        cash_today=result.cash_today,
        months_used=result.months_used,
        enough_data=result.enough_data,
        explain=result.explain,
    )


@router.post("/override")
async def override_forecast(
    body: ForecastOverrideIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _require_editor(body.org_id, user, db)
    try:
        await ForecastService(ForecastRepo(db), AnalyticsRepo(db)).override(
            body.org_id, body.month, body.scenario, body.revenue_override, body.expense_override
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    await AuditRepo(db).log(
        user.id,
        body.org_id,
        "forecast.override",
        "forecast",
        f"{body.month.isoformat()}:{body.scenario}",
        body.model_dump(mode="json", exclude={"org_id"}),
    )
    await db.commit()
    return {"ok": True}


@router.delete("/override")
async def clear_forecast_override(
    org_id: uuid.UUID = Query(...),
    month: date = Query(...),
    scenario: Literal["BASE", "HIGH", "LOW"] = Query(...),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _require_editor(org_id, user, db)
    try:
        removed = await ForecastService(ForecastRepo(db), AnalyticsRepo(db)).clear_override(org_id, month, scenario)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if removed:
        await AuditRepo(db).log(
            user.id, org_id, "forecast.override.clear", "forecast", f"{month.isoformat()}:{scenario}", {}
        )
    await db.commit()
    return {"ok": removed}
