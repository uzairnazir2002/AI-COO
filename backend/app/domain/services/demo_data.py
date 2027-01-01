"""The made-up business that demo visitors see.

Every date is counted back from today, so the demo looks alive whenever it is opened. The amounts are random but
repeatable: everyone who opens the demo on the same day sees the same business.

The story: Brightside is a cleaning and repairs company that did fine until supplies became dearer and one large
customer left. It now loses a little every month, one advertising campaign went over budget, and a few things at work
need an answer.
"""
import uuid
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from random import Random
from zoneinfo import ZoneInfo

from app.core.business_time import add_months, month_start
from app.domain.models.budget import Budget
from app.domain.models.category import Category
from app.domain.models.inventory_item import InventoryItem
from app.domain.models.inventory_purchase_order import InventoryPurchaseOrder
from app.domain.models.inventory_stock_event import InventoryStockEvent
from app.domain.models.inventory_stock_level import InventoryStockLevel
from app.domain.models.location import Location
from app.domain.models.monthly_aggregate import MonthlyAggregate
from app.domain.models.transaction import Transaction
from app.domain.models.workforce_announcement import WorkforceAnnouncement
from app.domain.models.workforce_attendance_record import WorkforceAttendanceRecord
from app.domain.models.workforce_department import WorkforceDepartment
from app.domain.models.workforce_employee import WorkforceEmployee
from app.domain.models.workforce_leave_balance import WorkforceLeaveBalance
from app.domain.models.workforce_leave_request import WorkforceLeaveRequest
from app.domain.models.workforce_leave_type import WorkforceLeaveType
from app.domain.models.workforce_payroll_entry import WorkforcePayrollEntry
from app.domain.models.workforce_payroll_period import WorkforcePayrollPeriod
from app.domain.models.workforce_shift import WorkforceShift
from app.domain.models.workforce_shift_assignment import WorkforceShiftAssignment
from app.domain.models.workforce_title import WorkforceTitle

BUSINESS_NAME = "Brightside Home Services"
MONTHS_OF_HISTORY = 12
CASH_AT_LAST_MONTH_END = 38_000

# Customers with a monthly invoice: day of the month, amount.
CONTRACTS = [
    ("Harbor Dental", 3, 3400),
    ("Lakeview Offices", 6, 5200),
    ("Maple Street School", 9, 4100),
    ("Cedar Apartments", 13, 4700),
    ("Northgate Gym", 17, 2900),
    ("Corner Bakery", 21, 1600),
    ("Riverside Clinic", 24, 3800),
]
LOST_CUSTOMER = "Riverside Clinic"
LOST_MONTHS_AGO = 4
DEARER_SUPPLIES_MONTHS_AGO = 5

# First name, last name, department, title, location (0 or 1), monthly pay, years with the company.
PEOPLE = [
    ("Maya", "Thompson", "Office", "General manager", 0, 4600, 6),
    ("Omar", "Hassan", "Office", "Bookkeeper", 0, 3300, 3),
    ("Lucy", "Chen", "Office", "Customer support", 1, 2700, 1),
    ("Daniel", "Ortiz", "Cleaning", "Team lead", 0, 3200, 5),
    ("Priya", "Nair", "Cleaning", "Cleaner", 0, 2450, 2),
    ("Tom", "Becker", "Cleaning", "Cleaner", 0, 2450, 1),
    ("Grace", "Okafor", "Cleaning", "Cleaner", 1, 2450, 2),
    ("Leo", "Martins", "Cleaning", "Cleaner", 1, 2400, 1),
    ("Anna", "Kowalska", "Cleaning", "Team lead", 1, 3150, 4),
    ("Sam", "Wright", "Repairs", "Technician", 0, 3350, 3),
    ("Yusuf", "Demir", "Repairs", "Technician", 1, 3300, 2),
    ("Ella", "Novak", "Repairs", "Apprentice", 1, 2100, 0),
]
OFTEN_LATE = 7
CONTRACT_ENDING = 11

# Name, code, unit cost, reorder level, used per week, left in stock now, location.
STOCK = [
    ("Floor cleaner, 5 litres", "CLN-101", "18.50", 12, 9, 7, 0),
    ("Glass cleaner, 1 litre", "CLN-102", "4.20", 20, 10, 64, 0),
    ("Microfibre cloths, pack of 20", "CLN-110", "11.00", 10, 5, 38, 0),
    ("Bin bags, roll of 50", "CLN-120", "6.75", 25, 14, 92, 0),
    ("Nitrile gloves, box of 100", "SAF-201", "9.40", 15, 8, 41, 1),
    ("Disinfectant, 5 litres", "CLN-103", "21.00", 10, 6, 33, 1),
    ("Air filters, standard", "REP-301", "13.80", 12, 6, 47, 1),
    ("Pipe sealant", "REP-310", "7.60", 8, 3, 26, 1),
    ("LED bulbs, pack of 10", "REP-320", "16.90", 10, 4, 29, 1),
]

PURCHASES = "Supplies"
FUEL = "Fuel"
MARKETING = "Marketing"


def _money(value: float | Decimal) -> Decimal:
    return Decimal(str(value)).quantize(Decimal("0.01"))


def _is_workday(day: date) -> bool:
    return day.weekday() < 5


def _days(start: date, end: date) -> list[date]:
    return [start + timedelta(days=n) for n in range((end - start).days + 1)]


def _month_end(first: date) -> date:
    return add_months(first, 1) - timedelta(days=1)


class DemoBusiness:
    """Builds the rows, grouped by table in the order in which they can be inserted."""

    def __init__(self, *, org_id: uuid.UUID, user_id: uuid.UUID, today: date, tz: ZoneInfo, now: datetime | None = None):
        self.org_id = org_id
        self.user_id = user_id
        self.today = today
        self.tz = tz
        self.now = now or datetime.now(tz=UTC)
        self.this_month = month_start(today)
        self.locations = [uuid.uuid4(), uuid.uuid4()]
        self.people = [uuid.uuid4() for _ in PEOPLE]
        self.transactions: list[dict] = []
        self.payroll_expense: dict[date, uuid.UUID] = {}

    def rows(self) -> list[tuple[type, list[dict]]]:
        self._add_transactions()
        attendance, leave = self._attendance_and_leave()
        return [
            (Location, self._locations()),
            (Category, self._categories()),
            (Transaction, self.transactions),
            (MonthlyAggregate, self._monthly_totals()),
            (Budget, self._budgets()),
            *self._stock(),
            *self._team(),
            *leave,
            (WorkforceAttendanceRecord, attendance),
            *self._payroll(attendance),
            (WorkforceAnnouncement, self._announcements()),
        ]

    @property
    def starting_cash(self) -> Decimal:
        """Chosen so that the business had a believable balance when this month began."""
        before = sum(
            (t["amount"] if t["type"] == "REVENUE" else -t["amount"])
            for t in self.transactions
            if t["date"] < self.this_month
        )
        return (Decimal(CASH_AT_LAST_MONTH_END) - before).quantize(Decimal("1E2")).quantize(Decimal("0.01"))

    def _mine(self, **values) -> dict:
        return {"org_id": self.org_id, "created_by_user_id": self.user_id, **values}

    # Money

    def _locations(self) -> list[dict]:
        return [
            self._mine(id=self.locations[0], name="Downtown", code="DT"),
            self._mine(id=self.locations[1], name="Northside", code="NS"),
        ]

    def _categories(self) -> list[dict]:
        names = [PURCHASES, FUEL, "Software", "Insurance", "Utilities", "Repairs"]
        return [{"org_id": self.org_id, "name": name, "type": "EXPENSE", "is_default": False} for name in names]

    def _add(
        self, day: date, kind: str, category: str, amount: float, vendor: str | None = None,
        location: int | None = None, notes: str | None = None,
    ) -> uuid.UUID | None:
        if day > self.today:
            return None
        row_id = uuid.uuid4()
        self.transactions.append(
            {
                "id": row_id,
                "org_id": self.org_id,
                "created_by": self.user_id,
                "date": day,
                "type": kind,
                "category": category,
                "amount": _money(amount),
                "vendor": vendor,
                "location_id": None if location is None else self.locations[location],
                "notes": notes,
            }
        )
        return row_id

    def _add_transactions(self) -> None:
        for months_ago in range(MONTHS_OF_HISTORY, -1, -1):
            self._add_month(add_months(self.this_month, -months_ago), months_ago)

    def _add_month(self, first: date, months_ago: int) -> None:
        # The month decides its own random numbers, so history does not change from one day to the next.
        rng = Random(f"brightside-{first:%Y-%m}")
        last = _month_end(first)

        def near(value: float, spread: float = 0.08) -> float:
            return value * rng.uniform(1 - spread, 1 + spread)

        def on(day: int) -> date:
            return min(first + timedelta(days=day - 1), last)

        for customer, day, amount in CONTRACTS:
            if customer == LOST_CUSTOMER and months_ago <= LOST_MONTHS_AGO:
                continue
            self._add(
                on(day), "REVENUE", "Services", amount, customer, 0 if day % 2 else 1, "Monthly cleaning contract"
            )
        dearer = 1.32 if months_ago <= DEARER_SUPPLIES_MONTHS_AGO else 1.0
        for day in _days(first, last):
            if _is_workday(day):
                self._add(day, "REVENUE", "Sales", near(800, 0.3), "Card payments", 0, "Repair and one-off jobs")
                self._add(day, "REVENUE", "Sales", near(590, 0.3), "Card payments", 1, "Repair and one-off jobs")
            if day.weekday() == 1:
                self._add(day, "EXPENSE", PURCHASES, near(690, 0.15) * dearer, "CleanPro Wholesale", 0)
                self._add(day, "EXPENSE", PURCHASES, near(520, 0.15) * dearer, "CleanPro Wholesale", 1)
            if day.weekday() == 3:
                self._add(day, "EXPENSE", PURCHASES, near(330, 0.2) * dearer, "Toolbox Trade Centre", rng.randrange(2))
            if day.weekday() == 4:
                self._add(day, "EXPENSE", FUEL, near(265, 0.12), "City Fuel", 0)
                self._add(day, "EXPENSE", FUEL, near(215, 0.12), "City Fuel", 1)

        self._add(on(1), "EXPENSE", "Rent", 2900, "Dockside Properties", 0)
        self._add(on(1), "EXPENSE", "Rent", 2150, "Northside Estates", 1)
        self._add(on(2), "EXPENSE", "Software", 189, "Job planning app")
        self._add(on(4), "EXPENSE", "Software", 74, "Accounting app")
        self._add(on(5), "EXPENSE", "Insurance", 1120, "Shield Insurance")
        self._add(on(12), "EXPENSE", "Utilities", near(410), "City Power", 0)
        self._add(on(12), "EXPENSE", "Utilities", near(330), "City Power", 1)
        self._add(on(15), "EXPENSE", "Repairs", near(620, 0.35), "Van Care Garage")
        self._add(on(20), "EXPENSE", "Misc", near(240, 0.25), "Office and small items")
        for day in (7, 18):
            self._add(on(day), "EXPENSE", MARKETING, near(740, 0.12), "Online ads")
        if months_ago == 0:
            campaign = max(self.this_month, self.today - timedelta(days=2))
            self._add(campaign, "EXPENSE", MARKETING, 3150, "Bright Ideas Agency", notes="New customer campaign")
        else:
            # This month's pay has not gone out yet.
            paid = self._add(
                last, "EXPENSE", "Payroll", sum(pay for *_, pay, _ in PEOPLE), notes=f"Payroll {first} to {last} (net pay)"
            )
            if paid:
                self.payroll_expense[first] = paid

    def _monthly_totals(self) -> list[dict]:
        totals: dict[date, dict[str, Decimal]] = {}
        for row in self.transactions:
            month = totals.setdefault(month_start(row["date"]), {"REVENUE": Decimal(0), "EXPENSE": Decimal(0)})
            month[row["type"]] += row["amount"]
        return [
            {
                "org_id": self.org_id,
                "year_month": month,
                "revenue_total": t["REVENUE"],
                "expense_total": t["EXPENSE"],
                "net_total": t["REVENUE"] - t["EXPENSE"],
            }
            for month, t in totals.items()
        ]

    def _budgets(self) -> list[dict]:
        plan = {
            "Payroll": sum(pay for *_, pay, _ in PEOPLE),
            PURCHASES: 7600,
            "Rent": 5050,
            MARKETING: 1800,
            FUEL: 2300,
            "Software": 300,
        }
        return [
            self._mine(category=name, period_month=add_months(self.this_month, -ago), planned_amount=_money(amount))
            for ago in range(3)
            for name, amount in plan.items()
        ]

    # Stock

    def _stock(self) -> list[tuple[type, list[dict]]]:
        rng = Random("brightside-stock")
        items, levels, events, orders = [], [], [], []
        first_day = self.today - timedelta(days=42)
        for name, sku, cost, reorder, weekly, left, place in STOCK:
            item_id, location_id = uuid.uuid4(), self.locations[place]
            items.append(
                self._mine(
                    id=item_id, location_id=location_id, sku=sku, name=name, unit_cost=Decimal(cost),
                    reorder_point=Decimal(reorder),
                )
            )
            used = [max(1, round(weekly / 2 * rng.uniform(0.8, 1.2))) for _ in range(12)]
            moves = [(first_day, "INBOUND", left + sum(used), "Opening count")]
            moves += [(first_day + timedelta(days=3 + n * 3), "OUTBOUND", q, "Used on jobs") for n, q in enumerate(used)]
            for day, kind, quantity, reference in moves:
                events.append(
                    self._mine(
                        item_id=item_id, location_id=location_id, event_type=kind, quantity=Decimal(quantity),
                        delta_qty=Decimal(quantity if kind == "INBOUND" else -quantity), unit_cost=Decimal(cost),
                        occurred_at=self._at(day, 9), reference=reference,
                    )
                )
            levels.append(
                {"org_id": self.org_id, "item_id": item_id, "location_id": location_id, "on_hand_qty": Decimal(left)}
            )
            if sku == "CLN-102":
                orders.append(
                    self._mine(
                        item_id=item_id, location_id=location_id, quantity=Decimal(48), unit_cost=Decimal(cost),
                        expected_date=self.today + timedelta(days=6), external_ref="PO-1042",
                    )
                )
        return [
            (InventoryItem, items),
            (InventoryStockLevel, levels),
            (InventoryStockEvent, events),
            (InventoryPurchaseOrder, orders),
        ]

    # Team

    def _at(self, day: date, hour: int, minute: int = 0) -> datetime:
        return datetime.combine(day, time(hour, minute), tzinfo=self.tz).astimezone(UTC)

    def _team(self) -> list[tuple[type, list[dict]]]:
        departments = {name: uuid.uuid4() for name in dict.fromkeys(p[2] for p in PEOPLE)}
        titles = {name: uuid.uuid4() for name in dict.fromkeys(p[3] for p in PEOPLE)}
        shift_id = uuid.uuid4()
        employees = []
        for n, (first, last, department, title, place, pay, years) in enumerate(PEOPLE):
            started = self.today - timedelta(days=years * 365 + 120 + n * 9)
            employees.append(
                self._mine(
                    id=self.people[n], employee_code=f"E{n + 1:03d}", first_name=first, last_name=last,
                    email=f"{first}.{last}@brightside.example".lower(), department_id=departments[department],
                    title_id=titles[title], manager_employee_id=None if n == 0 else self.people[0],
                    location_id=self.locations[place], start_date=started, base_salary=_money(pay),
                    contract_end=self.today + timedelta(days=19) if n == CONTRACT_ENDING else None,
                )
            )
        return [
            (WorkforceDepartment, [self._mine(id=i, name=name) for name, i in departments.items()]),
            (WorkforceTitle, [self._mine(id=i, name=name) for name, i in titles.items()]),
            # The manager goes in first: the others point to this person.
            (WorkforceEmployee, employees[:1]),
            (WorkforceEmployee, employees[1:]),
            (WorkforceShift, [self._mine(id=shift_id, name="Day shift", start_time=time(8), end_time=time(16))]),
            (
                WorkforceShiftAssignment,
                [
                    self._mine(employee_id=person, shift_id=shift_id, effective_from=add_months(self.this_month, -2))
                    for person in self.people
                ],
            ),
        ]

    def _next_workday(self, day: date) -> date:
        while not _is_workday(day):
            day += timedelta(days=1)
        return day

    def _attendance_and_leave(self) -> tuple[list[dict], list[tuple[type, list[dict]]]]:
        annual, sick = uuid.uuid4(), uuid.uuid4()
        away_from = self._next_workday(self.today - timedelta(days=24))
        ill_on = self._next_workday(self.today - timedelta(days=9))
        # Person, type, first day, working days, status, reason.
        plans = [
            (4, annual, away_from, 3, "APPROVED", "Family visit"),
            (9, sick, ill_on, 1, "APPROVED", "Flu"),
            (5, annual, self._next_workday(self.today + timedelta(days=12)), 5, "PENDING", "Family holiday"),
            (2, annual, self._next_workday(self.today + timedelta(days=5)), 1, "PENDING", "Moving house"),
        ]
        requests, away = [], set()
        used = {(p, t): 0 for p in range(len(PEOPLE)) for t in (annual, sick)}
        waiting = dict(used)
        for person, kind, start, length, status, reason in plans:
            days = [d for d in _days(start, start + timedelta(days=14)) if _is_workday(d)][:length]
            approved = status == "APPROVED"
            (used if approved else waiting)[(person, kind)] += length
            if approved:
                away.update((person, d) for d in days)
            requests.append(
                self._mine(
                    employee_id=self.people[person], leave_type_id=kind, start_date=days[0], end_date=days[-1],
                    days=Decimal(length), status=status, reason=reason,
                    reviewed_by_user_id=self.user_id if approved else None, reviewed_at=self.now if approved else None,
                )
            )
        leave = [
            (
                WorkforceLeaveType,
                [self._mine(id=annual, name="Annual leave", code="AL"), self._mine(id=sick, name="Sick leave", code="SL")],
            ),
            (
                WorkforceLeaveBalance,
                [
                    self._mine(
                        employee_id=self.people[p], leave_type_id=t, year=self.today.year,
                        allocated_days=Decimal(20 if t == annual else 10), used_days=Decimal(used[(p, t)]),
                        pending_days=Decimal(waiting[(p, t)]),
                    )
                    for p, t in used
                ],
            ),
            (WorkforceLeaveRequest, requests),
        ]
        return self._attendance(away), leave

    def _attendance(self, away: set[tuple[int, date]]) -> list[dict]:
        rows = []
        # Finished days only: what today looks like depends on the hour at which the demo is opened.
        for day in _days(add_months(self.this_month, -1), self.today - timedelta(days=1)):
            if not _is_workday(day):
                continue
            rng = Random(f"brightside-work-{day}")
            days_ago = (self.today - day).days
            for n, person in enumerate(self.people):
                on_leave = (n, day) in away
                late = (n == OFTEN_LATE and days_ago <= 12 and days_ago % 2 == 1) or rng.random() < 0.02
                late_by = rng.randint(14, 38) if late else 0
                came = self._at(day, 8) + timedelta(minutes=late_by or rng.randint(-6, 4))
                left = self._at(day, 16) + timedelta(minutes=rng.randint(0, 9) + (35 if n == 9 and day.weekday() == 2 else 0))
                worked = 0 if on_leave else int((left - came).total_seconds() // 60)
                rows.append(
                    self._mine(
                        employee_id=person, work_date=day, status="LEAVE" if on_leave else "LATE" if late else "PRESENT",
                        clock_in_at=None if on_leave else came, clock_out_at=None if on_leave else left,
                        is_late=late and not on_leave, minutes_late=0 if on_leave else late_by, worked_minutes=worked,
                        overtime_minutes=max(0, worked - 480), payable_hours=_money(worked / 60),
                    )
                )
        return rows

    def _payroll(self, attendance: list[dict]) -> list[tuple[type, list[dict]]]:
        periods, entries = [], []
        for first in (add_months(self.this_month, -1), self.this_month):
            last, period_id = _month_end(first), uuid.uuid4()
            paid = first != self.this_month
            status, done_at = ("PAID", self._at(last, 15)) if paid else ("DRAFT", None)
            who = self.user_id if paid else None
            periods.append(
                self._mine(
                    id=period_id, start_date=first, end_date=last, status=status, approved_by_user_id=who,
                    approved_at=done_at, paid_by_user_id=who, paid_at=done_at,
                    expense_transaction_id=self.payroll_expense.get(first),
                )
            )
            for person, (*_, pay, _years) in zip(self.people, PEOPLE, strict=True):
                days = [a for a in attendance if a["employee_id"] == person and first <= a["work_date"] <= last]
                worked = sum(a["worked_minutes"] for a in days)
                entries.append(
                    self._mine(
                        payroll_period_id=period_id, employee_id=person, base_salary=_money(pay), worked_minutes=worked,
                        overtime_minutes=sum(a["overtime_minutes"] for a in days), payable_hours=_money(worked / 60),
                        gross_pay=_money(pay), net_pay=_money(pay), status=status, is_locked=paid,
                    )
                )
        return [(WorkforcePayrollPeriod, periods), (WorkforcePayrollEntry, entries)]

    def _announcements(self) -> list[dict]:
        return [
            self._mine(
                title="New safety gloves have arrived",
                body="Please collect a box from the Northside store before your next job. The old ones go back to the office.",
                status="PUBLISHED",
                published_at=self.now - timedelta(days=3),
            )
        ]
