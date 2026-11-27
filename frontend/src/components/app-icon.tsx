import type { ReactNode, SVGProps } from "react";

export type IconName =
  | "dashboard" | "shirt" | "layers" | "users" | "pin" | "truck" | "return"
  | "chart" | "settings" | "search" | "bell" | "sun" | "moon" | "menu"
  | "close" | "box" | "trash" | "coins" | "cart" | "arrow" | "download"
  | "check" | "clock" | "shield" | "filter" | "chevron" | "package"
  | "sparkles" | "file";

type Props = Omit<SVGProps<SVGSVGElement>, "name"> & {
  name: IconName;
  size?: number;
};

const elements: Record<IconName, ReactNode> = {
  dashboard: <><rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/></>,
  shirt: <path d="m8 3 4 2 4-2 5 4-3 4-2-1v11H8V10l-2 1-3-4 5-4Z"/>,
  layers: <><path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 17l9 5 9-5"/></>,
  users: <><circle cx="9" cy="8" r="3"/><path d="M2.5 21v-2a6.5 6.5 0 0 1 13 0v2H2.5ZM17 5a3 3 0 0 1 0 6m1 4a5 5 0 0 1 3.5 5v1"/></>,
  pin: <><path d="M20 10c0 5.5-8 12-8 12S4 15.5 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
  truck: <><path d="M2 5h12v11H2zM14 9h4l4 4v3h-8z"/><circle cx="7" cy="17" r="2"/><circle cx="18" cy="17" r="2"/></>,
  return: <><path d="m9 14-5-5 5-5M4 9h10a6 6 0 0 1 0 12h-4"/></>,
  chart: <><path d="M3 21h18M6 17v-6M11 17V4M16 17v-9M21 17v-5"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="m19 13 2 1-2 4-2-1a8 8 0 0 1-2 1l-.5 2h-5L9 18a8 8 0 0 1-2-1l-2 1-2-4 2-1a8 8 0 0 1 0-2L3 10l2-4 2 1a8 8 0 0 1 2-1l.5-2h5L15 6a8 8 0 0 1 2 1l2-1 2 4-2 1a8 8 0 0 1 0 2Z"/></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4"/></>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></>,
  moon: <path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5Z"/>,
  menu: <path d="M4 6h16M4 12h16M4 18h16"/>,
  close: <path d="M5 5l14 14M19 5 5 19"/>,
  box: <><path d="m12 2 9 5-9 5-9-5 9-5ZM3 7v10l9 5 9-5V7M12 12v10"/></>,
  trash: <><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/></>,
  coins: <><ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v5c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 11v5c0 1.7 3.6 3 8 3s8-1.3 8-3v-5"/></>,
  cart: <><path d="M2 3h2l3 13h12l3-9H5"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/></>,
  arrow: <path d="M5 12h14m-6-6 6 6-6 6"/>,
  download: <><path d="M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4"/></>,
  check: <path d="m4 12 5 5L20 6"/>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/></>,
  shield: <><path d="m12 2 8 4v6c0 5-4 8-8 10-4-2-8-5-8-10V6l8-4Z"/><path d="m9 12 2 2 4-4"/></>,
  filter: <><path d="M4 5h16l-6 7v6l-4 2v-8L4 5Z"/></>,
  chevron: <path d="m9 6 6 6-6 6"/>,
  package: <><path d="m3 7 9-5 9 5v10l-9 5-9-5V7Z"/><path d="m3 7 9 5 9-5M12 12v10M7 4.8l9.6 5.3"/></>,
  sparkles: <><path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2Z"/></>,
  file: <><path d="M5 2h10l5 5v15H5V2ZM15 2v6h5M8 13h9M8 17h9"/></>,
};

export function AppIcon({ name, size = 20, ...props }: Props) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {elements[name]}
    </svg>
  );
}
