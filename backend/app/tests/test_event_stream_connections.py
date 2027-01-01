import json
import uuid
from datetime import date
from unittest.mock import AsyncMock

import pytest

from app.api.v1 import events


@pytest.mark.asyncio
async def test_stream_gives_its_connection_back_between_updates(monkeypatch):
    """An open tab must not hold a database connection while it waits for the next update."""
    monkeypatch.setattr(events, "get_org_context", AsyncMock())
    monkeypatch.setattr(events, "org_today", AsyncMock(return_value=date(2026, 12, 31)))
    monkeypatch.setattr(events.AnalyticsService, "summary", AsyncMock())
    monkeypatch.setattr(events.AlertRepo, "list_alerts", AsyncMock(return_value=[]))
    monkeypatch.setattr(events, "kpis_for_ai", lambda summary: {})
    db = AsyncMock()

    response = await events.stream_updates(org_id=uuid.uuid4(), interval_seconds=10, user=None, db=db)
    first = await anext(response.body_iterator)

    assert json.loads(first.split("data: ")[1])["open_alerts"] == 0
    db.close.assert_awaited_once()
    await response.body_iterator.aclose()
