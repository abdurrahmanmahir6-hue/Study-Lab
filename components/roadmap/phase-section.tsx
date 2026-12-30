import Link from "next/link";
import type { RoadmapPhase } from "@/lib/contracts/roadmap";
import { StatusBadge, panel } from "@/components/ui/study-ui";

export function PhaseSection({ phase }: { phase: RoadmapPhase }) {
  return <details className={panel} open={phase.position === 1}>
    <summary className="cursor-pointer font-semibold"><span className="text-accent">Phase {phase.position}</span> · {phase.title} <span className="text-sm font-normal text-text-muted">({phase.topics.length} topics)</span></summary>
    <p className="mt-3 text-text-muted">{phase.description}</p>
    <ul className="mt-4 divide-y divide-border">
      {phase.topics.map(topic => <li key={topic.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
        <Link className="font-medium text-accent hover:underline" href={`/roadmap/${encodeURIComponent(topic.id)}`}>{topic.title}</Link>
        <StatusBadge status={topic.status} />
      </li>)}
    </ul>
  </details>;
}
