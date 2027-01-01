import time

from fastapi import HTTPException, Request

from app.core.config import Settings, get_settings
from app.infra.cache import redis_client

_WINDOW_SECONDS = 60
_MAX_LOCAL_KEYS = 10_000
# Per-process counters used only while Redis is unreachable: key -> (window end, count).
_local_counts: dict[str, tuple[float, int]] = {}


def _count_locally(key: str) -> int:
    now = time.monotonic()
    if len(_local_counts) >= _MAX_LOCAL_KEYS:
        for old_key in [k for k, (end, _) in _local_counts.items() if end <= now]:
            del _local_counts[old_key]
    end, count = _local_counts.get(key, (0.0, 0))
    if end <= now:
        end, count = now + _WINDOW_SECONDS, 0
    _local_counts[key] = (end, count + 1)
    return count + 1


async def enforce_auth_rate_limit(request: Request, action: str, per_minute: int | None = None) -> None:
    settings = get_settings()
    limit = per_minute or settings.rate_limit_per_minute
    if settings.env == "development" and settings.rate_limit_per_minute > Settings.model_fields["rate_limit_per_minute"].default:
        # Automated browser tests sign in far more often than a person. Raising the setting on purpose lifts every limit.
        limit = max(limit, settings.rate_limit_per_minute)
    ip = request.client.host if request.client else "unknown"
    key = f"rl:auth:{action}:{ip}"
    try:
        count = await redis_client.incr(key)
        if count == 1:
            await redis_client.expire(key, _WINDOW_SECONDS)
    except Exception:
        # Sign-in stays available without Redis, but password guessing stays limited.
        count = _count_locally(key)
    if count > limit:
        raise HTTPException(status_code=429, detail="Rate limit exceeded")
