import type { Metadata } from "next";
import { MapClient } from "@/components/map/MapClient";

export const metadata: Metadata = {
  title: "แผนที่จุดรับ",
  description: "ค้นจุดรับขยะอันตรายและจุดรีไซเคิลในกรุงเทพฯ ตามเขต พร้อมแหล่งข้อมูลและเส้นทาง",
};

// Static shell; MapClient reads search params on the client after hydration.
export default function MapPage() {
  return <MapClient />;
}
