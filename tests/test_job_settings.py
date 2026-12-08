"""Tests for the job settings: defaults, the 45-second floor and the time scale."""

import pytest
from pydantic import ValidationError

from app.config import Settings


def test_job_duration_defaults_to_60_seconds(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("JOB_DURATION_SECONDS", "JOB_TIME_SCALE", "JOB_TTL_SECONDS"):
        monkeypatch.delenv(name, raising=False)
    settings = Settings(_env_file=None)
    assert settings.job_duration_seconds == 60
    assert settings.job_time_scale == 1.0
    assert settings.job_ttl_seconds == 600


def test_job_duration_below_45_seconds_is_rejected() -> None:
    with pytest.raises(ValidationError, match="job_duration_seconds"):
        Settings(job_duration_seconds=44)


def test_job_duration_of_45_seconds_is_accepted() -> None:
    assert Settings(job_duration_seconds=45).job_duration_seconds == 45


def test_job_duration_floor_applies_to_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("JOB_DURATION_SECONDS", "30")
    with pytest.raises(ValidationError, match="job_duration_seconds"):
        Settings()


@pytest.mark.parametrize("scale", [0.0, -1.0, 1.5])
def test_job_time_scale_out_of_range_is_rejected(scale: float) -> None:
    with pytest.raises(ValidationError):
        Settings(job_time_scale=scale)


def test_time_scale_can_bring_effective_duration_below_45_seconds() -> None:
    settings = Settings(job_duration_seconds=45, job_time_scale=0.01)
    assert settings.effective_job_duration_seconds == pytest.approx(0.45)
