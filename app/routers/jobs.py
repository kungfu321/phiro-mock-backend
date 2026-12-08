"""Endpoints for the simulated long-running jobs under `/api/jobs`."""

from collections.abc import AsyncIterator
from contextlib import aclosing
from typing import Annotated

from fastapi import APIRouter, Body, Depends, Request
from fastapi.responses import StreamingResponse

from app.errors import ApiError, error_example
from app.jobs import Job, JobManager, JobNotCancellable, JobNotFound
from app.schemas import JobCreatedResponse, JobCreateRequest, JobResponse

router = APIRouter(prefix="/api/jobs", tags=["jobs"])


def get_job_manager(request: Request) -> JobManager:
    """Return the job manager of the application."""
    return request.app.state.jobs


JobManagerDep = Annotated[JobManager, Depends(get_job_manager)]

JOB_NOT_FOUND_EXAMPLE = error_example(
    "No job has this ID, or the service removed the finished job.",
    "not_found",
    "No job has the ID 'job_3f9a1c2b7d4e'.",
)


def job_not_found(job_id: str) -> ApiError:
    """Make the 404 error for an unknown job ID."""
    return ApiError(404, "not_found", f"No job has the ID '{job_id}'.")


@router.post(
    "",
    status_code=202,
    response_model=JobCreatedResponse,
    summary="Start a job",
    description=(
        "Start a new simulated long-running job. The job starts as `queued`. "
        "Send no body, or send an optional `label` of 100 characters or fewer. "
        "Use the returned `job_id` with `GET /api/jobs/{job_id}` to read the job."
    ),
    responses={
        422: error_example(
            "The body is not valid.",
            "validation_error",
            "body.label: String should have at most 100 characters",
        )
    },
)
async def start_job(
    jobs: JobManagerDep,
    body: Annotated[JobCreateRequest | None, Body()] = None,
) -> JobCreatedResponse:
    """Start a job and return its ID.

    FastAPI validates the optional body. The service does not keep the label.
    """
    job = jobs.create()
    return JobCreatedResponse(job_id=job.id)


@router.get(
    "/{job_id}",
    response_model=JobResponse,
    summary="Read a job",
    description=(
        "Read the current status and progress of a job. "
        "`progress` is an integer from 0 to 100 and it never decreases. "
        "The service removes finished jobs after `JOB_TTL_SECONDS`."
    ),
    responses={404: JOB_NOT_FOUND_EXAMPLE},
)
async def read_job(job_id: str, jobs: JobManagerDep) -> JobResponse:
    """Return the current state of one job.

    If no job has this ID, return 404 in the shared error format.
    """
    try:
        job = jobs.get(job_id)
    except JobNotFound:
        raise job_not_found(job_id) from None
    return JobResponse.from_job(job)


@router.post(
    "/{job_id}/cancel",
    response_model=JobResponse,
    summary="Cancel a job",
    description=(
        "Cancel a `queued` or `running` job. The job changes to `cancelled` and its "
        "progress stops. The response gives the cancelled job. "
        "If the job is already `done`, `failed` or `cancelled`, the response is 409."
    ),
    responses={
        404: JOB_NOT_FOUND_EXAMPLE,
        409: error_example(
            "The job is already finished.",
            "conflict",
            "The job 'job_3f9a1c2b7d4e' is already done. You cannot cancel it.",
        ),
    },
)
async def cancel_job(job_id: str, jobs: JobManagerDep) -> JobResponse:
    """Cancel one job and return its new state.

    If no job has this ID, return 404 in the shared error format.
    If the job is finished, return 409 in the shared error format. The job does not change.
    """
    try:
        job = jobs.cancel(job_id)
    except JobNotFound:
        raise job_not_found(job_id) from None
    except JobNotCancellable as e:
        raise ApiError(
            409, "conflict", f"The job '{job_id}' is already {e.status}. You cannot cancel it."
        ) from None
    return JobResponse.from_job(job)


def format_status_event(job: Job) -> str:
    """Make one SSE `status` event from a job snapshot.

    The data line has the same JSON as the body of `GET /api/jobs/{job_id}`.
    """
    return f"event: status\ndata: {JobResponse.from_job(job).model_dump_json()}\n\n"


EVENTS_EXAMPLE = (
    "event: status\n"
    'data: {"job_id":"job_3f9a1c2b7d4e","status":"running","progress":42,'
    '"created_at":"2026-03-14T08:21:00Z","error":null}\n\n'
)


@router.get(
    "/{job_id}/events",
    response_class=StreamingResponse,
    summary="Stream job status (SSE)",
    description=(
        "Stream the status of a job as Server-Sent Events (`text/event-stream`). "
        "Each event has the name `status`. Its `data` is the same JSON as the body of "
        "`GET /api/jobs/{job_id}`. The first event gives the current state. Then the "
        "stream sends one event each time the status or the progress changes. "
        "A running job sends about one event for each percent of progress. "
        "The service closes the stream after the event for `done`, `failed` or `cancelled`. "
        "A browser `EventSource` connects again when the stream closes. "
        "Call `close()` when you receive a finished status. "
        "For an unknown job ID, the response is 404 in JSON, and no stream starts."
    ),
    responses={
        200: {
            "description": "A stream of `status` events.",
            "content": {"text/event-stream": {"example": EVENTS_EXAMPLE}},
        },
        404: JOB_NOT_FOUND_EXAMPLE,
    },
)
async def stream_job_events(job_id: str, jobs: JobManagerDep) -> StreamingResponse:
    """Stream the status of one job as Server-Sent Events.

    This function reads the job before the stream starts.
    If no job has this ID, the response is 404 in the shared error format.
    The stream sends one event for each snapshot from `JobManager.watch`.
    It closes after the finished snapshot.
    """
    try:
        snapshots = jobs.watch(job_id)
    except JobNotFound:
        raise job_not_found(job_id) from None

    async def events() -> AsyncIterator[str]:
        """Change each job snapshot into one SSE event.

        `aclosing` closes the watcher also when the client disconnects.
        """
        async with aclosing(snapshots):
            async for job in snapshots:
                yield format_status_event(job)

    # `X-Accel-Buffering: no` tells a reverse proxy such as nginx to send each event now.
    return StreamingResponse(
        events(), media_type="text/event-stream", headers={"X-Accel-Buffering": "no"}
    )
