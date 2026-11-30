"""Image validation, EXIF upright transform and model-size encoding."""
from __future__ import annotations

import base64
import io
from dataclasses import dataclass

from PIL import Image, ImageOps, UnidentifiedImageError

# Guard is applied by us before decode; disable Pillow's warning-level bomb check in favour of an explicit limit.
Image.MAX_IMAGE_PIXELS = None


class ImageRejected(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status = status
        self.detail = detail


@dataclass
class PreparedImage:
    upright: Image.Image  # EXIF-corrected, RGB, original resolution
    model_image: Image.Image  # long side <= limit
    width: int
    height: int
    source_format: str
    exif_orientation: int | None


def prepare(data: bytes, max_bytes: int, max_pixels: int, long_side: int) -> PreparedImage:
    if not data:
        raise ImageRejected(400, "ไฟล์รูปว่างเปล่า")
    if len(data) > max_bytes:
        raise ImageRejected(413, f"รูปใหญ่เกิน {max_bytes // (1024 * 1024)} MiB")
    try:
        img = Image.open(io.BytesIO(data))
        width, height = img.size
        fmt = img.format or "unknown"
    except (UnidentifiedImageError, OSError, ValueError):
        raise ImageRejected(400, "ไฟล์นี้ไม่ใช่รูปที่อ่านได้ (รองรับ JPEG, PNG, WebP)")
    if width * height > max_pixels:
        raise ImageRejected(413, f"รูปมีขนาด {width}×{height} เกิน {max_pixels // 1_000_000} ล้านพิกเซล")
    try:
        orientation = img.getexif().get(0x0112)
    except Exception:  # noqa: BLE001 - malformed EXIF must not break analysis
        orientation = None
    try:
        img.load()
        upright = ImageOps.exif_transpose(img)
        upright = upright.convert("RGB")
    except (OSError, ValueError, SyntaxError):
        raise ImageRejected(400, "ไฟล์รูปเสียหรืออ่านไม่ครบ")
    w, h = upright.size
    model_image = upright
    if max(w, h) > long_side:
        scale = long_side / max(w, h)
        model_image = upright.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)
    return PreparedImage(upright, model_image, w, h, fmt, orientation)


def to_b64_jpeg(img: Image.Image, quality: int = 90) -> str:
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=quality)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def crop_normalized(img: Image.Image, bbox: list[float], pad: float = 0.08, long_side: int = 768) -> Image.Image:
    """Crop with a little context around the box, keeping the box's aspect ratio."""
    w, h = img.size
    x1, y1, x2, y2 = bbox
    bw, bh = (x2 - x1), (y2 - y1)
    left = max(0.0, x1 - bw * pad)
    top = max(0.0, y1 - bh * pad)
    right = min(1.0, x2 + bw * pad)
    bottom = min(1.0, y2 + bh * pad)
    box = (round(left * w), round(top * h), max(round(right * w), round(left * w) + 1),
           max(round(bottom * h), round(top * h) + 1))
    crop = img.crop(box)
    if max(crop.size) > long_side:
        s = long_side / max(crop.size)
        crop = crop.resize((max(1, round(crop.width * s)), max(1, round(crop.height * s))), Image.LANCZOS)
    return crop
