import type {
  CycleStageStatus,
  CycleStatus,
} from "@/lib/contracts/cycles";
import {
  CYCLE_STATUS_LABELS,
  STAGE_STATUS_LABELS,
} from "./cycle-utils";

const CYCLE_CLASSES: Record<CycleStatus, string> = {
  draft: "border-border bg-surface-muted text-text-muted",
  in_progress: "border-border bg-surface-muted text-foreground",
  completed: "border-accent-fill bg-accent-fill text-white",
  archived: "border-border bg-surface-muted text-text-muted",
};

export function CycleStatusBadge({ status }: { status: CycleStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${CYCLE_CLASSES[status]}`}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
      {CYCLE_STATUS_LABELS[status]}
    </span>
  );
}

const STAGE_CLASSES: Record<CycleStageStatus, string> = {
  pending: "border-border bg-surface-muted text-text-muted",
  in_progress: "border-border bg-surface-muted text-foreground",
  completed: "border-accent-fill bg-accent-fill text-white",
  skipped: "border-border bg-surface-muted text-text-muted",
};

const STAGE_GLYPHS: Record<CycleStageStatus, string> = {
  pending: "○",
  in_progress: "●",
  completed: "✓",
  skipped: "—",
};

export function StageStatusBadge({ status }: { status: CycleStageStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${STAGE_CLASSES[status]}`}
    >
      <span aria-hidden="true">{STAGE_GLYPHS[status]}</span>
      {STAGE_STATUS_LABELS[status]}
    </span>
  );
}
