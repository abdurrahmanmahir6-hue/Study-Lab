import "server-only";
import type { RoadmapPhase, RoadmapTopic, TopicDetail } from "../../contracts/roadmap";
import { readContent, readTopicCycles } from "../repositories/content-repository";
import { deriveTopicStatus } from "../domain/topic-status";
import { DomainError, resultOf } from "../errors";

function contentSnapshot() {
  const { phases, topics, activity } = readContent();
  const activityByTopic = new Map<string, typeof activity>();
  for (const row of activity) {
    const rows = activityByTopic.get(row.topicId) ?? [];
    rows.push(row);
    activityByTopic.set(row.topicId, rows);
  }
  const enriched: RoadmapTopic[] = topics.map(t => ({
    ...t, status: deriveTopicStatus(activityByTopic.get(t.id) ?? []),
    mastery: "Not yet assessed",
  }));
  return { phases, topics: enriched };
}

export function getRoadmap() {
  return resultOf<RoadmapPhase[]>(() => {
    const { phases, topics } = contentSnapshot();
    return phases.map(p => ({ ...p, topics: topics.filter(t => t.phaseId === p.id) }));
  });
}

export function getTopic(topicId: string) {
  return resultOf<TopicDetail>(() => {
    if (typeof topicId !== "string" || !topicId.trim()) throw new DomainError("validation", "A topic ID is required.", { topicId: "Required." });
    const found = contentSnapshot().topics.find(t => t.id === topicId);
    if (!found) throw new DomainError("not_found", "Topic not found.");
    return { ...found, cycles: readTopicCycles(topicId) };
  });
}
