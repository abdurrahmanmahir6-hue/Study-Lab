"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import {
  archiveCycleAction,
  completeCycleAction,
  confirmStageAction,
  reopenCycleAction,
  saveCycleAction,
  skipStageAction,
} from "@/app/actions/cycles";
import {
  STAGE_CHECKLISTS,
  type CycleDetail,
  type ErrorCode,
} from "@/lib/contracts/cycles";
import { ConfirmDialog } from "./confirm-dialog";
import {
  buildSaveInput,
  completionBlockersFor,
  draftFromDetail,
  effectiveStatusFor,
  formatDateTime,
  groupedTopicOptions,
  isCoreStage,
  isDraftDirty,
  isEffectivelyConfirmed,
  previewProgress,
  stageDraftIsDirty,
  stageLabel,
  STAGE_STATUS_LABELS,
  type CompletionIssue,
  type CycleDraft,
  type TopicOption,
} from "./cycle-utils";
import { ProgressIndicator } from "./progress-indicator";
import { CycleStatusBadge, StageStatusBadge } from "./status-badge";

const inputClass =
  "w-full rounded-lg border border-border bg-background px-3 py-2.5 text-foreground disabled:opacity-60";
const primaryButtonClass =
  "inline-flex items-center justify-center rounded-lg bg-accent-fill px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50";
const secondaryButtonClass =
  "inline-flex items-center justify-center rounded-lg border border-border bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted disabled:opacity-50";
const dangerButtonClass =
  "inline-flex items-center justify-center rounded-lg border border-danger bg-surface px-4 py-2.5 text-sm font-medium text-danger transition-colors hover:bg-surface-muted disabled:opacity-50";

type DialogKind = "complete" | "reopen" | "archive" | "discard" | "reload" | "leave";

interface CycleErrorShape {
  code: ErrorCode;
  message: string;
  fields?: Record<string, string>;
}

const FIELD_FOCUS_IDS: { field: string; id: string }[] = [
  { field: "title", id: "cycle-title" },
  { field: "problem", id: "cycle-problem" },
  { field: "primaryTopicId", id: "cycle-primary-topic" },
  { field: "notes", id: "stage-notes" },
  { field: "topicIds", id: "cycle-primary-topic" },
];

export function CycleEditor({
  initialCycle,
  initialStageKey,
  topicOptions,
}: {
  initialCycle: CycleDetail;
  initialStageKey: string;
  topicOptions: TopicOption[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [saved, setSaved] = useState<CycleDetail>(initialCycle);
  const [draft, setDraft] = useState<CycleDraft>(() => draftFromDetail(initialCycle));
  const [selectedStageKey, setSelectedStageKey] = useState(initialStageKey);
  const [checklist, setChecklist] = useState<string[]>([]);
  const [skipReason, setSkipReason] = useState(() => {
    const stage = initialCycle.stages.find((s) => s.stageKey === initialStageKey);
    return stage?.skipReason ?? "";
  });
  const [topicFilter, setTopicFilter] = useState("");
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<CycleErrorShape | null>(null);
  const [inspectedSaved, setInspectedSaved] = useState<CycleDetail | null>(null);
  const [completionIssues, setCompletionIssues] = useState<CompletionIssue[] | null>(null);
  const [lastMessage, setLastMessage] = useState("");
  const [dialog, setDialog] = useState<{ kind: DialogKind } | null>(null);

  const stageHeadingRef = useRef<HTMLHeadingElement>(null);
  const completionHeadingRef = useRef<HTMLHeadingElement>(null);
  const reloadModeRef = useRef<"reload" | "inspect" | null>(null);
  const leaveUrlRef = useRef<string>("");
  const leaveAnchorRef = useRef<HTMLElement | null>(null);

  const readOnly = saved.status === "archived" || saved.status === "completed";
  const isArchived = saved.status === "archived";
  const dirty = !readOnly && isDraftDirty(saved, draft);
  const pending = pendingAction !== null;

  const selectedStage =
    saved.stages.find((stage) => stage.stageKey === selectedStageKey) ??
    saved.stages[0];
  const selectedDraft = selectedStage ? draft.stages[selectedStage.stageKey] : undefined;
  const effectiveStatus = selectedStage
    ? effectiveStatusFor(saved, selectedStage, draft)
    : "pending";
  const confirmedEffective = selectedStage
    ? isEffectivelyConfirmed(saved, selectedStage, draft)
    : false;
  const evidenceDirty = selectedStage
    ? (selectedDraft?.notes !== selectedStage.notes ||
      (selectedStage.stageKey === "problem" && draft.problem !== saved.problem))
    : false;

  const checklistItems =
    (STAGE_CHECKLISTS as Record<string, readonly string[]>)[
      selectedStage?.stageKey ?? ""
    ] ?? [];
  const checklistComplete =
    checklistItems.length > 0 &&
    checklistItems.every((item) => checklist.includes(item));

  const preview = previewProgress(saved, draft);
  const primaryTopicTitle =
    topicOptions.find((topic) => topic.id === saved.primaryTopicId)?.title ??
    saved.topics.find((topic) => topic.isPrimary)?.title ??
    "No primary topic";

  function applyDetail(detail: CycleDetail) {
    setSaved(detail);
    setDraft(draftFromDetail(detail));
    setFieldErrors({});
    setGeneralError(null);
    setConflict(null);
    setInspectedSaved(null);
    setCompletionIssues(null);
    setChecklist([]);
    const stage = detail.stages.find((s) => s.stageKey === selectedStageKey);
    setSkipReason(stage?.skipReason ?? "");
  }

  function focusFirstInvalidField(fields: Record<string, string>) {
    requestAnimationFrame(() => {
      for (const { field, id } of FIELD_FOCUS_IDS) {
        if (fields[field]) {
          document.getElementById(id)?.focus();
          return;
        }
      }
    });
  }

  function handleResultError(
    error: CycleErrorShape,
    options: { completionIssues?: boolean } = {},
  ) {
    if (error.code === "revision_conflict") {
      setConflict(error);
      setLastMessage(
        "This cycle was changed by another save. Your draft has not been overwritten.",
      );
      return;
    }
    const fields = error.fields ?? {};
    setFieldErrors(fields);
    setGeneralError(error.message);
    setLastMessage(error.message);
    if (options.completionIssues && Object.keys(fields).length > 0) {
      const stageKeys = new Set(saved.stages.map((s) => s.stageKey));
      const issues: CompletionIssue[] = Object.entries(fields)
        .filter(([key]) => key === "problem" || stageKeys.has(key))
        .map(([key, message]) => ({
          stageKey: key === "problem" ? "problem" : key,
          label: stageLabel(key === "problem" ? "problem" : key),
          message,
        }));
      if (issues.length > 0) setCompletionIssues(issues);
    }
    focusFirstInvalidField(fields);
  }

  function setUnexpectedError() {
    const message =
      "Something went wrong while contacting the server. Your edits are still here — please try again.";
    setGeneralError(message);
    setLastMessage(message);
  }

  /** Saves the current draft if dirty. Returns the fresh detail, or null on failure. */
  async function saveOnce(
    draftSnapshot: CycleDraft,
    savedSnapshot: CycleDetail,
  ): Promise<CycleDetail | null> {
    if (!isDraftDirty(savedSnapshot, draftSnapshot)) return savedSnapshot;
    try {
      const result = await saveCycleAction(buildSaveInput(savedSnapshot, draftSnapshot));
      if (result.ok) {
        applyDetail(result.data);
        return result.data;
      }
      handleResultError(result.error);
      return null;
    } catch {
      setUnexpectedError();
      return null;
    }
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || readOnly) return;
    if (!dirty) {
      setLastMessage("No changes to save.");
      return;
    }
    setPendingAction("save");
    try {
      const latest = await saveOnce(draft, saved);
      if (latest) setLastMessage("Changes saved.");
    } finally {
      setPendingAction(null);
    }
  }

  async function handleConfirmStage() {
    if (pending || readOnly || !selectedStage || !checklistComplete) return;
    const stageKey = selectedStage.stageKey;
    const notesSnapshot = draft.stages[stageKey]?.notes ?? selectedStage.notes;
    setPendingAction("confirm");
    try {
      let latest = saved;
      if (dirty) {
        const savedDetail = await saveOnce(draft, saved);
        if (!savedDetail) return;
        latest = savedDetail;
      }
      const result = await confirmStageAction({
        cycleId: saved.id,
        stageKey,
        expectedRevision: latest.revision,
        confirmed: true,
        notes: notesSnapshot,
      });
      if (result.ok) {
        applyDetail(result.data);
        setLastMessage(`${stageLabel(stageKey)} confirmed.`);
      } else {
        handleResultError(result.error);
      }
    } catch {
      setUnexpectedError();
    } finally {
      setPendingAction(null);
    }
  }

  async function handleSkipStage() {
    if (pending || readOnly || !selectedStage) return;
    const reason = skipReason.trim();
    if (!reason || selectedDraft?.isRequired) return;
    const stageKey = selectedStage.stageKey;
    setPendingAction("skip");
    try {
      let latest = saved;
      if (dirty) {
        const savedDetail = await saveOnce(draft, saved);
        if (!savedDetail) return;
        latest = savedDetail;
      }
      const result = await skipStageAction({
        cycleId: saved.id,
        stageKey,
        expectedRevision: latest.revision,
        reason,
      });
      if (result.ok) {
        applyDetail(result.data);
        setLastMessage(`${stageLabel(stageKey)} skipped.`);
      } else {
        handleResultError(result.error);
      }
    } catch {
      setUnexpectedError();
    } finally {
      setPendingAction(null);
    }
  }

  async function handleCompleteAttempt() {
    if (pending || readOnly) return;
    setPendingAction("complete");
    try {
      let latest = saved;
      if (dirty) {
        const savedDetail = await saveOnce(draft, saved);
        if (!savedDetail) return;
        latest = savedDetail;
      }
      const blockers = completionBlockersFor(latest);
      if (blockers.length > 0) {
        setCompletionIssues(blockers);
        setLastMessage(
          "This cycle cannot be completed yet. Review the unresolved stages.",
        );
        requestAnimationFrame(() => completionHeadingRef.current?.focus());
        return;
      }
      setDialog({ kind: "complete" });
    } finally {
      setPendingAction(null);
    }
  }

  function startRefresh(mode: "reload" | "inspect") {
    reloadModeRef.current = mode;
    setPendingAction(mode);
    router.refresh();
  }

  function reloadFromSavedVersion(detail: CycleDetail) {
    applyDetail(detail);
    setLastMessage(
      "Reloaded the saved version. Your previous draft was discarded.",
    );
  }

  async function runDialogAction() {
    if (!dialog) return;
    const kind = dialog.kind;

    if (kind === "discard") {
      setDraft(draftFromDetail(saved));
      setChecklist([]);
      setSkipReason(selectedStage?.skipReason ?? "");
      setFieldErrors({});
      setGeneralError(null);
      setDialog(null);
      setLastMessage("Unsaved changes discarded.");
      return;
    }
    if (kind === "reload") {
      setDialog(null);
      if (inspectedSaved) reloadFromSavedVersion(inspectedSaved);
      else startRefresh("reload");
      return;
    }
    if (kind === "leave") {
      const url = leaveUrlRef.current;
      setDialog(null);
      if (url) window.location.href = url;
      return;
    }

    setPendingAction(kind);
    try {
      const input = { cycleId: saved.id, expectedRevision: saved.revision };
      const result =
        kind === "complete"
          ? await completeCycleAction(input)
          : kind === "reopen"
            ? await reopenCycleAction(input)
            : await archiveCycleAction(input);
      if (result.ok) {
        applyDetail(result.data);
        setDialog(null);
        setLastMessage(
          kind === "complete"
            ? "Cycle completed."
            : kind === "reopen"
              ? "Cycle reopened. You can edit it again."
              : "Cycle archived. It is now read-only.",
        );
      } else {
        setDialog(null);
        handleResultError(result.error, { completionIssues: kind === "complete" });
      }
    } catch {
      setDialog(null);
      setUnexpectedError();
    } finally {
      setPendingAction(null);
    }
  }

  function cancelDialog() {
    const wasLeave = dialog?.kind === "leave";
    setDialog(null);
    if (isArchived) return;
    if (wasLeave) {
      requestAnimationFrame(() => leaveAnchorRef.current?.focus());
    }
  }

  // Adopt fresh server props only when the learner asked to reload/inspect
  // after a conflict; ordinary re-renders never overwrite the draft.
  useEffect(() => {
    const mode = reloadModeRef.current;
    if (!mode) return;
    reloadModeRef.current = null;
    setPendingAction(null);
    if (mode === "reload") {
      setSaved(initialCycle);
      setDraft(draftFromDetail(initialCycle));
      setFieldErrors({});
      setGeneralError(null);
      setConflict(null);
      setInspectedSaved(null);
      setCompletionIssues(null);
      setChecklist([]);
      const stage = initialCycle.stages.find((s) => s.stageKey === selectedStageKey);
      setSkipReason(stage?.skipReason ?? "");
      setLastMessage(
        "Reloaded the saved version. Your previous draft was discarded.",
      );
    } else {
      setInspectedSaved(initialCycle);
      setLastMessage(
        "Saved version loaded for inspection. Your draft is unchanged.",
      );
    }
    // selectedStageKey is intentionally read once for this adoption.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCycle]);

  // Warn before closing/reloading the tab with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty]);

  // Guard in-app navigation to other pages while dirty.
  useEffect(() => {
    if (!dirty || dialog) return;
    function handleClick(event: MouseEvent) {
      const target = event.target as Element | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) {
        return;
      }
      let url: URL;
      try {
        url = new URL(anchor.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname) return;
      event.preventDefault();
      event.stopPropagation();
      leaveUrlRef.current = anchor.href;
      leaveAnchorRef.current = anchor;
      setDialog({ kind: "leave" });
    }
    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, [dirty, dialog]);

  function selectStage(stageKey: string, focusHeading = false) {
    if (pending) return;
    if (stageKey !== selectedStageKey) {
      setSelectedStageKey(stageKey);
      setChecklist([]);
      const stage = saved.stages.find((s) => s.stageKey === stageKey);
      setSkipReason(stage?.skipReason ?? "");
      setFieldErrors({});
      setGeneralError(null);
    }
    if (pathname) {
      router.replace(`${pathname}?stage=${stageKey}`, { scroll: false });
    }
    if (focusHeading) {
      requestAnimationFrame(() => stageHeadingRef.current?.focus());
    }
  }

  function updateSelectedNotes(notes: string) {
    if (!selectedStage) return;
    setDraft((current) => ({
      ...current,
      stages: {
        ...current.stages,
        [selectedStage.stageKey]: {
          notes,
          isRequired: current.stages[selectedStage.stageKey]?.isRequired ?? selectedStage.isRequired,
        },
      },
    }));
    setChecklist([]);
  }

  function handlePrimaryTopicChange(nextPrimary: string) {
    setDraft((current) => {
      const topicIds = [...current.topicIds];
      if (
        current.primaryTopicId &&
        current.primaryTopicId !== nextPrimary &&
        !topicIds.includes(current.primaryTopicId)
      ) {
        topicIds.push(current.primaryTopicId);
      }
      return {
        ...current,
        primaryTopicId: nextPrimary,
        topicIds: topicIds.filter((id) => id !== nextPrimary),
      };
    });
  }

  const filteredAdditionalTopics = topicOptions.filter((topic) => {
    if (topic.id === draft.primaryTopicId) return false;
    const query = topicFilter.trim().toLowerCase();
    return (
      query === "" ||
      topic.title.toLowerCase().includes(query) ||
      (topic.phaseTitle ?? "").toLowerCase().includes(query)
    );
  });

  const saveStateText =
    pendingAction === "save"
      ? "Saving…"
      : dirty
        ? "Unsaved changes"
        : `Saved · revision ${saved.revision}`;

  const dialogContent: Record<
    DialogKind,
    { title: string; description: ReactNode; confirmLabel: string; danger?: boolean }
  > = {
    complete: {
      title: "Complete this cycle?",
      description:
        "Every required stage is confirmed and every optional stage is completed or skipped. Completing marks the cycle read-only until it is reopened.",
      confirmLabel: "Complete cycle",
    },
    reopen: {
      title: "Reopen this cycle?",
      description:
        "The cycle will return to “In progress” and can be edited again. If it was counted as completed, that count will decrease until it is completed again.",
      confirmLabel: "Reopen cycle",
    },
    archive: {
      title: "Archive this cycle?",
      description: (
        <>
          Archiving makes this cycle read-only. It will only appear in the cycle list
          when you filter by Archived.
          {dirty ? " You have unsaved changes — archiving will discard them." : ""}
        </>
      ),
      confirmLabel: "Archive cycle",
      danger: true,
    },
    discard: {
      title: "Discard unsaved changes?",
      description:
        "Your edits since the last save will be replaced by the saved version. This cannot be undone.",
      confirmLabel: "Discard changes",
      danger: true,
    },
    reload: {
      title: "Reload the saved version?",
      description:
        "Your local draft will be replaced by the version currently saved on the server. This cannot be undone.",
      confirmLabel: "Reload saved version",
      danger: true,
    },
    leave: {
      title: "Leave with unsaved changes?",
      description:
        "You have unsaved changes in this cycle. Leaving will discard them — they are not saved anywhere else.",
      confirmLabel: "Discard and leave",
      danger: true,
    },
  };

  return (
    <div className="mt-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <CycleStatusBadge status={saved.status} />
            {dirty ? (
              <span className="inline-flex rounded-full border border-border bg-surface-muted px-2.5 py-1 text-xs font-medium text-text-muted">
                Unsaved changes
              </span>
            ) : null}
          </div>
          <div className="mt-3 max-w-md">
            <ProgressIndicator
              completed={dirty ? preview.requiredCompleted : saved.progress.requiredCompleted}
              total={dirty ? preview.requiredTotal : saved.progress.requiredTotal}
              preview={dirty}
            />
          </div>
          <p className="mt-2 text-sm text-text-muted">
            Primary topic: <span className="font-medium text-foreground">{primaryTopicTitle}</span>
            {saved.topics.length > 1
              ? ` · ${saved.topics.length - 1} additional`
              : ""}
            {saved.completedAt
              ? ` · Completed ${formatDateTime(saved.completedAt)}`
              : ` · Updated ${formatDateTime(saved.updatedAt)}`}
          </p>
        </div>
        {!readOnly ? (
          <div className="flex flex-wrap items-center gap-2">
            <span
              role="status"
              aria-live="polite"
              className="text-sm font-medium text-text-muted"
            >
              {pendingAction === "save" ? "Saving…" : saveStateText}
            </span>
            {dirty ? (
              <button
                type="button"
                disabled={pending}
                onClick={() => setDialog({ kind: "discard" })}
                className={secondaryButtonClass}
              >
                Discard changes
              </button>
            ) : null}
            <button
              type="submit"
              form="cycle-editor-form"
              disabled={pending || !dirty}
              className={primaryButtonClass}
            >
              {pendingAction === "save" ? "Saving…" : "Save changes"}
            </button>
          </div>
        ) : (
          <p role="status" className="text-sm font-medium text-text-muted">
            {isArchived ? "Archived — read-only" : "Completed — read-only"}
          </p>
        )}
      </header>

      <span aria-live="polite" className="sr-only">
        {lastMessage}
      </span>

      {isArchived ? (
        <section
          aria-labelledby="cycle-archived-heading"
          className="mt-6 rounded-xl border border-border bg-surface p-5 sm:p-6"
        >
          <h2 id="cycle-archived-heading" className="font-semibold tracking-tight">
            This cycle is archived and read-only
          </h2>
          <p className="mt-1 max-w-2xl text-text-muted">
            Archived cycles keep their saved evidence but cannot be edited. Return to
            the list to find other cycles, or filter by Archived to see this one again.
          </p>
          <Link href="/cycles" className={`${secondaryButtonClass} mt-4`}>
            Back to cycles
          </Link>
        </section>
      ) : null}

      {saved.status === "completed" ? (
        <section
          aria-labelledby="cycle-completed-heading"
          className="mt-6 rounded-xl border border-border bg-surface p-5 sm:p-6"
        >
          <h2 id="cycle-completed-heading" className="font-semibold tracking-tight">
            This cycle is completed
          </h2>
          <p className="mt-1 max-w-2xl text-text-muted">
            This is a read-only summary of the saved evidence. Reopen the cycle to make
            changes — reopening returns it to “In progress”.
          </p>
        </section>
      ) : null}

      {conflict ? (
        <section
          role="alert"
          aria-labelledby="cycle-conflict-heading"
          className="mt-6 rounded-xl border border-danger bg-surface p-5 sm:p-6"
        >
          <h2 id="cycle-conflict-heading" className="font-semibold text-danger">
            This cycle was changed by another save
          </h2>
          <p className="mt-1 max-w-2xl text-text-muted">
            {conflict.message} Your draft below has <strong>not</strong> been
            overwritten and nothing from this editor was saved. You are editing
            revision {saved.revision}
            {conflict.fields?.currentRevision
              ? `; the saved revision is ${conflict.fields.currentRevision}`
              : ""}
            .
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={pending}
              onClick={() => startRefresh("inspect")}
              className={secondaryButtonClass}
            >
              {pendingAction === "inspect" ? "Loading saved version…" : "Inspect saved version"}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setDialog({ kind: "reload" })}
              className={dangerButtonClass}
            >
              Reload saved version
            </button>
          </div>
          <p className="mt-3 text-sm text-text-muted">
            Inspecting shows the saved version beside your draft without touching it.
            Reloading replaces your draft with the saved version.
          </p>
        </section>
      ) : null}

      {inspectedSaved ? (
        <section
          aria-labelledby="cycle-inspected-heading"
          className="mt-6 rounded-xl border border-border bg-surface p-5 sm:p-6"
        >
          <h2 id="cycle-inspected-heading" className="font-semibold tracking-tight">
            Saved version — revision {inspectedSaved.revision}
          </h2>
          <p className="mt-1 text-sm text-text-muted">
            Updated {formatDateTime(inspectedSaved.updatedAt)} · Status{" "}
            {inspectedSaved.status.replaceAll("_", " ")}
          </p>
          <dl className="mt-4 space-y-3">
            <div>
              <dt className="text-sm font-medium text-text-muted">Title</dt>
              <dd>{inspectedSaved.title}</dd>
            </div>
            <div>
              <dt className="text-sm font-medium text-text-muted">Problem statement</dt>
              <dd className="whitespace-pre-wrap">
                {inspectedSaved.problem || <em>No problem statement saved.</em>}
              </dd>
            </div>
          </dl>
          <h3 className="mt-4 text-sm font-semibold text-text-muted">Stages</h3>
          <ul className="mt-2 space-y-2 text-sm">
            {inspectedSaved.stages.map((stage) => (
              <li key={stage.stageKey} className="rounded-lg bg-surface-muted/50 px-3 py-2">
                <span className="font-medium">{stageLabel(stage.stageKey)}</span> —{" "}
                {STAGE_STATUS_LABELS[stage.status]}
                {stage.isRequired ? " · Required" : " · Optional"}
                {stage.notes ? (
                  <span className="mt-0.5 block whitespace-pre-wrap text-text-muted">
                    {stage.notes}
                  </span>
                ) : null}
                {stage.skipReason ? (
                  <span className="mt-0.5 block text-text-muted">
                    Skip reason: {stage.skipReason}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={pending}
              onClick={() => reloadFromSavedVersion(inspectedSaved)}
              className={primaryButtonClass}
            >
              Reload this saved version
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setInspectedSaved(null)}
              className={secondaryButtonClass}
            >
              Keep my draft
            </button>
          </div>
        </section>
      ) : null}

      {generalError ? (
        <div role="alert" className="mt-6 rounded-xl border border-danger bg-surface p-5">
          <h2 className="font-semibold text-danger">Could not save changes</h2>
          <p className="mt-1 text-text-muted">{generalError}</p>
          {Object.keys(fieldErrors).length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {Object.entries(fieldErrors).map(([field, message]) => (
                <li key={field}>{message}</li>
              ))}
            </ul>
          ) : null}
          <p className="mt-2 text-sm text-text-muted">
            Your editor contents are still here. Fix the problem and try again.
          </p>
        </div>
      ) : null}

      {completionIssues && completionIssues.length > 0 ? (
        <section
          aria-labelledby="cycle-completion-issues-heading"
          className="mt-6 rounded-xl border border-border bg-surface p-5 sm:p-6"
        >
          <h2
            id="cycle-completion-issues-heading"
            ref={completionHeadingRef}
            tabIndex={-1}
            className="font-semibold tracking-tight"
          >
            This cycle cannot be completed yet
          </h2>
          <p className="mt-1 text-text-muted">
            Resolve each item below, save, and try completing again.
          </p>
          <ul className="mt-3 space-y-2">
            {completionIssues.map((issue, index) => (
              <li key={`${issue.stageKey}-${index}`}>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => selectStage(issue.stageKey, true)}
                  className="rounded-md text-left font-medium text-accent underline-offset-4 hover:underline disabled:opacity-50"
                >
                  {issue.message}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <form
        id="cycle-editor-form"
        onSubmit={handleSave}
        noValidate
        className="mt-6 space-y-6"
      >
        {!readOnly ? (
          <section
            aria-labelledby="cycle-title-heading"
            className="rounded-xl border border-border bg-surface p-5 sm:p-6"
          >
            <h2 id="cycle-title-heading" className="sr-only">
              Cycle title and topics
            </h2>
            <div>
              <label htmlFor="cycle-title" className="text-sm font-medium">
                Cycle title
              </label>
              <input
                id="cycle-title"
                type="text"
                required
                value={draft.title}
                disabled={pending}
                onChange={(event) => {
                  const title = event.currentTarget.value;
                  setDraft((current) => ({ ...current, title }));
                }}
                aria-invalid={fieldErrors.title ? true : undefined}
                aria-describedby={fieldErrors.title ? "cycle-title-error" : undefined}
                className={`${inputClass} mt-1.5`}
              />
              {fieldErrors.title ? (
                <p id="cycle-title-error" className="mt-1.5 text-sm text-danger">
                  {fieldErrors.title}
                </p>
              ) : null}
            </div>

            <details className="mt-5">
              <summary className="cursor-pointer rounded-md text-sm font-medium">
                Linked topics — primary: {primaryTopicTitle}
                {draft.topicIds.length > 0
                  ? ` · ${draft.topicIds.length} additional (unsaved)`
                  : ""}
              </summary>
              <div className="mt-4 space-y-4">
                <div>
                  <label htmlFor="cycle-primary-topic" className="text-sm font-medium">
                    Primary topic
                  </label>
                  <select
                    id="cycle-primary-topic"
                    value={draft.primaryTopicId}
                    disabled={pending}
                    onChange={(event) => handlePrimaryTopicChange(event.target.value)}
                    aria-invalid={fieldErrors.primaryTopicId ? true : undefined}
                    aria-describedby={
                      fieldErrors.primaryTopicId ? "cycle-primary-error" : undefined
                    }
                    className={`${inputClass} mt-1.5`}
                  >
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
                  {fieldErrors.primaryTopicId || fieldErrors.topicIds ? (
                    <p id="cycle-primary-error" className="mt-1.5 text-sm text-danger">
                      {fieldErrors.primaryTopicId ?? fieldErrors.topicIds}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label htmlFor="cycle-topic-filter" className="text-sm font-medium">
                    Filter additional topics
                  </label>
                  <input
                    id="cycle-topic-filter"
                    type="search"
                    value={topicFilter}
                    disabled={pending}
                    onChange={(event) => setTopicFilter(event.target.value)}
                    className={`${inputClass} mt-1.5 max-w-md`}
                    placeholder="Search by topic or phase…"
                  />
                </div>

                <fieldset>
                  <legend className="text-sm font-medium">Additional topics</legend>
                  <div className="mt-2 max-h-72 space-y-3 overflow-y-auto rounded-lg border border-border p-4">
                    {filteredAdditionalTopics.length === 0 ? (
                      <p className="text-sm text-text-muted">
                        No additional topics to show.
                      </p>
                    ) : (
                      groupedTopicOptions(filteredAdditionalTopics).map((group) => (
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
                                    checked={draft.topicIds.includes(topic.id)}
                                    disabled={pending}
                                    onChange={(event) =>
                                      setDraft((current) => ({
                                        ...current,
                                        topicIds: event.target.checked
                                          ? [...new Set([...current.topicIds, topic.id])]
                                          : current.topicIds.filter(
                                              (id) => id !== topic.id,
                                            ),
                                      }))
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
            </details>
          </section>
        ) : null}

        <div className="grid items-start gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
          <nav
            aria-label="Cycle stages"
            className="rounded-xl border border-border bg-surface p-4 sm:p-5"
          >
            <h2 className="font-semibold tracking-tight">Stages</h2>
            <p className="mt-1 text-sm text-text-muted">
              Required stages {saved.progress.requiredCompleted} of{" "}
              {saved.progress.requiredTotal} completed
              {dirty ? " (saved progress; preview above)" : ""}.
            </p>
            <ol className="mt-4 flex flex-wrap gap-2 lg:flex-col lg:flex-nowrap">
              {saved.stages.map((stage) => {
                const selected = stage.stageKey === selectedStage?.stageKey;
                const status = readOnly
                  ? stage.status
                  : effectiveStatusFor(saved, stage, draft);
                const stageDirty = !readOnly && stageDraftIsDirty(stage, draft);
                const glyph =
                  status === "completed"
                    ? "✓"
                    : status === "skipped"
                      ? "—"
                      : status === "in_progress"
                        ? "●"
                        : "○";
                const draftRequired = draft.stages[stage.stageKey]?.isRequired ?? stage.isRequired;
                return (
                  <li key={stage.stageKey} className="min-w-0 flex-1 lg:flex-none">
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => selectStage(stage.stageKey)}
                      aria-current={selected ? "true" : undefined}
                      className={`w-full rounded-lg border px-3 py-2.5 text-left transition-colors disabled:opacity-50 ${
                        selected
                          ? "border-accent bg-surface-muted"
                          : "border-border bg-background hover:bg-surface-muted/60"
                      }`}
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <span aria-hidden="true">{glyph}</span>
                        <span className="min-w-0 truncate">
                          {stageLabel(stage.stageKey)}
                        </span>
                      </span>
                      <span className="mt-0.5 block text-xs text-text-muted">
                        {draftRequired ? "Required" : "Optional"} ·{" "}
                        {STAGE_STATUS_LABELS[status]}
                        {status === "completed" &&
                        isEffectivelyConfirmed(saved, stage, draft)
                          ? " · Confirmed"
                          : ""}
                        {stageDirty ? " · Unsaved" : ""}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>

            {!isArchived ? (
              <div className="mt-5 space-y-3 border-t border-border pt-4">
                <h3 className="text-sm font-semibold">Cycle actions</h3>
                {saved.status === "completed" ? (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => setDialog({ kind: "reopen" })}
                    className={`${secondaryButtonClass} w-full`}
                  >
                    {pendingAction === "reopen" ? "Reopening…" : "Reopen cycle"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => void handleCompleteAttempt()}
                    className={`${primaryButtonClass} w-full`}
                  >
                    {pendingAction === "complete" ? "Checking…" : "Complete cycle"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setDialog({ kind: "archive" })}
                  className={`${dangerButtonClass} w-full`}
                >
                  {pendingAction === "archive" ? "Archiving…" : "Archive cycle"}
                </button>
                <p className="text-xs text-text-muted">
                  {saved.status === "completed"
                    ? "Reopening returns this cycle to In progress."
                    : "Completion checks every required stage is confirmed and every optional stage is completed or skipped."}
                </p>
              </div>
            ) : null}
          </nav>

          {selectedStage && selectedDraft ? (
            <section
              aria-labelledby="stage-editor-heading"
              className="min-w-0 rounded-xl border border-border bg-surface p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2
                    id="stage-editor-heading"
                    ref={stageHeadingRef}
                    tabIndex={-1}
                    className="text-xl font-semibold tracking-tight"
                  >
                    {selectedStage.position}. {stageLabel(selectedStage.stageKey)}
                  </h2>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-text-muted">
                    <span>{selectedDraft.isRequired ? "Required" : "Optional"}</span>
                    <StageStatusBadge status={effectiveStatus} />
                    {confirmedEffective ? (
                      <span>
                        Confirmed {formatDateTime(selectedStage.confirmedAt)}
                      </span>
                    ) : null}
                  </p>
                </div>
              </div>

              {readOnly ? (
                <p className="mt-4 rounded-lg bg-surface-muted px-3 py-2 text-sm text-text-muted">
                  This stage is read-only because the cycle is{" "}
                  {isArchived ? "archived" : "completed"}.
                </p>
              ) : null}

              {selectedStage.stageKey === "problem" ? (
                <div className="mt-5">
                  <label htmlFor="cycle-problem" className="text-sm font-medium">
                    Main problem statement
                  </label>
                  <p className="mt-0.5 text-sm text-text-muted">
                    The canonical problem for this cycle. Changing it after the Problem
                    stage is confirmed will clear that confirmation when saved.
                  </p>
                  <textarea
                    id="cycle-problem"
                    rows={4}
                    value={draft.problem}
                    readOnly={readOnly}
                    disabled={pending}
                    onChange={(event) => {
                      const problem = event.currentTarget.value;
                      setDraft((current) => ({
                        ...current,
                        problem,
                      }));
                      setChecklist([]);
                    }}
                    aria-invalid={fieldErrors.problem ? true : undefined}
                    aria-describedby={
                      fieldErrors.problem ? "cycle-problem-error" : undefined
                    }
                    className={`${inputClass} mt-1.5`}
                  />
                  {fieldErrors.problem ? (
                    <p id="cycle-problem-error" className="mt-1.5 text-sm text-danger">
                      {fieldErrors.problem}
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div className="mt-5">
                <label htmlFor="stage-notes" className="text-sm font-medium">
                  {selectedStage.stageKey === "problem"
                    ? "Clarification, scope and research questions"
                    : "Stage evidence notes"}
                </label>
                <p className="mt-0.5 text-sm text-text-muted">
                  {selectedStage.stageKey === "problem"
                    ? "Notes for the Problem stage. The problem statement above is stored separately."
                    : "Record the evidence for this stage. Save changes before confirming it."}
                </p>
                <textarea
                  id="stage-notes"
                  rows={7}
                  value={selectedDraft.notes}
                  readOnly={readOnly}
                  disabled={pending}
                  onChange={(event) => updateSelectedNotes(event.target.value)}
                  aria-invalid={fieldErrors.notes ? true : undefined}
                  aria-describedby={fieldErrors.notes ? "stage-notes-error" : undefined}
                  className={`${inputClass} mt-1.5`}
                  placeholder={
                    selectedStage.stageKey === "problem"
                      ? "Scope, definitions, and the questions you will investigate…"
                      : "Evidence, findings, references, and reasoning for this stage…"
                  }
                />
                {fieldErrors.notes ? (
                  <p id="stage-notes-error" className="mt-1.5 text-sm text-danger">
                    {fieldErrors.notes}
                  </p>
                ) : null}
                {evidenceDirty && selectedStage.confirmedAt ? (
                  <p className="mt-1.5 text-sm text-text-muted">
                    Saving these evidence changes will clear this stage&apos;s
                    confirmation; you will need to confirm it again.
                  </p>
                ) : null}
              </div>

              <div className="mt-5">
                <label
                  htmlFor="stage-required"
                  className={`flex items-start gap-2.5 ${
                    isCoreStage(selectedStage.stageKey) || readOnly
                      ? "cursor-not-allowed"
                      : "cursor-pointer"
                  }`}
                >
                  <input
                    id="stage-required"
                    type="checkbox"
                    checked={selectedDraft.isRequired}
                    disabled={
                      pending ||
                      readOnly ||
                      isCoreStage(selectedStage.stageKey)
                    }
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        stages: {
                          ...current.stages,
                          [selectedStage.stageKey]: {
                            notes:
                              current.stages[selectedStage.stageKey]?.notes ??
                              selectedStage.notes,
                            isRequired: event.target.checked,
                          },
                        },
                      }))
                    }
                    className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
                  />
                  <span>
                    <span className="text-sm font-medium">
                      Required for this cycle
                    </span>
                    <span className="mt-0.5 block text-sm text-text-muted">
                      {isCoreStage(selectedStage.stageKey)
                        ? "Core stage — always required and cannot be made optional."
                        : "Required stages must be confirmed before completion; optional stages can be completed or skipped with a reason."}
                    </span>
                  </span>
                </label>
              </div>

              {!readOnly ? (
                <>
                  <fieldset className="mt-6 rounded-lg border border-border p-4">
                    <legend className="px-1 text-sm font-semibold">
                      Evidence checklist
                    </legend>
                    <p className="text-sm text-text-muted">
                      Tick every item to acknowledge this stage&apos;s evidence.
                      Confirming saves your edits first, then records the confirmation.
                    </p>
                    <ul className="mt-3 space-y-2">
                      {checklistItems.map((item) => (
                        <li key={item}>
                          <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                            <input
                              type="checkbox"
                              checked={checklist.includes(item)}
                              disabled={pending}
                              onChange={(event) =>
                                setChecklist((current) =>
                                  event.target.checked
                                    ? [...new Set([...current, item])]
                                    : current.filter((value) => value !== item),
                                )
                              }
                              className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
                            />
                            <span>{item}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                    {confirmedEffective && !evidenceDirty ? (
                      <p className="mt-3 text-sm text-text-muted">
                        Confirmed on {formatDateTime(selectedStage.confirmedAt)}.
                        Editing the evidence above will clear this confirmation when
                        saved.
                      </p>
                    ) : null}
                    <button
                      type="button"
                      disabled={
                        pending ||
                        !checklistComplete ||
                        (confirmedEffective && !evidenceDirty)
                      }
                      onClick={() => void handleConfirmStage()}
                      className={`${primaryButtonClass} mt-4`}
                    >
                      {pendingAction === "confirm"
                        ? "Confirming…"
                        : confirmedEffective && !evidenceDirty
                          ? "Confirmed"
                          : "Confirm stage"}
                    </button>
                    {!checklistComplete &&
                    !(confirmedEffective && !evidenceDirty) ? (
                      <p className="mt-2 text-sm text-text-muted">
                        Tick every checklist item to enable confirmation.
                      </p>
                    ) : null}
                  </fieldset>

                  {selectedDraft.isRequired ? (
                    <p className="mt-5 rounded-lg bg-surface-muted px-3 py-2 text-sm text-text-muted">
                      This is a required stage and cannot be skipped. Complete and
                      confirm it to finish the cycle.
                    </p>
                  ) : (
                    <fieldset className="mt-5 rounded-lg border border-border p-4">
                      <legend className="px-1 text-sm font-semibold">Skip stage</legend>
                      {effectiveStatus === "skipped" && selectedStage.skipReason ? (
                        <p className="text-sm text-text-muted">
                          Currently skipped:{" "}
                          <span className="font-medium text-foreground">
                            {selectedStage.skipReason}
                          </span>
                        </p>
                      ) : null}
                      <label
                        htmlFor="stage-skip-reason"
                        className="mt-2 block text-sm font-medium"
                      >
                        Reason for skipping <span aria-hidden="true">*</span>
                      </label>
                      <textarea
                        id="stage-skip-reason"
                        rows={3}
                        required
                        value={skipReason}
                        disabled={pending}
                        onChange={(event) => setSkipReason(event.target.value)}
                        aria-describedby="stage-skip-reason-hint"
                        className={`${inputClass} mt-1.5`}
                        placeholder="Why is this stage not applicable to this cycle?"
                      />
                      <p id="stage-skip-reason-hint" className="mt-1 text-sm text-text-muted">
                        A reason is required to skip an optional stage. Your edits are
                        saved before the skip is recorded.
                      </p>
                      <button
                        type="button"
                        disabled={
                          pending ||
                          !skipReason.trim() ||
                          (effectiveStatus === "skipped" &&
                            skipReason.trim() === (selectedStage.skipReason ?? ""))
                        }
                        onClick={() => void handleSkipStage()}
                        className={`${secondaryButtonClass} mt-3`}
                      >
                        {pendingAction === "skip" ? "Skipping…" : "Skip stage"}
                      </button>
                    </fieldset>
                  )}
                </>
              ) : (
                <>
                  {selectedStage.status === "completed" &&
                  selectedStage.confirmedAt ? (
                    <p className="mt-5 text-sm text-text-muted">
                      Confirmed on {formatDateTime(selectedStage.confirmedAt)}.
                    </p>
                  ) : null}
                  {selectedStage.status === "skipped" && selectedStage.skipReason ? (
                    <p className="mt-2 text-sm text-text-muted">
                      Skipped: {selectedStage.skipReason}
                    </p>
                  ) : null}
                  <fieldset className="mt-5 rounded-lg border border-border p-4">
                    <legend className="px-1 text-sm font-semibold">
                      Evidence checklist
                    </legend>
                    <ul className="mt-2 space-y-1.5 text-sm text-text-muted">
                      {checklistItems.map((item) => (
                        <li key={item}>✓ {item}</li>
                      ))}
                    </ul>
                  </fieldset>
                </>
              )}
            </section>
          ) : null}
        </div>

        {!readOnly ? (
          <div className="flex flex-wrap items-center gap-3">
            <span role="status" aria-live="polite" className="text-sm text-text-muted">
              {saveStateText}
            </span>
            <button
              type="submit"
              disabled={pending || !dirty}
              className={primaryButtonClass}
            >
              {pendingAction === "save" ? "Saving…" : "Save changes"}
            </button>
            {dirty ? (
              <button
                type="button"
                disabled={pending}
                onClick={() => setDialog({ kind: "discard" })}
                className={secondaryButtonClass}
              >
                Discard changes
              </button>
            ) : null}
            <p className="text-sm text-text-muted">
              Edits stay in this editor until you save. Confirming or skipping a stage
              saves first.
            </p>
          </div>
        ) : null}
      </form>

      {dialog ? (
        <ConfirmDialog
          open
          title={dialogContent[dialog.kind].title}
          description={dialogContent[dialog.kind].description}
          confirmLabel={dialogContent[dialog.kind].confirmLabel}
          danger={dialogContent[dialog.kind].danger}
          pending={pending}
          onConfirm={() => void runDialogAction()}
          onCancel={cancelDialog}
        />
      ) : null}
    </div>
  );
}
