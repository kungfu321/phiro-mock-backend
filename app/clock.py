"""Clock interface for code that reads time or waits.

The job manager gets its clock as a parameter. The service uses `SystemClock`.
Tests use a manual fake clock, so they do not wait for real.
"""

import asyncio
import time
from typing import Protocol


class Clock(Protocol):
    """Interface that each clock must have. It gives the time and it waits."""

    def time(self) -> float:
        """Return the current time in seconds since the Unix epoch."""
        ...

    async def sleep(self, seconds: float) -> None:
        """Wait for the given number of seconds. Do not block the event loop."""
        ...


class SystemClock:
    """Clock that uses the real system time. The running service uses this clock."""

    def time(self) -> float:
        """Return the system time in seconds since the Unix epoch."""
        return time.time()

    async def sleep(self, seconds: float) -> None:
        """Wait for the given number of seconds with `asyncio.sleep`."""
        await asyncio.sleep(seconds)
