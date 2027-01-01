"""The business's own calendar.

"Today", "this month" and an employee's work day belong to the business, not to the server.
At 1 am on 1 March in Karachi the server (UTC) still says 28 February.
"""
import uuid
from datetime import date, datetime, timezone, tzinfo
from zoneinfo import ZoneInfo, available_timezones

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.models.organization_setting import OrganizationSetting

DEFAULT_TIMEZONE = "UTC"


def is_valid_timezone(name: str) -> bool:
    return name in available_timezones()


def today_in(tz: tzinfo, now: datetime | None = None) -> date:
    return (now or datetime.now(tz=timezone.utc)).astimezone(tz).date()


async def org_timezone(db: AsyncSession, org_id: uuid.UUID) -> ZoneInfo:
    name = await db.scalar(select(OrganizationSetting.timezone).where(OrganizationSetting.org_id == org_id))
    return ZoneInfo(name or DEFAULT_TIMEZONE)


async def org_today(db: AsyncSession, org_id: uuid.UUID) -> date:
    return today_in(await org_timezone(db, org_id))


def month_start(day: date) -> date:
    return day.replace(day=1)


def add_months(day: date, months: int) -> date:
    """First day of the month that is `months` away from the month of `day`."""
    index = day.year * 12 + day.month - 1 + months
    return date(index // 12, index % 12 + 1, 1)
