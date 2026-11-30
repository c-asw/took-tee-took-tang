import type { HTMLAttributes, ReactNode } from "react";

interface CardProps extends HTMLAttributes<HTMLElement> {
  as?: "section" | "article" | "div" | "aside";
  children: ReactNode;
}

/** Paper card: #fffaf0 sheet, thin line, rounded corners, soft shadow. */
export function Card({ as: Tag = "section", className, children, ...rest }: CardProps) {
  return (
    <Tag {...rest} className={["card", className].filter(Boolean).join(" ")}>
      {children}
    </Tag>
  );
}
