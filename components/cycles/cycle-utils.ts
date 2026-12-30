import {
  CORE_STAGE_KEYS,
  type CycleDetail,
  type CycleStageSnapshot,
  type CycleStageStatus,
  type CycleStatus,
  type SaveCycleInput,
} from "@/lib/contracts/cycles";

export const STAGE_LABELS: Record<string, string> = {
  problem: "Problem",
  concept: "Concept",
  method: "Method",
  data: "Data",
  analysis: "Analysis",
  implementation: "Implementation",
  visualization: "Visualization",
  interpretation: "Interpretation",
  decision: "Decision",
  reflection: "Reflection",
  documentation: "Documentation",
};

export function stageLabel(stageKey: string): string {
  return (
    STAGE_LABELS[stageKey] ??
    stageKey.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase())
  );
}

export const CYCLE_STATUS_LABELS: Record<CycleStatus, string> = {
  draft: "Draft",
  in_progress: "In progress",
  completed: "Completed",
  archived: "Archived",
};

export const STAGE_STATUS_LABELS: Record<CycleStageStatus, string> = {
  pending: "Pending",
  in_progress: "In progress",
  completed: "Completed",
  skipped: "Skipped",
};

export function isCoreStage(stageKey: string): boolean {
  return (CORE_STAGE_KEYS as readonly string[]).includes(stageKey);
}

/**
 * Deterministic UTC rendering so server HTML and client hydration agree
 * regardless of the viewer's time zone (timestamps are stored as UTC ISO).
 */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const formatted = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(date);
  return `${formatted} UTC`;
}

export interface TopicOption {
  id: string;
  title: string;
  phaseId?: string;
  phaseTitle?: string;
}

export function groupedTopicOptions(topics: TopicOption[]): {
  phaseTitle: string;
  topics: TopicOption[];
}[] {
  const groups: { phaseTitle: string; topics: TopicOption[] }[] = [];
  const byPhase = new Map<string, TopicOption[]>();
  for (const topic of topics) {
    const key = topic.phaseTitle ?? "Topics";
    const existing = byPhase.get(key);
    if (existing) existing.push(topic);
    else {
      const list = [topic];
      byPhase.set(key, list);
      groups.push({ phaseTitle: key, topics: list });
    }
  }
  return groups;
}

export interface StageDraft {
  notes: string;
  isRequired: boolean;
}

export interface CycleDraft {
  title: string;
  problem: string;
  primaryTopicId: string;
  /** Additional topic IDs only (excludes the primary). */
  topicIds: string[];
  stages: Record<string, StageDraft>;
}

export function draftFromDetail(detail: CycleDetail): CycleDraft {
  const stages: Record<string, StageDraft> = {};
  for (const stage of detail.stages) {
    stages[stage.stageKey] = {
      notes: stage.notes,
      isRequired: stage.isRequired,
    };
  }
  return {
    title: detail.title,
    problem: detail.problem,
    primaryTopicId: detail.primaryTopicId,
    topicIds: detail.topics
      .filter((topic) => !topic.isPrimary)
      .map((topic) => topic.topicId),
    stages,
  };
}

function sameTopicSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((value, index) => value === sortedB[index]);
}

export function isDraftDirty(detail: CycleDetail, draft: CycleDraft): boolean {
  if (draft.title.trim() !== detail.title) return true;
  if (draft.problem !== detail.problem) return true;
  if (draft.primaryTopicId !== detail.primaryTopicId) return true;
  if (!sameTopicSet(draft.topicIds, detail.topics.filter((t) => !t.isPrimary).map((t) => t.topicId))) {
    return true;
  }
  for (const stage of detail.stages) {
    const stageDraft = draft.stages[stage.stageKey];
    if (!stageDraft) return true;
    if (stageDraft.notes !== stage.notes) return true;
    if (stageDraft.isRequired !== stage.isRequired) return true;
  }
  return false;
}

export function stageDraftIsDirty(
  stage: CycleStageSnapshot,
  draft: CycleDraft,
): boolean {
  const stageDraft = draft.stages[stage.stageKey];
  return (
    !stageDraft ||
    stageDraft.notes !== stage.notes ||
    stageDraft.isRequired !== stage.isRequired
  );
}

/**
 * What the server will show after a save: changing notes (or the canonical
 * problem, for the problem stage) clears confirmation and returns the
 * stage to in-progress; a skipped stage becoming required also reopens.
 */
export function effectiveStatusFor(
  detail: CycleDetail,
  stage: CycleStageSnapshot,
  draft: CycleDraft,
): CycleStageStatus {
  const stageDraft = draft.stages[stage.stageKey];
  if (stageDraft?.notes !== undefined && stageDraft.notes !== stage.notes) {
    return "in_progress";
  }
  if (
    stage.stageKey === "problem" &&
    draft.problem !== detail.problem &&
    (stage.status === "completed" || stage.confirmedAt)
  ) {
    return "in_progress";
  }
  if (stageDraft?.isRequired && stage.status === "skipped") {
    return "in_progress";
  }
  return stage.status;
}

export function isEffectivelyConfirmed(
  detail: CycleDetail,
  stage: CycleStageSnapshot,
  draft: CycleDraft,
): boolean {
  return (
    Boolean(stage.confirmedAt) &&
    effectiveStatusFor(detail, stage, draft) === "completed"
  );
}

export interface PreviewProgress {
  requiredCompleted: number;
  requiredTotal: number;
  requiredProgress: number;
}

export function previewProgress(
  detail: CycleDetail,
  draft: CycleDraft,
): PreviewProgress {
  let requiredTotal = 0;
  let requiredCompleted = 0;
  for (const stage of detail.stages) {
    const isRequired = draft.stages[stage.stageKey]?.isRequired ?? stage.isRequired;
    if (!isRequired) continue;
    requiredTotal += 1;
    if (effectiveStatusFor(detail, stage, draft) === "completed") {
      requiredCompleted += 1;
    }
  }
  return {
    requiredCompleted,
    requiredTotal,
    requiredProgress: requiredTotal === 0 ? 0 : requiredCompleted / requiredTotal,
  };
}

export interface CompletionIssue {
  stageKey: string;
  label: string;
  message: string;
}

function evidenceMessage(stage: CycleStageSnapshot, problem: string): string | null {
  if (stage.stageKey === "problem") {
    if (!problem.trim()) return "A problem statement is required.";
    if (!stage.notes.trim()) {
      return "Clarification notes (scope and research questions) are required.";
    }
    return null;
  }
  if (!stage.notes.trim()) return "Evidence notes are required.";
  return null;
}

/**
 * Client mirror of the server completion rules, used to show the
 * completion summary before calling the server. The server result is
 * always authoritative when the completion is submitted.
 */
export function completionBlockersFor(detail: CycleDetail): CompletionIssue[] {
  const issues: CompletionIssue[] = [];
  for (const stage of detail.stages) {
    const label = stageLabel(stage.stageKey);
    const evidence = evidenceMessage(stage, detail.problem);
    if (stage.isRequired) {
      if (stage.status !== "completed") {
        issues.push({ stageKey: stage.stageKey, label, message: `${label} must be completed.` });
      } else if (!stage.confirmedAt) {
        issues.push({ stageKey: stage.stageKey, label, message: `${label} must be confirmed by the learner.` });
      } else if (evidence) {
        issues.push({ stageKey: stage.stageKey, label, message: evidence });
      }
    } else if (stage.status === "skipped") {
      if (!stage.skipReason?.trim()) {
        issues.push({ stageKey: stage.stageKey, label, message: `Skipped ${label} requires a reason.` });
      }
    } else if (stage.status === "completed") {
      if (!stage.confirmedAt) {
        issues.push({ stageKey: stage.stageKey, label, message: `${label} must be confirmed by the learner.` });
      } else if (evidence) {
        issues.push({ stageKey: stage.stageKey, label, message: evidence });
      }
    } else {
      issues.push({
        stageKey: stage.stageKey,
        label,
        message: `${label} must be completed or skipped with a reason.`,
      });
    }
  }
  return issues;
}

export function buildSaveInput(detail: CycleDetail, draft: CycleDraft): SaveCycleInput {
  const stages: SaveCycleInput["stages"] = [];
  for (const stage of detail.stages) {
    const stageDraft = draft.stages[stage.stageKey];
    if (!stageDraft) continue;
    const edit: NonNullable<SaveCycleInput["stages"]>[number] = {
      stageKey: stage.stageKey,
    };
    let changed = false;
    if (stageDraft.notes !== stage.notes) {
      edit.notes = stageDraft.notes;
      changed = true;
    }
    if (stageDraft.isRequired !== stage.isRequired) {
      edit.isRequired = stageDraft.isRequired;
      changed = true;
    }
    if (changed) stages.push(edit);
  }

  const additional = draft.topicIds.filter((id) => id !== draft.primaryTopicId);
  const savedAdditional = detail.topics
    .filter((topic) => !topic.isPrimary)
    .map((topic) => topic.topicId);
  const topicsChanged =
    draft.primaryTopicId !== detail.primaryTopicId ||
    !sameTopicSet(additional, savedAdditional);

  return {
    cycleId: detail.id,
    expectedRevision: detail.revision,
    ...(draft.title.trim() !== detail.title ? { title: draft.title.trim() } : {}),
    ...(draft.problem !== detail.problem ? { problem: draft.problem } : {}),
    ...(topicsChanged
      ? { primaryTopicId: draft.primaryTopicId, topicIds: additional }
      : {}),
    ...(stages.length > 0 ? { stages } : {}),
  };
}
