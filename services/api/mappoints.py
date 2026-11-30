"""All registry points for one map, each tagged with its kind and source. Display only: eligibility for a given
item stays in rules.py (/v1/dropoffs), so listing a point here never claims it accepts a specific item."""
from __future__ import annotations

from typing import Any

from registry import Registry, normalize_district
from rules import CONDITION_LABELS

KINDS = ("district_office", "material_site", "demo_dropoff", "operator", "hazardous_point")
KIND_LABELS = {
    "district_office": "สำนักงานเขต",
    "material_site": "จุดรับวัสดุรีไซเคิล (Greener Bangkok)",
    "demo_dropoff": "จุดสาธิต",
    "operator": "ผู้ให้บริการรับคืน",
    "hazardous_point": "จุดรวบรวมขยะอันตรายจากชุมชน (กรมควบคุมมลพิษ 2563)",
}
PCD_ACCEPTS = "ขยะอันตรายจากชุมชน (รายชื่อกรมควบคุมมลพิษ 2563)"
# Long caveats are sent once per kind in the response's `kinds` block instead of on every pin.
KIND_NOTES = {
    "district_office": "รายการติดต่อสำนักงานเขต ไม่ได้ยืนยันว่ารับแบตเตอรี่บวมหรือขยะอันตรายทุกชนิด โปรดโทรสอบถามก่อน",
    "material_site": "หมวด 'พลาสติก' เป็นหมวดกว้าง ไม่ได้ยืนยันว่ารับฟิล์มหรือถุงทุกชนิด",
    "demo_dropoff": "ข้อมูลจำลองสำหรับเดโม ไม่ใช่จุดรับจริง กฎมีผลเฉพาะเขตของจุดนั้น",
    "operator": "รับเฉพาะแบตเตอรี่โทรศัพท์ตามเงื่อนไขโครงการ โปรดสอบถามพนักงานก่อนนำไปส่ง",
    "hazardous_point": "",
}


def kinds_block(reg: Registry) -> list[dict[str, Any]]:
    notes = dict(KIND_NOTES, hazardous_point=reg.hazardous_meta.get("note_th", ""))
    sources = {"hazardous_point": reg.hazardous_meta.get("source_url"), "material_site": None, "district_office": None,
               "demo_dropoff": None, "operator": reg.ais.get("policy_url")}
    return [{"kind": k, "label_th": KIND_LABELS[k], "note_th": notes[k], "source_url": sources[k]} for k in KINDS]


def _accepts_th(reg: Registry, accepts: list[dict[str, Any]]) -> list[str]:
    out = []
    for rule in accepts:
        name = reg.waste_names.get(rule["waste_type_code"], rule["waste_type_code"])
        conds = ", ".join(CONDITION_LABELS.get(c, c) for c in rule.get("conditions", []))
        out.append(f"{name} ({conds})" if conds else name)
    return out


def build_map_points(reg: Registry) -> list[dict[str, Any]]:
    points: list[dict[str, Any]] = []
    pcd_url = reg.hazardous_meta.get("source_url")
    for o in reg.offices:
        points.append({
            "point_id": o["id"], "kind": "district_office",
            "name_th": o["name_th"], "lat": o["lat"], "lng": o["lng"], "district_th": o["district_th"],
            "area_id": o["area_id"], "is_demo": False, "pin_type": None,
            "source_url": o["source_url"], "source_th": f"แผนที่หน่วยงาน กทม. / data.go.th ({o.get('retrieved')})",
            "accepts_th": [PCD_ACCEPTS], "accepts_source_url": pcd_url,
            "telephone": o["telephone"], "directions_label_th": "เส้นทาง",
        })
    for s in reg.material_sites:
        points.append({
            "point_id": s["id"], "kind": "material_site",
            "name_th": s["name_th"], "lat": s["lat"], "lng": s["lng"], "district_th": s["district_th"],
            "area_id": s["area_id"], "is_demo": False, "pin_type": "recycling",
            "source_url": s["source_url"], "source_th": f"เผยแพร่ตามทะเบียน Greener Bangkok (สแนปชอต {s.get('retrieved')})",
            "accepts_th": list(s["materials_th"]), "project": s["project"], "materials_th": list(s["materials_th"]),
            "directions_label_th": "เส้นทาง",
        })
    for p in reg.demo_dropoffs:
        area = reg.area_by_id.get(p["area_id"], {})
        points.append({
            "point_id": p["point_id"], "kind": "demo_dropoff",
            "name_th": p["name_th"], "lat": p["lat"], "lng": p["lng"], "district_th": area.get("district_th"),
            "area_id": p["area_id"], "is_demo": True, "pin_type": p["pin_type"],
            "source_url": None, "source_th": "จุดสาธิต (ข้อมูลจำลองสำหรับเดโม ไม่ใช่จุดรับจริง)",
            "accepts_th": _accepts_th(reg, p["accepts"]), "accepts": p["accepts"],
            "note_th": f"กฎสาธิตมีผลเฉพาะ{area.get('district_th', p['area_id'])}",
            "directions_label_th": "ดูเส้นทางสาธิต",
        })
    a = reg.ais
    points.append({
        "point_id": a["point_id"], "kind": "operator",
        "name_th": a["name_th"], "lat": a["lat"], "lng": a["lng"],
        "district_th": reg.area_by_id.get(a["area_id"], {}).get("district_th"), "area_id": a["area_id"],
        "is_demo": bool(a.get("is_demo", False)), "pin_type": a["pin_type"],
        "source_url": a["source_url"], "source_th": "ทะเบียนจุดทิ้ง AIS E-Waste (เผยแพร่ ไม่ได้ยืนยันหน้างานแบบสด)",
        "accepts_th": [f"แบตเตอรี่โทรศัพท์ ({', '.join(CONDITION_LABELS[c] for c in a['conditions'])})"],
        "accepts": [{"waste_type_code": "battery_lithium", "conditions": list(a["conditions"])}],
        "note_th": a["note_th"], "address_th": a["address_th"], "policy_url": a["policy_url"],
        "opening_hours_th": a["opening_hours_th"], "directions_label_th": "เส้นทาง",
    })
    office_keys = {normalize_district(o["district_th"]) + "|" + o["name_th"] for o in reg.offices}
    meta = reg.hazardous_meta
    for h in reg.hazardous_points:
        if h["category_th"] == "หน่วยงานรัฐ" and normalize_district(h["district_th"]) + "|" + h["name_th"] in office_keys:
            continue  # the 50 district offices are already listed (with better coordinates) as district_office
        points.append({
            "point_id": h["id"], "kind": "hazardous_point",
            "name_th": h["name_th"], "lat": h["lat"], "lng": h["lng"], "district_th": h["district_th"],
            "area_id": h["area_id"], "is_demo": False, "pin_type": "hazardous",
            "source_url": meta.get("source_url"), "source_th": "กรมควบคุมมลพิษ (2563)",
            "accepts_th": [PCD_ACCEPTS], "category_th": h.get("category_th"), "directions_label_th": "เส้นทาง",
        })
    return points
