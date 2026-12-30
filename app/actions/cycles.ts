"use server";

import { revalidatePath } from "next/cache";

import type { CycleResult } from "@/lib/contracts/cycles";
import {
  archiveCycle as archiveCycleRecord,
  completeCycle as completeCycleRecord,
  confirmStage as confirmStageRecord,
  createCycle as createCycleRecord,
  reopenCycle as reopenCycleRecord,
  saveCycle as saveCycleRecord,
  skipStage as skipStageRecord,
} from "@/lib/server/services/cycle-service";

/**
 * Thin Server Actions for cycle mutations. Inputs are treated as
 * untrusted: all parsing/validation and domain rules live in the cycle
 * service. On success the affected views are revalidated in the same
 * roundtrip (see the installed Next.js Server Actions guide); failures
 * return the shared result envelope untouched so the UI can preserve
 * the learner's unsaved edits.
 */

function revalidateCycleViews(): void {
  revalidatePath("/cycles", "layout");
  revalidatePath("/");
  revalidatePath("/roadmap", "layout");
}

function finish<T>(result: CycleResult<T>): CycleResult<T> {
  if (result.ok) revalidateCycleViews();
  return result;
}

export async function createCycle(input: unknown) {
  return finish(createCycleRecord(input));
}

export async function createCycleAction(input: unknown) {
  return createCycle(input);
}

export async function saveCycle(input: unknown) {
  return finish(saveCycleRecord(input));
}

export async function saveCycleAction(input: unknown) {
  return saveCycle(input);
}

export async function confirmStage(input: unknown) {
  return finish(confirmStageRecord(input));
}

export async function confirmStageAction(input: unknown) {
  return confirmStage(input);
}

export async function skipStage(input: unknown) {
  return finish(skipStageRecord(input));
}

export async function skipStageAction(input: unknown) {
  return skipStage(input);
}

export async function completeCycle(input: unknown) {
  return finish(completeCycleRecord(input));
}

export async function completeCycleAction(input: unknown) {
  return completeCycle(input);
}

export async function reopenCycle(input: unknown) {
  return finish(reopenCycleRecord(input));
}

export async function reopenCycleAction(input: unknown) {
  return reopenCycle(input);
}

export async function archiveCycle(input: unknown) {
  return finish(archiveCycleRecord(input));
}

export async function archiveCycleAction(input: unknown) {
  return archiveCycle(input);
}
