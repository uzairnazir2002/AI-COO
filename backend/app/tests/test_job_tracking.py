"""A job id given to the caller must be the job that runs, and it must run after the data is saved."""
import uuid
from types import SimpleNamespace

import pytest

from app.domain.repos.job_repo import JobRepo
from app.jobs.dispatch import dispatch_after_commit


class FakeTask:
    def __init__(self, error: Exception | None = None):
        self.sent, self.error = [], error

    def apply_async(self, *, args, headers=None, task_id=None):
        if self.error:
            raise self.error
        self.sent.append((task_id, args))
        return SimpleNamespace(id=task_id or "sent-now")


def job(task_id: str) -> dict:
    return dict(
        task_id=task_id, task_name="t", dedupe_key="test-job-tracking", payload={}, org_id=None, request_id=None,
        correlation_id=None,
    )


@pytest.mark.asyncio
async def test_job_is_sent_only_after_commit(db):
    task = FakeTask()
    job_id = dispatch_after_commit(db, task, args=["a"])
    async with db.begin_nested():
        await JobRepo(db).upsert_pending(**job(job_id))
    assert task.sent == []
    await db.commit()
    assert task.sent == [(job_id, ["a"])]
    await db.commit()
    assert len(task.sent) == 1


@pytest.mark.asyncio
async def test_job_is_not_sent_when_the_change_is_rolled_back(db):
    task = FakeTask()
    await JobRepo(db).by_dedupe_key("anything")
    dispatch_after_commit(db, task, args=[])
    await db.rollback()
    await JobRepo(db).by_dedupe_key("anything")
    await db.commit()
    assert task.sent == []


@pytest.mark.asyncio
async def test_queue_outage_does_not_undo_a_saved_change(db):
    await JobRepo(db).upsert_pending(**job("saved"))
    dispatch_after_commit(db, FakeTask(ConnectionError("queue down")), args=[])
    await db.commit()
    assert (await JobRepo(db).by_dedupe_key("test-job-tracking")).task_id == "saved"


@pytest.mark.asyncio
async def test_every_new_run_can_be_followed_by_its_own_id(db):
    repo = JobRepo(db)
    await repo.upsert_pending(**job("first"))
    await repo.upsert_running(**job("first"))
    await repo.mark_succeeded("first", {"n": 1})

    again = await repo.upsert_pending(**job("second"))
    assert (again.task_id, again.status, again.result) == ("second", "PENDING", None)
    # The worker keeps the id the caller was given, even if its own is different.
    running = await repo.upsert_running(**job(str(uuid.uuid4())))
    assert (running.task_id, running.status) == ("second", "RUNNING")
