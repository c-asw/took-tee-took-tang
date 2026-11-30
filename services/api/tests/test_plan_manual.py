from __future__ import annotations

import uuid

from conftest import analyse, det


def test_plan_groups_bins_questions_stops_and_recycling(client, ollama):
    job = analyse(client, ollama, [det(
        ("plastic_bottle", [10, 10, 200, 400]),
        ("aluminum_can", [300, 10, 500, 300]),
        ("fruit_peel", [600, 10, 900, 300]),
        ("battery_lithium", [10, 600, 200, 900]),
        ("mobile_phone", [300, 600, 500, 900]),
        ("battery_unknown", [600, 600, 700, 900]),
    )], area_id="bkk-bang-na")
    aid = job["analysis_id"]
    by_code = {i["waste_type_code"]: i["item_id"] for i in job["items"]}
    plan = client.get(f"/v1/analyses/{aid}/plan").json()
    assert set(plan) >= {"stops", "bins", "needs_answer", "unmatched", "recycling_options"}
    assert {b["bin_code"]: b["item_ids"] for b in plan["bins"]} == {
        "green": [by_code["fruit_peel"]], "yellow": [by_code["plastic_bottle"], by_code["aluminum_can"]]}
    assert set(plan["needs_answer"]) == {by_code["battery_lithium"], by_code["mobile_phone"], by_code["battery_unknown"]}
    assert plan["stops"] == []
    opts = plan["recycling_options"]
    assert opts and all(o["source_url"] and o["project"] and o["lat"] and o["lng"] for o in opts)
    for o in opts:
        for iid in o["item_ids"]:
            mat = "พลาสติก" if iid == by_code["plastic_bottle"] else "โลหะ"
            assert mat in o["materials_th"]

    # both hazardous items confirmed normal -> one shared stop that accepts both
    for code in ("battery_lithium", "mobile_phone"):
        client.patch(f"/v1/analyses/{aid}/items/{by_code[code]}", json={"action": "set_condition", "condition": "normal"})
    plan = client.get(f"/v1/analyses/{aid}/plan").json()
    assert [s["point_id"] for s in plan["stops"]] == ["dp-bang-na-ewaste"]
    assert set(plan["stops"][0]["item_ids"]) == {by_code["battery_lithium"], by_code["mobile_phone"]}
    assert plan["needs_answer"] == [by_code["battery_unknown"]]

    # other/unknown chemistry is neither a bin, a stop nor a question
    client.patch(f"/v1/analyses/{aid}/items/{by_code['battery_unknown']}",
                 json={"action": "set_type", "waste_type_code": "battery_other_unknown"})
    plan = client.get(f"/v1/analyses/{aid}/plan").json()
    assert plan["needs_answer"] == [] and plan["unmatched"] == [by_code["battery_unknown"]]


def test_plan_unmatched_when_no_point_in_area(client, ollama):
    job = analyse(client, ollama, [det(("battery_lithium", [10, 600, 200, 900]))], area_id="bkk-nong-khaem")
    aid, iid = job["analysis_id"], job["items"][0]["item_id"]
    client.patch(f"/v1/analyses/{aid}/items/{iid}", json={"action": "set_condition", "condition": "swollen"})
    plan = client.get(f"/v1/analyses/{aid}/plan").json()
    assert plan["unmatched"] == [iid] and plan["stops"] == []
    assert plan["unmatched_details"][0]["condition"] == "swollen"
    assert client.get("/v1/analyses/nope/plan").status_code == 404


def test_manual_item_idempotent_and_validated(client, ollama):
    job = analyse(client, ollama, [det()])  # empty result still allows adding missed items
    aid = job["analysis_id"]
    cu = str(uuid.uuid4())
    url = f"/v1/analyses/{aid}/manual-items/{cu}"
    body = {"waste_type_code": "plastic_bottle", "bbox": [0.1, 0.2, 0.4, 0.8]}
    first = client.put(url, json=body)
    again = client.put(url, json=body)
    assert first.status_code == again.status_code == 200
    assert first.json() == again.json()
    item = first.json()
    assert item["origin"] == "user" and item["origin_label_th"] == "ผู้ใช้เพิ่ม"
    assert item["guidance"]["bin_code"] == "yellow"
    after = client.get(f"/v1/analyses/{aid}").json()
    assert len(after["items"]) == 1 and after["model_items"] == 0 and after["user_items"] == 1
    plan = client.get(f"/v1/analyses/{aid}/plan").json()
    assert plan["bins"] == [{"bin_code": "yellow", "item_ids": [item["item_id"]], "label_th": plan["bins"][0]["label_th"]}]

    # user-added battery still goes through the same questions
    cu2 = str(uuid.uuid4())
    bat = client.put(f"/v1/analyses/{aid}/manual-items/{cu2}",
                     json={"waste_type_code": "battery_lithium", "bbox": [0.5, 0.5, 0.6, 0.7]}).json()
    assert bat["guidance"]["kind"] == "needs_answer"
    client.patch(f"/v1/analyses/{aid}/items/{bat['item_id']}", json={"action": "set_condition", "condition": "swollen"})
    # retry with the same UUID after commit must not wipe the confirmed condition
    retry = client.put(f"/v1/analyses/{aid}/manual-items/{cu2}",
                       json={"waste_type_code": "battery_lithium", "bbox": [0.5, 0.5, 0.6, 0.7]}).json()
    assert retry["condition"] == "swollen"
    assert len(client.get(f"/v1/analyses/{aid}").json()["items"]) == 2

    bad = [
        {"waste_type_code": "plastic_bottle", "bbox": [0.4, 0.2, 0.1, 0.8]},
        {"waste_type_code": "plastic_bottle", "bbox": [0.1, 0.2, 0.1, 0.8]},
        {"waste_type_code": "plastic_bottle", "bbox": [0.1, 0.2, 1.4, 0.8]},
        {"waste_type_code": "plastic_bottle", "bbox": [0.1, 0.2, 0.4]},
        {"waste_type_code": "rocket", "bbox": [0.1, 0.2, 0.4, 0.8]},
        {"waste_type_code": "plastic_bottle", "bbox": [0.1, 0.2, 0.4, 0.8], "extra": 1},
    ]
    for b in bad:
        assert client.put(f"/v1/analyses/{aid}/manual-items/{uuid.uuid4()}", json=b).status_code == 422, b
    assert client.put(f"/v1/analyses/{aid}/manual-items/not-a-uuid", json=body).status_code == 422
    assert client.put(f"/v1/analyses/nope/manual-items/{uuid.uuid4()}", json=body).status_code == 404


def test_manual_item_requires_completed_job(client, ollama):
    import httpx
    job = analyse(client, ollama, [httpx.ConnectError("down")])
    r = client.put(f"/v1/analyses/{job['analysis_id']}/manual-items/{uuid.uuid4()}",
                   json={"waste_type_code": "food_waste", "bbox": [0.1, 0.1, 0.5, 0.5]})
    assert r.status_code == 409
