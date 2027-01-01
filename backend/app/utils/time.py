from datetime import UTC, date, datetime


def utc_now() -> datetime:
    return datetime.now(tz=UTC)


def month_start(d: date) -> date:
    return date(d.year, d.month, 1)
