"""ถูกที่ถูกทาง API (FastAPI). Run from services/api: uvicorn main:app --host 0.0.0.0 --port 8000"""
from __future__ import annotations

import asyncio
import logging
import sys
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))  # import siblings from /app or any checkout depth

from fastapi import Body, FastAPI, File, Form, HTTPException, Query, Request, UploadFile  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402

from config import load_settings  # noqa: E402
from imaging import ImageRejected, PreparedImage, prepare  # noqa: E402
from jobs import Job, JobStore, build_plan, item_view, job_view  # noqa: E402
from ollama_client import ModelError, OllamaClient  # noqa: E402
from registry import CONDITIONS, WASTE_CODES, load_registry, normalize_text  # noqa: E402
from rules import (  # noqa: E402
    CONDITION_CHOICES,
    CONDITION_LABELS,
    demo_point_view,
    eligible_demo_points,
    eligible_sites,
    guidance_for,
    phone_battery_options,
    requires_condition,
    site_point_view,
)
from mappoints import KINDS, build_map_points, kinds_block  # noqa: E402
from schemas import ItemPatch, ManualItemInput, MapKind, SetType, WasteCode  # noqa: E402
from vision import VisionPipeline, load_prompts  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("api")

settings = load_settings()
registry = load_registry(settings.reference_dir)
load_prompts(settings.prompt_dir)  # fail fast at import when prompts are not where PROMPT_DIR/fallback says
store = JobStore()


class AppState:
    client: OllamaClient | None = None
    pipeline: VisionPipeline | None = None
    model_lock: asyncio.Semaphore | None = None
    tasks: set[asyncio.Task] = set()


state = AppState()


def get_pipeline() -> VisionPipeline:
    if state.pipeline is None:
        state.client = OllamaClient(settings.ollama_base_url, settings.model, keep_alive=settings.keep_alive)
        state.pipeline = VisionPipeline(settings, state.client)
        state.model_lock = asyncio.Semaphore(1)
    return state.pipeline


@asynccontextmanager
async def lifespan(_: FastAPI):
    get_pipeline()
    log.info("model=%s ollama=%s keep_alive=%s prompts=%s reference=%s", settings.model, settings.ollama_base_url,
             settings.keep_alive, settings.prompt_dir, settings.reference_dir)
    warm = asyncio.create_task(_warm_up())
    state.tasks.add(warm)
    warm.add_done_callback(state.tasks.discard)
    yield
    for task in list(state.tasks):
        task.cancel()
    if state.client:
        await state.client.aclose()


async def _warm_up() -> None:
    t0 = time.monotonic()
    ok = await state.client.warm_up()
    log.info("model warm-up %s in %d ms (keep_alive=%s)", "ok" if ok else "failed",
             int((time.monotonic() - t0) * 1000), settings.keep_alive)


app = FastAPI(title="ถูกที่ถูกทาง API", version="1.2.0", lifespan=lifespan)


@app.middleware("http")
async def limit_upload_size(request: Request, call_next):
    if request.method == "POST" and request.url.path == "/v1/analyses":
        length = request.headers.get("content-length")
        if length and length.isdigit() and int(length) > settings.max_upload_bytes + 1024 * 1024:
            return JSONResponse(status_code=413, content={"detail": "รูปใหญ่เกิน 10 MiB"})
    return await call_next(request)


def not_found(what: str) -> HTTPException:
    return HTTPException(status_code=404, detail=what)


def require_job(analysis_id: str) -> Job:
    job = store.get(analysis_id)
    if job is None:
        raise not_found("ไม่พบงานวิเคราะห์นี้ (analysis_id)")
    return job


# ---------- readiness & reference ----------

@app.get("/health/live")
async def live() -> dict[str, bool]:
    return {"live": True}


@app.get("/health/ready")
async def ready() -> dict[str, Any]:
    get_pipeline()
    model_ok = await state.client.model_available()
    return {
        "ready": True,
        "search_available": bool(registry.areas and registry.demo_dropoffs is not None),
        "model_available": model_ok,
        "model": settings.model,
    }


@app.get("/v1/areas")
async def areas() -> dict[str, Any]:
    return {"items": [
        {"area_id": a["area_id"], "name_th": a["name_th"], "district_th": a["district_th"], "centroid": a["centroid"]}
        for a in registry.areas
    ], "demo_origin": registry.origin}


@app.get("/v1/waste-types")
async def waste_types() -> dict[str, Any]:
    return {"items": [{"waste_type_code": c, "name_th": registry.waste_names[c]} for c in WASTE_CODES]}


@app.get("/v1/directory")
async def directory() -> dict[str, Any]:
    return {"points": registry.offices}


@app.get("/v1/material-sites")
async def material_sites() -> dict[str, Any]:
    return {"points": registry.material_sites}


MAP_POINTS = build_map_points(registry)
MAP_KINDS = kinds_block(registry)


@app.get("/v1/map-points")
async def map_points(
    area_id: str | None = Query(None),
    kind: list[MapKind] | None = Query(None),
) -> dict[str, Any]:
    """Every registry point for one map. Display only; item eligibility stays in /v1/dropoffs."""
    if area_id is not None and area_id not in registry.area_by_id:
        raise HTTPException(status_code=422, detail=f"ไม่รู้จักพื้นที่ area_id={area_id}")
    kinds = set(kind or KINDS)
    points = [p for p in MAP_POINTS if p["kind"] in kinds and (area_id is None or p["area_id"] == area_id)]
    counts = {k: sum(1 for p in points if p["kind"] == k) for k in KINDS if k in kinds}
    return {"points": points, "counts": counts, "kinds": MAP_KINDS}


# ---------- analyses ----------

async def run_job(job: Job, image: PreparedImage) -> None:
    pipeline = get_pipeline()
    assert state.model_lock is not None
    try:
        async with state.model_lock:
            job.status = "processing"
            job.started_at = time.time()
            result = await asyncio.wait_for(pipeline.analyse(image), timeout=settings.analysis_deadline_s + 15)
    except ModelError as exc:
        job.status = "failed"
        job.error = {"message": exc.message, "retryable": exc.retryable, "detail": exc.detail}
    except asyncio.TimeoutError:
        job.status = "failed"
        job.error = {"message": "หมดเวลาวิเคราะห์ ลองใหม่อีกครั้ง", "retryable": True, "detail": "analysis_timeout"}
    except Exception as exc:  # noqa: BLE001 - surface as a failed job, never as an empty scene
        log.exception("analysis %s crashed", job.analysis_id)
        job.status = "failed"
        job.error = {"message": "วิเคราะห์ไม่สำเร็จ ลองใหม่อีกครั้ง", "retryable": True,
                     "detail": f"internal_error:{type(exc).__name__}"}
    else:
        job.items = [
            {"item_id": f"item-{n}", "waste_type_code": i["waste_type_code"], "condition": None,
             "bbox": i["bbox"], "origin": "model", "model_waste_type_code": i.get("model_waste_type_code")}
            for n, i in enumerate(result.items, start=1)
        ]
        job.scene_objects = result.scene_objects
        job.checks = result.checks
        job.timings_ms = result.timings_ms
        job.status = "completed"
    finally:
        job.finished_at = time.time()
        log.info("analysis %s status=%s items=%d elapsed_ms=%d timings=%s checks=%s error=%s",
                 job.analysis_id, job.status, len(job.items), int((job.finished_at - job.created_at) * 1000),
                 job.timings_ms, job.checks, job.error and job.error["detail"])


@app.post("/v1/analyses", status_code=202)
async def create_analysis(image: UploadFile = File(...), area_id: str = Form(...)) -> dict[str, str]:
    if area_id not in registry.area_by_id:
        raise HTTPException(status_code=422, detail=f"ไม่รู้จักพื้นที่ area_id={area_id}")
    data = await image.read(settings.max_upload_bytes + 1)
    try:
        prepared = await asyncio.to_thread(
            prepare, data, settings.max_upload_bytes, settings.max_pixels, settings.model_long_side)
    except ImageRejected as exc:
        raise HTTPException(status_code=exc.status, detail=exc.detail)
    job = store.create(area_id)
    job.image = {"width": prepared.width, "height": prepared.height, "format": prepared.source_format,
                 "exif_orientation": prepared.exif_orientation}
    task = asyncio.create_task(run_job(job, prepared))
    state.tasks.add(task)
    task.add_done_callback(state.tasks.discard)
    return {"analysis_id": job.analysis_id, "status_url": f"/v1/analyses/{job.analysis_id}"}


@app.get("/v1/analyses/{analysis_id}")
async def get_analysis(analysis_id: str) -> dict[str, Any]:
    return job_view(registry, require_job(analysis_id))


def require_item(job: Job, item_id: str) -> dict[str, Any]:
    item = job.find_item(item_id)
    if item is None:
        raise not_found("ไม่พบชิ้นนี้ในงานวิเคราะห์ (item_id)")
    return item


@app.patch("/v1/analyses/{analysis_id}/items/{item_id}")
async def patch_item(analysis_id: str, item_id: str, body: ItemPatch = Body(...)) -> dict[str, Any]:
    job = require_job(analysis_id)
    item = require_item(job, item_id)
    if isinstance(body, SetType):
        if body.waste_type_code != item["waste_type_code"]:
            item["waste_type_code"] = body.waste_type_code
            item["condition"] = None  # a new type needs its own confirmed condition
            item["edited"] = True
    else:
        code = item["waste_type_code"]
        if not requires_condition(code):
            raise HTTPException(status_code=422, detail=f"ชนิด {code} ไม่มีตัวเลือกสภาพ")
        if body.condition not in CONDITION_CHOICES[code]:
            raise HTTPException(status_code=422,
                                detail=f"สภาพ {body.condition} ใช้กับ {code} ไม่ได้ เลือกจาก {list(CONDITION_CHOICES[code])}")
        item["condition"] = body.condition
        item["edited"] = True
    return item_view(registry, job, item)


# ---------- drop-off search ----------

def _name_filter(points: list[dict[str, Any]], name: str | None) -> list[dict[str, Any]]:
    if not name or not name.strip():
        return points
    needle = normalize_text(name)
    return [p for p in points if needle in normalize_text(p["name_th"])]


@app.get("/v1/dropoffs")
async def dropoffs(
    area_id: str = Query(...),
    analysis_id: str | None = Query(None),
    item_id: str | None = Query(None),
    waste_type_code: WasteCode | None = Query(None),
    condition: str | None = Query(None),
    name: str | None = Query(None),
    phone_battery_confirmed: bool = Query(False),
) -> dict[str, Any]:
    if area_id not in registry.area_by_id:
        raise HTTPException(status_code=422, detail=f"ไม่รู้จักพื้นที่ area_id={area_id}")
    if condition is not None and condition not in CONDITIONS:
        raise HTTPException(status_code=422, detail=f"ไม่รู้จักสภาพ condition={condition}")
    code, cond, area = waste_type_code, condition, area_id
    if analysis_id is not None or item_id is not None:
        if not (analysis_id and item_id):
            raise HTTPException(status_code=422, detail="ต้องระบุ analysis_id และ item_id คู่กัน")
        job = require_job(analysis_id)
        item = require_item(job, item_id)
        # The item's confirmed type/condition and the job's area are authoritative (area is locked to the job).
        code, cond, area = item["waste_type_code"], item["condition"], job.area_id

    response: dict[str, Any] = {"items": [], "phone_battery_options": [], "area_id": area,
                                "waste_type_code": code, "condition": cond}
    if code is None:
        # Browse / name search: every registry point in the area, demo and published kept distinguishable.
        points = [demo_point_view(registry, p, None, None) for p in registry.demo_in_area(area)]
        points += [site_point_view(s, []) for s in registry.sites_in_area(area)]
        response["items"] = _name_filter(points, name)
        response["empty"] = not response["items"]
        return response

    if code == "battery_unknown":
        raise HTTPException(status_code=422, detail="ต้องยืนยันชนิดถ่านก่อนค้นจุดรับ")
    if requires_condition(code):
        if cond is None:
            raise HTTPException(status_code=422, detail="ต้องยืนยันสภาพของชิ้นนี้ก่อนค้นจุดรับ")
        if cond not in CONDITION_CHOICES[code]:
            raise HTTPException(status_code=422, detail=f"สภาพ {cond} ใช้กับ {code} ไม่ได้")
    else:
        cond = None
        response["condition"] = None

    guidance = guidance_for(code, cond)
    response["guidance_kind"] = guidance["kind"]
    if guidance["kind"] == "no_guidance":
        response["empty"] = True
        response["note_th"] = guidance["note_th"]
        return response
    points = []
    if guidance["kind"] == "dropoff":
        points = [demo_point_view(registry, p, code, cond) for p in eligible_demo_points(registry, area, code, cond)]
    points += [site_point_view(s, m) for s, m in eligible_sites(registry, area, code)]
    response["items"] = _name_filter(points, name)
    response["phone_battery_options"] = phone_battery_options(
        registry, area, code, cond, phone_battery_confirmed, name)
    response["empty"] = not response["items"] and not response["phone_battery_options"]
    if response["empty"]:
        area_th = registry.area_by_id[area]["district_th"]
        cond_th = f" สภาพ{CONDITION_LABELS[cond]}" if cond else ""
        response["note_th"] = f"ยังไม่มีจุดที่รับ{registry.waste_names[code]}{cond_th} ใน{area_th}"
    return response


# ---------- plan & manual items ----------

@app.get("/v1/analyses/{analysis_id}/plan")
async def plan(analysis_id: str) -> dict[str, Any]:
    return build_plan(registry, require_job(analysis_id))


MAX_MANUAL_ITEMS = 30


@app.put("/v1/analyses/{analysis_id}/manual-items/{client_uuid}")
async def put_manual_item(analysis_id: str, client_uuid: str, body: ManualItemInput = Body(...)) -> dict[str, Any]:
    try:
        key = str(uuid.UUID(client_uuid))
    except ValueError:
        raise HTTPException(status_code=422, detail="client_uuid ต้องเป็น UUID")
    job = require_job(analysis_id)
    if job.status != "completed":
        raise HTTPException(status_code=409, detail="เพิ่มชิ้นได้หลังวิเคราะห์เสร็จแล้วเท่านั้น")
    existing_id = job.manual.get(key)
    if existing_id:
        item = job.find_item(existing_id)
        assert item is not None
        if item["waste_type_code"] != body.waste_type_code:
            item["waste_type_code"] = body.waste_type_code
            item["condition"] = None
        item["bbox"] = body.bbox
        return item_view(registry, job, item)
    if len(job.manual) >= MAX_MANUAL_ITEMS:
        raise HTTPException(status_code=422, detail=f"เพิ่มชิ้นเองได้ไม่เกิน {MAX_MANUAL_ITEMS} ชิ้นต่องาน")
    item = {"item_id": f"user-{key}", "waste_type_code": body.waste_type_code, "condition": None,
            "bbox": body.bbox, "origin": "user", "model_waste_type_code": None, "client_uuid": key}
    job.items.append(item)
    job.manual[key] = item["item_id"]
    return item_view(registry, job, item)
