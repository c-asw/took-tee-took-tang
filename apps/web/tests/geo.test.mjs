import assert from "node:assert/strict";
import test from "node:test";
import { directionsUrl, formatKm, haversineKm, nearestByCentroid, normalizeDistrict, sameDistrict, searchKey } from "../lib/geo.ts";

test("service area 'เขตบางนา' matches registry row 'บางนา'", () => {
  assert.equal(normalizeDistrict("เขตบางนา"), "บางนา");
  assert.equal(normalizeDistrict(" เขต บางนา "), "บางนา");
  assert.equal(sameDistrict("เขตบางนา", "บางนา"), true);
  assert.equal(sameDistrict("เขตบางแค", "บางนา"), false);
});

test("straight-line distance BITEC to the Bang Na centroid is a few hundred metres", () => {
  const km = haversineKm({ lat: 13.66947, lng: 100.6078546 }, { lat: 13.668, lng: 100.605 });
  assert.ok(km > 0.2 && km < 0.5, `got ${km}`);
  assert.equal(formatKm(0.34), "0.3 กม.");
  assert.equal(formatKm(12.6), "13 กม.");
});

test("nearest service area by centroid", () => {
  const areas = [
    { area_id: "bkk-bang-khae", centroid: { lat: 13.711, lng: 100.392 } },
    { area_id: "bkk-bang-na", centroid: { lat: 13.668, lng: 100.605 } },
  ];
  assert.equal(nearestByCentroid(areas, { lat: 13.6695, lng: 100.6079 }).area_id, "bkk-bang-na");
});

test("directions use the listed coordinates", () => {
  assert.equal(directionsUrl(13.6692, 100.6062), "https://www.google.com/maps/dir/?api=1&destination=13.6692,100.6062");
});

test("Thai search ignores spaces", () => {
  assert.equal(searchKey("สำนักงาน เขต บางนา"), "สำนักงานเขตบางนา");
  assert.ok(searchKey("ร้านรับซื้อของเก่า").includes(searchKey("รับซื้อ")));
});
