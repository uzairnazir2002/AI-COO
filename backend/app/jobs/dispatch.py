"""Queue background jobs only once the data they need is saved.

A worker can start within milliseconds. If a job is queued before the request commits, it reads the old
data: an alert check queued by a new transaction would not see that transaction.
"""
from __future__ import annotations

import uuid
from collections.abc import Callable
from typing import Any

import structlog
from sqlalchemy import event
from sqlalchemy.orm import Session

logger = structlog.get_logger(__name__)

_QUEUE = "dispatch_after_commit"


@event.listens_for(Session, "after_commit")
def _send_queued(session: Session) -> None:
    if session.in_nested_transaction():
        return
    queued: list[Callable[[], Any]] = session.info.pop(_QUEUE, [])
    for send in queued:
        try:
            send()
        except Exception:
            # The user's change is already saved; a queue outage must not report it as failed.
            logger.exception("job_dispatch_failed")


@event.listens_for(Session, "after_rollback")
def _drop_queued(session: Session) -> None:
    if not session.in_nested_transaction():
        session.info.pop(_QUEUE, None)


def dispatch_after_commit(db: Any, task: Any, *, args: list, headers: dict | None = None) -> str:
    """Send `task` when `db` commits. Returns the job id straight away."""
    options = {"args": args, **({"headers": headers} if headers else {})}
    session = getattr(db, "sync_session", None)
    if session is None:
        return str(task.apply_async(**options).id)
    task_id = str(uuid.uuid4())
    session.info.setdefault(_QUEUE, []).append(lambda: task.apply_async(**options, task_id=task_id))
    return task_id
