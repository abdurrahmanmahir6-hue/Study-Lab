import "server-only";
import Database from "better-sqlite3";
import {
  drizzle,
  type BetterSQLite3Database,
} from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { getDatabasePath } from "./paths";

/**
 * Explicit migration entry point (Milestone 2A).
 *
 * Migrations are applied only when this module is run as a script
 * (`npm run db:migrate`) or when a future setup step calls
 * {@link runMigrations} — never as a side effect of importing database
 * modules or rendering a page. Drizzle's migrator records applied
 * migrations in `__drizzle_migrations`, so re-running is a no-op for
 * already-applied migrations and preserves existing learner records.
 *
 * Standalone scripts and tests load this module with the `react-server`
 * condition, as configured in the npm scripts.
 *
 * Future setup composition: a setup entry point can
 * `import { runMigrations } from "./migrate"` (or the `@/` alias),
 * call `runMigrations()` for this step, then run the reference/settings
 * seed against the same database, e.g.
 * `runMigrations()` followed by `seedReferenceContent(db)`. Passing an
 * existing `db` (from `connection.ts#getDb`) reuses that connection and
 * leaves ownership/closing with the caller.
 */

/** Default folder holding the committed, versioned SQL migrations. */
export const MIGRATIONS_FOLDER = resolveMigrationsFolder();

export interface RunMigrationsOptions {
  /**
   * Database file to migrate. Defaults to the shared resolution in
   * `./paths` (`$STUDY_LAB_DATA_DIR/study-lab.sqlite3`, else
   * `<cwd>/data/study-lab.sqlite3`). Ignored when `db` is provided
   * unless the caller also wants it echoed in the result.
   */
  databasePath?: string;
  /** Migrations folder override; defaults to {@link MIGRATIONS_FOLDER}. */
  migrationsFolder?: string;
  /**
   * Existing Drizzle connection to migrate instead of opening a new one.
   * The caller keeps ownership and must close it. Foreign keys are
   * assumed already enabled on this connection (see `connection.ts`).
   */
  db?: BetterSQLite3Database;
}

export interface RunMigrationsResult {
  /** Database file migrated, or `null` for a caller-provided `db`. */
  databasePath: string | null;
  migrationsFolder: string;
}

function resolveMigrationsFolder(): string {
  // Normal case: this file at <project>/lib/server/db/migrate.ts.
  const fromThisFile = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
    "..",
    "..",
    "drizzle",
  );
  if (existsSync(path.join(fromThisFile, "meta", "_journal.json"))) {
    return fromThisFile;
  }
  // Fallback (e.g. bundled by Next.js, where this file's URL no longer
  // sits next to the project tree): the conventional project-root folder.
  const fromCwd = path.resolve(process.cwd(), "drizzle");
  if (existsSync(path.join(fromCwd, "meta", "_journal.json"))) {
    return fromCwd;
  }
  return fromThisFile;
}

/**
 * Apply every pending migration from the versioned SQL folder, in order.
 * Opens (and closes) its own short-lived connection unless `options.db`
 * is supplied. Safe to run repeatedly; applied migrations are skipped.
 */
export function runMigrations(
  options: RunMigrationsOptions = {},
): RunMigrationsResult {
  const migrationsFolder = options.migrationsFolder ?? MIGRATIONS_FOLDER;
  if (!existsSync(path.join(migrationsFolder, "meta", "_journal.json"))) {
    throw new Error(
      `Migrations folder not found or incomplete: "${migrationsFolder}". ` +
        `Expected committed Drizzle migrations (meta/_journal.json).`,
    );
  }

  if (options.db) {
    migrate(options.db, { migrationsFolder });
    return { databasePath: options.databasePath ?? null, migrationsFolder };
  }

  const databasePath = options.databasePath ?? getDatabasePath();
  if (databasePath !== ":memory:") {
    mkdirSync(path.dirname(path.resolve(databasePath)), {
      recursive: true,
    });
  }

  const sqlite = new Database(databasePath);
  try {
    // Foreign keys must be enabled on every connection; the migrator
    // and later runtime queries both rely on enforcement being on.
    sqlite.pragma("foreign_keys = ON");
    if (sqlite.pragma("foreign_keys", { simple: true }) !== 1) {
      throw new Error("Failed to enable SQLite foreign key enforcement.");
    }
    migrate(drizzle(sqlite), { migrationsFolder });
  } finally {
    sqlite.close();
  }

  return { databasePath, migrationsFolder };
}

function isDirectExecution(): boolean {
  const entryPoint = process.argv[1];
  if (!entryPoint) {
    return false;
  }
  try {
    return import.meta.url === pathToFileURL(path.resolve(entryPoint)).href;
  } catch {
    return false;
  }
}

// CLI mode: `npm run db:migrate` (tsx lib/server/db/migrate.ts).
// Importing this module from setup/tests/other code has no side effects.
if (isDirectExecution()) {
  try {
    const result = runMigrations();
    console.log(
      `Migrations applied successfully.\n` +
        `  Database: ${result.databasePath}\n` +
        `  Migrations: ${result.migrationsFolder}`,
    );
  } catch (error) {
    console.error("Failed to apply migrations:", error);
    process.exit(1);
  }
}
