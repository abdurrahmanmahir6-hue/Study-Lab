"use client";

import { useState } from "react";
import { createLearnerTopicAction } from "@/app/actions/topics";
import { inputStyle, primaryButton, secondaryButton } from "@/components/ui/study-ui";
import type { CreatedTopic } from "@/lib/contracts/topic-create";

export interface PhaseOption { id: string; title: string }

export function InlineTopicCreator({ phases, onCreated }: {
  phases: PhaseOption[];
  onCreated: (topic: CreatedTopic) => void;
}) {
  const [open, setOpen] = useState(false);
  const [phaseId, setPhaseId] = useState(phases[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [phaseTitle, setPhaseTitle] = useState("");
  const [description, setDescription] = useState("");
  const [concept, setConcept] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function addTopic() {
    if (pending) return;
    if (!title.trim() || (!phaseId && !phaseTitle.trim())) {
      setMessage("Enter a topic title and choose or name a phase.");
      return;
    }
    setPending(true);
    setMessage("");
    try {
      const result = await createLearnerTopicAction({
        title, ...(phaseId ? { phaseId } : { newPhaseTitle: phaseTitle, newPhaseDescription: description }), concept,
      });
      if (!result.ok) { setMessage(result.error.message + " " + Object.values(result.error.fields ?? {}).join(" ")); return; }
      onCreated(result.data);
      setTitle(""); setPhaseTitle(""); setDescription(""); setConcept(""); setPhaseId(result.data.phaseId);
      setOpen(false);
      setMessage("Topic added and selected.");
    } catch { setMessage("Unable to add the topic. Please retry."); }
    finally { setPending(false); }
  }
  return <div className="mt-4 space-y-3" onKeyDown={event => {
    if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault();
  }}>
    <button type="button" className={secondaryButton} aria-expanded={open} onClick={() => { setOpen(!open); setMessage(""); }}>
      {open ? "Close topic form" : "Add a topic"}
    </button>
    {open && <div className="space-y-3 rounded-lg border border-border p-4">
      <p className="text-sm text-text-muted">Create a local topic using your own content. Select an existing phase or name a new one.</p>
      <label className="block text-sm font-medium">Topic title
        <input className={inputStyle} value={title} onChange={e => setTitle(e.target.value)} disabled={pending} />
      </label>
      <label className="block text-sm font-medium">Phase
        <select className={inputStyle} value={phaseId} onChange={e => setPhaseId(e.target.value)} disabled={pending}>
          <option value="">New phase</option>
          {phases.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
        </select>
      </label>
      {!phaseId && <>
        <label className="block text-sm font-medium">New phase title
          <input className={inputStyle} value={phaseTitle} onChange={e => setPhaseTitle(e.target.value)} disabled={pending} />
        </label>
        <label className="block text-sm font-medium">Phase description
          <textarea className={inputStyle} value={description} onChange={e => setDescription(e.target.value)} disabled={pending} />
        </label>
      </>}
      <label className="block text-sm font-medium">Concept notes (optional)
        <textarea className={inputStyle} value={concept} onChange={e => setConcept(e.target.value)} disabled={pending} />
      </label>
      <button type="button" className={primaryButton} disabled={pending} onClick={() => void addTopic()}>{pending ? "Adding…" : "Add and select topic"}</button>
    </div>}
    {message && <p role="status" className="text-sm text-text-muted">{message}</p>}
  </div>;
}
