import { closeDatabase, getDb } from "../lib/server/db/connection";
import { runMigrations } from "../lib/server/db/migrate";
import { seedDatabase } from "../lib/server/db/seed";
import type { ReferenceContent } from "../lib/server/db/seed";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

try {
  const db = getDb();
  runMigrations({ db });
  const source = path.resolve("content/statistics/approved.json");
  const content = existsSync(source)
    ? JSON.parse(readFileSync(source, "utf8")) as ReferenceContent
    : undefined;
  seedDatabase(db, content);
  console.log("Database migrations and settings initialization completed.");
  if (!content) console.warn("Roadmap content was not seeded. An approved seven-phase topic dataset is required.");
} catch (error) {
  console.error("Database setup failed:", error);
  process.exitCode = 1;
} finally {
  closeDatabase();
}
