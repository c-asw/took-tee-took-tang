# ENGINEERING · บันทึกงานและผลทดสอบจริง

## BE (services/api + compose.yaml) · 30 พ.ย. 2569

### รันอย่างไร
- Native: `cd services/api && python3.12 -m venv .venv && .venv/bin/pip install -r requirements.txt && .venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000`
- Compose: `docker compose up --build` (API อย่างเดียว: `docker compose up -d --build api`) เปิดให้เครื่อง FE ผ่าน Tailscale ด้วย `BIND_IP=<tailscale-ip> docker compose up -d api`
- Env: `OLLAMA_BASE_URL` (native ค่าเริ่มต้น `http://127.0.0.1:11436`, compose `http://host.docker.internal:11436`), `OLLAMA_MODEL` (`qwen3-vl:4b-instruct-q4_K_M`), `PROMPT_DIR` (image ตั้ง `/prompts`; checkout ไล่หา `prompts/` ขึ้นไปทุกระดับจาก `services/api`), `REFERENCE_DIR` (ค่าเริ่มต้น `services/api/reference`), `ANALYSIS_DEADLINE_S` 150, `MODEL_CALL_TIMEOUT_S` 90, `OLLAMA_KEEP_ALIVE` (ค่าเริ่มต้น `-1` = ค้างโมเดลไว้ในหน่วยความจำตลอด, ตั้ง `30m` หรือ `0` ได้)
- Unit + contract tests: `cd services/api && .venv/bin/pip install pyyaml jsonschema && .venv/bin/python -m pytest -q` (33 tests ใช้ VisionPipeline จริงคุยกับ Ollama จำลองผ่าน httpx.MockTransport และตรวจทุก response กับ `contracts/openapi.yaml`)
- ตรวจสัญญากับ API ที่รันอยู่จริงด้วยรูปจริง: `services/api/.venv/bin/python tools/contract_smoke.py <photo> http://100.78.231.74:8000` (หรือผ่าน proxy เว็บ `http://127.0.0.1:3000/api`) ผล 11:16 น. ผ่าน Tailscale: 21/21 ผ่าน, T12 วิเคราะห์เสร็จ 5.6 s
- ลองรูปจริง: `services/api/.venv/bin/python tools/try_analysis.py <photo> bkk-bang-na [http://127.0.0.1:3000/api]`

### ก่อนพรีเซนต์ (ให้โมเดลพร้อมตลอด)
- API โหลดโมเดลทันทีตอนเริ่ม (log `model warm-up ok`) และส่ง `keep_alive: -1` ทุกคำขอ โมเดลจึงไม่ถูกปลดจากหน่วยความจำ ตรวจได้ด้วย `curl -s http://127.0.0.1:11436/api/ps` ช่อง `expires_at` ต้องเป็นปีไกลมาก (ทดสอบ 11:31 น. ได้ปี 2319)
- กันเครื่อง BE sleep ระหว่างเดโม: `caffeinate -dimsu` ทิ้งไว้ใน terminal
- Ollama บนเครื่องนี้รันมือจาก `~/ai-skill-war/AI-DLC-AIWAR-e2e-review/accuracy-loop/runtime/ollama-0.40.17/ollama serve` ด้วย `OLLAMA_HOST=127.0.0.1:11436` และ `OLLAMA_MODELS=<runtime>/models` ไม่มี launchd ถ้าเครื่องรีบูตต้องเปิดเองด้วยค่าเดิม แล้ว `docker compose restart api` เพื่อ warm-up ใหม่
- คืนหน่วยความจำหลังเดโม: `curl -s http://127.0.0.1:11436/api/generate -d '{"model":"qwen3-vl:4b-instruct-q4_K_M","keep_alive":0}'`

### โครงสร้าง
| ไฟล์ | หน้าที่ |
|---|---|
| `imaging.py` | ตรวจ 10 MiB / 24 MP ก่อน decode, EXIF transpose, ย่อด้านยาว ≤ 1280 ให้โมเดล |
| `ollama_client.py` | adapter `/api/tags`, `/api/chat` (format = JSON schema, temperature 0, seed 0) แยก error เป็น unreachable / timeout / model_not_found |
| `vision.py` | detection หลักด้วย `prompts/vision-system.txt` + ตรวจรอบสองตามหลักฐานด้วย `prompts/vision-checks.txt` (จานว่าง/มีเศษ, กรอบเศษอาหารเต็มจาน, ถ่านบนจาน, เปลือกผลไม้) ตรวจ bbox integer 0..1000 แล้วหาร 1000 ครั้งเดียว JSON เสียลองใหม่ 1 ครั้ง |
| `rules.py` | กฎถัง/คำถาม/จุดรับแบบ deterministic และการ match ทะเบียน |
| `jobs.py` | job store ในหน่วยความจำ, item view, plan |
| `registry.py` | โหลด `services/api/reference/*.json` normalize ชื่อเขต (`เขตบางนา` = `บางนา`) |

### ต่อ FE ผ่าน Tailscale (ไม่ต้อง pull โค้ด BE)
- API รันใน compose บนเครื่อง BE `bx69-car10` เปิดเฉพาะ `100.78.231.74:8000` (`BIND_IP=100.78.231.74 docker compose up -d api`)
- เครื่อง FE: `curl http://100.78.231.74:8000/health/ready` ต้องได้ `model_available:true` แล้ว `BE_ORIGIN=http://100.78.231.74:8000 npm run dev -- --hostname 0.0.0.0 --port 3000`
- proxy ฝั่ง FE แปลง `/api/v1/...` → `/v1/...` และ `/api/health/ready` → `/health/ready` คง query, multipart และ status

### สำหรับ FE: พฤติกรรมและ field นอก contract
`contracts/openapi.yaml` ยังเป็นสัญญาหลัก API ไม่ได้เปลี่ยน field หรือ enum ที่มีอยู่ แต่ใส่ field เพิ่มใน response และมีพฤติกรรมที่สัญญาไม่ได้เขียนไว้ตามด้านล่าง ตัวอย่าง JSON ทุกตัวในหัวข้อนี้ดึงจาก API จริงเมื่อ 30 พ.ย. 2569

#### เปลี่ยนใน contract 1.2.0 (30 พ.ย. 2569 13:50 น.)
- เพิ่มชนิด `medical_sharps` ("เข็มฉีดยาและของมีคมทางการแพทย์") ใน `WasteCode` ได้ `guidance.kind: "dropoff"`, `bin_code: null`, `question: null` และ `guidance.note_th` บอกวิธีเก็บแบบขยะติดเชื้อ ค้นจุดรับได้ `items: []` พร้อม `note_th` และอยู่ใน `plan.unmatched` เสมอ ถ้า type หรือ dropdown "แก้ชนิด" สร้างจาก enum ต้องเพิ่มชนิดนี้
- เพิ่ม `GET /v1/map-points?area_id=&kind=` คืนทุกจุดสำหรับแผนที่เดียวใน `points` (array) พร้อม `counts` ต่อชนิด และ `kinds` (ชื่อไทย คำเตือน และแหล่งที่มาต่อชนิด ให้แสดงคำเตือนคู่กับหมุด)
  - `kind`: `district_office` 50, `material_site` 147, `demo_dropoff` 15, `operator` 1 (AIS), `hazardous_point` 1,510 (กรมควบคุมมลพิษ 2563 จาก `references/bkk_hazardous_waste_dropoff.xlsx` เฉพาะแถวที่มีพิกัด ตัดสำนักงานเขตที่ซ้ำออก)
  - ทุกจุดมี `point_id`, `kind`, `name_th`, `lat`, `lng`, `district_th`, `area_id` (null ถ้าไม่อยู่ใน 5 เขตสาธิต), `is_demo`, `source_url` (null เฉพาะจุดสาธิต), `source_th`, `accepts_th`, `directions_label_th` ("ดูเส้นทางสาธิต" สำหรับจุดสาธิต)
  - ทั้งกรุงเทพฯ ราว 1.1 MB ให้กรองด้วย `area_id` (บางนาราว 30 KB) หรือ `kind` (ส่งได้หลายค่า `?kind=demo_dropoff&kind=operator`)
  - ใช้แสดงผลอย่างเดียว การอยู่บนแผนที่ไม่ได้แปลว่ารับชิ้นนั้น การคัดจุดที่รับชิ้นนี้ยังใช้ `/v1/dropoffs` เหมือนเดิม จุด `hazardous_point` จึงไม่ถูกเสนอเป็นจุดรับแบตบวมหรือเข็ม
- API ไม่ได้ gzip response เพราะ proxy ฝั่ง FE ที่คัด header ต่ออาจส่ง `content-encoding` ผิดกับ body ที่ถอดแล้ว

#### พฤติกรรมที่ต้องทำตาม
1. `POST /v1/analyses` คืน `status_url` เป็น `/v1/analyses/{id}` เสมอ browser เติม `/api` เองครั้งเดียว
2. ภาพที่ไม่มีขยะได้ `status: completed` + `items: []` ส่วนงานล้มได้ `status: failed` + `error {message, retryable, detail}` จะลองใหม่ต้อง POST งานใหม่ ค่า `detail` ที่เป็นไปได้คือ `ollama_unreachable`, `model_timeout`, `model_invalid_output`, `model_not_found`, `analysis_timeout`, `internal_error:*`
3. job เก็บในหน่วยความจำ ถ้า BE รีสตาร์ต การ poll งานเดิมจะได้ 404 FE ควรบอกผู้ใช้ให้อัปโหลดใหม่
4. `bbox` เป็น `[left, top, right, bottom]` แบบ normalized ของภาพหลังหมุนตาม EXIF ตอนครอปบน canvas ให้ใช้ `createImageBitmap(file, {imageOrientation: 'from-image'})` ขนาดภาพหลังหมุนอยู่ใน `job.image.width` / `job.image.height`
5. ทุกชิ้นเริ่มที่ `condition: null` เสมอ ค่าสภาพที่โมเดลเสนอถูกทิ้ง ตัวเลือกให้ใช้จาก `question.choices` ของชิ้นนั้นเท่านั้น ส่งค่าอื่นได้ 422
6. วิธีตอบคำถามขึ้นกับ `question.key`
   - `key: "chemistry"` (ชิ้น `battery_unknown`) ค่า `value` ของแต่ละตัวเลือกเป็น waste code ให้ส่ง `PATCH {"action":"set_type","waste_type_code":"<value>"}`
   - `key: "condition"` ให้ส่ง `PATCH {"action":"set_condition","condition":"<value>"}`
7. `set_type` ล้าง `condition` กลับเป็น `null` ชนิดใหม่อาจมีคำถามต่อ เช่น เลือกถ่านอัลคาไลน์แล้วจะถามสภาพ ให้ render ใหม่จาก item ที่ PATCH คืนมาทุกครั้ง
8. ตอบ chemistry ด้วย `battery_other_unknown` แล้วจะได้ `guidance.kind: "no_guidance"` (`bin_code: null`, `question: null`) ห้ามแสดงถัง จุดรับ หรือ AIS ให้แสดง `guidance.note_th` แทน ชนิดที่โมเดลเสนอยังอ่านได้จาก `model_waste_type_code` และผู้ใช้แก้กลับเป็นชนิดอื่นภายหลังได้
9. ชนิดที่ต้องถามสภาพ: `plastic_bag` (clean_dry/soiled), `battery_alkaline` (normal/broken), `battery_rechargeable`, `battery_lithium`, `mobile_phone` (normal/swollen/broken), `light_bulb` (normal/broken) ถุงเปื้อนลงถังน้ำเงิน ถุงสะอาดได้ `kind: "dropoff"`
10. ไม่มีชิ้นไหนได้ `bin_code: "red"` ขยะอันตรายทุกชนิดได้ `kind: "dropoff"` หลังยืนยันสภาพ
11. ซ่อนปุ่มค้นจุดรับเมื่อ `guidance.kind` เป็น `needs_answer` หรือ `no_guidance` เพราะ `GET /v1/dropoffs` จะได้ 422 ถ้ายังไม่ยืนยันสภาพ หรือชนิดยังเป็น `battery_unknown` ทั้งแบบระบุ item และ direct GET ส่วนขวดและกระป๋อง (`kind: "bin"`) ค้นจุดรับได้ จะได้จุดตามทะเบียน Greener Bangkok
12. ค้นจุดรับแบบระบุ item (`analysis_id` + `item_id` ต้องส่งคู่กัน) ใช้เขตของ job และชนิด/สภาพของ item ไม่สนค่า `area_id` ที่ส่งมา เขตที่ใช้จริงอยู่ใน `area_id` ของ response
13. `phone_battery_options` (AIS) ว่างจนกว่าจะส่ง `phone_battery_confirmed=true` FE ต้องถามผู้ใช้ว่า "เป็นแบตโทรศัพท์ใช่ไหม" สำหรับ `battery_lithium` ตอนนี้มีผลเฉพาะเขตบางแค สภาพ normal หรือ swollen
14. ค้นชื่อหรือเปิดดูรายการโดยไม่มีรูป: `GET /v1/dropoffs?area_id=..&name=..` โดยไม่ส่ง `waste_type_code` จะคืนทุกจุดในเขต ทั้งจุดสาธิตและจุดตามทะเบียน กรองตามชื่อ ถ้าไม่ส่ง `name` ได้ทุกจุดในเขต ไม่มีผลได้ `items: []` + `empty: true`
15. ชิ้นที่ผู้ใช้เพิ่มมี `item_id: "user-<uuid>"` และ `origin: "user"` PUT ซ้ำด้วย UUID เดิมคืนชิ้นเดิม ไม่สร้างซ้ำ และไม่ล้างสภาพที่ยืนยันแล้ว ถ้างานยังไม่ `completed` ได้ 409

#### field นอก contract ที่ FE ต้องใช้
| field | อยู่ที่ | ใช้ทำอะไร |
|---|---|---|
| `source_url`, `source_th` | จุดใน `/v1/dropoffs` `items[]` | ทำ `source-link` จุดสาธิตมี `source_url: null` ให้แสดง `source_th` แทน |
| `project`, `materials_th`, `matched_materials_th` | จุด Greener ใน `/v1/dropoffs` | แสดงชื่อโครงการและหมวดวัสดุที่เข้าเงื่อนไข |
| `directions_label_th` | จุดใน `/v1/dropoffs` | `"ดูเส้นทางสาธิต"` สำหรับจุดสาธิต, `"เส้นทาง"` สำหรับจุดตามทะเบียน |
| `lat`, `lng`, `is_demo`, `source_th`, `directions_label_th` | `plan.stops[]` | เปิด Google Maps และติดป้ายสาธิต (contract ของ stop มีแค่ `point_id`, `name_th`, `item_ids`) |
| `is_demo`, `materials_th`, `matched_materials_th`, `source_th` | `plan.recycling_options[]` | แสดงหมวดที่เข้าเงื่อนไขและป้ายเผยแพร่ตามทะเบียน |
| `guidance.note_th` | item | ข้อความกรณี `no_guidance` และคำเตือนแบตบวม |
| `note_th`, `empty` | `/v1/dropoffs` | ข้อความไทยเมื่อไม่มีจุดรับ |
| `origin_label_th` | item | ป้าย `"ผู้ใช้เพิ่ม"` / `"AI ตรวจพบ"` |

#### field นอก contract ที่ใช้หรือไม่ใช้ก็ได้
- item: `number` (ลำดับเริ่ม 1), `name_th`, `condition_label_th`, `guidance.label_th`, `model_waste_type_code`, `edited`
- job: `image {width, height, format, exif_orientation}`, `elapsed_ms`, `created_at`, `model_items`, `user_items`, `empty`
- `/v1/dropoffs`: `area_id`, `waste_type_code`, `condition`, `guidance_kind`; จุดสาธิตมี `district_th` ("เขตบางนา"), `rule_area_th`, `accepts`, `matched_waste_type_code`, `matched_condition`; จุด Greener มี `district_th` แบบไม่มีคำว่าเขต ("บางนา")
- AIS ใน `phone_battery_options[]`: `operator_pin_url`, `reviewed_on`, `source_th`
- plan: `bins[].label_th`, `area_id`, `unmatched_details[] {item_id, waste_type_code, condition, area_id, reason_th}`
- `/v1/areas`: `demo_origin` (จุดตั้งต้น BITEC พร้อม lat/lng)
- `/v1/directory` และ `/v1/material-sites`: แต่ละจุดมี `area_id` (เป็น null ถ้าเขตนั้นไม่อยู่ใน 5 เขตสาธิต), `is_demo: false`, `retrieved`; สำนักงานเขตมี `note_th` ว่าไม่ได้ยืนยันรับแบตบวม

#### ตัวอย่างจริง
จุดสาธิต (`/v1/dropoffs?area_id=bkk-bang-na&waste_type_code=battery_lithium&condition=swollen`):
```json
{"point_id": "dp-demo-bang-na-special", "name_th": "จุดสาธิตรับขยะอันตรายเฉพาะทาง · บางนา", "area_id": "bkk-bang-na",
 "lat": 13.6692, "lng": 100.6062, "is_demo": true, "pin_type": "hazardous", "source_url": null,
 "source_th": "จุดสาธิต (ข้อมูลจำลองสำหรับเดโม ไม่ใช่จุดรับจริง)", "directions_label_th": "ดูเส้นทางสาธิต",
 "district_th": "เขตบางนา", "rule_area_th": "กฎสาธิตมีผลเฉพาะเขตบางนา",
 "matched_waste_type_code": "battery_lithium", "matched_condition": "swollen"}
```
จุดตามทะเบียน (`/v1/dropoffs?area_id=bkk-bang-na&waste_type_code=plastic_bottle`):
```json
{"point_id": "gb-36e628aaf3d9", "name_th": "S&P เซ็นทรัล บางนา", "area_id": "bkk-bang-na", "lat": 13.670599, "lng": 100.634447,
 "is_demo": false, "pin_type": "recycling", "project": "วน", "materials_th": ["พลาสติก"], "matched_materials_th": ["พลาสติก"],
 "district_th": "บางนา", "source_url": "https://greener.bangkok.go.th/bkkzerowaste/dropoff/",
 "source_th": "เผยแพร่ตามทะเบียน Greener Bangkok (สแนปชอต 2026-11-29)", "directions_label_th": "เส้นทาง"}
```
ไม่มีจุด (`/v1/dropoffs?area_id=bkk-nong-khaem&waste_type_code=battery_lithium&condition=swollen`):
```json
{"items": [], "phone_battery_options": [], "area_id": "bkk-nong-khaem", "waste_type_code": "battery_lithium",
 "condition": "swollen", "guidance_kind": "dropoff", "empty": true,
 "note_th": "ยังไม่มีจุดที่รับแบตเตอรี่ลิเธียม สภาพบวม ในเขตหนองแขม"}
```

### ผลทดสอบรูปจริง (Mac + Ollama บน host, API ใน compose container, model อุ่นแล้ว)
| รูป | ผลที่ได้ | เวลา server | สังเกต |
|---|---|---|---|
| T12 | aluminum_can + plastic_bottle → ถังเหลือง, recycling 3 จุด Greener บางนา | 3.8–4.2 s (รอบแรก native 9.1 s) | กรอบตรงกระป๋องและขวด พลาดเศษพลาสติกสีเข้มชิ้นเล็กด้านล่าง (ผู้ใช้เพิ่มเองได้) |
| T12 แก้ชนิด | ขวด → snack_wrapper | – | plan เปลี่ยนเป็นเหลือง [item-1], น้ำเงิน [item-2], recycling เหลือเฉพาะกระป๋อง |
| T12 EXIF orientation 6 | กรอบเหมือนรูปตั้งตรงทุกค่า (ต่างไม่เกิน 0.002) | 5.3 s | ยืนยัน EXIF transpose ก่อน infer |
| T02 | battery_unknown → คำถาม chemistry | 1.9–4.3 s | เลือก battery_other_unknown → no_guidance, dropoffs ว่าง, ไม่มี AIS, plan.unmatched |
| T13 (วัสดุซ้อน) | plastic_bottle × 2 | 5.4 s | ขวดที่มีฉลากถูกต้อง ชิ้นขาวยับด้านบนอาจเป็นแก้ว/ถุง แต่ถูกเรียกเป็นขวด ผู้ใช้ต้องแก้ชนิด |
| W09 (โต๊ะจัดจานว่าง) | ไม่มีขยะ, scene = plate/cup/utensil | 5.7–11.2 s | ตรวจรอบสองตอบ empty_dishes ไม่สร้างเศษอาหารปลอม |
| W14 (จานมีเศษ) | food_waste → ถังเขียว | 6.4 s | รอบแรกกรอบเต็มจาน ตรวจรอบสองขอกรอบรายกลุ่มเศษ ได้กรอบเฉพาะถั่ว/ขนมปัง [0.077,0.107,0.538,0.82] |
| banana.jpg | fruit_peel → ถังเขียว | 7.3 s | ตรวจ crop ยืนยัน fruit_peel |
| swollen-battery.jpg | battery_lithium → ถามสภาพ | 1.9–4.2 s | ก่อนยืนยัน dropoffs = 422; ยืนยัน swollen: บางนา → dp-demo-bang-na-special (13.6692, 100.6062, สาธิต), หนองแขม → ว่าง "ยังไม่มีจุดที่รับแบตเตอรี่ลิเธียม สภาพบวม ในเขตหนองแขม", บางแค + ยืนยันแบตโทรศัพท์ → จุดสาธิตสำนักงานเขตบางแค + AIS เดอะมอลล์ บางแค |

### Negative case และ timeout (ใน container)
- Ollama ปิด (`OLLAMA_BASE_URL` ชี้พอร์ตตาย): `/health/ready` → `model_available:false`, POST ได้ 202 แล้ว job `failed` `{detail: ollama_unreachable, retryable: true}` ใน 9 ms, ค้นชื่อและ `/v1/directory` (50 เขต) ยังใช้ได้
- `MODEL_CALL_TIMEOUT_S=1`: job `failed` `model_timeout` ที่ 1.0 s
- รูป 6000×4500 (27 MP) → 413, ไฟล์ > 10 MiB → 413, ไม่ใช่รูป → 400, area ไม่รู้จัก → 422, job ไม่รู้จัก → 404
- Image: `/prompts/vision-system.txt`, `/prompts/vision-checks.txt`, `PROMPT_DIR=/prompts`, `import main` ผ่านทั้งจาก `/app` และ `/`; checkout ที่ลึกกี่ระดับก็หา `prompts/` เจอ

### ยังค้าง / ข้อจำกัด
- field ในตาราง "field นอก contract ที่ FE ต้องใช้" ควรให้ Lead เพิ่มลง `contracts/openapi.yaml` เพื่อให้ contract test จับได้ถ้าเปลี่ยน
- ยังไม่ได้ทดสอบ POST รูปผ่านเว็บ (`/api/v1/analyses` ผ่าน Next proxy) เพราะ branch FE ยังไม่มี ต้องทำหลังรวม branch
- job เก็บในหน่วยความจำ (สูงสุด 500 งาน) รีสตาร์ต API แล้วงานเดิมหาย
- ถังแดง (`red`) มีใน enum แต่กฎตอนนี้ส่งขยะอันตรายไปจุดรับ (`kind=dropoff`) ไม่ส่งลงถัง

## การทดลอง `medical_sharps` (branch `exp/medical-sharps`, ยังไม่ merge) · 30 พ.ย. 2569 12:00–12:40 น.
เพิ่มชนิด `medical_sharps` ("เข็มฉีดยาและของมีคมทางการแพทย์") เพื่อดูว่าโมเดลแยกเข็มฉีดยาได้ไหม และกระทบชนิดเดิมหรือไม่

### สิ่งที่แก้
- `contracts/openapi.yaml` เพิ่ม `medical_sharps` ใน `WasteCode` (ต้องให้ Lead อนุมัติก่อน merge และ FE ต้องรู้จักชนิดนี้)
- `references/waste-types.json` และ `services/api/reference/waste-types.json` เพิ่มชื่อไทย
- กฎ: `kind: "dropoff"`, `bin_code: null`, ไม่มีคำถาม, `note_th` บอกวิธีเก็บ (ห้ามทิ้งถังทั่วไป/รีไซเคิล ห้ามสวมปลอกคืน ใส่ขวดแข็งปิดฝา เขียน "ขยะติดเชื้อ" ถามโรงพยาบาล คลินิก หรือศูนย์บริการสาธารณสุข) ทะเบียนยังไม่มีจุดรับขยะติดเชื้อที่มีแหล่งอ้างอิง ชิ้นนี้จึงอยู่ใน `plan.unmatched` เสมอ และ `/v1/dropoffs` คืนว่าง
- `vision.py` (ไม่แก้ `prompts/vision-system.txt`)
  1. ประโยคใน DETECT_USER บอกว่า syringe, hypodermic needle, lancet, pen needle คือ `medical_sharps`
  2. ถ้ารอบแรกไม่เจอเข็ม ถามโมเดลอีกครั้งเฉพาะเรื่องเข็ม (`sharps_scan`) แล้วตรวจ crop ทุกกรอบที่ได้ (`sharps_crop`) เก็บเฉพาะที่ตอบว่าเป็นเข็ม ใช้เวลาเพิ่มราว 0.4 s ต่อรูปเมื่อไม่มีเข็ม
  3. เศษอาหารที่ไม่ได้อยู่บนจาน/ชาม/แก้ว ตรวจ crop ว่าเป็นเปลือกผลไม้ อาหาร หรือไม่ใช่อาหาร (`food_crop`) ไม่ใช่อาหารจะถูกตัดทิ้ง (เดิมตรวจเฉพาะกรณีมีเศษอาหารชิ้นเดียวและไม่มี scene object)
  4. ตรวจ crop ถ่านบนจาน ตอบได้เพิ่มว่าเป็นก้นบุหรี่ ฝาขวด หรือเข็ม เคยลองตรวจ crop ถ่านทุกชิ้น แต่เพิ่มเวลาราว 4 s ต่อรูปและไม่ช่วยรูป S07 จึงไม่ใช้
- pytest 45 ข้อผ่าน (`tests/test_sharps.py` 10 ข้อ)
- `tools/eval_photos.py` ให้คะแนน API ที่รันอยู่กับ manifest รูปที่ติดป้ายแล้ว รูปและ manifest อยู่นอก repo ที่ `~/ai-skill-war/test-photos/`

### ผลวัด (โมเดลจริง, เขตบางนา)
ชุด tune 13 รูปใช้ปรับ ชุด holdout 12 รูปแยกไว้วัดอย่างเดียว ไม่ได้ใช้ปรับ
| ชุด | ตัวชี้วัด | main | v1 (enum + ประโยค) | v3 (+ scan + crop) |
|---|---|---|---|---|
| tune | เข็มที่เจอ | 0/12 | 9/12 | 10/12 |
| tune | รูปที่มีเข็มและเจออย่างน้อย 1 | 0/8 | 6/8 | 6/8 |
| tune | ชิ้นผิดชนิดอื่น | 5 | 5 | 4 |
| holdout | เข็มที่เจอ | 0/14 | 6/14 | 9/14 |
| holdout | รูปที่มีเข็มและเจออย่างน้อย 1 | 0/6 | 4/6 | 5/6 |
| holdout | ชิ้นผิดชนิดอื่น | 4 | 0 | 0 |
| ทั้งสองชุด | รูปที่ไม่มีเข็ม (ปากกา หลอด ปรอทวัดไข้ ปิเปต ก้นบุหรี่ ของเล่น ขวด อาหาร) ถูกเรียกว่าเข็ม | 0/11 | 0/11 | 0/11 |
| rehearsal | ชนิดและจำนวนเท่าเดิม | 7/7 | 7/7 | 7/7 |

- main เรียกเข็มผิดเป็นถ่าน (V03, V05, S07) และขวด (S08 → ถังเหลือง) v3 ไม่เหลือกรณีที่เข็มถูกส่งไปถังเหลือง
- นับเข็มเกิน 5 ชิ้นใน holdout (V02 นับเข็มกับปลอกแยกกัน, V05 นับปลอกส้ม, V06 นับกระบอกแก้วที่ถอดแยก) ไม่อันตรายเพราะทุกชิ้นได้คำแนะนำแบบขยะติดเชื้อ
- ยังพลาด: S02 (ชุดสายน้ำเกลือ), S08 (เข็มปากกาในซอง), V04 (เข็มเล็กบนถนนรก), เข็มเปล่าใน V01 ได้ 3/6
- ผิดที่เหลือ: S03 ของเล่นสีส้ม 1 ชิ้นเป็นเปลือกผลไม้ (v1 มีเศษอาหารปลอม 2 ชิ้น), S07 ก้นบุหรี่ 3 ชิ้นเป็นถ่าน (ผิดตั้งแต่ main)
- เวลา server ของรูป rehearsal กับ v3: 3.2–7.7 s ช่วงทดสอบ FE ใช้ Ollama ตัวเดียวกันอยู่ เวลาบางรูปจึงยาวขึ้น

### ที่มาของรูปทดสอบ (Wikimedia Commons, ไม่ได้ใส่ใน repo)
- S01, S03, S04: Biscuitroot, CC BY-SA 4.0 · S02: U.S. FDA, public domain · S05: Nadina Wiórkiewicz, CC BY-SA 3.0 · S06: Intropin, CC BY-SA 3.0 · S07: GoToVan, CC BY 2.0 · S08: Marius Vassnes, CC BY-SA 4.0
- C01: Augustus Binu, CC BY-SA 3.0 · C02: Kevin Brown, CC BY-SA 4.0 · C03 "Plastic straws (42397305105).jpg" CC BY 2.0 · C04 "Littered plastic bottle.jpg" CC BY-SA 4.0 · C05 "Plastic Bottle Litter in Bora Bora.jpg" CC0
- holdout: V01, V06 "Hypodermic needle (1).JPG" Intropin CC BY-SA 3.0 / "SyringeAllGlass.jpg" Nwbeeson CC BY-SA 4.0 · V02 "Hypodermic needle with needle cap.jpeg" CC BY-SA 2.5 · V03 "Insulin syringe foto.jpg" CC BY-SA 4.0 · V04 "Hypodermic needles on Station St.jpg" Trumpeteerx CC BY-SA 4.0 · V05 "Heroin paraphernalia.jpg" Matthew T Rader CC BY-SA 4.0 · X01 "Clinical thermometer 38.7.JPG" Menchi CC BY-SA 3.0 · X02 "Plastic pipette-5ml.jpg" Nadina Wiórkiewicz CC BY-SA 3.0 · X03 "Cigarette butts in a smoke-free area.jpg" quellatizia CC BY-SA 4.0 · X04 "Grey toy car.jpg" Jebulon CC0 · X05 "Food waste Seoul.jpg" kallerna CC BY-SA 4.0 · X06 "Banquet food waste.jpg" Celiafung CC BY-SA 3.0
