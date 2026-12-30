import "server-only";

import {
  LEARNING_CYCLE_STATUSES,
  type ConfirmStageInput,
  type CreateCycleInput,
  type CycleRevisionInput,
  type ListCyclesInput,
  type SaveCycleInput,
  type SkipStageInput,
  type StageEditInput,
} from "../../contracts/cycles";
import { DomainError } from "../errors";
import { validateStageConfigurationInput } from "../domain/cycle-rules";

/**
 * Runtime validation for untrusted cycle inputs (Server Action arguments
 * are never trusted). Each parser returns a normalized, sanitized input
 * or throws `DomainError("validation", ...)` with per-field messages.
 * Parsers never mutate their argument.
 */

const MAX_PAGE_SIZE = 100;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validationError(
  message: string,
  fields: Record<string, string>,
): DomainError {
  return new DomainError("validation", message, fields);
}

function asRecord(value: unknown, label = "Input"): Record<string, unknown> {
  if (!isRecord(value)) {
    throw validationError(`${label} must be an object.`, {
      _input: `${label} must be an object.`,
    });
  }
  return value;
}

function requireString(
  record: Record<string, unknown>,
  key: string,
  fields: Record<string, string>,
  options: { trim?: boolean } = {},
): string | undefined {
  const value = record[key];
  if (value === undefined) {
    fields[key] = "This field is required.";
    return undefined;
  }
  if (typeof value !== "string") {
    fields[key] = "Must be a string.";
    return undefined;
  }
  const normalized = options.trim === false ? value : value.trim();
  if (normalized.trim() === "") {
    fields[key] = "Must not be blank.";
    return undefined;
  }
  return normalized;
}

function optionalString(
  record: Record<string, unknown>,
  key: string,
  fields: Record<string, string>,
  options: { trim?: boolean } = {},
): string | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    fields[key] = "Must be a string.";
    return undefined;
  }
  return options.trim === false ? value : value.trim();
}

function optionalStringArray(
  record: Record<string, unknown>,
  key: string,
  fields: Record<string, string>,
): string[] | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    fields[key] = "Must be an array of strings.";
    return undefined;
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string" || entry.trim() === "") {
      fields[key] = "Every entry must be a nonblank string.";
      return undefined;
    }
    const trimmed = entry.trim();
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

function requireRevision(
  record: Record<string, unknown>,
  fields: Record<string, string>,
): number | undefined {
  const value = record.expectedRevision;
  if (value === undefined) {
    fields.expectedRevision = "This field is required.";
    return undefined;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    fields.expectedRevision = "Must be a positive integer.";
    return undefined;
  }
  return value;
}

/** Validate a bare cycle ID (used by reads). */
export function parseCycleId(value: unknown): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw validationError("A cycle ID is required.", {
      cycleId: "Must be a nonblank string.",
    });
  }
  return value.trim();
}

function throwIfFields(fields: Record<string, string>): void {
  if (Object.keys(fields).length > 0) {
    throw validationError("Cycle input is invalid.", fields);
  }
}

/** Additional topic IDs, accepting `additionalTopicIds` as an alias. */
function topicIdsOf(record: Record<string, unknown>): unknown {
  return record.topicIds !== undefined
    ? record.topicIds
    : record.additionalTopicIds;
}

export function parseCreateCycleInput(value: unknown): CreateCycleInput {
  const record = asRecord(value, "Cycle input");
  const fields: Record<string, string> = {};

  const title = requireString(record, "title", fields);
  const problem = optionalString(record, "problem", fields, {
    trim: false,
  });
  const primaryTopicId = requireString(record, "primaryTopicId", fields);
  const topicsRecord =
    topicIdsOf(record) === record.topicIds
      ? record
      : { topicIds: topicIdsOf(record) };
  const topicIds = optionalStringArray(topicsRecord, "topicIds", fields);
  const requiredStageKeys = optionalStringArray(
    record,
    "requiredStageKeys",
    fields,
  );
  const optionalStageKeys = optionalStringArray(
    record,
    "optionalStageKeys",
    fields,
  );
  throwIfFields(fields);

  const stageFields = validateStageConfigurationInput({
    requiredStageKeys: requiredStageKeys ?? [],
    optionalStageKeys: optionalStageKeys ?? [],
  });
  throwIfFields(stageFields);

  const additionalTopics = (topicIds ?? []).filter(
    (topicId) => topicId !== primaryTopicId,
  );

  return {
    title: title as string,
    ...(problem !== undefined ? { problem } : {}),
    primaryTopicId: primaryTopicId as string,
    topicIds: additionalTopics,
    ...(requiredStageKeys !== undefined ? { requiredStageKeys } : {}),
    ...(optionalStageKeys !== undefined ? { optionalStageKeys } : {}),
  };
}

function parseStageEdit(
  value: unknown,
  index: number,
  fields: Record<string, string>,
): StageEditInput | undefined {
  const label = `stages.${index}`;
  if (!isRecord(value)) {
    fields[label] = "Must be an object.";
    return undefined;
  }
  const editFields: Record<string, string> = {};
  const stageKey = requireString(value, "stageKey", editFields);
  const notes = optionalString(value, "notes", editFields, { trim: false });

  let isRequired: boolean | undefined;
  if (value.isRequired !== undefined) {
    if (typeof value.isRequired !== "boolean") {
      editFields.isRequired = "Must be a boolean.";
    } else {
      isRequired = value.isRequired;
    }
  }

  let status: StageEditInput["status"];
  if (value.status !== undefined) {
    if (value.status === "pending" || value.status === "in_progress") {
      status = value.status;
    } else if (value.status === "completed" || value.status === "skipped") {
      editFields.status =
        "Use confirm/skip operations for completed or skipped stages.";
    } else {
      editFields.status = "Must be pending or in_progress.";
    }
  }

  if (
    notes === undefined &&
    isRequired === undefined &&
    status === undefined
  ) {
    editFields[label] = "At least one of notes, isRequired or status is required.";
  }
  if (Object.keys(editFields).length > 0) {
    fields[label] = Object.values(editFields).join(" ");
    // Keep the most specific field visible for form UIs.
    if (editFields.stageKey) fields.stageKey = editFields.stageKey;
    return undefined;
  }

  return {
    stageKey: stageKey as string,
    ...(notes !== undefined ? { notes } : {}),
    ...(isRequired !== undefined ? { isRequired } : {}),
    ...(status !== undefined ? { status } : {}),
  };
}

export function parseSaveCycleInput(value: unknown): SaveCycleInput {
  const record = asRecord(value, "Save input");
  const fields: Record<string, string> = {};

  const cycleId = requireString(record, "cycleId", fields);
  const expectedRevision = requireRevision(record, fields);
  const title = optionalString(record, "title", fields);
  if (title !== undefined && title === "") {
    fields.title = "Must not be blank.";
  }
  const problem = optionalString(record, "problem", fields, {
    trim: false,
  });
  const primaryTopicId = optionalString(record, "primaryTopicId", fields);
  const topicsRecord =
    topicIdsOf(record) === record.topicIds
      ? record
      : { topicIds: topicIdsOf(record) };
  const topicIds = optionalStringArray(topicsRecord, "topicIds", fields);

  let stages: StageEditInput[] | undefined;
  if (record.stages !== undefined) {
    if (!Array.isArray(record.stages)) {
      fields.stages = "Must be an array.";
    } else {
      const parsed: StageEditInput[] = [];
      const seen = new Set<string>();
      record.stages.forEach((entry, index) => {
        const edit = parseStageEdit(entry, index, fields);
        if (!edit) return;
        if (seen.has(edit.stageKey)) {
          fields.stages = `Duplicate stage edit for "${edit.stageKey}".`;
          return;
        }
        seen.add(edit.stageKey);
        parsed.push(edit);
      });
      stages = parsed;
    }
  }
  throwIfFields(fields);

  const hasChange =
    title !== undefined ||
    problem !== undefined ||
    primaryTopicId !== undefined ||
    topicIds !== undefined ||
    (stages !== undefined && stages.length > 0);
  if (!hasChange) {
    throw validationError("Save input is invalid.", {
      _input: "At least one change is required.",
    });
  }
  if (primaryTopicId !== undefined && primaryTopicId === "") {
    throw validationError("Save input is invalid.", {
      primaryTopicId: "Must not be blank.",
    });
  }

  return {
    cycleId: cycleId as string,
    expectedRevision: expectedRevision as number,
    ...(title !== undefined ? { title } : {}),
    ...(problem !== undefined ? { problem } : {}),
    ...(primaryTopicId !== undefined ? { primaryTopicId } : {}),
    ...(topicIds !== undefined ? { topicIds } : {}),
    ...(stages !== undefined ? { stages } : {}),
  };
}

export function parseConfirmStageInput(value: unknown): ConfirmStageInput {
  const record = asRecord(value, "Confirmation input");
  const fields: Record<string, string> = {};

  const cycleId = requireString(record, "cycleId", fields);
  const stageKey = requireString(record, "stageKey", fields);
  const expectedRevision = requireRevision(record, fields);
  const notes = optionalString(record, "notes", fields, { trim: false });

  const confirmed =
    record.confirmed !== undefined
      ? record.confirmed
      : record.checklistConfirmed;
  if (confirmed !== true) {
    fields.confirmed = "Explicit learner confirmation is required.";
  }
  throwIfFields(fields);

  return {
    cycleId: cycleId as string,
    stageKey: stageKey as string,
    expectedRevision: expectedRevision as number,
    confirmed: true,
    ...(notes !== undefined ? { notes } : {}),
  };
}

export function parseSkipStageInput(value: unknown): SkipStageInput {
  const record = asRecord(value, "Skip input");
  const fields: Record<string, string> = {};

  const cycleId = requireString(record, "cycleId", fields);
  const stageKey = requireString(record, "stageKey", fields);
  const expectedRevision = requireRevision(record, fields);
  const reason = requireString(record, "reason", fields);
  throwIfFields(fields);

  return {
    cycleId: cycleId as string,
    stageKey: stageKey as string,
    expectedRevision: expectedRevision as number,
    reason: reason as string,
  };
}

export function parseCycleRevisionInput(value: unknown): CycleRevisionInput {
  const record = asRecord(value, "Cycle input");
  const fields: Record<string, string> = {};
  const cycleId = requireString(record, "cycleId", fields);
  const expectedRevision = requireRevision(record, fields);
  throwIfFields(fields);
  return {
    cycleId: cycleId as string,
    expectedRevision: expectedRevision as number,
  };
}

export function parseListCyclesInput(
  value: unknown = {},
): Required<Pick<ListCyclesInput, "page" | "pageSize">> &
  Omit<ListCyclesInput, "page" | "pageSize"> {
  const record =
    value === undefined || value === null ? {} : asRecord(value, "List input");
  const fields: Record<string, string> = {};

  let statuses: ListCyclesInput["status"];
  if (record.status !== undefined) {
    const candidates = Array.isArray(record.status)
      ? record.status
      : [record.status];
    const valid = new Set<string>(LEARNING_CYCLE_STATUSES);
    const normalized: string[] = [];
    for (const candidate of candidates) {
      if (typeof candidate !== "string" || !valid.has(candidate)) {
        fields.status = "Must be a valid cycle status.";
        break;
      }
      if (!normalized.includes(candidate)) normalized.push(candidate);
    }
    if (!fields.status && normalized.length > 0) {
      statuses = normalized as ListCyclesInput["status"];
    } else if (!fields.status) {
      fields.status = "Must include at least one status.";
    }
  }

  const topicId = optionalString(record, "topicId", fields);
  if (topicId !== undefined && topicId === "") {
    fields.topicId = "Must not be blank.";
  }

  let page = 1;
  if (record.page !== undefined) {
    if (
      typeof record.page !== "number" ||
      !Number.isInteger(record.page) ||
      record.page < 1
    ) {
      fields.page = "Must be a positive integer.";
    } else {
      page = record.page;
    }
  }

  let pageSize = 20;
  const rawPageSize =
    record.pageSize !== undefined ? record.pageSize : record.limit;
  if (rawPageSize !== undefined) {
    if (
      typeof rawPageSize !== "number" ||
      !Number.isInteger(rawPageSize) ||
      rawPageSize < 1
    ) {
      fields.pageSize = "Must be a positive integer.";
    } else {
      pageSize = Math.min(rawPageSize, MAX_PAGE_SIZE);
    }
  }
  throwIfFields(fields);

  return {
    ...(statuses !== undefined ? { status: statuses } : {}),
    ...(topicId !== undefined ? { topicId } : {}),
    page,
    pageSize,
  };
}
