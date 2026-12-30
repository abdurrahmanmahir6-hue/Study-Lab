import "server-only";
import type { Settings } from "../../contracts/settings";
import { readSettings, writeTimezone } from "../repositories/settings-repository";
import { DomainError, resultOf } from "../errors";
import { validateTimezone } from "../validation/settings-input";

export function getSettings() {
  return resultOf<Settings>(() => {
    const settings = readSettings();
    if (!settings) throw new DomainError("not_found", "Initialize the database before using settings.");
    return { timezone: settings.timezone };
  });
}

export function updateTimezone(input: unknown) {
  return resultOf<Settings>(() => {
    const timezone = validateTimezone(input);
    writeTimezone(timezone);
    return { timezone };
  });
}
