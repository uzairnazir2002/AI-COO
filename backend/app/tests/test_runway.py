from decimal import Decimal

import pytest

from app.domain.services.analytics_service import AnalyticsService
from app.tests.fakes import FakeLedger


@pytest.mark.asyncio
async def test_runway_uses_the_average_loss_of_complete_months():
    ledger = FakeLedger({4: (1000, 1600), 5: (1000, 2000), 6: (1200, 1700)}, starting=8100)
    out = await AnalyticsService(ledger).runway("org")
    assert out["monthly_burn"] == Decimal("700.00")
    assert out["runway_days"] == 257  # 6000 / 700 x 30
    assert out["alert"] is False


@pytest.mark.asyncio
async def test_runway_is_not_cut_short_by_rounding():
    """A loss of 2000 over 3 months is 666.67 a month, and 8000 of cash lasts 360 days, not 359."""
    ledger = FakeLedger({4: (0, 1000), 5: (0, 1000), 6: (0, 0)}, starting=10000)
    assert (await AnalyticsService(ledger).runway("org"))["runway_days"] == 360
