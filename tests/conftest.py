from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from tests.library import make_library


@pytest.fixture
def library_dir(tmp_path: Path) -> Path:
    return make_library(tmp_path / "assets")


@pytest.fixture
def settings(library_dir: Path) -> Settings:
    # _env_file=None: a local .env must never leak into tests.
    return Settings(  # type: ignore[call-arg]
        _env_file=None, asset_dir=library_dir, asset_count=500, rate_limit="10000/minute"
    )


@pytest.fixture
def app(settings: Settings) -> FastAPI:
    return create_app(settings)


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as c:  # runs startup, which loads the library
        yield c
