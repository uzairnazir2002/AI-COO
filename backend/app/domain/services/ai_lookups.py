"""What the assistant may look up. Every lookup only reads, and only inside one business.

Each one returns three things: `data` for the AI, a `source` the reader can check, and `plain` sentences that
answer on their own when no AI is available. The figures come from the same services as the screens.
"""
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.business_time import add_months, month_start
from app.core.money import format_money
from app.domain.models.location import Location
from app.domain.models.transaction import Transaction
from app.domain.repos.alerts_repo import AlertRepo
from app.domain.repos.analytics_repo import AnalyticsRepo
from app.domain.repos.budget_repo import BudgetRepo
from app.domain.repos.forecast_repo import ForecastRepo
from app.domain.repos.inventory_repo import InventoryRepo
from app.domain.repos.transaction_repo import TransactionRepo
from app.domain.services.alerts_service import AlertsService
from app.domain.services.analytics_service import (
    RUNWAY_NOT_BURNING,
    RUNWAY_NOT_ENOUGH_DATA,
    RUNWAY_OK,
    AnalyticsService,
)
from app.domain.services.budget_service import BudgetService
from app.domain.services.forecast_service import ForecastService
from app.domain.services.inventory_service import InventoryService
from app.domain.services.workforce_intelligence_service import WorkforceIntelligenceService

MAX_ROWS = 20
NO_VENDOR = "No vendor recorded"


@dataclass(slots=True)
class Lookup:
    data: dict
    source: dict
    plain: list[str] = field(default_factory=list)


class LookupArgs(BaseModel):
    model_config = ConfigDict(extra="ignore")

    @model_validator(mode="before")
    @classmethod
    def _blank_is_missing(cls, values):
        if isinstance(values, dict):
            return {k: v for k, v in values.items() if v not in ("", None)}
        return values


class NoArgs(LookupArgs):
    pass


class PeriodArgs(LookupArgs):
    from_date: date | None = Field(default=None, description="First day, YYYY-MM-DD")
    to_date: date | None = Field(default=None, description="Last day, YYYY-MM-DD")


class ForecastArgs(LookupArgs):
    months: int = Field(default=3, ge=1, le=12)


class BreakdownArgs(PeriodArgs):
    kind: Literal["EXPENSE", "REVENUE"] = "EXPENSE"
    group_by: Literal["category", "vendor", "month", "location"] = "category"


class TransactionsArgs(PeriodArgs):
    search: str | None = Field(default=None, max_length=100, description="Part of a vendor, note or category")
    kind: Literal["EXPENSE", "REVENUE"] | None = None
    sort: Literal["newest", "largest"] = "newest"


class MonthArgs(LookupArgs):
    month: date | None = Field(default=None, description="Any day of the month, YYYY-MM-DD")


def tool_schema(name: str, description: str, args: type[BaseModel]) -> dict:
    """Pydantic's schema, reduced to the plain form every provider accepts."""
    schema = args.model_json_schema()
    properties = {}
    for key, prop in schema.get("properties", {}).items():
        prop = dict(prop)
        options = [o for o in prop.pop("anyOf", []) if o.get("type") != "null"]
        if options:
            # A decimal is offered as "number or text"; the number is enough.
            prop = {**options[0], **prop}
        properties[key] = {k: v for k, v in prop.items() if k in {"type", "description", "enum", "format"}}
    parameters: dict = {"type": "object", "properties": properties}
    if schema.get("required"):
        parameters["required"] = schema["required"]
    return {"type": "function", "function": {"name": name, "description": description, "parameters": parameters}}


def _source(title: str, detail: str, href: str, formula: str, inputs: list[dict]) -> dict:
    return {"title": title, "detail": detail, "href": href, "explain": {"formula": formula, "inputs": inputs}}


def _money_input(label: str, value: Decimal) -> dict:
    return {"label": label, "value": str(value), "kind": "money"}


def _text_input(label: str, value: object) -> dict:
    return {"label": label, "value": str(value), "kind": "text"}


def period_before(start: date, end: date) -> tuple[date, date]:
    """The dates to compare with. From the 1st of a month it is the same days of the month(s) before, so that
    monthly costs such as rent are in both; otherwise it is the same number of days."""
    if start.day != 1:
        last = start - timedelta(days=1)
        return last - (end - start), last
    months = (end.year - start.year) * 12 + end.month - start.month + 1
    first = add_months(start, -months)
    end_month = add_months(month_start(end), -months)
    last_day = (add_months(end_month, 1) - timedelta(days=1)).day
    whole_month = (end + timedelta(days=1)).day == 1
    return first, end_month.replace(day=last_day if whole_month else min(end.day, last_day))


def _unique(inputs: list[dict]) -> list[dict]:
    return list({row["label"]: row for row in inputs}.values())


class AILookups:
    def __init__(
        self,
        db: AsyncSession,
        *,
        org_id: uuid.UUID,
        currency: str,
        today: date,
        from_date: date,
        to_date: date,
        include_pay: bool,
    ):
        self.db = db
        self.org_id = org_id
        self.currency = currency
        self.today = today
        self.from_date = from_date
        self.to_date = to_date
        self.include_pay = include_pay
        self._tools: dict[str, tuple[str, type[LookupArgs], Callable[..., Awaitable[Lookup]]]] = {
            "get_key_numbers": (
                "Cash today, runway (days until cash runs out), average monthly loss, and revenue, expenses and "
                "profit for a period.",
                PeriodArgs, self.key_numbers,
            ),
            "get_money_breakdown": (
                "Expenses or revenue of a period added up per category, vendor, month or location, with the change "
                "from the period before. To compare two months, ask for the later one.",
                BreakdownArgs, self.breakdown,
            ),
            "find_transactions": (
                "Single transactions, newest or largest first (20 at most).", TransactionsArgs, self.transactions,
            ),
            "get_budgets": ("Planned against actual amounts per category for one month.", MonthArgs, self.budgets),
            "get_forecast": ("Expected revenue and expenses for the coming months.", ForecastArgs, self.forecast),
            "get_alerts": ("Open problems the app has found, most serious first.", NoArgs, self.alerts),
            "get_team_overview": (
                "Team totals: attendance, leave, headcount and payroll. It has no figures per person.",
                PeriodArgs, self.team,
            ),
            "get_stock": ("Stock levels and items that may run out.", NoArgs, self.stock),
        }

    def schemas(self) -> list[dict]:
        return [tool_schema(name, text, args) for name, (text, args, _) in self._tools.items()]

    def has(self, name: str) -> bool:
        return name in self._tools

    async def run(self, name: str, arguments: dict) -> Lookup:
        """Raises ValueError, in words the AI can act on, when the request makes no sense."""
        _, args_type, lookup = self._tools[name]
        return await lookup(parse_args(args_type, arguments))

    def _m(self, value: Decimal) -> str:
        return format_money(value, self.currency)

    def _period(self, args: PeriodArgs) -> tuple[date, date, str]:
        start, end = args.from_date or self.from_date, args.to_date or self.to_date
        if args.from_date and not args.to_date and start > end:
            end = max(self.today, start)
        if start > end:
            raise ValueError("from_date must not be after to_date")
        return start, end, f"{start.isoformat()} to {end.isoformat()}"

    async def key_numbers(self, args: PeriodArgs) -> Lookup:
        start, end, period = self._period(args)
        analytics = AnalyticsService(AnalyticsRepo(self.db))
        summary = await analytics.summary(self.org_id, start, end)
        runway = await analytics.runway(self.org_id)
        month_end = month_start(self.today) - timedelta(days=1)
        last_month = await analytics.summary(self.org_id, month_start(month_end), month_end)
        burn = summary["burn_rate_monthly"]
        days = runway["runway_days"]
        if runway["status"] == RUNWAY_OK:
            runway_text = f"At the current average loss of {self._m(burn)} a month, cash lasts about {days} days."
        elif runway["status"] == RUNWAY_NOT_ENOUGH_DATA:
            runway_text = "I can't say how long cash will last yet: it needs at least one complete month of transactions."
        else:
            runway_text = runway["explain"]["formula"]
        if last_month["net_profit"] < 0 and runway["status"] == RUNWAY_NOT_BURNING:
            # An average over several months can hide that things have turned.
            runway_text = (
                "On average over the last complete months the business earned at least as much as it spent, "
                f"but {month_end.strftime('%B')} alone lost {self._m(-last_month['net_profit'])}, so watch the cash."
            )
        data = {
            "today": self.today.isoformat(),
            "cash_today": self._m(summary["cash_balance"]),
            "how_long_cash_lasts": runway_text,
            "last_full_month": {
                "month": month_end.strftime("%B %Y"),
                "revenue": self._m(last_month["revenue"]),
                "expenses": self._m(last_month["expenses"]),
                "net_profit": self._m(last_month["net_profit"]),
            },
            "average_monthly_loss": None if burn is None else self._m(burn),
            "period": period,
            "revenue": self._m(summary["revenue"]),
            "expenses": self._m(summary["expenses"]),
            "net_profit": self._m(summary["net_profit"]),
            "net_margin_percent": None if summary["net_margin_pct"] is None else str(summary["net_margin_pct"]),
            "open_alerts": summary["alerts_count_open"],
        }
        explain = runway["explain"]
        return Lookup(
            data,
            _source(
                "Cash and key numbers", period, "/app/dashboard",
                f"Cash: {summary['explain']['cash_balance']['formula']} Runway: {explain['formula']}",
                _unique(
                    [
                        *summary["explain"]["cash_balance"]["inputs"],
                        *explain["inputs"],
                        *summary["explain"]["net_profit"]["inputs"],
                    ]
                ),
            ),
            [
                f"Cash today is {data['cash_today']}. {runway_text}",
                f"From {period}: revenue {data['revenue']}, expenses {data['expenses']}, "
                f"net profit {data['net_profit']}.",
            ],
        )

    async def breakdown(self, args: BreakdownArgs) -> Lookup:
        start, end, period = self._period(args)
        if args.group_by == "month" and month_start(start) == month_start(end):
            # One month can't be compared with itself: "which month was best?" needs the year up to it.
            start = add_months(month_start(end), -11)
            period = f"{start.isoformat()} to {end.isoformat()}"
        group = {
            "category": Transaction.category,
            "vendor": func.coalesce(func.nullif(Transaction.vendor, ""), NO_VENDOR),
            "month": func.to_char(Transaction.date, "YYYY-MM"),
            "location": func.coalesce(Location.name, "No location"),
        }[args.group_by].label("name")

        async def totals(first: date, last: date) -> dict[str, tuple[Decimal, int]]:
            query = select(group, func.sum(Transaction.amount), func.count()).where(
                Transaction.org_id == self.org_id,
                Transaction.type == args.kind,
                Transaction.date >= first,
                Transaction.date <= last,
            )
            if args.group_by == "location":
                query = query.outerjoin(Location, Location.id == Transaction.location_id)
            rows = await self.db.execute(query.group_by(group))
            return {row[0]: (Decimal(row[1]), row[2]) for row in rows}

        now = await totals(start, end)
        previous_start, previous_end = period_before(start, end)
        before = {} if args.group_by == "month" else await totals(previous_start, previous_end)
        total = sum((amount for amount, _ in now.values()), Decimal(0))
        unnamed = now.pop(NO_VENDOR, None) if args.group_by == "vendor" else None
        names = sorted(now, key=lambda n: (n if args.group_by == "month" else -now[n][0]))
        shown = names[-MAX_ROWS:] if args.group_by == "month" else names[:MAX_ROWS]
        rows = []
        for name in shown:
            amount, count = now[name]
            row = {
                "name": name,
                "total": self._m(amount),
                "share_percent": str(round(amount / total * 100, 1)) if total else None,
                "transactions": count,
            }
            if before:
                old = before.get(name, (Decimal(0), 0))[0]
                row["period_before"] = self._m(old)
                row["change"] = self._m(amount - old)
            rows.append(row)
        word = "Expenses" if args.kind == "EXPENSE" else "Revenue"
        data = {"period": period, "kind": args.kind, "total": self._m(total), "rows": rows}
        if before:
            data["period_before"] = f"{previous_start.isoformat()} to {previous_end.isoformat()}"
            old_total = sum((a for a, _ in before.values()), Decimal(0))
            data["total_period_before"] = self._m(old_total)
            data["total_change"] = self._m(total - old_total)
        if len(names) > len(shown):
            data["not_shown"] = f"{len(names) - len(shown)} smaller or older groups"
        if unnamed:
            data["spent_or_earned_with_no_vendor_recorded"] = self._m(unnamed[0])
        if not now:
            data["note"] = (
                f"None of the {word.lower()} in this period has a vendor name."
                if unnamed
                else f"No {word.lower()} recorded in this period."
            )
        return Lookup(
            data,
            _source(
                f"{word} by {args.group_by}", period, "/app/transactions",
                f"Sum of all {args.kind.lower()} transactions in these dates, per {args.group_by}.",
                [_money_input("Total", total), *(_money_input(str(n), now[n][0]) for n in shown[:10])],
            ),
            [data["note"]]
            if not now
            else [
                f"{word} from {period} add up to {data['total']}. The largest: "
                + "; ".join(
                    f"{n} {self._m(now[n][0])}" for n in sorted(now, key=lambda n: -now[n][0])[:5]
                )
                + "."
            ],
        )

    async def transactions(self, args: TransactionsArgs) -> Lookup:
        start, end, period = self._period(args)
        found, count = await TransactionRepo(self.db).list(
            self.org_id, None, start, end, args.kind, None, args.search, 1, MAX_ROWS,
            largest_first=args.sort == "largest",
        )
        rows = [
            {
                "date": tx.date.isoformat(),
                "amount": self._m(tx.amount),
                "kind": tx.type,
                "category": tx.category,
                "vendor": tx.vendor,
                "note": (tx.notes or "")[:120] or None,
            }
            for tx in found
        ]
        data: dict = {"period": period, "matching": count, "shown": len(rows), "rows": rows}
        if not rows:
            data["note"] = "No transactions match."
        inputs = [_text_input("Matching transactions", count)]
        if args.search:
            inputs.append(_text_input("Search", args.search))
        return Lookup(
            data,
            _source(
                "Transactions", period, "/app/transactions",
                f"Transactions in these dates, {args.sort} first. At most {MAX_ROWS} are read.", inputs,
            ),
            [f"{count} transactions match from {period}."]
            + [f"{r['date']}: {r['vendor'] or r['category']} {r['amount']}" for r in rows[:5]],
        )

    async def budgets(self, args: MonthArgs) -> Lookup:
        month = month_start(args.month or self.today)
        result = await BudgetService(BudgetRepo(self.db)).budget_variance(org_id=self.org_id, period_month=month)
        planned = [line for line in result["lines"] if line.planned_amount]
        label = month.strftime("%B %Y")
        rows = [
            {
                "category": line.category,
                "kind": line.budget_type,
                "planned": self._m(line.planned_amount),
                "actual": self._m(line.actual_amount),
                "difference": self._m(line.variance_amount),
                "difference_percent": str(line.variance_pct),
            }
            for line in planned[:MAX_ROWS]
        ]
        data: dict = {"month": label, "month_finished": month < month_start(self.today), "budgets": rows}
        if not rows:
            data["note"] = f"No budget is set for {label}."
        over = [line for line in planned if line.budget_type == "EXPENSE" and line.variance_amount > 0]
        if not planned:
            plain = [data["note"]]
        elif not over:
            plain = [f"No spending budget is over its plan in {label}."]
        else:
            plain = [f"Over budget in {label}:"] + [
                f"{x.category}: {self._m(x.actual_amount)} spent of {self._m(x.planned_amount)} planned" for x in over[:5]
            ]
        return Lookup(
            data,
            _source(
                "Budgets", label, "/app/budgets",
                "Planned amount compared with the transactions of the same category in that month.",
                [_money_input(f"{x.category}: planned", x.planned_amount) for x in planned[:5]]
                + [_money_input(f"{x.category}: actual", x.actual_amount) for x in planned[:5]],
            ),
            plain,
        )

    async def forecast(self, args: ForecastArgs) -> Lookup:
        result = await ForecastService(ForecastRepo(self.db), AnalyticsRepo(self.db)).forecast(
            self.org_id, args.months
        )
        source = _source(
            "Forecast", f"Next {args.months} months", "/app/forecast",
            result.explain["formula"], result.explain["inputs"],
        )
        base = [row for row in result.rows if row.scenario == "BASE"]
        own_figures = any(r.revenue_override is not None or r.expense_override is not None for r in base)
        if not result.enough_data and not own_figures:
            note = "There is no forecast yet: it needs at least one complete month of transactions."
            return Lookup({"note": note}, source, [note])
        data = {
            "cash_today": self._m(result.cash_today),
            "based_on_months": result.months_used,
            "how": result.explain["formula"],
            "months": [
                {
                    "month": row.month.strftime("%B %Y"),
                    "scenario": row.scenario,
                    "revenue": self._m(row.revenue_pred),
                    "expenses": self._m(row.expense_pred),
                    "net": self._m(row.revenue_pred - row.expense_pred),
                }
                for row in result.rows
            ],
        }
        return Lookup(
            data,
            source,
            ["Expected, based on your last complete months:"]
            + [
                f"{r.month.strftime('%B %Y')}: revenue {self._m(r.revenue_pred)}, expenses {self._m(r.expense_pred)}"
                for r in base
            ],
        )

    async def alerts(self, _args: NoArgs) -> Lookup:
        found = await AlertsService(self.db, AlertRepo(self.db)).list_alerts(self.org_id, "OPEN")
        data: dict = {
            "open": len(found),
            "alerts": [
                {"id": str(a.id), "severity": a.severity, "title": a.title, "description": a.description[:300]}
                for a in found[:MAX_ROWS]
            ],
        }
        if not found:
            data["note"] = "There are no open alerts."
        return Lookup(
            data,
            _source(
                "Open alerts", f"{len(found)} open", "/app/alerts",
                "Problems the app finds by checking your data against the limits in Settings.",
                _unique([_text_input(a.title, a.severity.title()) for a in found[:10]]),
            ),
            [f"{len(found)} open alerts:", *(f"{a.title}: {a.description[:200]}" for a in found[:5])]
            if found
            else [data["note"]],
        )

    async def team(self, args: PeriodArgs) -> Lookup:
        start, end, period = self._period(args)
        service = WorkforceIntelligenceService(self.db)
        now = await service.dashboard_intelligence(org_id=self.org_id, as_of=self.today)
        report = await service.reports_summary(org_id=self.org_id, from_date=start, to_date=end)
        if not self.include_pay:
            report = report.without_pay()
        headcount = sum(d.headcount for d in report.department_headcount)
        attendance, pay = report.attendance, report.payroll
        data: dict = {
            "period": period,
            "headcount": headcount,
            "departments": [{"name": d.department_name, "people": d.headcount} for d in report.department_headcount],
            "attendance": attendance.model_dump(),
            "leave": report.leave.model_dump(),
            "needs_attention_now": now.top_risks,
            "payroll_periods": pay.periods_overlapping,
            "unpaid_payroll_entries": pay.unpaid_entries_in_overlapping_periods,
        }
        inputs = [
            _text_input("People", headcount),
            _text_input("Days absent", attendance.absent_days),
            _text_input("Late arrivals", attendance.late_incidents),
            _text_input("Leave requests waiting", report.leave.pending_requests),
        ]
        if pay.total_net_pay_in_range is None:
            data["pay_amounts"] = "Hidden: this person's role may not see pay."
        else:
            net_pay = Decimal(pay.total_net_pay_in_range)
            data["total_net_pay"] = self._m(net_pay)
            inputs.append(_money_input("Net pay", net_pay))
        return Lookup(
            data,
            _source(
                "Team overview", period, "/app/workforce",
                "Counted from attendance, leave and payroll records in these dates.", inputs,
            ),
            [
                f"Your team has {headcount} people. From {period}: {attendance.absent_days} days absent, "
                f"{attendance.late_incidents} late arrivals, {report.leave.pending_requests} leave requests waiting.",
                *(f"Needs attention: {risk}" for risk in now.top_risks[:3]),
            ],
        )

    async def stock(self, _args: NoArgs) -> Lookup:
        result = await InventoryService(InventoryRepo(self.db)).forecast(org_id=self.org_id)
        rank = {"HIGH": 0, "MEDIUM": 1, "LOW": 2}
        items = sorted(result["items"], key=lambda i: (rank[i.risk_level], i.name))
        data: dict = {
            "items": len(items),
            "high_risk": result["high_risk_items"],
            "rows": [
                {
                    "name": i.name,
                    "risk": i.risk_level,
                    "on_hand": f"{i.on_hand_qty.normalize():f}",
                    "on_order": f"{i.inbound_open_qty.normalize():f}",
                    "reorder_at": f"{i.reorder_point.normalize():f}",
                    "days_left": None if i.days_of_cover is None else str(i.days_of_cover),
                }
                for i in items[:MAX_ROWS]
            ],
        }
        if not items:
            data["note"] = "No stock items are recorded."
        risky = [row for row in data["rows"] if row["risk"] == "HIGH"]
        return Lookup(
            data,
            _source(
                "Stock", f"{len(items)} items", "/app/inventory",
                "Stock on hand and on order, compared with sales of the last 30 days and the reorder level.",
                _unique([_text_input(r["name"], f"{r['on_hand']} on hand") for r in data["rows"][:10]]),
            ),
            [data["note"]]
            if not items
            else [f"{result['high_risk_items']} of {len(items)} stock items may run out soon."]
            + [f"{r['name']}: {r['on_hand']} left, reorder at {r['reorder_at']}" for r in risky[:5]],
        )


def parse_args(args_type: type[BaseModel], arguments: object):
    try:
        return args_type.model_validate(arguments)
    except ValidationError as exc:
        problems = "; ".join(f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors()[:5])
        raise ValueError(f"Wrong arguments. {problems}") from exc
