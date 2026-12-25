import { createHmac } from "node:crypto";
import { eq, lt, sql } from "drizzle-orm";
import type { Database } from "../db";
import { rateLimits } from "../db/schema";

// Postgres-backed limiter with progressive backoff. State lives in the rate_limits table so it
// survives restarts and is shared by every instance. Keys are HMACs, so no raw IP or email is
// stored. Blocks are always temporary: they grow with repeated abuse but are capped, and a
// block expires on its own, so an attacker cannot lock a victim out for good.

export type Policy = {
  /** Requests allowed per window before blocking. */
  limit: number;
  windowSec: number;
  /** First block lasts this long, then doubles with each further strike. */
  blockBaseSec: number;
  blockMaxSec: number;
};

export type Decision = { allowed: true } | { allowed: false; retryAfterSec: number };

export type BucketState = {
  count: number;
  windowStartedAt: Date;
  strikes: number;
  blockedUntil: Date | null;
};

/** Pure state transition, kept separate from the database so it is easy to test. */
export function step(row: BucketState | null, now: Date, p: Policy): { next: BucketState; decision: Decision } {
  if (row?.blockedUntil && row.blockedUntil > now) {
    // Still blocked: change nothing, so hammering a blocked key does not extend the block.
    return { next: row, decision: { allowed: false, retryAfterSec: Math.ceil((row.blockedUntil.getTime() - now.getTime()) / 1000) } };
  }

  const blockExpired = !!row?.blockedUntil;
  const windowOver = !row || blockExpired || now.getTime() - row.windowStartedAt.getTime() >= p.windowSec * 1000;

  let count: number;
  let windowStartedAt: Date;
  let strikes: number;
  if (windowOver) {
    count = 1;
    windowStartedAt = now;
    // Strikes persist across a block. They decay by one for each clean window afterwards.
    strikes = !row ? 0 : blockExpired || row.count > p.limit ? row.strikes : Math.max(0, row.strikes - 1);
  } else {
    count = row.count + 1;
    windowStartedAt = row.windowStartedAt;
    strikes = row.strikes;
  }

  if (count > p.limit) {
    strikes += 1;
    const waitSec = Math.min(p.blockBaseSec * 2 ** (strikes - 1), p.blockMaxSec);
    return {
      next: { count, windowStartedAt, strikes, blockedUntil: new Date(now.getTime() + waitSec * 1000) },
      decision: { allowed: false, retryAfterSec: waitSec },
    };
  }
  return { next: { count, windowStartedAt, strikes, blockedUntil: null }, decision: { allowed: true } };
}

/** HMAC of "bucket:subject". `subject` is an IP or a normalised email. */
export function limiterKey(secret: string, bucket: string, subject: string) {
  return createHmac("sha256", secret).update(`rl:${bucket}:${subject}`).digest("hex");
}

export type Bucket = { key: string; policy: Policy };

/**
 * Counts one request against every bucket in a single transaction and says whether it may
 * proceed. If any bucket is blocked the request is refused with the longest wait.
 * Buckets are locked in key order (transaction-scoped advisory locks) so concurrent requests
 * can neither double count nor deadlock.
 */
export async function consume(db: Database, buckets: Bucket[], now = new Date()): Promise<Decision> {
  const ordered = [...buckets].sort((a, b) => a.key.localeCompare(b.key));
  return db.transaction(async (tx) => {
    let blockedFor = 0;
    for (const { key, policy } of ordered) {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
      const [row] = await tx.select().from(rateLimits).where(eq(rateLimits.key, key));
      const current: BucketState | null = row
        ? { count: row.count, windowStartedAt: row.windowStartedAt, strikes: row.strikes, blockedUntil: row.blockedUntil }
        : null;
      const { next, decision } = step(current, now, policy);
      if (next !== current) {
        await tx
          .insert(rateLimits)
          .values({ key, ...next, updatedAt: now })
          .onConflictDoUpdate({ target: rateLimits.key, set: { ...next, updatedAt: now } });
      }
      if (!decision.allowed) blockedFor = Math.max(blockedFor, decision.retryAfterSec);
    }
    return blockedFor > 0 ? { allowed: false, retryAfterSec: blockedFor } : { allowed: true };
  });
}

/** Forget a bucket, e.g. after a successful sign-in so earlier typos do not count against the user. */
export async function resetBucket(db: Database, key: string) {
  await db.delete(rateLimits).where(eq(rateLimits.key, key));
}

/** Housekeeping: drop buckets nobody has touched for two days. */
export async function purgeStaleBuckets(db: Database, now = new Date()) {
  await db.delete(rateLimits).where(lt(rateLimits.updatedAt, new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000)));
}

// Policies. IP limits are generous because many students share campus Wi-Fi addresses.
const HOUR = 3600;
export const policies = {
  registerIp: { limit: 30, windowSec: HOUR, blockBaseSec: 60, blockMaxSec: HOUR },
  registerEmail: { limit: 5, windowSec: HOUR, blockBaseSec: 300, blockMaxSec: HOUR },
  firstAdminSetupIp: { limit: 5, windowSec: HOUR, blockBaseSec: 300, blockMaxSec: HOUR },
  signInIp: { limit: 60, windowSec: 15 * 60, blockBaseSec: 30, blockMaxSec: 15 * 60 },
  // Per account and address: this is the one that slows password guessing against one account.
  signInEmailIp: { limit: 8, windowSec: 15 * 60, blockBaseSec: 30, blockMaxSec: 15 * 60 },
  // Per account from anywhere: high ceiling against distributed guessing, short cap so it
  // cannot be used to keep the real owner out for long.
  signInEmail: { limit: 100, windowSec: HOUR, blockBaseSec: 60, blockMaxSec: 15 * 60 },
  resetRequestIp: { limit: 20, windowSec: HOUR, blockBaseSec: 60, blockMaxSec: HOUR },
  resetRequestEmail: { limit: 3, windowSec: HOUR, blockBaseSec: 300, blockMaxSec: HOUR },
  resendIp: { limit: 20, windowSec: HOUR, blockBaseSec: 60, blockMaxSec: HOUR },
  resendEmail: { limit: 3, windowSec: HOUR, blockBaseSec: 300, blockMaxSec: HOUR },
  tokenIp: { limit: 30, windowSec: HOUR, blockBaseSec: 60, blockMaxSec: HOUR },
  changePasswordUser: { limit: 10, windowSec: HOUR, blockBaseSec: 60, blockMaxSec: HOUR },
  // Newsletter. Each accepted signup emails the address, so the per-email buckets are what stop
  // the form being used to flood a stranger's inbox. A tripped email bucket blocks for the rest
  // of its window, so the hourly one really is one send per hour, and the daily one caps a
  // determined sender who waits out each hour.
  newsletterIpBurst: { limit: 3, windowSec: 60, blockBaseSec: 60, blockMaxSec: 10 * 60 },
  newsletterIp: { limit: 20, windowSec: HOUR, blockBaseSec: 5 * 60, blockMaxSec: HOUR },
  newsletterEmail: { limit: 1, windowSec: HOUR, blockBaseSec: HOUR, blockMaxSec: HOUR },
  newsletterEmailDay: { limit: 3, windowSec: 24 * HOUR, blockBaseSec: 24 * HOUR, blockMaxSec: 24 * HOUR },
  // Golden Ink entries. Per address only: one entry per email and matric number is enforced by the table.
  goldenInkIp: { limit: 15, windowSec: HOUR, blockBaseSec: 60, blockMaxSec: HOUR },
  // Dawrah public check-in, certificate lookup, and verification.
  dawrahCheckInIp: { limit: 40, windowSec: HOUR, blockBaseSec: 60, blockMaxSec: HOUR },
  dawrahCheckInEmail: { limit: 10, windowSec: HOUR, blockBaseSec: 60, blockMaxSec: HOUR },
  dawrahLookupIp: { limit: 30, windowSec: HOUR, blockBaseSec: 60, blockMaxSec: HOUR },
  dawrahVerifyIp: { limit: 60, windowSec: HOUR, blockBaseSec: 60, blockMaxSec: HOUR },
  // The exam: many students may share one address (campus Wi-Fi, mobile carrier NAT), so the
  // address limits are wide; saves and submits are counted per attempt (they need its token).
  dawrahExamStartIp: { limit: 300, windowSec: HOUR, blockBaseSec: 60, blockMaxSec: HOUR },
  dawrahExamStartEmail: { limit: 20, windowSec: HOUR, blockBaseSec: 60, blockMaxSec: HOUR },
  dawrahExamSaveAttempt: { limit: 1200, windowSec: HOUR, blockBaseSec: 30, blockMaxSec: HOUR },
  dawrahExamSubmitAttempt: { limit: 30, windowSec: HOUR, blockBaseSec: 60, blockMaxSec: HOUR },
  dawrahExamResultIp: { limit: 300, windowSec: HOUR, blockBaseSec: 60, blockMaxSec: HOUR },
  // Materials library, per member. Uploads are reviewed by hand, so a burst would bury the queue;
  // downloads count separately (the unverified limit is in the table, not here).
  libraryUploadMember: { limit: 20, windowSec: 24 * HOUR, blockBaseSec: HOUR, blockMaxSec: 24 * HOUR },
  libraryDownloadMember: { limit: 120, windowSec: HOUR, blockBaseSec: 60, blockMaxSec: HOUR },
} satisfies Record<string, Policy>;
