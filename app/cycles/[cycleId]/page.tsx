import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { CycleEditor } from "@/components/cycles/cycle-editor";
import { WorkspaceSkeleton } from "@/components/cycles/skeletons";
import type { TopicOption } from "@/components/cycles/cycle-utils";
import { getCycle } from "@/lib/server/services/cycle-service";
import { getRoadmap } from "@/lib/server/services/roadmap-service";

export const metadata: Metadata = {
  title: "Cycle workspace",
};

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

export default function CycleWorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ cycleId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <WorkspaceContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function WorkspaceContent({
  params,
  searchParams,
}: {
  params: Promise<{ cycleId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await connection();
  const { cycleId } = await params;
  const query = await searchParams;
  const requestedStage = firstParam(query.stage);

  const result = getCycle(cycleId);
  if (!result.ok) {
    if (result.error.code === "not_found") {
      notFound();
    }
    return (
      <>
        <nav aria-label="Breadcrumb" className="text-sm text-text-muted">
          <ol className="flex flex-wrap items-center gap-2">
            <li>
              <Link
                href="/cycles"
                className="rounded-sm text-accent underline-offset-4 hover:underline"
              >
                Cycles
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              Cycle workspace
            </li>
          </ol>
        </nav>
        <section
          role="alert"
          aria-labelledby="cycle-load-error"
          className="mt-8 rounded-xl border border-border bg-surface p-6 sm:p-8"
        >
          <h1
            id="cycle-load-error"
            className="text-2xl font-semibold tracking-tight text-danger"
          >
            Unable to load this cycle
          </h1>
          <p className="mt-2 max-w-2xl text-text-muted">
            {result.error.message} Nothing was changed. Try again, or return to the
            cycle list.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href={`/cycles/${cycleId}`} className={primaryButtonClass}>
              Retry
            </Link>
            <Link href="/cycles" className={secondaryButtonClass}>
              Back to cycles
            </Link>
          </div>
        </section>
      </>
    );
  }

  const detail = result.data;

  const roadmapResult = getRoadmap();
  const optionsById = new Map<string, TopicOption>();
  if (roadmapResult.ok) {
    for (const phase of roadmapResult.data) {
      for (const topic of phase.topics) {
        optionsById.set(topic.id, {
          id: topic.id,
          title: topic.title,
          phaseId: phase.id,
          phaseTitle: phase.title,
        });
      }
    }
  }
  // Keep every linked topic selectable/editable even if the roadmap read failed.
  for (const link of detail.topics) {
    if (!optionsById.has(link.topicId)) {
      optionsById.set(link.topicId, { id: link.topicId, title: link.title });
    }
  }
  const topicOptions = [...optionsById.values()];

  const stageKeys = new Set(detail.stages.map((stage) => stage.stageKey));
  const initialStageKey =
    requestedStage && stageKeys.has(requestedStage)
      ? requestedStage
      : (detail.stages.find(
          (stage) => stage.isRequired && stage.status !== "completed",
        ) ??
        detail.stages.find(
          (stage) => stage.status !== "completed" && stage.status !== "skipped",
        ) ??
        detail.stages.find((stage) => stage.stageKey === "problem") ??
        detail.stages[0])?.stageKey ??
        "problem";

  return (
    <>
      <nav aria-label="Breadcrumb" className="text-sm text-text-muted">
        <ol className="flex flex-wrap items-center gap-2">
          <li>
            <Link
              href="/cycles"
              className="rounded-sm text-accent underline-offset-4 hover:underline"
            >
              Cycles
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="max-w-full truncate font-medium text-foreground">
            {detail.title}
          </li>
        </ol>
      </nav>

      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
        {detail.title}
      </h1>
      {detail.problem.trim() ? (
        <p className="mt-2 max-w-3xl text-base text-pretty text-text-muted">
          {detail.problem}
        </p>
      ) : null}

      <CycleEditor
        initialCycle={detail}
        initialStageKey={initialStageKey}
        topicOptions={topicOptions}
      />
    </>
  );
}
