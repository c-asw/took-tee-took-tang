from __future__ import annotations

import uuid

from conftest import analyse, det


def test_model_can_propose_sharps(client, ollama):
    job = analyse(client, ollama, [det(("medical_sharps", [100, 300, 700, 500]))])
    assert "medical_sharps" in ollama.requests[0]["format"]["properties"]["items"]["items"]["properties"][
        "waste_type_code"]["enum"]
    item = job["items"][0]
    assert item["waste_type_code"] == "medical_sharps" and item["condition"] is None and item["question"] is None
    g = item["guidance"]
    assert g["kind"] == "dropoff" and g["bin_code"] is None and "ขยะติดเชื้อ" in g["note_th"]


def test_sharps_never_gets_a_bin_or_point(client, ollama):
    job = analyse(client, ollama, [det(("medical_sharps", [100, 300, 700, 500]), ("plastic_bottle", [700, 100, 900, 800]))],
                  area_id="bkk-bang-khae")
    aid = job["analysis_id"]
    sharps = next(i for i in job["items"] if i["waste_type_code"] == "medical_sharps")
    plan = client.get(f"/v1/analyses/{aid}/plan").json()
    assert sharps["item_id"] in plan["unmatched"]
    assert all(sharps["item_id"] not in b["item_ids"] for b in plan["bins"])
    assert all(sharps["item_id"] not in o["item_ids"] for o in plan["recycling_options"])
    assert all(sharps["item_id"] not in s["item_ids"] for s in plan["stops"])
    r = client.get("/v1/dropoffs", params={"area_id": "bkk-bang-khae", "analysis_id": aid, "item_id": sharps["item_id"],
                                           "phone_battery_confirmed": "true"}).json()
    assert r["items"] == [] and r["phone_battery_options"] == [] and r["empty"] is True
    direct = client.get("/v1/dropoffs", params={"area_id": "bkk-bang-na", "waste_type_code": "medical_sharps"}).json()
    assert direct["items"] == [] and direct["condition"] is None


def test_user_can_correct_to_and_from_sharps(client, ollama):
    job = analyse(client, ollama, [det(("plastic_bottle", [100, 100, 300, 800]))])
    aid, iid = job["analysis_id"], job["items"][0]["item_id"]
    to = client.patch(f"/v1/analyses/{aid}/items/{iid}", json={"action": "set_type", "waste_type_code": "medical_sharps"})
    assert to.status_code == 200 and to.json()["guidance"]["bin_code"] is None
    assert client.patch(f"/v1/analyses/{aid}/items/{iid}",
                        json={"action": "set_condition", "condition": "normal"}).status_code == 422
    back = client.patch(f"/v1/analyses/{aid}/items/{iid}", json={"action": "set_type", "waste_type_code": "plastic_bottle"})
    assert back.json()["guidance"]["bin_code"] == "yellow"
    manual = client.put(f"/v1/analyses/{aid}/manual-items/{uuid.uuid4()}",
                        json={"waste_type_code": "medical_sharps", "bbox": [0.5, 0.5, 0.9, 0.6]})
    assert manual.status_code == 200 and manual.json()["origin"] == "user"


def test_waste_types_lists_sharps(client):
    names = {w["waste_type_code"]: w["name_th"] for w in client.get("/v1/waste-types").json()["items"]}
    assert names["medical_sharps"] == "เข็มฉีดยาและของมีคมทางการแพทย์" and len(names) == 14
