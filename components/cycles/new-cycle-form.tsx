"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";

import { createCycleAction } from "@/app/actions/cycles";
import {
  CYCLE_STAGE_TEMPLATE,
  CORE_STAGE_KEYS,
} from "@/lib/contracts/cycles";
import {
  groupedTopicOptions,
  isCoreStage,
  stageLabel,
  type TopicOption,
} from "./cycle-utils";
import { InlineTopicCreator, type PhaseOption } from "./inline-topic-creator";

const inputClass =
  "w-full rounded-lg border border-border bg-background px-3 py-2.5 text-foreground";
const primaryButtonClass =
  "inline-flex items-center justify-center rounded-lg bg-accent-fill px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50";
const secondaryButtonClass =
  "inline-flex items-center justify-center rounded-lg border border-border bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted";

export function NewCycleForm({
  topicOptions: initialTopicOptions,
  initialPhases,
  initialPrimaryTopicId,
  roadmapError,
}: {
  topicOptions: TopicOption[];
  initialPhases: PhaseOption[];
  initialPrimaryTopicId?: string;
  roadmapError?: string | null;
}) {
  const router = useRouter();
  const [topicOptions, setTopicOptions] = useState(initialTopicOptions);
  const [phases, setPhases] = useState(initialPhases);
  const [title, setTitle] = useState("");
  const [problem, setProblem] = useState("");
  const [primaryTopicId, setPrimaryTopicId] = useState(initialPrimaryTopicId ?? "");
  const [additionalTopicIds, setAdditionalTopicIds] = useState<string[]>([]);
  const [requiredStageKeys, setRequiredStageKeys] = useState<string[]>([]);
  const [topicFilter, setTopicFilter] = useState("");
  const [pending, setPending] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const primaryRef = useRef<HTMLSelectElement>(null);
  const topicsRef = useRef<HTMLDivElement>(null);

  const hasTopics = topicOptions.length > 0;
  const filteredAdditional = useMemo(() => {
    const query = topicFilter.trim().toLowerCase();
    return topicOptions.filter(
      (topic) =>
        topic.id !== primaryTopicId &&
        (query === "" ||
          topic.title.toLowerCase().includes(query) ||
          (topic.phaseTitle ?? "").toLowerCase().includes(query)),
    );
  }, [topicFilter, topicOptions, primaryTopicId]);

  function focusFirstInvalid(fields: Record<string, string>) {
    requestAnimationFrame(() => {
      if (fields.title) titleRef.current?.focus();
      else if (fields.primaryTopicId) (primaryRef.current ?? topicsRef.current)?.focus();
      else titleRef.current?.focus();
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const clientFields: Record<string, string> = {};
    if (!title.trim()) clientFields.title = "Give the cycle a title.";
    if (!primaryTopicId) clientFields.primaryTopicId = hasTopics ? "Choose a primary topic." : "Add a topic before creating a cycle.";
    if (Object.keys(clientFields).length > 0) {
      setFieldErrors(clientFields);
      setGeneralError("Please fix the fields below.");
      focusFirstInvalid(clientFields);
      return;
    }

    setPending(true);
    setFieldErrors({});
    setGeneralError(null);
    try {
      const result = await createCycleAction({
        title: title.trim(),
        problem,
        primaryTopicId,
        topicIds: additionalTopicIds.filter((id) => id !== primaryTopicId),
        requiredStageKeys,
      });
      if (result.ok) {
        // Keep the button disabled while the workspace navigation loads.
        router.push(`/cycles/${result.data.cycleId}`);
        return;
      }
      setFieldErrors(result.error.fields ?? {});
      setGeneralError(result.error.message);
      setPending(false);
      focusFirstInvalid(result.error.fields ?? {});
    } catch {
      setGeneralError(
        "Something went wrong while creating the cycle. Your entries are still here — please try again.",
      );
      setPending(false);
    }
  }

  function handlePrimaryChange(nextPrimary: string) {
    setPrimaryTopicId(nextPrimary);
    setAdditionalTopicIds((current) =>
      current.filter((id) => id !== nextPrimary),
    );
  }

  function toggleAdditional(topicId: string, checked: boolean) {
    setAdditionalTopicIds((current) =>
      checked
        ? [...new Set([...current, topicId])]
        : current.filter((id) => id !== topicId),
    );
  }

  function toggleRequiredStage(stageKey: string, checked: boolean) {
    setRequiredStageKeys((current) =>
      checked
        ? [...new Set([...current, stageKey])]
        : current.filter((key) => key !== stageKey),
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-6">
      {(generalError || Object.keys(fieldErrors).length > 0) && (
        <div
          role="alert"
          className="rounded-xl border border-danger bg-surface p-5"
        >
          <h2 className="font-semibold text-danger">
            {generalError ?? "The cycle could not be created."}
          </h2>
          {Object.keys(fieldErrors).length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {Object.entries(fieldErrors).map(([field, message]) => (
                <li key={field}>{message}</li>
              ))}
            </ul>
          ) : null}
        </div>
      )}

      {!hasTopics ? (
        <section
          aria-labelledby="new-cycle-no-topics"
          className="rounded-xl border border-border bg-surface p-6 sm:p-8"
        >
          <h2 id="new-cycle-no-topics" className="text-lg font-semibold tracking-tight">
            No topics are available yet
          </h2>
          <p className="mt-2 max-w-2xl text-base text-text-muted">
            {roadmapError
              ? `The roadmap topics could not be loaded (${roadmapError}). `
              : "There are no topics in the roadmap to link a cycle to. "}
            Add your own topic below, or install the approved roadmap dataset, to
            select a primary topic.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/roadmap" className={primaryButtonClass}>
              Browse roadmap
            </Link>
            <Link href="/cycles/new" className={secondaryButtonClass}>
              Retry loading topics
            </Link>
            <Link href="/cycles" className={secondaryButtonClass}>
              Back to cycles
            </Link>
          </div>
          <p className="mt-4 max-w-2xl text-sm text-text-muted">
            If this is a new installation, the learning content may need to be set up
            first — see the note on the roadmap page.
          </p>
        </section>
      ) : null}

      <section
        aria-labelledby="new-cycle-details"
        className="rounded-xl border border-border bg-surface p-5 sm:p-6"
      >
        <h2 id="new-cycle-details" className="text-lg font-semibold tracking-tight">
          Cycle details
        </h2>
        <div className="mt-4 space-y-5">
          <div>
            <label htmlFor="new-cycle-title" className="text-sm font-medium">
              Title <span aria-hidden="true">*</span>
            </label>
            <input
              ref={titleRef}
              id="new-cycle-title"
              name="title"
              type="text"
              required
              value={title}
              disabled={pending}
              onChange={(event) => setTitle(event.target.value)}
              aria-invalid={fieldErrors.title ? true : undefined}
              aria-describedby={fieldErrors.title ? "new-cycle-title-error" : undefined}
              className={`${inputClass} mt-1.5`}
              placeholder="e.g. Why did daily sales spike?"
            />
            {fieldErrors.title ? (
              <p id="new-cycle-title-error" className="mt-1.5 text-sm text-danger">
                {fieldErrors.title}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="new-cycle-problem" className="text-sm font-medium">
              Problem statement{" "}
              <span className="font-normal text-text-muted">(optional)</span>
            </label>
            <p className="mt-0.5 text-sm text-text-muted">
              The question this cycle investigates. You can also fill this in later in
              the workspace.
            </p>
            <textarea
              id="new-cycle-problem"
              name="problem"
              rows={4}
              value={problem}
              disabled={pending}
              onChange={(event) => setProblem(event.target.value)}
              className={`${inputClass} mt-1.5`}
            />
          </div>
        </div>
      </section>

      <section
        aria-labelledby="new-cycle-topics"
        className="rounded-xl border border-border bg-surface p-5 sm:p-6"
      >
        <h2 id="new-cycle-topics" className="text-lg font-semibold tracking-tight">
          Topics
        </h2>
        <div ref={topicsRef} tabIndex={-1}>
          <InlineTopicCreator phases={phases} onCreated={created => {
            setTopicOptions(current => [...current, {
              id: created.id, title: created.title, phaseId: created.phaseId, phaseTitle: created.phaseTitle,
            }]);
            setPhases(current => current.some(p => p.id === created.phaseId) ? current :
              [...current, { id: created.phaseId, title: created.phaseTitle }]);
            setPrimaryTopicId(created.id);
            setFieldErrors(current => { const next = { ...current }; delete next.primaryTopicId; return next; });
            setGeneralError(null);
          }} />
        </div>

        {hasTopics ? (
          <div className="mt-4 space-y-5">
            <div>
              <label htmlFor="new-cycle-primary-topic" className="text-sm font-medium">
                Primary topic <span aria-hidden="true">*</span>
              </label>
              <select
                ref={primaryRef}
                id="new-cycle-primary-topic"
                name="primaryTopicId"
                required
                value={primaryTopicId}
                onChange={(event) => handlePrimaryChange(event.target.value)}
                aria-invalid={fieldErrors.primaryTopicId ? true : undefined}
                aria-describedby={
                  fieldErrors.primaryTopicId ? "new-cycle-primary-error" : undefined
                }
                className={`${inputClass} mt-1.5`}
              >
                <option value="">Select a topic…</option>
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
              {fieldErrors.primaryTopicId ? (
                <p id="new-cycle-primary-error" className="mt-1.5 text-sm text-danger">
                  {fieldErrors.primaryTopicId}
                </p>
              ) : null}
            </div>

            <fieldset>
              <legend className="text-sm font-medium">
                Additional topics{" "}
                <span className="font-normal text-text-muted">(optional)</span>
              </legend>
              <p className="mt-0.5 text-sm text-text-muted">
                Link related topics to this cycle.{" "}
                {additionalTopicIds.length === 0
                  ? "None selected."
                  : `${additionalTopicIds.length} selected.`}
              </p>
              <div className="mt-3 max-w-md">
                <label htmlFor="new-cycle-topic-filter" className="text-sm font-medium">
                  Filter additional topics
                </label>
                <input
                  id="new-cycle-topic-filter"
                  type="search"
                  value={topicFilter}
                  onChange={(event) => setTopicFilter(event.target.value)}
                  className={`${inputClass} mt-1.5`}
                  placeholder="Search by topic or phase…"
                />
              </div>
              {fieldErrors.topicIds ? (
                <p className="mt-1.5 text-sm text-danger">{fieldErrors.topicIds}</p>
              ) : null}
              <div className="mt-3 max-h-80 space-y-4 overflow-y-auto rounded-lg border border-border p-4">
                {filteredAdditional.length === 0 ? (
                  <p className="text-sm text-text-muted">
                    {primaryTopicId && topicOptions.length === 1
                      ? "The only topic is the primary topic."
                      : "No topics match this filter."}
                  </p>
                ) : (
                  groupedTopicOptions(filteredAdditional).map((group) => (
                    <div key={group.phaseTitle}>
                      <h3 className="text-sm font-semibold text-text-muted">
                        {group.phaseTitle}
                      </h3>
                      <ul className="mt-2 space-y-1.5">
                        {group.topics.map((topic) => (
                          <li key={topic.id}>
                            <label className="flex cursor-pointer items-start gap-2.5 rounded-md px-1 py-1 text-sm hover:bg-surface-muted/60">
                              <input
                                type="checkbox"
                                checked={additionalTopicIds.includes(topic.id)}
                                onChange={(event) =>
                                  toggleAdditional(topic.id, event.target.checked)
                                }
                                className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
                              />
                              <span>{topic.title}</span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))
                )}
              </div>
            </fieldset>
          </div>
        ) : (
          <p className="mt-2 text-base text-text-muted">
            Topics will appear here once the roadmap has topics to choose from.
          </p>
        )}
      </section>

      <section
        aria-labelledby="new-cycle-stages"
        className="rounded-xl border border-border bg-surface p-5 sm:p-6"
      >
        <h2 id="new-cycle-stages" className="text-lg font-semibold tracking-tight">
          Stages
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-text-muted">
          Problem, Analysis, Interpretation, Decision and Reflection are always
          required. Choose whether each other stage is required or optional for this
          cycle; optional stages can later be completed or skipped with a reason.
        </p>
        <ol className="mt-4 divide-y divide-border">
          {CYCLE_STAGE_TEMPLATE.map((stage) => {
            const core = stage.isCoreRequired || isCoreStage(stage.stageKey);
            const required = core || requiredStageKeys.includes(stage.stageKey);
            return (
              <li key={stage.stageKey} className="py-3 first:pt-0 last:pb-0">
                <label
                  className={`flex items-start gap-3 ${
                    core ? "cursor-not-allowed" : "cursor-pointer"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={required}
                    disabled={core || pending}
                    onChange={(event) =>
                      toggleRequiredStage(stage.stageKey, event.target.checked)
                    }
                    aria-describedby={`new-cycle-stage-${stage.stageKey}-note`}
                    className="mt-1 h-4 w-4 shrink-0 accent-accent"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">
                      {stage.position}. {stageLabel(stage.stageKey)}
                    </span>{" "}
                    <span className="text-sm text-text-muted">
                      — {core ? "Required (core)" : required ? "Required" : "Optional"}
                    </span>
                    <span
                      id={`new-cycle-stage-${stage.stageKey}-note`}
                      className="mt-0.5 block text-sm text-text-muted"
                    >
                      {core
                        ? "Core stage — always required and cannot be made optional."
                        : "Tick to make this stage required for this cycle."}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ol>
        <p className="mt-4 text-sm text-text-muted">
          Core required stages:{" "}
          {CORE_STAGE_KEYS.map((key) => stageLabel(key)).join(", ")}.
        </p>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className={primaryButtonClass}
        >
          {pending ? "Creating…" : "Create cycle"}
        </button>
        <Link href="/cycles" className={secondaryButtonClass}>
          Cancel
        </Link>
        <p className="text-sm text-text-muted">
          After creating, the cycle workspace opens so you can record evidence.
        </p>
      </div>
    </form>
  );
}
