"""What a demo visitor may not do. Checked for every signed-in request, so new pages are covered too."""
import re
from datetime import UTC, datetime

from fastapi import HTTPException, Request

READ_ONLY = {"GET", "HEAD", "OPTIONS"}
# Anything that reaches outside the demo: other people's inboxes, banks, payments, file storage, or the whole server.
_CLOSED = re.compile(
    r"^/api/v1/(?:"
    r"integrations/|admin/|auth/(?:mfa/|delete-account)|"
    r"organizations(?:/?$|/[^/]+/(?:invite|billing|delete))|"
    r".*/upload/?$)"
)


def refuse_in_demo(user: object, request: Request | None) -> None:
    expires_at = getattr(user, "demo_expires_at", None)
    if expires_at is None:
        return
    if expires_at <= datetime.now(tz=UTC):
        raise HTTPException(status_code=401, detail="This demo has ended. You can start a new one from the home page.")
    if request is not None and request.method not in READ_ONLY and _CLOSED.match(request.url.path):
        raise HTTPException(
            status_code=403, detail="This is switched off in the demo. Create a free account to use it."
        )
