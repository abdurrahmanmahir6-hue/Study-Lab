import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "../db/connection";
import { appSettings } from "../db/schema";

export function readSettings() {
  return getDb().select().from(appSettings).where(eq(appSettings.id, 1)).get();
}

export function writeTimezone(timezone: string) {
  return getDb().insert(appSettings).values({ id: 1, timezone })
    .onConflictDoUpdate({ target: appSettings.id, set: { timezone } }).run();
}
