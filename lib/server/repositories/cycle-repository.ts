import "server-only";

import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { BetterSQLiteTransaction } from "drizzle-orm/better-sqlite3";

import type { AppDatabase } from "../db/connection";
import {
  cycleStage,
  cycleTopic,
  learningCycle,
  topic,
  type CycleStage,
  type CycleStageStatus,
  type CycleTopic,
  type LearningCycle,
  type LearningCycleStatus,
  type NewCycleStage,
  type NewCycleTopic,
  type NewLearningCycle,
  type Topic,
} from "../db/schema";

/**
 * Typed SQLite access for the cycle aggregate. Read methods return rows;
 * the service layer owns mapping to contracts and all domain decisions.
 * Write methods are single statements executed inside the caller's
 * transaction, except {@link replaceCycleTopics} which is delete+insert
 * and is only safe inside a transaction (as the service always calls it).
 *
 * Learner-data safety: this module never updates `phase` or `topic`
 * rows; topic associations are cycle-owned link rows only.
 */

/** A shared connection or a transaction on one. */
export type CycleDbExecutor =
  | AppDatabase
  | BetterSQLiteTransaction<Record<string, never>, Record<string, never>>;

export interface CyclePatch {
  id: string;
  expectedRevision: number;
  updatedAt: string;
  title?: string;
  problem?: string;
  status?: LearningCycleStatus;
  /** `undefined` leaves `completed_at` untouched; `null` clears it. */
  completedAt?: string | null;
}

export interface StagePatch {
  notes?: string;
  status?: CycleStageStatus;
  /** `undefined` leaves the reason untouched; `null` clears it. */
  skipReason?: string | null;
  /** `undefined` leaves confirmation untouched; `null` clears it. */
  confirmedAt?: string | null;
  isRequired?: boolean;
  updatedAt: string;
}

export interface ListCyclesQuery {
  statuses?: LearningCycleStatus[];
  topicId?: string;
  limit: number;
  offset: number;
}

export function findCycleById(
  executor: CycleDbExecutor,
  cycleId: string,
): LearningCycle | undefined {
  return executor
    .select()
    .from(learningCycle)
    .where(eq(learningCycle.id, cycleId))
    .get();
}

export function findCycleTopics(
  executor: CycleDbExecutor,
  cycleId: string,
): CycleTopic[] {
  return executor
    .select()
    .from(cycleTopic)
    .where(eq(cycleTopic.cycleId, cycleId))
    .all();
}

export function findStages(
  executor: CycleDbExecutor,
  cycleId: string,
): CycleStage[] {
  return executor
    .select()
    .from(cycleStage)
    .where(eq(cycleStage.cycleId, cycleId))
    .orderBy(asc(cycleStage.position))
    .all();
}

export function findTopicsByIds(
  executor: CycleDbExecutor,
  topicIds: readonly string[],
): Topic[] {
  if (topicIds.length === 0) return [];
  return executor
    .select()
    .from(topic)
    .where(inArray(topic.id, [...topicIds]))
    .all();
}

export function findTopicsForCycles(
  executor: CycleDbExecutor,
  cycleIds: readonly string[],
): CycleTopic[] {
  if (cycleIds.length === 0) return [];
  return executor
    .select()
    .from(cycleTopic)
    .where(inArray(cycleTopic.cycleId, [...cycleIds]))
    .all();
}

export function findStagesForCycles(
  executor: CycleDbExecutor,
  cycleIds: readonly string[],
): CycleStage[] {
  if (cycleIds.length === 0) return [];
  return executor
    .select()
    .from(cycleStage)
    .where(inArray(cycleStage.cycleId, [...cycleIds]))
    .orderBy(asc(cycleStage.position), asc(cycleStage.cycleId))
    .all();
}

export function listCycles(
  executor: CycleDbExecutor,
  query: ListCyclesQuery,
): { cycles: LearningCycle[]; total: number } {
  const statusCondition = query.statuses?.length
    ? inArray(learningCycle.status, query.statuses)
    : undefined;

  const buildSelect = () => {
    const selected = executor
      .select({ cycle: learningCycle })
      .from(learningCycle);
    const joined = query.topicId
      ? selected.innerJoin(
          cycleTopic,
          and(
            eq(cycleTopic.cycleId, learningCycle.id),
            eq(cycleTopic.topicId, query.topicId),
          ),
        )
      : selected;
    return statusCondition ? joined.where(statusCondition) : joined;
  };

  const cycles = buildSelect()
    .orderBy(desc(learningCycle.updatedAt), desc(learningCycle.id))
    .limit(query.limit)
    .offset(query.offset)
    .all()
    .map((row) => row.cycle);

  const buildCount = () => {
    const selected = executor
      .select({ value: sql<number>`count(*)` })
      .from(learningCycle);
    const joined = query.topicId
      ? selected.innerJoin(
          cycleTopic,
          and(
            eq(cycleTopic.cycleId, learningCycle.id),
            eq(cycleTopic.topicId, query.topicId),
          ),
        )
      : selected;
    return statusCondition ? joined.where(statusCondition) : joined;
  };

  const total = buildCount().get()?.value ?? 0;
  return { cycles, total };
}

export function insertCycle(
  executor: CycleDbExecutor,
  row: NewLearningCycle,
): void {
  executor.insert(learningCycle).values(row).run();
}

export function insertCycleTopics(
  executor: CycleDbExecutor,
  rows: NewCycleTopic[],
): void {
  if (rows.length === 0) return;
  executor.insert(cycleTopic).values(rows).run();
}

export function insertCycleStages(
  executor: CycleDbExecutor,
  rows: NewCycleStage[],
): void {
  if (rows.length === 0) return;
  executor.insert(cycleStage).values(rows).run();
}

/**
 * Atomic conditional parent update: increments `revision` by one and
 * stamps `updated_at`, matched on `id` **and** the expected revision.
 * Returns the number of changed rows (0 = missing cycle or stale
 * revision; callers distinguish by re-reading inside the transaction).
 */
export function conditionalUpdateCycle(
  executor: CycleDbExecutor,
  patch: CyclePatch,
): number {
  const setValues: Record<string, unknown> = {
    revision: sql`${learningCycle.revision} + 1`,
    updatedAt: patch.updatedAt,
  };
  if (patch.title !== undefined) setValues.title = patch.title;
  if (patch.problem !== undefined) setValues.problem = patch.problem;
  if (patch.status !== undefined) setValues.status = patch.status;
  if (patch.completedAt !== undefined) setValues.completedAt = patch.completedAt;

  const result = executor
    .update(learningCycle)
    .set(setValues)
    .where(
      and(
        eq(learningCycle.id, patch.id),
        eq(learningCycle.revision, patch.expectedRevision),
      ),
    )
    .run();
  return result.changes;
}

export function updateStage(
  executor: CycleDbExecutor,
  stageId: string,
  patch: StagePatch,
): void {
  const setValues: Record<string, unknown> = { updatedAt: patch.updatedAt };
  if (patch.notes !== undefined) setValues.notes = patch.notes;
  if (patch.status !== undefined) setValues.status = patch.status;
  if (patch.skipReason !== undefined) setValues.skipReason = patch.skipReason;
  if (patch.confirmedAt !== undefined)
    setValues.confirmedAt = patch.confirmedAt;
  if (patch.isRequired !== undefined)
    setValues.isRequired = patch.isRequired ? 1 : 0;

  executor
    .update(cycleStage)
    .set(setValues)
    .where(eq(cycleStage.id, stageId))
    .run();
}

/**
 * Replace a cycle's topic associations with the desired set. Must run
 * inside the caller's transaction together with the conditional parent
 * update so a failure rolls everything back.
 */
export function replaceCycleTopics(
  executor: CycleDbExecutor,
  cycleId: string,
  links: readonly { topicId: string; isPrimary: boolean }[],
): void {
  executor
    .delete(cycleTopic)
    .where(eq(cycleTopic.cycleId, cycleId))
    .run();
  if (links.length > 0) {
    executor
      .insert(cycleTopic)
      .values(
        links.map((link) => ({
          cycleId,
          topicId: link.topicId,
          isPrimary: link.isPrimary ? 1 : 0,
        })),
      )
      .run();
  }
}
