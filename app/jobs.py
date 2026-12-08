"""Manager for the simulated long-running jobs of `/api/jobs`.

The manager keeps all jobs in memory. Each job runs as one asyncio task.
A job does no real work. It only changes its status and progress over time.
"""

import asyncio
import random
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass, replace
from datetime import UTC, datetime
from enum import StrEnum

from app.clock import Clock, SystemClock
from app.config import Settings

# The time scale multiplies these values.
QUEUED_SECONDS_RANGE = (1.0, 2.0)
PROGRESS_STEPS = 100  # Number of progress updates in the running phase.


class JobStatus(StrEnum):
    """Status of a job. A job starts as `queued`.

    Then it changes to `running`. At the end it changes to `done`, `failed` or `cancelled`.
    """

    queued = "queued"
    running = "running"
    done = "done"
    # The contract includes this status. The simulation does not fail jobs.
    failed = "failed"
    cancelled = "cancelled"


FINISHED_STATUSES = frozenset({JobStatus.done, JobStatus.failed, JobStatus.cancelled})


class JobNotFound(LookupError):
    """Error for an unknown job ID.

    No job has this ID, or the TTL purge removed the job.
    """


class JobNotCancellable(Exception):
    """Error for a cancel request on a finished job.

    The job status is already `done`, `failed` or `cancelled`.
    `status` gives this finished status.
    """

    def __init__(self, job_id: str, status: JobStatus) -> None:
        """Keep the job ID and the finished status of the job."""
        super().__init__(job_id)
        self.status = status


@dataclass(frozen=True)
class Job:
    """Snapshot of one job at one time.

    This object does not change. The manager makes a new snapshot for each change.
    `progress` is an integer from 0 to 100. `error` is always `None`, because jobs do not fail.
    """

    id: str
    status: JobStatus
    progress: int
    created_at: datetime
    error: str | None = None


class JobManager:
    """Starts, reads and cancels jobs, and removes old finished jobs.

    Use one manager for each application. Run the application with one worker only.
    Many jobs can run at the same time.
    """

    def __init__(
        self,
        settings: Settings,
        clock: Clock | None = None,
        rng: random.Random | None = None,
    ) -> None:
        """Make an empty manager.

        `settings` gives the job duration, time scale and TTL.
        `clock` gives the time. If you give no clock, the manager uses `SystemClock`.
        `rng` selects the queued time of each job. Give a seeded source to get the same times.
        """
        self._settings = settings
        self._clock = clock or SystemClock()
        self._rng = rng or random.Random()
        self._jobs: dict[str, Job] = {}
        self._tasks: dict[str, asyncio.Task[None]] = {}
        self._finished_at: dict[str, float] = {}
        # One event for each job that has a watcher. `_update` sets it, then removes it.
        self._changed: dict[str, asyncio.Event] = {}
        # Number of open watchers for each job. The purge does not remove a watched job.
        self._watchers: dict[str, int] = {}

    def create(self) -> Job:
        """Start a new job and return its first snapshot.

        The new job is `queued` with progress 0. Call this method from a running event loop.
        The method also removes old finished jobs first.
        """
        self.purge()
        now = self._clock.time()
        job = Job(
            id=f"job_{uuid.uuid4().hex[:12]}",
            status=JobStatus.queued,
            progress=0,
            created_at=datetime.fromtimestamp(now, UTC),
        )
        self._jobs[job.id] = job

        scale = self._settings.job_time_scale
        queued_seconds = self._rng.uniform(*QUEUED_SECONDS_RANGE) * scale
        running_seconds = self._settings.effective_job_duration_seconds - queued_seconds
        task = asyncio.create_task(self._run(job.id, queued_seconds, running_seconds))
        self._tasks[job.id] = task
        task.add_done_callback(lambda _: self._tasks.pop(job.id, None))
        return job

    def get(self, job_id: str) -> Job:
        """Return the current snapshot of a job.

        The method removes old finished jobs first.
        If no job has this ID, the method raises `JobNotFound`.
        """
        self.purge()
        try:
            return self._jobs[job_id]
        except KeyError:
            raise JobNotFound(job_id) from None

    def cancel(self, job_id: str) -> Job:
        """Cancel a job and return its new snapshot.

        A `queued` or `running` job changes to `cancelled`. Its progress stops.
        If the job is finished, the method raises `JobNotCancellable`.
        If no job has this ID, the method raises `JobNotFound`.
        """
        job = self.get(job_id)
        if job.status in FINISHED_STATUSES:
            raise JobNotCancellable(job_id, job.status)
        task = self._tasks.get(job_id)
        if task is not None:
            task.cancel()
        self._update(job_id, status=JobStatus.cancelled)
        return self._jobs[job_id]

    def watch(self, job_id: str) -> AsyncIterator[Job]:
        """Return an async iterator that gives the snapshots of a job.

        This method reads the current snapshot immediately. If no job has this ID,
        the method raises `JobNotFound` before the iteration starts.
        The iterator gives the current snapshot first. Then it gives a new snapshot
        each time the status or the progress changes. After a finished snapshot
        (`done`, `failed` or `cancelled`), the iterator stops.
        If the reader is slow, the iterator skips to the latest snapshot.
        """
        return self._watch(self.get(job_id))

    async def _watch(self, first: Job) -> AsyncIterator[Job]:
        """Give `first`, then each changed snapshot, until the job is finished.

        While this iterator is open, the purge keeps the job.
        """
        job_id = first.id
        self._watchers[job_id] = self._watchers.get(job_id, 0) + 1
        try:
            last = first
            yield last
            while last.status not in FINISHED_STATUSES:
                current = self._jobs[job_id]
                if (current.status, current.progress) == (last.status, last.progress):
                    await self._changed.setdefault(job_id, asyncio.Event()).wait()
                    continue
                last = current
                yield last
        finally:
            self._watchers[job_id] -= 1
            if not self._watchers[job_id]:
                del self._watchers[job_id]

    def purge(self) -> int:
        """Remove the finished jobs that are old, and return their number.

        A finished job is old when it finished `JOB_TTL_SECONDS` ago or more.
        The method does not remove `queued` or `running` jobs.
        It also does not remove a job that a `watch` iterator reads. A later purge removes it.
        """
        cutoff = self._clock.time() - self._settings.job_ttl_seconds
        expired = [
            job_id
            for job_id, finished_at in self._finished_at.items()
            if finished_at <= cutoff and job_id not in self._watchers
        ]
        for job_id in expired:
            del self._finished_at[job_id]
            del self._jobs[job_id]
        return len(expired)

    async def _run(self, job_id: str, queued_seconds: float, running_seconds: float) -> None:
        """Move one job through its lifecycle. The job task runs this method.

        First the job waits in `queued`. Then it changes to `running`, and its progress
        increases in steps. At the end it changes to `done` with progress 100.
        A cancel request stops this method.
        """
        await self._clock.sleep(queued_seconds)
        started = self._clock.time()
        self._update(job_id, status=JobStatus.running)

        end = started + running_seconds
        tick = running_seconds / PROGRESS_STEPS
        while (remaining := end - self._clock.time()) > 0:
            await self._clock.sleep(min(tick, remaining))
            elapsed = self._clock.time() - started
            # Only the done state shows 100. A running job shows 99 or less.
            self._update(job_id, progress=min(99, int(elapsed * 100 / running_seconds)))

        self._update(job_id, status=JobStatus.done, progress=100)

    def _update(
        self, job_id: str, *, status: JobStatus | None = None, progress: int | None = None
    ) -> None:
        """Change the status or progress of a job.

        The method does not change a finished job. Progress does not decrease.
        When the job finishes, the method records the time for the TTL purge.
        """
        job = self._jobs[job_id]
        if job.status in FINISHED_STATUSES:
            return  # A finished job does not change again.
        job = replace(
            job,
            status=status or job.status,
            progress=job.progress if progress is None else max(job.progress, progress),
        )
        self._jobs[job_id] = job
        if job.status in FINISHED_STATUSES:
            self._finished_at[job_id] = self._clock.time()
        changed = self._changed.pop(job_id, None)
        if changed is not None:
            changed.set()  # Wake the watchers of this job.

    async def aclose(self) -> None:
        """Stop all job tasks and wait until they stop.

        Call this method when the application stops.
        """
        tasks = list(self._tasks.values())
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        self._tasks.clear()
