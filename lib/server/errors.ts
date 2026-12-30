import "server-only";
import type { ErrorCode, Result } from "../contracts/result";

export class DomainError extends Error {
  constructor(public code: Exclude<ErrorCode, "unexpected">, message: string, public fields?: Record<string, string>) {
    super(message);
    this.name = "DomainError";
  }
}

export function resultOf<T>(operation: () => T): Result<T> {
  try {
    return { ok: true, data: operation() };
  } catch (error) {
    if (error instanceof DomainError) {
      return { ok: false, error: { code: error.code, message: error.message, ...(error.fields ? { fields: error.fields } : {}) } };
    }
    console.error("STUDY LAB operation failed", error);
    return { ok: false, error: { code: "unexpected", message: "The operation could not be completed. Please try again." } };
  }
}
