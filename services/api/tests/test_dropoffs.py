from __future__ import annotations

from conftest import analyse, det


def ids(resp):
    return [p["point_id"] for p in resp.json()["items"]]


def test_swollen_lithium_bang_na_only_eligible_demo(client):
    r = client.get("/v1/dropoffs", params={"area_id": "bkk-bang-na", "waste_type_code": "battery_lithium",
                                           "condition": "swollen"})
    assert r.status_code == 200
    assert ids(r) == ["dp-demo-bang-na-special"]
    p = r.json()["items"][0]
    assert p["is_demo"] is True and p["pin_type"] == "hazardous" and p["directions_label_th"] == "ดูเส้นทางสาธิต"
    assert r.json()["phone_battery_options"] == []


def test_swollen_lithium_nong_khaem_has_no_point(client):
    r = client.get("/v1/dropoffs", params={"area_id": "bkk-nong-khaem", "waste_type_code": "battery_lithium",
                                           "condition": "swollen"})
    assert r.status_code == 200 and r.json()["items"] == [] and r.json()["empty"] is True
    assert "หนองแขม" in r.json()["note_th"]


def test_direct_get_without_condition_is_guarded(client):
    for code in ("battery_lithium", "mobile_phone", "plastic_bag", "light_bulb"):
        r = client.get("/v1/dropoffs", params={"area_id": "bkk-bang-na", "waste_type_code": code})
        assert r.status_code == 422, code
    assert client.get("/v1/dropoffs", params={"area_id": "bkk-bang-na",
                                              "waste_type_code": "battery_unknown"}).status_code == 422
    assert client.get("/v1/dropoffs", params={"area_id": "bkk-bang-na", "waste_type_code": "battery_lithium",
                                              "condition": "clean_dry"}).status_code == 422
    assert client.get("/v1/dropoffs", params={"area_id": "bkk-bang-na", "waste_type_code": "battery_lithium",
                                              "condition": "melted"}).status_code == 422
    assert client.get("/v1/dropoffs", params={"area_id": "mars"}).status_code == 422
    assert client.get("/v1/dropoffs", params={"area_id": "bkk-bang-na", "waste_type_code": "x"}).status_code == 422


def test_ais_only_when_confirmed_area_and_condition_match(client):
    base = {"area_id": "bkk-bang-khae", "waste_type_code": "battery_lithium", "condition": "swollen"}
    assert client.get("/v1/dropoffs", params=base).json()["phone_battery_options"] == []
    r = client.get("/v1/dropoffs", params={**base, "phone_battery_confirmed": "true"}).json()
    assert [o["point_id"] for o in r["phone_battery_options"]] == ["ais-the-mall-bang-kae"]
    op = r["phone_battery_options"][0]
    assert op["source_url"].startswith("https://sustainability.ais.co.th") and op["is_demo"] is False
    broken = client.get("/v1/dropoffs", params={**base, "condition": "broken", "phone_battery_confirmed": "true"})
    assert broken.json()["phone_battery_options"] == []
    other_area = client.get("/v1/dropoffs", params={**base, "area_id": "bkk-bang-na", "phone_battery_confirmed": "true"})
    assert other_area.json()["phone_battery_options"] == []
    phone = client.get("/v1/dropoffs", params={**base, "waste_type_code": "mobile_phone",
                                               "phone_battery_confirmed": "true"})
    assert phone.json()["phone_battery_options"] == []


def test_bottle_and_can_return_published_sites_with_material(client):
    bottle = client.get("/v1/dropoffs", params={"area_id": "bkk-bang-na", "waste_type_code": "plastic_bottle"}).json()
    assert bottle["items"] and all(p["is_demo"] is False and "พลาสติก" in p["materials_th"]
                                   and p["matched_materials_th"] == ["พลาสติก"] and p["source_url"]
                                   for p in bottle["items"])
    can = client.get("/v1/dropoffs", params={"area_id": "bkk-bang-na", "waste_type_code": "aluminum_can"}).json()
    assert all("โลหะ" in p["materials_th"] for p in can["items"])


def test_food_waste_has_no_dropoff(client):
    r = client.get("/v1/dropoffs", params={"area_id": "bkk-bang-na", "waste_type_code": "food_waste"}).json()
    assert r["items"] == [] and r["phone_battery_options"] == []


def test_name_search_thai_and_no_result(client):
    r = client.get("/v1/dropoffs", params={"area_id": "bkk-bang-na", "name": "จุดทดลอง"}).json()
    assert r["items"] and all("จุดทดลอง" in p["name_th"] for p in r["items"])
    none = client.get("/v1/dropoffs", params={"area_id": "bkk-bang-na", "name": "ไม่มีชื่อนี้แน่นอน"}).json()
    assert none["items"] == [] and none["empty"] is True
    browse = client.get("/v1/dropoffs", params={"area_id": "bkk-bang-na"}).json()
    assert {p["is_demo"] for p in browse["items"]} == {True, False}


def test_item_lookup_uses_job_area_and_confirmed_condition(client, ollama):
    job = analyse(client, ollama, [det(("battery_lithium", [100, 100, 300, 600]))], area_id="bkk-bang-na")
    aid, iid = job["analysis_id"], job["items"][0]["item_id"]
    q = {"area_id": "bkk-nong-khaem", "analysis_id": aid, "item_id": iid}
    assert client.get("/v1/dropoffs", params=q).status_code == 422  # condition not confirmed yet
    client.patch(f"/v1/analyses/{aid}/items/{iid}", json={"action": "set_condition", "condition": "swollen"})
    r = client.get("/v1/dropoffs", params=q).json()
    assert r["area_id"] == "bkk-bang-na" and ids_of(r) == ["dp-demo-bang-na-special"]
    assert client.get("/v1/dropoffs", params={**q, "item_id": "nope"}).status_code == 404
    assert client.get("/v1/dropoffs", params={"area_id": "bkk-bang-na", "analysis_id": aid}).status_code == 422


def test_other_unknown_battery_never_gets_destination(client, ollama):
    job = analyse(client, ollama, [det(("battery_unknown", [100, 100, 300, 600]))], area_id="bkk-bang-khae")
    aid, iid = job["analysis_id"], job["items"][0]["item_id"]
    client.patch(f"/v1/analyses/{aid}/items/{iid}",
                 json={"action": "set_type", "waste_type_code": "battery_other_unknown"})
    r = client.get("/v1/dropoffs", params={"area_id": "bkk-bang-khae", "analysis_id": aid, "item_id": iid,
                                           "phone_battery_confirmed": "true"}).json()
    assert r["items"] == [] and r["phone_battery_options"] == [] and r["guidance_kind"] == "no_guidance"


def ids_of(body):
    return [p["point_id"] for p in body["items"]]
