import { asc, count, desc, eq, ne, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { AuditAction, writeAudit } from "../auth/audit";
import { emergencyDecidedEmail } from "../auth/emails";
import { requireRole, requireVerifiedMember } from "../auth/guards";
import { portalUrl } from "../auth/links";
import type { Background, Mailer } from "../auth/mailer";
import type { Database } from "../db";
import { emergencyRequests, members, user } from "../db/schema";
import { emergencyDecisionSchema, emergencyRequestSchema } from "../domain/emergency";
import { uniqueViolation } from "../lib/db-errors";
import { AppError, parseInput } from "../lib/errors";

// Emergency assistance (admin brief §7.2). Sensitive: only the member and Welfare see a request.
// The audit log records the request id and the decision, never the member's circumstances, and
// the email on a decision says only that there is one.

/** Who reviews emergency requests. */
export const EMERGENCY_ROLES = ["welfare", "super_admin"] as const;

type Row = typeof emergencyRequests.$inferSelect;

const toNaira = (kobo: number | null) => (kobo === null ? null : kobo / 100);
const toKobo = (naira: number | null) => (naira === null ? null : naira * 100);

/** What the member sees: their request and, once decided, Welfare's note. */
const toMemberView = (r: Row) => ({
  reference: r.reference,
  submittedAt: r.createdAt.toISOString(),
  type: r.type,
  details: r.details,
  amountRequestedNaira: toNaira(r.amountRequestedKobo),
  status: r.status,
  ...(r.status !== "pending" && r.decisionNote && r.decidedAt
    ? { decision: { note: r.decisionNote, amountApprovedNaira: toNaira(r.amountApprovedKobo), decidedAt: r.decidedAt.toISOString() } }
    : {}),
});

const decider = alias(members, "decider");

const staffColumns = {
  request: emergencyRequests,
  member: { fullName: members.fullName, matricNumber: members.matricNumber, gender: members.gender, level: members.level, department: members.department },
  decidedByName: decider.fullName,
};

type StaffRow = { request: Row; member: { fullName: string; matricNumber: string; gender: string; level: string; department: string }; decidedByName: string | null };

/** What Welfare sees: the member's view, who they are and how to reach them, and who decided. */
const toStaffView = ({ request: r, member, decidedByName }: StaffRow) => {
  const view = toMemberView(r);
  return {
    ...view,
    ...(view.decision ? { decision: { ...view.decision, by: decidedByName } } : {}),
    phone: r.contactPhone,
    updatedAt: r.updatedAt.toISOString(),
    member,
  };
};

const referenceParam = z.object({ reference: z.string().trim().toUpperCase().regex(/^EMG-[0-9A-F]{10}$/, "Invalid reference.") });

const queueQuery = z.object({
  status: z.enum(["pending", "decided", "approved", "declined", "all"]).default("pending"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

type Deps = { auditSecret: string; db: Database; mailer: Mailer; background: Background; appUrl: string };

export function emergencyRoutes({ auditSecret, db, mailer, background, appUrl }: Deps): FastifyPluginAsync {
  const staffQuery = (where: SQL | undefined) =>
    db
      .select(staffColumns)
      .from(emergencyRequests)
      .innerJoin(members, eq(members.id, emergencyRequests.memberId))
      .leftJoin(decider, eq(decider.id, emergencyRequests.decidedBy))
      .where(where);

  return async (app) => {
    // The member's requests, newest first. The first one is "my current request".
    app.get("/api/emergency/requests", async (request) => {
      const rows = await db
        .select()
        .from(emergencyRequests)
        .where(eq(emergencyRequests.memberId, request.auth!.memberId))
        .orderBy(desc(emergencyRequests.createdAt))
        .limit(20);
      return { requests: rows.map(toMemberView) };
    });

    // Ask for help. Verified members only, and one pending request at a time.
    app.post("/api/emergency/requests", { preHandler: requireVerifiedMember }, async (request, reply) => {
      const input = parseInput(emergencyRequestSchema, request.body);
      try {
        const [row] = await db
          .insert(emergencyRequests)
          .values({
            memberId: request.auth!.memberId,
            type: input.type,
            details: input.details,
            amountRequestedKobo: toKobo(input.amountNaira),
            contactPhone: input.phone,
          })
          .returning();
        return reply.status(201).send({ request: toMemberView(row!) });
      } catch (err) {
        if (uniqueViolation(err) === "emergency_requests_one_pending_key") {
          throw new AppError(409, "request_open", "You already have a request waiting for Welfare. They will be in touch about it.");
        }
        throw err;
      }
    });

    // Welfare's queue: pending oldest first (nobody waits longest by accident), decided newest
    // first. Also how many are in each status, for the filter tabs.
    app.get("/api/admin/emergency/requests", { preHandler: requireRole(...EMERGENCY_ROLES) }, async (request) => {
      const q = parseInput(queueQuery, request.query);
      const where =
        q.status === "all" ? undefined : q.status === "decided" ? ne(emergencyRequests.status, "pending") : eq(emergencyRequests.status, q.status);
      const [rows, tally] = await Promise.all([
        staffQuery(where)
          .orderBy(q.status === "pending" ? asc(emergencyRequests.createdAt) : desc(emergencyRequests.updatedAt))
          .limit(q.limit)
          .offset(q.offset),
        db.select({ status: emergencyRequests.status, n: count() }).from(emergencyRequests).groupBy(emergencyRequests.status),
      ]);
      const counts = { pending: 0, approved: 0, declined: 0 };
      for (const t of tally) counts[t.status] = t.n;
      return { requests: rows.map(toStaffView), counts };
    });

    app.get("/api/admin/emergency/requests/:reference", { preHandler: requireRole(...EMERGENCY_ROLES) }, async (request) => {
      const { reference } = parseInput(referenceParam, request.params);
      const [row] = await staffQuery(eq(emergencyRequests.reference, reference));
      if (!row) throw new AppError(404, "not_found", "Not found.");
      return { request: toStaffView(row) };
    });

    // Approve or decline, with a note the member reads. A decision is final.
    app.patch("/api/admin/emergency/requests/:reference", { preHandler: requireRole(...EMERGENCY_ROLES) }, async (request) => {
      const actor = request.auth!;
      const { reference } = parseInput(referenceParam, request.params);
      const decision = parseInput(emergencyDecisionSchema, request.body);

      const decided = await db.transaction(async (tx) => {
        const [current] = await tx.select().from(emergencyRequests).where(eq(emergencyRequests.reference, reference)).for("update");
        if (!current) throw new AppError(404, "not_found", "Not found.");
        if (current.status !== "pending") throw new AppError(409, "already_decided", `${reference} has already been ${current.status}.`);
        const [row] = await tx
          .update(emergencyRequests)
          .set({
            status: decision.status,
            decisionNote: decision.note,
            amountApprovedKobo: decision.status === "approved" ? toKobo(decision.amountApprovedNaira) : null,
            decidedBy: actor.memberId,
            decidedAt: new Date(),
          })
          .where(eq(emergencyRequests.id, current.id))
          .returning();
        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: actor.memberId,
          action: AuditAction.emergencyRequestDecided,
          targetType: "emergency_request",
          targetId: current.id,
          detail: { to: decision.status },
        });
        return row!;
      });

      background.run("emergency-decided-email", async () => {
        const [owner] = await db
          .select({ email: user.email, name: members.fullName })
          .from(members)
          .innerJoin(user, eq(user.id, members.userId))
          .where(eq(members.id, decided.memberId));
        if (!owner) return;
        await mailer.send(emergencyDecidedEmail({ to: owner.email, name: owner.name, reference: decided.reference, url: portalUrl(appUrl, "emergency") }));
      });

      const [row] = await staffQuery(eq(emergencyRequests.id, decided.id));
      return { request: toStaffView(row!) };
    });
  };
}
