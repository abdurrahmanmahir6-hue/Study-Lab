import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { THEME_STORAGE_KEY } from "@/components/shell/theme-preference";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Study Lab",
    template: "%s · Study Lab",
  },
  description:
    "A local workspace for learning applied data science through investigations.",
};

// Runs before first paint (see Next.js "preventing flash before hydration"
// guide): resolves the persisted System/Light/Dark preference — stored only
// in this browser — to a concrete data-theme on <html>.
const themeScript = `(function(){try{var p=localStorage.getItem("${THEME_STORAGE_KEY}");var t=(p==="light"||p==="dark")?p:(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");document.documentElement.setAttribute("data-theme",t)}catch(e){document.documentElement.setAttribute("data-theme","light")}})()`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
