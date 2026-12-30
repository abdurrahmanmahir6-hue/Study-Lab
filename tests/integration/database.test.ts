import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { eq, sql } from "drizzle-orm";
import { closeDatabase, getDb, DATA_DIR_ENV_VAR } from "../../lib/server/db/connection";
import { runMigrations } from "../../lib/server/db/migrate";
import { appSettings, cycleTopic, learningCycle, phase, topic } from "../../lib/server/db/schema";
import { isIanaTimezone, localTimezone, seedDatabase, type ReferenceContent } from "../../lib/server/db/seed";

// Structural fixtures only. These are never used as learning content or production seeds.
function fixture(): ReferenceContent {
  const phases = Array.from({ length: 7 }, (_, i) => ({
    id: randomUUID(), title: `Test fixture ${i + 1}`, position: i + 1, description: "Test fixture",
  }));
  return {
    phases,
    topics: phases.map((p) => ({
      id: randomUUID(), phaseId: p.id, title: "Test fixture", position: 1,
      concept: "Test fixture", mathematics: "Test fixture", applications: "Test fixture",
      pythonNotes: "Test fixture", visualizationNotes: "Test fixture", limitations: "Test fixture",
    })),
  };
}

test("migration, repeatable seeds, constraints and reopen preserve local records", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "study-lab-test-"));
  const previous = process.env[DATA_DIR_ENV_VAR];
  process.env[DATA_DIR_ENV_VAR] = directory;
  try {
    const db = getDb();
    runMigrations({ db });
    const tables = db.all<{ name: string }>(sql`SELECT name FROM sqlite_master WHERE type = 'table'`)
      .map((r) => r.name).filter((n) => !n.startsWith("sqlite_") && !n.startsWith("__"));
    assert.deepEqual(tables.sort(), ["app_settings", "cycle_stage", "cycle_topic", "learning_cycle", "phase", "topic"]);
    assert.equal(db.get<{ foreign_keys: number }>(sql`PRAGMA foreign_keys`).foreign_keys, 1);
    assert.equal(isIanaTimezone(localTimezone()), true);
    assert.equal(isIanaTimezone("not/a-zone"), false);
    const content = fixture();
    seedDatabase(db, content, "UTC");
    assert.equal(db.select().from(appSettings).get()?.timezone, "UTC");
    assert.throws(() => seedDatabase(db, undefined, "not/a-zone"));
    assert.equal(db.select().from(phase).all().length, 7);
    for (const row of db.select().from(topic).all()) {
      assert.ok(db.select().from(phase).where(eq(phase.id, row.phaseId)).get());
    }
    assert.throws(() => db.insert(cycleTopic).values({ cycleId: randomUUID(), topicId: randomUUID(), isPrimary: 1 }).run());
    const cycleId = randomUUID();
    const timestamp = new Date().toISOString();
    db.insert(learningCycle).values({ id: cycleId, title: "Learner record fixture", problem: "", status: "draft", createdAt: timestamp, updatedAt: timestamp }).run();
    db.insert(cycleTopic).values({ cycleId, topicId: content.topics[0].id, isPrimary: 1 }).run();
    db.update(topic).set({ concept: "Learner edit" }).where(eq(topic.id, content.topics[0].id)).run();
    db.update(appSettings).set({ timezone: "Asia/Dhaka" }).where(eq(appSettings.id, 1)).run();
    runMigrations({ db });
    seedDatabase(db, content, "UTC");
    assert.equal(db.select().from(phase).all().length, 7);
    assert.equal(db.select().from(topic).all().length, 7);
    closeDatabase();
    const reopened = getDb();
    assert.equal(reopened.select().from(topic).where(eq(topic.id, content.topics[0].id)).get()?.concept, "Learner edit");
    assert.equal(reopened.select().from(appSettings).get()?.timezone, "Asia/Dhaka");
    assert.equal(reopened.select().from(learningCycle).where(eq(learningCycle.id, cycleId)).get()?.title, "Learner record fixture");
    assert.equal(reopened.select().from(cycleTopic).where(eq(cycleTopic.cycleId, cycleId)).all().length, 1);
  } finally {
    closeDatabase();
    if (previous === undefined) delete process.env[DATA_DIR_ENV_VAR];
    else process.env[DATA_DIR_ENV_VAR] = previous;
    rmSync(directory, { recursive: true, force: true });
  }
});

test("explicit setup runs twice against an isolated directory", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "study-lab-setup-test-"));
  try {
    for (let i = 0; i < 2; i++) {
      const result = spawnSync(process.execPath, [
        "--conditions=react-server", "--import", "tsx", "scripts/setup-db.ts",
      ], { encoding: "utf8", env: { ...process.env, [DATA_DIR_ENV_VAR]: directory } });
      assert.equal(result.status, 0, result.stderr || result.error?.message);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
