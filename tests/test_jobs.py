"""Tests for `JobManager`: lifecycle, progress, cancel rules and TTL purge.

All tests use `FakeClock`. No test waits for real.
"""

import random
from collections.abc import AsyncIterator, Callable
from datetime import UTC, datetime

import pytest

from app.config import Settings
from app.jobs import JobManager, JobNotCancellable, JobNotFound, JobStatus
from tests.fake_clock import START, FakeClock

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend() -> str:
    """Run the async tests on asyncio only."""
    return "asyncio"


@pytest.fixture
def clock() -> FakeClock:
    """Give a new fake clock that starts at `START`."""
    return FakeClock()


MakeManager = Callable[..., JobManager]


@pytest.fixture
async def make_manager(clock: FakeClock) -> AsyncIterator[MakeManager]:
    """Give a function that makes managers on the fake clock.

    Keyword arguments go to `Settings`. At teardown, the fixture stops the tasks
    of each manager. It does this also when a test fails.
    """
    managers: list[JobManager] = []

    def make(**settings: object) -> JobManager:
        """Make a manager with these settings and a seeded random source.

        The seed gives the same queued time (1-2 s) in each test run.
        """
        jobs = JobManager(Settings(**settings), clock=clock, rng=random.Random(0))
        managers.append(jobs)
        return jobs

    yield make
    for jobs in managers:
        await jobs.aclose()


@pytest.fixture
def manager(make_manager: MakeManager) -> JobManager:
    """Give a manager with the default settings. Each job takes 60 s in total."""
    return make_manager()


async def test_new_job_is_queued_with_zero_progress(manager: JobManager) -> None:
    job = manager.create()

    assert job.status is JobStatus.queued
    assert job.progress == 0
    assert job.error is None
    assert job.created_at == datetime.fromtimestamp(START, UTC)
    assert manager.get(job.id) == job


async def test_job_stays_queued_for_at_least_one_second(
    manager: JobManager, clock: FakeClock
) -> None:
    job = manager.create()
    await clock.advance(0.99)
    assert manager.get(job.id).status is JobStatus.queued


async def test_job_runs_after_at_most_two_seconds(manager: JobManager, clock: FakeClock) -> None:
    job = manager.create()
    await clock.advance(2.01)
    assert manager.get(job.id).status is JobStatus.running


async def test_job_is_done_with_full_progress_after_the_duration(
    manager: JobManager, clock: FakeClock
) -> None:
    job = manager.create()
    await clock.advance(59.0)
    assert manager.get(job.id).status is JobStatus.running
    assert manager.get(job.id).progress < 100

    await clock.advance(1.01)
    finished = manager.get(job.id)
    assert finished.status is JobStatus.done
    assert finished.progress == 100
    assert finished.error is None


async def test_progress_rises_steadily_while_running(manager: JobManager, clock: FakeClock) -> None:
    job = manager.create()
    await clock.advance(31.0)  # about halfway through a 60 s job
    assert 45 <= manager.get(job.id).progress <= 55


async def test_progress_is_an_integer_that_never_decreases(
    manager: JobManager, clock: FakeClock
) -> None:
    job = manager.create()
    seen: list[int] = []
    for _ in range(130):
        await clock.advance(0.5)
        seen.append(manager.get(job.id).progress)

    assert all(isinstance(p, int) and 0 <= p <= 100 for p in seen)
    assert seen == sorted(seen)
    assert seen[-1] == 100


async def test_time_scale_shortens_the_whole_lifecycle(
    make_manager: MakeManager, clock: FakeClock
) -> None:
    jobs = make_manager(job_time_scale=0.1)
    job = jobs.create()
    await clock.advance(6.01)  # 60 s * 0.1
    assert jobs.get(job.id).status is JobStatus.done


async def test_many_jobs_run_at_the_same_time(manager: JobManager, clock: FakeClock) -> None:
    first = manager.create()
    await clock.advance(20.0)
    second = manager.create()
    await clock.advance(10.0)

    assert manager.get(first.id).status is JobStatus.running
    assert manager.get(second.id).status is JobStatus.running
    assert manager.get(first.id).progress > manager.get(second.id).progress

    await clock.advance(30.01)
    assert manager.get(first.id).status is JobStatus.done
    assert manager.get(second.id).status is JobStatus.running

    await clock.advance(20.0)
    assert manager.get(second.id).status is JobStatus.done


async def test_unknown_job_id_raises_not_found(manager: JobManager) -> None:
    with pytest.raises(JobNotFound):
        manager.get("job_missing")
    with pytest.raises(JobNotFound):
        manager.cancel("job_missing")


async def test_cancel_a_queued_job(manager: JobManager, clock: FakeClock) -> None:
    job = manager.create()
    cancelled = manager.cancel(job.id)
    assert cancelled.status is JobStatus.cancelled
    assert cancelled.progress == 0

    await clock.advance(60.0)
    assert manager.get(job.id) == cancelled


async def test_cancel_a_running_job_stops_its_progress(
    manager: JobManager, clock: FakeClock
) -> None:
    job = manager.create()
    await clock.advance(20.0)
    cancelled = manager.cancel(job.id)
    assert cancelled.status is JobStatus.cancelled
    assert cancelled.progress > 0

    await clock.advance(60.0)
    assert manager.get(job.id) == cancelled


async def test_cancel_one_job_does_not_affect_the_others(
    manager: JobManager, clock: FakeClock
) -> None:
    first = manager.create()
    second = manager.create()
    await clock.advance(10.0)
    manager.cancel(first.id)
    await clock.advance(50.01)
    assert manager.get(second.id).status is JobStatus.done


async def test_cancel_a_done_job_is_rejected(manager: JobManager, clock: FakeClock) -> None:
    job = manager.create()
    await clock.advance(60.01)
    with pytest.raises(JobNotCancellable):
        manager.cancel(job.id)
    assert manager.get(job.id).status is JobStatus.done


async def test_cancel_a_cancelled_job_is_rejected(manager: JobManager) -> None:
    job = manager.create()
    manager.cancel(job.id)
    with pytest.raises(JobNotCancellable):
        manager.cancel(job.id)


async def test_finished_job_is_removed_after_the_ttl(
    make_manager: MakeManager, clock: FakeClock
) -> None:
    jobs = make_manager(job_ttl_seconds=600)
    done = jobs.create()
    cancelled = jobs.create()
    jobs.cancel(cancelled.id)  # finished at t=0
    await clock.advance(60.01)  # done finished at t=60

    await clock.advance(599.0)  # t=659.01
    with pytest.raises(JobNotFound):
        jobs.get(cancelled.id)
    assert jobs.get(done.id).status is JobStatus.done

    await clock.advance(1.0)  # t=660.01
    with pytest.raises(JobNotFound):
        jobs.get(done.id)


async def test_finished_job_is_removed_at_exactly_the_ttl(
    make_manager: MakeManager, clock: FakeClock
) -> None:
    jobs = make_manager(job_ttl_seconds=600)
    job = jobs.create()
    jobs.cancel(job.id)  # finished at t=0

    await clock.advance(599.0)
    assert jobs.get(job.id).status is JobStatus.cancelled

    await clock.advance(1.0)  # t=600
    with pytest.raises(JobNotFound):
        jobs.get(job.id)


async def test_purge_keeps_active_jobs(make_manager: MakeManager, clock: FakeClock) -> None:
    jobs = make_manager(job_duration_seconds=3600, job_ttl_seconds=0)
    job = jobs.create()
    await clock.advance(1800.0)
    assert jobs.purge() == 0
    assert jobs.get(job.id).status is JobStatus.running


async def test_watch_gives_the_finished_snapshot_after_a_purge(
    make_manager: MakeManager, clock: FakeClock
) -> None:
    """A watcher gets the `done` snapshot also when the purge runs before it reads again.

    The TTL is 0, so the purge can remove a job immediately after it finishes.
    The purge must keep a job while a watcher reads it.
    """
    jobs = make_manager(job_ttl_seconds=0)
    job = jobs.create()
    snapshots = jobs.watch(job.id)
    assert (await anext(snapshots)).status is JobStatus.queued

    await clock.advance(60.01)
    jobs.purge()

    rest = [snapshot async for snapshot in snapshots]
    assert (rest[-1].status, rest[-1].progress) == (JobStatus.done, 100)


async def test_purge_returns_the_number_of_removed_jobs(
    make_manager: MakeManager, clock: FakeClock
) -> None:
    jobs = make_manager(job_ttl_seconds=10)
    for _ in range(3):
        jobs.cancel(jobs.create().id)
    await clock.advance(10.01)
    assert jobs.purge() == 3
