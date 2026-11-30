#!/usr/bin/env python3
"""Score a running API on a labelled photo manifest (real model, real photos).

Usage: services/api/.venv/bin/python tools/eval_photos.py <manifest.json> <set> <base_url> [--out results.json]
Sets: tune / holdout (sharps + look-alikes) and rehearsal (types must equal the "expect" counts).
Photos are resolved relative to the manifest's folder and are not stored in the repo.
"""
from __future__ import annotations

import json
import sys
import time
from collections import Counter
from pathlib import Path

import httpx


def analyse(client: httpx.Client, photo: Path) -> dict:
    t0 = time.monotonic()
    r = client.post("/v1/analyses", data={"area_id": "bkk-bang-na"},
                    files={"image": (photo.name, photo.read_bytes(), "image/jpeg")})
    r.raise_for_status()
    url = r.json()["status_url"]
    while True:
        job = client.get(url).json()
        if job["status"] in ("completed", "failed"):
            job["_wall_s"] = round(time.monotonic() - t0, 1)
            return job
        time.sleep(0.5)


def main() -> int:
    manifest_path, set_name, base = Path(sys.argv[1]), sys.argv[2], sys.argv[3].rstrip("/")
    out = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else None
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))[set_name]
    root = manifest_path.parent
    client = httpx.Client(base_url=base, timeout=60)
    rows, results = [], {}
    tp = fn = fp_sharps = other_fp = img_with = img_hit = img_without = img_false = 0
    rehearsal_ok = 0
    for rel, label in manifest.items():
        job = analyse(client, root / rel)
        types = Counter(i["waste_type_code"] for i in job["items"])
        results[rel] = {"status": job["status"], "types": dict(types), "wall_s": job["_wall_s"],
                        "boxes": [[i["waste_type_code"], [round(v, 3) for v in i["bbox"]]] for i in job["items"]]}
        if "expect" in label:
            ok = job["status"] == "completed" and dict(types) == label["expect"]
            rehearsal_ok += ok
            rows.append(f"{'OK  ' if ok else 'DIFF'} {rel:45s} got={dict(types)} expect={label['expect']} {job['_wall_s']}s")
            continue
        found = types.pop("medical_sharps", 0)
        extra = sum(n for code, n in types.items() if code not in label["allowed"])
        if label["sharps"]:
            img_with += 1
            img_hit += found > 0
            tp += min(found, label["sharps"])
            fn += max(0, label["sharps"] - found)
            fp_sharps += max(0, found - label["sharps"])
        else:
            img_without += 1
            img_false += found > 0
            fp_sharps += found
        other_fp += extra
        rows.append(f"{rel:45s} sharps {found}/{label['sharps']} false_other={extra} "
                    f"other={dict(types)} {job['_wall_s']}s")
    print("\n".join(rows))
    if set_name == "rehearsal":
        print(f"SUMMARY rehearsal unchanged {rehearsal_ok}/{len(manifest)}")
    else:
        print(f"SUMMARY {set_name}: sharps items {tp}/{tp + fn} found, photos with sharps hit {img_hit}/{img_with}, "
              f"extra sharps {fp_sharps}, look-alike photos called sharps {img_false}/{img_without}, "
              f"other false items {other_fp}")
    if out:
        Path(out).write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
