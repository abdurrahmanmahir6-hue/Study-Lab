function Panel({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-xl border border-border bg-surface-muted/60 ${className}`}
    />
  );
}

export function CyclesListSkeleton() {
  return (
    <section aria-busy="true" aria-label="Loading cycles" className="mt-8 space-y-6">
      <span className="sr-only">Loading cycles…</span>
      <Panel className="h-28" />
      <div className="space-y-4">
        <Panel className="h-36" />
        <Panel className="h-36" />
        <Panel className="h-36" />
      </div>
    </section>
  );
}

export function NewCycleSkeleton() {
  return (
    <section aria-busy="true" aria-label="Loading new cycle form" className="mt-8 space-y-6">
      <span className="sr-only">Loading new cycle form…</span>
      <Panel className="h-24" />
      <Panel className="h-64" />
      <Panel className="h-56" />
    </section>
  );
}

export function WorkspaceSkeleton() {
  return (
    <section aria-busy="true" aria-label="Loading cycle workspace" className="mt-8 space-y-6">
      <span className="sr-only">Loading cycle workspace…</span>
      <Panel className="h-24" />
      <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <Panel className="min-h-80" />
        <Panel className="min-h-96" />
      </div>
    </section>
  );
}
