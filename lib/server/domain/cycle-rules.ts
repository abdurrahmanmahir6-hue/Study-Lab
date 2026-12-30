import {
  CORE_STAGE_KEYS,
  CYCLE_STAGE_TEMPLATE,
  type CycleStageKey,
  type CycleStageStatus,
  type CycleStatus,
} from "../../contracts/cycles";

/**
 * Pure cycle domain rules (no database, no throwing of transport errors):
 * stage configuration, evidence requirements, completion blockers and
 * post-edit status derivation. The service layer translates the returned
 * field errors into `DomainError`s and persists the returned values.
 */

export interface StageRuleInput {
  stageKey: string;
  isRequired: boolean | number;
  status: CycleStageStatus | string;
  notes: string;
  skipReason?: string | null;
  confirmedAt?: string | null;
}

export interface StageConfigurationEntry {
  stageKey: CycleStageKey;
  position: number;
  isRequired: boolean;
}

const TEMPLATE_KEYS = new Set<string>(
  CYCLE_STAGE_TEMPLATE.map((stage) => stage.stageKey),
);

export function isCoreStageKey(stageKey: string): boolean {
  return (CORE_STAGE_KEYS as readonly string[]).includes(stageKey);
}

export function isKnownStageKey(stageKey: string): boolean {
  return TEMPLATE_KEYS.has(stageKey);
}

function toBoolean(value: boolean | number): boolean {
  return value === true || value === 1;
}

/**
 * Validate a requested stage configuration for creation. Returns field
 * errors keyed by input field name; an empty object means valid. Core
 * stages are always required, unknown keys are rejected, and a stage may
 * not appear in both lists.
 */
export function validateStageConfigurationInput(input: {
  requiredStageKeys?: readonly string[];
  optionalStageKeys?: readonly string[];
}): Record<string, string> {
  const fields: Record<string, string> = {};
  const required = input.requiredStageKeys ?? [];
  const optional = input.optionalStageKeys ?? [];

  for (const key of required) {
    if (!isKnownStageKey(key)) {
      fields.requiredStageKeys = `Unknown stage key "${key}".`;
      break;
    }
  }
  for (const key of optional) {
    if (!isKnownStageKey(key)) {
      fields.optionalStageKeys = `Unknown stage key "${key}".`;
      break;
    }
    if (isCoreStageKey(key)) {
      fields.optionalStageKeys = `Core stage "${key}" must be required and cannot be optional.`;
      break;
    }
  }
  if (!fields.requiredStageKeys && !fields.optionalStageKeys) {
    const overlap = optional.find((key) => required.includes(key));
    if (overlap) {
      fields.stageConfiguration = `Stage "${overlap}" cannot be both required and optional.`;
    }
  }
  return fields;
}

/**
 * Build the stored per-cycle configuration from the template: core stages
 * are required, listed stages follow the request, and every other
 * (non-core) stage defaults to optional. Assumes the input was validated
 * by {@link validateStageConfigurationInput}.
 */
export function buildStageConfiguration(input: {
  requiredStageKeys?: readonly string[];
  optionalStageKeys?: readonly string[];
}): StageConfigurationEntry[] {
  const required = new Set(input.requiredStageKeys ?? []);
  return CYCLE_STAGE_TEMPLATE.map((stage) => ({
    stageKey: stage.stageKey,
    position: stage.position,
    isRequired: stage.isCoreRequired || required.has(stage.stageKey),
  }));
}

/**
 * Validate a stored stage configuration. Returns field errors keyed by
 * stage key (empty object = valid): every template stage present exactly
 * once and every core stage required.
 */
export function validateStoredStageConfiguration(
  stages: readonly StageRuleInput[],
): Record<string, string> {
  const fields: Record<string, string> = {};
  const seen = new Set<string>();

  for (const stage of stages) {
    if (seen.has(stage.stageKey)) {
      fields[stage.stageKey] = `Duplicate stage "${stage.stageKey}".`;
      continue;
    }
    seen.add(stage.stageKey);
    if (isCoreStageKey(stage.stageKey) && !toBoolean(stage.isRequired)) {
      fields[stage.stageKey] =
        `Core stage "${stage.stageKey}" must be required.`;
    }
  }
  for (const coreKey of CORE_STAGE_KEYS) {
    if (!seen.has(coreKey)) {
      fields[coreKey] = `Core stage "${coreKey}" is missing.`;
    }
  }
  return fields;
}

/**
 * Evidence requirement for one stage, or `null` when evidence is present.
 * For the problem stage the canonical `learning_cycle.problem` and the
 * stage's clarification notes are validated together (the statement is
 * never copied into the notes). Every other stage needs its own nonblank
 * notes.
 */
export function stageEvidenceBlocker(
  stage: StageRuleInput,
  canonicalProblem: string,
): string | null {
  if (stage.stageKey === "problem") {
    if (!canonicalProblem.trim()) {
      return "A nonblank canonical problem statement is required.";
    }
    if (!stage.notes.trim()) {
      return "Problem clarification notes (scope and research questions) are required.";
    }
    return null;
  }
  if (!stage.notes.trim()) {
    return "Stage notes (evidence) are required.";
  }
  return null;
}

export function stageHasEvidence(
  stage: StageRuleInput,
  canonicalProblem: string,
): boolean {
  return stageEvidenceBlocker(stage, canonicalProblem) === null;
}

/** A stage is ready to count as completed when confirmed with evidence. */
export function isStageCompletedWithEvidence(
  stage: StageRuleInput,
  canonicalProblem: string,
): boolean {
  return (
    stage.status === "completed" &&
    Boolean(stage.confirmedAt) &&
    stageHasEvidence(stage, canonicalProblem)
  );
}

/**
 * Completion blockers keyed by stage key (docs/database-design.md §5.3):
 * every required stage completed with confirmed evidence; every optional
 * stage either completed with confirmed evidence or skipped with a
 * nonblank reason. Pending/in-progress stages block completion.
 */
export function completionBlockers(
  problem: string,
  stages: readonly StageRuleInput[],
): Record<string, string> {
  const fields: Record<string, string> = {
    ...validateStoredStageConfiguration(stages),
  };

  for (const stage of stages) {
    if (fields[stage.stageKey]) continue;
    const evidenceBlocker = stageEvidenceBlocker(stage, problem);

    if (toBoolean(stage.isRequired)) {
      if (stage.status !== "completed") {
        fields[stage.stageKey] = `Stage "${stage.stageKey}" must be completed.`;
      } else if (!stage.confirmedAt) {
        fields[stage.stageKey] =
          `Stage "${stage.stageKey}" must be confirmed by the learner.`;
      } else if (evidenceBlocker) {
        fields[stage.stageKey] = evidenceBlocker;
      }
    } else if (stage.status === "skipped") {
      if (!stage.skipReason?.trim()) {
        fields[stage.stageKey] =
          `Skipped stage "${stage.stageKey}" requires a reason.`;
      }
    } else if (stage.status === "completed") {
      if (!stage.confirmedAt) {
        fields[stage.stageKey] =
          `Stage "${stage.stageKey}" must be confirmed by the learner.`;
      } else if (evidenceBlocker) {
        fields[stage.stageKey] = evidenceBlocker;
      }
    } else {
      fields[stage.stageKey] =
        `Optional stage "${stage.stageKey}" must be completed or skipped with a reason.`;
    }
  }

  return fields;
}

export function isCycleCompletable(
  problem: string,
  stages: readonly StageRuleInput[],
): boolean {
  return Object.keys(completionBlockers(problem, stages)).length === 0;
}

/**
 * Resulting stage state after its notes change: confirmation is cleared
 * and the stage returns to `in_progress` (docs/database-design.md §3,
 * cycle_stage). Applies whatever the previous status was, including
 * `completed` and `skipped`.
 */
export function stageStateAfterNotesChange(
  stage: StageRuleInput,
  nextNotes: string,
): { notes: string; status: CycleStageStatus; skipReason: null; confirmedAt: null } {
  void stage;
  return {
    notes: nextNotes,
    status: "in_progress",
    skipReason: null,
    confirmedAt: null,
  };
}

/**
 * Resulting problem-stage state when the canonical problem statement
 * changes: any existing problem confirmation is invalidated. Returns
 * `null` when the problem stage is unaffected (already unconfirmed, or
 * not the problem stage).
 */
export function problemStageInvalidation(
  stage: StageRuleInput,
): { status: CycleStageStatus; skipReason: null; confirmedAt: null } | null {
  if (stage.stageKey !== "problem") return null;
  if (stage.status === "completed" || stage.confirmedAt) {
    return { status: "in_progress", skipReason: null, confirmedAt: null };
  }
  return null;
}

/**
 * Cycle status after an edit (docs/backend-design.md §9):
 * - a completed cycle that no longer satisfies completion rules returns
 *   to `in_progress`;
 * - a draft cycle moves to `in_progress` on the first meaningful stage
 *   activity;
 * - other statuses are unchanged (archived cycles are rejected by the
 *   caller before this is consulted).
 */
export function nextCycleStatusAfterEdit(args: {
  currentStatus: CycleStatus;
  problem: string;
  stages: readonly StageRuleInput[];
  hasMeaningfulStageActivity: boolean;
}): CycleStatus {
  switch (args.currentStatus) {
    case "completed":
      return isCycleCompletable(args.problem, args.stages)
        ? "completed"
        : "in_progress";
    case "draft":
      return args.hasMeaningfulStageActivity ? "in_progress" : "draft";
    case "in_progress":
    case "archived":
      return args.currentStatus;
  }
}
