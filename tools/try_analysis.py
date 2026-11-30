#!/usr/bin/env python3
"""Upload a real photo, poll the same job and print timing + items.

Usage: services/api/.venv/bin/python tools/try_analysis.py <photo> [area_id] [base_url]
base_url defaults to http://127.0.0.1:8000 (BE direct). Use http://127.0.0.1:3000/api to go through the web proxy.
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import httpx


def main() -> int:
    photo = Path(sys.argv[1])
    area = sys.argv[2] if len(sys.argv) > 2 else "bkk-bang-na"
    base = (sys.argv[3] if len(sys.argv) > 3 else "http://127.0.0.1:8000").rstrip("/")
    t0 = time.monotonic()
    with httpx.Client(timeout=30) as client:
        resp = client.post(f"{base}/v1/analyses", data={"area_id": area},
                           files={"image": (photo.name, photo.read_bytes(), "image/jpeg")})
        print("POST", resp.status_code, resp.text[:300])
        if resp.status_code != 202:
            return 1
        status_url = base + resp.json()["status_url"]
        while True:
            job = client.get(status_url).json()
            if job["status"] in ("completed", "failed"):
                break
            if time.monotonic() - t0 > 180:
                print("gave up after 180 s")
                return 1
            time.sleep(1)
    elapsed = time.monotonic() - t0
    print(f"status={job['status']} wall={elapsed:.1f}s server_elapsed_ms={job.get('elapsed_ms')} image={job.get('image')}")
    if job.get("error"):
        print("error", job["error"])
    for item in job["items"]:
        g = item["guidance"]
        print(f"  #{item['number']} {item['item_id']} {item['waste_type_code']} bbox={[round(v, 3) for v in item['bbox']]}"
              f" kind={g['kind']} bin={g['bin_code']} q={(g['question'] or {}).get('key')}")
    print("  scene", json.dumps(job["scene_objects"]))
    print("ANALYSIS_ID", job["analysis_id"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
