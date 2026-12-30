import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDatabase, getDb, DATA_DIR_ENV_VAR } from "../../lib/server/db/connection";
import { runMigrations } from "../../lib/server/db/migrate";
import { seedDatabase } from "../../lib/server/db/seed";
import { phase, topic } from "../../lib/server/db/schema";
import { getDashboard } from "../../lib/server/services/dashboard-service";
import { getTopic } from "../../lib/server/services/roadmap-service";
import { archiveCycle, completeCycle, confirmStage, createCycle, reopenCycle, skipStage } from "../../lib/server/services/cycle-service";

function data<T>(result: import("../../lib/contracts/result").Result<T>): T {
  if (!result.ok) assert.fail(JSON.stringify(result.error));
  return result.data;
}

test("derived queries follow lifecycle and data survives a separate process", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "study-lab-lifecycle-"));
  const previous = process.env[DATA_DIR_ENV_VAR];
  process.env[DATA_DIR_ENV_VAR] = directory;
  try {
    const db = getDb();
    runMigrations({ db });
    seedDatabase(db, undefined, "UTC");
    const phaseId = randomUUID(), topicId = randomUUID();
    db.insert(phase).values({ id: phaseId, title: "Fixture", position: 1, description: "Fixture" }).run();
    db.insert(topic).values({ id: topicId, phaseId, title: "Fixture", position: 1, concept: "", mathematics: "", applications: "", pythonNotes: "", visualizationNotes: "", limitations: "" }).run();
    let cycle = data(createCycle({ title: "Fixture cycle", problem: "Problem", primaryTopicId: topicId })).cycle;
    assert.equal(data(getTopic(topicId)).status, "Not Started");
    assert.equal(data(getDashboard()).topicsPracticed, 0);
    for (const stage of cycle.stages) {
      const input = { cycleId: cycle.id, stageKey: stage.stageKey, expectedRevision: cycle.revision };
      cycle = stage.isRequired
        ? data(confirmStage({ ...input, confirmed: true, notes: "Evidence" }))
        : data(skipStage({ ...input, reason: "Not needed" }));
    }
    cycle = data(completeCycle({ cycleId: cycle.id, expectedRevision: cycle.revision }));
    assert.equal(data(getTopic(topicId)).status, "Practicing");
    assert.equal(data(getDashboard()).completedCycles, 1);
    cycle = data(reopenCycle({ cycleId: cycle.id, expectedRevision: cycle.revision }));
    assert.equal(data(getDashboard()).completedCycles, 0);
    assert.equal(data(getDashboard()).currentCycle?.id, cycle.id);
    cycle = data(archiveCycle({ cycleId: cycle.id, expectedRevision: cycle.revision }));
    assert.equal(data(getDashboard()).totalCycles, 0);
    assert.equal(data(getDashboard()).topicsPracticed, 0);
    assert.equal(data(getTopic(topicId)).status, "Practicing");
    closeDatabase();
    const child = spawnSync(process.execPath, ["--conditions=react-server", "--import", "tsx", "--input-type=module", "-e",
      'import { getCycle } from "./lib/server/services/cycle-service.ts"; console.log(JSON.stringify(getCycle(process.argv[1])));',
      cycle.id], { encoding: "utf8", env: process.env });
    assert.equal(child.status, 0, child.stderr);
    const reopened = JSON.parse(child.stdout);
    assert.equal(reopened.ok, true);
    assert.equal(reopened.data.status, "archived");
    assert.equal(reopened.data.revision, cycle.revision);
  } finally {
    closeDatabase();
    if (previous === undefined) delete process.env[DATA_DIR_ENV_VAR];
    else process.env[DATA_DIR_ENV_VAR] = previous;
    rmSync(directory, { recursive: true, force: true });
  }
});
