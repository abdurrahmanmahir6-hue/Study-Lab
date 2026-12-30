export function ProgressIndicator({
  completed,
  total,
  preview = false,
}: {
  completed: number;
  total: number;
  preview?: boolean;
}) {
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return (
    <div className="min-w-0">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-sm text-text-muted">
        <span>
          Required stages {completed} of {total}
          {preview ? (
            <span className="sr-only"> (unsaved preview)</span>
          ) : null}
        </span>
        <span aria-hidden="true">{percent}%</span>
      </div>
      <progress
        className="block h-2 w-full accent-accent"
        max={total || 1}
        value={completed}
        aria-label={
          preview
            ? `Unsaved preview: ${completed} of ${total} required stages completed`
            : `${completed} of ${total} required stages completed`
        }
      />
      {preview ? (
        <p className="mt-1 text-xs text-text-muted">
          Unsaved preview — saved progress is unchanged until you save.
        </p>
      ) : null}
    </div>
  );
}
