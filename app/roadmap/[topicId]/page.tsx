import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ActionLink, LoadFailure, panel, StatusBadge } from "@/components/ui/study-ui";
import { Markdown } from "@/components/roadmap/markdown";
import { getTopic } from "@/lib/server/services/roadmap-service";

async function TopicContent({ params }: { params: Promise<{ topicId: string }> }) {
  await connection();
  const { topicId } = await params;
  const result = getTopic(topicId);
  if (!result.ok) return result.error.code === "not_found" ?
    <div className={panel}><h1 className="text-xl font-semibold">Topic not found</h1><div className="mt-4"><ActionLink href="/roadmap" secondary>Back to roadmap</ActionLink></div></div> :
    <LoadFailure message={result.error.message} />;
  const topic = result.data;
  const sections = [["Concept", topic.concept], ["Mathematics", topic.mathematics], ["Applications", topic.applications],
    ["Python notes", topic.pythonNotes], ["Visualization notes", topic.visualizationNotes], ["Limitations", topic.limitations]];
  return <div className="space-y-5">
    <Link href="/roadmap" className="text-sm text-accent hover:underline">← Roadmap</Link>
    <PageHeader title={topic.title}><ActionLink href={`/cycles/new?topicId=${encodeURIComponent(topic.id)}`}>Start cycle</ActionLink></PageHeader>
    <StatusBadge status={topic.status} />
    {sections.map(([label, content]) => <section key={label} className={panel}><h2 className="mb-3 text-xl font-semibold">{label}</h2><Markdown text={content} /></section>)}
    <section className={panel}><h2 className="text-xl font-semibold">Linked cycles</h2>
      {topic.cycles.length ? <ul className="mt-3 space-y-2">{topic.cycles.map(c => <li key={c.id}><Link className="text-accent hover:underline" href={`/cycles/${c.id}`}>{c.title}</Link> <StatusBadge status={c.status} /></li>)}</ul> :
        <p className="mt-3 text-text-muted">No cycles linked to this topic yet.</p>}
    </section>
  </div>;
}

export default function TopicPage({ params }: { params: Promise<{ topicId: string }> }) {
  return <Suspense fallback={<p role="status">Loading topic…</p>}><TopicContent params={params} /></Suspense>;
}
