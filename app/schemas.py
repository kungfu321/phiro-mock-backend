"""Pydantic request/response models."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.jobs import Job, JobStatus


class HealthResponse(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={"example": {"status": "ok", "assets_loaded": 10000}}
    )

    status: str
    assets_loaded: int


class JobCreateRequest(BaseModel):
    """Optional body of `POST /api/jobs`."""

    model_config = ConfigDict(json_schema_extra={"example": {"label": "Nightly report"}})

    label: str | None = Field(
        None,
        max_length=100,
        description="Optional name for the job. The maximum length is 100 characters.",
    )


class JobCreatedResponse(BaseModel):
    """Response of `POST /api/jobs`. It gives the ID of the new job."""

    model_config = ConfigDict(json_schema_extra={"example": {"job_id": "job_3f9a1c2b7d4e"}})

    job_id: str


class JobResponse(BaseModel):
    """Response of `GET /api/jobs/{job_id}`. It gives the current state of one job."""

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "job_id": "job_3f9a1c2b7d4e",
                "status": "running",
                "progress": 42,
                "created_at": "2026-03-14T08:21:00Z",
                "error": None,
            }
        }
    )

    job_id: str
    status: JobStatus = Field(
        description=(
            "A job starts as `queued`. Then it changes to `running`. "
            "At the end it changes to `done`, `failed` or `cancelled`."
        )
    )
    progress: int = Field(ge=0, le=100, description="Integer from 0 to 100. It never decreases.")
    created_at: datetime = Field(description="Time when the job started, in UTC.")
    error: str | None = Field(
        None,
        description="The error message of a `failed` job. For other jobs, the value is `null`.",
    )

    @classmethod
    def from_job(cls, job: Job) -> "JobResponse":
        """Make the response from a job snapshot."""
        return cls(
            job_id=job.id,
            status=job.status,
            progress=job.progress,
            created_at=job.created_at,
            error=job.error,
        )


AssetStatus = Literal["draft", "review", "approved", "archived"]

ASSET_EXAMPLE = {
    "id": "ast_00042",
    "name": "Bauhaus poster 0042",
    "project": "Sunrise Tower",
    "status": "approved",
    "created_at": "2026-03-14T08:21:00Z",
    "width": 200,
    "height": 200,
    "url": "/img/assets/ast_00042.png",
}


class AssetOut(BaseModel):
    model_config = ConfigDict(json_schema_extra={"example": ASSET_EXAMPLE})

    id: str
    name: str
    project: str
    status: AssetStatus
    created_at: datetime
    width: int
    height: int
    url: str


class AssetPage(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "example": {"items": [ASSET_EXAMPLE], "next_cursor": "NTAuM2E1ZjE...", "total": 10000}
        }
    )

    items: list[AssetOut]
    next_cursor: str | None
    total: int


FRAME_EXAMPLE = {
    "index": 0,
    "angle": 0,
    "url": "/img/frames/ast_00042/0.png",
    "width": 1920,
    "height": 1920,
}


class FrameOut(BaseModel):
    model_config = ConfigDict(json_schema_extra={"example": FRAME_EXAMPLE})

    index: int
    angle: int
    url: str
    width: int
    height: int


class ProductFrames(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={"example": {"product_id": "ast_00042", "frames": [FRAME_EXAMPLE]}}
    )

    product_id: str
    frames: list[FrameOut]
