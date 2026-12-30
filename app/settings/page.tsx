import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { PageHeader } from "@/components/shell/page-header";
import { LoadFailure } from "@/components/ui/study-ui";
import { SettingsForm } from "@/components/settings/settings-form";
import { getSettings } from "@/lib/server/services/settings-service";

export const metadata: Metadata = { title: "Settings" };

async function SettingsContent() {
  await connection();
  const result = getSettings();
  if (!result.ok) return <LoadFailure message={result.error.message} />;
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  return <SettingsForm initialTimezone={result.data.timezone} zones={zones} />;
}

export default function SettingsPage() {
  return <><PageHeader title="Settings" description="Configure your local learning workspace." />
    <div className="mt-8"><Suspense fallback={<p role="status">Loading settings…</p>}><SettingsContent /></Suspense></div></>;
}
