"""Changes the assistant may suggest. It can only write a suggestion down; a person approves it, and only then is
it done, with the same checks and the same audit log as when that person does it on the normal page."""
import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from pydantic import Field, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.business_time import add_months, month_start, org_today
from app.domain.models.ai_action import AIAction
from app.domain.models.ai_chat_message import AIChatMessage
from app.domain.repos.alerts_repo import AlertRepo
from app.domain.repos.analytics_repo import AnalyticsRepo
from app.domain.repos.audit_repo import AuditRepo
from app.domain.repos.budget_repo import BudgetRepo
from app.domain.repos.forecast_repo import ForecastRepo
from app.domain.repos.job_repo import JobRepo
from app.domain.services.ai_lookups import LookupArgs, parse_args, tool_schema
from app.domain.services.alerts_refresh_service import AlertRefreshService
from app.domain.services.alerts_service import AlertsService
from app.domain.services.budget_service import BudgetService
from app.domain.services.errors import ConflictError, NotFoundError
from app.domain.services.forecast_service import ForecastService

EXPIRES_AFTER = timedelta(days=7)
MAX_PER_ANSWER = 3
_MAX_AMOUNT = Decimal("999999999999.99")

SET_BUDGET = "SET_BUDGET"
DISMISS_ALERT = "DISMISS_ALERT"
SET_FORECAST = "SET_FORECAST"


def may_act(role: str) -> bool:
    """The same people who may change budgets, forecasts and alerts on the normal pages."""
    return role in {"OWNER", "EDITOR"}


class _Suggestion(LookupArgs):
    reason: str = Field(description="One short sentence: why this helps")

    @field_validator("reason")
    @classmethod
    def _short_reason(cls, value: str) -> str:
        return value.strip()[:500]


class BudgetArgs(_Suggestion):
    category: str = Field(min_length=1, max_length=120, description="Use an existing category name")
    month: date = Field(description="First day of the month, YYYY-MM-DD")
    amount: Decimal = Field(gt=0, le=_MAX_AMOUNT, decimal_places=2)


class DismissAlertArgs(_Suggestion):
    alert_id: uuid.UUID = Field(description="The id from get_alerts")


class ForecastFigureArgs(_Suggestion):
    month: date = Field(description="First day of a future month, YYYY-MM-DD")
    revenue: Decimal | None = Field(default=None, ge=0, le=_MAX_AMOUNT, decimal_places=2)
    expenses: Decimal | None = Field(default=None, ge=0, le=_MAX_AMOUNT, decimal_places=2)


@dataclass(slots=True)
class Suggestion:
    kind: str
    title: str
    reason: str
    params: dict
    details: list[dict]


def _money(label: str, value: Decimal) -> dict:
    return {"label": label, "value": str(value), "kind": "money"}


def _text(label: str, value: str) -> dict:
    return {"label": label, "value": value, "kind": "text"}


class AIActionService:
    def __init__(self, db: AsyncSession, org_id: uuid.UUID):
        self.db = db
        self.org_id = org_id
        self._tools = {
            "suggest_budget": (
                "Suggest a monthly spending budget for a category. The person must approve it.",
                BudgetArgs, self._suggest_budget,
            ),
            "suggest_dismiss_alert": (
                "Suggest dismissing one open alert. The person must approve it.",
                DismissAlertArgs, self._suggest_dismiss,
            ),
            "suggest_forecast_figure": (
                "Suggest replacing the expected revenue or expenses of a future month. The person must approve it.",
                ForecastFigureArgs, self._suggest_forecast,
            ),
        }

    def schemas(self) -> list[dict]:
        return [tool_schema(name, text, args) for name, (text, args, _) in self._tools.items()]

    def has(self, name: str) -> bool:
        return name in self._tools

    async def suggest(self, name: str, arguments: dict) -> Suggestion:
        _, args_type, build = self._tools[name]
        return await build(parse_args(args_type, arguments))

    async def _current_budget(self, category: str, month: date) -> Decimal | None:
        rows = await BudgetRepo(self.db).list_budgets(self.org_id, month, "EXPENSE")
        return next((row.planned_amount for row in rows if row.category == category), None)

    async def _suggest_budget(self, args: BudgetArgs) -> Suggestion:
        month = month_start(args.month)
        this_month = month_start(await org_today(self.db, self.org_id))
        if not this_month <= month <= add_months(this_month, 12):
            raise ValueError("The month must be this month or one of the next 12")
        category = args.category.strip()
        current = await self._current_budget(category, month)
        if current == args.amount:
            raise ValueError("The budget already has this amount")
        label = month.strftime("%B %Y")
        return Suggestion(
            SET_BUDGET,
            f"Set the {category} budget for {label}",
            args.reason,
            {
                "category": category,
                "month": month.isoformat(),
                "amount": str(args.amount),
                "was": None if current is None else str(current),
            },
            [
                _text("Category", category),
                _text("Month", label),
                _text("Budget now", "None") if current is None else _money("Budget now", current),
                _money("New budget", args.amount),
            ],
        )

    async def _suggest_dismiss(self, args: DismissAlertArgs) -> Suggestion:
        alert = await AlertRepo(self.db).get(args.alert_id, self.org_id)
        if alert is None or alert.status != "OPEN":
            raise ValueError("There is no open alert with this id. Use an id from get_alerts")
        return Suggestion(
            DISMISS_ALERT,
            f"Dismiss the alert: {alert.title}"[:255],
            args.reason,
            {"alert_id": str(alert.id)},
            [_text("Alert", alert.title), _text("Severity", alert.severity.title()), _text("Details", alert.description)],
        )

    async def _suggest_forecast(self, args: ForecastFigureArgs) -> Suggestion:
        if args.revenue is None and args.expenses is None:
            raise ValueError("Give revenue, expenses or both")
        month = month_start(args.month)
        this_month = month_start(await org_today(self.db, self.org_id))
        if not this_month < month <= add_months(this_month, 24):
            raise ValueError("Only the next 24 months can be changed")
        label = month.strftime("%B %Y")
        details = [_text("Month", label)]
        if args.revenue is not None:
            details.append(_money("Expected revenue", args.revenue))
        if args.expenses is not None:
            details.append(_money("Expected expenses", args.expenses))
        return Suggestion(
            SET_FORECAST,
            f"Use your own forecast figure for {label}",
            args.reason,
            {
                "month": month.isoformat(),
                "revenue": None if args.revenue is None else str(args.revenue),
                "expenses": None if args.expenses is None else str(args.expenses),
            },
            details,
        )

    async def for_messages(self, message_ids: list[uuid.UUID]) -> dict[uuid.UUID, list[AIAction]]:
        found: dict[uuid.UUID, list[AIAction]] = {}
        if message_ids:
            query = select(AIAction).where(AIAction.org_id == self.org_id, AIAction.message_id.in_(message_ids))
            for action in await self.db.scalars(query.order_by(AIAction.created_at)):
                found.setdefault(action.message_id, []).append(action)
        return found

    async def decide(
        self, action_id: uuid.UUID, *, user_id: uuid.UUID, approve: bool, request_id: str | None = None
    ) -> AIAction:
        """The row is locked, so a double click or two people at once can't do the same thing twice."""
        action = await self.db.scalar(
            select(AIAction)
            .where(AIAction.id == action_id, AIAction.org_id == self.org_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        if action is None:
            raise NotFoundError("Suggestion not found")
        if action.status != "PENDING":
            raise ConflictError("This suggestion was already decided")
        now = datetime.now(tz=timezone.utc)
        if approve:
            if now - action.created_at > EXPIRES_AFTER:
                raise ConflictError("This suggestion is more than 7 days old. Ask the assistant again")
            await self._carry_out(action, user_id, request_id)
        action.status = "APPROVED" if approve else "REJECTED"
        action.decided_by_user_id = user_id
        action.decided_at = now
        await AuditRepo(self.db).log(
            user_id, self.org_id, f"ai.action.{'approve' if approve else 'reject'}", "ai_action", str(action.id),
            {"kind": action.kind, "title": action.title},
        )
        await self.db.flush()
        return action

    async def _carry_out(self, action: AIAction, user_id: uuid.UUID, request_id: str | None) -> None:
        params, audit = action.params, AuditRepo(self.db)
        if action.kind == SET_BUDGET:
            month = date.fromisoformat(params["month"])
            current = await self._current_budget(params["category"], month)
            if (None if current is None else str(current)) != params["was"]:
                raise ConflictError("This budget was changed after the suggestion. Ask the assistant again")
            budget = await BudgetService(BudgetRepo(self.db)).create_budget(
                org_id=self.org_id, actor_user_id=user_id, category=params["category"], period_month=month,
                planned_amount=Decimal(params["amount"]), notes="Suggested by the assistant",
            )
            await audit.log(
                user_id, self.org_id, "budget.create", "budget", str(budget.id),
                {
                    "category": budget.category, "period_month": str(budget.period_month),
                    "budget_type": budget.budget_type, "version": budget.version, "source": "ai_action",
                },
            )
            await AlertRefreshService(JobRepo(self.db)).enqueue_recalc(
                org_id=self.org_id, correlation_id=str(user_id), request_id=request_id, reason="budget.create"
            )
        elif action.kind == DISMISS_ALERT:
            repo = AlertRepo(self.db)
            alert = await repo.get(uuid.UUID(params["alert_id"]), self.org_id)
            if alert is None or alert.status != "OPEN":
                raise ConflictError("This alert is no longer open")
            await AlertsService(self.db, repo).dismiss(alert)
            await audit.log(
                user_id, self.org_id, "alert.dismiss", "alert", str(alert.id),
                {"status": "DISMISSED", "source": "ai_action"},
            )
        elif action.kind == SET_FORECAST:
            figures = {k: None if params[k] is None else Decimal(params[k]) for k in ("revenue", "expenses")}
            try:
                await ForecastService(ForecastRepo(self.db), AnalyticsRepo(self.db)).override(
                    self.org_id, date.fromisoformat(params["month"]), "BASE", figures["revenue"], figures["expenses"]
                )
            except ValueError as exc:
                raise ConflictError(str(exc)) from exc
            await audit.log(
                user_id, self.org_id, "forecast.override", "forecast", f"{params['month']}:BASE",
                {**params, "source": "ai_action"},
            )
        else:
            raise ConflictError("This kind of suggestion is not supported")

    def store(self, message: AIChatMessage, suggestions: list[Suggestion]) -> list[AIAction]:
        rows = [
            AIAction(
                org_id=self.org_id, message_id=message.id, kind=s.kind, title=s.title, reason=s.reason,
                params=s.params, details=s.details, status="PENDING",
            )
            for s in suggestions
        ]
        self.db.add_all(rows)
        return rows
