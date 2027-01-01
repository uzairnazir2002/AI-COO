import io
import uuid
from datetime import date, timedelta
from urllib.parse import urlparse, urlunparse

from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas
from sqlalchemy import select

from app.core.config import get_settings
from app.core.money import format_money, org_currency
from app.domain.models.membership import Membership
from app.domain.models.report import Report
from app.domain.models.user import User
from app.domain.repos.alerts_repo import AlertRepo
from app.domain.repos.analytics_repo import AnalyticsRepo
from app.domain.repos.audit_repo import AuditRepo
from app.domain.repos.forecast_repo import ForecastRepo
from app.domain.repos.outbox_repo import OutboxRepo
from app.domain.repos.report_repo import ReportRepo
from app.domain.services.ai_service import AIService
from app.domain.services.alerts_service import AlertsService
from app.domain.services.analytics_service import AnalyticsService, kpis_for_ai
from app.domain.services.forecast_service import ForecastService
from app.domain.services.workforce_intelligence_service import WorkforceIntelligenceService
from app.infra.s3 import ensure_bucket, s3_client
from app.utils.idempotency import report_key


class ReportService:
    def __init__(self, repo: ReportRepo):
        self.repo = repo

    async def list_reports(self, org_id, *, location_id: uuid.UUID | None = None):
        return await self.repo.list_reports(org_id, location_id=location_id)

    async def generate(
        self,
        org_id,
        week_start: date,
        created_by=None,
        *,
        location_id: uuid.UUID | None = None,
    ):
        existing = await self.repo.get_by_week(org_id, week_start, location_id=location_id)
        if existing:
            report = existing
        else:
            week_end = week_start + timedelta(days=6)
            context = await self._build_context(org_id, week_start, week_end, location_id=location_id)
            file_key = report_key(str(org_id), week_start, location_id=location_id)
            content = self._build_pdf(org_id, week_start, week_end, context)
            s3 = s3_client()
            ensure_bucket(s3)
            bucket = get_settings().minio_bucket
            s3.put_object(Bucket=bucket, Key=file_key, Body=content, ContentType="application/pdf")
            report = Report(
                org_id=org_id,
                location_id=location_id,
                week_start=week_start,
                week_end=week_end,
                file_key=file_key,
                created_by=created_by,
            )
            report = await self.repo.save(report)

        await self._enqueue_report_notification_outbox(report)
        return report

    async def _enqueue_report_notification_outbox(self, report: Report) -> None:
        db = getattr(self.repo, "db", None)
        if db is None or not hasattr(db, "execute"):
            return
        report_url = await self.download_url(report)
        recipients = await db.execute(
            select(User.email)
            .join(Membership, Membership.user_id == User.id)
            .where(
                Membership.org_id == report.org_id,
                Membership.role.in_(["OWNER", "EDITOR"]),
                User.is_active.is_(True),
            )
        )
        outbox_repo = OutboxRepo(db)
        for email in recipients.scalars().all():
            await outbox_repo.create_event(
                org_id=report.org_id,
                event_type="email.send",
                payload={
                    "to": email,
                    "subject": f"AI COO weekly report ({report.week_start.isoformat()})",
                    "body": f"Your weekly report is ready: {report_url}",
                },
                dedupe_key=f"report-email:{report.id}:{email}",
                max_attempts=5,
            )

    async def download_url(self, report: Report):
        s3 = s3_client()
        settings = get_settings()
        bucket = settings.minio_bucket
        url = s3.generate_presigned_url(
            "get_object", Params={"Bucket": bucket, "Key": report.file_key}, ExpiresIn=3600
        )
        public_base = (settings.minio_public_base_url or "").strip()
        if not public_base:
            return url
        try:
            source = urlparse(url)
            target = urlparse(public_base)
            if not target.scheme or not target.netloc:
                return url
            return urlunparse(
                (
                    target.scheme,
                    target.netloc,
                    source.path,
                    source.params,
                    source.query,
                    source.fragment,
                )
            )
        except Exception:
            return url

    async def _build_context(
        self,
        org_id,
        week_start: date,
        week_end: date,
        *,
        location_id: uuid.UUID | None = None,
    ) -> dict:
        db = self.repo.db
        analytics = AnalyticsService(AnalyticsRepo(db))
        summary = await analytics.summary(org_id, week_start, week_end, location_id=location_id)
        runway = await analytics.runway(org_id, location_id=location_id)

        alerts_service = AlertsService(db, AlertRepo(db), AuditRepo(db))
        await alerts_service.detect_and_create(org_id)
        alerts = await alerts_service.list_alerts(org_id, "OPEN")
        if location_id is not None:
            alerts = [
                alert
                for alert in alerts
                if str((alert.meta or {}).get("location_id", "")) == str(location_id)
            ]

        forecast = await ForecastService(ForecastRepo(db), AnalyticsRepo(db)).forecast(org_id, 3)
        base_forecast = [row for row in forecast.rows if row.scenario == "BASE"] if forecast.enough_data else []

        wf = WorkforceIntelligenceService(db)
        dash = await wf.dashboard_intelligence(org_id=org_id, as_of=week_end)
        # Every member can download reports, so pay amounts must never reach the AI text in them.
        rep = (await wf.reports_summary(org_id=org_id, from_date=week_start, to_date=week_end)).without_pay()
        ai_payload = {
            "kpis": kpis_for_ai(summary),
            "alerts": [{"title": a.title, "severity": a.severity} for a in alerts[:5]],
            "location_id": str(location_id) if location_id else None,
            "workforce": {
                "dashboard": dash.model_dump(mode="json"),
                "reports": rep.model_dump(mode="json"),
            },
        }
        ai_summary = await AIService().summary(ai_payload)
        return {
            "summary": summary,
            "runway": runway,
            "alerts": alerts,
            "forecast": base_forecast,
            "currency": await org_currency(db, org_id),
            "ai_summary": ai_summary.summary_json,
        }

    @staticmethod
    def _runway_text(runway: dict) -> str:
        if runway["runway_days"] is not None:
            return f"{runway['runway_days']} days"
        return {
            "NOT_BURNING": "Not running out: revenue covers expenses",
            "NOT_ENOUGH_DATA": "Needs one complete month of transactions",
        }.get(runway["status"], "Only for the whole business")

    def _build_pdf(self, org_id, week_start, week_end, context: dict) -> bytes:
        buf = io.BytesIO()
        pdf = canvas.Canvas(buf, pagesize=letter)
        y = 760
        pdf.setFont("Helvetica-Bold", 16)
        pdf.drawString(72, y, "AI COO Weekly Report")
        y -= 24

        pdf.setFont("Helvetica", 10)
        pdf.drawString(72, y, f"Organization: {org_id}")
        y -= 14
        pdf.drawString(72, y, f"Week: {week_start} to {week_end}")
        y -= 24

        summary = context["summary"]
        runway = context["runway"]
        currency = context["currency"]

        def money(value) -> str:
            return "Not known yet" if value is None else format_money(value, currency)

        pdf.setFont("Helvetica-Bold", 12)
        pdf.drawString(72, y, "KPI Summary")
        y -= 16
        pdf.setFont("Helvetica", 10)
        for line in (
            f"Cash balance on {summary['as_of']}: {money(summary['cash_balance'])}",
            f"This week: revenue {money(summary['revenue'])}, expenses {money(summary['expenses'])}, "
            f"net profit {money(summary['net_profit'])}",
            f"Month to {week_end}: revenue {money(summary['revenue_mtd'])}, "
            f"expenses {money(summary['expenses_mtd'])}, net profit {money(summary['net_profit_mtd'])}",
            f"Average loss per month (burn rate): {money(runway['monthly_burn'])}",
            f"Cash lasts (runway): {self._runway_text(runway)}",
        ):
            pdf.drawString(72, y, line)
            y -= 14
        y -= 8

        pdf.setFont("Helvetica-Bold", 12)
        pdf.drawString(72, y, "Base Forecast (3 Months)")
        y -= 16
        pdf.setFont("Helvetica", 10)
        if not context["forecast"]:
            pdf.drawString(72, y, "Needs at least one complete month of transactions.")
            y -= 14
        for point in context["forecast"]:
            pdf.drawString(
                72,
                y,
                f"{point.month}: revenue {money(point.revenue_pred)}, expenses {money(point.expense_pred)}",
            )
            y -= 14

        y -= 8
        pdf.setFont("Helvetica-Bold", 12)
        pdf.drawString(72, y, "Open Alerts")
        y -= 16
        pdf.setFont("Helvetica", 10)
        alerts = context["alerts"][:5]
        if not alerts:
            pdf.drawString(72, y, "No open alerts.")
            y -= 14
        else:
            for alert in alerts:
                pdf.drawString(72, y, f"[{alert.severity}] {alert.title}")
                y -= 14

        y -= 8
        ai = context["ai_summary"]
        pdf.setFont("Helvetica-Bold", 12)
        pdf.drawString(72, y, "Executive Summary")
        y -= 16
        pdf.setFont("Helvetica", 10)
        pdf.drawString(72, y, ai.headline)
        y -= 14
        for line in ai.highlights[:3]:
            pdf.drawString(72, y, f"- {line[:95]}")
            y -= 14
        pdf.drawString(72, y, f"Confidence: {ai.confidence}")

        pdf.showPage()
        pdf.save()
        buf.seek(0)
        return buf.read()
