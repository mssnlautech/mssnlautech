import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import type { Logger } from "pino";
import * as schema from "./schema";

/**
 * The shape the app codes against. Both the node-postgres client used in production and the
 * in-process PGlite client used in tests satisfy it, so no code depends on the driver.
 */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

/**
 * One pool per process, on the pooled Neon URL (pgbouncer does the real pooling, so the
 * app-side pool stays small). Neon closes idle connections and may be waking from
 * suspend, hence the generous connect timeout.
 */
export function createDb(connectionString: string, log: Logger) {
  const pool = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 15_000,
    idle_in_transaction_session_timeout: 15_000,
  });
  // An idle client erroring must not crash the process.
  pool.on("error", (err) => log.error({ errorName: err.name }, "postgres pool error"));
  const db: Database = drizzle({ client: pool, schema });
  return { pool, db };
}
