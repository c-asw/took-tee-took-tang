#!/usr/bin/env python3
"""Live contract check: drive a running API with a real photo and validate every response against
contracts/openapi.yaml. Needs httpx, pyyaml, jsonschema (services/api/.venv after `pip install pyyaml jsonschema`).

Usage:
  services/api/.venv/bin/python tools/contract_smoke.py <photo.jpg> [base_url]
base_url: BE direct (default http://127.0.0.1:8000), e.g. http://<BE-Tailscale-IP>:8000,
          or through the web proxy, e.g. http://127.0.0.1:3000/api
"""
from __future__ import annotations

import sys
import time
import uuid
from pathlib import Path

import httpx
import jsonschema
import yaml

ROOT = Path(__file__).resolve().parent.parent
SPEC = yaml.safe_load((ROOT / "contracts" / "openapi.yaml").read_text(encoding="utf-8"))
results: list[tuple[bool, str]] = []


def check(path: str, method: str, resp: httpx.Response, expect: int) -> dict:
    label = f"{method.upper()} {resp.request.url.path}?{resp.request.url.query.decode()} -> {resp.status_code}"
    try:
        assert resp.status_code == expect, f"expected {expect}"
        schema = SPEC["paths"][path][method]["responses"][str(expect)]["content"]["application/json"]["schema"]
        body = resp.json()
        jsonschema.Draft202012Validator({**schema, "components": SPEC["components"]}).validate(body)
        results.append((True, label))
        return body
    except (AssertionError, jsonschema.ValidationError, ValueError, KeyError) as exc:
        msg = getattr(exc, "message", str(exc))
        results.append((False, f"{label}: {msg[:200]}"))
        return {}


def main() -> int:
    photo = Path(sys.argv[1])
    base = (sys.argv[2] if len(sys.argv) > 2 else "http://127.0.0.1:8000").rstrip("/")
    c = httpx.Client(base_url=base, timeout=30)
    ready = check("/health/ready", "get", c.get("/health/ready"), 200)
    check("/v1/areas", "get", c.get("/v1/areas"), 200)
    check("/v1/waste-types", "get", c.get("/v1/waste-types"), 200)
    check("/v1/directory", "get", c.get("/v1/directory"), 200)
    check("/v1/material-sites", "get", c.get("/v1/material-sites"), 200)
    if "/v1/map-points" in SPEC["paths"]:
        check("/v1/map-points", "get", c.get("/v1/map-points"), 200)
        check("/v1/map-points", "get", c.get("/v1/map-points", params={"area_id": "bkk-bang-na"}), 200)
        check("/v1/map-points", "get", c.get("/v1/map-points", params={"area_id": "nowhere"}), 422)
    check("/v1/analyses", "post", c.post("/v1/analyses", data={"area_id": "bkk-bang-na"},
                                         files={"image": ("x.jpg", b"not an image", "image/jpeg")}), 400)
    check("/v1/analyses", "post", c.post("/v1/analyses", data={"area_id": "nowhere"},
                                         files={"image": (photo.name, photo.read_bytes(), "image/jpeg")}), 422)
    check("/v1/analyses/{analysis_id}", "get", c.get("/v1/analyses/does-not-exist"), 404)

    t0 = time.monotonic()
    created = check("/v1/analyses", "post", c.post("/v1/analyses", data={"area_id": "bkk-bang-na"},
                                                   files={"image": (photo.name, photo.read_bytes(), "image/jpeg")}), 202)
    if not created:
        return report(ready)
    job = {}
    while time.monotonic() - t0 < 180:
        job = c.get(created["status_url"]).json()
        if job["status"] in ("completed", "failed"):
            break
        time.sleep(0.5)
    job = check("/v1/analyses/{analysis_id}", "get", c.get(created["status_url"]), 200)
    print(f"analysis {job.get('status')} in {time.monotonic() - t0:.1f}s, items="
          f"{[i['waste_type_code'] for i in job.get('items', [])]}")
    aid = created["analysis_id"]
    if job.get("status") != "completed":
        return report(ready)

    manual = f"/v1/analyses/{aid}/manual-items/{uuid.uuid4()}"
    body = {"waste_type_code": "battery_lithium", "bbox": [0.05, 0.05, 0.2, 0.2]}
    m = "/v1/analyses/{analysis_id}/manual-items/{client_uuid}"
    first = check(m, "put", c.put(manual, json=body), 200)
    again = check(m, "put", c.put(manual, json=body), 200)
    if first and first != again:
        results.append((False, "PUT manual item retry returned a different item"))
    check(m, "put", c.put(f"/v1/analyses/{aid}/manual-items/{uuid.uuid4()}",
                          json={**body, "bbox": [0.3, 0.1, 0.1, 0.4]}), 422)
    p = "/v1/analyses/{analysis_id}/items/{item_id}"
    iid = first.get("item_id", "missing")
    check("/v1/dropoffs", "get", c.get("/v1/dropoffs", params={"area_id": "bkk-bang-na", "analysis_id": aid,
                                                               "item_id": iid}), 422)
    check(p, "patch", c.patch(f"/v1/analyses/{aid}/items/{iid}",
                              json={"action": "set_condition", "condition": "swollen"}), 200)
    check(p, "patch", c.patch(f"/v1/analyses/{aid}/items/{iid}",
                              json={"action": "set_condition", "condition": "clean_dry"}), 422)
    check(p, "patch", c.patch(f"/v1/analyses/{aid}/items/nope",
                              json={"action": "set_type", "waste_type_code": "food_waste"}), 404)
    drops = check("/v1/dropoffs", "get", c.get("/v1/dropoffs", params={"area_id": "bkk-bang-na", "analysis_id": aid,
                                                                       "item_id": iid}), 200)
    print(f"swollen lithium bang-na -> {[pt['point_id'] for pt in drops.get('items', [])]}")
    check("/v1/dropoffs", "get", c.get("/v1/dropoffs", params={"area_id": "bkk-bang-na", "name": "บางนา"}), 200)
    plan = check("/v1/analyses/{analysis_id}/plan", "get", c.get(f"/v1/analyses/{aid}/plan"), 200)
    print(f"plan bins={[(b['bin_code'], b['item_ids']) for b in plan.get('bins', [])]} "
          f"stops={[s['point_id'] for s in plan.get('stops', [])]} needs={plan.get('needs_answer')} "
          f"recycling={len(plan.get('recycling_options', []))}")
    check("/v1/analyses/{analysis_id}", "get", c.get(f"/v1/analyses/{aid}"), 200)
    return report(ready)


def report(ready: dict) -> int:
    for ok, label in results:
        print(("PASS " if ok else "FAIL ") + label)
    failed = sum(1 for ok, _ in results if not ok)
    print(f"{len(results) - failed}/{len(results)} contract checks passed; model_available={ready.get('model_available')}")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
