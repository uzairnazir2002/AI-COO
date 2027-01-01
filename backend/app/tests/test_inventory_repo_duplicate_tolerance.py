import uuid
from datetime import UTC, datetime
from decimal import Decimal
from types import SimpleNamespace

import pytest

from app.domain.repos.inventory_repo import InventoryRepo


class _FakeScalarResult:
    def __init__(self, rows):
        self._rows = rows

    def all(self):
        return self._rows


class _FakeExecuteResult:
    def __init__(self, rows):
        self._rows = rows

    def scalars(self):
        return _FakeScalarResult(self._rows)


class _FakeSession:
    def __init__(self, rows):
        self.rows = rows
        self.added = []

    async def execute(self, _query):
        return _FakeExecuteResult(self.rows)

    def add(self, row):
        self.added.append(row)

    async def flush(self):
        return None


@pytest.mark.asyncio
async def test_get_stock_level_tolerates_duplicate_rows():
    org_id = uuid.uuid4()
    item_id = uuid.uuid4()
    rows = [
        SimpleNamespace(id=uuid.uuid4(), on_hand_qty=Decimal("10"), updated_at=datetime.now(tz=UTC)),
        SimpleNamespace(id=uuid.uuid4(), on_hand_qty=Decimal("12"), updated_at=datetime.now(tz=UTC)),
    ]
    repo = InventoryRepo(_FakeSession(rows))

    out = await repo.get_stock_level(org_id=org_id, item_id=item_id, location_id=None)

    assert out is rows[0]
