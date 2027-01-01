import uuid
from datetime import date

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.models.forecast import Forecast


class ForecastRepo:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def list_from(self, org_id: uuid.UUID, first_month: date) -> list[Forecast]:
        q = await self.db.execute(select(Forecast).where(Forecast.org_id == org_id, Forecast.month >= first_month))
        return list(q.scalars().all())

    async def get_one(self, org_id: uuid.UUID, month: date, scenario: str) -> Forecast | None:
        q = await self.db.execute(
            select(Forecast).where(Forecast.org_id == org_id, Forecast.month == month, Forecast.scenario == scenario)
        )
        return q.scalar_one_or_none()

    async def save(self, forecast: Forecast) -> Forecast:
        self.db.add(forecast)
        await self.db.flush()
        return forecast

    async def delete_one(self, org_id: uuid.UUID, month: date, scenario: str) -> bool:
        result = await self.db.execute(
            delete(Forecast).where(Forecast.org_id == org_id, Forecast.month == month, Forecast.scenario == scenario)
        )
        return bool(result.rowcount)

    async def delete_calculated(self, org_id: uuid.UUID) -> int:
        # A JSONB column can hold SQL NULL or JSON null; both mean "no override".
        result = await self.db.execute(
            delete(Forecast).where(
                Forecast.org_id == org_id,
                func.coalesce(func.jsonb_typeof(Forecast.overrides), "null") == "null",
            )
        )
        return int(result.rowcount or 0)
