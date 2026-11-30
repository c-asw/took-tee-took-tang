import type { ReactElement, SVGProps } from "react";

export type IconName =
  | "camera"
  | "image"
  | "arrow-up-right"
  | "arrow-left"
  | "pin"
  | "search"
  | "close"
  | "locate"
  | "plus"
  | "check"
  | "alert"
  | "phone"
  | "link"
  | "building"
  | "recycle"
  | "hazard"
  | "bin"
  | "route"
  | "refresh"
  | "crop"
  | "info"
  | "offline"
  | "text-size"
  | "download";

const PATHS: Record<IconName, ReactElement> = {
  camera: (
    <>
      <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.4-2h5l1.4 2h1.6A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z" />
      <circle cx="12" cy="12.5" r="3.4" />
    </>
  ),
  image: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <circle cx="9" cy="10" r="1.8" />
      <path d="m4 17.5 4.8-4.6 3.6 3.2 2.6-2.4 5 4.3" />
    </>
  ),
  "arrow-up-right": <path d="M7 17 17 7M9 7h8v8" />,
  "arrow-left": <path d="M19 12H5m6-6-6 6 6 6" />,
  pin: (
    <>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.4" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-4.6-4.6" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6 6 18" />,
  locate: (
    <>
      <circle cx="12" cy="12" r="6.5" />
      <circle cx="12" cy="12" r="2" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  alert: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5v5.5M12 16.4v.1" />
    </>
  ),
  phone: (
    <path d="M7.2 3.8 9.6 4l1.3 3.6-1.7 1.3a10.6 10.6 0 0 0 5.9 5.9l1.3-1.7 3.6 1.3.2 2.4a2 2 0 0 1-2.1 2.1A15.2 15.2 0 0 1 5.1 5.9a2 2 0 0 1 2.1-2.1z" />
  ),
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1" />
    </>
  ),
  building: (
    <>
      <path d="M4 20.5h16M6 20.5V6.5L12 3l6 3.5v14" />
      <path d="M9.5 9.5h1M13.5 9.5h1M9.5 13h1M13.5 13h1M11 20.5v-3.5h2v3.5" />
    </>
  ),
  recycle: (
    <>
      <path d="M9.2 5.6 11 2.8a1.2 1.2 0 0 1 2 0l2.6 4.3" />
      <path d="m16.9 4.9-1.3 2.2-2.5-.1" />
      <path d="M19.6 12.4 21 15a1.2 1.2 0 0 1-1 1.8h-5" />
      <path d="m16.2 19-1.2-2.2 1.3-2.1" />
      <path d="M7.5 16.8H4a1.2 1.2 0 0 1-1-1.8l2.5-4.3" />
      <path d="m3.4 11.4 2.5-.6 1.2 2.2" />
    </>
  ),
  hazard: (
    <>
      <path d="M10.3 4.2a2 2 0 0 1 3.4 0l7.4 12.6a2 2 0 0 1-1.7 3H4.6a2 2 0 0 1-1.7-3z" />
      <path d="M12 9.2v4.6M12 16.6v.1" />
    </>
  ),
  bin: (
    <>
      <path d="M4.5 7h15M9.5 7V4.5h5V7" />
      <path d="M6.5 7l1 13h9l1-13" />
    </>
  ),
  route: (
    <>
      <circle cx="6" cy="18" r="2.2" />
      <circle cx="18" cy="6" r="2.2" />
      <path d="M8.2 18h6.3a3.5 3.5 0 0 0 0-7h-5a3.5 3.5 0 0 1 0-7h6.3" />
    </>
  ),
  refresh: (
    <>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M19.5 4.5v4.2h-4.2" />
    </>
  ),
  crop: (
    <>
      <path d="M7 3v14h14" />
      <path d="M3 7h14v14" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5.5M12 7.6v.1" />
    </>
  ),
  offline: (
    <>
      <path d="M3 3l18 18" />
      <path d="M8.5 16.3a5 5 0 0 1 7 0M5.2 13a9.6 9.6 0 0 1 4-2.4M14.6 10.6a9.6 9.6 0 0 1 4.2 2.4M2 9.5a14 14 0 0 1 4.4-2.8M11 5.6a14.2 14.2 0 0 1 11 3.9" />
      <path d="M12 19.6v.1" />
    </>
  ),
  "text-size": (
    <>
      <path d="m2.5 19 5.5-14 5.5 14M4.6 13.8h6.8" />
      <circle cx="18" cy="16" r="3" />
      <path d="M21 12.5V19" />
    </>
  ),
  download: (
    <>
      <path d="M12 3.5v11.5M7 10l5 5 5-5" />
      <path d="M4.5 19.5h15" />
    </>
  ),
};

interface IconProps extends Omit<SVGProps<SVGSVGElement>, "name"> {
  name: IconName;
  size?: number;
  strokeWidth?: number;
}

/** Authored line icons, one stroke weight. Decorative by default (aria-hidden). */
export function Icon({ name, size = 20, strokeWidth = 2, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}
