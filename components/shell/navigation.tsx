import Link from "next/link";
import type { ComponentType } from "react";

type IconProps = { className?: string };

function OverviewIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
      <path d="M9.5 21v-6h5v6" />
    </svg>
  );
}

function RoadmapIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 21.5s-7-5.8-7-11.5a7 7 0 1 1 14 0c0 5.7-7 11.5-7 11.5Z" />
      <circle cx="12" cy="10" r="2.6" />
    </svg>
  );
}

function CyclesIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M21 12a9 9 0 1 1-2.6-6.4" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}

function SettingsIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4 7h9" />
      <path d="M17 7h3" />
      <circle cx="15" cy="7" r="2" />
      <path d="M4 17h3" />
      <path d="M11 17h9" />
      <circle cx="9" cy="17" r="2" />
    </svg>
  );
}

interface NavItem {
  href: string;
  label: string;
  Icon: ComponentType<IconProps>;
}

export const PRIMARY_NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Overview", Icon: OverviewIcon },
  { href: "/roadmap", label: "Roadmap", Icon: RoadmapIcon },
  { href: "/cycles", label: "Cycles", Icon: CyclesIcon },
];

export const SETTINGS_NAV_ITEM: NavItem = {
  href: "/settings",
  label: "Settings",
  Icon: SettingsIcon,
};

function isActive(href: string, pathname?: string): boolean {
  if (!pathname) {
    return false;
  }
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLink({
  item,
  activePathname,
  onNavigate,
}: {
  item: NavItem;
  activePathname?: string;
  onNavigate?: () => void;
}) {
  const active = isActive(item.href, activePathname);
  const { Icon } = item;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={`relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
        active
          ? "bg-surface-muted text-foreground"
          : "text-text-muted hover:bg-surface-muted/60 hover:text-foreground"
      }`}
    >
      {active ? (
        <span
          aria-hidden="true"
          className="absolute inset-y-1.5 left-0 w-1 rounded-full bg-accent"
        />
      ) : null}
      <Icon className="h-5 w-5 shrink-0" />
      <span>{item.label}</span>
    </Link>
  );
}

export function NavList({
  activePathname,
  onNavigate,
  variant = "sidebar",
}: {
  activePathname?: string;
  onNavigate?: () => void;
  variant?: "sidebar" | "mobile";
}) {
  return (
    <nav
      aria-label={variant === "mobile" ? "Mobile" : "Primary"}
      className="flex h-full flex-col"
    >
      <ul className="space-y-1">
        {PRIMARY_NAV_ITEMS.map((item) => (
          <li key={item.href}>
            <NavLink
              item={item}
              activePathname={activePathname}
              onNavigate={onNavigate}
            />
          </li>
        ))}
      </ul>
      <div
        className={
          variant === "sidebar"
            ? "mt-auto border-t border-border pt-3"
            : "mt-3 border-t border-border pt-3"
        }
      >
        <ul>
          <li>
            <NavLink
              item={SETTINGS_NAV_ITEM}
              activePathname={activePathname}
              onNavigate={onNavigate}
            />
          </li>
        </ul>
      </div>
    </nav>
  );
}
