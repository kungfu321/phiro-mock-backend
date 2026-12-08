from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.data import Library
from app.main import create_app
from app.routers.images import IMMUTABLE
from tests.library import FRAME_SIZE, HAS_REAL_LIBRARY, REAL_LIBRARY

FIELDS = {"index", "angle", "url", "width", "height"}


def _library(client: TestClient) -> Library:
    return client.app.state.library  # type: ignore[attr-defined]


def test_frames_for_any_asset(client: TestClient) -> None:
    for asset in _library(client).assets[:2]:
        r = client.get(f"/api/products/{asset.id}/frames")
        assert r.status_code == 200
        assert r.headers["cache-control"] == "no-store"
        body = r.json()
        assert set(body) == {"product_id", "frames"}
        assert body["product_id"] == asset.id
        frames = body["frames"]
        assert len(frames) == 36
        assert all(set(f) == FIELDS for f in frames)
        assert [f["index"] for f in frames] == list(range(36))
        assert [f["angle"] for f in frames] == list(range(0, 360, 10))
        assert [f["url"] for f in frames] == [f"/img/frames/{asset.id}/{i}.png" for i in range(36)]
        assert all((f["width"], f["height"]) == FRAME_SIZE for f in frames)


@pytest.mark.parametrize("product_id", ["ast_99999", "1", "nope"])
def test_unknown_product_is_404(client: TestClient, product_id: str) -> None:
    r = client.get(f"/api/products/{product_id}/frames")
    assert r.status_code == 404
    assert r.json() == {
        "error": {"code": "not_found", "message": f"Product {product_id} not found."}
    }
    assert r.headers["cache-control"] == "no-store"


def test_public_base_url_makes_frame_urls_absolute(settings: Settings) -> None:
    app = create_app(settings.model_copy(update={"public_base_url": "https://api.example.com"}))
    with TestClient(app) as client:
        asset_id = _library(client).assets[0].id
        frame = client.get(f"/api/products/{asset_id}/frames").json()["frames"][3]
    assert frame["url"] == f"https://api.example.com/img/frames/{asset_id}/3.png"


def test_every_frame_url_loads(client: TestClient, library_dir: Path) -> None:
    library = _library(client)
    asset_id = library.assets[0].id
    frames = client.get(f"/api/products/{asset_id}/frames").json()["frames"]
    sources = library.frames_for(asset_id)
    assert sources is not None
    for frame, source in zip(frames, sources, strict=True):
        r = client.get(frame["url"])
        assert r.status_code == 200
        assert r.headers["content-type"] == "image/png"
        assert r.headers["cache-control"] == IMMUTABLE
        assert r.headers["etag"]
        assert r.content == (library_dir / "frames" / source.source_file).read_bytes()


def test_each_asset_has_its_own_frame_urls(client: TestClient) -> None:
    first, second = (a.id for a in _library(client).assets[:2])
    a = client.get(f"/img/frames/{first}/0.png")
    b = client.get(f"/img/frames/{second}/0.png")
    assert a.status_code == b.status_code == 200
    assert a.content == b.content


def test_frame_etag_304(client: TestClient) -> None:
    url = f"/img/frames/{_library(client).assets[0].id}/7.png"
    etag = client.get(url).headers["etag"]
    r = client.get(url, headers={"If-None-Match": etag})
    assert r.status_code == 304
    assert r.headers["cache-control"] == IMMUTABLE


@pytest.mark.parametrize("index", ["36", "05", "-1", "abc"])
def test_bad_frame_index_is_404(client: TestClient, index: str) -> None:
    asset_id = _library(client).assets[0].id
    r = client.get(f"/img/frames/{asset_id}/{index}.png")
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "not_found"


def test_frame_of_unknown_asset_is_404(client: TestClient) -> None:
    r = client.get("/img/frames/ast_99999/0.png")
    assert r.status_code == 404
    assert r.json() == {"error": {"code": "not_found", "message": "Frame ast_99999/0 not found."}}


@pytest.mark.skipif(not HAS_REAL_LIBRARY, reason="real image library not extracted")
def test_real_library_frames() -> None:
    settings = Settings(_env_file=None, asset_dir=REAL_LIBRARY)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        frames = client.get("/api/products/ast_04321/frames").json()["frames"]
    assert len(frames) == 36
    assert {(f["width"], f["height"]) for f in frames} == {(1920, 1920)}
