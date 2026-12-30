import "server-only";
import { randomUUID } from "node:crypto";
import { eq, max } from "drizzle-orm";
import { getDb } from "../db/connection";
import { phase, topic } from "../db/schema";
import { DomainError, resultOf } from "../errors";
import type { CreatedTopic } from "../../contracts/topic-create";

function parse(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new DomainError("validation", "Enter topic details.");
  const record = input as Record<string, unknown>;
  const fields: Record<string, string> = {};
  function value(key: string, required = false) {
    const raw = record[key];
    if (raw === undefined && !required) return "";
    if (typeof raw !== "string" || (required && !raw.trim())) {
      fields[key] = required ? "This field is required." : "Enter text.";
      return "";
    }
    return required ? raw.trim() : raw;
  }
  const title = value("title", true);
  const phaseId = value("phaseId").trim();
  const newPhaseTitle = value("newPhaseTitle").trim();
  if (!phaseId && !newPhaseTitle) fields.phaseId = "Choose a phase or enter a new phase title.";
  if (phaseId && newPhaseTitle) fields.phaseId = "Choose one phase option.";
  const content = {
    concept: value("concept"), mathematics: value("mathematics"), applications: value("applications"),
    pythonNotes: value("pythonNotes"), visualizationNotes: value("visualizationNotes"), limitations: value("limitations"),
  };
  const description = value("newPhaseDescription");
  if (Object.keys(fields).length) throw new DomainError("validation", "Check the topic details.", fields);
  return { title, phaseId, newPhaseTitle, description, content };
}

export function createLearnerTopic(input: unknown) {
  return resultOf<CreatedTopic>(() => {
    const parsed = parse(input);
    return getDb().transaction(tx => {
      let phaseId = parsed.phaseId;
      let phaseTitle: string;
      if (phaseId) {
        const existing = tx.select().from(phase).where(eq(phase.id, phaseId)).get();
        if (!existing) throw new DomainError("validation", "Choose an existing phase.", { phaseId: "Phase not found." });
        phaseTitle = existing.title;
      } else {
        phaseId = randomUUID();
        phaseTitle = parsed.newPhaseTitle;
        const position = (tx.select({ value: max(phase.position) }).from(phase).get()?.value ?? 0) + 1;
        tx.insert(phase).values({ id: phaseId, title: phaseTitle, position, description: parsed.description }).run();
      }
      const position = (tx.select({ value: max(topic.position) }).from(topic).where(eq(topic.phaseId, phaseId)).get()?.value ?? 0) + 1;
      const id = randomUUID();
      tx.insert(topic).values({ id, phaseId, title: parsed.title, position, ...parsed.content }).run();
      return { id, title: parsed.title, phaseId, phaseTitle };
    }, { behavior: "immediate" });
  });
}
