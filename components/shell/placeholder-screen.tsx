import type { ReactNode } from "react";
import { PageHeader } from "./page-header";

/**
 * Honest empty state for screens whose data arrives in a later milestone.
 * Renders no records, metrics, or controls for functionality that does
 * not exist yet.
 */
export function PlaceholderScreen({
  title,
  description,
  heading,
  children,
}: {
  title: string;
  description: string;
  heading: string;
  children: ReactNode;
}) {
  return (
    <>
      <PageHeader title={title} description={description} />
      <section
        aria-labelledby="placeholder-heading"
        className="mt-8 rounded-xl border border-border bg-surface p-6 sm:p-8"
      >
        <span className="inline-flex items-center rounded-full border border-border bg-surface-muted px-2.5 py-1 text-xs font-medium text-text-muted">
          Not yet available
        </span>
        <h2
          id="placeholder-heading"
          className="mt-4 text-lg font-semibold tracking-tight"
        >
          {heading}
        </h2>
        <div className="mt-2 max-w-2xl space-y-3 text-base text-text-muted">
          {children}
        </div>
      </section>
    </>
  );
}
