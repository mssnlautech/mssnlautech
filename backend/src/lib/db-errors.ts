/**
 * The constraint a unique violation hit, "" if Postgres did not name it, or null for any other
 * error. Postgres reports unique violations as code 23505; Drizzle wraps the driver error in `cause`.
 */
export function uniqueViolation(err: unknown): string | null {
  for (let e: unknown = err, depth = 0; e && depth < 4; depth++) {
    const o = e as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (o.code === "23505") return typeof o.constraint === "string" ? o.constraint : "";
    e = o.cause;
  }
  return null;
}

/**
 * True when the query hit a table that doesn't exist (Postgres 42P01): code deployed before its
 * migration ran. Callers that can fail closed use it to keep working until the migration is applied.
 */
export function isUndefinedTable(err: unknown): boolean {
  for (let e: unknown = err, depth = 0; e && depth < 4; depth++) {
    const o = e as { code?: unknown; cause?: unknown };
    if (o.code === "42P01") return true;
    e = o.cause;
  }
  return false;
}
