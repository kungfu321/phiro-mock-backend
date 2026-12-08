from pathlib import Path

from fastapi.testclient import TestClient

from app.data import Library
from app.routers.images import IMMUTABLE


def _library(client: TestClient) -> Library:
    return client.app.state.library  # type: ignore[attr-defined]


def test_asset_image(client: TestClient, library_dir: Path) -> None:
    asset = _library(client).assets[0]
    r = client.get(f"/img/assets/{asset.id}.png")
    assert r.status_code == 200
    assert r.headers["content-type"] == "image/png"
    assert r.content == (library_dir / asset.source_file).read_bytes()
    assert r.headers["cache-control"] == IMMUTABLE
    assert r.headers["etag"]


def test_matching_etag_is_304(client: TestClient) -> None:
    url = f"/img/assets/{_library(client).assets[0].id}.png"
    etag = client.get(url).headers["etag"]
    for sent in (etag, f"W/{etag}", f'"other", {etag}'):
        r = client.get(url, headers={"If-None-Match": sent})
        assert r.status_code == 304
        assert r.content == b""
        assert r.headers["etag"] == etag
        assert r.headers["cache-control"] == IMMUTABLE
    assert client.get(url, headers={"If-None-Match": '"other"'}).status_code == 200


def test_unknown_asset_is_404(client: TestClient) -> None:
    r = client.get("/img/assets/ast_99999.png")
    assert r.status_code == 404
    assert r.json() == {"error": {"code": "not_found", "message": "Asset ast_99999 not found."}}
    assert r.headers.get("cache-control") != "no-store"


def test_assets_sharing_a_file_have_their_own_urls(client: TestClient) -> None:
    by_file: dict[str, list[str]] = {}
    for asset in _library(client).assets:
        by_file.setdefault(asset.source_file, []).append(asset.id)
    first, second = next(ids for ids in by_file.values() if len(ids) > 1)[:2]
    a = client.get(f"/img/assets/{first}.png")
    b = client.get(f"/img/assets/{second}.png")
    assert a.status_code == b.status_code == 200
    assert a.content == b.content


def test_cors_on_images(client: TestClient) -> None:
    asset = _library(client).assets[0]
    r = client.get(f"/img/assets/{asset.id}.png", headers={"Origin": "https://x.vercel.app"})
    assert r.headers["access-control-allow-origin"] == "*"
