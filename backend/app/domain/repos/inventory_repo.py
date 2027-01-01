from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.models.inventory_item import InventoryItem
from app.domain.models.inventory_purchase_order import InventoryPurchaseOrder
from app.domain.models.inventory_stock_event import InventoryStockEvent
from app.domain.models.inventory_stock_level import InventoryStockLevel


def _location_filter(column, location_id: uuid.UUID | None):
    if location_id is None:
        return column.is_(None)
    return column == location_id


# One amount for each item in each place.
Quantities = dict[tuple[uuid.UUID, uuid.UUID | None], Decimal]


def _by_item_and_location(rows) -> Quantities:
    return {(item_id, location_id): Decimal(amount) for item_id, location_id, amount in rows}


class InventoryRepo:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def list_items(
        self,
        *,
        org_id: uuid.UUID,
        include_inactive: bool = False,
        location_id: uuid.UUID | None = None,
    ) -> list[InventoryItem]:
        query = select(InventoryItem).where(InventoryItem.org_id == org_id)
        if not include_inactive:
            query = query.where(InventoryItem.is_active.is_(True))
        if location_id is not None:
            query = query.where(InventoryItem.location_id == location_id)
        query = query.order_by(InventoryItem.name.asc())
        rows = await self.db.execute(query)
        return list(rows.scalars().all())

    async def get_item(self, *, org_id: uuid.UUID, item_id: uuid.UUID) -> InventoryItem | None:
        row = await self.db.execute(
            select(InventoryItem).where(InventoryItem.org_id == org_id, InventoryItem.id == item_id)
        )
        return row.scalar_one_or_none()

    async def get_item_by_sku(
        self, *, org_id: uuid.UUID, sku: str, location_id: uuid.UUID | None
    ) -> InventoryItem | None:
        row = await self.db.execute(
            select(InventoryItem).where(
                InventoryItem.org_id == org_id,
                InventoryItem.sku == sku,
                _location_filter(InventoryItem.location_id, location_id),
            )
        )
        return row.scalar_one_or_none()

    async def create_item(self, item: InventoryItem) -> InventoryItem:
        self.db.add(item)
        await self.db.flush()
        return item

    async def get_stock_level(
        self,
        *,
        org_id: uuid.UUID,
        item_id: uuid.UUID,
        location_id: uuid.UUID | None,
        for_update: bool = False,
    ) -> InventoryStockLevel | None:
        query = select(InventoryStockLevel).where(
            InventoryStockLevel.org_id == org_id,
            InventoryStockLevel.item_id == item_id,
            _location_filter(InventoryStockLevel.location_id, location_id),
        )
        if for_update:
            query = query.with_for_update()
        row = await self.db.execute(
            query.order_by(InventoryStockLevel.updated_at.desc(), InventoryStockLevel.id.desc())
        )
        matches = list(row.scalars().all())
        return matches[0] if matches else None

    async def upsert_stock_level(
        self,
        *,
        org_id: uuid.UUID,
        item_id: uuid.UUID,
        location_id: uuid.UUID | None,
        delta_qty: Decimal,
    ) -> InventoryStockLevel:
        stock = await self.get_stock_level(
            org_id=org_id,
            item_id=item_id,
            location_id=location_id,
            for_update=True,
        )
        if stock is None:
            stock = InventoryStockLevel(
                org_id=org_id,
                item_id=item_id,
                location_id=location_id,
                on_hand_qty=Decimal("0"),
                reserved_qty=Decimal("0"),
            )
        stock.on_hand_qty = Decimal(stock.on_hand_qty) + Decimal(delta_qty)
        self.db.add(stock)
        await self.db.flush()
        return stock

    async def create_stock_event(self, event: InventoryStockEvent) -> InventoryStockEvent:
        self.db.add(event)
        await self.db.flush()
        return event

    async def quantities_on_hand(self, *, org_id: uuid.UUID) -> Quantities:
        level = InventoryStockLevel
        rows = await self.db.execute(
            select(level.item_id, level.location_id, level.on_hand_qty)
            .distinct(level.item_id, level.location_id)
            .where(level.org_id == org_id)
            .order_by(level.item_id, level.location_id, level.updated_at.desc(), level.id.desc())
        )
        return _by_item_and_location(rows)

    async def quantities_used(self, *, org_id: uuid.UUID, from_dt: datetime, to_dt: datetime) -> Quantities:
        event = InventoryStockEvent
        rows = await self.db.execute(
            select(event.item_id, event.location_id, func.sum(-event.delta_qty))
            .where(
                event.org_id == org_id,
                event.delta_qty < 0,
                event.occurred_at >= from_dt,
                event.occurred_at <= to_dt,
            )
            .group_by(event.item_id, event.location_id)
        )
        return _by_item_and_location(rows)

    async def create_purchase_order(self, row: InventoryPurchaseOrder) -> InventoryPurchaseOrder:
        self.db.add(row)
        await self.db.flush()
        return row

    async def quantities_on_order(self, *, org_id: uuid.UUID, horizon_date: date) -> Quantities:
        order = InventoryPurchaseOrder
        rows = await self.db.execute(
            select(order.item_id, order.location_id, func.sum(order.quantity - order.received_qty))
            .where(
                order.org_id == org_id,
                order.status.in_(["OPEN", "PARTIAL"]),
                order.expected_date <= horizon_date,
                order.quantity > order.received_qty,
            )
            .group_by(order.item_id, order.location_id)
        )
        return _by_item_and_location(rows)
