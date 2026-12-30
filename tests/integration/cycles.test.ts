import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { eq } from "drizzle-orm";

import type {
  CycleDetail,
  CycleError,
  CycleResult,
  CycleStageSnapshot,
} from "../../lib/contracts/cycles";
import {
  closeDatabase,
  getDb,
  DATA_DIR_ENV_VAR,
} from "../../lib/server/db/connection";
import { runMigrations } from "../../lib/server/db/migrate";
import { phase as phaseTable, topic as topicTable } from "../../lib/server/db/schema";
import {
  completionBlockers,
  type StageRuleInput,
} from "../../lib/server/domain/cycle-rules";
import { calculateProgress } from "../../lib/server/domain/progress";
import {
  archiveCycle,
  completeCycle,
  confirmStage,
  createCycle,
  getCycle,
  listCycles,
  reopenCycle,
  saveCycle,
  skipStage,
} from "../../lib/server/services/cycle-service";

function okData<T>(result: CycleResult<T>): T {
  if (!result.ok) {
    assert.fail(`expected success, got ${JSON.stringify(result.error)}`);
  }
  return result.data;
}

function expectError<T>(
  result: CycleResult<T>,
  code: CycleError["code"],
): CycleError {
  assert.equal(result.ok, false, `expected ${code} error, got success`);
  if (result.ok) assert.fail("unreachable");
  assert.equal(result.error.code, code);
  return result.error;
}

function stageOf(detail: CycleDetail, stageKey: string): CycleStageSnapshot {
  const stage = detail.stages.find((s) => s.stageKey === stageKey);
  assert.ok(stage, `stage ${stageKey} exists`);
  return stage;
}

test("calculateProgress counts required completion and optional dispositions separately", () => {
  const progress = calculateProgress([
    { isRequired: true, status: "completed" },
    { isRequired: true, status: "in_progress" },
    { isRequired: 0, status: "completed" },
    { isRequired: false, status: "skipped" },
    { isRequired: false, status: "pending" },
  ]);
  assert.deepEqual(progress, {
    requiredTotal: 2,
    requiredCompleted: 1,
    requiredProgress: 0.5,
    optionalTotal: 3,
    optionalCompleted: 1,
    optionalSkipped: 1,
  });
});

test("completionBlockers implements evidence and configuration rules", () => {
  const base: StageRuleInput[] = [
    {
      stageKey: "problem",
      isRequired: true,
      status: "completed",
      notes: "scope and questions",
      confirmedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      stageKey: "analysis",
      isRequired: true,
      status: "completed",
      notes: "analysis evidence",
      confirmedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      stageKey: "interpretation",
      isRequired: true,
      status: "completed",
      notes: "interpretation",
      confirmedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      stageKey: "decision",
      isRequired: true,
      status: "completed",
      notes: "decision",
      confirmedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      stageKey: "reflection",
      isRequired: true,
      status: "completed",
      notes: "reflection",
      confirmedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      stageKey: "documentation",
      isRequired: false,
      status: "pending",
      notes: "",
    },
  ];

  // Optional pending stage blocks; blank canonical problem blocks the problem stage.
  assert.ok(completionBlockers("A problem", base).documentation);
  assert.ok(completionBlockers("   ", base).problem);

  const satisfied = base.map((stage) =>
    stage.stageKey === "documentation"
      ? { ...stage, status: "skipped" as const, skipReason: "not needed" }
      : stage,
  );
  assert.deepEqual(completionBlockers("A problem", satisfied), {});

  // Completed but unconfirmed required evidence blocks.
  const unconfirmed = satisfied.map((stage) =>
    stage.stageKey === "analysis" ? { ...stage, confirmedAt: null } : stage,
  );
  assert.ok(completionBlockers("A problem", unconfirmed).analysis);
});

test("cycle lifecycle: create, confirm, skip, complete, reopen, invalidation, archive", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "study-lab-cycles-"));
  const previous = process.env[DATA_DIR_ENV_VAR];
  process.env[DATA_DIR_ENV_VAR] = directory;

  try {
    const db = getDb();
    runMigrations({ db });

    const phaseId = randomUUID();
    db.insert(phaseTable)
      .values({
        id: phaseId,
        title: "Fixture phase",
        position: 1,
        description: "Fixture",
      })
      .run();
    const topicIds = [randomUUID(), randomUUID()];
    topicIds.forEach((id, index) => {
      db.insert(topicTable)
        .values({
          id,
          phaseId,
          title: `Fixture topic ${index + 1}`,
          position: index + 1,
          concept: "fixture",
          mathematics: "fixture",
          applications: "fixture",
          pythonNotes: "fixture",
          visualizationNotes: "fixture",
          limitations: "fixture",
        })
        .run();
    });
    const [topic1, topic2] = topicIds as [string, string];

    // --- validation -------------------------------------------------
    const blankTitle = expectError(
      createCycle({ title: "   ", primaryTopicId: topic1 }),
      "validation",
    );
    assert.ok(blankTitle.fields?.title);

    const missingTopic = expectError(
      createCycle({ title: "X", primaryTopicId: randomUUID() }),
      "validation",
    );
    assert.ok(missingTopic.fields?.primaryTopicId);

    const coreOptional = expectError(
      createCycle({
        title: "X",
        primaryTopicId: topic1,
        optionalStageKeys: ["analysis"],
      }),
      "validation",
    );
    assert.ok(coreOptional.fields?.optionalStageKeys);

    expectError(getCycle(randomUUID()), "not_found");

    // --- create -----------------------------------------------------
    const created = okData(
      createCycle({
        title: "Daily Sales",
        problem: "Why did sales spike?",
        primaryTopicId: topic1,
        topicIds: [topic2],
        requiredStageKeys: ["concept"],
      }),
    );
    const cycleId = created.cycleId;
    assert.equal(created.cycle.id, cycleId);
    assert.equal(created.revision, 1);
    assert.equal(created.cycle.status, "draft");
    assert.equal(created.cycle.primaryTopicId, topic1);
    assert.equal(created.cycle.topics.length, 2);
    assert.equal(
      created.cycle.topics.find((t) => t.topicId === topic1)?.isPrimary,
      true,
    );
    assert.equal(created.cycle.stages.length, 11);
    assert.deepEqual(
      created.cycle.stages.map((s) => s.position),
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    );
    for (const core of [
      "problem",
      "analysis",
      "interpretation",
      "decision",
      "reflection",
    ]) {
      assert.equal(stageOf(created.cycle, core).isRequired, true, core);
    }
    assert.equal(stageOf(created.cycle, "concept").isRequired, true);
    assert.equal(stageOf(created.cycle, "method").isRequired, false);
    assert.deepEqual(created.cycle.progress, {
      requiredTotal: 6,
      requiredCompleted: 0,
      requiredProgress: 0,
      optionalTotal: 5,
      optionalCompleted: 0,
      optionalSkipped: 0,
    });

    // --- stale revision never overwrites -----------------------------
    const stale = expectError(
      saveCycle({ cycleId, expectedRevision: 99, title: "Stale title" }),
      "revision_conflict",
    );
    assert.equal(stale.fields?.currentRevision, "1");
    const afterStale = okData(getCycle(cycleId));
    assert.equal(afterStale.title, "Daily Sales");
    assert.equal(afterStale.revision, 1);

    // --- first meaningful stage edit: draft -> in_progress ----------
    let detail = okData(
      saveCycle({
        cycleId,
        expectedRevision: 1,
        problem: "Why did sales spike on promotion day?",
        stages: [
          {
            stageKey: "problem",
            notes: "Scope: daily totals. Question: median or mean?",
          },
        ],
      }),
    );
    assert.equal(detail.revision, 2);
    assert.equal(detail.status, "in_progress");
    assert.equal(stageOf(detail, "problem").status, "in_progress");

    // Directly completing a stage through save is rejected.
    expectError(
      saveCycle({
        cycleId,
        expectedRevision: 2,
        stages: [{ stageKey: "analysis", status: "completed" }],
      }),
      "validation",
    );

    // --- confirm problem stage --------------------------------------
    expectError(
      confirmStage({
        cycleId,
        stageKey: "problem",
        expectedRevision: 2,
        confirmed: false,
      }),
      "validation",
    );

    detail = okData(
      confirmStage({
        cycleId,
        stageKey: "problem",
        expectedRevision: 2,
        confirmed: true,
      }),
    );
    assert.equal(detail.revision, 3);
    assert.equal(stageOf(detail, "problem").status, "completed");
    assert.ok(stageOf(detail, "problem").confirmedAt);

    // Idempotent re-confirmation does not bump the revision.
    detail = okData(
      confirmStage({
        cycleId,
        stageKey: "problem",
        expectedRevision: 3,
        confirmed: true,
      }),
    );
    assert.equal(detail.revision, 3);

    // Cannot complete yet; cannot skip a required stage.
    const earlyComplete = expectError(
      completeCycle({ cycleId, expectedRevision: 3 }),
      "invalid_transition",
    );
    assert.ok(earlyComplete.fields?.analysis);
    expectError(
      skipStage({
        cycleId,
        stageKey: "analysis",
        expectedRevision: 3,
        reason: "want to skip",
      }),
      "invalid_transition",
    );

    // --- confirm remaining required stages --------------------------
    for (const stageKey of [
      "concept",
      "analysis",
      "interpretation",
      "decision",
      "reflection",
    ]) {
      detail = okData(
        confirmStage({
          cycleId,
          stageKey,
          expectedRevision: detail.revision,
          confirmed: true,
          notes: `evidence for ${stageKey}`,
        }),
      );
      assert.equal(stageOf(detail, stageKey).status, "completed");
    }
    assert.equal(detail.revision, 8);
    assert.equal(detail.progress.requiredCompleted, 6);
    assert.equal(detail.progress.requiredProgress, 1);

    // Optional stages still need a disposition before completion.
    expectError(
      completeCycle({ cycleId, expectedRevision: detail.revision }),
      "invalid_transition",
    );

    detail = okData(
      skipStage({
        cycleId,
        stageKey: "documentation",
        expectedRevision: detail.revision,
        reason: "No publication planned",
      }),
    );
    assert.equal(detail.revision, 9);
    assert.equal(stageOf(detail, "documentation").status, "skipped");

    for (const stageKey of [
      "method",
      "data",
      "implementation",
      "visualization",
    ]) {
      detail = okData(
        confirmStage({
          cycleId,
          stageKey,
          expectedRevision: detail.revision,
          confirmed: true,
          notes: `evidence for ${stageKey}`,
        }),
      );
    }
    assert.equal(detail.revision, 13);

    // --- complete, reopen, complete again ---------------------------
    detail = okData(
      completeCycle({
        cycleId,
        expectedRevision: detail.revision,
      }),
    );
    assert.equal(detail.revision, 14);
    assert.equal(detail.status, "completed");
    assert.ok(detail.completedAt);
    assert.equal(detail.progress.optionalCompleted, 4);
    assert.equal(detail.progress.optionalSkipped, 1);

    expectError(
      completeCycle({ cycleId, expectedRevision: detail.revision }),
      "invalid_transition",
    );

    detail = okData(
      reopenCycle({ cycleId, expectedRevision: detail.revision }),
    );
    assert.equal(detail.status, "in_progress");
    assert.equal(detail.completedAt, null);

    detail = okData(
      completeCycle({ cycleId, expectedRevision: detail.revision }),
    );
    assert.equal(detail.status, "completed");
    const completedAt = detail.completedAt;
    assert.ok(completedAt);

    // --- problem change invalidates problem confirmation ------------
    detail = okData(
      saveCycle({
        cycleId,
        expectedRevision: detail.revision,
        problem: "Completely different problem?",
      }),
    );
    assert.equal(detail.status, "in_progress");
    assert.equal(detail.completedAt, null);
    assert.equal(stageOf(detail, "problem").status, "in_progress");
    assert.equal(stageOf(detail, "problem").confirmedAt, null);

    detail = okData(
      confirmStage({
        cycleId,
        stageKey: "problem",
        expectedRevision: detail.revision,
        confirmed: true,
      }),
    );
    detail = okData(
      completeCycle({ cycleId, expectedRevision: detail.revision }),
    );
    assert.equal(detail.status, "completed");

    // --- notes change invalidates stage confirmation ----------------
    detail = okData(
      saveCycle({
        cycleId,
        expectedRevision: detail.revision,
        stages: [{ stageKey: "analysis", notes: "revised evidence" }],
      }),
    );
    assert.equal(detail.status, "in_progress");
    assert.equal(detail.completedAt, null);
    assert.equal(stageOf(detail, "analysis").status, "in_progress");
    assert.equal(stageOf(detail, "analysis").confirmedAt, null);
    assert.equal(stageOf(detail, "analysis").notes, "revised evidence");
    const revisionAfterInvalidation = detail.revision;

    // --- atomicity: a failing save persists nothing -----------------
    const failedSave = expectError(
      saveCycle({
        cycleId,
        expectedRevision: revisionAfterInvalidation,
        title: "Should not persist",
        primaryTopicId: randomUUID(),
        stages: [{ stageKey: "method", notes: "should not persist" }],
      }),
      "validation",
    );
    assert.ok(failedSave.fields?.primaryTopicId);
    detail = okData(getCycle(cycleId));
    assert.equal(detail.revision, revisionAfterInvalidation);
    assert.equal(detail.title, "Daily Sales");
    assert.equal(stageOf(detail, "method").notes, "evidence for method");

    // Topic (reference/learner) rows are never overwritten by cycle writes.
    assert.equal(
      db.select().from(topicTable).where(eq(topicTable.id, topic1)).get()
        ?.title,
      "Fixture topic 1",
    );

    // --- topic association change -----------------------------------
    detail = okData(
      saveCycle({
        cycleId,
        expectedRevision: detail.revision,
        primaryTopicId: topic2,
        topicIds: [topic1],
      }),
    );
    assert.equal(detail.primaryTopicId, topic2);
    assert.equal(
      detail.topics.find((t) => t.topicId === topic2)?.isPrimary,
      true,
    );

    // --- re-complete and archive ------------------------------------
    detail = okData(
      confirmStage({
        cycleId,
        stageKey: "analysis",
        expectedRevision: detail.revision,
        confirmed: true,
      }),
    );
    detail = okData(
      completeCycle({ cycleId, expectedRevision: detail.revision }),
    );
    assert.equal(detail.status, "completed");
    const finalCompletedAt = detail.completedAt;

    detail = okData(
      archiveCycle({ cycleId, expectedRevision: detail.revision }),
    );
    assert.equal(detail.status, "archived");
    assert.equal(detail.completedAt, finalCompletedAt);

    // Archived cycles are read-only but remain readable.
    expectError(
      saveCycle({
        cycleId,
        expectedRevision: detail.revision,
        title: "Nope",
      }),
      "invalid_transition",
    );
    expectError(
      archiveCycle({ cycleId, expectedRevision: detail.revision }),
      "invalid_transition",
    );
    assert.equal(okData(getCycle(cycleId)).status, "archived");

    // --- list / filters ---------------------------------------------
    const second = okData(
      createCycle({ title: "Second cycle", primaryTopicId: topic2 }),
    );

    const archived = okData(listCycles({ status: "archived" }));
    assert.equal(archived.total, 1);
    assert.equal(archived.cycles[0]?.id, cycleId);

    const byTopic = okData(listCycles({ topicId: topic1 }));
    assert.equal(byTopic.total, 1);

    const page = okData(listCycles({ page: 1, pageSize: 1 }));
    assert.equal(page.total, 2);
    assert.equal(page.totalPages, 2);
    assert.equal(page.cycles.length, 1);
    // Most recently updated first.
    assert.equal(page.cycles[0]?.id, second.cycleId);

    const none = okData(listCycles({ status: ["completed"] }));
    assert.equal(none.total, 0);
    assert.equal(none.totalPages, 0);
  } finally {
    closeDatabase();
    if (previous === undefined) delete process.env[DATA_DIR_ENV_VAR];
    else process.env[DATA_DIR_ENV_VAR] = previous;
    rmSync(directory, { recursive: true, force: true });
  }
});
