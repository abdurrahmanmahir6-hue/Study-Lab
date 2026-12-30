"use client";

import { usePathname } from "next/navigation";
import { NavList } from "./navigation";

export function PrimaryNav({
  onNavigate,
  variant = "sidebar",
}: {
  onNavigate?: () => void;
  variant?: "sidebar" | "mobile";
}) {
  const pathname = usePathname();
  return (
    <NavList
      activePathname={pathname ?? undefined}
      onNavigate={onNavigate}
      variant={variant}
    />
  );
}
