import type {
  CycleProgress,
  CycleStageStatus,
} from "../../contracts/cycles";

/**
 * Pure progress calculation (docs/database-design.md §6): progress is
 * completed required stages divided by required stages, using the
 * `isRequired` flag stored on each cycle's own stage rows. Optional
 * completions and skips are reported separately and never inflate
 * required progress. A cycle can reach 100% required progress while an
 * optional stage still awaits a disposition before completion.
 */
export interface StageProgressInput {
  isRequired: boolean | number;
  status: CycleStageStatus | string;
}

function isRequired(stage: StageProgressInput): boolean {
  return stage.isRequired === true || stage.isRequired === 1;
}

export function calculateProgress(
  stages: readonly StageProgressInput[],
): CycleProgress {
  let requiredTotal = 0;
  let requiredCompleted = 0;
  let optionalTotal = 0;
  let optionalCompleted = 0;
  let optionalSkipped = 0;

  for (const stage of stages) {
    if (isRequired(stage)) {
      requiredTotal += 1;
      if (stage.status === "completed") requiredCompleted += 1;
    } else {
      optionalTotal += 1;
      if (stage.status === "completed") optionalCompleted += 1;
      else if (stage.status === "skipped") optionalSkipped += 1;
    }
  }

  return {
    requiredTotal,
    requiredCompleted,
    requiredProgress:
      requiredTotal === 0 ? 0 : requiredCompleted / requiredTotal,
    optionalTotal,
    optionalCompleted,
    optionalSkipped,
  };
}
