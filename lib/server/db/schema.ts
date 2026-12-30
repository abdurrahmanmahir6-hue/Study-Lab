import "server-only";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/**
 * Drizzle schema for STUDY LAB v0.1 — exactly the six tables defined in
 * `docs/database-design.md` §3: `phase`, `topic`, `learning_cycle`,
 * `cycle_topic`, `cycle_stage` and `app_settings`. Later-version tables
 * (decision logs, projects, attachments, assessments, ...) are
 * intentionally absent; they arrive through later migrations.
 *
 * Standalone tooling loads this module with the `react-server` condition,
 * as configured in the database npm scripts.
 *
 * Conventions from the design doc: identifiers are application-generated
 * text UUIDs; timestamps are UTC ISO 8601 text; fields are NOT NULL unless
 * the doc marks them optional (`completed_at`, `skip_reason`,
 * `confirmed_at`). Rules that span rows (exactly one primary topic per
 * cycle, completion validation, revision increments) remain application
 * transaction rules; the database enforces the row-local and uniqueness
 * rules below, including at-most-one-primary via a partial unique index.
 */

export const LEARNING_CYCLE_STATUSES = [
  "draft",
  "in_progress",
  "completed",
  "archived",
] as const;

export const CYCLE_STAGE_STATUSES = [
  "pending",
  "in_progress",
  "completed",
  "skipped",
] as const;

export const phase = sqliteTable(
  "phase",
  {
    id: text("id").notNull().primaryKey(),
    title: text("title").notNull(),
    position: integer("position").notNull().unique("phase_position_unique"),
    description: text("description").notNull(),
  },
  (table) => [
    check("phase_position_positive", sql`${table.position} > 0`),
  ],
);

export const topic = sqliteTable(
  "topic",
  {
    id: text("id").notNull().primaryKey(),
    phaseId: text("phase_id")
      .notNull()
      .references(() => phase.id, { onDelete: "restrict" }),
    title: text("title").notNull(),
    position: integer("position").notNull(),
    concept: text("concept").notNull(),
    mathematics: text("mathematics").notNull(),
    applications: text("applications").notNull(),
    pythonNotes: text("python_notes").notNull(),
    visualizationNotes: text("visualization_notes").notNull(),
    limitations: text("limitations").notNull(),
    contentVersion: integer("content_version").notNull().default(1),
  },
  (table) => [
    check("topic_position_positive", sql`${table.position} > 0`),
    check(
      "topic_content_version_positive",
      sql`${table.contentVersion} >= 1`,
    ),
    unique("topic_phase_id_position_unique").on(
      table.phaseId,
      table.position,
    ),
  ],
);

export const learningCycle = sqliteTable(
  "learning_cycle",
  {
    id: text("id").notNull().primaryKey(),
    title: text("title").notNull(),
    problem: text("problem").notNull(),
    status: text("status", { enum: LEARNING_CYCLE_STATUSES }).notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    completedAt: text("completed_at"),
    revision: integer("revision").notNull().default(1),
  },
  (table) => [
    check(
      "learning_cycle_title_nonblank",
      sql`trim(${table.title}) <> ''`,
    ),
    check(
      "learning_cycle_status_valid",
      sql`${table.status} IN ('draft', 'in_progress', 'completed', 'archived')`,
    ),
    check(
      "learning_cycle_revision_positive",
      sql`${table.revision} >= 1`,
    ),
    index("learning_cycle_status_idx").on(table.status),
    index("learning_cycle_updated_at_idx").on(table.updatedAt),
  ],
);

export const cycleTopic = sqliteTable(
  "cycle_topic",
  {
    cycleId: text("cycle_id")
      .notNull()
      .references(() => learningCycle.id, { onDelete: "cascade" }),
    topicId: text("topic_id")
      .notNull()
      .references(() => topic.id, { onDelete: "restrict" }),
    isPrimary: integer("is_primary").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.cycleId, table.topicId] }),
    check(
      "cycle_topic_is_primary_valid",
      sql`${table.isPrimary} IN (0, 1)`,
    ),
    // At most one primary topic per cycle (the partial unique index);
    // "at least one topic / exactly one primary" is checked in the
    // application creation transaction.
    uniqueIndex("cycle_topic_one_primary_idx")
      .on(table.cycleId)
      .where(sql`${table.isPrimary} = 1`),
    index("cycle_topic_topic_id_idx").on(table.topicId),
  ],
);

export const cycleStage = sqliteTable(
  "cycle_stage",
  {
    id: text("id").notNull().primaryKey(),
    cycleId: text("cycle_id")
      .notNull()
      .references(() => learningCycle.id, { onDelete: "cascade" }),
    stageKey: text("stage_key").notNull(),
    position: integer("position").notNull(),
    isRequired: integer("is_required").notNull(),
    notes: text("notes").notNull().default(""),
    status: text("status", { enum: CYCLE_STAGE_STATUSES }).notNull(),
    skipReason: text("skip_reason"),
    confirmedAt: text("confirmed_at"),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    check("cycle_stage_position_positive", sql`${table.position} > 0`),
    check(
      "cycle_stage_is_required_valid",
      sql`${table.isRequired} IN (0, 1)`,
    ),
    check(
      "cycle_stage_status_valid",
      sql`${table.status} IN ('pending', 'in_progress', 'completed', 'skipped')`,
    ),
    check(
      "cycle_stage_skip_reason_required_when_skipped",
      sql`${table.status} <> 'skipped' OR (${table.skipReason} IS NOT NULL AND trim(${table.skipReason}) <> '')`,
    ),
    check(
      "cycle_stage_required_cannot_be_skipped",
      sql`${table.status} <> 'skipped' OR ${table.isRequired} = 0`,
    ),
    unique("cycle_stage_cycle_id_stage_key_unique").on(
      table.cycleId,
      table.stageKey,
    ),
    unique("cycle_stage_cycle_id_position_unique").on(
      table.cycleId,
      table.position,
    ),
  ],
);

export const appSettings = sqliteTable(
  "app_settings",
  {
    id: integer("id").notNull().primaryKey(),
    timezone: text("timezone").notNull(),
  },
  (table) => [
    check("app_settings_singleton_id", sql`${table.id} = 1`),
  ],
);

export type Phase = typeof phase.$inferSelect;
export type NewPhase = typeof phase.$inferInsert;
export type Topic = typeof topic.$inferSelect;
export type NewTopic = typeof topic.$inferInsert;
export type LearningCycle = typeof learningCycle.$inferSelect;
export type NewLearningCycle = typeof learningCycle.$inferInsert;
export type LearningCycleStatus =
  (typeof LEARNING_CYCLE_STATUSES)[number];
export type CycleTopic = typeof cycleTopic.$inferSelect;
export type NewCycleTopic = typeof cycleTopic.$inferInsert;
export type CycleStage = typeof cycleStage.$inferSelect;
export type NewCycleStage = typeof cycleStage.$inferInsert;
export type CycleStageStatus = (typeof CYCLE_STAGE_STATUSES)[number];
export type AppSettings = typeof appSettings.$inferSelect;
export type NewAppSettings = typeof appSettings.$inferInsert;
