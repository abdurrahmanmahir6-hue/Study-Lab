import assert from "node:assert/strict";
import test from "node:test";
import { CYCLE_STAGE_TEMPLATE } from "../../lib/contracts/cycles";
import { buildStageConfiguration, completionBlockers, nextCycleStatusAfterEdit, problemStageInvalidation, stageStateAfterNotesChange, validateStageConfigurationInput } from "../../lib/server/domain/cycle-rules";

test("cycle completion requires confirmed evidence and dispositions for every stage", () => {
  const config = buildStageConfiguration({ requiredStageKeys: ["data"] });
  assert.equal(config.filter(s => s.isRequired).length, 6);
  assert.ok(validateStageConfigurationInput({ optionalStageKeys: ["analysis"] }).optionalStageKeys);
  const stages = config.map(s => ({
    ...s, status: s.isRequired ? "completed" : "skipped",
    notes: s.isRequired ? "Evidence" : "", confirmedAt: s.isRequired ? "2024-03-01T00:00:00.000Z" : null,
    skipReason: s.isRequired ? null : "Not needed",
  }));
  assert.deepEqual(completionBlockers("Problem", stages), {});
  const unconfirmed = stages.map(s => s.stageKey === "analysis" ? { ...s, confirmedAt: null } : s);
  assert.ok(completionBlockers("Problem", unconfirmed).analysis);
  assert.ok(completionBlockers("", stages).problem);
  assert.ok(completionBlockers("Problem", stages.filter(s => s.stageKey !== "reflection")).reflection);
  assert.equal(nextCycleStatusAfterEdit({ currentStatus: "completed", problem: "Problem", stages: unconfirmed, hasMeaningfulStageActivity: true }), "in_progress");
  assert.equal(CYCLE_STAGE_TEMPLATE.length, config.length);
});

test("editing evidence clears confirmation", () => {
  const stage = { stageKey: "problem", isRequired: true, status: "completed", notes: "Scope", confirmedAt: "2024-03-01T00:00:00.000Z" };
  assert.deepEqual(problemStageInvalidation(stage), { status: "in_progress", skipReason: null, confirmedAt: null });
  assert.deepEqual(stageStateAfterNotesChange(stage, "New scope"), { notes: "New scope", status: "in_progress", skipReason: null, confirmedAt: null });
});
