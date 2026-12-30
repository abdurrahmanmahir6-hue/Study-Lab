import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDatabase, getDb, DATA_DIR_ENV_VAR } from "../../lib/server/db/connection";
import { runMigrations } from "../../lib/server/db/migrate";
import { seedDatabase } from "../../lib/server/db/seed";
import { createLearnerTopic } from "../../lib/server/services/topic-create-service";
import { createCycle } from "../../lib/server/services/cycle-service";
import { getRoadmap } from "../../lib/server/services/roadmap-service";

test("learner can add a topic and create a cycle on an empty roadmap", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "study-lab-topic-"));
  const previous = process.env[DATA_DIR_ENV_VAR];
  process.env[DATA_DIR_ENV_VAR] = directory;
  try {
    const db = getDb();
    runMigrations({ db });
    seedDatabase(db, undefined, "UTC");
    assert.equal(createLearnerTopic({ title: "" }).ok, false);
    const created = createLearnerTopic({ title: "Fixture topic", newPhaseTitle: "Fixture phase", concept: "Learner notes" });
    assert.ok(created.ok);
    const cycle = createCycle({ title: "Fixture cycle", primaryTopicId: created.data.id });
    assert.ok(cycle.ok);
    const second = createLearnerTopic({ title: "Second fixture", phaseId: created.data.phaseId });
    assert.ok(second.ok);
    assert.equal(createLearnerTopic({ title: "Invalid", phaseId: "missing" }).ok, false);
    const roadmap = getRoadmap();
    assert.ok(roadmap.ok);
    assert.equal(roadmap.data.length, 1);
    assert.equal(roadmap.data[0].topics.length, 2);
    assert.equal(roadmap.data[0].topics[0].concept, "Learner notes");
    closeDatabase();
    assert.ok(getRoadmap().ok);
  } finally {
    closeDatabase();
    if (previous === undefined) delete process.env[DATA_DIR_ENV_VAR];
    else process.env[DATA_DIR_ENV_VAR] = previous;
    rmSync(directory, { recursive: true, force: true });
  }
});
