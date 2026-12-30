import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { PageHeader } from "@/components/shell/page-header";
import { CycleList } from "@/components/cycles/cycle-list";
import {
  groupedTopicOptions,
  type TopicOption,
} from "@/components/cycles/cycle-utils";
import { CyclesListSkeleton } from "@/components/cycles/skeletons";
import type {
  CycleStatus,
  ListCyclesOutput,
} from "@/lib/contracts/cycles";
import { listCycles } from "@/lib/server/services/cycle-service";
import { getRoadmap } from "@/lib/server/services/roadmap-service";

export const metadata: Metadata = {
  title: "Cycles",
};

const PAGE_SIZE = 20;
const ACTIVE_STATUSES: CycleStatus[] = ["draft", "in_progress", "completed"];
const ALL_STATUSES: CycleStatus[] = [...ACTIVE_STATUSES, "archived"];
const VALID_STATUSES = new Set<string>(ALL_STATUSES);

type StatusFilterKey = "" | CycleStatus | "all";

const inputClass =
  "w-full rounded-lg border border-border bg-background px-3 py-2.5 text-foreground";
const primaryButtonClass =
  "inline-flex items-center justify-center rounded-lg bg-accent-fill px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90";
const secondaryButtonClass =
  "inline-flex items-center justify-center rounded-lg border border-border bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted";

function firstParam(
  value: string | string[] | undefined,
): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  return first === undefined || first === "" ? undefined : first;
}

function parsePage(value: string | undefined): number {
  if (!value) return 1;
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function parseStatusFilter(value: string | undefined): {
  key: StatusFilterKey;
  statuses: CycleStatus[];
  invalid: boolean;
} {
  if (value === undefined) {
    return { key: "", statuses: ACTIVE_STATUSES, invalid: false };
  }
  if (value === "all") {
    return { key: "all", statuses: ALL_STATUSES, invalid: false };
  }
  if (VALID_STATUSES.has(value)) {
    return { key: value as CycleStatus, statuses: [value as CycleStatus], invalid: false };
  }
  return { key: "", statuses: ACTIVE_STATUSES, invalid: true };
}

function buildHref(
  page: number,
  statusKey: StatusFilterKey,
  topicId: string | undefined,
): string {
  const params = new URLSearchParams();
  if (statusKey !== "") params.set("status", statusKey);
  if (topicId) params.set("topicId", topicId);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/cycles?${query}` : "/cycles";
}

export default function CyclesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  return (
    <>
      <PageHeader
        title="Cycles"
        description="Browse, filter, and create learning cycles — your investigations."
      >
        <Link href="/cycles/new" className={primaryButtonClass}>
          New cycle
        </Link>
      </PageHeader>
      <Suspense fallback={<CyclesListSkeleton />}>
        <CyclesContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function CyclesContent({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await connection();
  const params = await searchParams;
  const rawStatus = firstParam(params.status);
  const { key: statusKey, statuses, invalid: statusInvalid } =
    parseStatusFilter(rawStatus);
  const topicId = firstParam(params.topicId);
  const page = parsePage(firstParam(params.page));

  const roadmapResult = getRoadmap();
  const topicOptions: TopicOption[] = roadmapResult.ok
    ? roadmapResult.data.flatMap((phase) =>
        phase.topics
          .slice()
          .sort((a, b) => a.position - b.position)
          .map((topic) => ({
            id: topic.id,
            title: topic.title,
            phaseId: phase.id,
            phaseTitle: phase.title,
          })),
      )
    : [];
  const roadmapError = roadmapResult.ok ? null : roadmapResult.error.message;

  const listResult = listCycles({
    status: statuses,
    ...(topicId ? { topicId } : {}),
    page,
    pageSize: PAGE_SIZE,
  });

  const hasFilters = statusKey !== "" || Boolean(topicId);

  const filterForm = (disabled: boolean) => (
    <form
      method="get"
      action="/cycles"
      aria-label="Filter cycles"
      className="rounded-xl border border-border bg-surface p-5 sm:p-6"
    >
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
        <div>
          <label htmlFor="cycle-filter-status" className="text-sm font-medium">
            Status
          </label>
          <select
            id="cycle-filter-status"
            name="status"
            defaultValue={statusKey}
            disabled={disabled}
            className={`${inputClass} mt-1.5`}
          >
            <option value="">All except archived</option>
            <option value="draft">Draft</option>
            <option value="in_progress">In progress</option>
            <option value="completed">Completed</option>
            <option value="archived">Archived</option>
            <option value="all">All statuses</option>
          </select>
        </div>
        <div>
          <label htmlFor="cycle-filter-topic" className="text-sm font-medium">
            Topic
          </label>
          <select
            id="cycle-filter-topic"
            name="topicId"
            defaultValue={topicId ?? ""}
            disabled={disabled}
            className={`${inputClass} mt-1.5`}
          >
            <option value="">All topics</option>
            {topicId && !topicOptions.some((topic) => topic.id === topicId) ? (
              <option value={topicId}>Selected topic (unavailable)</option>
            ) : null}
            {groupedTopicOptions(topicOptions).map((group) => (
              <optgroup key={group.phaseTitle} label={group.phaseTitle}>
                {group.topics.map((topic) => (
                  <option key={topic.id} value={topic.id}>
                    {topic.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {roadmapError ? (
            <p className="mt-1.5 text-sm text-text-muted">
              Topics could not be loaded.{" "}
              <Link href="/roadmap" className="text-accent underline-offset-4 hover:underline">
                Browse the roadmap
              </Link>
              .
            </p>
          ) : topicOptions.length === 0 && !topicId ? (
            <p className="mt-1.5 text-sm text-text-muted">
              No topics are available yet.{" "}
              <Link href="/roadmap" className="text-accent underline-offset-4 hover:underline">
                Browse the roadmap
              </Link>
              .
            </p>
          ) : null}
        </div>
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={disabled}
            className={primaryButtonClass}
          >
            Apply filters
          </button>
          <Link href="/cycles" className={secondaryButtonClass}>
            Reset
          </Link>
        </div>
      </div>
      <p className="mt-3 text-sm text-text-muted">
        Archived cycles are read-only and only appear when you choose Archived (or All
        statuses) here.
      </p>
      {statusInvalid ? (
        <p className="mt-1 text-sm text-text-muted">
          The status filter in the address was not recognised, so showing all except
          archived.
        </p>
      ) : null}
    </form>
  );

  if (!listResult.ok) {
    return (
      <div className="mt-8 space-y-6">
        {filterForm(false)}
        <section
          role="alert"
          aria-labelledby="cycles-load-error"
          className="rounded-xl border border-border bg-surface p-6 sm:p-8"
        >
          <h2 id="cycles-load-error" className="text-lg font-semibold tracking-tight text-danger">
            Unable to load cycles
          </h2>
          <p className="mt-2 max-w-2xl text-text-muted">
            {listResult.error.message} No cycles are shown rather than placeholder
            data.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href={buildHref(page, statusKey, topicId)}
              className={primaryButtonClass}
            >
              Retry
            </Link>
            <Link href="/cycles/new" className={secondaryButtonClass}>
              New cycle
            </Link>
            <Link href="/roadmap" className={secondaryButtonClass}>
              Browse roadmap
            </Link>
          </div>
          <p className="mt-4 max-w-2xl text-sm text-text-muted">
            If this is a new installation, the local database may need setting up first
            — see the note on the roadmap page.
          </p>
        </section>
      </div>
    );
  }

  const output: ListCyclesOutput = listResult.data;
  const { cycles, total, totalPages } = output;
  const pageOutOfRange = total > 0 && page > totalPages;
  const rangeStart = cycles.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = (page - 1) * PAGE_SIZE + cycles.length;

  return (
    <div className="mt-8 space-y-6">
      {filterForm(false)}

      {total > 0 && !pageOutOfRange ? (
        <p className="text-sm text-text-muted" aria-live="polite">
          Showing {rangeStart}–{rangeEnd} of {total}{" "}
          {total === 1 ? "cycle" : "cycles"}
          {hasFilters ? " matching these filters" : ""}.
        </p>
      ) : null}

      {pageOutOfRange ? (
        <section
          aria-labelledby="cycles-page-range"
          className="rounded-xl border border-border bg-surface p-6 sm:p-8"
        >
          <h2 id="cycles-page-range" className="text-lg font-semibold tracking-tight">
            Page {page} is out of range
          </h2>
          <p className="mt-2 max-w-2xl text-text-muted">
            There {total === 1 ? "is 1 cycle" : `are ${total} cycles`} with these
            filters across {totalPages} {totalPages === 1 ? "page" : "pages"}.
          </p>
          <Link
            href={buildHref(totalPages, statusKey, topicId)}
            className={`${primaryButtonClass} mt-5`}
          >
            Go to page {totalPages}
          </Link>
        </section>
      ) : cycles.length > 0 ? (
        <CycleList cycles={cycles} />
      ) : hasFilters ? (
        <section
          aria-labelledby="cycles-empty-filtered"
          className="rounded-xl border border-border bg-surface p-6 sm:p-8"
        >
          <h2 id="cycles-empty-filtered" className="text-lg font-semibold tracking-tight">
            {statusKey === "archived"
              ? "No archived cycles"
              : "No cycles match these filters"}
          </h2>
          <p className="mt-2 max-w-2xl text-text-muted">
            {statusKey === "archived"
              ? "Nothing has been archived yet. Archived cycles will appear here and open read-only."
              : "Try a different status or topic, or clear the filters to see every cycle except archived ones."}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/cycles" className={primaryButtonClass}>
              Reset filters
            </Link>
            <Link href="/cycles/new" className={secondaryButtonClass}>
              Start a cycle
            </Link>
            <Link href="/roadmap" className={secondaryButtonClass}>
              Browse roadmap
            </Link>
          </div>
        </section>
      ) : (
        <section
          aria-labelledby="cycles-empty"
          className="rounded-xl border border-border bg-surface p-6 sm:p-8"
        >
          <h2 id="cycles-empty" className="text-lg font-semibold tracking-tight">
            No cycles yet
          </h2>
          <p className="mt-2 max-w-2xl text-text-muted">
            A cycle is one investigation: pick a primary topic, record evidence stage
            by stage, and complete it when the required stages are confirmed.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/cycles/new" className={primaryButtonClass}>
              Start a cycle
            </Link>
            <Link href="/roadmap" className={secondaryButtonClass}>
              Browse roadmap
            </Link>
          </div>
          <p className="mt-4 max-w-2xl text-sm text-text-muted">
            New here? Open the roadmap, choose a topic to learn about, then start a
            cycle from it.
          </p>
        </section>
      )}

      {totalPages > 1 ? (
        <nav
          aria-label="Pagination"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          {page > 1 ? (
            <Link
              href={buildHref(page - 1, statusKey, topicId)}
              className={secondaryButtonClass}
            >
              Previous page
            </Link>
          ) : (
            <span
              aria-disabled="true"
              className={`${secondaryButtonClass} cursor-not-allowed opacity-50`}
            >
              Previous page
            </span>
          )}
          <p aria-current="page" className="text-sm text-text-muted">
            Page {page} of {totalPages}
          </p>
          {page < totalPages ? (
            <Link
              href={buildHref(page + 1, statusKey, topicId)}
              className={secondaryButtonClass}
            >
              Next page
            </Link>
          ) : (
            <span
              aria-disabled="true"
              className={`${secondaryButtonClass} cursor-not-allowed opacity-50`}
            >
              Next page
            </span>
          )}
        </nav>
      ) : null}
    </div>
  );
}
