import asyncio
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_org_context, require_roles
from app.core.config import get_settings
from app.core.money import org_currency
from app.db.session import get_db
from app.domain.models.user import User
from app.domain.repos.ai_chat_repo import AIChatRepo
from app.domain.repos.alerts_repo import AlertRepo
from app.domain.repos.analytics_repo import AnalyticsRepo
from app.domain.repos.audit_repo import AuditRepo
from app.domain.repos.plan_repo import PlanRepo
from app.domain.schemas.ai import (
    AIActionDecisionIn,
    AIActionOut,
    AIChatMessageOut,
    AIChatOut,
    AIChatRequest,
    AIChatSessionCreateIn,
    AIChatSessionDetailOut,
    AIChatSessionOut,
    AIChatStatusOut,
    AIHealthOut,
    AIProviderHealthOut,
    AISummaryOut,
    AISummaryRequest,
)
from app.domain.services.ai_action_service import AIActionService, may_act
from app.domain.services.ai_chat_service import AIChatService
from app.domain.services.ai_service import AIService
from app.domain.services.ai_usage_service import AIUsageService
from app.domain.services.analytics_service import AnalyticsService, kpis_for_ai
from app.domain.services.errors import NotFoundError
from app.domain.services.read_cache_service import (
    ai_summary_cache_key,
    alerts_cache_prefix,
    analytics_summary_cache_prefix,
    cache_delete_prefix,
    cache_get_json,
    cache_set_json,
)
from app.domain.services.usage_service import METRIC_AI_SUMMARIES, UsageService
from app.domain.services.workforce_access_policy import can_view_pay
from app.domain.services.workforce_intelligence_service import WorkforceIntelligenceService
from app.infra.ai_client import generate_summary_stub, get_ai_provider_health
from app.infra.ai_providers import available_providers

router = APIRouter()

SUMMARY_CACHE_SECONDS = 24 * 3600
SUMMARY_RETRY_SECONDS = 600


def _visitor_country(request: Request) -> str | None:
    header = get_settings().ai_country_header
    return request.headers.get(header) if header else None


def _message_out(message, actions: list) -> AIChatMessageOut:
    out = AIChatMessageOut.model_validate(message, from_attributes=True)
    out.actions = [AIActionOut.model_validate(action) for action in actions]
    return out


@router.get("/health", response_model=AIHealthOut)
async def ai_health(
    org_id: uuid.UUID = Query(...),
    live_check: bool = Query(default=False),
    user: User = Depends(get_current_user),
    _: object = Depends(require_roles("OWNER", "EDITOR")),
    db: AsyncSession = Depends(get_db),
):
    await get_org_context(org_id=org_id, user=user, db=db)
    provider = AIProviderHealthOut.model_validate(
        await asyncio.to_thread(get_ai_provider_health, live_check=live_check)
    )

    fallback_ready = True
    try:
        generate_summary_stub({"kpis": {}, "alerts": []})
    except Exception:
        fallback_ready = False

    return AIHealthOut(provider=provider, fallback_ready=fallback_ready)


@router.post("/summary", response_model=AISummaryOut)
async def ai_summary(body: AISummaryRequest, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    ctx = await get_org_context(org_id=body.org_id, user=user, db=db)
    summary = await AnalyticsService(AnalyticsRepo(db)).summary(body.org_id, body.from_date, body.to_date)
    alerts = await AlertRepo(db).list_alerts(body.org_id, "OPEN")
    wf = WorkforceIntelligenceService(db)
    dash = await wf.dashboard_intelligence(org_id=body.org_id, as_of=body.to_date)
    rep = await wf.reports_summary(org_id=body.org_id, from_date=body.from_date, to_date=body.to_date)
    if not can_view_pay(ctx.role):
        rep = rep.without_pay()
    metrics = {
        "currency": await org_currency(db, body.org_id),
        "kpis": kpis_for_ai(summary),
        "alerts": [{"title": a.title, "severity": a.severity} for a in alerts],
        "workforce": {
            "dashboard": dash.model_dump(mode="json"),
            "reports": rep.model_dump(mode="json"),
        },
    }
    # Every visit to the dashboard asks for this. The same figures give the same summary, so it is written once.
    key = ai_summary_cache_key(body.org_id, metrics)
    if cached := await cache_get_json(key):
        return cached
    await UsageService(PlanRepo(db)).consume(body.org_id, METRIC_AI_SUMMARIES, delta=1)
    if get_settings().ai_provider.strip().lower() != "stub" and not await AIUsageService(db).take_ai_answer():
        result = AISummaryOut(summary_json=generate_summary_stub(metrics), fallback_used=True)
    else:
        await db.commit()
        result = await AIService().summary(metrics)
    await db.commit()
    # When the AI could not answer, it is tried again a little later instead of on every page view.
    seconds = SUMMARY_RETRY_SECONDS if result.fallback_used else SUMMARY_CACHE_SECONDS
    await cache_set_json(key, result.model_dump(mode="json"), seconds)
    return result


@router.post("/chat/sessions", response_model=AIChatSessionOut)
async def create_ai_chat_session(
    body: AIChatSessionCreateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_org_context(org_id=body.org_id, user=user, db=db)
    session = await AIChatService(AIChatRepo(db), db).create_session(
        org_id=body.org_id,
        actor_user_id=user.id,
        title=body.title,
    )
    await AuditRepo(db).log(
        user.id,
        body.org_id,
        "ai.chat.session.create",
        "ai_chat_session",
        str(session.id),
        {"title": session.title},
    )
    await db.commit()
    return AIChatSessionOut.model_validate(session, from_attributes=True)


@router.get("/chat/sessions", response_model=list[AIChatSessionOut])
async def list_ai_chat_sessions(
    org_id: uuid.UUID = Query(...),
    mine_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ctx = await get_org_context(org_id=org_id, user=user, db=db)
    # Colleagues' chats can discuss pay, so people who may not see pay only get their own.
    own_only = mine_only or not can_view_pay(ctx.role)
    sessions = await AIChatService(AIChatRepo(db), db).list_sessions(
        org_id=org_id,
        created_by_user_id=user.id if own_only else None,
        limit=limit,
    )
    return [AIChatSessionOut.model_validate(session, from_attributes=True) for session in sessions]


@router.get("/chat/sessions/{session_id}", response_model=AIChatSessionDetailOut)
async def get_ai_chat_session(
    session_id: uuid.UUID,
    org_id: uuid.UUID = Query(...),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ctx = await get_org_context(org_id=org_id, user=user, db=db)
    svc = AIChatService(AIChatRepo(db), db)
    try:
        session, messages = await svc.get_session_with_messages(
            org_id=org_id,
            session_id=session_id,
            only_created_by=None if can_view_pay(ctx.role) else user.id,
        )
    except NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    actions = await AIActionService(db, org_id).for_messages([message.id for message in messages])
    return AIChatSessionDetailOut(
        session=AIChatSessionOut.model_validate(session, from_attributes=True),
        messages=[_message_out(message, actions.get(message.id, [])) for message in messages],
    )


@router.get("/chat/status", response_model=AIChatStatusOut)
async def ai_chat_status(
    request: Request,
    org_id: uuid.UUID = Query(...),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_org_context(org_id=org_id, user=user, db=db)
    providers = available_providers(country=_visitor_country(request))
    return AIChatStatusOut(
        services=[provider.label for provider in providers],
        google_may_use_data=not get_settings().ai_gemini_paid and any(p.name == "gemini" for p in providers),
        questions_left=await AIUsageService(db).questions_left(user.id),
        daily_limit=get_settings().ai_daily_questions_per_user,
    )


@router.post("/actions/{action_id}/decision", response_model=AIActionOut)
async def decide_ai_action(
    action_id: uuid.UUID,
    body: AIActionDecisionIn,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ctx = await get_org_context(org_id=body.org_id, user=user, db=db)
    if not may_act(ctx.role):
        raise HTTPException(status_code=403, detail="Forbidden")
    action = await AIActionService(db, body.org_id).decide(
        action_id,
        user_id=user.id,
        approve=body.approve,
        request_id=getattr(request.state, "request_id", None),
    )
    await db.commit()
    if body.approve:
        await cache_delete_prefix(alerts_cache_prefix(body.org_id))
        await cache_delete_prefix(analytics_summary_cache_prefix(body.org_id))
    return AIActionOut.model_validate(action)


@router.post("/chat", response_model=AIChatOut)
async def ai_chat(
    body: AIChatRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ctx = await get_org_context(org_id=body.org_id, user=user, db=db)
    await UsageService(PlanRepo(db)).consume(body.org_id, METRIC_AI_SUMMARIES, delta=1)
    await AIUsageService(db).take_user_question(user.id)
    if visitor := getattr(user, "demo_visitor", None):
        await AIUsageService(db).take_visitor_question(visitor)
    try:
        message = await AIChatService(AIChatRepo(db), db).chat(
            org_id=body.org_id,
            session_id=body.session_id,
            actor_user_id=user.id,
            role=ctx.role,
            message=body.message,
            from_date=body.from_date,
            to_date=body.to_date,
            country=_visitor_country(request),
        )
    except NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    await AuditRepo(db).log(
        user.id,
        body.org_id,
        "ai.chat.message.create",
        "ai_chat_session",
        str(body.session_id),
        {
            "assistant_message_id": str(message.id),
            "fallback_used": message.fallback_used,
            "model": message.model,
        },
    )
    await db.commit()
    actions = await AIActionService(db, body.org_id).for_messages([message.id])
    return AIChatOut(session_id=body.session_id, message=_message_out(message, actions.get(message.id, [])))
