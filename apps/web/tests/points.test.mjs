import assert from "node:assert/strict";
import test from "node:test";
import { mergePoints } from "../lib/points.ts";

const fromDropoffs = {
  id: "gb-1c46b30556e3",
  source: "registry",
  pinKind: "recycling",
  isDemo: false,
  name: "กรุงเทพพาณิชย์ 46",
  lat: 13.718801,
  lng: 100.373503,
  matchedMaterials: ["พลาสติก"],
};
const fromSites = {
  ...fromDropoffs,
  matchedMaterials: undefined,
  district: "บางแค",
  project: "ร้านรับซื้อของเก่า",
  materials: ["พลาสติก", "กระดาษ", "โลหะ"],
  sourceUrl: "https://greener.bangkok.go.th/bkkzerowaste/dropoff/",
};
const fromPlan = { ...fromDropoffs, matchedMaterials: ["โลหะ"], itemIds: ["i2", "i5"] };

test("one card per id when the same registry site arrives from three endpoints", () => {
  const merged = mergePoints([fromDropoffs, fromSites, fromPlan, { ...fromDropoffs, id: "dp-other" }]);
  assert.deepEqual(merged.map((point) => point.id), ["gb-1c46b30556e3", "dp-other"]);
  const site = merged[0];
  assert.equal(site.sourceUrl, fromSites.sourceUrl);
  assert.equal(site.district, "บางแค");
  assert.deepEqual(site.materials, fromSites.materials);
  assert.deepEqual(site.matchedMaterials, ["พลาสติก", "โลหะ"]);
  assert.deepEqual(site.itemIds, ["i2", "i5"]);
});

test("first entry keeps its identity", () => {
  const merged = mergePoints([{ ...fromDropoffs, name: "A" }, { ...fromDropoffs, name: "B" }]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].name, "A");
});
