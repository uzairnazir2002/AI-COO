from datetime import date

from sqlalchemy import Date, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AIDailyUsage(Base):
    """Questions asked per UTC day, for one user ("user:<id>") or for the whole app ("app")."""

    __tablename__ = "ai_daily_usage"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    scope: Mapped[str] = mapped_column(String(64), primary_key=True)
    used: Mapped[int] = mapped_column(Integer, nullable=False)
