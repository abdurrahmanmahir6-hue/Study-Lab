import { defineConfig } from "drizzle-kit";

import { getDatabasePath } from "./lib/server/db/paths";

/**
 * Drizzle Kit configuration.
 *
 * `generate` reads `./lib/server/db/schema.ts` and writes versioned SQL
 * into `./drizzle/`; it never touches a database. The credentials URL
 * below is only used by Kit's direct `migrate`/`push` commands — the
 * supported migration path for this app is the explicit entry point in
 * `lib/server/db/migrate.ts` (`npm run db:migrate`), which resolves the
 * database through the same `./lib/server/db/paths` helper used here.
 * The database npm scripts run Kit with the `react-server` condition
 * to load the server-only path helper and schema.
 */
export default defineConfig({
  dialect: "sqlite",
  schema: "./lib/server/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: getDatabasePath(),
  },
});
