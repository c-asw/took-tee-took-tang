# ENGINEERING · บันทึกงานและผลทดสอบจริง

## BE (services/api + compose.yaml) · 30 พ.ย. 2569

### รันอย่างไร
- Native: `cd services/api && python3.12 -m venv .venv && .venv/bin/pip install -r requirements.txt && .venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000`
- Compose: `docker compose up --build` (API อย่างเดียว: `docker compose up -d --build api`) เปิดให้เครื่อง FE ผ่าน Tailscale ด้วย `BIND_IP=<tailscale-ip> docker compose up -d api`
- Env: `OLLAMA_BASE_URL` (native ค่าเริ่มต้น `http://127.0.0.1:11436`, compose `http://host.docker.internal:11436`), `OLLAMA_MODEL` (`qwen3-vl:4b-instruct-q4_K_M`), `PROMPT_DIR` (image ตั้ง `/prompts`; checkout ไล่หา `prompts/` ขึ้นไปทุกระดับจาก `services/api`), `REFERENCE_DIR` (ค่าเริ่มต้น `services/api/reference`), `ANALYSIS_DEADLINE_S` 150, `MODEL_CALL_TIMEOUT_S` 90
- Unit + contract tests: `cd services/api && .venv/bin/pip install pyyaml jsonschema && .venv/bin/python -m pytest -q` (33 tests ใช้ VisionPipeline จริงคุยกับ Ollama จำลองผ่าน httpx.MockTransport และตรวจทุก response กับ `contracts/openapi.yaml`)
- ตรวจสัญญากับ API ที่รันอยู่จริงด้วยรูปจริง: `services/api/.venv/bin/python tools/contract_smoke.py <photo> http://100.78.231.74:8000` (หรือผ่าน proxy เว็บ `http://127.0.0.1:3000/api`) ผล 11:16 น. ผ่าน Tailscale: 21/21 ผ่าน, T12 วิเคราะห์เสร็จ 5.6 s
- ลองรูปจริง: `services/api/.venv/bin/python tools/try_analysis.py <photo> bkk-bang-na [http://127.0.0.1:3000/api]`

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

### การตัดสินใจที่ FE ควรรู้
- `status_url` เป็น `/v1/analyses/{id}` เสมอ (browser เติม `/api` เอง)
- condition จากโมเดลถูกทิ้งเสมอ item เริ่มที่ `condition: null` ชนิดที่ต้องถามสภาพ: `plastic_bag` (clean_dry/soiled), `battery_alkaline` (normal/broken), `battery_rechargeable`, `battery_lithium`, `mobile_phone` (normal/swollen/broken), `light_bulb` (normal/broken)
- `battery_unknown` ถาม `key=chemistry` ทางเลือกเป็น waste code รวม `battery_other_unknown` ตอบด้วย `PATCH set_type` แล้วคำถามจบ ได้ `guidance.kind=no_guidance` (`bin_code=null`, ไม่มีจุดรับ ไม่มี AIS) และ `model_waste_type_code` ยังเก็บชนิดเดิมจากโมเดล
- `PATCH set_type` เปลี่ยนชนิดแล้ว reset condition เป็น null, `set_condition` ที่ไม่เข้ากับชนิดได้ 422
- `GET /v1/dropoffs` ด้วย `analysis_id+item_id` ใช้เขตของ job (ล็อกเขต ตอบ `area_id` ที่ใช้จริงกลับมา) และชนิด/สภาพของ item ถ้ายังไม่ยืนยันสภาพหรือเคมีจะได้ 422 ทั้งแบบ item และ direct GET
- จุดสาธิต `is_demo: true`, `directions_label_th: "ดูเส้นทางสาธิต"`, `source_url: null` จุดตามทะเบียน Greener Bangkok `is_demo: false` มี `project`, `materials_th`, `matched_materials_th`, `source_url` ขวดต้องมี "พลาสติก" กระป๋องต้องมี "โลหะ"
- `phone_battery_options` (AIS) ออกเฉพาะ `phone_battery_confirmed=true` + `battery_lithium` + เขตบางแค + สภาพ normal/swollen (+ ชื่อตรงถ้าส่ง `name`)
- `GET /v1/dropoffs?area_id=..&name=..` ค้นชื่อไทยในเขต (จุดสาธิต + ทะเบียน) ไม่มีผลได้ `items: []`, `empty: true`
- plan: `bins` (มี `label_th`), `stops` รวมชิ้นที่ไปจุดเดียวกัน, `needs_answer`, `unmatched` (+ `unmatched_details` ระบุชนิด สภาพ เขต), `recycling_options` (Greener Bangkok เขตเดียวกัน)
- manual item: `item_id = user-<uuid>`, `origin: "user"`, `origin_label_th: "ผู้ใช้เพิ่ม"`, PUT ซ้ำด้วย UUID เดิมคืนชิ้นเดิมและไม่ล้างสภาพที่ยืนยันแล้ว job มี `model_items`/`user_items` แยกกัน
- field เสริมนอกสัญญา (FE ไม่ต้องใช้ก็ได้): `number`, `name_th`, `condition_label_th`, `guidance.label_th`, `guidance.note_th`, `image.{width,height}` (หลัง EXIF), `elapsed_ms`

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
- ยังไม่ได้ทดสอบ POST รูปผ่านเว็บ (`/api/v1/analyses` ผ่าน Next proxy) เพราะ branch FE ยังไม่มี ต้องทำหลังรวม branch
- job เก็บในหน่วยความจำ (สูงสุด 500 งาน) รีสตาร์ต API แล้วงานเดิมหาย
- ถังแดง (`red`) มีใน enum แต่กฎตอนนี้ส่งขยะอันตรายไปจุดรับ (`kind=dropoff`) ไม่ส่งลงถัง
