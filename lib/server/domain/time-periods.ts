import type { DashboardPeriod } from "../../contracts/dashboard";

function dateInZone(date: Date, timezone: string): [number, number, number] {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const part = (name: string) => Number(parts.find(p => p.type === name)?.value);
  return [part("year"), part("month"), part("day")];
}

// Find the first instant belonging to the local calendar date. This also
// handles zones whose UTC offset changes at midnight.
function startOfLocalDay(day: Date, timezone: string): Date {
  const target = day.getTime();
  let low = target - 48 * 60 * 60 * 1000;
  let high = target + 48 * 60 * 60 * 1000;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const [y, m, d] = dateInZone(new Date(mid), timezone);
    if (Date.UTC(y, m - 1, d) < target) low = mid + 1;
    else high = mid;
  }
  return new Date(low);
}

export function periodBounds(kind: DashboardPeriod, timezone: string, now = new Date()) {
  const [year, month, day] = dateInZone(now, timezone);
  const start = new Date(Date.UTC(year, month - 1, day));
  if (kind === "week") start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
  else start.setUTCDate(1);
  const end = new Date(start);
  if (kind === "week") end.setUTCDate(end.getUTCDate() + 7);
  else end.setUTCMonth(end.getUTCMonth() + 1);
  return { startUtc: startOfLocalDay(start, timezone).toISOString(), endUtc: startOfLocalDay(end, timezone).toISOString() };
}
