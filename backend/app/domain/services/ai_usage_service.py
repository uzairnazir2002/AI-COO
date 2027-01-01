"""Daily question limits. They protect the free AI allowance: one visitor can't use up everyone's day."""
import uuid
from datetime import date, datetime, timezone

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.domain.models.ai_daily_usage import AIDailyUsage
from app.domain.services.errors import LimitExceededError

APP_SCOPE = "app"


def _user_scope(user_id: uuid.UUID) -> str:
    return f"user:{user_id}"


class AIUsageService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.settings = get_settings()

    @staticmethod
    def _today() -> date:
        return datetime.now(tz=timezone.utc).date()

    async def _take(self, scope: str, limit: int) -> bool:
        """Count one more, in a single statement, so that questions sent at the same moment can't pass the limit."""
        if limit <= 0:
            return False
        statement = (
            insert(AIDailyUsage)
            .values(day=self._today(), scope=scope, used=1)
            .on_conflict_do_update(
                index_elements=[AIDailyUsage.day, AIDailyUsage.scope],
                set_={"used": AIDailyUsage.used + 1},
                where=AIDailyUsage.used < limit,
            )
            .returning(AIDailyUsage.used)
        )
        return await self.db.scalar(statement) is not None

    async def take_user_question(self, user_id: uuid.UUID) -> None:
        limit = self.settings.ai_daily_questions_per_user
        if not await self._take(_user_scope(user_id), limit):
            raise LimitExceededError(
                f"You have used all {limit} questions for today. You can ask again tomorrow (the day starts at 00:00 UTC)."
            )

    async def take_visitor_question(self, visitor: str) -> None:
        """Demo accounts are free to make, so their questions are also counted per visitor."""
        limit = self.settings.ai_daily_questions_per_user
        if not await self._take(f"visitor:{visitor}", limit):
            raise LimitExceededError(f"You have used all {limit} demo questions for today. You can ask again tomorrow.")

    async def take_demo_start(self, visitor: str) -> None:
        if not await self._take(f"demo:{visitor}", self.settings.demo_starts_per_visitor):
            raise LimitExceededError("You have started the demo many times today. Please try again tomorrow.")

    async def take_ai_answer(self) -> bool:
        """False when the whole app has used its AI answers for today; plain answers still work."""
        return await self._take(APP_SCOPE, self.settings.ai_daily_questions_total)

    async def questions_left(self, user_id: uuid.UUID) -> int:
        used = await self.db.scalar(
            select(AIDailyUsage.used).where(
                AIDailyUsage.day == self._today(), AIDailyUsage.scope == _user_scope(user_id)
            )
        )
        return max(0, self.settings.ai_daily_questions_per_user - (used or 0))
