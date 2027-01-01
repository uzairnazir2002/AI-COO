from datetime import date
from decimal import Decimal


class FakeLedger:
    """Stands in for AnalyticsRepo: starting cash plus monthly totals. The real queries are tested in
    test_business_numbers.py."""

    def __init__(self, months, starting=0):
        self.months = {date(2026, m, 1): (Decimal(r), Decimal(e)) for m, (r, e) in months.items()}
        self.starting = Decimal(starting)

    async def today(self, org_id):
        return date(2026, 7, 15)

    async def starting_cash(self, org_id):
        return self.starting

    async def totals(self, org_id, *, to_date, from_date=None, location_id=None):
        rows = [v for k, v in self.months.items() if (from_date is None or k >= from_date) and k <= to_date]
        return sum((r for r, _ in rows), Decimal(0)), sum((e for _, e in rows), Decimal(0))

    async def first_transaction_date(self, org_id, *, location_id=None):
        return min(self.months, default=None)

    async def totals_by_month(self, org_id, *, from_month, before_month, location_id=None):
        return {k: v for k, v in self.months.items() if from_month <= k < before_month}

    async def alerts_open_count(self, org_id, *, location_id=None):
        return 3

    async def runway_threshold_days(self, org_id):
        return 60


class FakeAlertRefreshService:
    def __init__(self, _repo):
        pass

    async def enqueue_recalc(self, **_kwargs):
        return None


async def ignore_cache_delete(_prefix):
    return None
