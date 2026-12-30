import "server-only";
import type { Dashboard, DashboardPeriod } from "../../contracts/dashboard";
import { periodBounds } from "../domain/time-periods";
import { readDashboardCounts } from "../repositories/dashboard-repository";
import { readSettings } from "../repositories/settings-repository";
import { DomainError, resultOf } from "../errors";

export function getDashboard(period: DashboardPeriod = "week", now = new Date()) {
  return resultOf<Dashboard>(() => {
    if (period !== "week" && period !== "month") throw new DomainError("validation", "Choose week or month.");
    const settings = readSettings();
    if (!settings) throw new DomainError("not_found", "Initialize the database before using the dashboard.");
    const bounds = periodBounds(period, settings.timezone, now);
    const counts = readDashboardCounts(bounds.startUtc, bounds.endUtc);
    return {
      totalCycles: counts.total, completedCycles: counts.completed, topicsPracticed: counts.practiced,
      currentCycle: counts.current, period: { kind: period, ...bounds, completedCycles: counts.periodCompleted },
      projects: null, mastery: "Not yet assessed",
    };
  });
}
