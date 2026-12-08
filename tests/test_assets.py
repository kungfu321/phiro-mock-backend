import base64
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.cursors import encode_cursor, filter_key
from app.data import Library
from app.main import create_app
from tests.library import HAS_REAL_LIBRARY, REAL_LIBRARY

FIELDS = {"id", "name", "project", "status", "created_at", "width", "height", "url"}


def _library(client: TestClient) -> Library:
    return client.app.state.library  # type: ignore[attr-defined]


def _walk(client: TestClient, **params: Any) -> tuple[list[dict[str, Any]], set[int]]:
    items: list[dict[str, Any]] = []
    totals: set[int] = set()
    cursor = None
    for _ in range(20_000):
        query = {**params, "cursor": cursor} if cursor else params
        r = client.get("/api/assets", params=query)
        assert r.status_code == 200, r.text
        body = r.json()
        items += body["items"]
        totals.add(body["total"])
        cursor = body["next_cursor"]
        if cursor is None:
            return items, totals
    raise AssertionError("walk did not end")


def test_default_page(client: TestClient) -> None:
    r = client.get("/api/assets")
    assert r.status_code == 200
    assert r.headers["cache-control"] == "no-store"
    body = r.json()
    assert body["total"] == 500
    assert isinstance(body["next_cursor"], str)
    assets = _library(client).assets
    assert [i["id"] for i in body["items"]] == [a.id for a in assets[:50]]
    first, asset = body["items"][0], assets[0]
    assert set(first) == FIELDS
    assert first == {
        "id": asset.id,
        "name": asset.name,
        "project": asset.project,
        "status": asset.status,
        "created_at": asset.created_at.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "width": asset.width,
        "height": asset.height,
        "url": f"/img/assets/{asset.id}.png",
    }


def test_walk_all_no_duplicates_no_gaps(client: TestClient) -> None:
    items, totals = _walk(client, limit=37)
    ids = [i["id"] for i in items]
    assert ids == [a.id for a in _library(client).assets]
    assert len(set(ids)) == 500
    assert totals == {500}


def test_walk_with_filters_total_matches(client: TestClient) -> None:
    assets = _library(client).assets
    project = assets[0].project
    expected = [a.id for a in assets if a.project == project and a.status == "approved"]
    assert expected
    items, totals = _walk(client, limit=7, project=project, status="approved")
    assert [i["id"] for i in items] == expected
    assert totals == {len(expected)}


def test_combined_filters_and_case_insensitive_q(client: TestClient) -> None:
    assets = _library(client).assets
    sample = next(a for a in assets if a.status == "draft" and "alpha" in a.name.lower())
    project = sample.project
    expected = [
        a.id
        for a in assets
        if a.project == project and a.status == "draft" and "alpha" in a.name.lower()
    ]
    assert len(expected) < len([a for a in assets if a.project == project])  # filters narrow
    params = {"project": project, "status": "draft", "limit": 200}
    upper = client.get("/api/assets", params={**params, "q": "ALPHA"}).json()
    lower = client.get("/api/assets", params={**params, "q": "alpha"}).json()
    assert [i["id"] for i in upper["items"]] == expected
    assert upper["total"] == len(expected)
    assert upper == lower


def test_q_matches_anywhere_in_name(client: TestClient) -> None:
    expected = [a.id for a in _library(client).assets if "two" in a.name.lower()]
    assert expected
    body = client.get("/api/assets", params={"q": "two", "limit": 200}).json()
    assert [i["id"] for i in body["items"]] == expected


def test_empty_filters_mean_no_filter(client: TestClient) -> None:
    empty = client.get("/api/assets", params={"project": "", "status": "", "q": "  "})
    assert empty.status_code == 200
    plain = client.get("/api/assets")
    assert empty.json()["items"] == plain.json()["items"]
    assert empty.json()["total"] == 500


def test_unknown_project_is_an_empty_page(client: TestClient) -> None:
    body = client.get("/api/assets", params={"project": "Nowhere"}).json()
    assert body == {"items": [], "next_cursor": None, "total": 0}


def test_limit_can_change_between_pages(client: TestClient) -> None:
    first = client.get("/api/assets", params={"limit": 10}).json()
    second = client.get("/api/assets", params={"limit": 200, "cursor": first["next_cursor"]})
    ids = [a.id for a in _library(client).assets]
    assert [i["id"] for i in second.json()["items"]] == ids[10:210]


@pytest.mark.parametrize(
    "params",
    [{"status": "done"}, {"limit": 0}, {"limit": 201}, {"limit": "abc"}, {"q": "x" * 101}],
)
def test_bad_parameters_are_422(client: TestClient, params: dict[str, Any]) -> None:
    r = client.get("/api/assets", params=params)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "validation_error"
    assert r.headers["cache-control"] == "no-store"


def _b64(raw: str) -> str:
    return base64.urlsafe_b64encode(raw.encode()).rstrip(b"=").decode()


@pytest.mark.parametrize(
    "cursor",
    ["!!!", "abc", "a" * 201, _b64("x.y"), _b64("-5.key"), _b64("12")],
)
def test_malformed_cursor_is_422(client: TestClient, cursor: str) -> None:
    r = client.get("/api/assets", params={"cursor": cursor})
    assert r.status_code == 422
    assert r.json()["error"] == {"code": "invalid_cursor", "message": "Malformed cursor."}


@pytest.mark.parametrize("offset", [0, 500, 10_000])
def test_out_of_range_cursor_is_422(client: TestClient, offset: int) -> None:
    cursor = encode_cursor(offset, filter_key(None, None, None))
    r = client.get("/api/assets", params={"cursor": cursor})
    assert r.status_code == 422
    assert r.json()["error"] == {"code": "invalid_cursor", "message": "Cursor is out of range."}


def test_cursor_from_other_filters_is_422(client: TestClient) -> None:
    cursor = client.get("/api/assets").json()["next_cursor"]
    r = client.get("/api/assets", params={"cursor": cursor, "status": "approved"})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_cursor"
    assert "different filters" in r.json()["error"]["message"]


def test_public_base_url_makes_urls_absolute(settings: Settings) -> None:
    app = create_app(settings.model_copy(update={"public_base_url": "https://api.example.com/"}))
    with TestClient(app) as client:
        item = client.get("/api/assets", params={"limit": 1}).json()["items"][0]
    assert item["url"] == f"https://api.example.com/img/assets/{item['id']}.png"


@pytest.mark.skipif(not HAS_REAL_LIBRARY, reason="real image library not extracted")
def test_walk_real_library() -> None:
    settings = Settings(_env_file=None, asset_dir=REAL_LIBRARY)  # type: ignore[call-arg]
    with TestClient(create_app(settings)) as client:
        items, totals = _walk(client, limit=200)
    ids = [i["id"] for i in items]
    assert len(ids) == 10_000
    assert len(set(ids)) == 10_000
    assert totals == {10_000}
