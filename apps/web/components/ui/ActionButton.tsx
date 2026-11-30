import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, MouseEvent, ReactNode } from "react";

export type ActionVariant = "primary" | "secondary" | "analyze" | "quiet";

function classes(variant: ActionVariant, block?: boolean, extra?: string) {
  return ["btn", `btn--${variant}`, block ? "btn--block" : "", extra ?? ""].filter(Boolean).join(" ");
}

export interface ActionButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> {
  variant?: ActionVariant;
  /** Unavailable action: the button is removed from interaction. */
  disabled?: boolean;
  /** Work in progress: keeps focus on the button (aria-disabled) and ignores clicks. */
  loading?: boolean;
  /** Accessible name when it should differ from the visible label. */
  accessibleName?: string;
  icon?: ReactNode;
  block?: boolean;
  children: ReactNode;
}

export function ActionButton({
  variant = "primary",
  disabled,
  loading,
  accessibleName,
  icon,
  block,
  className,
  onClick,
  type = "button",
  children,
  ...rest
}: ActionButtonProps) {
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (loading) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };

  return (
    <button
      {...rest}
      type={type}
      className={classes(variant, block, className)}
      disabled={disabled}
      aria-disabled={loading ? true : undefined}
      aria-busy={loading ? true : undefined}
      aria-label={accessibleName}
      onClick={handleClick}
    >
      {loading ? <span className="btn__spinner" aria-hidden="true" /> : icon}
      <span className="btn__label">{children}</span>
    </button>
  );
}

export interface ActionLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "aria-label"> {
  href: string;
  variant?: ActionVariant;
  accessibleName?: string;
  icon?: ReactNode;
  iconAfter?: ReactNode;
  block?: boolean;
  /** External links open in a new tab and skip client-side routing. */
  external?: boolean;
  children: ReactNode;
}

export function ActionLink({
  href,
  variant = "primary",
  accessibleName,
  icon,
  iconAfter,
  block,
  external,
  className,
  children,
  ...rest
}: ActionLinkProps) {
  const content = (
    <>
      {icon}
      <span className="btn__label">{children}</span>
      {iconAfter}
    </>
  );
  if (external) {
    return (
      <a
        {...rest}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={classes(variant, block, className)}
        aria-label={accessibleName}
      >
        {content}
      </a>
    );
  }
  return (
    <Link {...rest} href={href} className={classes(variant, block, className)} aria-label={accessibleName}>
      {content}
    </Link>
  );
}
