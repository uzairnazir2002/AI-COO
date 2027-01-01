from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from statistics import median, pstdev
import uuid

from sqlalchemy import Integer, and_, case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.business_time import add_months, month_start, org_today, today_in
from app.core.money import DEFAULT_CURRENCY, format_money, org_currency
from app.domain.models.alert import Alert
from app.domain.models.location import Location
from app.domain.models.organization_setting import OrganizationSetting
from app.domain.models.transaction import Transaction
from app.domain.repos.alerts_repo import AlertRepo
from app.domain.repos.analytics_repo import AnalyticsRepo
from app.domain.repos.audit_repo import AuditRepo
from app.domain.repos.budget_repo import BudgetRepo
from app.domain.repos.inventory_repo import InventoryRepo
from app.domain.repos.location_repo import LocationRepo
from app.domain.models.workforce_attendance_record import WorkforceAttendanceRecord
from app.domain.models.workforce_employee import WorkforceEmployee
from app.domain.models.workforce_leave_request import WorkforceLeaveRequest
from app.domain.models.workforce_payroll_period import WorkforcePayrollPeriod
from app.domain.models.workforce_announcement import WorkforceAnnouncement
from app.domain.models.workforce_announcement_receipt import WorkforceAnnouncementReceipt
from app.domain.services.analytics_service import AnalyticsService
from app.domain.services.budget_service import BudgetService
from app.domain.services.inventory_service import InventoryService


MIN_SPIKE = Decimal("1.25")


def _count(number: int, noun: str) -> str:
    return f"1 {noun} is" if number == 1 else f"{number} {noun}s are"


def _people(number: int) -> str:
    return "1 person has" if number == 1 else f"{number} people have"


def _percent(value: Decimal) -> str:
    return f"{value:.0f}%"


def _days(value: Decimal) -> str:
    days = int(value)
    return "1 day" if days == 1 else f"{days} days"


class AlertsService:
    def __init__(self, db: AsyncSession, repo: AlertRepo, audit_repo: AuditRepo | None = None):
        self.db = db
        self.repo = repo
        self.audit_repo = audit_repo
        self.today = today_in(timezone.utc)
        self._seen: set[str] = set()
        self.currency = DEFAULT_CURRENCY

    async def list_alerts(self, org_id, status, assigned_to_user_id=None, location_id=None):
        rows = await self.repo.list_alerts(
            org_id,
            status,
            assigned_to_user_id=assigned_to_user_id,
            location_id=location_id,
        )
        return sorted(rows, key=self._alert_rank_key, reverse=True)

    @staticmethod
    def _alert_rank_key(alert: Alert):
        severity_weight = {"HIGH": 3, "MEDIUM": 2, "LOW": 1}.get(str(alert.severity).upper(), 0)
        meta = alert.meta or {}
        impact_raw = meta.get("impact") or meta.get("variance_pct") or meta.get("share_pct") or "0"
        try:
            impact_val = abs(Decimal(str(impact_raw)))
        except Exception:
            impact_val = Decimal("0")
        return (severity_weight, impact_val, alert.created_at.timestamp())

    async def dismiss(self, alert):
        alert.status = "DISMISSED"
        await self.repo.save(alert)

    @staticmethod
    def _utc_now_naive() -> datetime:
        # alerts.assigned_at / acknowledged_at are stored as TIMESTAMP WITHOUT TIME ZONE.
        return datetime.now(timezone.utc).replace(tzinfo=None)

    async def assign(self, *, alert: Alert, assignee_user_id: uuid.UUID | None, actor_user_id: uuid.UUID):
        alert.assigned_to_user_id = assignee_user_id
        alert.assigned_by_user_id = actor_user_id
        alert.assigned_at = self._utc_now_naive()
        alert.acknowledged_at = None
        await self.repo.save(alert)

    async def acknowledge(self, *, alert: Alert):
        alert.acknowledged_at = self._utc_now_naive()
        await self.repo.save(alert)

    async def detect_and_create(self, org_id) -> int:
        """Check every rule against today's data. Returns how many new alerts were raised.

        One problem has one alert: it is updated while the problem lasts and closed when the problem is gone.
        """
        # One check at a time per business, or two could both raise the same alert.
        await self.db.scalar(select(func.pg_advisory_xact_lock(func.hashtextextended(f"alerts:{org_id}", 0))))
        self.today = await org_today(self.db, org_id)
        self.currency = await org_currency(self.db, org_id)
        self._seen = set()
        settings = await self.db.scalar(select(OrganizationSetting).where(OrganizationSetting.org_id == org_id))
        anomaly_mult = Decimal(str(getattr(settings, "anomaly_spike_multiplier", Decimal("1.5"))))
        vendor_threshold = Decimal(
            str(getattr(settings, "vendor_concentration_threshold_pct", Decimal("50.00")))
        )
        budget_threshold = Decimal(
            str(getattr(settings, "budget_variance_alert_threshold_pct", Decimal("10.00")))
        )
        misc_growth_mult = Decimal(str(getattr(settings, "misc_growth_multiplier", Decimal("1.4"))))
        contexts = await self._detection_contexts(org_id)
        created = 0
        for location in contexts:
            created += await self._detect_anomaly(org_id, anomaly_mult, location=location)
            created += await self._detect_vendor_concentration(org_id, vendor_threshold, location=location)
            created += await self._detect_budget_threshold(org_id, budget_threshold, location=location)
            created += await self._detect_misc_growth(org_id, misc_growth_mult, location=location)
            created += await self._detect_margin_decline(org_id, location=location)
            created += await self._detect_subscription_creep(org_id, location=location)
            created += await self._detect_inventory_stockout_risk(org_id, location=location)
            # Phase 7 — Workforce intelligence alerts (org-wide only; location ignored for now).
            if location is None:
                created += await self._detect_runway(org_id)
                created += await self._detect_workforce_missing_checkout(org_id)
                created += await self._detect_workforce_repeated_lateness(org_id)
                created += await self._detect_workforce_pending_leave(org_id)
                created += await self._detect_workforce_payroll_due(org_id)
                created += await self._detect_workforce_unpaid_payroll(org_id)
                created += await self._detect_workforce_high_absenteeism(org_id)
                created += await self._detect_workforce_overtime_threshold(org_id)
                created += await self._detect_workforce_contract_expiry(org_id)
                created += await self._detect_workforce_announcement_ack(org_id)
        await self.repo.resolve_missing(org_id, seen=self._seen, now=self._utc_now_naive())
        return created

    async def _detect_runway(self, org_id: uuid.UUID) -> int:
        runway = await AnalyticsService(AnalyticsRepo(self.db)).runway(org_id)
        if not runway["alert"]:
            return 0
        days, threshold = runway["runway_days"], runway["threshold_days"]
        out_of_cash = days == 0
        return await self._raise_alert(
            Alert(
                org_id=org_id,
                location_id=None,
                kind="RUNWAY",
                severity="HIGH" if out_of_cash or days * 2 < threshold else "MEDIUM",
                title="Cash has run out" if out_of_cash else f"Cash lasts about {days} days",
                description=(
                    "The cash balance is zero or below. If that looks wrong, check the starting cash in Settings."
                    if out_of_cash
                    else f"At the current average loss per month, cash runs out in about {days} days. "
                    f"You asked to be warned below {threshold} days."
                ),
                meta={
                    "subkind": "LOW_RUNWAY",
                    "runway_days": days,
                    "threshold_days": threshold,
                    "cash_balance": str(runway["cash_balance"]),
                    "monthly_burn": str(runway["monthly_burn"]) if runway["monthly_burn"] is not None else None,
                    "impact": str(abs(runway["monthly_burn"] or 0)),
                },
            ),
            "LOW_RUNWAY",
            audit_action="alert.detect.runway",
        )

    async def _detect_workforce_missing_checkout(self, org_id: uuid.UUID) -> int:
        today = self.today
        count = await self.db.scalar(
            select(func.count()).select_from(WorkforceAttendanceRecord).where(
                WorkforceAttendanceRecord.org_id == org_id,
                # Not today: people who are still at work have not checked out yet.
                WorkforceAttendanceRecord.work_date >= today - timedelta(days=7),
                WorkforceAttendanceRecord.work_date < today,
                WorkforceAttendanceRecord.missing_checkout.is_(True),
            )
        )
        c = int(count or 0)
        if c <= 0:
            return 0
        return await self._raise_alert(
            Alert(
                org_id=org_id,
                location_id=None,
                kind="WORKFORCE",
                severity="MEDIUM" if c < 3 else "HIGH",
                title="Missing check-outs",
                description=f"{_count(c, 'attendance record')} missing a check-out in the last 7 days.",
                meta={"subkind": "WORKFORCE_MISSING_CHECKOUT", "date": today.isoformat(), "count": c, "impact": str(c)},
            ),
            "WORKFORCE_MISSING_CHECKOUT",
            audit_action="alert.detect.workforce_missing_checkout",
            audit_metadata={"date": today.isoformat(), "count": c},
        )

    async def _detect_workforce_repeated_lateness(self, org_id: uuid.UUID) -> int:
        # Flag if any employee has >= 3 late days in last 14 days.
        end = self.today
        start = end - timedelta(days=13)
        rows = await self.db.execute(
            select(
                WorkforceAttendanceRecord.employee_id,
                func.sum(func.cast(WorkforceAttendanceRecord.is_late, Integer)).label("late_days"),
            )
            .where(
                WorkforceAttendanceRecord.org_id == org_id,
                WorkforceAttendanceRecord.work_date >= start,
                WorkforceAttendanceRecord.work_date <= end,
            )
            .group_by(WorkforceAttendanceRecord.employee_id)
            .having(func.sum(func.cast(WorkforceAttendanceRecord.is_late, Integer)) >= 3)
            .limit(5)
        )
        top = [(str(emp_id), int(late_days or 0)) for emp_id, late_days in rows.all()]
        if not top:
            return 0
        max_late = max(v for _, v in top)
        return await self._raise_alert(
            Alert(
                org_id=org_id,
                location_id=None,
                kind="WORKFORCE",
                severity="MEDIUM" if max_late < 5 else "HIGH",
                title="People are often late",
                description=f"{_people(len(top))} been late 3 or more times in the last 14 days.",
                meta={
                    "subkind": "WORKFORCE_REPEATED_LATENESS",
                    "from": start.isoformat(),
                    "to": end.isoformat(),
                    "top": top,
                    "impact": str(max_late),
                },
            ),
            "WORKFORCE_REPEATED_LATENESS",
            audit_action="alert.detect.workforce_repeated_lateness",
            audit_metadata={"from": start.isoformat(), "to": end.isoformat(), "top": top},
        )

    async def _detect_workforce_pending_leave(self, org_id: uuid.UUID) -> int:
        count = await self.db.scalar(
            select(func.count()).select_from(WorkforceLeaveRequest).where(
                WorkforceLeaveRequest.org_id == org_id,
                WorkforceLeaveRequest.status == "PENDING",
            )
        )
        c = int(count or 0)
        if c <= 0:
            return 0
        return await self._raise_alert(
            Alert(
                org_id=org_id,
                location_id=None,
                kind="WORKFORCE",
                severity="LOW" if c < 5 else "MEDIUM",
                title="Leave requests waiting for approval",
                description=f"{_count(c, 'leave request')} waiting for a decision.",
                meta={"subkind": "WORKFORCE_PENDING_LEAVE", "count": c, "impact": str(c)},
            ),
            "WORKFORCE_PENDING_LEAVE",
            audit_action="alert.detect.workforce_pending_leave",
            audit_metadata={"count": c},
        )

    async def _count_unpaid_periods(self, org_id: uuid.UUID, *conditions) -> int:
        count = await self.db.scalar(
            select(func.count())
            .select_from(WorkforcePayrollPeriod)
            .where(WorkforcePayrollPeriod.org_id == org_id, WorkforcePayrollPeriod.status != "PAID", *conditions)
        )
        return int(count or 0)

    async def _detect_workforce_payroll_due(self, org_id: uuid.UUID) -> int:
        count = await self._count_unpaid_periods(
            org_id,
            WorkforcePayrollPeriod.end_date >= self.today,
            WorkforcePayrollPeriod.end_date <= self.today + timedelta(days=7),
        )
        if count == 0:
            return 0
        return await self._raise_alert(
            Alert(
                org_id=org_id,
                location_id=None,
                kind="WORKFORCE",
                severity="LOW",
                title="Payroll due soon",
                description=f"{_count(count, 'payroll period')} not paid yet and ending within 7 days.",
                meta={"subkind": "WORKFORCE_PAYROLL_DUE", "due_periods": count, "impact": str(count)},
            ),
            "WORKFORCE_PAYROLL_DUE",
            audit_action="alert.detect.workforce_payroll_due",
        )

    async def _detect_workforce_unpaid_payroll(self, org_id: uuid.UUID) -> int:
        count = await self._count_unpaid_periods(org_id, WorkforcePayrollPeriod.end_date < self.today)
        if count == 0:
            return 0
        return await self._raise_alert(
            Alert(
                org_id=org_id,
                location_id=None,
                kind="WORKFORCE",
                severity="HIGH",
                title="Payroll is overdue",
                description=f"{_count(count, 'payroll period')} already ended but not marked as paid.",
                meta={"subkind": "WORKFORCE_UNPAID_PAYROLL", "count": count, "impact": str(count)},
            ),
            "WORKFORCE_UNPAID_PAYROLL",
            audit_action="alert.detect.workforce_unpaid_payroll",
        )

    async def _detect_workforce_high_absenteeism(self, org_id: uuid.UUID) -> int:
        end = self.today
        start = end - timedelta(days=13)
        rows = await self.db.execute(
            select(
                func.count().label("total"),
                func.sum(case((WorkforceAttendanceRecord.status == "ABSENT", 1), else_=0)).label("absent"),
            ).where(
                WorkforceAttendanceRecord.org_id == org_id,
                WorkforceAttendanceRecord.work_date >= start,
                WorkforceAttendanceRecord.work_date <= end,
            )
        )
        total, absent = rows.one()
        t = int(total or 0)
        a = int(absent or 0)
        if t <= 0:
            return 0
        ratio = (Decimal(a) / Decimal(t) * Decimal("100")).quantize(Decimal("0.01"))
        if ratio < Decimal("15.00"):
            return 0
        sev = "MEDIUM" if ratio < Decimal("25.00") else "HIGH"
        return await self._raise_alert(
            Alert(
                org_id=org_id,
                location_id=None,
                kind="WORKFORCE",
                severity=sev,
                title="Many people are absent",
                description=f"In the last 14 days people were absent {a} out of {t} times ({_percent(ratio)}).",
                meta={
                    "subkind": "WORKFORCE_HIGH_ABSENTEEISM",
                    "from": start.isoformat(),
                    "to": end.isoformat(),
                    "absent": a,
                    "total": t,
                    "absence_rate_pct": str(ratio),
                    "impact": str(ratio),
                },
            ),
            "WORKFORCE_HIGH_ABSENTEEISM",
            audit_action="alert.detect.workforce_high_absenteeism",
            audit_metadata={"from": start.isoformat(), "to": end.isoformat(), "absence_rate_pct": str(ratio)},
        )

    async def _detect_workforce_overtime_threshold(self, org_id: uuid.UUID) -> int:
        end = self.today
        start = end - timedelta(days=29)
        rows = await self.db.execute(
            select(
                WorkforceAttendanceRecord.employee_id,
                func.sum(func.coalesce(WorkforceAttendanceRecord.overtime_minutes, 0)).label("ot_minutes"),
            )
            .where(
                WorkforceAttendanceRecord.org_id == org_id,
                WorkforceAttendanceRecord.work_date >= start,
                WorkforceAttendanceRecord.work_date <= end,
            )
            .group_by(WorkforceAttendanceRecord.employee_id)
            .having(func.sum(func.coalesce(WorkforceAttendanceRecord.overtime_minutes, 0)) >= 600)
            .limit(10)
        )
        top = [(str(emp_id), int(ot_minutes or 0)) for emp_id, ot_minutes in rows.all()]
        if not top:
            return 0
        max_ot = max(v for _, v in top)
        return await self._raise_alert(
            Alert(
                org_id=org_id,
                location_id=None,
                kind="WORKFORCE",
                severity="MEDIUM" if max_ot < 1200 else "HIGH",
                title="Too much overtime",
                description=f"{_people(len(top))} gone over the overtime limit in the last 30 days.",
                meta={
                    "subkind": "WORKFORCE_OVERTIME_THRESHOLD",
                    "from": start.isoformat(),
                    "to": end.isoformat(),
                    "threshold_minutes": 600,
                    "top": top,
                    "impact": str(max_ot),
                },
            ),
            "WORKFORCE_OVERTIME",
            audit_action="alert.detect.workforce_overtime_threshold",
            audit_metadata={"from": start.isoformat(), "to": end.isoformat(), "top": top},
        )

    async def _detect_workforce_contract_expiry(self, org_id: uuid.UUID) -> int:
        today = self.today
        window_end = today + timedelta(days=30)
        expiring = await self.db.scalar(
            select(func.count()).select_from(WorkforceEmployee).where(
                WorkforceEmployee.org_id == org_id,
                WorkforceEmployee.is_active.is_(True),
                WorkforceEmployee.contract_end.is_not(None),
                WorkforceEmployee.contract_end >= today,
                WorkforceEmployee.contract_end <= window_end,
            )
        )
        c = int(expiring or 0)
        if c <= 0:
            return 0
        return await self._raise_alert(
            Alert(
                org_id=org_id,
                location_id=None,
                kind="WORKFORCE",
                severity="LOW" if c < 3 else "MEDIUM",
                title="Contracts ending soon",
                description=f"{_count(c, 'employee contract')} ending within 30 days.",
                meta={"subkind": "WORKFORCE_CONTRACT_EXPIRY", "count": c, "window_days": 30, "impact": str(c)},
            ),
            "WORKFORCE_CONTRACT_EXPIRY",
            audit_action="alert.detect.workforce_contract_expiry",
            audit_metadata={"count": c, "window_days": 30},
        )

    async def _detect_workforce_announcement_ack(self, org_id: uuid.UUID) -> int:
        today = self.today
        ann_rows = await self.db.execute(
            select(WorkforceAnnouncement.id)
            .where(
                WorkforceAnnouncement.org_id == org_id,
                WorkforceAnnouncement.status == "PUBLISHED",
                WorkforceAnnouncement.acknowledgement_required.is_(True),
                WorkforceAnnouncement.published_at.is_not(None),
                func.coalesce(WorkforceAnnouncement.expires_at, today) >= today,
            )
            .limit(200)
        )
        announcement_ids = [r[0] for r in ann_rows.all()]
        if not announcement_ids:
            return 0
        acked = await self.db.execute(
            select(WorkforceAnnouncementReceipt.announcement_id)
            .where(
                WorkforceAnnouncementReceipt.announcement_id.in_(announcement_ids),
                WorkforceAnnouncementReceipt.acknowledged_at.is_not(None),
            )
            .group_by(WorkforceAnnouncementReceipt.announcement_id)
        )
        acked_set = {r[0] for r in acked.all()}
        unacked = sum(1 for a_id in announcement_ids if a_id not in acked_set)
        if unacked <= 0:
            return 0
        return await self._raise_alert(
            Alert(
                org_id=org_id,
                location_id=None,
                kind="WORKFORCE",
                severity="LOW" if unacked < 3 else "MEDIUM",
                title="Announcements nobody has confirmed",
                description=f"{_count(unacked, 'announcement')} not confirmed as read by anyone yet.",
                meta={"subkind": "WORKFORCE_ANNOUNCEMENT_ACK", "count": unacked, "impact": str(unacked)},
            ),
            "WORKFORCE_ANNOUNCEMENT_ACK",
            audit_action="alert.detect.workforce_announcement_ack",
            audit_metadata={"count": unacked},
        )

    async def _detection_contexts(self, org_id: uuid.UUID) -> list[Location | None]:
        active_locations = await LocationRepo(self.db).list_by_org(org_id=org_id, include_inactive=False)
        return [None, *active_locations]

    async def _raise_alert(
        self,
        alert: Alert,
        identity: str,
        *,
        audit_action: str | None = None,
        audit_metadata: dict | None = None,
    ) -> int:
        """Raise the alert, or refresh the one that already exists for this problem.

        `identity` names the problem without its figures ("BUDGET:Marketing:2027-01"), so changing figures
        update one alert instead of adding another. A dismissed alert stays dismissed while the problem lasts.
        """
        fingerprint = f"{identity}@{alert.location_id or 'all'}"[:255]
        self._seen.add(fingerprint)
        existing = await self.repo.active_for(alert.org_id, fingerprint)
        if existing is not None:
            existing.severity = alert.severity
            existing.title = alert.title
            existing.description = alert.description
            existing.meta = alert.meta
            await self.repo.save(existing)
            return 0
        alert.fingerprint = fingerprint
        await self.repo.save(alert)
        if self.audit_repo and audit_action:
            await self.audit_repo.log(
                actor_user_id=None,
                org_id=alert.org_id,
                action=audit_action,
                entity_type="alert",
                entity_id=str(alert.id),
                metadata_json=audit_metadata or (alert.meta or {}),
            )
        return 1

    def _months_up_to_now(self, count: int) -> tuple[date, date]:
        """First day of the month `count` months ago, and the first day of this month."""
        this_month = month_start(self.today)
        return add_months(this_month, -count), this_month

    @staticmethod
    def _location_filters(location: Location | None) -> list:
        if location is None:
            return []
        return [Transaction.location_id == location.id]

    @staticmethod
    def _location_suffix(location: Location | None) -> str:
        if location is None:
            return ""
        return f" at {location.name}"

    @staticmethod
    def _location_meta(location: Location | None) -> dict[str, str]:
        if location is None:
            return {}
        return {"location_id": str(location.id), "location_name": location.name}

    async def _detect_budget_threshold(self, org_id, threshold_pct: Decimal, *, location: Location | None):
        if threshold_pct <= 0:
            return 0
        period_month = self.today.replace(day=1)
        variance = await BudgetService(BudgetRepo(self.db)).budget_variance(
            org_id=org_id,
            period_month=period_month,
            budget_type="EXPENSE",
            location_id=location.id if location else None,
        )
        created = 0
        period_label = period_month.strftime("%Y-%m")
        suffix = self._location_suffix(location)
        for line in variance.get("lines", []):
            planned = Decimal(str(getattr(line, "planned_amount", "0")))
            variance_pct_raw = getattr(line, "variance_pct", None)
            if planned <= 0 or variance_pct_raw is None:
                continue
            variance_pct = Decimal(str(variance_pct_raw))
            variance_amount = Decimal(str(getattr(line, "variance_amount", "0")))
            if variance_pct < threshold_pct or variance_amount <= 0:
                continue

            actual = Decimal(str(getattr(line, "actual_amount", "0")))
            category = str(getattr(line, "category", "Uncategorized"))
            variance_pct_q = variance_pct.quantize(Decimal("0.01"))
            variance_amount_q = variance_amount.quantize(Decimal("0.01"))
            severity = "HIGH" if variance_pct >= threshold_pct * Decimal("2") else "MEDIUM"
            created += await self._raise_alert(
                Alert(
                    org_id=org_id,
                    location_id=location.id if location else None,
                    kind="PROFIT_LEAK",
                    severity=severity,
                    title=f"{category} is over budget{suffix}",
                    description=(
                        f"You planned {format_money(planned, self.currency)} for {period_month:%B} and have spent "
                        f"{format_money(actual, self.currency)}. That is {_percent(variance_pct)} too much."
                    ),
                    meta={
                        "subkind": "BUDGET_THRESHOLD",
                        "category": category,
                        "period_month": period_label,
                        "planned_amount": str(planned.quantize(Decimal("0.01"))),
                        "actual_amount": str(actual.quantize(Decimal("0.01"))),
                        "variance_amount": str(variance_amount_q),
                        "variance_pct": str(variance_pct_q),
                        "threshold_pct": str(threshold_pct.quantize(Decimal("0.01"))),
                        "impact": str(variance_amount_q),
                        **self._location_meta(location),
                    },
                ),
                f"BUDGET:{category}:{period_label}",
                audit_action="alert.detect.budget_threshold",
                audit_metadata={
                    "category": category,
                    "period_month": period_label,
                    "variance_pct": str(variance_pct_q),
                    "threshold_pct": str(threshold_pct.quantize(Decimal("0.01"))),
                    "severity": severity,
                    **self._location_meta(location),
                },
            )
        return created

    async def _detect_inventory_stockout_risk(self, org_id, *, location: Location | None):
        forecast = await InventoryService(InventoryRepo(self.db)).forecast(
            org_id=org_id,
            lookback_days=30,
            horizon_days=30,
            location_id=location.id if location else None,
        )
        rows = forecast.get("items", [])
        if not rows:
            return 0
        suffix = self._location_suffix(location)
        created = 0
        for row in rows:
            if isinstance(row, dict):
                item_id_raw = row.get("item_id")
                sku = str(row.get("sku") or "UNKNOWN")
                item_name = str(row.get("name") or sku)
                location_id_raw = row.get("location_id")
                risk_level = str(row.get("risk_level") or "").upper()
                days_of_cover_raw = row.get("days_of_cover")
                projected_stockout_date_raw = row.get("projected_stockout_date")
                on_hand_qty_raw = row.get("on_hand_qty")
                reorder_point_raw = row.get("reorder_point")
                units_per_day_raw = row.get("units_per_day")
                cogs_exposure_raw = row.get("cogs_exposure_30d")
            else:
                item_id_raw = getattr(row, "item_id", None)
                sku = str(getattr(row, "sku", "UNKNOWN"))
                item_name = str(getattr(row, "name", sku))
                location_id_raw = getattr(row, "location_id", None)
                risk_level = str(getattr(row, "risk_level", "")).upper()
                days_of_cover_raw = getattr(row, "days_of_cover", None)
                projected_stockout_date_raw = getattr(row, "projected_stockout_date", None)
                on_hand_qty_raw = getattr(row, "on_hand_qty", None)
                reorder_point_raw = getattr(row, "reorder_point", None)
                units_per_day_raw = getattr(row, "units_per_day", None)
                cogs_exposure_raw = getattr(row, "cogs_exposure_30d", None)

            if risk_level != "HIGH":
                continue
            if item_id_raw is None:
                continue
            item_id = uuid.UUID(str(item_id_raw))
            row_location_id = uuid.UUID(str(location_id_raw)) if location_id_raw else None
            if location is None and row_location_id is not None:
                continue
            if location is not None and row_location_id != location.id:
                continue

            try:
                on_hand_qty = Decimal(str(on_hand_qty_raw or "0")).quantize(Decimal("0.001"))
                reorder_point = Decimal(str(reorder_point_raw or "0")).quantize(Decimal("0.001"))
                units_per_day = Decimal(str(units_per_day_raw or "0")).quantize(Decimal("0.0001"))
                cogs_exposure = Decimal(str(cogs_exposure_raw or "0")).quantize(Decimal("0.01"))
                days_of_cover = (
                    Decimal(str(days_of_cover_raw)).quantize(Decimal("0.1"))
                    if days_of_cover_raw is not None
                    else None
                )
            except Exception:
                continue

            projected_stockout_date = str(projected_stockout_date_raw) if projected_stockout_date_raw else None
            cover_text = (
                f"At the usual pace that lasts about {_days(days_of_cover)}."
                if days_of_cover is not None
                else "That is at or below the level where you want to order more."
            )
            created += await self._raise_alert(
                Alert(
                    org_id=org_id,
                    location_id=row_location_id,
                    kind="INVENTORY",
                    severity="HIGH",
                    title=f"{item_name} may run out soon{suffix}",
                    description=f"{on_hand_qty.normalize():f} left in stock (code {sku}). {cover_text}",
                    meta={
                        "subkind": "INVENTORY_STOCKOUT",
                        "item_id": str(item_id),
                        "sku": sku,
                        "name": item_name,
                        "on_hand_qty": str(on_hand_qty),
                        "reorder_point": str(reorder_point),
                        "units_per_day": str(units_per_day),
                        "days_of_cover": str(days_of_cover) if days_of_cover is not None else None,
                        "projected_stockout_date": projected_stockout_date,
                        "cogs_exposure_30d": str(cogs_exposure),
                        "impact": str(cogs_exposure),
                        **self._location_meta(location if location else None),
                    },
                ),
                f"STOCKOUT:{item_id}",
                audit_action="alert.detect.inventory_stockout",
                audit_metadata={
                    "item_id": str(item_id),
                    "sku": sku,
                    "days_of_cover": str(days_of_cover) if days_of_cover is not None else None,
                    "projected_stockout_date": projected_stockout_date,
                    **self._location_meta(location if location else None),
                },
            )
        return created

    async def _detect_anomaly(self, org_id, spike_multiplier: Decimal, *, location: Location | None):
        created = 0
        since, this_month = self._months_up_to_now(6)
        month_expr = func.date_trunc("month", Transaction.date)
        filters = [
            Transaction.org_id == org_id,
            Transaction.type == "EXPENSE",
            Transaction.date >= since,
            Transaction.date <= self.today,
            *self._location_filters(location),
        ]
        q = await self.db.execute(
            select(Transaction.category, month_expr, func.sum(Transaction.amount))
            .where(and_(*filters))
            .group_by(Transaction.category, month_expr)
            .order_by(Transaction.category, month_expr)
        )
        data = defaultdict(list)
        for cat, m, total in q.all():
            data[cat].append((m, Decimal(total)))

        for cat, points in data.items():
            # A spike is about now: this month so far against the finished months before it.
            if points[-1][0].date() != this_month:
                continue
            vals = [v for _, v in points]
            if len(vals) < 3:
                continue
            latest = vals[-1]
            hist = vals[:-1]
            robust = self._robust_mad_score(hist, latest)
            z = self._z_score(hist, latest)
            is_spike = False
            detection_method = "none"
            score = Decimal("0")

            if robust is not None and robust >= Decimal("3.50"):
                is_spike = True
                detection_method = "MAD"
                score = robust
            elif z is not None and z >= Decimal("3.00"):
                is_spike = True
                detection_method = "Z_SCORE"
                score = z

            baseline = sum(hist) / Decimal(str(len(hist)))
            if baseline > 0 and latest > baseline * spike_multiplier:
                is_spike = True
                if detection_method == "none":
                    detection_method = "MULTIPLIER"
                    score = spike_multiplier

            # Very steady costs look unusual after a tiny change, so the change must also be worth reading about.
            if is_spike and baseline > 0 and latest >= baseline * MIN_SPIKE:
                variance = ((latest - baseline) / baseline * Decimal("100")).quantize(Decimal("0.01"))
                suffix = self._location_suffix(location)
                created += await self._raise_alert(
                    Alert(
                        org_id=org_id,
                        location_id=location.id if location else None,
                        kind="ANOMALY",
                        severity="HIGH",
                        title=f"{cat} costs much more than usual{suffix}",
                        description=(
                            f"{format_money(latest, self.currency)} so far this month. A usual month is about "
                            f"{format_money(baseline, self.currency)}, so this is {_percent(variance)} more."
                        ),
                        meta={
                            "variance_pct": str(variance),
                            "impact": str((latest - baseline).quantize(Decimal("0.01"))),
                            "method": detection_method,
                            "score": str(score.quantize(Decimal("0.01"))),
                            **self._location_meta(location),
                        },
                    ),
                    f"EXPENSE_SPIKE:{cat}",
                )
        return created

    @staticmethod
    def _robust_mad_score(history: list[Decimal], latest: Decimal) -> Decimal | None:
        if len(history) < 2:
            return None
        hist_f = [float(v) for v in history]
        med = median(hist_f)
        abs_dev = [abs(x - med) for x in hist_f]
        mad = median(abs_dev)
        if mad == 0:
            return None
        score = 0.6745 * (float(latest) - med) / mad
        if score < 0:
            return Decimal("0")
        return Decimal(str(score))

    @staticmethod
    def _z_score(history: list[Decimal], latest: Decimal) -> Decimal | None:
        if len(history) < 2:
            return None
        hist_f = [float(v) for v in history]
        std = pstdev(hist_f)
        if std == 0:
            return None
        mu = sum(hist_f) / len(hist_f)
        score = (float(latest) - mu) / std
        if score < 0:
            return Decimal("0")
        return Decimal(str(score))

    async def _detect_vendor_concentration(self, org_id, threshold_pct: Decimal, *, location: Location | None):
        since = self.today - timedelta(days=30)
        filters = [
            Transaction.org_id == org_id,
            Transaction.type == "EXPENSE",
            Transaction.date >= since,
            Transaction.date <= self.today,
            Transaction.vendor.is_not(None),
            *self._location_filters(location),
        ]
        q = await self.db.execute(
            select(Transaction.vendor, func.sum(Transaction.amount))
            .where(and_(*filters))
            .group_by(Transaction.vendor)
            .order_by(func.sum(Transaction.amount).desc())
        )
        rows = q.all()
        if not rows:
            return 0
        total = sum(Decimal(r[1]) for r in rows)
        top_vendor, top_amt = rows[0]
        share = (Decimal(top_amt) / total * Decimal("100")) if total > 0 else Decimal("0")
        if share >= threshold_pct:
            suffix = self._location_suffix(location)
            return await self._raise_alert(
                Alert(
                    org_id=org_id,
                    location_id=location.id if location else None,
                    kind="PROFIT_LEAK",
                    severity="MEDIUM",
                    title=f"You depend a lot on {top_vendor}{suffix}",
                    description=f"{_percent(share)} of your spending goes to this one supplier.",
                    meta={
                        "vendor": top_vendor,
                        "share_pct": str(share.quantize(Decimal("0.01"))),
                        **self._location_meta(location),
                    },
                ),
                "VENDOR_CONCENTRATION",
            )
        return 0

    async def _detect_misc_growth(self, org_id, growth_multiplier: Decimal, *, location: Location | None):
        since, this_month = self._months_up_to_now(6)
        month_expr = func.date_trunc("month", Transaction.date)
        filters = [
            Transaction.org_id == org_id,
            Transaction.type == "EXPENSE",
            Transaction.category.ilike("misc%"),
            Transaction.date >= since,
            Transaction.date <= self.today,
            *self._location_filters(location),
        ]
        q = await self.db.execute(
            select(month_expr, func.sum(Transaction.amount))
            .where(and_(*filters))
            .group_by(month_expr)
            .order_by(month_expr)
        )
        rows = q.all()
        if len(rows) < 3 or rows[-1][0].date() != this_month:
            return 0
        vals = [Decimal(x[1]) for x in rows]
        baseline = sum(vals[:-1]) / Decimal(str(len(vals) - 1))
        latest = vals[-1]
        if baseline > 0 and latest > baseline * growth_multiplier:
            suffix = self._location_suffix(location)
            return await self._raise_alert(
                Alert(
                    org_id=org_id,
                    location_id=location.id if location else None,
                    kind="PROFIT_LEAK",
                    severity="MEDIUM",
                    title=f"Unsorted costs are growing{suffix}",
                    description="More spending than usual is marked as Misc. Give it a category to see where the money goes.",
                    meta={
                        "baseline": str(baseline),
                        "latest": str(latest),
                        **self._location_meta(location),
                    },
                ),
                "MISC_GROWTH",
            )
        return 0

    async def _detect_margin_decline(self, org_id, *, location: Location | None):
        # Two finished months. Comparing with the current one would raise a false alarm on the 1st of every month.
        from_month, this_month = self._months_up_to_now(2)
        months = await AnalyticsRepo(self.db).totals_by_month(
            org_id, from_month=from_month, before_month=this_month, location_id=location.id if location else None
        )
        if len(months) < 2:
            return 0
        prev_net, latest_net = (revenue - expense for revenue, expense in (months[m] for m in sorted(months)))

        # Small changes are normal from month to month.
        if prev_net - latest_net >= abs(prev_net) * Decimal("0.10") and latest_net < prev_net:
            suffix = self._location_suffix(location)
            return await self._raise_alert(
                Alert(
                    org_id=org_id,
                    location_id=location.id if location else None,
                    kind="PROFIT_LEAK",
                    severity="HIGH" if latest_net < 0 else "MEDIUM",
                    title=f"Profit fell last month{suffix}",
                    description=(
                        f"{format_money(latest_net, self.currency)} last month, after {format_money(prev_net, self.currency)} "
                        "the month before."
                    ),
                    meta={
                        "impact": str(prev_net - latest_net),
                        "previous_net": str(prev_net),
                        "latest_net": str(latest_net),
                        **self._location_meta(location),
                    },
                ),
                "MARGIN_DECLINE",
            )
        return 0

    async def _detect_subscription_creep(self, org_id, *, location: Location | None):
        since, this_month = self._months_up_to_now(3)
        month_expr = func.date_trunc("month", Transaction.date)
        filters = [
            Transaction.org_id == org_id,
            Transaction.type == "EXPENSE",
            Transaction.vendor.is_not(None),
            Transaction.category.ilike("%subscription%"),
            Transaction.date >= since,
            Transaction.date < this_month,
            *self._location_filters(location),
        ]
        q = await self.db.execute(
            select(Transaction.vendor, month_expr, func.sum(Transaction.amount))
            .where(and_(*filters))
            .group_by(Transaction.vendor, month_expr)
            .order_by(Transaction.vendor, month_expr)
        )
        by_vendor = defaultdict(list)
        for vendor, month, amount in q.all():
            by_vendor[vendor].append(Decimal(amount))

        created = 0
        for vendor, vals in by_vendor.items():
            if len(vals) >= 3 and vals[-1] > vals[-2] > vals[-3]:
                suffix = self._location_suffix(location)
                created += await self._raise_alert(
                    Alert(
                        org_id=org_id,
                        location_id=location.id if location else None,
                        kind="PROFIT_LEAK",
                        severity="MEDIUM",
                        title=f"{vendor} gets more expensive every month{suffix}",
                        description="What you pay this supplier has gone up three months in a row.",
                        meta={
                            "vendor": vendor,
                            "series": [str(v) for v in vals[-3:]],
                            **self._location_meta(location),
                        },
                    ),
                    f"SUBSCRIPTION:{vendor}",
                )
        return created

    async def recompute(self, org_id):
        return await self.detect_and_create(org_id)
