import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";

export type ChipTone = "plain" | "ink" | "cobalt" | "terra" | "acid" | "demo";

function chipClass(tone: ChipTone, extra?: string) {
  return ["chip", tone === "plain" ? "" : `chip--${tone}`, extra ?? ""].filter(Boolean).join(" ");
}

interface ChipProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: ChipTone;
  icon?: ReactNode;
  children: ReactNode;
}

/** Static label chip. Colour always travels with text (and an icon where it helps). */
export function Chip({ tone = "plain", icon, className, children, ...rest }: ChipProps) {
  return (
    <span {...rest} className={chipClass(tone, className)}>
      {icon}
      {children}
    </span>
  );
}

interface ChipButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  pressed?: boolean;
  icon?: ReactNode;
  children: ReactNode;
}

/** Toggle / choice chip. Selected state uses cobalt plus aria-pressed. */
export function ChipButton({ pressed, icon, className, children, type = "button", ...rest }: ChipButtonProps) {
  return (
    <button {...rest} type={type} aria-pressed={pressed} className={chipClass("plain", className)}>
      {icon}
      {children}
    </button>
  );
}
