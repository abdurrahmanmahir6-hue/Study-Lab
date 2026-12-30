import Link from "next/link";

import type { CycleSummary } from "@/lib/contracts/cycles";
import { formatDateTime } from "./cycle-utils";
import { ProgressIndicator } from "./progress-indicator";
import { CycleStatusBadge } from "./status-badge";

export function CycleList({ cycles }: { cycles: CycleSummary[] }) {
  return (
    <ul className="space-y-4" aria-label="Learning cycles">
      {cycles.map((cycle) => {
        const primary =
          cycle.topics.find((topic) => topic.isPrimary) ?? cycle.topics[0];
        const additional = cycle.topics.filter((topic) => !topic.isPrimary);
        return (
          <li key={cycle.id}>
            <article className="rounded-xl border border-border bg-surface p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h2 className="min-w-0 text-lg font-semibold tracking-tight">
                  <Link
                    href={`/cycles/${cycle.id}`}
                    className="rounded-sm underline-offset-4 hover:text-accent hover:underline"
                  >
                    {cycle.title}
                  </Link>
                </h2>
                <CycleStatusBadge status={cycle.status} />
              </div>

              <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <dt className="text-sm text-text-muted">Primary topic</dt>
                  <dd className="mt-0.5 font-medium text-pretty">
                    {primary ? primary.title : "No topic linked"}
                  </dd>
                  {additional.length > 0 ? (
                    <dd className="mt-1 text-sm text-text-muted text-pretty">
                      Also: {additional.map((topic) => topic.title).join(", ")}
                    </dd>
                  ) : null}
                </div>
                <div>
                  <dt className="text-sm text-text-muted">Last updated</dt>
                  <dd className="mt-0.5 font-medium">
                    <time dateTime={cycle.updatedAt}>
                      {formatDateTime(cycle.updatedAt)}
                    </time>
                  </dd>
                </div>
              </dl>

              <div className="mt-4 max-w-md">
                <ProgressIndicator
                  completed={cycle.progress.requiredCompleted}
                  total={cycle.progress.requiredTotal}
                />
              </div>
            </article>
          </li>
        );
      })}
    </ul>
  );
}
