"""HTTP middleware. Everything here touches /api/* only, never /img/*."""

import math
import time
from collections import deque

from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.errors import error_response


def is_api_path(path: str) -> bool:
    return path == "/api" or path.startswith("/api/")


def _now() -> float:  # tests replace this
    return time.monotonic()


class ApiNoStoreMiddleware:
    """Adds Cache-Control: no-store to every /api/* response, errors included."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not is_api_path(scope["path"]):
            await self.app(scope, receive, send)
            return

        async def send_with_no_store(message: Message) -> None:
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message)["Cache-Control"] = "no-store"
            await send(message)

        await self.app(scope, receive, send_with_no_store)


class ApiRateLimitMiddleware:
    """Per-IP sliding-window limit on /api/* only. In memory: needs exactly one worker."""

    PRUNE_EVERY = 1000

    def __init__(self, app: ASGIApp, limit: int, period: int, unit: str) -> None:
        self.app = app
        self.limit = limit
        self.period = period
        self.unit = unit
        self._hits: dict[str, deque[float]] = {}
        self._calls = 0

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not is_api_path(scope["path"]):
            await self.app(scope, receive, send)
            return

        now = _now()
        client = scope.get("client")
        hits = self._hits.setdefault(client[0] if client else "unknown", deque())
        while hits and hits[0] <= now - self.period:
            hits.popleft()
        if len(hits) >= self.limit:
            retry_after = max(1, math.ceil(hits[0] + self.period - now))
            response = error_response(
                429,
                "rate_limited",
                f"Too many requests: the limit is {self.limit} per {self.unit}. "
                f"Retry after {retry_after} s.",
                headers={"Retry-After": str(retry_after)},
            )
            await response(scope, receive, send)
            return

        hits.append(now)
        self._prune(now)
        await self.app(scope, receive, send)

    def _prune(self, now: float) -> None:
        """Forget idle clients now and then, so memory stays bounded."""
        self._calls += 1
        if self._calls % self.PRUNE_EVERY:
            return
        for key in [k for k, h in self._hits.items() if not h or h[-1] <= now - self.period]:
            del self._hits[key]
