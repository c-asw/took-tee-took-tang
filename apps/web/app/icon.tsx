import { ImageResponse } from "next/og";
import { appIcon } from "@/lib/pwa-icon";

export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(appIcon(64), size);
}
