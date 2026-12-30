import "server-only";

import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { appSettings, phase, topic, type NewPhase, type NewTopic } from "./schema";

/** Reference content must be supplied from an approved source. */
export interface ReferenceContent {
  phases: NewPhase[];
  topics: NewTopic[];
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isIanaTimezone(value: string): boolean {
  if (!value || /^[+-]/.test(value)) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

export function localTimezone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isIanaTimezone(zone) ? zone : "UTC";
  } catch {
    return "UTC";
  }
}

/** Initialize settings and insert approved reference rows without replacing existing rows. */
export function seedDatabase(
  db: BetterSQLite3Database,
  content?: ReferenceContent,
  timezone = localTimezone(),
): void {
  if (!isIanaTimezone(timezone)) throw new Error("Invalid IANA timezone.");
  if (content) {
    const validText = (value: unknown) => typeof value === "string" && value.trim().length > 0;
    if (!Array.isArray(content.phases) || !Array.isArray(content.topics) ||
      content.phases.some((p) => !uuid.test(p.id) || !validText(p.title) || !validText(p.description)) ||
      content.topics.some((t) => !uuid.test(t.id) || !validText(t.title) ||
        !Number.isInteger(t.position) || t.position < 1 ||
        ![t.concept, t.mathematics, t.applications, t.pythonNotes, t.visualizationNotes, t.limitations].every(validText) ||
        (t.contentVersion !== undefined && (!Number.isInteger(t.contentVersion) || t.contentVersion < 1))) ||
      new Set(content.topics.map((t) => t.id)).size !== content.topics.length ||
      new Set(content.topics.map((t) => `${t.phaseId}:${t.position}`)).size !== content.topics.length) {
      throw new Error("Invalid approved reference content.");
    }
    const positions = new Set(content.phases.map((row) => row.position));
    if (content.phases.length !== 7 || positions.size !== 7 ||
      !Array.from({ length: 7 }, (_, i) => i + 1).every((p) => positions.has(p))) {
      throw new Error("Approved reference content must contain seven ordered phases.");
    }
    const ids = new Set(content.phases.map((row) => row.id));
    if (ids.size !== 7 || content.topics.some((row) => !ids.has(row.phaseId)) ||
      content.phases.some((row) => !content.topics.some((t) => t.phaseId === row.id))) {
      throw new Error("Each phase must have topics linked to a valid phase.");
    }
  }
  db.transaction((tx) => {
    tx.insert(appSettings).values({ id: 1, timezone }).onConflictDoNothing({ target: appSettings.id }).run();
    if (content) {
      for (const row of content.phases) {
        tx.insert(phase).values(row).onConflictDoNothing({ target: phase.id }).run();
      }
      for (const row of content.topics) {
        tx.insert(topic).values(row).onConflictDoNothing({ target: topic.id }).run();
      }
    }
  });
}
