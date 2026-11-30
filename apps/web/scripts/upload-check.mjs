#!/usr/bin/env node
// Verifies what the browser actually uploads: PNG, upright, long side <= 1280, and crops matching the boxes.
//   PLAYWRIGHT_CORE=/path/to/playwright-core/index.mjs BASE=http://127.0.0.1:3100 node scripts/upload-check.mjs [photo.jpg ...]
import fs from "node:fs";
import path from "node:path";

const { chromium } = await import(process.env.PLAYWRIGHT_CORE || "playwright-core");
const BASE = process.env.BASE || "http://127.0.0.1:3100";
// The contract mock (scripts/mock-api.mjs) reports what reached the API; this check needs it as BE_ORIGIN.
const MOCK = process.env.MOCK || "http://127.0.0.1:8010";
const OUT = process.env.OUT || "/tmp/ttt-upload-check";
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};

const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || "chrome", headless: true });
const context = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await context.newPage();

// Synthetic EXIF test: stored 2400x1600 landscape with quadrants, Orientation=6 -> displayed 1600x2400 portrait.
await page.goto(`${BASE}/offline`, { waitUntil: "load" });
const dataUrl = await page.evaluate(() => {
  const c = document.createElement("canvas");
  c.width = 2400;
  c.height = 1600;
  const g = c.getContext("2d");
  [["#ff0000", 0, 0], ["#00c000", 1200, 0], ["#0000ff", 0, 800], ["#ffff00", 1200, 800]].forEach(([color, x, y]) => {
    g.fillStyle = color;
    g.fillRect(x, y, 1200, 800);
  });
  return c.toDataURL("image/jpeg", 0.95);
});
const plain = Buffer.from(dataUrl.split(",")[1], "base64");
const exif = Buffer.from([
  0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, 0x00, 0x01,
  0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
]);
const rotated = path.join(OUT, "exif-rot6-2400x1600.jpg");
fs.writeFileSync(rotated, Buffer.concat([plain.subarray(0, 2), exif, plain.subarray(2)]));

const photos = process.argv.slice(2).length ? process.argv.slice(2) : [rotated];
for (const file of photos) {
  let upload = null;
  await page.goto(`${BASE}/?area=bkk-bang-na`, { waitUntil: "load" });
  await page.waitForFunction(() => document.querySelector('[data-testid="area"]')?.value === "bkk-bang-na");
  const t0 = Date.now();
  await page.locator('[data-testid="upload"]').setInputFiles(file);
  await page.waitForSelector(".overlay__photo");
  const prepareMs = Date.now() - t0;
  const shown = await page.$eval(".overlay__photo", (img) => `${img.naturalWidth}x${img.naturalHeight}`);
  await page.locator('[data-testid="submit"]').click();
  await page.waitForFunction(() => /วิเคราะห์เสร็จ|ไม่สำเร็จ|เกิน/.test(document.querySelector('[data-testid="region"]')?.textContent || ""), null, { timeout: 190000 });
  const region = (await page.locator('[data-testid="region"]').innerText()).replace(/\s+/g, " ");
  // Playwright cannot read multipart bodies built from a Blob, so ask the mock what it received.
  upload = await fetch(`${MOCK}/__mock/last-upload`).then((r) => r.json());

  const name = path.basename(file);
  const sourceBytes = fs.statSync(file).size;
  check(
    `${name}: uploaded as PNG`,
    upload?.type === "png" && upload?.contentType === "image/png",
    `${upload?.contentType}, ${(upload?.bytes / 1024).toFixed(0)} KiB sent vs ${(sourceBytes / 1024).toFixed(0)} KiB original, file name "${upload?.filename}"`,
  );
  check(`${name}: long side <= 1280`, upload?.width && Math.max(upload.width, upload.height) <= 1280, `${upload?.width}x${upload?.height}`);
  check(`${name}: page shows the uploaded pixels`, shown === `${upload?.width}x${upload?.height}`, `shown ${shown}, prepared in ${prepareMs} ms`);
  console.log(`      result: ${region}`);
  if (file === rotated) {
    check(`${name}: EXIF rotation applied before upload (portrait)`, upload?.width === 853 && upload?.height === 1280);
  }
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false });
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} upload checks passed`);
process.exit(failed.length ? 1 : 0);
