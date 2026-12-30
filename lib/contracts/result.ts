export type ErrorCode = "validation" | "not_found" | "revision_conflict" | "invalid_transition" | "unexpected";
export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string; fields?: Record<string, string> } };
