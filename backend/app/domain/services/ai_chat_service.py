from __future__ import annotations

import uuid
from datetime import date, datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.business_time import org_today
from app.core.config import get_settings
from app.core.money import org_currency
from app.domain.models.ai_chat_message import AIChatMessage
from app.domain.models.ai_chat_session import AIChatSession
from app.domain.repos.ai_chat_repo import AIChatRepo
from app.domain.services.ai_action_service import AIActionService, may_act
from app.domain.services.ai_assistant import Assistant
from app.domain.services.ai_lookups import AILookups
from app.domain.services.ai_usage_service import AIUsageService
from app.domain.services.errors import NotFoundError
from app.domain.services.workforce_access_policy import can_view_pay
from app.infra.ai_providers import available_providers

DEFAULT_TITLE = "New AI chat"
HISTORY_MESSAGES = 6
HISTORY_CHARS = 1000


def _history(messages: list[AIChatMessage]) -> list[dict]:
    """The last few turns, so that "and last month?" makes sense. Figures that could not be verified stay out."""
    return [
        {"role": "user" if m.role == "USER" else "assistant", "content": m.content[:HISTORY_CHARS]}
        for m in messages
        if not m.grounding_violations
    ]


class AIChatService:
    def __init__(self, chat_repo: AIChatRepo, db: AsyncSession | None = None):
        self.chat_repo = chat_repo
        self.db = db

    async def create_session(
        self,
        *,
        org_id: uuid.UUID,
        actor_user_id: uuid.UUID,
        title: str | None = None,
    ) -> AIChatSession:
        normalized_title = (title or "").strip() or DEFAULT_TITLE
        return await self.chat_repo.create_session(
            AIChatSession(
                org_id=org_id,
                created_by_user_id=actor_user_id,
                title=normalized_title,
                last_activity_at=datetime.now(tz=timezone.utc),
            )
        )

    async def list_sessions(
        self,
        *,
        org_id: uuid.UUID,
        created_by_user_id: uuid.UUID | None = None,
        limit: int = 50,
    ) -> list[AIChatSession]:
        return await self.chat_repo.list_sessions(
            org_id=org_id,
            created_by_user_id=created_by_user_id,
            limit=limit,
        )

    async def get_session_with_messages(
        self,
        *,
        org_id: uuid.UUID,
        session_id: uuid.UUID,
        only_created_by: uuid.UUID | None = None,
        limit: int = 100,
    ) -> tuple[AIChatSession, list[AIChatMessage]]:
        session = await self.chat_repo.get_session(org_id=org_id, session_id=session_id)
        if session is None or only_created_by not in {None, session.created_by_user_id}:
            raise NotFoundError("AI chat session not found")
        messages = await self.chat_repo.list_messages(org_id=org_id, session_id=session_id, limit=limit)
        return session, messages

    async def chat(
        self,
        *,
        org_id: uuid.UUID,
        session_id: uuid.UUID,
        actor_user_id: uuid.UUID,
        role: str,
        message: str,
        from_date: date,
        to_date: date,
        country: str | None = None,
    ) -> AIChatMessage:
        """Commits before it asks the AI, so the question is kept and counted whatever happens next."""
        include_pay = can_view_pay(role)
        session, earlier = await self.get_session_with_messages(
            org_id=org_id,
            session_id=session_id,
            only_created_by=None if include_pay else actor_user_id,
            limit=HISTORY_MESSAGES,
        )
        question = message.strip()
        await self.chat_repo.create_message(
            AIChatMessage(
                session_id=session_id,
                org_id=org_id,
                created_by_user_id=actor_user_id,
                role="USER",
                content=question,
                fallback_used=False,
                grounding_violations=[],
                sources=[],
            )
        )
        if session.title == DEFAULT_TITLE:
            session.title = question.splitlines()[0][:80]
        await self.chat_repo.touch_session(session=session, at=datetime.now(tz=timezone.utc))

        lookups = AILookups(
            self.db,
            org_id=org_id,
            currency=await org_currency(self.db, org_id),
            today=await org_today(self.db, org_id),
            from_date=from_date,
            to_date=to_date,
            include_pay=include_pay,
        )
        actions = AIActionService(self.db, org_id)
        providers = available_providers(country=country)
        if providers and not await AIUsageService(self.db).take_ai_answer():
            providers = []
        await self.db.commit()

        answer = await Assistant(
            lookups,
            actions if may_act(role) else None,
            providers,
            before_waiting=self.db.commit,
            timeout=float(get_settings().ai_timeout_seconds),
        ).answer(question, _history(earlier))

        reply = await self.chat_repo.create_message(
            AIChatMessage(
                session_id=session_id,
                org_id=org_id,
                created_by_user_id=None,
                role="ASSISTANT",
                content=answer.text,
                fallback_used=answer.model is None,
                grounding_violations=answer.unverified,
                sources=answer.sources,
                model=answer.model,
            )
        )
        actions.store(reply, answer.suggestions)
        return reply
