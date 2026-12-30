import "server-only";

import Database from "better-sqlite3";
import {
  drizzle,
  type BetterSQLite3Database,
} from "drizzle-orm/better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";

import {
  DATA_DIR_ENV_VAR,
  DATABASE_FILENAME,
  getDataDirectory,
  getDatabasePath,
} from "./paths";

/**
 * Lazy, process-wide SQLite connection (Milestone 1, subtask 2; path
 * resolution extracted to `./paths` in Milestone 2A so standalone scripts
 * can share it without importing this `server-only` module).
 *
 * Nothing is created on import: the data directory and database file are
 * only created on the first call to {@link getDb}. Callers that query from
 * Server Components must still opt into request-time rendering
 * (`connection()` / Suspense) because Cache Components is enabled — see
 * README.md. The Drizzle schema lives in `./schema.ts`; versioned SQL
 * migrations are applied only through the explicit entry point in
 * `./migrate.ts` (never as a side effect of rendering a page).
 */

export { DATA_DIR_ENV_VAR, DATABASE_FILENAME, getDataDirectory, getDatabasePath };

export type AppDatabase = BetterSQLite3Database;

type SqliteClient = InstanceType<typeof Database>;

interface ConnectionCache {
  sqlite: SqliteClient;
  db: AppDatabase;
}

declare global {
  var __studyLabConnection: ConnectionCache | undefined;
}

function createConnection(): ConnectionCache {
  const databasePath = getDatabasePath();
  mkdirSync(path.dirname(databasePath), { recursive: true });

  const sqlite = new Database(databasePath);
  sqlite.pragma("foreign_keys = ON");
  if (sqlite.pragma("foreign_keys", { simple: true }) !== 1) {
    sqlite.close();
    throw new Error("Failed to enable SQLite foreign key enforcement.");
  }

  return { sqlite, db: drizzle(sqlite) };
}

/**
 * Return the shared Drizzle connection, opening SQLite on first use and
 * reusing it for the lifetime of the process (including across dev-mode
 * module reloads via a `globalThis` cache).
 */
export function getDb(): AppDatabase {
  if (!globalThis.__studyLabConnection) {
    globalThis.__studyLabConnection = createConnection();
  }
  return globalThis.__studyLabConnection.db;
}

/** Close the shared connection, if open. Primarily for scripts and tests. */
export function closeDatabase(): void {
  if (globalThis.__studyLabConnection) {
    globalThis.__studyLabConnection.sqlite.close();
    globalThis.__studyLabConnection = undefined;
  }
}
