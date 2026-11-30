import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import "@/styles/theme.css";
import { ServiceWorkerRegister } from "@/components/pwa/ServiceWorkerRegister";
import { DISPLAY_BOOT_SCRIPT } from "@/lib/display";

export const metadata: Metadata = {
  title: {
    default: "ถูกที่ถูกทาง · คู่มือแยกขยะกรุงเทพฯ",
    template: "%s · ถูกที่ถูกทาง",
  },
  description: "ถ่ายรูปของที่จะทิ้ง แล้วดูว่าแต่ละชิ้นลงถังไหนหรือนำไปส่งจุดรับใดในกรุงเทพฯ",
  applicationName: "ถูกที่ถูกทาง",
  appleWebApp: {
    capable: true,
    title: "ถูกที่ถูกทาง",
    statusBarStyle: "default",
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f4eddf",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // Thai is the app's only and default language. The boot script adds data-text / data-palette
    // before hydration, hence suppressHydrationWarning on <html> only.
    <html lang="th" data-text="md" data-palette="default" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: DISPLAY_BOOT_SCRIPT }} />
      </head>
      <body>
        <a className="skip-link" href="#main">
          ข้ามไปเนื้อหาหลัก
        </a>
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
