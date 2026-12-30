import Link from "next/link";

const primaryButtonClass =
  "inline-flex items-center justify-center rounded-lg bg-accent-fill px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90";
const secondaryButtonClass =
  "inline-flex items-center justify-center rounded-lg border border-border bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted";

export default function CycleNotFound() {
  return (
    <section
      aria-labelledby="cycle-not-found-heading"
      className="mt-8 rounded-xl border border-border bg-surface p-6 sm:p-8"
    >
      <h1
        id="cycle-not-found-heading"
        className="text-2xl font-semibold tracking-tight"
      >
        Cycle not found
      </h1>
      <p className="mt-2 max-w-2xl text-text-muted">
        There is no saved cycle with that address. It may have been removed, or the
        link may be incorrect. No cycle data was changed.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Link href="/cycles" className={primaryButtonClass}>
          Back to cycles
        </Link>
        <Link href="/cycles/new" className={secondaryButtonClass}>
          Start a new cycle
        </Link>
      </div>
    </section>
  );
}
