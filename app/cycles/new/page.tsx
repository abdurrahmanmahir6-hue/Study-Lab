import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { PageHeader } from "@/components/shell/page-header";
import { NewCycleForm } from "@/components/cycles/new-cycle-form";
import { NewCycleSkeleton } from "@/components/cycles/skeletons";
import type { TopicOption } from "@/components/cycles/cycle-utils";
import { getRoadmap } from "@/lib/server/services/roadmap-service";

export const metadata: Metadata = {
  title: "New cycle",
};

const secondaryButtonClass =
  "inline-flex items-center justify-center rounded-lg border border-border bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted";

function firstParam(
  value: string | string[] | undefined,
): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  return first === undefined || first === "" ? undefined : first;
}

export default function NewCyclePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  return (
    <>
      <PageHeader
        title="New cycle"
        description="Choose a primary topic, add any related topics, and configure which stages this cycle requires."
      >
        <Link href="/cycles" className={secondaryButtonClass}>
          Back to cycles
        </Link>
      </PageHeader>
      <Suspense fallback={<NewCycleSkeleton />}>
        <NewCycleContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function NewCycleContent({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await connection();
  const params = await searchParams;
  // Topic detail links here with ?topicId= (also accept ?primaryTopicId=).
  const requestedTopicId =
    firstParam(params.topicId) ?? firstParam(params.primaryTopicId);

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

  const initialPrimaryTopicId =
    requestedTopicId &&
    topicOptions.some((topic) => topic.id === requestedTopicId)
      ? requestedTopicId
      : undefined;

  return (
    <NewCycleForm
      topicOptions={topicOptions}
      initialPhases={roadmapResult.ok ? roadmapResult.data.map(({ id, title }) => ({ id, title })) : []}
      initialPrimaryTopicId={initialPrimaryTopicId}
      roadmapError={roadmapResult.ok ? null : roadmapResult.error.message}
    />
  );
}
