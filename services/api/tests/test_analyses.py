from __future__ import annotations

import httpx

from conftest import analyse, det, jpeg_bytes


def test_ready_reports_model(client, ollama):
    body = client.get("/health/ready").json()
    assert body == {"ready": True, "search_available": True, "model_available": True,
                    "model": "qwen3-vl:4b-instruct-q4_K_M"}


def test_reference_endpoints(client):
    areas = client.get("/v1/areas").json()["items"]
    assert {a["area_id"] for a in areas} == {"bkk-bang-khae", "bkk-nong-khaem", "bkk-bang-na", "bkk-prawet",
                                            "bkk-bang-khen"}
    codes = [w["waste_type_code"] for w in client.get("/v1/waste-types").json()["items"]]
    assert "battery_other_unknown" in codes and len(codes) == 13
    offices = client.get("/v1/directory").json()["points"]
    assert len(offices) == 50 and all(o["type"] == "district_office" and o["source_url"] for o in offices)
    sites = client.get("/v1/material-sites").json()["points"]
    assert sites and all(s["type"] == "material_site" and s["source_url"] and s["is_demo"] is False for s in sites)


def test_upload_poll_and_bbox_normalized_once(client, ollama):
    job = analyse(client, ollama, [det(("plastic_bottle", [100, 200, 300, 700]),
                                       ("aluminum_can", [500, 100, 800, 400]))])
    assert job["status"] == "completed"
    assert [i["bbox"] for i in job["items"]] == [[0.5, 0.1, 0.8, 0.4], [0.1, 0.2, 0.3, 0.7]]
    assert all(i["origin"] == "model" and i["condition"] is None for i in job["items"])
    assert {i["guidance"]["bin_code"] for i in job["items"]} == {"yellow"}
    req = ollama.requests[0]
    assert req["options"]["temperature"] == 0 and req["format"]["required"] == ["items", "scene_objects"]
    assert req["messages"][0]["content"].startswith("Inspect the photograph")


def test_model_condition_is_discarded_and_invalid_boxes_dropped(client, ollama):
    raw = {"items": [{"waste_type_code": "battery_lithium", "bbox": [10, 10, 400, 400], "condition": "swollen"},
                     {"waste_type_code": "food_waste", "bbox": [500, 500, 500, 900]}],
           "scene_objects": []}
    job = analyse(client, ollama, [raw])
    assert len(job["items"]) == 1
    item = job["items"][0]
    assert item["condition"] is None and item["guidance"]["kind"] == "needs_answer"
    assert item["question"]["key"] == "condition"


def test_empty_scene_is_completed_not_failed(client, ollama):
    job = analyse(client, ollama, [det()])
    assert job["status"] == "completed" and job["items"] == []


def test_model_unreachable_is_failed_retryable(client, ollama):
    job = analyse(client, ollama, [httpx.ConnectError("down")])
    assert job["status"] == "failed"
    assert job["error"]["retryable"] is True and job["error"]["detail"] == "ollama_unreachable"


def test_model_timeout_is_failed(client, ollama):
    job = analyse(client, ollama, [httpx.ReadTimeout("slow")])
    assert job["status"] == "failed" and job["error"]["detail"] == "model_timeout"


def test_invalid_json_retried_once_then_succeeds(client, ollama):
    job = analyse(client, ollama, ["not json", det(("snack_wrapper", [0, 0, 500, 500]))])
    assert job["status"] == "completed" and job["items"][0]["guidance"]["bin_code"] == "blue"
    assert len(ollama.requests) == 2


def test_invalid_json_twice_fails(client, ollama):
    job = analyse(client, ollama, ["nope", "{bad"])
    assert job["status"] == "failed" and job["error"]["detail"] == "model_invalid_output"


def test_exif_orientation_is_applied(client, ollama):
    job = analyse(client, ollama, [det()], image=jpeg_bytes((800, 400), exif_orientation=6))
    assert job["image"]["width"] == 400 and job["image"]["height"] == 800


def test_upload_negative_cases(client):
    assert client.post("/v1/analyses", data={"area_id": "bkk-bang-na"},
                       files={"image": ("x.jpg", b"not an image", "image/jpeg")}).status_code == 400
    assert client.post("/v1/analyses", data={"area_id": "nowhere"},
                       files={"image": ("x.jpg", jpeg_bytes(), "image/jpeg")}).status_code == 422
    assert client.post("/v1/analyses", data={"area_id": "bkk-bang-na"}).status_code == 422
    big = b"\xff" * (10 * 1024 * 1024 + 10)
    assert client.post("/v1/analyses", data={"area_id": "bkk-bang-na"},
                       files={"image": ("x.jpg", big, "image/jpeg")}).status_code == 413
    assert client.get("/v1/analyses/unknown").status_code == 404


def test_too_many_pixels_rejected(client):
    from PIL import Image
    import io
    buf = io.BytesIO()
    Image.new("L", (6000, 4100)).save(buf, format="PNG")
    resp = client.post("/v1/analyses", data={"area_id": "bkk-bang-na"},
                       files={"image": ("x.png", buf.getvalue(), "image/png")})
    assert resp.status_code == 413


def test_unknown_battery_chemistry_flow(client, ollama):
    job = analyse(client, ollama, [det(("battery_unknown", [100, 100, 300, 600]))], area_id="bkk-bang-khae")
    item = job["items"][0]
    assert item["guidance"]["kind"] == "needs_answer" and item["question"]["key"] == "chemistry"
    values = [c["value"] for c in item["question"]["choices"]]
    assert "battery_other_unknown" in values
    url = f"/v1/analyses/{job['analysis_id']}/items/{item['item_id']}"
    patched = client.patch(url, json={"action": "set_type", "waste_type_code": "battery_other_unknown"}).json()
    assert patched["waste_type_code"] == "battery_other_unknown"
    assert patched["model_waste_type_code"] == "battery_unknown"
    assert patched["guidance"] == {**patched["guidance"], "kind": "no_guidance", "bin_code": None, "question": None}
    # can be corrected later to a confirmed chemistry
    back = client.patch(url, json={"action": "set_type", "waste_type_code": "battery_alkaline"}).json()
    assert back["guidance"]["kind"] == "needs_answer" and back["question"]["key"] == "condition"


def test_patch_condition_rules(client, ollama):
    job = analyse(client, ollama, [det(("battery_lithium", [100, 100, 300, 600]),
                                       ("food_waste", [400, 400, 900, 900]))])
    aid = job["analysis_id"]
    lith = next(i for i in job["items"] if i["waste_type_code"] == "battery_lithium")
    food = next(i for i in job["items"] if i["waste_type_code"] == "food_waste")
    base = f"/v1/analyses/{aid}/items"
    ok = client.patch(f"{base}/{lith['item_id']}", json={"action": "set_condition", "condition": "swollen"})
    assert ok.status_code == 200 and ok.json()["guidance"]["kind"] == "dropoff"
    assert client.patch(f"{base}/{lith['item_id']}",
                        json={"action": "set_condition", "condition": "clean_dry"}).status_code == 422
    assert client.patch(f"{base}/{food['item_id']}",
                        json={"action": "set_condition", "condition": "normal"}).status_code == 422
    assert client.patch(f"{base}/{lith['item_id']}", json={"action": "explode"}).status_code == 422
    assert client.patch(f"{base}/nope", json={"action": "set_type", "waste_type_code": "food_waste"}).status_code == 404
    assert client.patch("/v1/analyses/nope/items/x",
                        json={"action": "set_type", "waste_type_code": "food_waste"}).status_code == 404
    # changing type resets the confirmed condition
    t = client.patch(f"{base}/{lith['item_id']}", json={"action": "set_type", "waste_type_code": "mobile_phone"}).json()
    assert t["condition"] is None and t["guidance"]["kind"] == "needs_answer"


def test_plastic_bag_condition(client, ollama):
    job = analyse(client, ollama, [det(("plastic_bag", [100, 100, 300, 600]))])
    item = job["items"][0]
    assert [c["value"] for c in item["question"]["choices"]] == ["clean_dry", "soiled"]
    url = f"/v1/analyses/{job['analysis_id']}/items/{item['item_id']}"
    soiled = client.patch(url, json={"action": "set_condition", "condition": "soiled"}).json()
    assert soiled["guidance"]["kind"] == "bin" and soiled["guidance"]["bin_code"] == "blue"
    clean = client.patch(url, json={"action": "set_condition", "condition": "clean_dry"}).json()
    assert clean["guidance"]["kind"] == "dropoff"


def test_plate_checks(client, ollama):
    # empty dishes stay empty; edible remains become one food item
    empty = analyse(client, ollama, [det(scene=[("plate", [100, 100, 900, 900])]),
                                     {"visible": "empty_dishes", "food_boxes": []}])
    assert empty["status"] == "completed" and empty["items"] == []
    food = analyse(client, ollama, [det(scene=[("plate", [100, 100, 900, 900])]),
                                    {"visible": "edible_remains", "food_boxes": [[200, 200, 400, 500], [300, 400, 500, 600]]}])
    assert [i["waste_type_code"] for i in food["items"]] == ["food_waste"]
    assert food["items"][0]["bbox"] == [0.2, 0.2, 0.5, 0.6]


def test_whole_plate_food_box_is_tightened(client, ollama):
    job = analyse(client, ollama, [det(("food_waste", [70, 70, 930, 910]), scene=[("plate", [70, 70, 930, 910])]),
                                   {"visible": "edible_remains", "food_boxes": [[100, 150, 450, 800]]}])
    assert job["items"][0]["bbox"] == [0.1, 0.15, 0.45, 0.8]


def test_battery_on_plate_rechecked(client, ollama):
    job = analyse(client, ollama, [det(("battery_unknown", [300, 300, 500, 500]), scene=[("plate", [100, 100, 900, 900])]),
                                   {"object": "tableware"}, {"visible": "empty_dishes", "food_boxes": []}])
    assert job["items"] == []


def test_single_food_crop_checked_for_peel(client, ollama):
    job = analyse(client, ollama, [det(("food_waste", [100, 100, 600, 600])), {"waste_type_code": "fruit_peel"}])
    assert job["items"][0]["waste_type_code"] == "fruit_peel"
    assert len(ollama.requests) == 2


def test_model_is_pinned_in_memory(client, ollama):
    import time
    deadline = time.monotonic() + 2
    while not ollama.warmups and time.monotonic() < deadline:
        time.sleep(0.01)
    assert ollama.warmups == [{"model": "qwen3-vl:4b-instruct-q4_K_M", "keep_alive": -1}]
    analyse(client, ollama, [det()])
    assert ollama.requests[0]["keep_alive"] == -1


def test_keep_alive_env_parsing():
    from config import _keep_alive
    assert _keep_alive("-1") == -1 and _keep_alive("30m") == "30m" and _keep_alive("0") == 0
