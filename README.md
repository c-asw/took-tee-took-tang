# ถูกที่ถูกทาง — ชุดเริ่มงานวันแข่ง

เปิดโฟลเดอร์นี้ในเครื่องของ Lead อ่านโจทย์จริง ถ้ามีข้อเพิ่มให้วางโจทย์พร้อม prompts/CHANGE.txt ปรับ docs และ contracts/openapi.yaml ก่อนแจก SHA เดียวกันให้ทีม ดูเวลาและสิ่งที่ต้องส่งใน docs/RACE.md จากนั้นเปิดแชตปกติคนละเครื่อง

**FE** ส่งข้อความ “ทำตาม prompts/FE.txt และ prompts/DESIGN.txt อ่าน contract แล้วเริ่มเขียน apps/web เลย”

**BE** ส่งข้อความ “ทำตาม prompts/BE.txt อ่าน contract แล้วเริ่มเขียน services/api และ compose.yaml เลย”

**Lead** เมื่อรวมสอง branch ส่ง “ทำตาม prompts/INTEGRATE.txt รัน Compose ทดสอบรูปจริงจากมือถือและรายงานสิ่งที่ผ่านกับสิ่งที่ยังขาด” เริ่มจากถ่านที่ต้องถามชนิด แบตบวม และรูปปนที่ต้องแก้กรอบ

หลังสร้างทั้งสองฝั่ง ใช้ docker compose up --build ดูการตั้งค่า port ใน compose.yaml ค่าเริ่มต้น FE 3000 และ BE 8000 ตรวจ Ollama ของเครื่อง BE ด้วยโมเดลที่โหลดจริงก่อนเดโม หากรันแยกเครื่องให้ FE ตั้ง BE_ORIGIN ไปที่ http://<BE-Tailscale-IP>:8000 แล้วเปิดเว็บผ่าน IP ของเครื่อง FE ตรวจ browser → FE → BE → Ollama ด้วยการอัปโหลดจริง เปิดพอร์ตเฉพาะเครือข่ายที่ทีมใช้

ชุดนี้มี Kiro AI-DLC harness และสเปกพร้อมใช้ ใน Kiro CLI เปิดที่ root ด้วยคำสั่งด้านล่าง ส่วน Kiro IDE เปิดแชตปกติและเลือกบทบาทหากมีตัวเลือก เริ่มสองแชตแล้วส่งข้อความ FE/BE ข้างบนได้ทันที ใช้ /aidlc เฉพาะเมื่อทีมเลือกเปิดกระบวนการเต็ม เก็บ Kiro Activity Log ของวันแข่งจากการทำงานจริง

**เปิด Kiro CLI ในโฟลเดอร์ที่แตกแล้ว** แต่ละคนใช้คำสั่งของบทบาทตนเอง คำสั่งจะส่งข้อความเริ่มงานทันที

```sh
kiro-cli --v3 chat --agent race-fe "ทำตาม prompts/FE.txt และ prompts/DESIGN.txt ลงมือทำ apps/web เลย"
```

```sh
kiro-cli --v3 chat --agent race-be "ทำตาม prompts/BE.txt ลงมือทำ services/api และ compose.yaml เลย"
```
