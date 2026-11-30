from __future__ import annotations

from collections import Counter


def test_all_points_with_source_and_kind(client):
    body = client.get("/v1/map-points").json()
    counts = Counter(p["kind"] for p in body["points"])
    assert counts == {"district_office": 50, "material_site": 147, "demo_dropoff": 15, "operator": 1,
                      "hazardous_point": 1510}
    assert body["counts"] == dict(counts)
    for p in body["points"]:
        assert isinstance(p["lat"], float) and isinstance(p["lng"], float)
        if p["kind"] == "demo_dropoff":
            assert p["is_demo"] is True and p["source_url"] is None and p["directions_label_th"] == "ดูเส้นทางสาธิต"
        else:
            assert p["is_demo"] is False and p["source_url"].startswith("https://") and p["directions_label_th"] == "เส้นทาง"
    ais = next(p for p in body["points"] if p["kind"] == "operator")
    assert ais["accepts"] == [{"waste_type_code": "battery_lithium", "conditions": ["normal", "swollen"]}]


def test_area_and_kind_filters(client):
    bang_na = client.get("/v1/map-points", params={"area_id": "bkk-bang-na"}).json()
    assert bang_na["points"] and {p["area_id"] for p in bang_na["points"]} == {"bkk-bang-na"}
    assert bang_na["counts"]["demo_dropoff"] == 4 and bang_na["counts"]["material_site"] == 3
    assert bang_na["counts"]["district_office"] == 1 and bang_na["counts"]["operator"] == 0
    only = client.get("/v1/map-points", params=[("kind", "demo_dropoff"), ("kind", "operator")]).json()
    assert set(only["counts"]) == {"demo_dropoff", "operator"} and len(only["points"]) == 16
    assert client.get("/v1/map-points", params={"area_id": "mars"}).status_code == 422
    assert client.get("/v1/map-points", params={"kind": "spaceport"}).status_code == 422


def test_district_offices_not_duplicated_from_pcd(client):
    pts = client.get("/v1/map-points").json()["points"]
    office_names = {p["name_th"] for p in pts if p["kind"] == "district_office"}
    assert not any(p["kind"] == "hazardous_point" and p["name_th"] in office_names for p in pts)


def test_map_points_do_not_change_item_eligibility(client):
    # PCD points are display only: swollen lithium in Nong Khaem still has no eligible drop-off.
    r = client.get("/v1/dropoffs", params={"area_id": "bkk-nong-khaem", "waste_type_code": "battery_lithium",
                                           "condition": "swollen"}).json()
    assert r["items"] == [] and r["empty"] is True
