import assert from "node:assert/strict";
import test from "node:test";
import {
  directionsUrl,
  estimateDistrict,
  formatKm,
  haversineKm,
  nearestByCentroid,
  nearestPoints,
  normalizeDistrict,
  sameDistrict,
  searchKey,
  suggestArea,
} from "../lib/geo.ts";

const OFFICES = [
  { district_th: "คลองเตย", lat: 13.708275, lng: 100.58369 },
  { district_th: "บางนา", lat: 13.682221, lng: 100.589437 },
  { district_th: "บางแค", lat: 13.696257, lng: 100.409208 },
];
const AREAS = [
  { area_id: "bkk-bang-khae", district_th: "เขตบางแค", centroid: { lat: 13.711, lng: 100.392 } },
  { area_id: "bkk-bang-na", district_th: "เขตบางนา", centroid: { lat: 13.668, lng: 100.605 } },
  { area_id: "bkk-prawet", district_th: "เขตประเวศ", centroid: { lat: 13.717, lng: 100.694 } },
];
const BITEC = { lat: 13.66947, lng: 100.6078546 };
const KHLONG_TOEI = { lat: 13.7105, lng: 100.5852 };

test("district is estimated from the nearest district office", () => {
  assert.equal(estimateDistrict(OFFICES, BITEC).district, "บางนา");
  assert.equal(estimateDistrict(OFFICES, KHLONG_TOEI).district, "คลองเตย");
  // Chiang Mai is far from every office: outside Bangkok
  const far = estimateDistrict(OFFICES, { lat: 18.79, lng: 98.98 });
  assert.equal(far.district, null);
  assert.ok(far.officeKm > 500);
});

test("suggested area is the person's own district when it is a service area", () => {
  const s = suggestArea(AREAS, OFFICES, BITEC);
  assert.equal(s.area.area_id, "bkk-bang-na");
  assert.equal(s.inServiceArea, true);
});

test("outside the service areas, the nearest one is suggested and flagged", () => {
  const s = suggestArea(AREAS, OFFICES, KHLONG_TOEI);
  assert.equal(s.guess.district, "คลองเตย");
  assert.equal(s.inServiceArea, false);
  assert.equal(s.area.area_id, "bkk-bang-na");
  assert.ok(s.areaKm > 3 && s.areaKm < 8, `got ${s.areaKm}`);
});

test("nearestPoints keeps the radius, a minimum and a maximum, nearest first", () => {
  const points = [
    { id: "a", lat: 13.711, lng: 100.586 },
    { id: "b", lat: 13.75, lng: 100.6 },
    { id: "c", lat: 13.9, lng: 100.6 },
    { id: "d", lat: 13.7106, lng: 100.5853 },
  ];
  const within1 = nearestPoints(points, KHLONG_TOEI, { radiusKm: 1, min: 0, max: 10 });
  assert.deepEqual(within1.map((p) => p.id), ["d", "a"]);
  const atLeast3 = nearestPoints(points, KHLONG_TOEI, { radiusKm: 1, min: 3, max: 10 });
  assert.deepEqual(atLeast3.map((p) => p.id), ["d", "a", "b"]);
  assert.ok(atLeast3[0].distanceKm <= atLeast3[1].distanceKm);
  assert.equal(nearestPoints(points, KHLONG_TOEI, { radiusKm: 100, min: 0, max: 2 }).length, 2);
});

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
