import { index, integer, pgTable, text } from "drizzle-orm/pg-core";
import { timestamps, tstz } from "./_shared";

/**
 * Counters for the auth rate limiter, in Postgres so they survive restarts and are shared by
 * every instance. The key is an HMAC of "bucket:ip" or "bucket:email" (see auth/rate-limit.ts),
 * so neither raw IPs nor email addresses are stored. The key is the primary key instead of a
 * uuid because it is the lookup.
 */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull().default(0),
    windowStartedAt: tstz("window_started_at").notNull(),
    /** Consecutive windows that tripped the limit; drives the growing block time. */
    strikes: integer("strikes").notNull().default(0),
    blockedUntil: tstz("blocked_until"),
    ...timestamps,
  },
  (t) => [index("rate_limits_updated_at_idx").on(t.updatedAt)],
);
