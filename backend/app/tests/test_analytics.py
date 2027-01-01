import json
from datetime import date
from decimal import Decimal

import pytest

from app.domain.services.analytics_service import AnalyticsService, kpis_for_ai
from app.tests.fakes import FakeLedger


@pytest.mark.asyncio
async def test_summary_calc():
    ledger = FakeLedger({6: (1000, 1200), 7: (500, 100)}, starting=5200)
    out = await AnalyticsService(ledger).summary("org", date(2026, 6, 1), date(2026, 7, 15))
    assert (out["revenue"], out["expenses"], out["net_profit"]) == (1500, 1300, 200)
    assert out["net_profit_mtd"] == 400
    assert out["burn_rate_monthly"] == Decimal("200.00")
    assert out["cash_balance"] == 5400


@pytest.mark.asyncio
async def test_numbers_can_be_sent_to_the_ai_and_unknown_ones_are_left_out():
    out = await AnalyticsService(FakeLedger({7: (500, 100)})).summary("org", date(2026, 7, 1), date(2026, 7, 15))
    kpis = json.loads(json.dumps(kpis_for_ai(out)))
    assert kpis["revenue"] == "500"
    assert "burn_rate_monthly" not in kpis and "explain" not in kpis
