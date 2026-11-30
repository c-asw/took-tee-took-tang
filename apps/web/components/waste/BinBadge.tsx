import type { ReactElement } from "react";
import { BIN_INFO } from "@/lib/labels";
import type { BinCode } from "@/lib/types";

// Symbol drawn inside each bin, so the colour is never the only signal.
const SYMBOL: Record<BinCode, ReactElement> = {
  // Leaf: organic
  green: <path d="M9 21.5c0-4.6 2.4-7.6 6-8.6M8.6 21.3c-2.5-2.3-2.4-6.6.7-8.8 2.4-1.7 5.7-1.4 7.4-3.2.6 4.4-.4 9.6-3.8 11.6-1.5.9-3.1 1-4.3.4z" />,
  // Loop arrows: recyclable
  yellow: (
    <>
      <path d="M8.3 15.4a4.4 4.4 0 0 1 7.1-3.6" />
      <path d="m15.8 9.8-.3 2.3-2.3-.4" />
      <path d="M16.2 17.2a4.4 4.4 0 0 1-7.2 1.6" />
      <path d="m8.4 21-.1-2.3 2.3-.1" />
    </>
  ),
  // Cross: general waste, not recyclable
  blue: <path d="m9.4 13.2 5.6 5.6M15 13.2l-5.6 5.6" />,
  // Exclamation: hazardous
  red: <path d="M12.2 11.6v5M12.2 19.6v.2" />,
};

interface BinBadgeProps {
  binCode: BinCode;
  /** Thai label for the bin; defaults to the standard name for the code. */
  label?: string;
  meaning?: string;
  size?: "sm" | "md";
  showMeaning?: boolean;
}

export function BinIcon({ binCode, size = 40, label }: { binCode: BinCode; size?: number; label?: string }) {
  const info = BIN_INFO[binCode];
  return (
    <svg
      className={`bin-icon bin-icon--${binCode}`}
      width={size}
      height={size}
      viewBox="0 0 24 26"
      role="img"
      aria-label={label ?? `${info.name} ${info.meaning}`}
      data-testid="bin-icon"
      data-bin-code={binCode}
    >
      <path className="bin-icon__lid" d="M3.5 6.2h17a1 1 0 0 1 1 1v.6a1 1 0 0 1-1 1h-17a1 1 0 0 1-1-1v-.6a1 1 0 0 1 1-1zM9.4 6.2V4.6a1 1 0 0 1 1-1h3.6a1 1 0 0 1 1 1v1.6" />
      <path className="bin-icon__body" d="M4.6 9.6h14.8l-1.3 13.1a1.6 1.6 0 0 1-1.6 1.4H7.5a1.6 1.6 0 0 1-1.6-1.4z" />
      <g className="bin-icon__symbol" fill="none" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        {SYMBOL[binCode]}
      </g>
    </svg>
  );
}

/** Bin colour + bin-shaped icon with its own symbol + Thai name. */
export function BinBadge({ binCode, label, meaning, size = "md", showMeaning = true }: BinBadgeProps) {
  const info = BIN_INFO[binCode];
  const name = label ?? info.name;
  return (
    <span className={`bin-badge bin-badge--${binCode} bin-badge--${size}`}>
      <BinIcon binCode={binCode} size={size === "sm" ? 26 : 38} label={`${name} ${meaning ?? info.meaning}`} />
      <span className="bin-badge__text">
        <span className="bin-badge__name">{name}</span>
        {showMeaning && <span className="bin-badge__meaning">{meaning ?? info.meaning}</span>}
      </span>
    </span>
  );
}
