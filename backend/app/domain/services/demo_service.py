"""One-click demo: a private, made-up business for each visitor, deleted when its time is up."""
import asyncio
import hashlib
import secrets
import uuid
from datetime import timedelta
from zoneinfo import ZoneInfo

import structlog
from sqlalchemy import delete, func, insert, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.business_time import DEFAULT_TIMEZONE, is_valid_timezone, today_in
from app.core.config import get_settings
from app.db.base import Base
from app.domain.models.membership import Membership
from app.domain.models.organization import Organization
from app.domain.models.organization_setting import OrganizationSetting
from app.domain.models.report import Report
from app.domain.models.user import User
from app.domain.repos.alerts_repo import AlertRepo
from app.domain.repos.org_repo import OrgRepo
from app.domain.services.ai_usage_service import AIUsageService
from app.domain.services.alerts_service import AlertsService
from app.domain.services.demo_data import BUSINESS_NAME, DemoBusiness
from app.domain.services.errors import NotFoundError, UnavailableError
from app.infra.s3 import s3_client
from app.utils.time import utc_now

logger = structlog.get_logger(__name__)


def visitor_key(ip_address: str | None) -> str:
    """Tells visitors apart without keeping their address."""
    return hashlib.sha256(f"{get_settings().secret_key}:{ip_address or 'unknown'}".encode()).hexdigest()[:32]


def _delete_files(keys: list[str]) -> None:
    client = s3_client()
    for key in keys:
        client.delete_object(Bucket=get_settings().minio_bucket, Key=key)


class DemoService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.settings = get_settings()

    async def start(self, *, ip_address: str | None, timezone_name: str | None) -> User:
        if not self.settings.demo_enabled:
            raise NotFoundError("The demo is switched off on this server.")
        visitor = visitor_key(ip_address)
        await AIUsageService(self.db).take_demo_start(visitor)
        # Cleaning up here too keeps the demo working on a server without a background worker.
        await self.delete_expired(limit=3)
        active = await self.db.scalar(select(func.count()).select_from(User).where(User.demo_expires_at > utc_now()))
        if (active or 0) >= self.settings.demo_max_active:
            raise UnavailableError("The demo is very busy right now. Please try again in a little while.")

        expires_at = utc_now() + timedelta(hours=self.settings.demo_hours)
        user = User(
            email=f"visitor-{secrets.token_hex(6)}@demo.example",
            # Not a valid hash, so no password can ever match it.
            password_hash="demo",
            demo_expires_at=expires_at,
            demo_visitor=visitor,
        )
        self.db.add(user)
        await self.db.flush()

        zone = timezone_name if timezone_name and is_valid_timezone(timezone_name) else DEFAULT_TIMEZONE
        orgs = OrgRepo(self.db)
        org = await orgs.create_org(BUSINESS_NAME, timezone=zone)
        org.demo_expires_at = expires_at
        await orgs.add_membership(user.id, org.id, "OWNER")
        await self._fill(org.id, user.id, ZoneInfo(zone))
        return user

    async def _fill(self, org_id: uuid.UUID, user_id: uuid.UUID, tz: ZoneInfo) -> None:
        business = DemoBusiness(org_id=org_id, user_id=user_id, today=today_in(tz), tz=tz)
        for model, rows in business.rows():
            if rows:
                await self.db.execute(insert(model), rows)
        await self.db.execute(
            update(OrganizationSetting)
            .where(OrganizationSetting.org_id == org_id)
            .values(starting_cash=business.starting_cash)
        )
        await AlertsService(self.db, AlertRepo(self.db)).detect_and_create(org_id)

    async def delete_expired(self, *, limit: int) -> int:
        """Delete demos whose time is up, with everything in them. Never touches a real account."""
        now = utc_now()
        users = list(
            await self.db.scalars(
                select(User.id).where(User.demo_expires_at <= now).limit(limit).with_for_update(skip_locked=True)
            )
        )
        if not users:
            return 0
        orgs = list(
            await self.db.scalars(
                select(Organization.id)
                .join(Membership, Membership.org_id == Organization.id)
                .where(Organization.demo_expires_at.is_not(None), Membership.user_id.in_(users))
            )
        )
        files = list(await self.db.scalars(select(Report.file_key).where(Report.org_id.in_(orgs))))
        # Children before parents.
        for table in reversed(Base.metadata.sorted_tables):
            if "org_id" in table.c:
                await self.db.execute(delete(table).where(table.c.org_id.in_(orgs)))
            for column in table.c:
                if any(key.column.table is User.__table__ for key in column.foreign_keys):
                    await self.db.execute(delete(table).where(column.in_(users)))
        await self.db.execute(delete(Organization).where(Organization.id.in_(orgs)))
        await self.db.execute(delete(User).where(User.id.in_(users)))
        if files:
            try:
                await asyncio.to_thread(_delete_files, files)
            except Exception as exc:  # noqa: BLE001 - the rows are gone; a file left behind must not stop the clean-up
                logger.warning("demo_files_not_deleted", count=len(files), error=type(exc).__name__)
        return len(users)
