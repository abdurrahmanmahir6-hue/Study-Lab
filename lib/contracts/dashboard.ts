export type DashboardPeriod = "week" | "month";
export interface Dashboard {
  totalCycles: number;
  completedCycles: number;
  topicsPracticed: number;
  currentCycle: { id: string; title: string; updatedAt: string } | null;
  period: { kind: DashboardPeriod; startUtc: string; endUtc: string; completedCycles: number };
  projects: null;
  mastery: "Not yet assessed";
}
