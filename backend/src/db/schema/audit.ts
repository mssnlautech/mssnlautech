import { index, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { pk, tstz } from "./_shared";

/**
 * Append-only: a trigger (see the audit_log migration) rejects UPDATE, DELETE and TRUNCATE.
 * No updatedAt for that reason. actor_member_id deliberately has no foreign key: a FK with
 * SET NULL would need to UPDATE audit rows when a member is deleted, and the log must
 * outlive the people in it. It is a plain uuid reference.
 */
export const auditLog = pgTable(
  "audit_log",
  {
    id: pk(),
    actorMemberId: uuid("actor_member_id"),
    /** e.g. "member.role_granted", "payment.refunded". */
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    /** HMAC of the client IP with a server secret, never the raw address. */
    ipHash: text("ip_hash"),
    /** Small structured context. No secrets, no free-text user content. */
    detail: jsonb("detail"),
    createdAt: tstz("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("audit_log_created_idx").on(t.createdAt.desc()),
    index("audit_log_actor_created_idx").on(t.actorMemberId, t.createdAt.desc()),
    index("audit_log_target_idx").on(t.targetType, t.targetId),
  ],
);
