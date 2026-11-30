#!/usr/bin/env node
// Mobile UI regression check against a running production build (see TESTING.md).
// Uses playwright-core with the installed Chrome. playwright-core is not an app dependency, so point at it:
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core/index.mjs BASE=http://127.0.0.1:3100 node scripts/ui-check.mjs
// Data-dependent steps assume the contract mock (scripts/mock-api.mjs); start it with MOCK_DROP_FIRST_PUT=1
// to also prove that a lost PUT response is retried on the same client UUID without duplicating the item.

import fs from "node:fs";
import path from "node:path";

const { chromium } = await import(process.env.PLAYWRIGHT_CORE || "playwright-core");
const BASE = process.env.BASE || "http://127.0.0.1:3100";
const OUT = process.env.OUT || "/tmp/ttt-ui-check";
const PHOTO = process.env.PHOTO || path.resolve("public/samples/swollen-battery.jpg");
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || "chrome", headless: true });
const mobile = (width = 393, height = 852, extra = {}) =>
  browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "th-TH", ...extra });
const waitMap = (page) =>
  page.waitForSelector('[data-map-state="ready"], [data-map-state="error"], [data-map-state="unsupported"]', { timeout: 20000 });

// ---------- 1. First viewport at 393 and 360 ----------
for (const [w, h] of [
  [393, 852],
  [360, 740],
]) {
  const context = await mobile(w, h);
  const page = await context.newPage();
  await page.goto(`${BASE}/?area=bkk-bang-na`, { waitUntil: "load" });
  await waitMap(page);
  await page.waitForTimeout(800);
  const m = await page.evaluate(() => {
    const box = (el) => el.getBoundingClientRect();
    const buttons = [...document.querySelectorAll(".hero .photo-actions .btn")].map((b) => {
      const r = box(b);
      return { top: r.top, bottom: r.bottom, height: r.height, width: r.width, clipped: b.scrollWidth > b.clientWidth };
    });
    const cs = (sel, prop) => getComputedStyle(document.querySelector(sel))[prop];
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth,
      map: document.querySelector("[data-map-state]")?.getAttribute("data-map-state"),
      buttons,
      scanTitleTop: box(document.querySelector("#scan-title")).top,
      credit: box(document.querySelector(".map-card__credit")),
      card: box(document.querySelector(".map-card")),
      colors: [cs(".hero__line--ink", "color"), cs(".hero__line--cobalt", "color"), cs(".hero .btn--primary", "backgroundColor"), getComputedStyle(document.body).backgroundColor, cs(".scan", "backgroundColor")],
    };
  });
  check(`${w}px no horizontal scroll after map preview loads`, m.scrollWidth === w && m.innerWidth === w, `scrollWidth ${m.scrollWidth}, map ${m.map}`);
  check(`${w}px camera + picker fully in first viewport, >=44px tall`, m.buttons.length === 2 && m.buttons.every((b) => b.bottom <= h && b.height >= 44 && !b.clipped), JSON.stringify(m.buttons.map((b) => `${Math.round(b.width)}x${Math.round(b.height)}@${Math.round(b.top)}`)));
  check(`${w}px upload card heading visible in first viewport`, m.scanTitleTop < h, `top ${Math.round(m.scanTitleTop)}`);
  check(`${w}px map credit inside the tappable card`, m.credit.left >= m.card.left - 1 && m.credit.right <= m.card.right + 1);
  check(
    `${w}px computed colours match tokens`,
    JSON.stringify(m.colors) === JSON.stringify(["rgb(21, 34, 55)", "rgb(23, 70, 209)", "rgb(23, 70, 209)", "rgb(244, 237, 223)", "rgb(255, 250, 240)"]),
    m.colors.join(" | "),
  );
  await page.screenshot({ path: `${OUT}/home-${w}.png` });
  await context.close();
}

// ---------- 2. upload -> results -> select -> answer -> manual add ----------
const context = await mobile();
const page = await context.newPage();
const puts = [];
page.on("request", (req) => req.method() === "PUT" && puts.push(req.url()));
await page.goto(`${BASE}/?area=bkk-bang-na`, { waitUntil: "load" });
await page.waitForFunction(() => document.querySelector('[data-testid="area"]')?.value === "bkk-bang-na");
await page.locator('[data-testid="upload"]').setInputFiles(PHOTO);
await page.waitForSelector(".overlay__photo");
const submit = page.locator('[data-testid="submit"]');
await submit.scrollIntoViewIfNeeded();
const t0 = Date.now();
await submit.click();
await page.waitForFunction(() => /วิเคราะห์เสร็จ|ไม่สำเร็จ|เกิน/.test(document.querySelector('[data-testid="region"]')?.textContent || ""), null, { timeout: 190000 });
const seconds = ((Date.now() - t0) / 1000).toFixed(1);
const region = await page.locator('[data-testid="region"]').innerText();
check("upload -> first result through the web origin", /วิเคราะห์เสร็จ/.test(region), `${seconds}s wall clock; UI says: ${region.replace(/\s+/g, " ")}`);
const cards = await page.locator('[data-testid="item-card"]').count();
const boxes = await page.locator('[data-testid="result-box"]').count();
check("one box and one card per item", cards > 0 && cards === boxes, `${cards} cards, ${boxes} boxes`);
check("innerWidth stays 393 after scrolling to analyze", (await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth])).every((v) => v === 393));

if (boxes > 1) {
  const box = page.locator('[data-testid="result-box"]').nth(1);
  const id = await box.getAttribute("data-item-id");
  await box.click();
  await page.waitForTimeout(600);
  const selected = await page.locator(`[data-testid="item-card"][data-item-id="${id}"]`).evaluate((el) => el.classList.contains("is-selected") && el.getBoundingClientRect().top < innerHeight);
  check("tap box number -> same item card selected and in view", selected);
  await page.locator(`[data-testid="item-card"][data-item-id="${id}"] [data-testid="item-crop"]`).click();
  await page.waitForTimeout(600);
  const focused = await page.evaluate(() => ({ id: document.activeElement?.getAttribute("data-item-id"), t: document.activeElement?.getAttribute("data-testid"), top: document.activeElement?.getBoundingClientRect().top }));
  check("tap crop -> focus returns to the same box, scrolled into view", focused.id === id && focused.t === "result-box" && focused.top >= 0 && focused.top < 852);
}

const lithium = page.locator('[data-testid="item-card"]').filter({ has: page.locator(".item-card__title", { hasText: "แบตเตอรี่ลิเธียม" }) }).first();
let lithiumId = null;
if (await lithium.count()) {
  lithiumId = await lithium.getAttribute("data-item-id");
  const asked = await lithium.locator(".guide--question").count();
  check("lithium battery asks for its condition", asked === 1);
  await lithium.locator(".choices button", { hasText: "บวม" }).click();
  await page.waitForSelector(`[data-testid="item-card"][data-item-id="${lithiumId}"] [data-testid="find-dropoff"]`, { timeout: 10000 });
  check("answering swollen shows the item's own find-dropoff button", true);
}
const unknown = page.locator('[data-testid="item-card"]').filter({ has: page.locator(".item-card__title", { hasText: "ยังไม่ทราบชนิด" }) }).first();
if (await unknown.count()) {
  const uid = await unknown.getAttribute("data-item-id");
  await unknown.locator(".choices button", { hasText: "อ่านฉลากไม่ออก" }).click();
  await page.waitForFunction((i) => document.querySelector(`[data-testid="item-card"][data-item-id="${i}"] .guide--none`), uid, { timeout: 10000 });
  const card = page.locator(`[data-testid="item-card"][data-item-id="${uid}"]`);
  check(
    "unreadable cell ends the question with no bin, no drop-off button",
    (await card.locator('[data-testid="bin-icon"]').count()) === 0 && (await card.locator('[data-testid="find-dropoff"]').count()) === 0,
  );
}

// manual add over an AI box, lost response, same UUID
await page.locator('[data-testid="manual-add"]').click();
await page.waitForSelector('[data-testid="draw-layer"]');
await page.waitForTimeout(900);
const before = await page.locator('[data-testid="item-card"]').count();
const target = await page.locator('[data-testid="result-box"]').first().boundingBox();
await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
await page.waitForTimeout(150);
const layer = await page.locator('[data-testid="draw-layer"]').boundingBox();
await page.mouse.click(layer.x + layer.width * 0.97, layer.y + layer.height * 0.97);
await page.waitForTimeout(150);
check("draw mode: both taps register, first one on top of an AI box", (await page.locator(".draft-box").count()) === 1);
await page.locator('[data-testid="manual-type"]').selectOption("aluminum_can");
await page.locator('[data-testid="manual-confirm"]').click();
await page.waitForFunction((n) => document.querySelectorAll('[data-testid="item-card"]').length > n, before, { timeout: 20000 }).catch(() => undefined);
await page.waitForTimeout(800);
const after = await page.locator('[data-testid="item-card"]').count();
const userCards = await page.locator(".item-card--user").count();
check("manual item added exactly once, labelled ผู้ใช้เพิ่ม", after === before + 1 && userCards === 1, `${before} -> ${after}`);
check("every PUT attempt used the same client UUID URL", puts.length >= 1 && new Set(puts).size === 1, `${puts.length} PUT request(s)`);
check("AI count excludes the user item", /AI พบ \d+ ชิ้น/.test(await page.locator(".results__meta").innerText()) && (await page.locator(".results__meta").innerText()).includes("ผู้ใช้เพิ่ม 1 ชิ้น"));
await page.locator('[data-testid="result-box"]').first().click();
check("after draw mode, boxes select items again", (await page.locator('[data-testid="result-box"]').first().getAttribute("aria-pressed")) === "true");
await page.screenshot({ path: `${OUT}/results-393.png`, fullPage: true });

// ---------- 3. matches -> directions -> back ----------
if (lithiumId) {
  await page.locator(`[data-testid="item-card"][data-item-id="${lithiumId}"] [data-testid="find-dropoff"]`).click();
  await page.waitForURL(/\/map\?/);
  await page.waitForSelector('[data-testid="dropoff-card"], [data-testid="no-dropoff"]', { timeout: 20000 });
  await waitMap(page);
  await page.waitForTimeout(1200);
  const chips = (await page.locator(".mappage__chips").innerText()).replace(/\s+/g, " ");
  check("pin page shows the job's district and current condition", chips.includes("เขตบางนา") && chips.includes("บวม"), chips);
  const pin = page.locator(".map-pin").first();
  if (await pin.count()) {
    const pid = await pin.getAttribute("data-point-id");
    await pin.click();
    await page.waitForTimeout(600);
    const card = page.locator(`[data-testid="dropoff-card"][data-point-id="${pid}"]`);
    const dir = card.locator('[data-testid="directions"], [data-testid="demo-directions"]');
    const href = await dir.getAttribute("href");
    const demo = (await card.getAttribute("data-demo")) === "true";
    check("tap pin -> matching card selected", await card.evaluate((el) => el.classList.contains("is-selected")));
    check("directions use the selected point's coordinates", href.endsWith(`destination=${await dir.getAttribute("data-lat")},${await dir.getAttribute("data-lng")}`), href);
    if (demo) check("demo point labelled on pin, card and directions", (await pin.locator(".map-pin__tag").count()) === 1 && (await card.locator(".chip--demo").count()) === 1 && (await dir.innerText()).includes("ดูเส้นทางสาธิต"));
  }
  await page.screenshot({ path: `${OUT}/map-item-393.png`, fullPage: true });
  await page.locator(".back-button").click();
  await page.waitForURL((url) => url.pathname === "/");
  await page.waitForSelector('[data-testid="item-card"]');
  await page.waitForTimeout(400);
  check(
    "back keeps photo, all items and the selected item",
    (await page.locator(".overlay__photo").count()) === 1 &&
      (await page.locator('[data-testid="item-card"]').count()) === after &&
      (await page.locator(".item-card.is-selected").getAttribute("data-item-id")) === lithiumId,
  );
}
await context.close();

// ---------- 4. no match area, direct URL, explore search ----------
{
  const ctx = await mobile();
  const p = await ctx.newPage();
  await p.goto(`${BASE}/?area=bkk-nong-khaem`, { waitUntil: "load" });
  await p.waitForFunction(() => document.querySelector('[data-testid="area"]')?.value === "bkk-nong-khaem");
  await p.locator('[data-testid="upload"]').setInputFiles(PHOTO);
  await p.locator('[data-testid="submit"]').click();
  await p.waitForSelector('[data-testid="item-card"]', { timeout: 190000 });
  const li = p.locator('[data-testid="item-card"]').filter({ has: p.locator(".item-card__title", { hasText: "แบตเตอรี่ลิเธียม" }) }).first();
  if (await li.count()) {
    const liId = await li.getAttribute("data-item-id");
    await li.locator(".choices button", { hasText: "บวม" }).click();
    await p.waitForSelector(`[data-testid="item-card"][data-item-id="${liId}"] [data-testid="find-dropoff"]`);
    await p.locator(`[data-testid="item-card"][data-item-id="${liId}"] [data-testid="find-dropoff"]`).click();
    await p.waitForURL(/\/map\?/);
    await p.waitForSelector('[data-testid="no-dropoff"], [data-testid="dropoff-card"]', { timeout: 20000 });
    await p.waitForTimeout(1000);
    check(
      "Nong Khaem swollen lithium: explains the gap, no pins, no directions",
      (await p.locator('[data-testid="no-dropoff"]').count()) === 1 &&
        (await p.locator(".map-pin").count()) === 0 &&
        (await p.locator('[data-testid="directions"], [data-testid="demo-directions"]').count()) === 0,
      (await p.locator(".map-empty__lead").innerText().catch(() => "")).trim(),
    );
    const url = new URL(p.url());
    url.searchParams.set("area", "bkk-bang-na");
    await p.goto(url.toString(), { waitUntil: "load" });
    await p.waitForSelector('[data-testid="no-dropoff"], [data-testid="dropoff-card"]', { timeout: 20000 });
    const chips = (await p.locator(".mappage__chips").innerText()).replace(/\s+/g, " ");
    check("direct URL naming another district stays locked to the job's district", chips.includes("เขตหนองแขม") && (await p.locator(".map-pin").count()) === 0, chips);
  }
  await p.goto(`${BASE}/map?area=bkk-bang-na`, { waitUntil: "load" });
  await p.waitForSelector('[data-testid="dropoff-card"]', { timeout: 20000 });
  await waitMap(p);
  await p.waitForTimeout(1000);
  const n = await p.locator('[data-testid="dropoff-card"]').count();
  await p.locator('[data-testid="search"]').fill("ไม่มีชื่อนี้แน่นอน");
  await p.waitForSelector('[data-testid="clear-search"]', { timeout: 5000 }).catch(() => undefined);
  const emptyText = await p.locator(".map-empty__lead").innerText().catch(() => "");
  check("search with no result shows Thai message and a clear button", (await p.locator('[data-testid="clear-search"]').count()) === 1 && emptyText.startsWith("ไม่พบ"), emptyText);
  await p.locator('[data-testid="clear-search"]').click();
  await p.waitForFunction((count) => document.querySelectorAll('[data-testid="dropoff-card"]').length === count, n, { timeout: 5000 }).catch(() => undefined);
  check("clearing the search restores the list", (await p.locator('[data-testid="dropoff-card"]').count()) === n, `${n} cards`);
  check("/map has no horizontal scroll at 393", (await p.evaluate(() => document.documentElement.scrollWidth)) === 393);
  await ctx.close();
}

// ---------- 5. Reduced motion keeps focus visible ----------
{
  const ctx = await mobile(393, 852, { reducedMotion: "reduce" });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/`, { waitUntil: "load" });
  await p.keyboard.press("Tab");
  await p.keyboard.press("Tab");
  const focus = await p.evaluate(() => {
    const el = document.activeElement;
    const s = getComputedStyle(el);
    const card = document.querySelector(".map-card");
    return { outline: s.outlineStyle + " " + s.outlineWidth, transition: card ? getComputedStyle(card).transitionDuration : "" };
  });
  check("reduced motion: decorative transitions off, focus ring kept", focus.outline.startsWith("solid") && parseFloat(focus.transition) < 0.001, JSON.stringify(focus));
  await ctx.close();
}
await browser.close();

// ---------- 6. Without WebGL the map degrades to working controls ----------
{
  const noGl = await chromium.launch({ channel: process.env.CHROME_CHANNEL || "chrome", headless: true, args: ["--disable-webgl", "--disable-3d-apis"] });
  const ctx = await noGl.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/`, { waitUntil: "load" });
  await p.waitForTimeout(1000);
  check("no WebGL: hero shows a working เปิดแผนที่จุดรับ button", (await p.locator(".map-card--fallback").count()) === 1 && (await p.locator(".map-card--fallback").getAttribute("href")).startsWith("/map"));
  await p.goto(`${BASE}/map?area=bkk-bang-na`, { waitUntil: "load" });
  await p.waitForSelector('[data-testid="dropoff-card"]', { timeout: 20000 });
  await p.locator('[data-testid="dropoff-card"] .point-card__select').first().click();
  check("no WebGL: list still selects a point with directions", (await p.locator(".map-fallback").count()) === 1 && (await p.locator('[data-testid="directions"], [data-testid="demo-directions"]').count()) === 1);
  await noGl.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed. Screenshots in ${OUT}`);
fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify(results, null, 2));
process.exit(failed.length ? 1 : 0);
