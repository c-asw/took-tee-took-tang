import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import "@/styles/home.css";

export const metadata: Metadata = {
  title: "ออฟไลน์อยู่",
};

// Works without JavaScript: when offline, the page's own chunks may not be cached yet.
export default function OfflinePage() {
  return (
    <main id="main" className="offline">
      <Link href="/" className="brand" aria-label="ถูกที่ถูกทาง หน้าแรก">
        <span className="brand__mark" aria-hidden="true" />
        <span className="brand__name">ถูกที่ถูกทาง</span>
      </Link>
      <section className="offline__card card" aria-labelledby="offline-title">
        <h1 id="offline-title" className="offline__title">
          ตอนนี้เครื่องออฟไลน์อยู่
        </h1>
        <p>การส่งรูปไปวิเคราะห์ การค้นจุดรับ และแผนที่ ต้องใช้อินเทอร์เน็ต ต่อสัญญาณแล้วลองอีกครั้ง</p>
        <p className="offline__hint">ระหว่างนี้ แยกของตามสีถังที่คุ้นเคยไว้ก่อน แล้วถ่ายรูปส่งเมื่อกลับมาออนไลน์</p>
        <a href="/" className="btn btn--primary">
          <Icon name="refresh" />
          <span className="btn__label">ลองเชื่อมต่ออีกครั้ง</span>
        </a>
      </section>
    </main>
  );
}
