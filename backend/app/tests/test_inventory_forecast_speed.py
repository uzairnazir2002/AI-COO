"""The stock forecast on a real database: right amounts, and the same number of queries for one item or many."""
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import event

from app.domain.models.location import Location
from app.domain.models.organization import Organization
from app.domain.models.user import User
from app.domain.repos.inventory_repo import InventoryRepo
from app.domain.services.inventory_service import InventoryService


async def _add_item(service, org_id, user_id, name, location_id=None):
    item = await service.create_item(
        org_id=org_id, actor_user_id=user_id, sku=name, name=name, unit_cost=Decimal("2"), reorder_point=Decimal("0"),
        location_id=location_id,
    )
    moves = (("INBOUND", "100", 3), ("OUTBOUND", "60", 2), ("OUTBOUND", "10", 40))
    for kind, quantity, days_ago in moves:
        await service.record_stock_event(
            org_id=org_id, actor_user_id=user_id, item_id=item.id, event_type=kind, quantity=Decimal(quantity),
            occurred_at=datetime.now(tz=UTC) - timedelta(days=days_ago), location_id=location_id,
        )
    await service.create_purchase_order(
        org_id=org_id, actor_user_id=user_id, item_id=item.id, quantity=Decimal("5"), unit_cost=None,
        expected_date=datetime.now(tz=UTC).date() + timedelta(days=5), status="OPEN", external_ref=None,
        location_id=location_id,
    )


async def test_stock_forecast_is_right_and_does_not_slow_down_with_more_items(db):
    user = User(email=f"stock-{uuid.uuid4().hex}@example.com", password_hash="x")
    org = Organization(name="Stock test")
    db.add_all([user, org])
    await db.flush()
    shop = Location(org_id=org.id, created_by_user_id=user.id, name="Shop", code="SHOP")
    db.add(shop)
    await db.flush()
    service = InventoryService(InventoryRepo(db))
    queries = []
    connection = (await db.connection()).sync_connection

    def count(_conn, _cursor, statement, *_rest):
        queries.append(statement)

    async def forecast(**kwargs):
        queries.clear()
        event.listen(connection, "before_cursor_execute", count)
        try:
            return await service.forecast(org_id=org.id, **kwargs), len(queries)
        finally:
            event.remove(connection, "before_cursor_execute", count)

    await _add_item(service, org.id, user.id, "ITEM-0")
    _, for_one = await forecast()
    for number in range(1, 6):
        await _add_item(service, org.id, user.id, f"ITEM-{number}", shop.id if number == 5 else None)
    result, for_many = await forecast()

    assert for_many == for_one
    assert len(result["items"]) == 6
    for line in result["items"]:
        assert line.on_hand_qty == Decimal("30.000")  # 100 in, 60 and 10 out
        assert line.units_per_day == Decimal("2.0000")  # only the 60 is within 30 days
        assert line.inbound_open_qty == Decimal("5.000")
    only_shop, _ = await forecast(location_id=shop.id)
    assert [line.sku for line in only_shop["items"]] == ["ITEM-5"]
    assert only_shop["items"][0].on_hand_qty == Decimal("30.000")
