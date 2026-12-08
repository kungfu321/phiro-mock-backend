"""Manual clock for tests.

Time moves forward only when a test calls `advance`. No code waits for real.
"""

import asyncio
import heapq
import itertools
from datetime import UTC, datetime

START = datetime(2026, 1, 1, tzinfo=UTC).timestamp()


class FakeClock:
    """Clock that a test controls. It has the same interface as `app.clock.Clock`."""

    def __init__(self, start: float = START) -> None:
        """Make a clock that shows `start` seconds since the Unix epoch."""
        self._now = start
        self._sleepers: list[tuple[float, int, asyncio.Future[None]]] = []
        self._seq = itertools.count()

    def time(self) -> float:
        """Return the time of this clock in seconds since the Unix epoch."""
        return self._now

    async def sleep(self, seconds: float) -> None:
        """Wait until `advance` moves the time past the deadline.

        The deadline is the current time plus `seconds`.
        """
        future: asyncio.Future[None] = asyncio.get_running_loop().create_future()
        heapq.heappush(self._sleepers, (self._now + max(seconds, 0.0), next(self._seq), future))
        await future

    async def advance(self, seconds: float) -> None:
        """Move the time forward by `seconds`.

        The method wakes each waiting task in deadline order.
        It sets the time to each deadline, then it lets the task run.
        """
        target = self._now + seconds
        await _settle()
        while self._sleepers and self._sleepers[0][0] <= target:
            deadline, _, future = heapq.heappop(self._sleepers)
            self._now = max(self._now, deadline)
            if not future.done():
                future.set_result(None)
                await _settle()
        self._now = target
        await _settle()


async def _settle() -> None:
    """Give the event loop some turns.

    Each task that woke up runs until its next wait.
    """
    for _ in range(10):
        await asyncio.sleep(0)
