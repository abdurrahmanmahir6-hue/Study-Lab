import "server-only";
import { and, count, countDistinct, desc, eq, gte, lt, ne, or, sql } from "drizzle-orm";
import { getDb } from "../db/connection";
import { cycleStage, cycleTopic, learningCycle } from "../db/schema";

export function readDashboardCounts(startUtc: string, endUtc: string) {
  const db = getDb();
  const total = db.select({ value: count() }).from(learningCycle).where(ne(learningCycle.status, "archived")).get()?.value ?? 0;
  const completed = db.select({ value: count() }).from(learningCycle).where(eq(learningCycle.status, "completed")).get()?.value ?? 0;
  const periodCompleted = db.select({ value: count() }).from(learningCycle)
    .where(and(eq(learningCycle.status, "completed"), gte(learningCycle.completedAt, startUtc), lt(learningCycle.completedAt, endUtc))).get()?.value ?? 0;
  const current = db.select({ id: learningCycle.id, title: learningCycle.title, updatedAt: learningCycle.updatedAt })
    .from(learningCycle).where(eq(learningCycle.status, "in_progress"))
    .orderBy(desc(learningCycle.updatedAt), desc(learningCycle.id)).get();
  const practiced = db.select({ value: countDistinct(cycleTopic.topicId) }).from(cycleTopic)
    .innerJoin(learningCycle, eq(cycleTopic.cycleId, learningCycle.id))
    .where(and(ne(learningCycle.status, "archived"), or(
      eq(learningCycle.status, "completed"),
      sql`exists (select 1 from ${cycleStage} where ${cycleStage.cycleId} = ${learningCycle.id} and (${cycleStage.status} in ('in_progress', 'completed') or trim(${cycleStage.notes}) <> ''))`
    ))).get()?.value ?? 0;
  return { total, completed, periodCompleted, current: current ?? null, practiced };
}
