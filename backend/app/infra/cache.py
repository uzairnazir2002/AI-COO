import time

import redis.asyncio as redis
from redis.asyncio.retry import Retry
from redis.backoff import NoBackoff
from redis.exceptions import ConnectionError as RedisConnectionError
from redis.exceptions import TimeoutError as RedisTimeoutError

from app.core.config import get_settings

settings = get_settings()
_RETRY_AFTER_SECONDS = 5


class FailFastRedis(redis.Redis):
    """Web requests can work without Redis, so an outage must not make each of them wait.

    After a failed connection, calls fail immediately for a few seconds before trying again.
    """

    _down_until = 0.0

    async def execute_command(self, *args, **options):
        if time.monotonic() < self._down_until:
            raise RedisConnectionError("Redis is unavailable")
        try:
            return await super().execute_command(*args, **options)
        except (RedisConnectionError, RedisTimeoutError):
            self._down_until = time.monotonic() + _RETRY_AFTER_SECONDS
            raise


redis_client = FailFastRedis.from_url(
    settings.redis_url,
    decode_responses=True,
    socket_connect_timeout=0.5,
    socket_timeout=2,
    retry=Retry(NoBackoff(), 1),
)
