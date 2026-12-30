import type { TopicStatus } from "../../contracts/roadmap";

export interface TopicActivity {
  cycleStatus: string;
  stageKey: string | null;
  stageStatus: string | null;
  notes: string | null;
}

export function deriveTopicStatus(activity: TopicActivity[]): TopicStatus {
  if (activity.some(a => a.cycleStatus === "completed" ||
    (a.stageKey === "analysis" && a.stageStatus === "completed"))) return "Practicing";
  if (activity.some(a => a.stageStatus === "in_progress" || a.stageStatus === "completed" ||
    Boolean(a.notes?.trim()))) return "Learning";
  return "Not Started";
}
