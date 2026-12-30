"use client";

import { useState, useTransition, useId } from "react";
import { updateTimezoneAction } from "@/app/actions/settings";
import { inputStyle, panel, primaryButton } from "@/components/ui/study-ui";

export function SettingsForm({ initialTimezone, zones }: { initialTimezone: string; zones: string[] }) {
  const [saved, setSaved] = useState(initialTimezone);
  const [timezone, setTimezone] = useState(initialTimezone);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();
  const id = useId();
  return <section className={`${panel} max-w-xl`}>
    <h2 className="text-xl font-semibold">Dashboard timezone</h2>
    <p className="mt-2 text-text-muted">Weekly and monthly counts use this timezone. Theme preferences are available in the sidebar.</p>
    <form className="mt-5 space-y-4" onSubmit={event => {
      event.preventDefault();
      if (pending) return;
      setMessage("");
      startTransition(async () => {
        try {
          const result = await updateTimezoneAction(timezone);
          if (result.ok) { setSaved(result.data.timezone); setError(false); setMessage("Timezone saved."); }
          else { setError(true); setMessage(result.error.fields?.timezone ?? result.error.message); }
        } catch { setError(true); setMessage("Unable to save. Please retry."); }
      });
    }}>
      <div><label htmlFor={id} className="mb-1 block text-sm font-medium">IANA timezone</label>
        <input id={id} className={inputStyle} list={`${id}-zones`} value={timezone} onChange={e => { setTimezone(e.target.value); setMessage(""); }} disabled={pending} required />
        <datalist id={`${id}-zones`}>{["UTC", ...zones].map(zone => <option key={zone} value={zone} />)}</datalist>
      </div>
      <button className={primaryButton} disabled={pending || timezone === saved} type="submit">{pending ? "Saving…" : "Save timezone"}</button>
      <p role={error && message ? "alert" : "status"} className={error ? "text-danger" : "text-text-muted"}>{message}</p>
    </form>
  </section>;
}
