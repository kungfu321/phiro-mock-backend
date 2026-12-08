"""Shared dependencies: settings and library (set by create_app / startup), and ?delay=."""

import asyncio
from typing import Annotated

from fastapi import Depends, Query, Request

from app.config import Settings
from app.data import Library

_sleep = asyncio.sleep  # tests replace this; never time.sleep


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_library(request: Request) -> Library:
    return request.app.state.library


def public_url(settings: Settings, path: str) -> str:
    return settings.public_base_url.rstrip("/") + path if settings.public_base_url else path


async def apply_delay(
    request: Request,
    delay: Annotated[
        int | None,
        Query(ge=0, description="Simulated latency in milliseconds, capped at MAX_DELAY_MS."),
    ] = None,
) -> None:
    if delay:
        await _sleep(min(delay, request.app.state.settings.max_delay_ms) / 1000)


# Every /api router is included with these (main.py), so each endpoint accepts ?delay=.
API_DEPENDENCIES = [Depends(apply_delay)]
