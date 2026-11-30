"""Extract a small, reproducible directory from Greener Bangkok's public map page."""
from collections import defaultdict
import hashlib
import json
from pathlib import Path
import sys

source = "https://greener.bangkok.go.th/bkkzerowaste/dropoff/"
text = Path(sys.argv[1]).read_text()
records = json.JSONDecoder().raw_decode(text.split("window.__DROPOFF_PRELOADED__ = ", 1)[1])[0]
districts = {row["code"]:row["country"].removeprefix("เขต") for row in records["index"]}
materials = {"plastic":"พลาสติก", "paper":"กระดาษ", "metal":"โลหะ","glass":"แก้ว","uht_box":"กล่องเครื่องดื่ม","oil":"น้ำมันเหลือใช้","cloth":"เสื้อผ้า","furniture":"เฟอร์นิเจอร์"}
projects = ["วน","ร้านรับซื้อของเก่า","ทอดไม่ทิ้ง","ปันกัน","Trash Lucky","มือวิเศษกรุงเทพ","YOLO"]
groups = defaultdict(lambda: defaultdict(list))
seen = set()
for row in records["dropoff"]:
    name = row["name"].strip()
    district = districts.get(row["country"])
    if not district or row["project"] not in projects or len(name)<3 or name.startswith(("นาย","นาง","คุณ")):
        continue
    try:
        lat = round(float(row["lat"]),6)
        lng = round(float(row["lng"]),6)
    except (ValueError,TypeError):
        continue
    if not (13.49 <= lat <= 13.96 and 100.32 <= lng <= 100.92):
        continue
    point_key = (district, name, lat, lng)
    if point_key in seen:
        continue
    labels = [label for key,label in materials.items() if row.get(key)=="Y"]
    if not labels:
        continue
    seen.add(point_key)
    id_ = "gb-" + hashlib.sha256(repr(point_key).encode()).hexdigest()[:12]
    groups[district][row["project"]].append([id_, district, name, lat, lng, row["project"],labels])
points = []
for district, by_project in sorted(groups.items()):
    selected = [p[0] for project in projects if (p:=by_project.get(project))]
    points.extend(selected[:3])
data = {"source_url":source,"retrieved":"2026-11-29","columns":["id","district_th","name_th","lat","lng","project","materials_th"],"points":points}
Path(sys.argv[2]).write_text(json.dumps(data,ensure_ascii=False,separators=(",",":"))+"\n")
print(f"{len(points)} locations across {len(groups)} districts")
