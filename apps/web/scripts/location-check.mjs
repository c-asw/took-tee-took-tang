#!/usr/bin/env node
// Location flows with a simulated browser position (see TESTING.md).
//   PLAYWRIGHT_CORE=/path/to/playwright-core/index.mjs BASE=http://127.0.0.1:3100 node scripts/location-check.mjs
import fs from "node:fs";
import path from "node:path";

const { chromium } = await import(process.env.PLAYWRIGHT_CORE || "playwright-core");
const BASE = process.env.BASE || "http://127.0.0.1:3100";
const OUT = process.env.OUT || "/tmp/ttt-location-check";
const PHOTO = process.env.PHOTO || path.resolve("public/samples/swollen-battery.jpg");
fs.mkdirSync(OUT, { recursive: true });

const BITEC = { latitude: 13.66947, longitude: 100.6078546, accuracy: 25 };
const KHLONG_TOEI = { latitude: 13.7105, longitude: 100.5852, accuracy: 30 };

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || "chrome", headless: true });
const phone = (geolocation, granted = true) =>
  browser.newContext({
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "th-TH",
    ...(geolocation ? { geolocation } : {}),
    permissions: granted ? ["geolocation"] : [],
  });
const text = async (locator) => ((await locator.innerText().catch(() => "")) || "").replace(/\s+/g, " ").trim();

// 1. Permission already granted at BITEC: home fills the area without a prompt.
{
  const ctx = await phone(BITEC);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`, { waitUntil: "load" });
  await page.waitForFunction(() => document.querySelector('[data-testid="area"]')?.value === "bkk-bang-na", null, { timeout: 15000 }).catch(() => undefined);
  const value = await page.locator('[data-testid="area"]').inputValue();
  const note = await text(page.locator('[data-testid="location-note"]'));
  check("granted permission at BITEC: home pre-selects เขตบางนา without a tap", value === "bkk-bang-na", note);
  check("note names the district and the accuracy", note.includes("เขตบางนา") && note.includes("ความแม่นยำ"));
  await page.locator('[data-testid="locate"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/home-bitec.png` });
  await ctx.close();
}

// 2. Khlong Toei (not a service area): tap the button, nearest service area is suggested and explained.
{
  const ctx = await phone(KHLONG_TOEI);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?area=bkk-bang-khae`, { waitUntil: "load" });
  await page.waitForFunction(() => document.querySelector('[data-testid="area"]')?.value === "bkk-bang-khae");
  await page.waitForTimeout(800);
  check(
    "a URL area is kept when the fix arrives silently",
    (await page.locator('[data-testid="area"]').inputValue()) === "bkk-bang-khae",
  );
  await page.locator('[data-testid="locate"]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="area"]')?.value === "bkk-bang-na", null, { timeout: 15000 }).catch(() => undefined);
  const note = await text(page.locator('[data-testid="location-note"]'));
  check(
    "tap in Khlong Toei: switches to the nearest service area and says why",
    (await page.locator('[data-testid="area"]').inputValue()) === "bkk-bang-na" && note.includes("เขตคลองเตย") && note.includes("ใกล้คุณที่สุดคือเขตบางนา"),
    note,
  );
  await page.locator('[data-testid="locate"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/home-khlongtoei.png` });

  // 3. Around me: points from every district, nearest first, plus the nearest office.
  await page.locator('[data-testid="near-link"]').click();
  await page.waitForURL(/\/map\?/);
  await page.waitForSelector('[data-testid="dropoff-card"]', { timeout: 20000 });
  await page.waitForSelector('[data-map-state="ready"], [data-map-state="error"], [data-map-state="unsupported"]', { timeout: 20000 });
  await page.waitForTimeout(1200);
  const scope = await page.locator('[data-testid="map-area"]').inputValue();
  const titles = await page.$$eval(".point-section__title", (els) => els.map((el) => el.textContent.replace(/\s+/g, " ").trim()));
  const districts = await page.$$eval('.point-section--registry [data-testid="dropoff-card"] .point-card__facts dd', (els) => els.map((el) => el.textContent.trim()));
  const km = await page.$$eval('.point-section--registry [data-testid="dropoff-card"]', (els) =>
    els.map((el) => Number((el.textContent.match(/ห่าง ([\d.]+) กม\./) || [])[1])),
  );
  check("/map near=1 lists the area around the person", scope === "near", `scope ${scope}; ${titles.join(" | ")}`);
  check("registry points come from the person's own district", districts.some((d) => d.startsWith("คลองเตย")), [...new Set(districts.filter((d) => !d.includes(" ")))].slice(0, 6).join(","));
  check("registry points sorted by straight-line distance with km", km.length > 0 && km.every((v, i) => Number.isFinite(v) && (i === 0 || v >= km[i - 1])), km.join(", "));
  const officeNames = await page.$$eval('.point-section--office [data-testid="dropoff-card"] .point-card__name', (els) => els.map((el) => el.textContent));
  check("nearest district office is suggested as a contact", officeNames[0] === "สำนักงานเขตคลองเตย", officeNames.join(", "));
  const nearest = page.locator('[data-testid="nearest"]');
  const nearestId = await nearest.getAttribute("data-point-id");
  check("closest drop-off point is suggested", (await nearest.count()) === 1 && nearestId, await text(nearest.locator(".nearest__name")));
  await page.locator('[data-testid="show-nearest"]').click();
  await page.waitForTimeout(700);
  const selected = page.locator(`[data-testid="dropoff-card"][data-point-id="${nearestId}"]`);
  const dir = selected.locator('[data-testid="directions"], [data-testid="demo-directions"]');
  check(
    "ดูจุดนี้ selects that point and offers directions to it",
    (await selected.evaluate((el) => el.classList.contains("is-selected"))) && (await dir.count()) === 1,
    await dir.getAttribute("href"),
  );
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: `${OUT}/map-near-khlongtoei.png` });
  await page.screenshot({ path: `${OUT}/map-near-khlongtoei-full.png`, fullPage: true });
  check("/map near has no horizontal scroll", (await page.evaluate(() => document.documentElement.scrollWidth)) === 393);
  await ctx.close();
}

// 4. Item page: area stays locked to the job, distances are from the person, mismatch is explained.
{
  const ctx = await phone(KHLONG_TOEI);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?area=bkk-bang-na`, { waitUntil: "load" });
  await page.waitForFunction(() => document.querySelector('[data-testid="area"]')?.value === "bkk-bang-na");
  await page.locator('[data-testid="upload"]').setInputFiles(PHOTO);
  await page.locator('[data-testid="submit"]').click();
  await page.waitForSelector('[data-testid="item-card"]', { timeout: 190000 });
  const card = page.locator('[data-testid="item-card"]').filter({ has: page.locator(".item-card__title", { hasText: "แบตเตอรี่ลิเธียม" }) }).first();
  if (await card.count()) {
    await card.locator(".choices button", { hasText: "บวม" }).click();
    await card.locator('[data-testid="find-dropoff"]').waitFor();
    await card.locator('[data-testid="find-dropoff"]').click();
    await page.waitForURL(/\/map\?/);
    await page.waitForSelector('[data-testid="dropoff-card"]', { timeout: 20000 });
    await page.waitForTimeout(1000);
    const chips = await text(page.locator(".mappage__chips"));
    const elsewhere = await text(page.locator('[data-testid="elsewhere"]'));
    const distance = await text(page.locator('[data-testid="dropoff-card"] .chip', { hasText: "ห่าง" }).first());
    check("item page keeps the job's district", chips.includes("เขตบางนา"), chips);
    check("item page explains the person is in another district", elsewhere.includes("เขตคลองเตย") && elsewhere.includes("เขตบางนา"), elsewhere);
    check("item page shows distance from the person", /ห่าง [\d.]+ กม\./.test(distance), distance);
    await page.screenshot({ path: `${OUT}/map-item-elsewhere.png`, fullPage: true });
  }
  await ctx.close();
}

// 5. Permission denied: plain explanation, manual choice still works.
{
  const ctx = await phone(null, false);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/map`, { waitUntil: "load" });
  await page.waitForSelector('[data-testid="dropoff-card"]', { timeout: 20000 });
  await page.locator('[data-testid="locate"]').click();
  await page.waitForSelector('[data-testid="location-problem"]', { timeout: 15000 }).catch(() => undefined);
  const problem = await text(page.locator('[data-testid="location-problem"]'));
  check("denied location: explains and keeps the district list", problem.includes("ไม่ได้รับสิทธิ์") && (await page.locator('[data-testid="dropoff-card"]').count()) > 0, problem);
  check("denied location: no 'near me' scope offered", (await page.locator('[data-testid="map-area"] option[value="near"]').count()) === 0);
  await ctx.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} location checks passed. Screenshots in ${OUT}`);
process.exit(failed.length ? 1 : 0);
