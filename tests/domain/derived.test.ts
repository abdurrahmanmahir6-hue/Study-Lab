import assert from "node:assert/strict";
import test from "node:test";
import { deriveTopicStatus } from "../../lib/server/domain/topic-status";
import { periodBounds } from "../../lib/server/domain/time-periods";

test("topic status reflects activity and prioritizes practice", () => {
  const draft = { cycleStatus: "draft", stageKey: "problem", stageStatus: "pending", notes: "" };
  assert.equal(deriveTopicStatus([draft]), "Not Started");
  assert.equal(deriveTopicStatus([{ ...draft, notes: "  " }]), "Not Started");
  assert.equal(deriveTopicStatus([{ ...draft, notes: "Evidence" }]), "Learning");
  assert.equal(deriveTopicStatus([{ ...draft, cycleStatus: "archived", stageKey: "analysis", stageStatus: "completed" }]), "Practicing");
  assert.equal(deriveTopicStatus([{ ...draft, cycleStatus: "completed" }]), "Practicing");
});

test("period boundaries follow local calendar across daylight saving", () => {
  assert.deepEqual(periodBounds("week", "America/New_York", new Date("2024-03-10T17:00:00Z")), {
    startUtc: "2024-03-04T05:00:00.000Z", endUtc: "2024-03-11T04:00:00.000Z",
  });
  assert.deepEqual(periodBounds("month", "America/New_York", new Date("2024-03-10T17:00:00Z")), {
    startUtc: "2024-03-01T05:00:00.000Z", endUtc: "2024-04-01T04:00:00.000Z",
  });
  assert.deepEqual(periodBounds("week", "Asia/Dhaka", new Date("2024-03-10T20:00:00Z")), {
    startUtc: "2024-03-10T18:00:00.000Z", endUtc: "2024-03-17T18:00:00.000Z",
  });
});
