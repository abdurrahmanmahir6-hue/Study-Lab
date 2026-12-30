import "server-only";
import path from "node:path";

/**
 * Shared SQLite path resolution for the server database modules.
 *
 * Database CLI scripts and tests load this module with the `react-server`
 * condition so they share the application's path rules.
 * Resolving a path never creates anything on disk.
 */

export const DATA_DIR_ENV_VAR = "STUDY_LAB_DATA_DIR";
export const DATABASE_FILENAME = "study-lab.sqlite3";

function isInsideDirectory(candidate: string, directory: string): boolean {
  const relative = path.relative(directory, candidate);
  return (
    relative === "" ||
    (!relative.startsWith(`..${path.sep}`) &&
      relative !== ".." &&
      !path.isAbsolute(relative))
  );
}

/**
 * Resolve the local data directory: `$STUDY_LAB_DATA_DIR` when set
 * (relative paths resolve from the process working directory, normally the
 * project root), otherwise `<cwd>/data`.
 */
export function getDataDirectory(): string {
  const configured = process.env[DATA_DIR_ENV_VAR]?.trim();
  const dataDirectory = configured
    ? path.resolve(process.cwd(), configured)
    : path.join(process.cwd(), "data");

  const publicDirectory = path.join(process.cwd(), "public");
  if (isInsideDirectory(dataDirectory, publicDirectory)) {
    throw new Error(
      `${DATA_DIR_ENV_VAR} must be outside the public directory; ` +
        `received "${dataDirectory}". SQLite learner data must never be ` +
        `served as a web asset.`,
    );
  }

  return dataDirectory;
}

export function getDatabasePath(): string {
  return path.join(getDataDirectory(), DATABASE_FILENAME);
}
