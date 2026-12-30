import { DomainError } from "../errors";
import { isIanaTimezone } from "../db/seed";

export function validateTimezone(value: unknown): string {
  if (typeof value !== "string" || !isIanaTimezone(value)) {
    throw new DomainError("validation", "Choose a valid IANA timezone.", { timezone: "Enter a valid IANA timezone." });
  }
  return value;
}
