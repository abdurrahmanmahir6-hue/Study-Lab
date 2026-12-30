import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ActionLink, LoadFailure, panel, ProgressIndicator, StatusBadge } from "@/components/ui/study-ui";
import { getDashboard } from "@/lib/server/services/dashboard-service";
import { getCycle, listCycles } from "@/lib/server/services/cycle-service";
import { getSettings } from "@/lib/server/services/settings-service";

async function Overview() {
  await connection();
  const dashboard = getDashboard();
  const recent = listCycles({ pageSize: 5 });
  if (!dashboard.ok) return <LoadFailure message={dashboard.error.message} />;
  const d = dashboard.data;
  const settings = getSettings();
  const timezone = settings.ok ? settings.data.timezone : "UTC";
  const formatUpdated = (value: string) => new Intl.DateTimeFormat("en", {
    timeZone: timezone, dateStyle: "medium", timeStyle: "short",
  }).format(new Date(value));
  const current = d.currentCycle ? getCycle(d.currentCycle.id) : null;
  return <div className="space-y-6">
    <div className="grid gap-4 sm:grid-cols-3">
      {[["Total cycles", d.totalCycles], ["Completed cycles", d.completedCycles], ["Topics practiced", d.topicsPracticed]].map(([label, value]) =>
        <div key={label} className={panel}><p className="text-sm text-text-muted">{label}</p><p className="mt-2 text-3xl font-semibold">{value}</p></div>)}
    </div>
    <section className={panel}>
      <h2 className="text-xl font-semibold">Current cycle</h2>
      {current?.ok ? <div className="mt-4 space-y-4">
        <h3 className="font-semibold">{current.data.title}</h3>
        <p className="text-text-muted">{current.data.topics.find(t => t.isPrimary)?.title}</p>
        <ProgressIndicator completed={current.data.progress.requiredCompleted} total={current.data.progress.requiredTotal} />
        <ActionLink href={`/cycles/${current.data.id}`}>Resume cycle</ActionLink>
      </div> : <div className="mt-3 space-y-4"><p className="text-text-muted">No cycle is currently in progress.</p><div className="flex flex-wrap gap-3"><ActionLink href="/cycles/new">Start a cycle</ActionLink><ActionLink href="/roadmap" secondary>Browse roadmap</ActionLink></div></div>}
    </section>
    <section className={panel}>
      <h2 className="text-xl font-semibold">Recent cycles</h2>
      {!recent.ok ? <p role="alert" className="mt-3 text-danger">{recent.error.message}</p> : recent.data.cycles.length === 0 ?
        <p className="mt-3 text-text-muted">Your saved cycles will appear here.</p> :
        <ul className="mt-3 divide-y divide-border">{recent.data.cycles.map(c => <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><Link className="font-medium text-accent hover:underline" href={`/cycles/${c.id}`}>{c.title}</Link><p className="text-sm text-text-muted">Updated {formatUpdated(c.updatedAt)} · {timezone}</p></div><StatusBadge status={c.status} /></li>)}</ul>}
      <div className="mt-3"><ActionLink href="/cycles" secondary>View all cycles</ActionLink></div>
    </section>
  </div>;
}

export default function OverviewPage() {
  return <><PageHeader title="Overview" description="Your learning workspace and recent investigations." />
    <div className="mt-8"><Suspense fallback={<p role="status">Loading overview…</p>}><Overview /></Suspense></div></>;
}
