"""Deterministic disposal rules. The model proposes types and boxes; this module decides."""
from __future__ import annotations

from typing import Any

from registry import Registry, normalize_text

BIN_LABELS = {
    "green": "ถังเขียว · ขยะอินทรีย์ เศษอาหาร",
    "yellow": "ถังเหลือง · ขยะรีไซเคิล",
    "blue": "ถังน้ำเงิน · ขยะทั่วไป",
    "red": "ถังแดง · ขยะอันตราย",
}
BIN_BY_TYPE = {
    "food_waste": "green",
    "fruit_peel": "green",
    "plastic_bottle": "yellow",
    "aluminum_can": "yellow",
    "snack_wrapper": "blue",
}
HAZARDOUS = ("battery_alkaline", "battery_rechargeable", "battery_lithium", "mobile_phone", "light_bulb")

CONDITION_LABELS = {
    "normal": "ปกติ",
    "swollen": "บวม",
    "broken": "แตก รั่ว หรือเสียหาย",
    "clean_dry": "สะอาดและแห้ง",
    "soiled": "เปื้อนหรือเปียก",
}
# Conditions the person may confirm per type; every one of them changes the disposal path.
CONDITION_CHOICES: dict[str, tuple[str, ...]] = {
    "plastic_bag": ("clean_dry", "soiled"),
    "battery_alkaline": ("normal", "broken"),
    "battery_rechargeable": ("normal", "swollen", "broken"),
    "battery_lithium": ("normal", "swollen", "broken"),
    "mobile_phone": ("normal", "swollen", "broken"),
    "light_bulb": ("normal", "broken"),
}
CONDITION_QUESTIONS = {
    "plastic_bag": "ถุงพลาสติกใบนี้สะอาดและแห้ง หรือเปื้อนอาหาร/เปียก",
    "battery_alkaline": "ถ่านก้อนนี้อยู่ในสภาพใด",
    "battery_rechargeable": "ถ่านชาร์จก้อนนี้อยู่ในสภาพใด ดูว่าบวมหรือรั่วหรือไม่",
    "battery_lithium": "แบตเตอรี่ลิเธียมนี้อยู่ในสภาพใด ดูว่าบวม ป่อง หรือมีรอยแตกหรือไม่",
    "mobile_phone": "โทรศัพท์เครื่องนี้อยู่ในสภาพใด ดูว่าแบตบวมจนฝาหลังนูนหรือจอแตกหรือไม่",
    "light_bulb": "หลอดไฟนี้แตกหรือไม่",
}
CHEMISTRY_CHOICES = ("battery_alkaline", "battery_rechargeable", "battery_lithium", "battery_other_unknown")
CHEMISTRY_LABELS = {
    "battery_alkaline": "ถ่านอัลคาไลน์ (Alkaline)",
    "battery_rechargeable": "ถ่านชาร์จ (Ni-MH / Ni-Cd)",
    "battery_lithium": "ลิเธียม (Li-ion / Li-Po / CR2032)",
    "battery_other_unknown": "ชนิดอื่น / อ่านฉลากไม่ออก",
}
NO_GUIDANCE_NOTE = (
    "ยังระบุชนิดถ่านไม่ได้ จึงยังไม่แนะนำถังหรือจุดรับ ลองถ่ายฉลากบนตัวถ่านให้ชัดแล้วแก้ชนิด "
    "หรือโทรสอบถามสำนักงานเขตเพื่อสอบถามช่องทางทิ้ง"
)
SHARPS_NOTE = (
    "เข็มฉีดยาเป็นขยะติดเชื้อ ห้ามทิ้งลงถังขยะทั่วไปหรือถังรีไซเคิล ห้ามสวมปลอกเข็มกลับด้วยมือ "
    "ใส่ขวดพลาสติกแข็งหรือกระป๋องที่มีฝาปิดแน่น เขียนว่า \"ขยะติดเชื้อ\" แล้วสอบถามโรงพยาบาล คลินิก "
    "หรือศูนย์บริการสาธารณสุขใกล้บ้านว่ารับคืนหรือไม่"
)
RECYCLING_MATERIAL = {"plastic_bottle": "พลาสติก", "aluminum_can": "โลหะ"}
PHONE_BATTERY_TYPES = ("battery_lithium",)


def requires_condition(code: str) -> bool:
    return code in CONDITION_CHOICES


def condition_question(code: str) -> dict[str, Any]:
    return {
        "key": "condition",
        "text_th": CONDITION_QUESTIONS[code],
        "choices": [{"value": c, "label_th": CONDITION_LABELS[c]} for c in CONDITION_CHOICES[code]],
    }


def chemistry_question() -> dict[str, Any]:
    return {
        "key": "chemistry",
        "text_th": "ถ่านก้อนนี้เป็นชนิดใด ดูจากฉลากบนตัวถ่าน (รูปร่างหรือขนาดบอกชนิดไม่ได้)",
        "choices": [{"value": c, "label_th": CHEMISTRY_LABELS[c]} for c in CHEMISTRY_CHOICES],
    }


def guidance_for(code: str, condition: str | None) -> dict[str, Any]:
    if code in BIN_BY_TYPE:
        b = BIN_BY_TYPE[code]
        return {"kind": "bin", "bin_code": b, "question": None, "label_th": BIN_LABELS[b]}
    if code == "battery_unknown":
        return {"kind": "needs_answer", "bin_code": None, "question": chemistry_question(),
                "label_th": "รอยืนยันชนิดถ่าน"}
    if code == "battery_other_unknown":
        return {"kind": "no_guidance", "bin_code": None, "question": None,
                "label_th": "ยังไม่มีคำแนะนำ", "note_th": NO_GUIDANCE_NOTE}
    if code == "medical_sharps":
        return {"kind": "dropoff", "bin_code": None, "question": None,
                "label_th": "ขยะติดเชื้อ ห้ามทิ้งลงถังใดถังหนึ่ง", "note_th": SHARPS_NOTE}
    if requires_condition(code) and condition is None:
        return {"kind": "needs_answer", "bin_code": None, "question": condition_question(code),
                "label_th": "รอยืนยันสภาพ"}
    if code == "plastic_bag":
        if condition == "soiled":
            return {"kind": "bin", "bin_code": "blue", "question": None, "label_th": BIN_LABELS["blue"]}
        return {"kind": "dropoff", "bin_code": None, "question": None,
                "label_th": "นำไปจุดรับถุงและฟิล์มพลาสติก",
                "note_th": "ถุงสะอาดและแห้งนำไปจุดรับฟิล์มได้ หมวด 'พลาสติก' ทั่วไปไม่ได้ยืนยันว่ารับฟิล์มทุกชนิด"}
    note = "ขยะอันตราย ห้ามทิ้งรวมกับขยะทั่วไป นำไปจุดรับที่ระบุชนิดและสภาพนี้"
    if condition == "swollen":
        note = "แบตบวมเสี่ยงไฟไหม้ ห้ามเจาะ กด หรือชาร์จ เก็บในภาชนะไม่ติดไฟ แล้วนำไปจุดที่ยืนยันว่ารับแบตบวม"
    return {"kind": "dropoff", "bin_code": None, "question": None,
            "label_th": "นำไปจุดรับขยะอันตราย", "note_th": note}


# ---------- registry matching ----------

def demo_point_view(reg: Registry, p: dict[str, Any], code: str | None, condition: str | None) -> dict[str, Any]:
    area = reg.area_by_id.get(p["area_id"], {})
    return {
        "point_id": p["point_id"],
        "name_th": p["name_th"],
        "area_id": p["area_id"],
        "lat": p["lat"],
        "lng": p["lng"],
        "is_demo": True,
        "pin_type": p["pin_type"],
        "source_url": None,
        "source_th": "จุดสาธิต (ข้อมูลจำลองสำหรับเดโม ไม่ใช่จุดรับจริง)",
        "directions_label_th": "ดูเส้นทางสาธิต",
        "district_th": area.get("district_th"),
        "rule_area_th": f"กฎสาธิตมีผลเฉพาะ{area.get('district_th', p['area_id'])}",
        "accepts": p["accepts"],
        "matched_waste_type_code": code,
        "matched_condition": condition,
    }


def site_point_view(site: dict[str, Any], matched: list[str]) -> dict[str, Any]:
    return {
        "point_id": site["id"],
        "name_th": site["name_th"],
        "area_id": site["area_id"],
        "lat": site["lat"],
        "lng": site["lng"],
        "is_demo": False,
        "pin_type": "recycling",
        "project": site["project"],
        "materials_th": site["materials_th"],
        "matched_materials_th": matched,
        "district_th": site["district_th"],
        "source_url": site["source_url"],
        "source_th": f"เผยแพร่ตามทะเบียน Greener Bangkok (สแนปชอต {site.get('retrieved')})",
        "directions_label_th": "เส้นทาง",
    }


def eligible_demo_points(reg: Registry, area_id: str, code: str, condition: str | None) -> list[dict[str, Any]]:
    out = []
    for p in reg.demo_in_area(area_id):
        for rule in p["accepts"]:
            if rule["waste_type_code"] != code:
                continue
            if condition is None and requires_condition(code):
                continue
            if requires_condition(code) and condition not in rule["conditions"]:
                continue
            out.append(p)
            break
    return sorted(out, key=lambda p: p["point_id"])


def eligible_sites(reg: Registry, area_id: str, code: str) -> list[tuple[dict[str, Any], list[str]]]:
    material = RECYCLING_MATERIAL.get(code)
    if not material:
        return []
    return [(s, [material]) for s in reg.sites_in_area(area_id) if material in s["materials_th"]]


def phone_battery_options(reg: Registry, area_id: str, code: str, condition: str | None,
                          confirmed: bool, name: str | None) -> list[dict[str, Any]]:
    ais = reg.ais
    if not confirmed or code not in PHONE_BATTERY_TYPES or ais.get("accepted_product") != "phone_battery":
        return []
    if area_id != ais["area_id"] or condition not in ais["conditions"]:
        return []
    if name and normalize_text(name) not in normalize_text(ais["name_th"]):
        return []
    return [{
        "point_id": ais["point_id"],
        "name_th": ais["name_th"],
        "area_id": ais["area_id"],
        "lat": ais["lat"],
        "lng": ais["lng"],
        "is_demo": bool(ais.get("is_demo", False)),
        "pin_type": ais["pin_type"],
        "address_th": ais["address_th"],
        "source_url": ais["source_url"],
        "policy_url": ais["policy_url"],
        "note_th": ais["note_th"],
        "opening_hours_th": ais["opening_hours_th"],
        "operator_pin_url": ais.get("operator_pin_url"),
        "reviewed_on": ais.get("reviewed_on"),
        "source_th": "ทะเบียนจุดทิ้ง AIS E-Waste (เผยแพร่ ไม่ได้ยืนยันหน้างานแบบสด)",
    }]
