"""Image library + generated assets, kept in memory.

At startup the manifest (written by scripts/build_manifest.py) is read, then SEED drives the
generation of ASSET_COUNT assets. Same SEED + same manifest = same data in the same order.
"""

import random
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path

from pydantic import BaseModel, Field, ValidationError

from app.config import Settings

MANIFEST_NAME = "manifest.json"
FRAME_COUNT = 36
FRAME_STEP_DEGREES = 10

PROJECTS = (
    "Sunrise Tower",
    "Harbour View",
    "Nordic Loft",
    "Maple Residences",
    "Copper Hill",
    "Fjord House",
    "Linden Park",
    "Atelier North",
    "Riverside Studios",
    "Granite Court",
)
STATUSES = ("draft", "review", "approved", "archived")
STATUS_WEIGHTS = (20, 25, 45, 10)
SUBJECTS = ("poster", "study", "composition", "print", "canvas", "sketch")
CREATED_FROM = datetime(2024, 12, 1, tzinfo=UTC)
CREATED_SPAN_MINUTES = 2 * 365 * 24 * 60


class LibraryError(RuntimeError):
    """The image library is missing or broken: the app must not start."""


class ManifestImage(BaseModel):
    file: str = Field(min_length=1)
    width: int = Field(gt=0)
    height: int = Field(gt=0)


class ManifestFrame(ManifestImage):
    index: int = Field(ge=0, lt=FRAME_COUNT)


class Manifest(BaseModel):
    images: list[ManifestImage] = Field(min_length=1)
    products: dict[str, list[ManifestFrame]] = Field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class Asset:
    id: str
    name: str
    project: str
    status: str
    created_at: datetime
    width: int
    height: int
    source_file: str  # relative to ASSET_DIR; never exposed in the API


@dataclass(frozen=True, slots=True)
class Frame:
    index: int
    angle: int
    width: int
    height: int
    source_file: str  # relative to FRAMES_DIR; never exposed in the API


@dataclass(frozen=True, slots=True)
class Library:
    assets: tuple[Asset, ...]  # default order: created_at descending, then id
    assets_by_id: dict[str, Asset]
    products: dict[str, tuple[Frame, ...]]  # frame sets, keyed by folder name under FRAMES_DIR
    asset_dir: Path
    frames_dir: Path

    def frames_for(self, asset_id: str) -> tuple[Frame, ...] | None:
        """The 360° frames shown for an asset. Today every asset uses the same frame set.

        With several frame sets, an asset gets set number (asset number % set count).
        """
        if asset_id not in self.assets_by_id:
            return None
        product_ids = sorted(self.products)
        return self.products[product_ids[int(asset_id.removeprefix("ast_")) % len(product_ids)]]


def load_manifest(asset_dir: Path, frames_dir: Path) -> Manifest:
    if not asset_dir.is_dir():
        raise LibraryError(
            f"Image library not found at {asset_dir}. Download the image library ZIP and "
            "extract it there, or set ASSET_DIR."
        )
    path = asset_dir / MANIFEST_NAME
    if not path.is_file():
        raise LibraryError(
            f"{path} not found. Build it with: uv run python scripts/build_manifest.py {asset_dir}"
        )
    try:
        manifest = Manifest.model_validate_json(path.read_bytes())
    except ValidationError as exc:
        raise LibraryError(f"{path} is invalid: {exc}") from exc
    if not manifest.products:
        raise LibraryError(
            f"No 360° frames found under {frames_dir} (manifest {path}). Every asset needs them."
        )

    missing = [img.file for img in manifest.images if not (asset_dir / img.file).is_file()]
    for product_id, frames in manifest.products.items():
        if sorted(f.index for f in frames) != list(range(FRAME_COUNT)):
            raise LibraryError(
                f"Product {product_id} in {path} must list exactly {FRAME_COUNT} frames"
            )
        missing += [f.file for f in frames if not (frames_dir / f.file).is_file()]
    if missing:
        raise LibraryError(
            f"{len(missing)} file(s) listed in {path} are missing, e.g. {missing[0]}. "
            "Re-extract the image library or rebuild the manifest."
        )
    return manifest


def _style(file_name: str) -> str:
    """'bauhaus_v0001.png' -> 'Bauhaus'."""
    stem = Path(file_name).stem.rsplit("_", 1)[0]
    return stem.replace("_", " ").replace("-", " ").strip().title() or "Untitled"


def generate_assets(images: list[ManifestImage], count: int, seed: int) -> tuple[Asset, ...]:
    rng = random.Random(seed)
    assets: list[Asset] = []
    for n in range(count):
        image = images[rng.randrange(len(images))]
        assets.append(
            Asset(
                id=f"ast_{n:05d}",
                name=f"{_style(image.file)} {rng.choice(SUBJECTS)} {n:04d}",
                project=rng.choice(PROJECTS),
                status=rng.choices(STATUSES, weights=STATUS_WEIGHTS)[0],
                created_at=CREATED_FROM + timedelta(minutes=rng.randrange(CREATED_SPAN_MINUTES)),
                width=image.width,
                height=image.height,
                source_file=image.file,
            )
        )
    # Generated in id order; a stable sort on created_at (newest first) keeps ties in id order.
    assets.sort(key=lambda a: a.created_at, reverse=True)
    return tuple(assets)


def filter_assets(
    assets: tuple[Asset, ...], project: str | None, status: str | None, q: str | None
) -> list[Asset]:
    """q must already be normalized (stripped, casefolded). Keeps the default order."""
    return [
        a
        for a in assets
        if (project is None or a.project == project)
        and (status is None or a.status == status)
        and (q is None or q in a.name.casefold())
    ]


def load_library(settings: Settings) -> Library:
    asset_dir = settings.asset_dir
    frames_dir = settings.frames_dir or asset_dir / "frames"
    manifest = load_manifest(asset_dir, frames_dir)
    assets = generate_assets(manifest.images, settings.asset_count, settings.seed)
    products = {
        product_id: tuple(
            Frame(f.index, f.index * FRAME_STEP_DEGREES, f.width, f.height, f.file)
            for f in sorted(frames, key=lambda f: f.index)
        )
        for product_id, frames in manifest.products.items()
    }
    return Library(
        assets=assets,
        assets_by_id={a.id: a for a in assets},
        products=products,
        asset_dir=asset_dir,
        frames_dir=frames_dir,
    )
