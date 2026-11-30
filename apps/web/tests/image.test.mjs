import assert from "node:assert/strict";
import test from "node:test";
import { fitWithin, isHeic, UPLOAD_MAX_SIDE } from "../lib/image.ts";

test("phone photos fit inside 1280 x 1280 and keep their aspect ratio", () => {
  assert.deepEqual(fitWithin(4032, 3024), { width: 1280, height: 960, scale: 1280 / 4032 });
  assert.deepEqual(fitWithin(3024, 4032), { width: 960, height: 1280, scale: 1280 / 4032 });
  assert.equal(fitWithin(6000, 6000).width, 1280);
  assert.equal(fitWithin(6000, 6000).height, 1280);
  assert.equal(UPLOAD_MAX_SIDE, 1280);
});

test("small photos are never upscaled", () => {
  assert.deepEqual(fitWithin(800, 1200), { width: 800, height: 1200, scale: 1 });
});

test("very thin images keep at least one pixel", () => {
  const fitted = fitWithin(20000, 10);
  assert.equal(fitted.width, 1280);
  assert.equal(fitted.height, 1);
});

test("HEIC is recognised by type or by extension", () => {
  assert.equal(isHeic({ type: "image/heic", size: 1 }), true);
  assert.equal(isHeic({ type: "image/heif", size: 1 }), true);
  assert.equal(isHeic({ type: "", size: 1, name: "IMG_0001.HEIC" }), true);
  assert.equal(isHeic({ type: "image/jpeg", size: 1, name: "a.jpg" }), false);
});
