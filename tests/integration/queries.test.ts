import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDatabase, getDb, DATA_DIR_ENV_VAR } from "../../lib/server/db/connection";
import { runMigrations } from "../../lib/server/db/migrate";
import { seedDatabase } from "../../lib/server/db/seed";
import { phase, topic, learningCycle, cycleTopic, cycleStage } from "../../lib/server/db/schema";
import { getRoadmap, getTopic } from "../../lib/server/services/roadmap-service";
import { getDashboard } from "../../lib/server/services/dashboard-service";
import { getSettings, updateTimezone } from "../../lib/server/services/settings-service";

test("queries derive real data and settings persist", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "study-lab-queries-"));
  const previous = process.env[DATA_DIR_ENV_VAR];
  process.env[DATA_DIR_ENV_VAR] = directory;
  try {
    const db = getDb();
    runMigrations({ db });
    seedDatabase(db, undefined, "UTC");
    assert.deepEqual(getRoadmap(), { ok: true, data: [] });
    const empty = getDashboard("week", new Date("2024-03-10T12:00:00Z"));
    assert.ok(empty.ok);
    assert.equal(empty.data.totalCycles, 0);
    assert.equal(empty.data.currentCycle, null);
    const phaseId = randomUUID(), topicId = randomUUID();
    db.insert(phase).values({ id: phaseId, title: "Fixture", position: 1, description: "Fixture" }).run();
    db.insert(topic).values({ id: topicId, phaseId, title: "Fixture", position: 1, concept: "", mathematics: "", applications: "", pythonNotes: "", visualizationNotes: "", limitations: "" }).run();
    const stamp = "2024-03-08T12:00:00.000Z";
    for (const status of ["draft", "in_progress", "completed", "archived"] as const) {
      const id = randomUUID();
      db.insert(learningCycle).values({ id, title: status, problem: "", status, createdAt: stamp, updatedAt: stamp, completedAt: status === "completed" ? stamp : null }).run();
      db.insert(cycleTopic).values({ cycleId: id, topicId, isPrimary: 1 }).run();
      if (status === "in_progress") db.insert(cycleStage).values({ id: randomUUID(), cycleId: id, stageKey: "analysis", position: 1, isRequired: 1, notes: "Evidence", status: "in_progress", updatedAt: stamp }).run();
    }
    const roadmap = getRoadmap();
    assert.ok(roadmap.ok);
    assert.equal(roadmap.data[0].topics[0].status, "Practicing");
    const detail = getTopic(topicId);
    assert.ok(detail.ok);
    assert.equal(detail.data.cycles.length, 4);
    assert.equal(getTopic("missing").ok, false);
    const dashboard = getDashboard("week", new Date(stamp));
    assert.ok(dashboard.ok);
    assert.equal(dashboard.data.totalCycles, 3);
    assert.equal(dashboard.data.completedCycles, 1);
    assert.equal(dashboard.data.topicsPracticed, 1);
    assert.equal(dashboard.data.period.completedCycles, 1);
    assert.equal(dashboard.data.currentCycle?.title, "in_progress");
    assert.equal(updateTimezone("invalid/zone").ok, false);
    assert.equal(updateTimezone("Asia/Dhaka").ok, true);
    closeDatabase();
    assert.deepEqual(getSettings(), { ok: true, data: { timezone: "Asia/Dhaka" } });
    assert.ok(getDashboard("week", new Date(stamp)).ok);
  } finally {
    closeDatabase();
    if (previous === undefined) delete process.env[DATA_DIR_ENV_VAR];
    else process.env[DATA_DIR_ENV_VAR] = previous;
    rmSync(directory, { recursive: true, force: true });
  }
});
