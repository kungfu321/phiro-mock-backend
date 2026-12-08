import json
from pathlib import Path

import pytest

from scripts.build_manifest import MANIFEST_NAME, ManifestError, build_manifest, main
from tests.library import FAKE_IMAGES, FRAME_SIZE, make_library, write_png


@pytest.fixture
def lib(tmp_path: Path) -> Path:
    return make_library(tmp_path / "lib")


def test_lists_images_sorted_with_real_sizes(lib: Path) -> None:
    images = build_manifest(lib)["images"]
    assert images == [
        {"file": name, "width": w, "height": h} for name, (w, h) in sorted(FAKE_IMAGES.items())
    ]


def test_lists_frames_per_product(lib: Path) -> None:
    products = build_manifest(lib)["products"]
    assert isinstance(products, dict) and list(products) == ["1"]
    assert products["1"] == [
        {"index": i, "file": f"1/item_{i:02d}.png", "width": FRAME_SIZE[0], "height": FRAME_SIZE[1]}
        for i in range(36)
    ]


def test_wrong_frame_count_fails(lib: Path) -> None:
    (lib / "frames" / "1" / "item_35.png").unlink()
    with pytest.raises(ManifestError, match="exactly 36 frames"):
        build_manifest(lib)


def test_duplicate_frame_index_fails(lib: Path) -> None:
    write_png(lib / "frames" / "1" / "other_05.png", 8, 8)
    with pytest.raises(ManifestError, match="Two frames with index 05"):
        build_manifest(lib)


def test_bad_frame_name_fails(lib: Path) -> None:
    write_png(lib / "frames" / "1" / "nope.png", 8, 8)
    with pytest.raises(ManifestError, match="must end in _NN.png"):
        build_manifest(lib)


def test_not_a_png_fails(lib: Path) -> None:
    (lib / "fake.png").write_bytes(b"hello")
    with pytest.raises(ManifestError, match="Not a valid PNG"):
        build_manifest(lib)


def test_no_images_fails(tmp_path: Path) -> None:
    with pytest.raises(ManifestError, match="No PNG files"):
        build_manifest(tmp_path)


def test_main_writes_manifest(lib: Path) -> None:
    (lib / MANIFEST_NAME).unlink()
    assert main([str(lib)]) == 0
    written = json.loads((lib / MANIFEST_NAME).read_text(encoding="utf-8"))
    assert written == build_manifest(lib)


def test_main_reports_error(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert main([str(tmp_path / "nope")]) == 1
    assert "error: Image library folder not found" in capsys.readouterr().err
