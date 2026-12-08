from typing import Annotated

from fastapi import APIRouter, Depends

from app.config import Settings
from app.data import Library
from app.deps import get_library, get_settings, public_url
from app.errors import ApiError, ErrorResponse
from app.schemas import FrameOut, ProductFrames

router = APIRouter(prefix="/api", tags=["products"])


@router.get(
    "/products/{product_id}/frames",
    response_model=ProductFrames,
    summary="360° frames of an asset",
    description=(
        "`product_id` is an asset id (e.g. `ast_00042`). Returns the asset's 36 frames in angle "
        "order (0°, 10°, …, 350°). Each frame is one PNG; `width`/`height` are its real size. "
        "Frame images are cached for a year."
    ),
    responses={404: {"model": ErrorResponse, "description": "Unknown asset id"}},
)
async def product_frames(
    product_id: str,
    library: Annotated[Library, Depends(get_library)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> ProductFrames:
    frames = library.frames_for(product_id)
    if frames is None:
        raise ApiError(404, "not_found", f"Product {product_id} not found.")
    return ProductFrames(
        product_id=product_id,
        frames=[
            FrameOut(
                index=f.index,
                angle=f.angle,
                url=public_url(settings, f"/img/frames/{product_id}/{f.index}.png"),
                width=f.width,
                height=f.height,
            )
            for f in frames
        ],
    )
