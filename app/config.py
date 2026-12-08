"""Settings, read from environment variables"""

import re
from pathlib import Path

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_RATE = re.compile(r"^\s*(\d+)\s*/\s*(second|minute|hour|day)s?\s*$")
_PERIODS = {"second": 1, "minute": 60, "hour": 3600, "day": 86400}


def parse_rate_limit(value: str) -> tuple[int, int, str]:
    """'120/minute' -> (120, 60, 'minute')."""
    match = _RATE.match(value.lower())
    if match is None or int(match[1]) < 1:
        raise ValueError(
            "RATE_LIMIT must look like '120/minute' (units: second, minute, hour, day)"
        )
    return int(match[1]), _PERIODS[match[2]], match[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    asset_dir: Path = Path("/app/assets")
    frames_dir: Path | None = None  # default: <asset_dir>/frames
    seed: int = 42
    asset_count: int = Field(10_000, ge=1)
    # Long-running jobs (/api/jobs). The service never runs a job shorter than 45 s.
    job_duration_seconds: int = Field(60, ge=45)
    # Test-only multiplier for all job times. It can bring a job below 45 s.
    job_time_scale: float = Field(1.0, gt=0.0, le=1.0)
    job_ttl_seconds: int = Field(600, ge=0)
    max_delay_ms: int = Field(10_000, ge=0)
    rate_limit: str = "120/minute"
    public_base_url: str = ""

    @field_validator("rate_limit")
    @classmethod
    def _check_rate_limit(cls, value: str) -> str:
        parse_rate_limit(value)
        return value

    @model_validator(mode="after")
    def _default_frames_dir(self) -> "Settings":
        if self.frames_dir is None:
            self.frames_dir = self.asset_dir / "frames"
        return self

    @property
    def effective_job_duration_seconds(self) -> float:
        """Return the total job duration in seconds, after the time scale.

        The total includes the queued time and the running time.
        """
        return self.job_duration_seconds * self.job_time_scale


settings = Settings()
