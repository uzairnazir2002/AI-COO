"""The assistant on a real database, with a fake AI that answers exactly what each test tells it to."""
import json
import uuid
from datetime import date, timedelta
from types import SimpleNamespace

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import func, select

from app.core.config import get_settings
from app.domain.models.ai_action import AIAction
from app.domain.models.alert import Alert
from app.domain.models.audit_log import AuditLog
from app.domain.models.budget import Budget
from app.domain.models.forecast import Forecast
from app.domain.repos.ai_chat_repo import AIChatRepo
from app.domain.repos.org_repo import OrgRepo
from app.domain.services import ai_action_service
from app.domain.services.ai_action_service import AIActionService
from app.domain.services.ai_assistant import month_in_question
from app.domain.services.ai_chat_service import AIChatService
from app.domain.services.ai_lookups import AILookups, period_before
from app.domain.services.ai_number_check import unverified_numbers
from app.domain.services.ai_usage_service import AIUsageService
from app.domain.services.errors import ConflictError, LimitExceededError, NotFoundError
from app.infra import ai_providers
from app.tests.test_business_numbers import TODAY, biz, clock  # noqa: F401


def says(text):
    return {"role": "assistant", "content": text}


def looks_up(name, call_id="c1", **arguments):
    return {
        "role": "assistant",
        "content": None,
        "tool_calls": [
            {
                "id": call_id,
                "type": "function",
                "function": {"name": name, "arguments": json.dumps(arguments)},
                # Gemini refuses the next request unless this comes back untouched.
                "extra_content": {"google": {"thought_signature": "sig-" + call_id}},
            }
        ],
    }


class FakeAI:
    def __init__(self):
        self.replies: dict[str, list] = {"gemini": [], "groq": []}
        self.requests: list[tuple[str, dict]] = []

    def handle(self, request: httpx.Request) -> httpx.Response:
        name = "gemini" if "googleapis" in request.url.host else "groq"
        self.requests.append((name, json.loads(request.content)))
        reply = self.replies[name].pop(0)
        if isinstance(reply, int):
            return httpx.Response(reply, json={"error": "secret figures"})
        if isinstance(reply, Exception):
            raise reply
        return httpx.Response(200, json={"choices": [{"message": reply}]})

    def called(self):
        return [name for name, _ in self.requests]


@pytest.fixture
def ai(monkeypatch):
    fake = FakeAI()
    settings = get_settings()
    for key, value in {
        "ai_provider": "gemini,groq", "ai_gemini_api_key": "g-key", "ai_groq_api_key": "q-key",
        "ai_country_header": "", "ai_gemini_paid": False,
        "ai_daily_questions_per_user": 20, "ai_daily_questions_total": 1_000_000,
    }.items():
        monkeypatch.setattr(settings, key, value)
    monkeypatch.setattr(ai_providers, "_paused_until", {})
    monkeypatch.setattr(
        ai_providers, "http_client", lambda timeout: httpx.AsyncClient(transport=httpx.MockTransport(fake.handle))
    )
    return fake


@pytest.fixture(autouse=True)
def no_queue(monkeypatch):
    async def enqueue(self, **_kwargs):
        return None

    monkeypatch.setattr(ai_action_service.AlertRefreshService, "enqueue_recalc", enqueue)


@pytest_asyncio.fixture
async def chat(biz, ai):  # noqa: F811
    service = AIChatService(AIChatRepo(biz.db), biz.db)
    session = await service.create_session(org_id=biz.org_id, actor_user_id=biz.user_id)

    async def ask(question, role="OWNER", **kwargs):
        return await service.chat(
            org_id=biz.org_id, session_id=session.id, actor_user_id=biz.user_id, role=role, message=question,
            from_date=date(2026, 7, 1), to_date=date(2026, 7, 15), **kwargs,
        )

    ask.session, ask.service = session, service
    return ask


def lookups(biz, include_pay=True):  # noqa: F811
    return AILookups(
        biz.db, org_id=biz.org_id, currency="USD", today=TODAY, from_date=date(2026, 7, 1),
        to_date=date(2026, 7, 15), include_pay=include_pay,
    )


async def actions_of(biz, message):  # noqa: F811
    await biz.db.flush()
    return (await AIActionService(biz.db, biz.org_id).for_messages([message.id])).get(message.id, [])


# --- answers -----------------------------------------------------------------------------------------------------


async def test_answer_comes_from_real_data_and_shows_its_source(biz, chat, ai):  # noqa: F811
    await biz.add("2026-07-03", "1250.50", category="Rent")
    await biz.add("2026-07-04", "200", category="Software")
    await biz.add("2026-06-20", "999", category="Rent")
    ai.replies["gemini"] = [looks_up("get_money_breakdown"), says("You spent USD 1,450.50, mostly on Rent.")]

    reply = await chat("What did we spend the most on?")

    assert reply.content == "You spent USD 1,450.50, mostly on Rent."
    assert (reply.fallback_used, reply.model, reply.grounding_violations) == (False, "gemini-3.5-flash-lite", [])
    [source] = reply.sources
    assert source["title"] == "Expenses by category"
    assert {"label": "Rent", "value": "1250.50", "kind": "money"} in source["explain"]["inputs"]
    sent = ai.requests[1][1]["messages"]
    assert sent[1]["content"] == "What did we spend the most on?"
    assert sent[2]["tool_calls"][0]["extra_content"]["google"]["thought_signature"] == "sig-c1"
    assert sent[3]["role"] == "tool" and sent[3]["tool_call_id"] == "c1"
    assert "1,450.50" in sent[3]["content"]
    assert chat.session.title == "What did we spend the most on?"


async def test_no_business_name_or_email_is_sent(biz, chat, ai):  # noqa: F811
    ai.replies["gemini"] = [looks_up("get_key_numbers"), says("I don't have that data.")]
    await chat("How are we doing?")
    sent = json.dumps([body for _, body in ai.requests])
    assert "Test business" not in sent and "example.com" not in sent and str(biz.org_id) not in sent


async def test_follow_up_question_carries_the_conversation(chat, ai):
    ai.replies["gemini"] = [says("Hello."), says("Yes.")]
    await chat("First question")
    await chat("And then?")
    assert [m["content"] for m in ai.requests[1][1]["messages"][1:]] == ["First question", "Hello.", "And then?"]


async def test_second_provider_takes_over_and_the_busy_one_is_left_alone(chat, ai):
    ai.replies["gemini"] = [429]
    ai.replies["groq"] = [says("Fine."), says("Still fine.")]
    first = await chat("Hello?")
    second = await chat("And now?")
    assert first.model == second.model == "openai/gpt-oss-120b"
    assert ai.called() == ["gemini", "groq", "groq"]


@pytest.mark.parametrize("failure", [500, 400, httpx.ConnectError("down"), httpx.ReadTimeout("slow"), says(""), says(None)])
async def test_app_answers_itself_when_no_ai_can(biz, chat, ai, failure):  # noqa: F811
    await biz.add("2026-07-03", "300", category="Rent")
    ai.replies = {"gemini": [failure], "groq": [failure]}
    reply = await chat("What are our biggest expenses?")
    assert reply.fallback_used is True and reply.model is None
    assert "300" in reply.content and "Rent" in reply.content
    assert reply.sources


async def test_plain_answer_for_an_unclear_question(chat, ai, monkeypatch):
    monkeypatch.setattr(get_settings(), "ai_provider", "stub")
    reply = await chat("Hmm?")
    assert reply.content.startswith("I'm not sure what you need")
    assert ai.requests == []


async def test_plain_answer_looks_back_when_the_chosen_dates_are_empty(biz, chat, ai, monkeypatch):  # noqa: F811
    await biz.add("2026-06-25", "300", category="Rent")
    monkeypatch.setattr(get_settings(), "ai_provider", "stub")
    reply = await chat("What did we spend the most on?")
    assert "2026-06-15 to 2026-07-15" in reply.content and "300.00" in reply.content


async def test_invented_figure_is_corrected_once(biz, chat, ai):  # noqa: F811
    await biz.add("2026-07-03", "300", category="Rent")
    ai.replies["gemini"] = [looks_up("get_money_breakdown"), says("You spent 98,765."), says("You spent USD 300.00.")]
    reply = await chat("Total spend?")
    assert reply.content == "You spent USD 300.00." and reply.grounding_violations == []


async def test_figure_that_stays_invented_is_flagged(chat, ai):
    ai.replies["gemini"] = [says("You spent 98,765."), says("It is 98,765.")]
    reply = await chat("Total spend?")
    assert reply.grounding_violations == ["98,765"]


async def test_endless_lookups_stop(chat, ai):
    ai.replies["gemini"] = [looks_up("get_alerts", f"c{n}") for n in range(4)] + [says("No open alerts.")]
    reply = await chat("Any alerts?")
    assert reply.content == "No open alerts." and len(reply.sources) == 1
    assert "tools" not in ai.requests[-1][1]


async def test_bad_tool_requests_are_explained_to_the_ai(chat, ai):
    broken = looks_up("get_alerts")
    broken["tool_calls"][0]["function"]["arguments"] = "{not json"
    ai.replies["gemini"] = [
        broken, looks_up("drop_tables"), looks_up("get_money_breakdown", kind="NONSENSE"), says("I don't have that data."),
    ]
    await chat("Anything?")
    results = [m["content"] for m in ai.requests[-1][1]["messages"] if m["role"] == "tool"]
    assert len(results) == 3 and all("error" in r for r in results)


async def test_someone_elses_chat_stays_private(biz, chat):  # noqa: F811
    with pytest.raises(NotFoundError):
        await chat.service.chat(
            org_id=biz.org_id, session_id=chat.session.id, actor_user_id=uuid.uuid4(), role="VIEWER",
            message="Hi", from_date=TODAY, to_date=TODAY,
        )


# --- lookups -----------------------------------------------------------------------------------------------------


async def test_every_lookup_works_on_an_empty_business(biz):  # noqa: F811
    look = lookups(biz)
    for schema in look.schemas():
        result = await look.run(schema["function"]["name"], {})
        json.dumps([result.data, result.source])
        assert result.plain and result.source["href"].startswith("/app/")


async def test_lookups_never_cross_into_another_business(biz):  # noqa: F811
    other = await OrgRepo(biz.db).create_org("Other")
    mine, biz.org_id = biz.org_id, other.id
    await biz.add("2026-07-03", "77777", category="Secret")
    biz.org_id = mine
    look = lookups(biz)
    for schema in look.schemas():
        result = await look.run(schema["function"]["name"], {})
        assert "Secret" not in json.dumps(result.data) and "77,777" not in json.dumps(result.data)


@pytest.mark.parametrize("group_by", ["category", "vendor", "month", "location"])
async def test_breakdown_groups(biz, group_by):  # noqa: F811
    await biz.add("2026-07-03", "300", category="Rent", vendor="Landlord")
    await biz.add("2026-06-10", "100", category="Rent", vendor="Landlord")
    result = await lookups(biz).run("get_money_breakdown", {"group_by": group_by, "from_date": ""})
    row = result.data["rows"][-1]
    assert row["total"].endswith("300.00") and row["share_percent"] == ("75.0" if group_by == "month" else "100.0")
    if group_by != "month":
        assert row["change"].endswith("200.00")


@pytest.mark.parametrize(
    ("start", "end", "before"),
    [
        ("2026-11-01", "2026-11-30", ("2026-10-01", "2026-10-31")),
        ("2026-03-01", "2026-03-31", ("2026-02-01", "2026-02-28")),
        ("2026-07-01", "2026-07-15", ("2026-06-01", "2026-06-15")),
        ("2026-03-01", "2026-03-30", ("2026-02-01", "2026-02-28")),
        ("2026-07-01", "2026-09-30", ("2026-04-01", "2026-06-30")),
        ("2026-01-01", "2026-12-31", ("2025-01-01", "2025-12-31")),
        ("2026-07-10", "2026-07-15", ("2026-07-04", "2026-07-09")),
    ],
)
def test_comparison_uses_whole_months(start, end, before):
    found = period_before(date.fromisoformat(start), date.fromisoformat(end))
    assert tuple(d.isoformat() for d in found) == before


async def test_months_are_compared_over_a_year_when_one_month_is_chosen(biz):  # noqa: F811
    await biz.add("2026-03-03", "900", "REVENUE")
    await biz.add("2026-07-03", "50", "REVENUE")
    data = (await lookups(biz).run("get_money_breakdown", {"group_by": "month", "kind": "REVENUE"})).data
    assert [r["name"] for r in data["rows"]] == ["2026-03", "2026-07"] and data["period"] == "2025-08-01 to 2026-07-15"


async def test_spending_without_a_vendor_is_not_called_a_vendor(biz):  # noqa: F811
    await biz.add("2026-07-03", "900", category="Wages")
    await biz.add("2026-07-03", "50", vendor="QuickFuel")
    data = (await lookups(biz).run("get_money_breakdown", {"group_by": "vendor"})).data
    assert [r["name"] for r in data["rows"]] == ["QuickFuel"]
    assert data["spent_or_earned_with_no_vendor_recorded"].endswith("900.00") and data["total"].endswith("950.00")


async def test_a_good_average_does_not_hide_a_bad_last_month(biz):  # noqa: F811
    for day, amount, kind in (("2026-05-05", "5000", "REVENUE"), ("2026-05-06", "100", "EXPENSE"), ("2026-06-06", "700", "EXPENSE")):
        await biz.add(day, amount, kind)
    data = (await lookups(biz).run("get_key_numbers", {})).data
    assert "60" not in json.dumps(data), "the warning limit was once read out as the days of cash left"
    assert "June alone lost" in data["how_long_cash_lasts"] and "700.00" in data["how_long_cash_lasts"]


@pytest.mark.parametrize(
    ("question", "first", "last"),
    [
        ("Did we make a profit in October?", "2025-10-01", "2025-10-31"),
        ("Costs in May 2025?", "2025-05-01", "2025-05-31"),
        ("Spending last month?", "2026-06-01", "2026-06-30"),
        ("May I see our costs?", None, None),
        ("What are our costs?", None, None),
    ],
)
def test_plain_answers_are_about_the_month_asked_for(question, first, last):
    found = month_in_question(question, TODAY)
    assert (str(found["from_date"]), str(found["to_date"])) == (first, last) if first else found == {}


async def test_largest_transactions_come_first(biz):  # noqa: F811
    for day, amount in (("2026-07-03", "10"), ("2026-07-02", "500"), ("2026-07-05", "90")):
        await biz.add(day, amount)
    result = await lookups(biz).run("find_transactions", {"sort": "largest"})
    assert [r["amount"].split()[-1].lstrip("$") for r in result.data["rows"]] == ["500.00", "90.00", "10.00"]


async def test_pay_is_hidden_without_the_right_role(biz):  # noqa: F811
    assert "total_net_pay" in (await lookups(biz).run("get_team_overview", {})).data
    hidden = (await lookups(biz, include_pay=False).run("get_team_overview", {})).data
    assert "total_net_pay" not in hidden and hidden["pay_amounts"].startswith("Hidden")


# --- suggested changes ---------------------------------------------------------------------------------------------


async def suggest_budget(biz, chat, ai, amount=500):  # noqa: F811
    ai.replies["gemini"] = [
        looks_up("suggest_budget", category="Rent", month="2026-08-01", amount=amount, reason="Rent keeps growing"),
        says("I suggest a Rent budget. It waits for your approval."),
    ]
    [action] = await actions_of(biz, await chat("Set a budget for rent"))
    return action


async def count(db, model, org_id):
    return await db.scalar(select(func.count()).select_from(model).where(model.org_id == org_id))


async def test_budget_changes_only_after_approval(biz, chat, ai):  # noqa: F811
    action = await suggest_budget(biz, chat, ai)
    assert action.status == "PENDING" and await count(biz.db, Budget, biz.org_id) == 0

    service = AIActionService(biz.db, biz.org_id)
    await service.decide(action.id, user_id=biz.user_id, approve=True)
    budget = await biz.db.scalar(select(Budget).where(Budget.org_id == biz.org_id))
    assert (budget.category, str(budget.period_month), str(budget.planned_amount)) == ("Rent", "2026-08-01", "500.00")
    logged = set(await biz.db.scalars(select(AuditLog.action).where(AuditLog.org_id == biz.org_id)))
    assert {"budget.create", "ai.action.approve"} <= logged
    with pytest.raises(ConflictError):
        await service.decide(action.id, user_id=biz.user_id, approve=True)
    assert await count(biz.db, Budget, biz.org_id) == 1


async def test_rejected_suggestion_changes_nothing(biz, chat, ai):  # noqa: F811
    action = await suggest_budget(biz, chat, ai)
    await AIActionService(biz.db, biz.org_id).decide(action.id, user_id=biz.user_id, approve=False)
    assert action.status == "REJECTED" and await count(biz.db, Budget, biz.org_id) == 0


async def test_outdated_suggestion_is_refused(biz, chat, ai):  # noqa: F811
    first, second = await suggest_budget(biz, chat, ai), await suggest_budget(biz, chat, ai, 700)
    service = AIActionService(biz.db, biz.org_id)
    await service.decide(second.id, user_id=biz.user_id, approve=True)
    with pytest.raises(ConflictError, match="changed after"):
        await service.decide(first.id, user_id=biz.user_id, approve=True)
    old = await suggest_budget(biz, chat, ai, 900)
    old.created_at -= timedelta(days=8)
    await biz.db.flush()
    with pytest.raises(ConflictError, match="7 days"):
        await service.decide(old.id, user_id=biz.user_id, approve=True)


async def test_suggestion_of_another_business_is_not_found(biz, chat, ai):  # noqa: F811
    action = await suggest_budget(biz, chat, ai)
    with pytest.raises(NotFoundError):
        await AIActionService(biz.db, uuid.uuid4()).decide(action.id, user_id=biz.user_id, approve=True)


async def test_alert_and_forecast_suggestions(biz, chat, ai):  # noqa: F811
    alert = Alert(org_id=biz.org_id, kind="RUNWAY", severity="HIGH", title="Low cash", description="Cash is low", status="OPEN")
    biz.db.add(alert)
    await biz.db.flush()
    ai.replies["gemini"] = [
        looks_up("suggest_dismiss_alert", alert_id=str(alert.id), reason="Handled"),
        looks_up("suggest_forecast_figure", "c2", month="2026-09-01", revenue=4000, reason="New client"),
        says("Two suggestions wait for your approval."),
    ]
    actions = await actions_of(biz, await chat("Clean up"))
    assert {a.kind for a in actions} == {"DISMISS_ALERT", "SET_FORECAST"}
    for action in actions:
        await AIActionService(biz.db, biz.org_id).decide(action.id, user_id=biz.user_id, approve=True)
    assert alert.status == "DISMISSED"
    row = await biz.db.scalar(select(Forecast).where(Forecast.org_id == biz.org_id, Forecast.scenario == "BASE"))
    assert row.overrides["revenue_override"] == "4000.00" and "expense_override" not in row.overrides


async def test_viewer_is_never_offered_a_change(biz, chat, ai):  # noqa: F811
    ai.replies["gemini"] = [
        looks_up("suggest_budget", category="Rent", month="2026-08-01", amount=5, reason="x"), says("I can't change that."),
    ]
    await chat("Set a budget", role="VIEWER")
    assert not any("suggest" in t["function"]["name"] for t in ai.requests[0][1]["tools"])
    assert await count(biz.db, AIAction, biz.org_id) == 0


async def test_suggestions_of_a_failed_provider_are_dropped(biz, chat, ai):  # noqa: F811
    ai.replies["gemini"] = [looks_up("suggest_budget", category="Rent", month="2026-08-01", amount=5, reason="x"), 500]
    ai.replies["groq"] = [says("Nothing to suggest.")]
    assert await actions_of(biz, await chat("Set a budget")) == []


# --- limits and regions --------------------------------------------------------------------------------------------


async def test_daily_limit_per_person(biz, ai, monkeypatch):  # noqa: F811
    monkeypatch.setattr(get_settings(), "ai_daily_questions_per_user", 2)
    usage = AIUsageService(biz.db)
    await usage.take_user_question(biz.user_id)
    await usage.take_user_question(biz.user_id)
    assert await usage.questions_left(biz.user_id) == 0
    with pytest.raises(LimitExceededError, match="all 2 questions"):
        await usage.take_user_question(biz.user_id)


async def test_app_limit_switches_to_plain_answers(chat, ai, monkeypatch):
    monkeypatch.setattr(get_settings(), "ai_daily_questions_total", 0)
    assert (await chat("How much cash do we have?")).fallback_used is True
    assert ai.requests == []


@pytest.mark.parametrize(
    ("header", "country", "paid", "expected"),
    [
        ("", None, False, ["gemini", "groq"]),
        ("cf-ipcountry", "PK", False, ["gemini", "groq"]),
        ("cf-ipcountry", "DE", False, ["groq"]),
        ("cf-ipcountry", "gb", False, ["groq"]),
        ("cf-ipcountry", None, False, ["groq"]),
        ("cf-ipcountry", "XX", False, ["groq"]),
        ("cf-ipcountry", "DE", True, ["gemini", "groq"]),
    ],
)
def test_free_gemini_is_not_used_where_google_forbids_it(ai, monkeypatch, header, country, paid, expected):
    monkeypatch.setattr(get_settings(), "ai_country_header", header)
    monkeypatch.setattr(get_settings(), "ai_gemini_paid", paid)
    assert [p.name for p in ai_providers.available_providers(country=country)] == expected


def test_provider_without_a_key_is_skipped():
    settings = SimpleNamespace(
        ai_provider="gemini, groq,local", ai_gemini_api_key="", ai_gemini_model="g", ai_gemini_paid=False,
        ai_country_header="", ai_groq_api_key="k", ai_groq_model="q",
        ai_local_base_url="http://localhost:11434/v1", ai_local_model="m",
    )
    assert [p.name for p in ai_providers.available_providers(settings=settings)] == ["groq", "local"]


# --- figures -------------------------------------------------------------------------------------------------------

DATA = ['{"cash": "$12,480.50", "days": 47, "share": "33.3", "until": "2026-07-31", "pkr": "PKR 250,000.00"}']


@pytest.mark.parametrize(
    "answer",
    [
        "Cash is $12,480.50.", "About $12.5k.", "Roughly $12,500.", "47 days left.", "33.3% of spend, about 33%.",
        "On July 31, 2026 the top 3 items matter.", "1. Call Ali\n2. Pay rent", "PKR250,000 or 2.5 lakh.",
        "Until 2026\u201107\u201131, about 33\u202f%.",
    ],
)
def test_figures_from_the_data_pass(answer):
    assert unverified_numbers(answer, DATA) == []


@pytest.mark.parametrize(
    ("answer", "wrong"),
    [
        ("Cash is $12,840.50.", ["12,840.50"]), ("About $13k.", ["13k"]), ("Roughly $12,000.", ["12,000"]),
        ("48 days left.", ["48 days"]), ("It rose 5%.", ["5%"]), ("It lasts 3 months.", ["3 months"]),
        ("Worth 2.5 million.", ["2.5 million"]),
    ],
)
def test_invented_figures_are_found(answer, wrong):
    assert unverified_numbers(answer, DATA) == wrong
