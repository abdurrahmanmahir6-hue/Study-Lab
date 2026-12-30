import Link from "next/link";
import type { ReactNode } from "react";

export const primaryButton = "inline-flex items-center justify-center rounded-lg bg-accent-fill px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50";
export const secondaryButton = "inline-flex items-center justify-center rounded-lg border border-border bg-surface px-4 py-2.5 text-sm font-medium text-foreground hover:bg-surface-muted disabled:opacity-50";
export const panel = "rounded-xl border border-border bg-surface p-5 sm:p-6";
export const inputStyle = "w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground";

export function ActionLink({ href, children, secondary = false }: { href: string; children: ReactNode; secondary?: boolean }) {
  return <Link href={href} className={secondary ? secondaryButton : primaryButton}>{children}</Link>;
}

export function StatusBadge({ status }: { status: string }) {
  const label = status.replaceAll("_", " ").replace(/^./, c => c.toUpperCase());
  return <span className="inline-flex rounded-full border border-border bg-surface-muted px-2.5 py-1 text-xs font-medium text-foreground">{label}</span>;
}

export function ProgressIndicator({ completed, total }: { completed: number; total: number }) {
  const percent = total ? Math.round(completed / total * 100) : 0;
  return <div className="min-w-0">
    <div className="mb-1 flex justify-between gap-2 text-sm text-text-muted"><span>Required stages {completed} of {total}</span><span>{percent}%</span></div>
    <progress className="block h-2 w-full accent-accent" max={total || 1} value={completed} aria-label="Required stage progress" />
  </div>;
}

export function Notice({ children }: { children: ReactNode }) {
  return <div className={panel}>{children}</div>;
}

export function LoadFailure({ message }: { message: string }) {
  return <div role="alert" className={panel}><h2 className="font-semibold text-danger">Unable to load this section</h2><p className="mt-2 text-text-muted">{message}</p><p className="mt-2 text-sm text-text-muted">If this is a new installation, run npm run db:setup in the project terminal.</p></div>;
}
