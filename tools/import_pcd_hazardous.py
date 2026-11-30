#!/usr/bin/env python3
"""Convert references/bkk_hazardous_waste_dropoff.xlsx (PCD 2020 community hazardous-waste points) to compact JSON.

Usage: python3 tools/import_pcd_hazardous.py
Writes references/pcd-hazardous-points.json and the API build copy services/api/reference/pcd-hazardous-points.json.
Stdlib only (zipfile + ElementTree) so the API image needs no spreadsheet library. Rows without coordinates are kept
out because the sheet leaves them blank on purpose (no district-centroid fallback).
"""
from __future__ import annotations

import hashlib
import json
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "references" / "bkk_hazardous_waste_dropoff.xlsx"
OUTS = [ROOT / "references" / "pcd-hazardous-points.json", ROOT / "services" / "api" / "reference" / "pcd-hazardous-points.json"]
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
SOURCE_URL = "https://www.pcd.go.th/wp-content/uploads/2020/06/pcdnew-2020-06-10_06-54-06_266933.pdf"


def sheet_rows(z: zipfile.ZipFile, name: str) -> list[list[str]]:
    rows = []
    for r in ET.fromstring(z.read(name)).find("m:sheetData", NS):
        vals = [""] * 7
        for c in r:
            col = ord("".join(ch for ch in c.get("r") if ch.isalpha())[0]) - ord("A")
            if col < 7:
                vals[col] = "".join(c.itertext()).strip()
        rows.append(vals)
    return rows


def main() -> int:
    with zipfile.ZipFile(SRC) as z:
        rows = sheet_rows(z, "xl/worksheets/sheet1.xml")
    header, data = rows[0], rows[1:]
    assert header[:7] == ["location name th", "location name en", "category", "department", "district", "lat", "lon"], header
    points, seen = [], set()
    skipped_no_coord = 0
    for name_th, name_en, category, department, district, lat, lon in data:
        if not lat or not lon:
            skipped_no_coord += 1
            continue
        key = f"{name_th}|{district}|{lat}|{lon}"
        if key in seen:
            continue
        seen.add(key)
        pid = "pcd-" + hashlib.sha1(key.encode("utf-8")).hexdigest()[:12]
        points.append([pid, district, name_th, name_en, category, department, round(float(lat), 6), round(float(lon), 6)])
    payload = {
        "source_url": SOURCE_URL,
        "source_file": "references/bkk_hazardous_waste_dropoff.xlsx",
        "source_th": "กรมควบคุมมลพิษ: จุดรวบรวมของเสียอันตรายจากชุมชนในกรุงเทพมหานคร (10 มิ.ย. 2563)",
        "note_th": "รายชื่อปี 2563 พิกัดค้นจากชื่อสถานที่ จุดอาจย้ายหรือเลิกรับแล้ว เอกสารไม่ได้ระบุว่ารับแบตบวม เข็มฉีดยา หรือขยะชนิดใดเป็นรายจุด โปรดสอบถามก่อนเดินทาง",
        "columns": ["id", "district_th", "name_th", "name_en", "category_th", "department_th", "lat", "lng"],
        "rows_in_source": len(data),
        "rows_without_coordinates": skipped_no_coord,
        "points": points,
    }
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    for out in OUTS:
        out.write_text(text, encoding="utf-8")
    print(f"{len(points)} points with coordinates (of {len(data)} rows, {skipped_no_coord} without coordinates)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
