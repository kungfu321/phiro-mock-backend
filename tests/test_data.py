import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.data import PROJECTS, STATUSES, LibraryError, load_library
from app.main import create_app
from tests.library import FAKE_IMAGES, FRAME_SIZE, HAS_REAL_LIBRARY, REAL_LIBRARY


def _settings(asset_dir: Path, **overrides: object) -> Settings:
    return Settings(_env_file=None, asset_dir=asset_dir, **overrides)  # type: ignore[call-arg]


def test_generation_is_deterministic(settings: Settings) -> None:
    first = load_library(settings).assets
    second = load_library(settings).assets
    assert first == second
    assert load_library(settings.model_copy(update={"seed": 7})).assets != first


def test_ids_and_count(settings: Settings) -> None:
    library = load_library(settings)
    assert len(library.assets) == 500
    assert sorted(a.id for a in library.assets) == [f"ast_{n:05d}" for n in range(500)]
    assert library.assets_by_id["ast_00042"].id == "ast_00042"


def test_sizes_come_from_manifest(settings: Settings) -> None:
    assets = load_library(settings).assets
    for asset in assets:
        assert (asset.width, asset.height) == FAKE_IMAGES[asset.source_file]
    assert {a.source_file for a in assets} == set(FAKE_IMAGES)


def test_default_order_is_newest_first_then_id(settings: Settings) -> None:
    assets = load_library(settings).assets
    assert list(assets) == sorted(assets, key=lambda a: (-a.created_at.timestamp(), a.id))


def test_field_values(settings: Settings) -> None:
    assets = load_library(settings).assets
    projects = {a.project for a in assets}
    assert 8 <= len(projects) <= 12
    assert projects <= set(PROJECTS)
    assert {a.status for a in assets} == set(STATUSES)
    assert all(a.created_at.tzinfo is not None and a.created_at.second == 0 for a in assets)
    assert {a.name.rsplit(" ", 2)[0] for a in assets} == {"Alpha", "Beta", "Beta Two", "Gamma"}


def test_products_have_36_frames_in_angle_order(settings: Settings) -> None:
    frames = load_library(settings).products["1"]
    assert [f.index for f in frames] == list(range(36))
    assert [f.angle for f in frames] == list(range(0, 360, 10))
    assert all((f.width, f.height) == FRAME_SIZE for f in frames)


def test_missing_library_dir_fails(tmp_path: Path) -> None:
    with pytest.raises(LibraryError, match="Image library not found"):
        load_library(_settings(tmp_path / "nope"))


def test_missing_manifest_fails(library_dir: Path, settings: Settings) -> None:
    (library_dir / "manifest.json").unlink()
    with pytest.raises(LibraryError, match="build_manifest.py"):
        load_library(settings)


def test_invalid_manifest_fails(library_dir: Path, settings: Settings) -> None:
    (library_dir / "manifest.json").write_text("{}", encoding="utf-8")
    with pytest.raises(LibraryError, match="is invalid"):
        load_library(settings)


def test_manifest_without_frames_fails(library_dir: Path, settings: Settings) -> None:
    manifest_path = library_dir / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    manifest["products"] = {}
    manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
    with pytest.raises(LibraryError, match="No 360° frames"):
        load_library(settings)


def test_every_asset_gets_the_frame_set(settings: Settings) -> None:
    library = load_library(settings)
    for asset in library.assets[:20]:
        assert library.frames_for(asset.id) is library.products["1"]
    assert library.frames_for("ast_99999") is None
    assert library.frames_for("1") is None


def test_missing_image_file_fails(library_dir: Path, settings: Settings) -> None:
    (library_dir / "gamma_v0002.png").unlink()
    with pytest.raises(LibraryError, match="missing, e.g. gamma_v0002.png"):
        load_library(settings)


def test_missing_frame_file_fails(library_dir: Path, settings: Settings) -> None:
    (library_dir / "frames" / "1" / "item_05.png").unlink()
    with pytest.raises(LibraryError, match="missing"):
        load_library(settings)


def test_app_does_not_start_without_library(tmp_path: Path) -> None:
    app = create_app(_settings(tmp_path / "nope"))
    with pytest.raises(LibraryError), TestClient(app):
        pass


@pytest.mark.skipif(not HAS_REAL_LIBRARY, reason="real image library not extracted")
def test_real_library() -> None:
    library = load_library(_settings(REAL_LIBRARY))
    assert len(library.assets) == 10_000
    assert {(a.width, a.height) for a in library.assets} == {(200, 200)}
    frames = library.products["1"]
    assert len(frames) == 36
    assert {(f.width, f.height) for f in frames} == {(1920, 1920)}
