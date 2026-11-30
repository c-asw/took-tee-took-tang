import { Icon } from "@/components/ui/Icon";
import type { GeoStatus } from "./useGeolocation";

/** Why the location is missing, and the manual way forward. Renders nothing while there is no problem. */
export function GeoProblem({ status }: { status: GeoStatus }) {
  const text =
    status === "denied"
      ? "ไม่ได้รับสิทธิ์ใช้ตำแหน่ง เลือกเขตจากรายการแทนได้เลย หรือเปิดสิทธิ์ตำแหน่งในการตั้งค่าเบราว์เซอร์"
      : status === "unavailable"
        ? "หาตำแหน่งไม่สำเร็จ ลองอีกครั้งในที่โล่ง หรือเลือกเขตจากรายการแทน"
        : status === "insecure"
          ? "เบราว์เซอร์ให้ใช้ตำแหน่งเฉพาะเมื่อเปิดผ่าน HTTPS หรือ localhost เลือกเขตจากรายการแทนได้"
          : null;
  if (!text) return null;
  return (
    <p className="status status--info" role="status" data-testid="location-problem">
      <Icon name="info" />
      <span>{text}</span>
    </p>
  );
}
