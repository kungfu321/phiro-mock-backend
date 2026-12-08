"""FastAPI app: CORS, middleware, error handlers, routers."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.clock import Clock
from app.config import Settings, parse_rate_limit
from app.config import settings as default_settings
from app.data import load_library
from app.deps import API_DEPENDENCIES
from app.errors import register_error_handlers
from app.jobs import JobManager
from app.middleware import ApiNoStoreMiddleware, ApiRateLimitMiddleware
from app.routers import assets, frames, images
from app.routers import jobs as jobs_router
from app.schemas import HealthResponse

DESCRIPTION = (
    "Mock API for Phiro's frontend take-home test: a 10,000-asset photo gallery "
    "and a 360° product viewer. Every `/api/*` endpoint accepts `?delay=<ms>`."
)


def create_app(app_settings: Settings | None = None, clock: Clock | None = None) -> FastAPI:
    """Make the FastAPI application.

    `app_settings` gives the settings. If you give none, the app reads the environment.
    `clock` gives the time to the job manager. Tests give a fake clock.
    If you give no clock, the job manager uses the system clock.
    """
    app_settings = app_settings or default_settings

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        """Load the image library at startup; stop all job tasks at shutdown."""
        app.state.library = load_library(app_settings)  # raises LibraryError: startup fails
        yield
        await app.state.jobs.aclose()

    app = FastAPI(
        title="Phiro Mock API", version="0.1.0", description=DESCRIPTION, lifespan=lifespan
    )
    app.state.settings = app_settings
    app.state.jobs = JobManager(app_settings, clock=clock)

    # Added first = innermost: rate limit, then no-store (so 429s get it too), then CORS
    # outermost so it wraps every response, errors included.
    limit, period, unit = parse_rate_limit(app_settings.rate_limit)
    app.add_middleware(ApiRateLimitMiddleware, limit=limit, period=period, unit=unit)
    app.add_middleware(ApiNoStoreMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Retry-After"],
    )
    register_error_handlers(app)

    @app.get(
        "/health",
        response_model=HealthResponse,
        summary="Health check",
        description="Liveness check. No delay and no rate limit.",
        tags=["meta"],
    )
    async def health(request: Request) -> HealthResponse:
        return HealthResponse(status="ok", assets_loaded=len(request.app.state.library.assets))

    app.include_router(assets.router, dependencies=API_DEPENDENCIES)
    app.include_router(frames.router, dependencies=API_DEPENDENCIES)
    app.include_router(jobs_router.router, dependencies=API_DEPENDENCIES)
    app.include_router(images.router)  # /img: no delay, no rate limit
    return app


app = create_app()
