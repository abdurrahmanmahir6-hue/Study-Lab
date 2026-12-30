export type TopicStatus = "Practicing" | "Learning" | "Not Started";
export interface RoadmapTopic {
  id: string;
  phaseId: string;
  title: string;
  position: number;
  concept: string;
  mathematics: string;
  applications: string;
  pythonNotes: string;
  visualizationNotes: string;
  limitations: string;
  contentVersion: number;
  status: TopicStatus;
  mastery: "Not yet assessed";
}
export interface RoadmapPhase {
  id: string;
  title: string;
  position: number;
  description: string;
  topics: RoadmapTopic[];
}
export interface TopicDetail extends RoadmapTopic {
  cycles: { id: string; title: string; status: string; updatedAt: string }[];
}
