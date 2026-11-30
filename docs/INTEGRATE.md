# ต่อสองเครื่องและซ้อมเดโม
1. BE ตรวจ curl http://127.0.0.1:11436/api/tags ให้มี qwen3-vl:4b-instruct-q4_K_M แล้วเปิด FastAPI ด้วย uvicorn main:app --host 0.0.0.0 --port 8000 จาก services/api ตั้ง OLLAMA_BASE_URL ตามเครื่องจริง ถ้ารัน API ใน Docker บน Mac ใช้ http://host.docker.internal:11436
2. FE ตั้ง BE_ORIGIN=http://<BE-Tailscale-IP>:8000 แล้ว npm run dev -- --hostname 0.0.0.0 --port 3000 จาก apps/web กำหนด runtime proxy โดยคง path เดิม เช่น /api/v1/areas ไป /v1/areas และ /api/health/ready ไป /health/ready คง query, multipart, HTTP status ทุกครั้ง โทรศัพท์เข้าเฉพาะเว็บ จึงไม่ต้องตั้ง CORS แบบ wildcard ให้ API
3. เปิด /?area=bkk-bang-na ตรวจชื่อบางนา อัปโหลด rehearsal/photos/T12.jpg ดูกล่องและรูปครอป แก้ชนิดหนึ่งชิ้น ตรวจถังและแผนใหม่ เทียบสิ่งที่เห็นกับภาพจริง จับเวลารวมผ่านหน้าเว็บ
4. ใช้รูป samples/swollen-battery.jpg ตอบชนิดและสภาพตามสิ่งที่ผู้ใช้ยืนยัน เปิดหน้าหมุด ดูชื่อ เขต ป้ายสาธิต กดเส้นทางแล้วตรวจ destination ตรงพิกัดหมุด ลองหนองแขมที่ไม่มีจุดสำหรับลิเธียมบวม กดกลับแล้วรูปและการแก้ยังอยู่
5. ทดสอบ W09 จานเปล่า, W14 จานที่มีเศษ, T02 ถ่าน, T13 วัสดุซ้อนกัน ปิดการเชื่อมต่อโมเดลในชุดทดสอบแยก ตรวจ failed/retry กับค้นชื่อที่ยังใช้ได้ จดผลที่สังเกตจริงและเวลาลง ENGINEERING.md
6. หลังรวม branch แล้ว docker compose up --build เปิด http://localhost:3000/?area=bkk-bang-na ทดสอบภาพจริงผ่านพอร์ตเว็บซ้ำ ก่อนขึ้นเวทีตรวจ HDMI, HTTPS บนมือถือ, offline page, ทดสอบปฏิเสธ location และเลือกเขตเอง
รูปซ้อมแยกอยู่ใน B-Test-Photos.zip แตกแล้วคัดลอกโฟลเดอร์ apps และ rehearsal จากชุดรูปมารวมที่ root เมื่อต้องการทดสอบ หรือถ่ายภาพเองผ่านเว็บได้ทันที
