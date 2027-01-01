import structlog
from celery import shared_task

from app.db.session import SessionLocal
from app.domain.repos.audit_repo import AuditRepo
from app.domain.repos.deletion_repo import DeletionRepo
from app.domain.services.demo_service import DemoService
from app.domain.services.privacy_service import PrivacyService
from app.jobs.task_tracking import run_tracked_task

logger = structlog.get_logger(__name__)


@shared_task(bind=True)
def purge_deletion_requests(self, correlation_id: str | None = None):
    return run_tracked_task(
        self,
        org_id=None,
        task_name="purge_deletion_requests",
        dedupe_key="purge-deletion-requests",
        payload={},
        correlation_id=correlation_id,
        max_retries=2,
        runner=_purge_deletions,
        result_payload_builder=lambda result: result,
    )


async def _purge_deletions() -> dict:
    async with SessionLocal() as db:
        svc = PrivacyService(db, AuditRepo(db), DeletionRepo(db))
        out = await svc.process_due_deletions(limit=200)
        await db.commit()
    logger.info("purge_deletion_requests_done", **out)
    return out


@shared_task(bind=True)
def delete_expired_demos(self, correlation_id: str | None = None):
    return run_tracked_task(
        self,
        org_id=None,
        task_name="delete_expired_demos",
        dedupe_key="delete-expired-demos",
        payload={},
        correlation_id=correlation_id,
        max_retries=2,
        runner=_delete_demos,
        result_payload_builder=lambda count: {"deleted": count},
    )


async def _delete_demos() -> int:
    async with SessionLocal() as db:
        deleted = await DemoService(db).delete_expired(limit=200)
        await db.commit()
    logger.info("expired_demos_deleted", deleted=deleted)
    return deleted
