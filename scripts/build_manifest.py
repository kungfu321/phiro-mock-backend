"""Build manifest.json for the image library.

Lists every PNG at the top level of the library (the gallery images) and the 36 frames of each
product under frames/<product_id>/, with the real width and height read from each PNG header.
The images themselves are not changed.

Usage:
    uv run python scripts/build_manifest.py ./assets
"""

import argparse
import json
import re
import struct
import sys
from pathlib import Path

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
FRAME_COUNT = 36
FRAME_INDEX = re.compile(r"_(\d{2})\.png$", re.IGNORECASE)
MANIFEST_NAME = "manifest.json"


class ManifestError(Exception):
    pass


def png_size(path: Path) -> tuple[int, int]:
    with path.open("rb") as f:
        head = f.read(24)
    if len(head) < 24 or head[:8] != PNG_SIGNATURE or head[12:16] != b"IHDR":
        raise ManifestError(f"Not a valid PNG: {path}")
    width, height = struct.unpack(">II", head[16:24])
    return width, height


def _pngs(folder: Path) -> list[Path]:
    return sorted(
        (p for p in folder.iterdir() if p.is_file() and p.suffix.lower() == ".png"),
        key=lambda p: p.name,
    )


def list_images(library: Path) -> list[dict[str, object]]:
    files = _pngs(library)
    if not files:
        raise ManifestError(f"No PNG files at the top level of {library}")
    images: list[dict[str, object]] = []
    for path in files:
        width, height = png_size(path)
        images.append({"file": path.name, "width": width, "height": height})
    return images


def list_products(frames_dir: Path) -> dict[str, list[dict[str, object]]]:
    if not frames_dir.is_dir():
        return {}
    products: dict[str, list[dict[str, object]]] = {}
    product_dirs = sorted((d for d in frames_dir.iterdir() if d.is_dir()), key=lambda d: d.name)
    for product_dir in product_dirs:
        by_index: dict[int, Path] = {}
        for path in _pngs(product_dir):
            match = FRAME_INDEX.search(path.name)
            if match is None:
                raise ManifestError(f"Frame file name must end in _NN.png: {path}")
            index = int(match.group(1))
            if index in by_index:
                raise ManifestError(f"Two frames with index {index:02d} in {product_dir}")
            by_index[index] = path
        if sorted(by_index) != list(range(FRAME_COUNT)):
            raise ManifestError(
                f"{product_dir} must hold exactly {FRAME_COUNT} frames, _00 to "
                f"_{FRAME_COUNT - 1:02d}; found indexes {sorted(by_index)}"
            )
        frames: list[dict[str, object]] = []
        for index in range(FRAME_COUNT):
            path = by_index[index]
            width, height = png_size(path)
            frames.append(
                {
                    "index": index,
                    "file": f"{product_dir.name}/{path.name}",
                    "width": width,
                    "height": height,
                }
            )
        products[product_dir.name] = frames
    return products


def build_manifest(library: Path, frames_dir: Path | None = None) -> dict[str, object]:
    if not library.is_dir():
        raise ManifestError(f"Image library folder not found: {library}")
    return {
        "images": list_images(library),
        "products": list_products(frames_dir or library / "frames"),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Write manifest.json for the image library.")
    parser.add_argument("library", type=Path, help="image library folder, e.g. ./assets")
    parser.add_argument("--frames-dir", type=Path, default=None, help="default: <library>/frames")
    args = parser.parse_args(argv)
    try:
        manifest = build_manifest(args.library, args.frames_dir)
    except ManifestError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    out = args.library / MANIFEST_NAME
    out.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8", newline="\n")
    images, products = manifest["images"], manifest["products"]
    assert isinstance(images, list) and isinstance(products, dict)
    print(f"Wrote {out}: {len(images)} images, {len(products)} product(s)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
