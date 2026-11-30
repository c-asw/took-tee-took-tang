"""Validate live responses against contracts/openapi.yaml (skipped outside a checkout or without dev libs)."""
from __future__ import annotations

import uuid
from pathlib import Path

import pytest

from conftest import analyse, det

yaml = pytest.importorskip("yaml")
jsonschema = pytest.importorskip("jsonschema")

SPEC_PATH = next((p / "contracts" / "openapi.yaml" for p in Path(__file__).resolve().parents
                  if (p / "contracts" / "openapi.yaml").is_file()), None)
if SPEC_PATH is None:
    pytest.skip("contracts/openapi.yaml not found", allow_module_level=True)
SPEC = yaml.safe_load(SPEC_PATH.read_text(encoding="utf-8"))


def check(path: str, method: str, resp) -> None:
    op = SPEC["paths"][path][method]
    schema = op["responses"][str(resp.status_code)]["content"]["application/json"]["schema"]
    jsonschema.Draft202012Validator({**schema, "components": SPEC["components"]}).validate(resp.json())


def test_every_endpoint_matches_contract(client, ollama):
    check("/health/ready", "get", client.get("/health/ready"))
    check("/v1/areas", "get", client.get("/v1/areas"))
    check("/v1/waste-types", "get", client.get("/v1/waste-types"))
    check("/v1/directory", "get", client.get("/v1/directory"))
    check("/v1/material-sites", "get", client.get("/v1/material-sites"))
    check("/v1/map-points", "get", client.get("/v1/map-points"))
    check("/v1/map-points", "get", client.get("/v1/map-points", params={"area_id": "bkk-bang-khae", "kind": "operator"}))
    check("/v1/map-points", "get", client.get("/v1/map-points", params={"area_id": "nowhere"}))

    from conftest import jpeg_bytes
    post = client.post("/v1/analyses", data={"area_id": "bkk-bang-na"},
                       files={"image": ("p.jpg", b"junk", "image/jpeg")})
    check("/v1/analyses", "post", post)
    check("/v1/analyses", "post", client.post("/v1/analyses", data={"area_id": "x"},
                                              files={"image": ("p.jpg", jpeg_bytes(), "image/jpeg")}))

    job = analyse(client, ollama, [det(("battery_unknown", [100, 100, 300, 600]), ("plastic_bottle", [400, 100, 600, 700]),
                                       ("battery_lithium", [700, 100, 900, 400]),
                                       scene=[("hand", [0, 0, 300, 300])])])
    aid = job["analysis_id"]
    check("/v1/analyses/{analysis_id}", "get", client.get(f"/v1/analyses/{aid}"))
    check("/v1/analyses/{analysis_id}", "get", client.get("/v1/analyses/nope"))
    items = {i["waste_type_code"]: i["item_id"] for i in job["items"]}
    p = "/v1/analyses/{analysis_id}/items/{item_id}"
    check(p, "patch", client.patch(f"/v1/analyses/{aid}/items/{items['battery_unknown']}",
                                   json={"action": "set_type", "waste_type_code": "battery_other_unknown"}))
    check(p, "patch", client.patch(f"/v1/analyses/{aid}/items/{items['battery_lithium']}",
                                   json={"action": "set_condition", "condition": "swollen"}))
    check(p, "patch", client.patch(f"/v1/analyses/{aid}/items/zzz",
                                   json={"action": "set_condition", "condition": "swollen"}))
    check(p, "patch", client.patch(f"/v1/analyses/{aid}/items/{items['battery_lithium']}", json={"action": "?"}))
    m = "/v1/analyses/{analysis_id}/manual-items/{client_uuid}"
    check(m, "put", client.put(f"/v1/analyses/{aid}/manual-items/{uuid.uuid4()}",
                               json={"waste_type_code": "food_waste", "bbox": [0.1, 0.1, 0.3, 0.3]}))
    check(m, "put", client.put(f"/v1/analyses/{aid}/manual-items/{uuid.uuid4()}",
                               json={"waste_type_code": "food_waste", "bbox": [0.3, 0.1, 0.1, 0.3]}))
    check("/v1/analyses/{analysis_id}/plan", "get", client.get(f"/v1/analyses/{aid}/plan"))
    check("/v1/analyses/{analysis_id}", "get", client.get(f"/v1/analyses/{aid}"))
    d = "/v1/dropoffs"
    check(d, "get", client.get(d, params={"area_id": "bkk-bang-na", "analysis_id": aid,
                                          "item_id": items["battery_lithium"]}))
    check(d, "get", client.get(d, params={"area_id": "bkk-bang-khae", "waste_type_code": "battery_lithium",
                                          "condition": "swollen", "phone_battery_confirmed": "true"}))
    check(d, "get", client.get(d, params={"area_id": "bkk-bang-na", "name": "บางนา"}))
    check(d, "get", client.get(d, params={"area_id": "bkk-bang-na", "waste_type_code": "battery_lithium"}))

    failed = analyse(client, ollama, ["bad", "bad"])
    check("/v1/analyses/{analysis_id}", "get", client.get(f"/v1/analyses/{failed['analysis_id']}"))
    check(m, "put", client.put(f"/v1/analyses/{failed['analysis_id']}/manual-items/{uuid.uuid4()}",
                               json={"waste_type_code": "food_waste", "bbox": [0.1, 0.1, 0.3, 0.3]}))
