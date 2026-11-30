import assert from "node:assert/strict";
import test from "node:test";
import { boxFromCorners, boxLargeEnough, cropLayout, isValidBox, normalizedPoint } from "../lib/bbox.ts";

test("two taps in any order give [left, top, right, bottom]", () => {
  assert.deepEqual(boxFromCorners({ x: 0.8, y: 0.9 }, { x: 0.2, y: 0.1 }), [0.2, 0.1, 0.8, 0.9]);
  assert.deepEqual(boxFromCorners({ x: 0.2, y: 0.9 }, { x: 0.8, y: 0.1 }), [0.2, 0.1, 0.8, 0.9]);
});

test("corners are clamped to the image", () => {
  assert.deepEqual(boxFromCorners({ x: -0.2, y: 0.5 }, { x: 1.3, y: 1.2 }), [0, 0.5, 1, 1]);
});

test("validity matches the contract: 4 numbers in 0..1 with positive width and height", () => {
  assert.equal(isValidBox([0.1, 0.1, 0.5, 0.5]), true);
  assert.equal(isValidBox([0.5, 0.1, 0.5, 0.5]), false);
  assert.equal(isValidBox([0.1, 0.6, 0.5, 0.5]), false);
  assert.equal(isValidBox([0.1, 0.1, 1.2, 0.5]), false);
  assert.equal(isValidBox([0.1, 0.1, 0.5]), false);
  assert.equal(isValidBox(["0.1", 0.1, 0.5, 0.5]), false);
});

test("tiny boxes are rejected before sending", () => {
  assert.equal(boxLargeEnough([0.1, 0.1, 0.105, 0.5]), false);
  assert.equal(boxLargeEnough([0.1, 0.1, 0.2, 0.2]), true);
});

test("normalized tap point inside the photo element", () => {
  const rect = { left: 10, top: 20, width: 200, height: 100 };
  assert.deepEqual(normalizedPoint(110, 70, rect), { x: 0.5, y: 0.5 });
  assert.deepEqual(normalizedPoint(0, 500, rect), { x: 0, y: 1 });
});

test("crop keeps the region's real aspect ratio on a portrait photo", () => {
  // 1125 x 1500 portrait, region 30% x 20% -> 337.5 x 300 source px
  const layout = cropLayout([0.1, 0.2, 0.4, 0.4], { width: 1125, height: 1500 }, 104, 104);
  assert.equal(layout.sourceWidth, 338);
  assert.equal(layout.sourceHeight, 300);
  assert.ok(Math.abs(layout.width / layout.height - 337.5 / 300) < 0.02);
  assert.ok(layout.width <= 104 && layout.height <= 104);
  // The full image is scaled so the region fills the frame exactly.
  assert.ok(Math.abs(layout.imageWidth - 100 / 0.3) < 1e-9);
  assert.ok(Math.abs(layout.imageLeft - (-0.1 / 0.3) * 100) < 1e-9);
  assert.ok(Math.abs(layout.imageTop - (-0.2 / 0.2) * 100) < 1e-9);
});

test("crop on a landscape photo with a tall region is limited by height", () => {
  const layout = cropLayout([0.5, 0, 0.6, 1], { width: 1600, height: 900 }, 104, 104);
  assert.equal(layout.height, 104);
  assert.ok(Math.abs(layout.width / layout.height - 160 / 900) < 0.02);
});

test("two items at different places get different crop offsets", () => {
  const a = cropLayout([0.06, 0.52, 0.4, 0.93], { width: 800, height: 1200 }, 104, 104);
  const b = cropLayout([0.66, 0.68, 0.94, 0.95], { width: 800, height: 1200 }, 104, 104);
  assert.notEqual(a.imageLeft, b.imageLeft);
  assert.notEqual(a.imageTop, b.imageTop);
});
