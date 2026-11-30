import { ImageResponse } from "next/og";
import { appIcon } from "@/lib/pwa-icon";

export const dynamic = "force-static";

export function GET() {
  return new ImageResponse(appIcon(192), { width: 192, height: 192 });
}
