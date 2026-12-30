/**
 * Serializable contracts for learning cycles (v0.1).
 *
 * This module is free of database and server-only dependencies so it can be
 * imported by Client Components, Server Actions and server services alike.
 * IDs and timestamps are strings at this boundary; timestamps are UTC
 * ISO 8601 text (see `docs/database-design.md`).
 */

import type { ErrorCode, Result } from "./result";

export const LEARNING_CYCLE_STATUSES = [
  "draft",
  "in_progress",
  "completed",
  "archived",
] as const;
export type CycleStatus = (typeof LEARNING_CYCLE_STATUSES)[number];
/** Alias matching the persisted table name. */
export type LearningCycleStatus = CycleStatus;

export const CYCLE_STAGE_STATUSES = [
  "pending",
  "in_progress",
  "completed",
  "skipped",
] as const;
export type CycleStageStatus = (typeof CYCLE_STAGE_STATUSES)[number];

/**
 * Default stage template in display order. The five core stages
 * (`problem`, `analysis`, `interpretation`, `decision`, `reflection`) must
 * always be required; every other stage is required only when the cycle's
 * stored configuration says so. Configuration is saved on each cycle's stage
 * rows so later template changes never alter existing cycles.
 */
export const CYCLE_STAGE_TEMPLATE = [
  { stageKey: "problem", position: 1, isCoreRequired: true },
  { stageKey: "concept", position: 2, isCoreRequired: false },
  { stageKey: "method", position: 3, isCoreRequired: false },
  { stageKey: "data", position: 4, isCoreRequired: false },
  { stageKey: "analysis", position: 5, isCoreRequired: true },
  { stageKey: "implementation", position: 6, isCoreRequired: false },
  { stageKey: "visualization", position: 7, isCoreRequired: false },
  { stageKey: "interpretation", position: 8, isCoreRequired: true },
  { stageKey: "decision", position: 9, isCoreRequired: true },
  { stageKey: "reflection", position: 10, isCoreRequired: true },
  { stageKey: "documentation", position: 11, isCoreRequired: false },
] as const;

export type CycleStageKey =
  (typeof CYCLE_STAGE_TEMPLATE)[number]["stageKey"];

/** Prompts for the learner to review before explicitly confirming a stage. */
export const STAGE_CHECKLISTS: Record<CycleStageKey, readonly string[]> = {
  problem: ["The problem and scope are clear.", "The research questions are recorded."],
  concept: ["The relevant concepts are explained.", "Their connection to the problem is clear."],
  method: ["The chosen method is described.", "Its assumptions are considered."],
  data: ["The data source is described.", "Data limitations are recorded."],
  analysis: ["The analysis and findings are recorded.", "The evidence supports the findings."],
  implementation: ["The implementation is referenced.", "Important steps are explained."],
  visualization: ["The visualization is referenced.", "Its purpose and interpretation are clear."],
  interpretation: ["The findings are interpreted.", "Limitations are acknowledged."],
  decision: ["The decision is recorded.", "Its rationale follows from the evidence."],
  reflection: ["Learning and limitations are reflected on.", "Possible improvements are recorded."],
  documentation: ["Relevant references are recorded.", "The work can be revisited."],
};

export const CORE_STAGE_KEYS = [
  "problem",
  "analysis",
  "interpretation",
  "decision",
  "reflection",
] as const;
export type CoreStageKey = (typeof CORE_STAGE_KEYS)[number];

/** Convenience aliases for the template constants above. */
export const STAGE_TEMPLATE = CYCLE_STAGE_TEMPLATE;
export const CORE_CYCLE_STAGE_KEYS = CORE_STAGE_KEYS;

/**
 * Error codes surfaced by domain operations. This is the shared
 * `ErrorCode` from `./result`, so the envelope includes `unexpected`
 * for failures handled centrally by `resultOf` in `lib/server/errors.ts`.
 */
export type CycleErrorCode = ErrorCode;
export type { ErrorCode };

export interface CycleError {
  code: ErrorCode;
  message: string;
  fields?: Record<string, string>;
}

/** Common result envelope returned by every cycle operation (shared `Result`). */
export type CycleResult<T> = Result<T>;

export type ServiceResult<T> = Result<T>;

export interface CycleTopicLink {
  topicId: string;
  /** Topic title at read time; topics are reference data, never written here. */
  title: string;
  isPrimary: boolean;
}

export interface CycleStageSnapshot {
  id: string;
  cycleId: string;
  stageKey: string;
  position: number;
  isRequired: boolean;
  status: CycleStageStatus;
  /** Markdown evidence. For the problem stage: clarification/scope only. */
  notes: string;
  skipReason: string | null;
  /** Set only on explicit learner confirmation; cleared when evidence changes. */
  confirmedAt: string | null;
  updatedAt: string;
}

export interface CycleProgress {
  requiredTotal: number;
  /** Required stages with status `completed`. */
  requiredCompleted: number;
  /** `requiredCompleted / requiredTotal` as a fraction in [0, 1]; 0 when there are no required stages. */
  requiredProgress: number;
  optionalTotal: number;
  optionalCompleted: number;
  optionalSkipped: number;
}

export interface CycleDetail {
  id: string;
  title: string;
  /** Canonical problem statement (single source of truth, never copied to stage notes). */
  problem: string;
  status: CycleStatus;
  revision: number;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  primaryTopicId: string;
  topics: CycleTopicLink[];
  stages: CycleStageSnapshot[];
  progress: CycleProgress;
}

export interface CycleSummary {
  id: string;
  title: string;
  problem: string;
  status: CycleStatus;
  revision: number;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  primaryTopicId: string;
  topics: CycleTopicLink[];
  progress: CycleProgress;
}

/* ------------------------------------------------------------------ */
/* Inputs                                                              */
/* ------------------------------------------------------------------ */

export interface CreateCycleInput {
  title: string;
  /** Canonical problem statement; may be filled in later. Defaults to "". */
  problem?: string;
  /** The single primary topic. Must reference an existing topic. */
  primaryTopicId: string;
  /**
   * Additional topic IDs (excluding the primary; repeating the primary is
   * harmless and de-duplicated). Every ID must reference an existing topic.
   */
  topicIds?: string[];
  /** Non-core template stages to mark required for this cycle. Core stages are always required. */
  requiredStageKeys?: string[];
  /** Non-core template stages to mark optional (the default for non-core stages). */
  optionalStageKeys?: string[];
}

export interface CreateCycleOutput {
  cycleId: string;
  revision: number;
  cycle: CycleDetail;
}

export interface StageEditInput {
  stageKey: string;
  /** Replacement markdown notes. Changing notes invalidates prior confirmation. */
  notes?: string;
  /** Reconfigure requirement. Core stages cannot be made optional. */
  isRequired?: boolean;
  /**
   * Explicit working status. Only `pending` / `in_progress` may be set via a
   * save; `completed` requires {@link ConfirmStageInput} (checklist
   * confirmation + evidence) and `skipped` requires {@link SkipStageInput}.
   */
  status?: "pending" | "in_progress";
}

export interface SaveCycleInput {
  cycleId: string;
  /** Optimistic-concurrency token; must equal the stored revision. */
  expectedRevision: number;
  title?: string;
  /** Changing this invalidates problem-stage confirmation. */
  problem?: string;
  /**
   * New primary topic. When `topicIds` is omitted the previous primary
   * becomes an additional topic rather than being removed.
   */
  primaryTopicId?: string;
  /**
   * Full desired set of *additional* topics (excluding the primary). When
   * omitted, associations are unchanged unless `primaryTopicId` changes.
   */
  topicIds?: string[];
  /** Per-stage edits; stages not listed are left untouched. */
  stages?: StageEditInput[];
}

export interface ConfirmStageInput {
  cycleId: string;
  stageKey: string;
  expectedRevision: number;
  /** Explicit learner checklist acknowledgment. Must be `true`. */
  confirmed: boolean;
  /** Optional notes saved together with the confirmation. */
  notes?: string;
}

export interface SkipStageInput {
  cycleId: string;
  stageKey: string;
  expectedRevision: number;
  /** Nonblank reason; stored on the stage. Required stages cannot be skipped. */
  reason: string;
}

export interface CycleRevisionInput {
  cycleId: string;
  expectedRevision: number;
}

export type CompleteCycleInput = CycleRevisionInput;
export type ReopenCycleInput = CycleRevisionInput;
export type ArchiveCycleInput = CycleRevisionInput;

export interface ListCyclesInput {
  /** Single status or list of statuses to include. */
  status?: CycleStatus | CycleStatus[];
  /** Only cycles linked to this topic. */
  topicId?: string;
  /** 1-based page number (default 1). */
  page?: number;
  /** Items per page (default 20, bounded to 100). */
  pageSize?: number;
}

export interface ListCyclesOutput {
  cycles: CycleSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
