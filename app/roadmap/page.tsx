import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { PageHeader } from "@/components/shell/page-header";
import { ActionLink, LoadFailure, panel } from "@/components/ui/study-ui";
import { PhaseSection } from "@/components/roadmap/phase-section";
import { getRoadmap } from "@/lib/server/services/roadmap-service";

export const metadata: Metadata = { title: "Roadmap" };

async function Roadmap() {
  await connection();
  const result = getRoadmap();
  if (!result.ok) return <LoadFailure message={result.error.message} />;
  if (!result.data.length) return <div className={panel}>
    <h2 className="text-xl font-semibold">No roadmap content loaded</h2>
    <p className="mt-3 text-text-muted">The approved phase and topic dataset has not been installed. Add the approved JSON to content/statistics/approved.json, then run npm run db:setup from the project terminal.</p>
    <p className="mt-2 text-sm text-text-muted">The README contains the required data format.</p>
  </div>;
  return <div className="space-y-4">{result.data.map(p => <PhaseSection key={p.id} phase={p} />)}</div>;
}

export default function RoadmapPage() {
  return <><PageHeader title="Roadmap" description="Browse phases, topics and your learning activity." ><ActionLink href="/cycles/new">Start a cycle</ActionLink></PageHeader>
    <div className="mt-8"><Suspense fallback={<p role="status">Loading roadmap…</p>}><Roadmap /></Suspense></div></>;
}
