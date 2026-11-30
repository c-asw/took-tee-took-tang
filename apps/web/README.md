# apps/web · ถูกที่ถูกทาง (FE)

Next.js 15 App Router PWA in Thai. Every browser request goes to the web origin; `/api/*` is a runtime proxy to `BE_ORIGIN`.

## Run

```sh
npm ci
BE_ORIGIN=http://<BE-Tailscale-IP>:8000 npm run dev -- --hostname 0.0.0.0 --port 3000
# production
npm run build && node .next/standalone/server.js   # copy public/ and .next/static next to server.js, as the Dockerfile does
```

In Compose the web container listens on 3000 and reads `BE_ORIGIN=http://api:8000` at runtime.

Sample buttons (เปลือกกล้วย / แบตเตอรี่โทรศัพท์) appear only when real JPEGs exist in `public/samples` at build time. Copy them from `B-Test-Photos.zip` (`apps/web/public/samples`). They are git-ignored and go through the same upload as a user photo.

## Routes

| Route | What it does |
|---|---|
| `/` | Hero with live map card, scan card (area, photo, analyze), results, plan |
| `/map` | Explore: area, search by name, near me, filters. Item mode: `?analysis_id=&item_id=`, area locked to the job |
| `/offline` | Served by the service worker when a page is not cached and the network is down |
| `/api/v1/*`, `/api/health/*` | Proxy to BE. Keeps method, query, multipart body and status. Other paths return 404 |
| `/manifest.webmanifest`, `/icon-192.png`, `/icon-512.png` | PWA manifest and icons drawn with `next/og` ImageResponse |

## Layout of the code

- `styles/theme.css`: tokens from prompts/DESIGN.txt, imported once in `app/layout.tsx`
- `components/ui`: ActionButton/ActionLink, Card, Chip/ChipButton, Select, Icon
- `components/waste`: PhotoActions, ScanCard, WasteOverlay, ItemCrop, WasteItemCard, BinBadge, PlanSummary, ManualAddPanel, BinGuide
- `components/map`: BangkokMap (MapLibre + `pmtiles://<origin>/tiles/bangkok.pmtiles`), MapPreviewCard, MapPointCard, MapClient
- `lib/api.ts` HTTP client · `lib/types.ts` OpenAPI types · `lib/session.ts` back-navigation and reload state · `lib/bbox.ts`, `lib/geo.ts`, `lib/uuid.ts` pure helpers

## Behaviour that the contract and the rehearsal require

- `status_url` (`/v1/analyses/{id}`) gets `/api` once; the same job is polled for up to 180 s with a real-clock timer. A failed job retries with a new POST; a timeout can recheck the same job.
- Boxes, numbers and crops come only from the job's `bbox` on the EXIF-corrected image. Crops keep the region's own aspect ratio.
- Questions use the choices BE returns. `chemistry` answers send `set_type`, condition answers send `set_condition`.
- `no_guidance` hides bins and the drop-off button and points to the district office as a contact.
- A manual item gets one UUID v4 (`crypto.getRandomValues`, works on plain HTTP) that lives until success or cancel. Every retry PUTs to the same URL.
- The item map page uses `job.area_id`, never the URL's area, and shows no pins or directions when nothing matches.
- Demo points carry "สาธิต" on the pin, "จุดสาธิต" on the card and "ดูเส้นทางสาธิต" on the directions button.

## Location

`components/geo/useGeolocation.ts` reads the browser position. It never prompts by itself: it reads silently only when
permission is already granted, and the buttons ("ใช้ตำแหน่งปัจจุบันเลือกเขต", "ใช้ตำแหน่งของฉัน") ask explicitly.
The fix stays in memory for 5 minutes and is never stored or sent to BE. It needs HTTPS or localhost.

- The district is estimated from the nearest of the 50 district offices (`estimateDistrict`), always shown as approximate.
- Home suggests the person's own service area, or the nearest one with its distance (`suggestArea`).
- `/map?near=1` lists registry points from every district within 5 km, the two nearest district offices, demo points
  of a service area within 10 km, and the closest drop-off point.
- The item page keeps the job's district rules, sorts by distance from the person and says when they stand elsewhere.

## Test

```sh
npm run typecheck && npm test            # unit tests (Node 22.18+ for .ts imports)
node scripts/mock-api.mjs                # contract test double on :8010, never used by the app itself
PLAYWRIGHT_CORE=/path/to/playwright-core/index.mjs BASE=http://127.0.0.1:3100 node scripts/ui-check.mjs
```

Results of the last run are in `TESTING.md`.

## data-testid

area, upload (file picker), upload-camera, submit, region, item-card[data-item-id], result-box[data-item-id], item-crop, edit-type, bin-icon, find-dropoff, manual-add, manual-type, manual-confirm, draw-layer, plan, dropoff-card[data-point-id], directions / demo-directions, source-link, search, clear-search, no-dropoff
