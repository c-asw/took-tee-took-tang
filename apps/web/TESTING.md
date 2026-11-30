# FE test log · apps/web

Run on 30 Nov 2026 on the FE Mac (macOS, Node 26.5, Chrome headless through playwright-core 1.56).
Production build: `next build` (Next 15.5.29, `output: standalone`) served by `node .next/standalone/server.js` on :3100.

**BE used: the contract mock `scripts/mock-api.mjs`, not the real API.** No BE answered on 127.0.0.1:8000 during this session.
The mock returns fixed synthetic items for every image, waits 2.5 s per job and reads the real reference JSON
in `services/api/reference`. So the timings below measure the FE path only (browser → web origin → proxy → BE → poll),
and none of the item types reflect what the model would see. Repeat the run against the real BE before the demo.

## Automated mobile check: 36/36 pass

`PLAYWRIGHT_CORE=… BASE=http://127.0.0.1:3100 node scripts/ui-check.mjs`, mock started with `MOCK_DROP_FIRST_PUT=1`.
Viewport 393 × 852 (and 360 × 740), DPR 2, touch, clicks without `force`.

| Area | Result |
|---|---|
| First viewport 393 / 360 | No horizontal scroll after the map card loads (`scrollWidth` 393 / 360). Camera and picker buttons fully visible, 50 px tall (173 × 50 side by side at 393, 327 × 50 stacked at 360). Upload card heading visible (top 640 / 685). Map credit inside the tappable card. |
| Computed colours | Headline lines `rgb(21,34,55)` / `rgb(23,70,209)`, camera button `rgb(23,70,209)` on white text, page `rgb(244,237,223)`, card `rgb(255,250,240)` |
| Upload → result | Real JPEG `public/samples/swollen-battery.jpg` through `/api/v1/analyses`. First result in **3.1 s** wall clock (UI timer said 3.0 s; mock delay 2.5 s + 1 s poll interval) |
| Results | 4 cards and 4 boxes. Tapping a box selects the same card and scrolls it in; tapping a crop focuses the same box and scrolls it in |
| Questions | Lithium asks for condition; "บวม" shows the item's own find-dropoff button. Unknown cell + "ชนิดอื่น / อ่านฉลากไม่ออก" ends the question with no bin and no drop-off button |
| Manual add | Draw mode accepts the first tap on top of an AI box. First PUT committed and its response was dropped by the mock; the retry used the **same UUID URL** (2 requests) and the result has exactly one new item (4 → 5) labelled ผู้ใช้เพิ่ม. AI count stays 4. Boxes are selectable again after draw mode |
| Matches → directions | Pin page shows เขตบางนา (from the job) and สภาพ: บวม. Tapping the pin selects its card; the directions URL is `destination=13.6692,100.6062`, the point's own coordinates. Demo point labelled on pin (สาธิต), card (จุดสาธิต) and button (ดูเส้นทางสาธิต) |
| Back | Back from /map keeps the photo, all 5 items and the selected item |
| No match | หนองแขม + swollen lithium: "ไม่มีจุดรับที่ยืนยันรับแบตลิเธียม สภาพบวม ในเขตหนองแขม", 0 pins, 0 directions |
| Direct URL | Item map URL with `area=bkk-bang-na` added for a หนองแขม job stays locked to เขตหนองแขม, no pins |
| Search | Name with no result shows the Thai message and ล้างการค้นหา; clearing restores all 8 cards |
| Reduced motion | Decorative transitions at ~0 s, focus ring still 3 px solid terra |
| No WebGL | Hero shows a working "เปิดแผนที่จุดรับ" button; /map shows the fallback note and the list still selects a point with directions |

## Other checks

| Check | Result |
|---|---|
| EXIF crops (`/tmp` script, synthetic 4-colour JPEG) | Orientation 1 (1200 × 800): crop 1 = blue, crop 4 = yellow. Orientation 6 (displayed 800 × 1200): crop 1 = yellow, crop 4 = green. Both match the quadrant under each bbox after rotation, and the two crops differ |
| Proxy | `/api/health/ready`, `/api/v1/areas` 200; dropoffs without `area_id` 422 passed through; non-image multipart 400; unknown job 404; `/api/docs` 404 (only `/v1` and `/health` are forwarded) |
| PMTiles | `/tiles/bangkok.pmtiles` answers `Range: bytes=0-126` with 206; MapLibre reached `data-map-state="ready"` on `/` and `/map` |
| PWA | `/manifest.webmanifest`, `/icon-192.png` (192 × 192), `/icon-512.png` (512 × 512), apple-touch and favicon all 200. Service worker active on localhost; with the web server stopped, `/` and `/map` load from cache and an uncached path lands on `/offline` |
| Unit tests | `npm test`: 18/18 (proxy path, bbox and crop math, UUID v4, district names, distances) |
| Design detector | `impeccable detect` on app, components, styles: no findings |

## Layout at 393 × 852 versus the Demo B reference

| Element | Reference | Measured |
|---|---|---|
| Headline | ~75 px, top ≈ 187 | 74.67 px (19vw), top 195 |
| Lede | 18 px at y ≈ 337 | 18 px at y 362 |
| Camera / picker | 50 px at y ≈ 454 | 50 px at y 447 |
| Explore link | y ≈ 534 | y 527 |
| Upload card top | y ≈ 620 | y 617 |

Screens captured at 393 × 852, 360 × 740 and 1280 × 720 for `/`, results and `/map` (kept outside the repo).

## Not verified here

- Real BE and Ollama: model output, real timings, `failed` jobs from a dead model, PATCH validation by the real rules.
- Docker image: the Docker daemon was not running on this Mac, so `docker build ./apps/web` was not run.
- A real phone over HTTPS or a Tailscale IP: camera capture, install prompt and geolocation on device.
