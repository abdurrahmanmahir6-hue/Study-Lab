import "server-only";
import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "../db/connection";
import { phase, topic, cycleTopic, learningCycle, cycleStage } from "../db/schema";

export function readContent() {
  const db = getDb();
  const phases = db.select().from(phase).orderBy(asc(phase.position), asc(phase.id)).all();
  const topics = db.select().from(topic).orderBy(asc(topic.phaseId), asc(topic.position), asc(topic.id)).all();
  const activity = db.select({
    topicId: cycleTopic.topicId, cycleStatus: learningCycle.status,
    stageKey: cycleStage.stageKey, stageStatus: cycleStage.status, notes: cycleStage.notes,
  }).from(cycleTopic)
    .innerJoin(learningCycle, eq(cycleTopic.cycleId, learningCycle.id))
    .leftJoin(cycleStage, eq(cycleStage.cycleId, learningCycle.id)).all();
  return { phases, topics, activity };
}

export function readTopicCycles(topicId: string) {
  return getDb().select({
    id: learningCycle.id, title: learningCycle.title, status: learningCycle.status,
    updatedAt: learningCycle.updatedAt,
  }).from(cycleTopic).innerJoin(learningCycle, eq(cycleTopic.cycleId, learningCycle.id))
    .where(eq(cycleTopic.topicId, topicId))
    .orderBy(desc(learningCycle.updatedAt), desc(learningCycle.id)).all();
}
