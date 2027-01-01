import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import and_, case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.business_time import org_today
from app.domain.models.alert import Alert
from app.domain.models.location import Location
from app.domain.models.organization_setting import OrganizationSetting
from app.domain.models.transaction import Transaction

_REVENUE = func.coalesce(
    func.sum(case((Transaction.type == "REVENUE", Transaction.amount), else_=0)), 0
).label("revenue")
_EXPENSE = func.coalesce(
    func.sum(case((Transaction.type == "EXPENSE", Transaction.amount), else_=0)), 0
).label("expense")


class AnalyticsRepo:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def today(self, org_id: uuid.UUID) -> date:
        return await org_today(self.db, org_id)

    async def starting_cash(self, org_id: uuid.UUID) -> Decimal:
        value = await self.db.scalar(
            select(OrganizationSetting.starting_cash).where(OrganizationSetting.org_id == org_id)
        )
        return Decimal(value or 0)

    async def totals(
        self,
        org_id: uuid.UUID,
        *,
        from_date: date | None = None,
        to_date: date,
        location_id: uuid.UUID | None = None,
    ) -> tuple[Decimal, Decimal]:
        """Revenue and expenses dated from `from_date` (or the very beginning) up to and including `to_date`."""
        filters = [Transaction.org_id == org_id, Transaction.date <= to_date]
        if from_date is not None:
            filters.append(Transaction.date >= from_date)
        if location_id is not None:
            filters.append(Transaction.location_id == location_id)
        row = (await self.db.execute(select(_REVENUE, _EXPENSE).where(*filters))).one()
        return Decimal(row.revenue), Decimal(row.expense)

    async def first_transaction_date(
        self, org_id: uuid.UUID, *, location_id: uuid.UUID | None = None
    ) -> date | None:
        filters = [Transaction.org_id == org_id]
        if location_id is not None:
            filters.append(Transaction.location_id == location_id)
        return await self.db.scalar(select(func.min(Transaction.date)).where(*filters))

    async def totals_by_month(
        self,
        org_id: uuid.UUID,
        *,
        from_month: date,
        before_month: date,
        location_id: uuid.UUID | None = None,
    ) -> dict[date, tuple[Decimal, Decimal]]:
        """Revenue and expenses per calendar month. Months without transactions are left out."""
        month = func.date_trunc("month", Transaction.date).label("month")
        filters = [
            Transaction.org_id == org_id,
            Transaction.date >= from_month,
            Transaction.date < before_month,
        ]
        if location_id is not None:
            filters.append(Transaction.location_id == location_id)
        rows = await self.db.execute(select(month, _REVENUE, _EXPENSE).where(*filters).group_by(month))
        return {row.month.date(): (Decimal(row.revenue), Decimal(row.expense)) for row in rows}

    async def alerts_open_count(self, org_id: uuid.UUID, *, location_id: uuid.UUID | None = None) -> int:
        filters = [Alert.org_id == org_id, Alert.status == "OPEN"]
        if location_id is not None:
            filters.append(Alert.location_id == location_id)
        return int(await self.db.scalar(select(func.count()).select_from(Alert).where(*filters)) or 0)

    async def location_benchmark(self, org_id: uuid.UUID, from_date: date, to_date: date) -> dict:
        rows = await self.db.execute(
            select(
                Transaction.location_id.label("location_id"),
                func.coalesce(Location.name, "Unassigned").label("location_name"),
                func.coalesce(
                    func.sum(case((Transaction.type == "REVENUE", Transaction.amount), else_=0)),
                    0,
                ).label("revenue"),
                func.coalesce(
                    func.sum(case((Transaction.type == "EXPENSE", Transaction.amount), else_=0)),
                    0,
                ).label("expense"),
                func.count(Transaction.id).label("transaction_count"),
            )
            .select_from(Transaction)
            .outerjoin(Location, and_(Location.id == Transaction.location_id, Location.org_id == org_id))
            .where(
                Transaction.org_id == org_id,
                Transaction.date >= from_date,
                Transaction.date <= to_date,
            )
            .group_by(Transaction.location_id, Location.name)
            .order_by(func.coalesce(func.sum(Transaction.amount), 0).desc())
        )

        items: list[dict] = []
        total_revenue = Decimal("0")
        total_expense = Decimal("0")
        for row in rows:
            revenue = Decimal(str(row.revenue or 0))
            expense = Decimal(str(row.expense or 0))
            net = revenue - expense
            total_revenue += revenue
            total_expense += expense
            margin_pct = ((net / revenue) * Decimal("100")) if revenue > 0 else None
            items.append(
                {
                    "location_id": row.location_id,
                    "location_name": row.location_name,
                    "transaction_count": int(row.transaction_count or 0),
                    "revenue": revenue,
                    "expense": expense,
                    "net": net,
                    "margin_pct": margin_pct,
                }
            )

        for item in items:
            item["revenue_share_pct"] = (
                (item["revenue"] / total_revenue * Decimal("100")) if total_revenue > 0 else None
            )
            item["expense_share_pct"] = (
                (item["expense"] / total_expense * Decimal("100")) if total_expense > 0 else None
            )

        return {
            "org_id": org_id,
            "from_date": from_date,
            "to_date": to_date,
            "totals": {
                "revenue": total_revenue,
                "expense": total_expense,
                "net": total_revenue - total_expense,
            },
            "locations": items,
        }

    async def runway_threshold_days(self, org_id: uuid.UUID) -> int:
        threshold = await self.db.scalar(
            select(OrganizationSetting.runway_alert_threshold_days).where(OrganizationSetting.org_id == org_id)
        )
        return int(threshold or 60)

    async def transaction_month_starts(
        self,
        org_id: uuid.UUID,
        *,
        location_id: uuid.UUID | None = None,
    ) -> list[date]:
        filters = [Transaction.org_id == org_id]
        if location_id is not None:
            filters.append(Transaction.location_id == location_id)
        q = await self.db.execute(
            select(func.date_trunc("month", Transaction.date))
            .where(and_(*filters))
            .group_by(func.date_trunc("month", Transaction.date))
            .order_by(func.date_trunc("month", Transaction.date))
        )
        return [row[0].date() for row in q.all()]
