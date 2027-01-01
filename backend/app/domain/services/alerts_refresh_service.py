import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from app.domain.repos.job_repo import JobRepo
from app.jobs.dispatch import dispatch_after_commit
from app.jobs.tasks.alerts import recalc_alerts

STUCK_AFTER = timedelta(minutes=10)


def _is_stuck(job: object) -> bool:
    """A job lost by the queue would otherwise stay PENDING and block every later alert check."""
    updated_at = getattr(job, "updated_at", None)
    return updated_at is not None and datetime.now(tz=timezone.utc) - updated_at > STUCK_AFTER


@dataclass(slots=True)
class AlertRecalcEnqueueResult:
    task_id: str
    status: str
    enqueued: bool


class AlertRefreshService:
    def __init__(self, job_repo: JobRepo):
        self.job_repo = job_repo

    async def enqueue_recalc(
        self,
        *,
        org_id: uuid.UUID,
        correlation_id: str | None = None,
        request_id: str | None = None,
        reason: str | None = None,
    ) -> AlertRecalcEnqueueResult:
        dedupe_key = f"alerts:{org_id}"
        existing = await self.job_repo.by_dedupe_key(dedupe_key, org_id)
        # A job that has not started yet will see this change. One that is already running may have missed it.
        if existing and existing.status == "PENDING" and not _is_stuck(existing):
            return AlertRecalcEnqueueResult(task_id=existing.task_id, status=existing.status, enqueued=False)

        headers = {"x-request-id": request_id} if request_id else None
        task_id = dispatch_after_commit(
            getattr(self.job_repo, "db", None), recalc_alerts, args=[str(org_id), correlation_id], headers=headers
        )
        payload = {"org_id": str(org_id)}
        if reason:
            payload["reason"] = reason

        await self.job_repo.upsert_pending(
            task_id=task_id,
            task_name="recalc_alerts",
            dedupe_key=dedupe_key,
            payload=payload,
            org_id=org_id,
            request_id=request_id,
            correlation_id=correlation_id,
        )
        return AlertRecalcEnqueueResult(task_id=task_id, status="PENDING", enqueued=True)

