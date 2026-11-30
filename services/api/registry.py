"""Static reference registries copied into the API build context (services/api/reference)."""
from __future__ import annotations

import json
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

WASTE_CODES: tuple[str, ...] = (
    "food_waste",
    "fruit_peel",
    "plastic_bottle",
    "aluminum_can",
    "snack_wrapper",
    "plastic_bag",
    "battery_unknown",
    "battery_other_unknown",
    "battery_alkaline",
    "battery_rechargeable",
    "battery_lithium",
    "mobile_phone",
    "light_bulb",
    "medical_sharps",
)
# battery_other_unknown is a user answer only; the model never proposes it.
MODEL_WASTE_CODES: tuple[str, ...] = tuple(c for c in WASTE_CODES if c != "battery_other_unknown")
CONDITIONS: tuple[str, ...] = ("normal", "swollen", "broken", "clean_dry", "soiled")
SCENE_CODES: tuple[str, ...] = (
    "plate", "bowl", "cup", "utensil", "table", "hand", "container", "other_object",
)

OFFICE_SOURCES = {
    "BMA Map": "https://gov.bangkok.go.th/Map",
    "data.go.th": "https://data.go.th/th/dataset/bma_dist",
}


def normalize_district(value: str) -> str:
    """'เขตบางนา' and 'บางนา' compare equal."""
    text = unicodedata.normalize("NFC", value or "").strip().replace(" ", "")
    if text.startswith("เขต"):
        text = text[len("เขต"):]
    return text


def normalize_text(value: str) -> str:
    return unicodedata.normalize("NFC", value or "").casefold().replace(" ", "").strip()


@dataclass
class Registry:
    areas: list[dict[str, Any]]
    waste_names: dict[str, str]
    demo_dropoffs: list[dict[str, Any]]
    offices: list[dict[str, Any]]
    material_sites: list[dict[str, Any]]
    ais: dict[str, Any]
    origin: dict[str, Any]
    hazardous_points: list[dict[str, Any]] = field(default_factory=list)
    hazardous_meta: dict[str, Any] = field(default_factory=dict)
    area_by_id: dict[str, dict[str, Any]] = field(default_factory=dict)

    def __post_init__(self) -> None:
        self.area_by_id = {a["area_id"]: a for a in self.areas}

    def area_district_key(self, area_id: str) -> str | None:
        area = self.area_by_id.get(area_id)
        return normalize_district(area["district_th"]) if area else None

    def area_id_for_district(self, district_th: str) -> str | None:
        key = normalize_district(district_th)
        for area in self.areas:
            if normalize_district(area["district_th"]) == key:
                return area["area_id"]
        return None

    def sites_in_area(self, area_id: str) -> list[dict[str, Any]]:
        key = self.area_district_key(area_id)
        return [s for s in self.material_sites if normalize_district(s["district_th"]) == key]

    def demo_in_area(self, area_id: str) -> list[dict[str, Any]]:
        return [p for p in self.demo_dropoffs if p["area_id"] == area_id]


def _read(path: Path) -> Any:
    with path.open(encoding="utf-8") as fh:
        return json.load(fh)


def load_registry(reference_dir: Path) -> Registry:
    areas = _read(reference_dir / "service-areas.json")
    waste_names = _read(reference_dir / "waste-types.json")
    missing = [c for c in WASTE_CODES if c not in waste_names]
    if missing:
        raise ValueError(f"waste-types.json missing codes: {missing}")

    demo = _read(reference_dir / "demo-dropoffs.json")

    bma = _read(reference_dir / "bma-offices.json")
    cols = bma["columns"]
    offices = []
    for index, row in enumerate(bma["points"], start=1):
        rec = dict(zip(cols, row))
        offices.append({
            "id": f"bma-office-{index:02d}",
            "name_th": rec["name_th"],
            "district_th": rec["district_th"],
            "lat": float(rec["lat"]),
            "lng": float(rec["lng"]),
            "telephone": rec["telephone"],
            "source_url": OFFICE_SOURCES.get(rec.get("coordinate_source", ""), bma["source"]),
            "type": "district_office",
            "is_demo": False,
            "coordinate_source": rec.get("coordinate_source"),
            "policy_source_url": bma.get("policy_source"),
            "retrieved": bma.get("retrieved"),
            "note_th": "รายการติดต่อสำนักงานเขต ไม่ได้ยืนยันว่ารับแบตเตอรี่บวมหรือขยะอันตรายทุกชนิด โปรดโทรสอบถามก่อน",
        })

    greener = _read(reference_dir / "greener-materials.json")
    gcols = greener["columns"]
    sites = []
    for row in greener["points"]:
        rec = dict(zip(gcols, row))
        sites.append({
            "id": rec["id"],
            "name_th": rec["name_th"],
            "district_th": rec["district_th"],
            "lat": float(rec["lat"]),
            "lng": float(rec["lng"]),
            "materials_th": list(rec["materials_th"]),
            "project": rec["project"],
            "source_url": greener["source_url"],
            "type": "material_site",
            "is_demo": False,
            "retrieved": greener.get("retrieved"),
        })

    ais = _read(reference_dir / "ais-phone-battery.json")
    origin = _read(reference_dir / "BITEC.json")
    pcd = _read(reference_dir / "pcd-hazardous-points.json")
    pcols = pcd["columns"]
    hazardous = [dict(zip(pcols, row)) for row in pcd["points"]]
    meta = {k: v for k, v in pcd.items() if k != "points"}
    registry = Registry(areas, waste_names, demo, offices, sites, ais, origin, hazardous, meta)
    for point in registry.hazardous_points:
        point["area_id"] = registry.area_id_for_district(point["district_th"])
    for site in registry.material_sites:
        site["area_id"] = registry.area_id_for_district(site["district_th"])
    for office in registry.offices:
        office["area_id"] = registry.area_id_for_district(office["district_th"])
    return registry
