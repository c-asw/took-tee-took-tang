import type { PinKind } from "@/lib/points";
import { PIN_GLYPH } from "./pins";

/** The same round pin badge the map draws, for use inside cards and legends. */
export function PinGlyph({ kind, demo, size = 32 }: { kind: PinKind; demo?: boolean; size?: number }) {
  return (
    <span
      className={`pin-glyph pin-glyph--${kind}${demo ? " pin-glyph--demo" : ""}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        width={size * 0.56}
        height={size * 0.56}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
        dangerouslySetInnerHTML={{ __html: PIN_GLYPH[kind] }}
      />
    </span>
  );
}
