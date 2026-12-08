"""A tiny fake image library for tests: real (small) PNGs, 36 frames, and its manifest."""

import json
import struct
import zlib
from pathlib import Path

from scripts.build_manifest import MANIFEST_NAME, build_manifest

# file name -> (width, height); mixed sizes so the manifest mapping is really tested.
FAKE_IMAGES: dict[str, tuple[int, int]] = {
    "alpha_v0001.png": (20, 10),
    "alpha_v0002.png": (10, 20),
    "beta_v0001.png": (16, 16),
    "beta-two_v0001.png": (12, 9),
    "gamma_v0001.png": (30, 20),
    "gamma_v0002.png": (8, 8),
}
FRAME_SIZE = (8, 8)

REAL_LIBRARY = Path(__file__).resolve().parents[1] / "assets"
HAS_REAL_LIBRARY = (REAL_LIBRARY / MANIFEST_NAME).is_file()


def write_png(path: Path, width: int, height: int) -> None:
    """Write a valid 8-bit grayscale PNG."""

    def chunk(kind: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(kind + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", crc)

    rows = b"".join(b"\x00" + b"\x80" * width for _ in range(height))
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 0, 0, 0, 0)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(rows))
        + chunk(b"IEND", b"")
    )


def make_library(root: Path) -> Path:
    for name, (width, height) in FAKE_IMAGES.items():
        write_png(root / name, width, height)
    for index in range(36):
        write_png(root / "frames" / "1" / f"item_{index:02d}.png", *FRAME_SIZE)
    (root / MANIFEST_NAME).write_text(json.dumps(build_manifest(root)), encoding="utf-8")
    return root
