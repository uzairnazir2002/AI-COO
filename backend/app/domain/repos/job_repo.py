import uuid

from datetime import datetime

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.models.job_state import JobState
from app.utils.time import utc_now

FINISHED_STATUSES = frozenset({"SUCCEEDED", "FAILED", "CANCELLED"})


class JobRepo:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def by_dedupe_key(self, dedupe_key: str, org_id: uuid.UUID | None = None) -> JobState | None:
        stmt = select(JobState).where(JobState.dedupe_key == dedupe_key)
        if org_id is not None:
            stmt = stmt.where(JobState.org_id == org_id)
        return await self.db.scalar(stmt)

    @staticmethod
    def _start_new_run(state: JobState, task_id: str) -> None:
        """Give a finished job the id of its new run, so the id returned to the caller can be followed."""
        if state.task_id == task_id or state.status not in FINISHED_STATUSES:
            return
        state.task_id = task_id
        state.status = "PENDING"
        state.progress = 0
        state.result = None
        state.retry_count = 0
        state.last_retry_at = None

    async def upsert_pending(
        self,
        *,
        task_id: str,
        task_name: str,
        dedupe_key: str,
        payload: dict,
        org_id: uuid.UUID | None,
        request_id: str | None,
        correlation_id: str | None,
    ) -> JobState:
        state = await self.db.scalar(
            select(JobState).where(or_(JobState.task_id == task_id, JobState.dedupe_key == dedupe_key))
        )
        if not state:
            state = JobState(
                task_id=task_id,
                task_name=task_name,
                job_name=task_name,
                dedupe_key=dedupe_key,
                payload=payload,
                org_id=org_id,
                request_id=request_id,
                correlation_id=correlation_id,
                status="PENDING",
                progress=0,
                retry_count=0,
            )
            try:
                async with self.db.begin_nested():
                    self.db.add(state)
                    await self.db.flush()
            except IntegrityError:
                state = await self.db.scalar(
                    select(JobState).where(or_(JobState.task_id == task_id, JobState.dedupe_key == dedupe_key))
                )
                if not state:
                    raise
                # If a concurrent runner already promoted this job, keep that stronger state.
                if state.status in {"RUNNING", "RETRYING", "SUCCEEDED"}:
                    return state
                state.status = "PENDING"
                state.progress = 0
                state.result = None
                state.retry_count = 0
                state.last_retry_at = None
                state.last_error = None
                state.traceback_summary = None
                state.updated_at = utc_now()
                await self.db.flush()
            return state

        state.task_name = task_name
        state.job_name = task_name
        state.dedupe_key = dedupe_key
        state.payload = payload
        state.org_id = org_id
        state.request_id = request_id
        state.correlation_id = correlation_id
        self._start_new_run(state, task_id)
        if state.status in {"RUNNING", "RETRYING", "SUCCEEDED"}:
            state.updated_at = utc_now()
            await self.db.flush()
            return state
        state.status = "PENDING"
        state.progress = 0
        state.result = None
        state.retry_count = 0
        state.last_retry_at = None
        state.last_error = None
        state.traceback_summary = None
        state.updated_at = utc_now()
        await self.db.flush()
        return state

    async def upsert_running(
        self,
        *,
        task_id: str,
        task_name: str,
        dedupe_key: str,
        payload: dict,
        org_id: uuid.UUID | None,
        request_id: str | None,
        correlation_id: str | None,
    ) -> JobState:
        state = await self.db.scalar(
            select(JobState).where(or_(JobState.task_id == task_id, JobState.dedupe_key == dedupe_key))
        )
        if not state:
            state = JobState(
                task_id=task_id,
                task_name=task_name,
                job_name=task_name,
                dedupe_key=dedupe_key,
                payload=payload,
                org_id=org_id,
                request_id=request_id,
                correlation_id=correlation_id,
                status="RUNNING",
                progress=0,
                retry_count=0,
            )
            try:
                async with self.db.begin_nested():
                    self.db.add(state)
                    await self.db.flush()
            except IntegrityError:
                state = await self.db.scalar(
                    select(JobState).where(or_(JobState.task_id == task_id, JobState.dedupe_key == dedupe_key))
                )
                if not state:
                    raise
                state.status = "RUNNING"
                state.task_name = task_name
                state.job_name = task_name
                state.dedupe_key = dedupe_key
                state.payload = payload
                state.org_id = org_id
                state.request_id = request_id
                state.correlation_id = correlation_id
                state.last_error = None
                state.traceback_summary = None
                state.updated_at = utc_now()
                await self.db.flush()
            return state

        # While a job is waiting or running, everyone keeps the id the API gave out. A new run gets a new id.
        self._start_new_run(state, task_id)
        state.status = "RUNNING"
        state.task_name = task_name
        state.job_name = task_name
        state.dedupe_key = dedupe_key
        state.payload = payload
        state.org_id = org_id
        state.request_id = request_id
        state.correlation_id = correlation_id
        state.last_error = None
        state.traceback_summary = None
        state.updated_at = utc_now()
        await self.db.flush()
        return state

    async def mark_retrying(self, task_id: str, *, retry_count: int, error: str, traceback_summary: str | None) -> None:
        state = await self.db.scalar(select(JobState).where(JobState.task_id == task_id))
        if not state:
            return
        state.status = "RETRYING"
        state.retry_count = retry_count
        state.last_error = error
        state.traceback_summary = traceback_summary
        state.last_retry_at = utc_now()
        state.updated_at = utc_now()
        await self.db.flush()

    async def mark_failed(self, task_id: str, *, retry_count: int, error: str, traceback_summary: str | None) -> None:
        state = await self.db.scalar(select(JobState).where(JobState.task_id == task_id))
        if not state:
            return
        state.status = "FAILED"
        state.retry_count = retry_count
        state.last_error = error
        state.traceback_summary = traceback_summary
        state.updated_at = utc_now()
        await self.db.flush()

    async def mark_succeeded(self, task_id: str, result: dict | None = None) -> None:
        state = await self.db.scalar(select(JobState).where(JobState.task_id == task_id))
        if not state:
            return
        state.status = "SUCCEEDED"
        state.progress = 100
        state.result = result or {}
        state.updated_at = utc_now()
        await self.db.flush()

    async def mark_cancelled(self, task_id: str, *, error: str | None = None) -> None:
        state = await self.db.scalar(select(JobState).where(JobState.task_id == task_id))
        if not state:
            return
        state.status = "CANCELLED"
        state.last_error = error
        state.updated_at = utc_now()
        await self.db.flush()

    async def list_jobs(
        self,
        *,
        org_id: uuid.UUID,
        status: str | None,
        task_name: str | None,
        since: datetime | None,
        until: datetime | None,
        page: int,
        page_size: int,
    ) -> tuple[list[JobState], int]:
        stmt = select(JobState).where(JobState.org_id == org_id)
        count_stmt = select(func.count()).select_from(JobState).where(JobState.org_id == org_id)

        if status:
            stmt = stmt.where(JobState.status == status)
            count_stmt = count_stmt.where(JobState.status == status)
        if task_name:
            stmt = stmt.where(JobState.task_name == task_name)
            count_stmt = count_stmt.where(JobState.task_name == task_name)
        if since:
            stmt = stmt.where(JobState.created_at >= since)
            count_stmt = count_stmt.where(JobState.created_at >= since)
        if until:
            stmt = stmt.where(JobState.created_at <= until)
            count_stmt = count_stmt.where(JobState.created_at <= until)

        stmt = stmt.order_by(JobState.created_at.desc()).offset((page - 1) * page_size).limit(page_size)
        items = list((await self.db.execute(stmt)).scalars().all())
        total = int((await self.db.execute(count_stmt)).scalar_one())
        return items, total

    async def list_system_jobs(
        self,
        *,
        task_name: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[JobState], int]:
        stmt = select(JobState).where(JobState.org_id.is_(None))
        count_stmt = select(func.count()).select_from(JobState).where(JobState.org_id.is_(None))

        if task_name:
            stmt = stmt.where(JobState.task_name == task_name)
            count_stmt = count_stmt.where(JobState.task_name == task_name)

        stmt = stmt.order_by(JobState.created_at.desc()).offset((page - 1) * page_size).limit(page_size)
        items = list((await self.db.execute(stmt)).scalars().all())
        total = int((await self.db.execute(count_stmt)).scalar_one())
        return items, total

    async def by_id(self, job_id: uuid.UUID) -> JobState | None:
        return await self.db.scalar(select(JobState).where(JobState.id == job_id))

    async def by_task_id(self, task_id: str) -> JobState | None:
        return await self.db.scalar(select(JobState).where(JobState.task_id == task_id))

    async def count_active(self, org_id: uuid.UUID) -> int:
        count = await self.db.scalar(
            select(func.count())
            .select_from(JobState)
            .where(
                JobState.org_id == org_id,
                JobState.status.in_(["PENDING", "RUNNING", "RETRYING"]),
            )
        )
        return int(count or 0)

    async def oldest_active_created_at(self, org_id: uuid.UUID) -> datetime | None:
        return await self.db.scalar(
            select(func.min(JobState.created_at)).where(
                JobState.org_id == org_id,
                JobState.status.in_(["PENDING", "RUNNING", "RETRYING"]),
            )
        )
