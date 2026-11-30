// Pin vocabulary shared by DOM map markers and list cards: same glyph, colour and Thai label per kind.
import type { PinKind, PointSource } from "@/lib/points";

export const PIN_GLYPH: Record<PinKind, string> = {
  hazardous: '<path d="M10.3 4.2a2 2 0 0 1 3.4 0l7.4 12.6a2 2 0 0 1-1.7 3H4.6a2 2 0 0 1-1.7-3z"/><path d="M12 9.2v4.6M12 16.6v.1"/>',
  recycling:
    '<path d="M9.2 5.6 11 2.8a1.2 1.2 0 0 1 2 0l2.6 4.3"/><path d="m16.9 4.9-1.3 2.2-2.5-.1"/><path d="M19.6 12.4 21 15a1.2 1.2 0 0 1-1 1.8h-5"/><path d="m16.2 19-1.2-2.2 1.3-2.1"/><path d="M7.5 16.8H4a1.2 1.2 0 0 1-1-1.8l2.5-4.3"/><path d="m3.4 11.4 2.5-.6 1.2 2.2"/>',
  mixed_collection: '<path d="M4.5 7h15M9.5 7V4.5h5V7"/><path d="M6.5 7l1 13h9l1-13"/>',
  office:
    '<path d="M4 20.5h16M6 20.5V6.5L12 3l6 3.5v14"/><path d="M9.5 9.5h1M13.5 9.5h1M9.5 13h1M13.5 13h1M11 20.5v-3.5h2v3.5"/>',
};

export const PIN_KIND_LABEL: Record<PinKind, string> = {
  hazardous: "ขยะอันตราย",
  recycling: "รีไซเคิล",
  mixed_collection: "รับขยะหลายประเภท",
  office: "สำนักงานเขต",
};

export const SOURCE_LABEL: Record<PointSource, string> = {
  demo: "จุดสาธิต",
  registry: "ตามทะเบียน",
  operator: "โครงการผู้ให้บริการ",
  office: "ช่องทางติดต่อ",
};

export function pinSvg(kind: PinKind, size = 18): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${PIN_GLYPH[kind]}</svg>`;
}
