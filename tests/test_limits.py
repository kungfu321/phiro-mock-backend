import time
from collections import deque
from collections.abc import Iterator

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import deps as deps_module
from app import middleware as mw
from app.config import Settings, parse_rate_limit
from app.main import create_app

# ---------------------------------------------------------------- delay


@pytest.fixture
def sleeps(monkeypatch: pytest.MonkeyPatch) -> list[float]:
    recorded: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        recorded.append(seconds)

    monkeypatch.setattr(deps_module, "_sleep", fake_sleep)
    return recorded


def _first_asset_id(client: TestClient) -> str:
    return client.app.state.library.assets[0].id  # type: ignore[attr-defined]


def test_delay_sleeps(client: TestClient, sleeps: list[float]) -> None:
    assert client.get("/api/assets", params={"delay": 250}).status_code == 200
    assert sleeps == [0.25]


def test_delay_is_capped(settings: Settings, sleeps: list[float]) -> None:
    app = create_app(settings.model_copy(update={"max_delay_ms": 1000}))
    with TestClient(app) as client:
        assert client.get("/api/assets", params={"delay": 99_999}).status_code == 200
    assert sleeps == [1.0]


def test_no_delay_no_sleep(client: TestClient, sleeps: list[float]) -> None:
    client.get("/api/assets")
    client.get("/api/assets", params={"delay": 0})
    assert sleeps == []


@pytest.mark.parametrize("value", ["-1", "abc", "1.5"])
def test_bad_delay_is_422(client: TestClient, sleeps: list[float], value: str) -> None:
    r = client.get("/api/assets", params={"delay": value})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "validation_error"
    assert "query.delay" in r.json()["error"]["message"]
    assert sleeps == []


def test_delay_applies_to_frames_and_its_404(client: TestClient, sleeps: list[float]) -> None:
    asset_id = _first_asset_id(client)
    assert client.get(f"/api/products/{asset_id}/frames?delay=10").status_code == 200
    assert client.get("/api/products/ast_99999/frames?delay=20").status_code == 404
    assert sleeps == [0.01, 0.02]


def test_health_and_images_ignore_delay(client: TestClient, sleeps: list[float]) -> None:
    asset_id = _first_asset_id(client)
    assert client.get("/health", params={"delay": 5000}).status_code == 200
    assert client.get(f"/img/assets/{asset_id}.png", params={"delay": 5000}).status_code == 200
    assert client.get(f"/img/frames/{asset_id}/0.png", params={"delay": 5000}).status_code == 200
    assert sleeps == []


def test_delay_really_waits(client: TestClient) -> None:
    start = time.perf_counter()
    client.get("/api/assets", params={"delay": 60, "limit": 1})
    assert time.perf_counter() - start >= 0.055


def test_delay_is_documented(client: TestClient) -> None:
    paths = client.get("/openapi.json").json()["paths"]
    for path in ("/api/assets", "/api/products/{product_id}/frames"):
        names = {p["name"] for p in paths[path]["get"]["parameters"]}
        assert "delay" in names


# ---------------------------------------------------------------- rate limit


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> FakeClock:
    fake = FakeClock()
    monkeypatch.setattr(mw, "_now", fake)
    return fake


@pytest.fixture
def limited_app(settings: Settings) -> FastAPI:
    return create_app(settings.model_copy(update={"rate_limit": "3/minute"}))


@pytest.fixture
def limited(limited_app: FastAPI, clock: FakeClock) -> Iterator[TestClient]:
    with TestClient(limited_app) as client:
        yield client


def test_fourth_request_is_429(limited: TestClient) -> None:
    for _ in range(3):
        assert limited.get("/api/assets", params={"limit": 1}).status_code == 200
    r = limited.get("/api/assets", headers={"Origin": "https://x.vercel.app"})
    assert r.status_code == 429
    assert r.headers["retry-after"] == "60"
    assert r.json() == {
        "error": {
            "code": "rate_limited",
            "message": "Too many requests: the limit is 3 per minute. Retry after 60 s.",
        }
    }
    assert r.headers["cache-control"] == "no-store"
    assert r.headers["access-control-allow-origin"] == "*"
    assert "retry-after" in r.headers["access-control-expose-headers"].lower()


def test_window_slides(limited: TestClient, clock: FakeClock) -> None:
    for _ in range(3):
        limited.get("/api/assets", params={"limit": 1})
    clock.now += 30
    assert limited.get("/api/assets").headers["retry-after"] == "30"
    clock.now += 31
    assert limited.get("/api/assets", params={"limit": 1}).status_code == 200


def test_unknown_api_routes_count(limited: TestClient) -> None:
    for _ in range(3):
        assert limited.get("/api/nope").status_code == 404
    assert limited.get("/api/assets").status_code == 429


def test_images_and_health_are_never_limited(limited: TestClient) -> None:
    for _ in range(4):
        limited.get("/api/assets", params={"limit": 1})
    asset_id = limited.app.state.library.assets[0].id  # type: ignore[attr-defined]
    for _ in range(10):
        assert limited.get("/health").status_code == 200
        assert limited.get(f"/img/assets/{asset_id}.png").status_code == 200
        assert limited.get(f"/img/frames/{asset_id}/0.png").status_code == 200


def test_clients_are_limited_separately(limited_app: FastAPI, clock: FakeClock) -> None:
    with (
        TestClient(limited_app, client=("10.0.0.1", 5000)) as first,
        TestClient(limited_app, client=("10.0.0.2", 5000)) as second,
    ):
        for _ in range(3):
            first.get("/api/assets", params={"limit": 1})
        assert first.get("/api/assets").status_code == 429
        assert second.get("/api/assets", params={"limit": 1}).status_code == 200


async def _noop_app(scope: object, receive: object, send: object) -> None:
    return None


def test_idle_clients_are_pruned() -> None:
    limiter = mw.ApiRateLimitMiddleware(_noop_app, limit=3, period=60, unit="minute")
    limiter._hits = {"old": deque([0.0]), "fresh": deque([100.0]), "empty": deque()}
    limiter._calls = limiter.PRUNE_EVERY - 1
    limiter._prune(now=120.0)
    assert set(limiter._hits) == {"fresh"}


# ---------------------------------------------------------------- settings


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("120/minute", (120, 60, "minute")),
        ("5/seconds", (5, 1, "second")),
        (" 2 / Hour ", (2, 3600, "hour")),
    ],
)
def test_parse_rate_limit(value: str, expected: tuple[int, int, str]) -> None:
    assert parse_rate_limit(value) == expected


@pytest.mark.parametrize("value", ["abc", "0/minute", "10/week", "10"])
def test_bad_rate_limit_fails(value: str) -> None:
    with pytest.raises(ValidationError, match="RATE_LIMIT must look like"):
        Settings(_env_file=None, rate_limit=value)  # type: ignore[call-arg]
