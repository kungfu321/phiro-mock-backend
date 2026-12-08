from pathlib import Path

from fastapi import FastAPI, Query
from fastapi.testclient import TestClient

from app.config import Settings


def test_health(client: TestClient) -> None:
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "assets_loaded": 500}
    assert r.headers.get("cache-control") != "no-store"


def test_unknown_api_route_uses_error_format_and_no_store(client: TestClient) -> None:
    r = client.get("/api/does-not-exist")
    assert r.status_code == 404
    assert r.json() == {"error": {"code": "not_found", "message": "Not Found"}}
    assert r.headers["cache-control"] == "no-store"


def test_validation_error_uses_error_format(app: FastAPI) -> None:
    @app.get("/api/_probe")
    async def probe(n: int = Query(le=5)) -> dict[str, int]:
        return {"n": n}

    r = TestClient(app).get("/api/_probe", params={"n": 9})
    assert r.status_code == 422
    body = r.json()
    assert body["error"]["code"] == "validation_error"
    assert "query.n" in body["error"]["message"]
    assert r.headers["cache-control"] == "no-store"


def test_cors_headers(client: TestClient) -> None:
    r = client.get("/health", headers={"Origin": "https://example.vercel.app"})
    assert r.headers["access-control-allow-origin"] == "*"
    assert "retry-after" in r.headers["access-control-expose-headers"].lower()


def test_frames_dir_defaults_under_asset_dir() -> None:
    assert Settings(asset_dir=Path("x")).frames_dir == Path("x") / "frames"
    assert Settings(asset_dir=Path("x"), frames_dir=Path("y")).frames_dir == Path("y")
