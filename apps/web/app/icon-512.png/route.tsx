import { ImageResponse } from "next/og";
import { appIcon } from "@/lib/pwa-icon";

export const dynamic = "force-static";

export function GET() {
  return new ImageResponse(appIcon(512), { width: 512, height: 512 });
}
