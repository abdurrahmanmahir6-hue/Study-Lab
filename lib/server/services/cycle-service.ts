import "server-only";

import { randomUUID } from "node:crypto";

import type {
  ConfirmStageInput,
  CreateCycleInput,
  CreateCycleOutput,
  CycleDetail,
  CycleResult,
  CycleRevisionInput,
  CycleStageStatus,
  CycleSummary,
  CycleTopicLink,
  ListCyclesInput,
  ListCyclesOutput,
  SaveCycleInput,
  SkipStageInput,
} from "../../contracts/cycles";
import { getDb, type AppDatabase } from "../db/connection";
import type {
  CycleStage,
  CycleTopic,
  LearningCycle,
  Topic,
} from "../db/schema";
import {
  buildStageConfiguration,
  completionBlockers,
  isCoreStageKey,
  nextCycleStatusAfterEdit,
  problemStageInvalidation,
  stageEvidenceBlocker,
  stageStateAfterNotesChange,
  type StageRuleInput,
} from "../domain/cycle-rules";
import { calculateProgress } from "../domain/progress";
import { DomainError, resultOf } from "../errors";
import * as repo from "../repositories/cycle-repository";
import type {
  CycleDbExecutor,
  StagePatch,
} from "../repositories/cycle-repository";
import {
  parseConfirmStageInput,
  parseCreateCycleInput,
  parseCycleId,
  parseCycleRevisionInput,
  parseListCyclesInput,
  parseSaveCycleInput,
  parseSkipStageInput,
} from "../validation/cycle-input";

/**
 * Cycle application service (v0.1). Every operation:
 * - validates untrusted input (see `validation/cycle-input.ts`),
 * - runs in a single SQLite transaction,
 * - guards writes with an atomic conditional update on the parent
 *   revision (exactly one revision increment per successful operation,
 *   all child writes roll back on conflict or failure),
 * - never overwrites learner data it was not asked to change: only the
 *   fields/stages supplied are patched, topic rows are never written,
 *   and a stale revision is rejected instead of silently overwriting a
 *   newer record.
 *
 * Functions are synchronous (better-sqlite3) and return the shared
 * `Result<T>` envelope (including the centrally handled `unexpected`
 * code) via `resultOf`. An optional database may be supplied by tests;
 * production callers use the shared connection from `getDb()`.
 */

type Db = AppDatabase;

function resolveDb(db?: Db): Db {
  return db ?? getDb();
}

function nowIso(): string {
  return new Date().toISOString();
}

/* ------------------------------------------------------------------ */
/* Mapping helpers                                                     */
/* ------------------------------------------------------------------ */

interface WorkingStage {
  id: string;
  stageKey: string;
  position: number;
  isRequired: boolean;
  status: CycleStageStatus;
  notes: string;
  skipReason: string | null;
  confirmedAt: string | null;
  updatedAt: string;
}

function toWorkingStage(row: CycleStage): WorkingStage {
  return {
    id: row.id,
    stageKey: row.stageKey,
    position: row.position,
    isRequired: row.isRequired === 1,
    status: row.status,
    notes: row.notes,
    skipReason: row.skipReason,
    confirmedAt: row.confirmedAt,
    updatedAt: row.updatedAt,
  };
}

function toTopicLinks(
  rows: readonly CycleTopic[],
  titleByTopicId: ReadonlyMap<string, string>,
): CycleTopicLink[] {
  return rows
    .map((row) => ({
      topicId: row.topicId,
      title: titleByTopicId.get(row.topicId) ?? row.topicId,
      isPrimary: row.isPrimary === 1,
    }))
    .sort((a, b) => {
      if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
      const byTitle = a.title.localeCompare(b.title);
      return byTitle !== 0 ? byTitle : a.topicId.localeCompare(b.topicId);
    });
}

function primaryTopicIdOf(links: readonly CycleTopicLink[]): string {
  return (
    links.find((link) => link.isPrimary)?.topicId ?? links[0]?.topicId ?? ""
  );
}

function buildDetail(
  cycle: LearningCycle,
  topicRows: readonly CycleTopic[],
  stageRows: readonly CycleStage[],
  titleByTopicId: ReadonlyMap<string, string>,
): CycleDetail {
  const topics = toTopicLinks(topicRows, titleByTopicId);
  const stages = [...stageRows]
    .sort(
      (a, b) =>
        a.position - b.position || a.stageKey.localeCompare(b.stageKey),
    )
    .map((row) => ({
      ...toWorkingStage(row),
      cycleId: cycle.id,
    }));
  return {
    id: cycle.id,
    title: cycle.title,
    problem: cycle.problem,
    status: cycle.status,
    revision: cycle.revision,
    createdAt: cycle.createdAt,
    updatedAt: cycle.updatedAt,
    completedAt: cycle.completedAt,
    primaryTopicId: primaryTopicIdOf(topics),
    topics,
    stages,
    progress: calculateProgress(stages),
  };
}

function buildSummary(
  cycle: LearningCycle,
  topicRows: readonly CycleTopic[],
  stageRows: readonly CycleStage[],
  titleByTopicId: ReadonlyMap<string, string>,
): CycleSummary {
  const topics = toTopicLinks(topicRows, titleByTopicId);
  return {
    id: cycle.id,
    title: cycle.title,
    problem: cycle.problem,
    status: cycle.status,
    revision: cycle.revision,
    createdAt: cycle.createdAt,
    updatedAt: cycle.updatedAt,
    completedAt: cycle.completedAt,
    primaryTopicId: primaryTopicIdOf(topics),
    topics,
    progress: calculateProgress(stageRows.map(toWorkingStage)),
  };
}

interface Aggregate {
  cycle: LearningCycle;
  topics: CycleTopic[];
  stages: CycleStage[];
}

function cycleNotFound(cycleId: string): DomainError {
  return new DomainError("not_found", "Cycle not found.", {
    cycleId: `No cycle exists with ID "${cycleId}".`,
  });
}

function loadAggregate(
  executor: CycleDbExecutor,
  cycleId: string,
): Aggregate {
  const cycle = repo.findCycleById(executor, cycleId);
  if (!cycle) throw cycleNotFound(cycleId);
  return {
    cycle,
    topics: repo.findCycleTopics(executor, cycleId),
    stages: repo.findStages(executor, cycleId),
  };
}

function titleMap(topics: readonly Topic[]): Map<string, string> {
  return new Map(topics.map((topic) => [topic.id, topic.title]));
}

function loadDetail(executor: CycleDbExecutor, cycleId: string): CycleDetail {
  const aggregate = loadAggregate(executor, cycleId);
  const titles = titleMap(
    repo.findTopicsByIds(
      executor,
      aggregate.topics.map((row) => row.topicId),
    ),
  );
  return buildDetail(
    aggregate.cycle,
    aggregate.topics,
    aggregate.stages,
    titles,
  );
}

function assertExpectedRevision(
  cycle: LearningCycle,
  expected: number,
): void {
  if (cycle.revision !== expected) {
    throw new DomainError(
      "revision_conflict",
      "The cycle was changed by another save. Reload the stored version and try again.",
      {
        expectedRevision: `Expected revision ${expected} but the stored revision is ${cycle.revision}.`,
        currentRevision: String(cycle.revision),
      },
    );
  }
}

function assertNotArchived(cycle: LearningCycle): void {
  if (cycle.status === "archived") {
    throw new DomainError(
      "invalid_transition",
      "Archived cycles are read-only.",
      { status: "Archived cycles cannot be modified." },
    );
  }
}

/**
 * After a conditional update reports no changed rows, distinguish a
 * missing cycle from a revision conflict by re-reading inside the
 * transaction, per docs/backend-design.md §6.
 */
function throwConditionalUpdateFailure(
  executor: CycleDbExecutor,
  cycleId: string,
  expectedRevision: number,
): never {
  const current = repo.findCycleById(executor, cycleId);
  if (!current) throw cycleNotFound(cycleId);
  throw new DomainError(
    "revision_conflict",
    "The cycle was changed by another save. Reload the stored version and try again.",
    {
      expectedRevision: `Expected revision ${expectedRevision} but the stored revision is ${current.revision}.`,
      currentRevision: String(current.revision),
    },
  );
}

function assertTopicsExist(
  topics: readonly Topic[],
  requested: readonly string[],
  primaryTopicId: string,
): void {
  const found = new Set(topics.map((topic) => topic.id));
  const fields: Record<string, string> = {};
  if (!found.has(primaryTopicId)) {
    fields.primaryTopicId = `Topic "${primaryTopicId}" does not exist.`;
  }
  const missingAdditional = requested.filter(
    (topicId) => topicId !== primaryTopicId && !found.has(topicId),
  );
  if (missingAdditional.length > 0) {
    fields.topicIds = `Topics do not exist: ${missingAdditional.join(", ")}.`;
  }
  if (Object.keys(fields).length > 0) {
    throw new DomainError("validation", "Cycle input is invalid.", fields);
  }
}

interface DesiredLink {
  topicId: string;
  isPrimary: boolean;
}

function resolveTopicLinks(args: {
  primaryTopicId?: string;
  topicIds?: string[];
  current: readonly CycleTopic[];
}): { links: DesiredLink[]; changed: boolean } {
  const currentPrimary = args.current.find(
    (row) => row.isPrimary === 1,
  )?.topicId;
  const primaryTopicId = args.primaryTopicId ?? currentPrimary;
  if (!primaryTopicId) {
    throw new DomainError("validation", "Cycle input is invalid.", {
      primaryTopicId: "A primary topic is required.",
    });
  }

  let additional: string[];
  if (args.topicIds !== undefined) {
    additional = args.topicIds.filter(
      (topicId) => topicId !== primaryTopicId,
    );
  } else {
    additional = args.current
      .map((row) => row.topicId)
      .filter((topicId) => topicId !== primaryTopicId);
  }

  const links: DesiredLink[] = [
    { topicId: primaryTopicId, isPrimary: true },
    ...additional.map((topicId) => ({ topicId, isPrimary: false })),
  ];

  const normalize = (
    rows: readonly { topicId: string; isPrimary: boolean }[],
  ) =>
    rows
      .map((row) => `${row.topicId}:${row.isPrimary ? 1 : 0}`)
      .sort()
      .join("|");
  const changed =
    normalize(links) !==
    normalize(
      args.current.map((row) => ({
        topicId: row.topicId,
        isPrimary: row.isPrimary === 1,
      })),
    );

  return { links, changed };
}

function stagePatchBetween(
  original: WorkingStage,
  next: WorkingStage,
  updatedAt: string,
): StagePatch | null {
  const patch: StagePatch = { updatedAt };
  let changed = false;
  if (original.notes !== next.notes) {
    patch.notes = next.notes;
    changed = true;
  }
  if (original.status !== next.status) {
    patch.status = next.status;
    changed = true;
  }
  if (original.skipReason !== next.skipReason) {
    patch.skipReason = next.skipReason;
    changed = true;
  }
  if (original.confirmedAt !== next.confirmedAt) {
    patch.confirmedAt = next.confirmedAt;
    changed = true;
  }
  if (original.isRequired !== next.isRequired) {
    patch.isRequired = next.isRequired;
    changed = true;
  }
  return changed ? patch : null;
}

function workingStageByKey(
  stages: WorkingStage[],
  stageKey: string,
): WorkingStage {
  const stage = stages.find((candidate) => candidate.stageKey === stageKey);
  if (!stage) {
    throw new DomainError("not_found", "Stage not found on this cycle.", {
      stageKey: `This cycle has no stage "${stageKey}".`,
    });
  }
  return stage;
}

function asRuleInputs(stages: readonly WorkingStage[]): StageRuleInput[] {
  return stages.map((stage) => ({
    stageKey: stage.stageKey,
    isRequired: stage.isRequired,
    status: stage.status,
    notes: stage.notes,
    skipReason: stage.skipReason,
    confirmedAt: stage.confirmedAt,
  }));
}

/**
 * Shared tail of every successful mutation: conditional parent update
 * (revision +1) first, then child writes, all inside the caller's
 * transaction. Returns the freshly re-read detail snapshot.
 */
function persistAggregateChange(
  tx: CycleDbExecutor,
  args: {
    cycle: LearningCycle;
    expectedRevision: number;
    updatedAt: string;
    title?: string;
    problem?: string;
    nextStatus: LearningCycle["status"];
    completedAt?: string | null;
    topicLinks?: DesiredLink[];
    stagePatches: { stageId: string; patch: StagePatch }[];
  },
): CycleDetail {
  const changes = repo.conditionalUpdateCycle(tx, {
    id: args.cycle.id,
    expectedRevision: args.expectedRevision,
    updatedAt: args.updatedAt,
    ...(args.title !== undefined ? { title: args.title } : {}),
    ...(args.problem !== undefined ? { problem: args.problem } : {}),
    ...(args.nextStatus !== args.cycle.status
      ? { status: args.nextStatus }
      : {}),
    ...(args.completedAt !== undefined
      ? { completedAt: args.completedAt }
      : {}),
  });
  if (changes !== 1) {
    throwConditionalUpdateFailure(tx, args.cycle.id, args.expectedRevision);
  }

  if (args.topicLinks) {
    repo.replaceCycleTopics(tx, args.cycle.id, args.topicLinks);
  }
  for (const { stageId, patch } of args.stagePatches) {
    repo.updateStage(tx, stageId, patch);
  }

  return loadDetail(tx, args.cycle.id);
}

function completedAtForStatusChange(
  cycle: LearningCycle,
  nextStatus: LearningCycle["status"],
  now: string,
): string | null | undefined {
  if (cycle.status === "completed" && nextStatus === "in_progress") {
    return null;
  }
  if (nextStatus === "completed" && cycle.status !== "completed") {
    return now;
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/* Operations                                                          */
/* ------------------------------------------------------------------ */

export function createCycle(
  input: CreateCycleInput | unknown,
  db?: Db,
): CycleResult<CreateCycleOutput> {
  return resultOf<CreateCycleOutput>(() => {
    const parsed = parseCreateCycleInput(input);
    const database = resolveDb(db);
    const now = nowIso();

    return database.transaction((tx) => {
      const topicIds = [parsed.primaryTopicId, ...(parsed.topicIds ?? [])];
      const topics = repo.findTopicsByIds(tx, topicIds);
      assertTopicsExist(topics, topicIds, parsed.primaryTopicId);

      const { links } = resolveTopicLinks({
        primaryTopicId: parsed.primaryTopicId,
        topicIds: parsed.topicIds ?? [],
        current: [],
      });
      const configuration = buildStageConfiguration({
        requiredStageKeys: parsed.requiredStageKeys ?? [],
        optionalStageKeys: parsed.optionalStageKeys ?? [],
      });

      const cycleId = randomUUID();
      repo.insertCycle(tx, {
        id: cycleId,
        title: parsed.title,
        problem: parsed.problem ?? "",
        status: "draft",
        createdAt: now,
        updatedAt: now,
        completedAt: null,
        revision: 1,
      });
      repo.insertCycleTopics(
        tx,
        links.map((link) => ({
          cycleId,
          topicId: link.topicId,
          isPrimary: link.isPrimary ? 1 : 0,
        })),
      );
      repo.insertCycleStages(
        tx,
        configuration.map((stage) => ({
          id: randomUUID(),
          cycleId,
          stageKey: stage.stageKey,
          position: stage.position,
          isRequired: stage.isRequired ? 1 : 0,
          notes: "",
          status: "pending" as const,
          skipReason: null,
          confirmedAt: null,
          updatedAt: now,
        })),
      );

      const cycle = loadDetail(tx, cycleId);
      return { cycleId, revision: cycle.revision, cycle };
    });
  });
}

export function saveCycle(
  input: SaveCycleInput | unknown,
  db?: Db,
): CycleResult<CycleDetail> {
  return resultOf<CycleDetail>(() => {
    const parsed = parseSaveCycleInput(input);
    const database = resolveDb(db);
    const now = nowIso();

    return database.transaction((tx) => {
      const aggregate = loadAggregate(tx, parsed.cycleId);
      assertExpectedRevision(aggregate.cycle, parsed.expectedRevision);
      assertNotArchived(aggregate.cycle);

      const originalStages = aggregate.stages.map(toWorkingStage);
      const workingStages = originalStages.map((stage) => ({ ...stage }));

      const problemAfter =
        parsed.problem !== undefined
          ? parsed.problem
          : aggregate.cycle.problem;
      const problemChanged = problemAfter !== aggregate.cycle.problem;
      const titleChanged =
        parsed.title !== undefined &&
        parsed.title !== aggregate.cycle.title;

      let hasMeaningfulStageActivity = false;

      for (const edit of parsed.stages ?? []) {
        const stage = workingStageByKey(workingStages, edit.stageKey);

        if (
          edit.isRequired !== undefined &&
          edit.isRequired !== stage.isRequired
        ) {
          if (!edit.isRequired && isCoreStageKey(stage.stageKey)) {
            throw new DomainError("validation", "Cycle input is invalid.", {
              [stage.stageKey]: `Core stage "${stage.stageKey}" must be required.`,
            });
          }
          stage.isRequired = edit.isRequired;
        }

        if (edit.notes !== undefined && edit.notes !== stage.notes) {
          const next = stageStateAfterNotesChange(stage, edit.notes);
          stage.notes = next.notes;
          stage.status = next.status;
          stage.skipReason = next.skipReason;
          stage.confirmedAt = next.confirmedAt;
          hasMeaningfulStageActivity = true;
        }

        if (edit.status !== undefined && edit.status !== stage.status) {
          stage.status = edit.status;
          stage.skipReason = null;
          stage.confirmedAt = null;
          hasMeaningfulStageActivity = true;
        }
      }

      // A skipped stage that becomes required must leave the skipped
      // state (the database forbids required + skipped rows).
      for (const stage of workingStages) {
        if (stage.isRequired && stage.status === "skipped") {
          stage.status = "in_progress";
          stage.skipReason = null;
          hasMeaningfulStageActivity = true;
        }
      }

      if (problemChanged) {
        const problemStage = workingStages.find(
          (stage) => stage.stageKey === "problem",
        );
        if (problemStage) {
          const invalidation = problemStageInvalidation(problemStage);
          if (invalidation) {
            problemStage.status = invalidation.status;
            problemStage.skipReason = invalidation.skipReason;
            problemStage.confirmedAt = invalidation.confirmedAt;
            hasMeaningfulStageActivity = true;
          }
        }
        if (problemAfter.trim() !== "") {
          hasMeaningfulStageActivity = true;
        }
      }

      const topicsSupplied =
        parsed.primaryTopicId !== undefined ||
        parsed.topicIds !== undefined;
      let desiredLinks: DesiredLink[] | undefined;
      let topicsChanged = false;
      if (topicsSupplied) {
        const resolved = resolveTopicLinks({
          primaryTopicId: parsed.primaryTopicId,
          topicIds: parsed.topicIds,
          current: aggregate.topics,
        });
        desiredLinks = resolved.links;
        topicsChanged = resolved.changed;
        if (topicsChanged) {
          const found = repo.findTopicsByIds(
            tx,
            desiredLinks.map((link) => link.topicId),
          );
          assertTopicsExist(
            found,
            desiredLinks.map((link) => link.topicId),
            desiredLinks.find((link) => link.isPrimary)?.topicId ?? "",
          );
        }
      }

      const stagePatches = workingStages
        .map((stage) => {
          const original = originalStages.find((s) => s.id === stage.id);
          if (!original) return null;
          const patch = stagePatchBetween(original, stage, now);
          return patch ? { stageId: stage.id, patch } : null;
        })
        .filter(
          (
            entry,
          ): entry is { stageId: string; patch: StagePatch } =>
            entry !== null,
        );

      if (
        !titleChanged &&
        !problemChanged &&
        !topicsChanged &&
        stagePatches.length === 0
      ) {
        // Nothing effectively changed: return the stored snapshot
        // without bumping the revision.
        const titles = titleMap(
          repo.findTopicsByIds(
            tx,
            aggregate.topics.map((row) => row.topicId),
          ),
        );
        return buildDetail(
          aggregate.cycle,
          aggregate.topics,
          aggregate.stages,
          titles,
        );
      }

      const nextStatus = nextCycleStatusAfterEdit({
        currentStatus: aggregate.cycle.status,
        problem: problemAfter,
        stages: asRuleInputs(workingStages),
        hasMeaningfulStageActivity,
      });

      return persistAggregateChange(tx, {
        cycle: aggregate.cycle,
        expectedRevision: parsed.expectedRevision,
        updatedAt: now,
        ...(titleChanged ? { title: parsed.title } : {}),
        ...(problemChanged ? { problem: problemAfter } : {}),
        nextStatus,
        completedAt: completedAtForStatusChange(
          aggregate.cycle,
          nextStatus,
          now,
        ),
        ...(topicsChanged ? { topicLinks: desiredLinks } : {}),
        stagePatches,
      });
    });
  });
}

export function confirmStage(
  input: ConfirmStageInput | unknown,
  db?: Db,
): CycleResult<CycleDetail> {
  return resultOf<CycleDetail>(() => {
    const parsed = parseConfirmStageInput(input);
    const database = resolveDb(db);
    const now = nowIso();

    return database.transaction((tx) => {
      const aggregate = loadAggregate(tx, parsed.cycleId);
      assertExpectedRevision(aggregate.cycle, parsed.expectedRevision);
      assertNotArchived(aggregate.cycle);

      const originalStages = aggregate.stages.map(toWorkingStage);
      const workingStages = originalStages.map((stage) => ({ ...stage }));
      const stage = workingStageByKey(workingStages, parsed.stageKey);

      const notesAfter =
        parsed.notes !== undefined ? parsed.notes : stage.notes;
      const evidenceBlocker = stageEvidenceBlocker(
        { ...stage, notes: notesAfter },
        aggregate.cycle.problem,
      );
      if (evidenceBlocker) {
        const fields: Record<string, string> = {};
        if (
          stage.stageKey === "problem" &&
          !aggregate.cycle.problem.trim()
        ) {
          fields.problem = evidenceBlocker;
        } else {
          fields.notes = evidenceBlocker;
        }
        throw new DomainError(
          "invalid_transition",
          "Stage cannot be confirmed without evidence.",
          fields,
        );
      }

      if (
        notesAfter === stage.notes &&
        stage.status === "completed" &&
        stage.confirmedAt !== null &&
        stage.skipReason === null
      ) {
        const titles = titleMap(
          repo.findTopicsByIds(
            tx,
            aggregate.topics.map((row) => row.topicId),
          ),
        );
        return buildDetail(
          aggregate.cycle,
          aggregate.topics,
          aggregate.stages,
          titles,
        );
      }

      stage.notes = notesAfter;
      stage.status = "completed";
      stage.confirmedAt = now;
      stage.skipReason = null;

      const nextStatus = nextCycleStatusAfterEdit({
        currentStatus: aggregate.cycle.status,
        problem: aggregate.cycle.problem,
        stages: asRuleInputs(workingStages),
        hasMeaningfulStageActivity: true,
      });

      const original = originalStages.find(
        (s) => s.id === stage.id,
      ) as WorkingStage;
      const patch = stagePatchBetween(original, stage, now);
      return persistAggregateChange(tx, {
        cycle: aggregate.cycle,
        expectedRevision: parsed.expectedRevision,
        updatedAt: now,
        nextStatus,
        completedAt: completedAtForStatusChange(
          aggregate.cycle,
          nextStatus,
          now,
        ),
        stagePatches: patch ? [{ stageId: stage.id, patch }] : [],
      });
    });
  });
}

export function skipStage(
  input: SkipStageInput | unknown,
  db?: Db,
): CycleResult<CycleDetail> {
  return resultOf<CycleDetail>(() => {
    const parsed = parseSkipStageInput(input);
    const database = resolveDb(db);
    const now = nowIso();

    return database.transaction((tx) => {
      const aggregate = loadAggregate(tx, parsed.cycleId);
      assertExpectedRevision(aggregate.cycle, parsed.expectedRevision);
      assertNotArchived(aggregate.cycle);

      const originalStages = aggregate.stages.map(toWorkingStage);
      const workingStages = originalStages.map((stage) => ({ ...stage }));
      const stage = workingStageByKey(workingStages, parsed.stageKey);

      if (stage.isRequired || isCoreStageKey(stage.stageKey)) {
        throw new DomainError(
          "invalid_transition",
          "Required stages cannot be skipped.",
          {
            [stage.stageKey]: `Stage "${stage.stageKey}" is required and cannot be skipped.`,
          },
        );
      }

      if (
        stage.status === "skipped" &&
        stage.skipReason === parsed.reason
      ) {
        const titles = titleMap(
          repo.findTopicsByIds(
            tx,
            aggregate.topics.map((row) => row.topicId),
          ),
        );
        return buildDetail(
          aggregate.cycle,
          aggregate.topics,
          aggregate.stages,
          titles,
        );
      }

      stage.status = "skipped";
      stage.skipReason = parsed.reason;
      stage.confirmedAt = null;

      const nextStatus = nextCycleStatusAfterEdit({
        currentStatus: aggregate.cycle.status,
        problem: aggregate.cycle.problem,
        stages: asRuleInputs(workingStages),
        hasMeaningfulStageActivity: true,
      });

      const original = originalStages.find(
        (s) => s.id === stage.id,
      ) as WorkingStage;
      const patch = stagePatchBetween(original, stage, now);
      return persistAggregateChange(tx, {
        cycle: aggregate.cycle,
        expectedRevision: parsed.expectedRevision,
        updatedAt: now,
        nextStatus,
        completedAt: completedAtForStatusChange(
          aggregate.cycle,
          nextStatus,
          now,
        ),
        stagePatches: patch ? [{ stageId: stage.id, patch }] : [],
      });
    });
  });
}

export function completeCycle(
  input: CycleRevisionInput | unknown,
  db?: Db,
): CycleResult<CycleDetail> {
  return resultOf<CycleDetail>(() => {
    const parsed = parseCycleRevisionInput(input);
    const database = resolveDb(db);
    const now = nowIso();

    return database.transaction((tx) => {
      const aggregate = loadAggregate(tx, parsed.cycleId);
      assertExpectedRevision(aggregate.cycle, parsed.expectedRevision);
      assertNotArchived(aggregate.cycle);

      if (aggregate.cycle.status === "completed") {
        throw new DomainError(
          "invalid_transition",
          "Cycle is already completed.",
          { status: "This cycle is already completed." },
        );
      }

      const blockers = completionBlockers(
        aggregate.cycle.problem,
        asRuleInputs(aggregate.stages.map(toWorkingStage)),
      );
      if (Object.keys(blockers).length > 0) {
        throw new DomainError(
          "invalid_transition",
          "Cycle cannot be completed yet.",
          blockers,
        );
      }

      return persistAggregateChange(tx, {
        cycle: aggregate.cycle,
        expectedRevision: parsed.expectedRevision,
        updatedAt: now,
        nextStatus: "completed",
        completedAt: now,
        stagePatches: [],
      });
    });
  });
}

export function reopenCycle(
  input: CycleRevisionInput | unknown,
  db?: Db,
): CycleResult<CycleDetail> {
  return resultOf<CycleDetail>(() => {
    const parsed = parseCycleRevisionInput(input);
    const database = resolveDb(db);
    const now = nowIso();

    return database.transaction((tx) => {
      const aggregate = loadAggregate(tx, parsed.cycleId);
      assertExpectedRevision(aggregate.cycle, parsed.expectedRevision);
      assertNotArchived(aggregate.cycle);

      if (aggregate.cycle.status !== "completed") {
        throw new DomainError(
          "invalid_transition",
          "Only a completed cycle can be reopened.",
          {
            status: `Cycle status is "${aggregate.cycle.status}", not "completed".`,
          },
        );
      }

      return persistAggregateChange(tx, {
        cycle: aggregate.cycle,
        expectedRevision: parsed.expectedRevision,
        updatedAt: now,
        nextStatus: "in_progress",
        completedAt: null,
        stagePatches: [],
      });
    });
  });
}

export function archiveCycle(
  input: CycleRevisionInput | unknown,
  db?: Db,
): CycleResult<CycleDetail> {
  return resultOf<CycleDetail>(() => {
    const parsed = parseCycleRevisionInput(input);
    const database = resolveDb(db);
    const now = nowIso();

    return database.transaction((tx) => {
      const aggregate = loadAggregate(tx, parsed.cycleId);
      assertExpectedRevision(aggregate.cycle, parsed.expectedRevision);
      // Throws invalid_transition for an already-archived cycle; a
      // completed cycle keeps its completed_at (preserved evidence).
      assertNotArchived(aggregate.cycle);

      return persistAggregateChange(tx, {
        cycle: aggregate.cycle,
        expectedRevision: parsed.expectedRevision,
        updatedAt: now,
        nextStatus: "archived",
        stagePatches: [],
      });
    });
  });
}

export function getCycle(
  cycleId: string | unknown,
  db?: Db,
): CycleResult<CycleDetail> {
  return resultOf<CycleDetail>(() => {
    const parsedId = parseCycleId(cycleId);
    const database = resolveDb(db);
    return database.transaction((tx) => loadDetail(tx, parsedId));
  });
}

export function listCycles(
  input: ListCyclesInput | unknown = {},
  db?: Db,
): CycleResult<ListCyclesOutput> {
  return resultOf<ListCyclesOutput>(() => {
    const parsed = parseListCyclesInput(input);
    const database = resolveDb(db);
    const statuses: CycleDetail["status"][] | undefined =
      parsed.status === undefined
        ? undefined
        : Array.isArray(parsed.status)
          ? parsed.status
          : [parsed.status];

    return database.transaction((tx) => {
      const { cycles, total } = repo.listCycles(tx, {
        statuses,
        topicId: parsed.topicId,
        limit: parsed.pageSize,
        offset: (parsed.page - 1) * parsed.pageSize,
      });

      const cycleIds = cycles.map((cycle) => cycle.id);
      const topicRows = repo.findTopicsForCycles(tx, cycleIds);
      const stageRows = repo.findStagesForCycles(tx, cycleIds);
      const titles = titleMap(
        repo.findTopicsByIds(tx, topicRows.map((row) => row.topicId)),
      );

      const topicsByCycle = new Map<string, CycleTopic[]>();
      for (const row of topicRows) {
        const existing = topicsByCycle.get(row.cycleId) ?? [];
        existing.push(row);
        topicsByCycle.set(row.cycleId, existing);
      }
      const stagesByCycle = new Map<string, CycleStage[]>();
      for (const row of stageRows) {
        const existing = stagesByCycle.get(row.cycleId) ?? [];
        existing.push(row);
        stagesByCycle.set(row.cycleId, existing);
      }

      return {
        cycles: cycles.map((cycle) =>
          buildSummary(
            cycle,
            topicsByCycle.get(cycle.id) ?? [],
            stagesByCycle.get(cycle.id) ?? [],
            titles,
          ),
        ),
        total,
        page: parsed.page,
        pageSize: parsed.pageSize,
        totalPages:
          total === 0 ? 0 : Math.ceil(total / parsed.pageSize),
      };
    });
  });
}
