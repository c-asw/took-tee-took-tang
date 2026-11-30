"""Vision pipeline: one primary detection pass plus bounded, evidence-triggered checks."""
from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from config import Settings
from imaging import PreparedImage, crop_normalized, to_b64_jpeg
from ollama_client import InvalidModelJSON, ModelError, OllamaClient
from registry import MODEL_WASTE_CODES, SCENE_CODES

log = logging.getLogger("api.vision")

BATTERY_CODES = {"battery_unknown", "battery_alkaline", "battery_rechargeable", "battery_lithium"}
TABLEWARE = {"plate", "bowl", "cup", "utensil"}
MAX_ITEMS = 12
MAX_SCENE = 4

_BOX = {"type": "array", "minItems": 4, "maxItems": 4, "items": {"type": "integer", "minimum": 0, "maximum": 1000}}

DETECT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "required": ["items", "scene_objects"],
    "properties": {
        "items": {
            "type": "array",
            "maxItems": MAX_ITEMS,
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["waste_type_code", "bbox"],
                "properties": {"waste_type_code": {"type": "string", "enum": list(MODEL_WASTE_CODES)}, "bbox": _BOX},
            },
        },
        "scene_objects": {
            "type": "array",
            "maxItems": MAX_SCENE,
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["object_code", "bbox"],
                "properties": {"object_code": {"type": "string", "enum": list(SCENE_CODES)}, "bbox": _BOX},
            },
        },
    },
}
PLATE_SCHEMA = {
    "type": "object", "additionalProperties": False, "required": ["visible", "food_boxes"],
    "properties": {"visible": {"type": "string", "enum": ["edible_remains", "empty_dishes"]},
                   "food_boxes": {"type": "array", "maxItems": 6, "items": _BOX}},
}
PEEL_SCHEMA = {
    "type": "object", "additionalProperties": False, "required": ["waste_type_code"],
    "properties": {"waste_type_code": {"type": "string", "enum": ["fruit_peel", "food_waste"]}},
}
BATTERY_CROP_SCHEMA = {
    "type": "object", "additionalProperties": False, "required": ["object"],
    "properties": {"object": {"type": "string", "enum": ["battery_cell_or_pack", "tableware", "food", "other"]}},
}

DETECT_USER = (
    "Analyse this upright photograph. List every distinct visible discarded item in `items` and up to 4 "
    "context objects in `scene_objects`. Boxes are integer [left,top,right,bottom] on the 0..1000 grid. "
    "A syringe (graduated barrel with plunger), hypodermic needle, lancet or pen needle, capped or not, used or "
    "unused, is medical_sharps: one item per syringe, never plastic_bottle or a battery. JSON only."
)
PLATE_USER = (
    "Second view: inspect every plate and bowl in the actual pixels. Return visible=edible_remains or empty_dishes. "
    "In food_boxes give a tight integer 0..1000 box around each separate cluster of leftover food. A box must cover "
    "food pixels only, never the rim or empty part of a plate, cutlery or the table. Empty list for empty dishes. JSON only."
)


def food_union(reply: dict[str, Any]) -> list[float] | None:
    """Edible remains on one plate become one box: the union of the valid food clusters."""
    if reply.get("visible") != "edible_remains":
        return None
    boxes = [b for b in (normalize_box(r) for r in reply.get("food_boxes") or []) if b]
    if not boxes:
        return None
    return [min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes)]
PEEL_USER = (
    "Second view of one cropped item that was predicted as food_waste. Decide whether it is a recognisable detached "
    "fruit skin (fruit_peel) or prepared food / other scraps (food_waste). JSON only."
)
BATTERY_CROP_USER = (
    "Second view of one cropped region that was predicted as a battery while tableware is in the scene. Look at the "
    "actual pixels: is it a battery cell or battery pack, tableware (plate, bowl, cup, utensil), food, or other? JSON only."
)


@dataclass
class VisionResult:
    items: list[dict[str, Any]]
    scene_objects: list[dict[str, Any]]
    checks: list[str] = field(default_factory=list)
    timings_ms: dict[str, int] = field(default_factory=dict)


def load_prompts(prompt_dir: Path) -> tuple[str, str]:
    system = (prompt_dir / "vision-system.txt").read_text(encoding="utf-8").strip()
    checks = (prompt_dir / "vision-checks.txt").read_text(encoding="utf-8").strip()
    return system, checks


def normalize_box(raw: Any) -> list[float] | None:
    """Validate an integer 0..1000 box and divide by 1000 exactly once."""
    if not isinstance(raw, (list, tuple)) or len(raw) != 4:
        return None
    try:
        vals = [int(round(float(v))) for v in raw]
    except (TypeError, ValueError):
        return None
    vals = [min(1000, max(0, v)) for v in vals]
    x1, x2 = sorted((vals[0], vals[2]))
    y1, y2 = sorted((vals[1], vals[3]))
    if x2 - x1 < 2 or y2 - y1 < 2:
        return None
    return [x1 / 1000, y1 / 1000, x2 / 1000, y2 / 1000]


def iou(a: list[float], b: list[float]) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union if union > 0 else 0.0


def overlaps(a: list[float], b: list[float]) -> bool:
    cx, cy = (a[0] + a[2]) / 2, (a[1] + a[3]) / 2
    return (b[0] <= cx <= b[2] and b[1] <= cy <= b[3]) or iou(a, b) > 0.2


def parse_detection(raw: dict[str, Any]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    if not isinstance(raw.get("items"), list) or not isinstance(raw.get("scene_objects"), list):
        raise InvalidModelJSON("missing items/scene_objects arrays")
    items: list[dict[str, Any]] = []
    for rec in raw["items"]:
        if not isinstance(rec, dict):
            continue
        code = rec.get("waste_type_code")
        box = normalize_box(rec.get("bbox"))
        if code not in MODEL_WASTE_CODES or box is None:
            continue
        if any(i["waste_type_code"] == code and iou(i["bbox"], box) > 0.85 for i in items):
            continue
        items.append({"waste_type_code": code, "bbox": box})
        if len(items) >= MAX_ITEMS:
            break
    scene: list[dict[str, Any]] = []
    for rec in raw["scene_objects"]:
        if not isinstance(rec, dict) or rec.get("object_code") not in SCENE_CODES:
            continue
        scene.append({"object_code": rec["object_code"], "bbox": normalize_box(rec.get("bbox"))})
        if len(scene) >= MAX_SCENE:
            break
    return items, scene


class VisionPipeline:
    def __init__(self, settings: Settings, client: OllamaClient):
        self.settings = settings
        self.client = client
        self.system_prompt, self.checks_prompt = load_prompts(settings.prompt_dir)

    def _timeout(self, deadline: float) -> float:
        return max(1.0, min(self.settings.model_call_timeout_s, deadline - time.monotonic()))

    async def _call(self, system: str, user: str, image_b64: str, schema: dict[str, Any], deadline: float,
                    num_predict: int | None = None) -> dict[str, Any]:
        return await self.client.chat_json(
            system, user, [image_b64], schema, timeout=self._timeout(deadline),
            num_predict=num_predict or self.settings.num_predict, num_ctx=self.settings.num_ctx,
        )

    async def analyse(self, image: PreparedImage) -> VisionResult:
        t0 = time.monotonic()
        deadline = t0 + self.settings.analysis_deadline_s
        full_b64 = to_b64_jpeg(image.model_image)
        timings: dict[str, int] = {}

        items: list[dict[str, Any]] | None = None
        scene: list[dict[str, Any]] = []
        last_error = ""
        for attempt in range(1, max(1, self.settings.json_attempts) + 1):
            if time.monotonic() >= deadline:
                break
            ts = time.monotonic()
            try:
                raw = await self._call(self.system_prompt, DETECT_USER, full_b64, DETECT_SCHEMA, deadline)
                items, scene = parse_detection(raw)
                timings[f"detect_{attempt}"] = int((time.monotonic() - ts) * 1000)
                break
            except InvalidModelJSON as exc:
                timings[f"detect_{attempt}"] = int((time.monotonic() - ts) * 1000)
                last_error = str(exc)
                log.warning("detection JSON invalid (attempt %s): %s", attempt, exc)
        if items is None:
            raise ModelError("model_invalid_output", "โมเดลตอบกลับในรูปแบบที่อ่านไม่ได้ ลองใหม่อีกครั้ง"
                             if last_error else "หมดเวลาวิเคราะห์ ลองใหม่อีกครั้ง")

        checks: list[str] = []
        for item in items:
            item["model_waste_type_code"] = item["waste_type_code"]

        # Plates can be misread as loose cells: re-inspect battery crops that sit on tableware.
        tableware = [s["bbox"] for s in scene if s["object_code"] in TABLEWARE and s["bbox"]]
        kept: list[dict[str, Any]] = []
        for item in items:
            if (item["waste_type_code"] in BATTERY_CODES and tableware
                    and any(overlaps(item["bbox"], t) for t in tableware)
                    and deadline - time.monotonic() > 8):
                ts = time.monotonic()
                crop_b64 = to_b64_jpeg(crop_normalized(image.upright, item["bbox"]))
                try:
                    verdict = (await self._call(self.checks_prompt, BATTERY_CROP_USER, crop_b64,
                                                BATTERY_CROP_SCHEMA, deadline, 64)).get("object")
                except InvalidModelJSON:
                    verdict = None
                timings.setdefault("battery_crop", 0)
                timings["battery_crop"] += int((time.monotonic() - ts) * 1000)
                checks.append(f"battery_crop:{verdict}")
                if verdict == "tableware" or verdict == "other":
                    continue
                if verdict == "food":
                    item["waste_type_code"] = "food_waste"
            kept.append(item)
        items = kept

        # A food box that is really the whole plate: ask once for a tight box around the edible remains.
        plates = [s["bbox"] for s in scene if s["object_code"] in {"plate", "bowl"} and s["bbox"]]
        loose_food = [i for i in items if i["waste_type_code"] == "food_waste"
                      and any(iou(i["bbox"], p) > 0.7 for p in plates)]
        if len(loose_food) == 1 and deadline - time.monotonic() > 8:
            ts = time.monotonic()
            try:
                plate = await self._call(self.checks_prompt, PLATE_USER, full_b64, PLATE_SCHEMA, deadline, 200)
                box = food_union(plate)
                checks.append(f"food_box:{plate.get('visible')}")
                target = loose_food[0]
                area = (target["bbox"][2] - target["bbox"][0]) * (target["bbox"][3] - target["bbox"][1])
                if (box and overlaps(box, target["bbox"])
                        and (box[2] - box[0]) * (box[3] - box[1]) < 0.85 * area):
                    target["bbox"] = box
            except InvalidModelJSON:
                checks.append("food_box:invalid")
            timings["food_box_check"] = int((time.monotonic() - ts) * 1000)

        # Empty waste list with tableware: decide edible remains vs empty dishes on the full image.
        if not items and any(s["object_code"] in {"plate", "bowl", "utensil"} for s in scene) \
                and deadline - time.monotonic() > 8:
            ts = time.monotonic()
            try:
                plate = await self._call(self.checks_prompt, PLATE_USER, full_b64, PLATE_SCHEMA, deadline, 200)
                box = food_union(plate)
                checks.append(f"plate:{plate.get('visible')}")
                if box:
                    items.append({"waste_type_code": "food_waste", "bbox": box, "model_waste_type_code": "food_waste"})
            except InvalidModelJSON:
                checks.append("plate:invalid")
            timings["plate_check"] = int((time.monotonic() - ts) * 1000)

        # Single food_waste and no context: fruit skin vs prepared food on the crop.
        if (len(items) == 1 and items[0]["waste_type_code"] == "food_waste" and not scene
                and deadline - time.monotonic() > 8):
            ts = time.monotonic()
            crop_b64 = to_b64_jpeg(crop_normalized(image.upright, items[0]["bbox"]))
            try:
                peel = await self._call(self.checks_prompt, PEEL_USER, crop_b64, PEEL_SCHEMA, deadline, 32)
                code = peel.get("waste_type_code")
                checks.append(f"peel:{code}")
                if code in {"fruit_peel", "food_waste"}:
                    items[0]["waste_type_code"] = code
                    items[0]["model_waste_type_code"] = code
            except InvalidModelJSON:
                checks.append("peel:invalid")
            timings["peel_check"] = int((time.monotonic() - ts) * 1000)

        items.sort(key=lambda i: (round(i["bbox"][1], 2), i["bbox"][0]))
        timings["total"] = int((time.monotonic() - t0) * 1000)
        return VisionResult(items=items, scene_objects=scene, checks=checks, timings_ms=timings)
