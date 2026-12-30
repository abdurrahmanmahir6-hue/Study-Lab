"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { NavList } from "./navigation";
import { PrimaryNav } from "./primary-nav";
import { ThemeControl } from "./theme-control";

function Brand({
  href = "/",
  onClick,
}: {
  href?: string;
  onClick?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className="inline-flex flex-col rounded-md px-1 py-0.5"
      aria-label="Study Lab — home"
    >
      <span className="text-base font-bold tracking-[0.18em] uppercase">
        Study Lab
      </span>
      <span className="text-xs text-text-muted">Applied data science</span>
    </Link>
  );
}

// Notifies the shell when the route changes so an open mobile menu closes
// on any navigation (link, brand, back/forward, programmatic). Lives in its
// own component so usePathname stays inside a Suspense boundary, as
// Cache Components requires for prerendered routes.
function CloseMenuOnRouteChange({
  onRouteChange,
}: {
  onRouteChange: () => void;
}) {
  const pathname = usePathname();
  const prevPathname = useRef(pathname);

  useEffect(() => {
    if (prevPathname.current !== pathname) {
      prevPathname.current = pathname;
      onRouteChange();
    }
  }, [pathname, onRouteChange]);

  return null;
}

export function AppShell({ children }: { children: ReactNode }) {
  const menuRef = useRef<HTMLDetailsElement>(null);
  const menuButtonRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLElement>(null);

  const closeMenu = useCallback(() => {
    if (menuRef.current) menuRef.current.open = false;
  }, []);

  // The mobile header is hidden at the lg breakpoint (64rem) in favour of
  // the sidebar. Reset the disclosure state when crossing to desktop so a
  // menu opened on mobile cannot linger hidden-but-expanded, then reappear
  // phantom-open when the viewport returns to mobile size.
  useEffect(() => {
    const query = window.matchMedia("(min-width: 64rem)");
    function handleChange(event: MediaQueryListEvent) {
      if (event.matches) {
        closeMenu();
      }
    }
    query.addEventListener("change", handleChange);
    return () => query.removeEventListener("change", handleChange);
  }, [closeMenu]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && menuRef.current?.open) {
        closeMenu();
        menuButtonRef.current?.focus();
      }
    }
    function handlePointerDown(event: PointerEvent) {
      const header = headerRef.current;
      if (menuRef.current?.open && header && !header.contains(event.target as Node)) {
        closeMenu();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [closeMenu]);

  return (
    <div className="min-h-screen bg-background font-sans text-foreground lg:flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-accent-fill focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-[232px] shrink-0 flex-col border-r border-border bg-surface lg:flex">
        <div className="px-4 pt-5 pb-4">
          <Brand />
        </div>
        <div className="flex min-h-0 flex-1 flex-col px-3 pb-3">
          <Suspense fallback={<NavList />}>
            <PrimaryNav />
          </Suspense>
        </div>
        <div className="border-t border-border px-4 py-4">
          <ThemeControl />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile / tablet header with labeled menu */}
        <header
          ref={headerRef}
          className="sticky top-0 z-20 border-b border-border bg-surface lg:hidden"
        >
          <div className="flex min-h-16 items-center px-4 py-3 pr-28">
            <Brand onClick={closeMenu} />
          </div>
          <details ref={menuRef}>
            <summary
              ref={menuButtonRef}
              aria-controls="mobile-nav"
              className="absolute right-4 top-3 inline-flex cursor-pointer list-none items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium [&::-webkit-details-marker]:hidden"
            >
              <svg
                className="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                aria-hidden="true"
                focusable="false"
              >
                <path d="M4 7h16" />
                <path d="M4 12h16" />
                <path d="M4 17h16" />
              </svg>
              Menu
            </summary>
            {/* Native disclosure works before React hydration as well. */}
            <div
              id="mobile-nav"
              className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-border px-3 py-3"
            >
              <Suspense fallback={null}>
                <CloseMenuOnRouteChange onRouteChange={closeMenu} />
              </Suspense>
              <Suspense fallback={<NavList variant="mobile" />}>
                <PrimaryNav variant="mobile" onNavigate={closeMenu} />
              </Suspense>
              <div className="mt-4 border-t border-border px-1 pt-4">
                <ThemeControl />
              </div>
            </div>
          </details>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
