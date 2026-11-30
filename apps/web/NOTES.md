# FE build notes (apps/web)

Working plan for the FE role prompt (prompts/FE.txt + prompts/DESIGN.txt). Each task ends with a commit on branch `fe`.

## Tasks
1. Theme (styles/theme.css), root layout, self-hosted Noto Sans Thai, UI primitives (ActionButton, Card, Chip, Select, Icon)
2. Same-origin runtime proxy `app/api/[...path]` -> `BE_ORIGIN`, typed client `lib/api.ts`, OpenAPI types
3. Map adapter: `BangkokMap` (MapLibre + PMTiles, warm style, DOM pins), hero map preview card
4. Home: hero, PhotoActions (camera input + file picker), scan card (area select, dropzone, validation, POST + poll 180 s, timer, retry)
5. Results: WasteOverlay boxes, crops from EXIF-corrected image, WasteItemCard, BinBadge, questions, edit type, plan
6. Manual add: two-tap box drawing, client UUID v4 via crypto.getRandomValues, idempotent PUT with retry on same URL
7. /map page: explore (search, geolocation, area select) + item mode (area locked to job), MapPointCard, directions
8. PWA: manifest, ImageResponse icons 192/512, service worker, offline page
9. Contract mock API for local UI testing only (scripts/mock-api.mjs), unit tests (tests/*.test.mjs)
10. Production build + browser checks at 360, 393x852, 1280x720; log results in TESTING.md

## Key contract facts
- Browser calls `/api/...`; proxy strips `/api` and keeps method, query, multipart body, status.
- `status_url` from BE is `/v1/analyses/{id}`; browser prefixes `/api` once.
- bbox = EXIF-corrected normalized [left, top, right, bottom].
- `/v1/directory` and `/v1/material-sites` return `{ points: [...] }`.
- District names: service area `เขตบางนา` vs registry `บางนา` -> normalize by stripping `เขต`.

## data-testid map
area, upload (file picker input), upload-camera, submit, item-card[data-item-id], result-box[data-item-id],
item-crop, edit-type, bin-icon, find-dropoff, dropoff-card, directions / demo-directions, source-link, region
