"""In-memory analysis jobs, canonical items and the deterministic plan."""
from __future__ import annotations

import time
import uuid
from collections import OrderedDict
from dataclasses import dataclass, field
from typing import Any

from registry import Registry
from rules import (
    BIN_LABELS,
    CONDITION_LABELS,
    RECYCLING_MATERIAL,
    eligible_demo_points,
    eligible_sites,
    guidance_for,
)

BIN_ORDER = ("green", "yellow", "blue", "red")


@dataclass
class Job:
    analysis_id: str
    area_id: str
    status: str = "queued"
    created_at: float = field(default_factory=time.time)
    started_at: float | None = None
    finished_at: float | None = None
    items: list[dict[str, Any]] = field(default_factory=list)
    scene_objects: list[dict[str, Any]] = field(default_factory=list)
    error: dict[str, Any] | None = None
    image: dict[str, Any] | None = None
    checks: list[str] = field(default_factory=list)
    timings_ms: dict[str, int] = field(default_factory=dict)
    manual: dict[str, str] = field(default_factory=dict)  # client_uuid -> item_id

    def find_item(self, item_id: str) -> dict[str, Any] | None:
        return next((i for i in self.items if i["item_id"] == item_id), None)


class JobStore:
    def __init__(self, limit: int = 500):
        self._jobs: OrderedDict[str, Job] = OrderedDict()
        self._limit = limit

    def create(self, area_id: str) -> Job:
        job = Job(analysis_id=str(uuid.uuid4()), area_id=area_id)
        self._jobs[job.analysis_id] = job
        while len(self._jobs) > self._limit:
            self._jobs.popitem(last=False)
        return job

    def get(self, analysis_id: str) -> Job | None:
        return self._jobs.get(analysis_id)


def item_view(reg: Registry, job: Job, item: dict[str, Any]) -> dict[str, Any]:
    guidance = guidance_for(item["waste_type_code"], item["condition"])
    number = job.items.index(item) + 1
    view = {
        "item_id": item["item_id"],
        "waste_type_code": item["waste_type_code"],
        "condition": item["condition"],
        "bbox": item["bbox"],
        "origin": item["origin"],
        "question": guidance["question"],
        "guidance": guidance,
        "number": number,
        "name_th": reg.waste_names[item["waste_type_code"]],
        "condition_label_th": CONDITION_LABELS.get(item["condition"]) if item["condition"] else None,
        "origin_label_th": "ผู้ใช้เพิ่ม" if item["origin"] == "user" else "AI ตรวจพบ",
        "model_waste_type_code": item.get("model_waste_type_code"),
        "edited": item.get("edited", False),
    }
    return view


def job_view(reg: Registry, job: Job) -> dict[str, Any]:
    now = time.time()
    end = job.finished_at or now
    view: dict[str, Any] = {
        "analysis_id": job.analysis_id,
        "status": job.status,
        "items": [item_view(reg, job, i) for i in job.items],
        "area_id": job.area_id,
        "scene_objects": job.scene_objects,
        "created_at": job.created_at,
        "elapsed_ms": int((end - job.created_at) * 1000),
        "image": job.image,
    }
    if job.status == "completed":
        view["model_items"] = sum(1 for i in job.items if i["origin"] == "model")
        view["user_items"] = sum(1 for i in job.items if i["origin"] == "user")
        view["empty"] = not job.items
    if job.error:
        view["error"] = job.error
    return view


def build_plan(reg: Registry, job: Job) -> dict[str, Any]:
    bins: dict[str, list[str]] = {}
    needs_answer: list[str] = []
    unmatched: list[str] = []
    unmatched_details: list[dict[str, Any]] = []
    pending: list[tuple[str, list[dict[str, Any]]]] = []
    recycling: dict[str, dict[str, Any]] = {}
    area = reg.area_by_id.get(job.area_id, {})

    for item in job.items:
        code, cond, iid = item["waste_type_code"], item["condition"], item["item_id"]
        g = guidance_for(code, cond)
        if g["kind"] == "bin":
            bins.setdefault(g["bin_code"], []).append(iid)
        elif g["kind"] == "needs_answer":
            needs_answer.append(iid)
        elif g["kind"] == "no_guidance":
            unmatched.append(iid)
            unmatched_details.append({"item_id": iid, "waste_type_code": code, "condition": cond,
                                      "area_id": job.area_id, "reason_th": g["note_th"]})
        else:
            points = eligible_demo_points(reg, job.area_id, code, cond)
            if points:
                pending.append((iid, points))
            else:
                unmatched.append(iid)
                unmatched_details.append({
                    "item_id": iid, "waste_type_code": code, "condition": cond, "area_id": job.area_id,
                    "reason_th": (f"ยังไม่มีจุดรับ{reg.waste_names[code]}"
                                  f"{' สภาพ' + CONDITION_LABELS[cond] if cond else ''}"
                                  f" ใน{area.get('district_th', job.area_id)}"),
                })
        if code in RECYCLING_MATERIAL and g["kind"] == "bin":
            for site, matched in eligible_sites(reg, job.area_id, code):
                opt = recycling.setdefault(site["id"], {
                    "point_id": site["id"], "name_th": site["name_th"], "item_ids": [],
                    "lat": site["lat"], "lng": site["lng"], "project": site["project"],
                    "source_url": site["source_url"], "materials_th": site["materials_th"],
                    "matched_materials_th": [], "district_th": site["district_th"], "area_id": job.area_id,
                    "is_demo": False, "pin_type": "recycling",
                    "source_th": f"เผยแพร่ตามทะเบียน Greener Bangkok (สแนปชอต {site.get('retrieved')})",
                })
                opt["item_ids"].append(iid)
                for m in matched:
                    if m not in opt["matched_materials_th"]:
                        opt["matched_materials_th"].append(m)

    # Group items that can share one stop: repeatedly pick the point covering the most remaining items.
    stops: list[dict[str, Any]] = []
    remaining = dict(pending)
    while remaining:
        cover: dict[str, list[str]] = {}
        by_id: dict[str, dict[str, Any]] = {}
        for iid, points in remaining.items():
            for p in points:
                cover.setdefault(p["point_id"], []).append(iid)
                by_id[p["point_id"]] = p
        best = sorted(cover, key=lambda pid: (-len(cover[pid]), pid))[0]
        p = by_id[best]
        stops.append({
            "point_id": p["point_id"], "name_th": p["name_th"], "item_ids": cover[best],
            "lat": p["lat"], "lng": p["lng"], "area_id": p["area_id"], "is_demo": True,
            "pin_type": p["pin_type"], "source_url": None,
            "source_th": "จุดสาธิต (ข้อมูลจำลองสำหรับเดโม)", "directions_label_th": "ดูเส้นทางสาธิต",
        })
        for iid in cover[best]:
            remaining.pop(iid, None)

    return {
        "stops": stops,
        "bins": [{"bin_code": b, "item_ids": bins[b], "label_th": BIN_LABELS[b]} for b in BIN_ORDER if b in bins],
        "needs_answer": needs_answer,
        "unmatched": unmatched,
        "recycling_options": list(recycling.values()),
        "area_id": job.area_id,
        "unmatched_details": unmatched_details,
    }
