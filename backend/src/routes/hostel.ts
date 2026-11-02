import { asc, desc, eq, inArray } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { AuditAction, writeAudit } from "../auth/audit";
import { hostelMatchedEmail } from "../auth/emails";
import { requireRole, requireVerifiedMember } from "../auth/guards";
import { portalUrl } from "../auth/links";
import type { Background, Mailer } from "../auth/mailer";
import type { Database } from "../db";
import { hostelRequests, members, user } from "../db/schema";
import { budgetLabel, hostelRequestSchema, hostelUpdateSchema } from "../domain/hostel";
import { uniqueViolation } from "../lib/db-errors";
import { AppError, parseInput } from "../lib/errors";

/** Who runs the hostel queue. */
export const HOSTEL_ROLES = ["welfare", "super_admin"] as const;

const OPEN_STATUSES = ["submitted", "reviewing"] as const;

type Row = typeof hostelRequests.$inferSelect;

/** What the member sees. Matches HostelRequest in frontend/lib/portal/data.ts, plus moveIn and notes. */
const toMemberView = (r: Row) => ({
  reference: r.reference,
  submittedAt: r.createdAt.toISOString(),
  preferredArea: r.preferredArea,
  roomType: r.roomType,
  budgetLabel: r.budgetLabel,
  moveIn: r.moveIn,
  notes: r.notes,
  status: r.status,
  ...(r.status === "matched" && r.matchHostelName && r.matchArea && r.matchContact
    ? { match: { hostelName: r.matchHostelName, area: r.matchArea, contact: r.matchContact } }
    : {}),
});

const referenceParam = z.object({ reference: z.string().trim().toUpperCase().regex(/^HR-[0-9A-F]{10}$/, "Invalid reference.") });

const queueQuery = z.object({
  status: z.enum(["submitted", "reviewing", "matched", "closed", "open"]).default("open"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

/** Which status changes Welfare may make. Closed is final; a member submits a new request instead. */
const allowedFrom: Record<Row["status"], readonly Row["status"][]> = {
  submitted: ["reviewing", "matched", "closed"],
  reviewing: ["matched", "closed"],
  matched: ["matched", "closed"],
  closed: [],
};

type Deps = { auditSecret: string; db: Database; mailer: Mailer; background: Background; appUrl: string };

export function hostelRoutes({ auditSecret, db, mailer, background, appUrl }: Deps): FastifyPluginAsync {
  return async (app) => {
    // The member's requests, newest first. The first one is "my current request".
    app.get("/api/hostel/requests", async (request) => {
      const rows = await db
        .select()
        .from(hostelRequests)
        .where(eq(hostelRequests.memberId, request.auth!.memberId))
        .orderBy(desc(hostelRequests.createdAt))
        .limit(20);
      return { requests: rows.map(toMemberView) };
    });

    // Submit a request. Verified members only, and one open request at a time.
    app.post("/api/hostel/requests", { preHandler: requireVerifiedMember }, async (request, reply) => {
      const input = parseInput(hostelRequestSchema, request.body);
      try {
        const [row] = await db
          .insert(hostelRequests)
          .values({
            memberId: request.auth!.memberId,
            preferredArea: input.preferredArea,
            roomType: input.roomType,
            budgetLabel: budgetLabel(input.budget),
            moveIn: input.moveIn,
            contactPhone: input.whatsapp,
            notes: input.notes,
          })
          .returning();
        return reply.status(201).send({ request: toMemberView(row!) });
      } catch (err) {
        if (uniqueViolation(err) === "hostel_requests_one_open_key") {
          throw new AppError(409, "request_open", "You already have an open hostel request. Welfare will be in touch about it.");
        }
        throw err;
      }
    });

    // Welfare's queue: open requests oldest first, so nobody waits longest by accident.
    app.get("/api/admin/hostel/requests", { preHandler: requireRole(...HOSTEL_ROLES) }, async (request) => {
      const q = parseInput(queueQuery, request.query);
      const statusFilter =
        q.status === "open" ? inArray(hostelRequests.status, [...OPEN_STATUSES]) : eq(hostelRequests.status, q.status);
      const rows = await db
        .select({
          request: hostelRequests,
          member: { fullName: members.fullName, matricNumber: members.matricNumber, gender: members.gender, level: members.level },
        })
        .from(hostelRequests)
        .innerJoin(members, eq(members.id, hostelRequests.memberId))
        .where(statusFilter)
        .orderBy(q.status === "open" ? asc(hostelRequests.createdAt) : desc(hostelRequests.updatedAt))
        .limit(q.limit)
        .offset(q.offset);
      return {
        requests: rows.map(({ request: r, member }) => ({ ...toMemberView(r), whatsapp: r.contactPhone, member })),
      };
    });

    // Move a request along: reviewing, matched (with the hostel's details) or closed.
    app.patch("/api/admin/hostel/requests/:reference", { preHandler: requireRole(...HOSTEL_ROLES) }, async (request) => {
      const actor = request.auth!;
      const { reference } = parseInput(referenceParam, request.params);
      const update = parseInput(hostelUpdateSchema, request.body);

      const result = await db.transaction(async (tx) => {
        const [current] = await tx.select().from(hostelRequests).where(eq(hostelRequests.reference, reference)).for("update");
        if (!current) throw new AppError(404, "not_found", "Not found.");
        if (!allowedFrom[current.status].includes(update.status)) {
          throw new AppError(409, "invalid_transition", `A ${current.status} request cannot be marked ${update.status}.`);
        }
        const [row] = await tx
          .update(hostelRequests)
          .set(
            update.status === "matched"
              ? {
                  status: "matched",
                  matchHostelName: update.match.hostelName,
                  matchArea: update.match.area,
                  matchContact: update.match.contact,
                  matchedBy: actor.memberId,
                  matchedAt: new Date(),
                }
              : { status: update.status },
          )
          .where(eq(hostelRequests.id, current.id))
          .returning();
        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: actor.memberId,
          action: AuditAction.hostelRequestUpdated,
          targetType: "hostel_request",
          targetId: current.id,
          detail: { from: current.status, to: update.status },
        });
        return row!;
      });

      if (update.status === "matched") {
        background.run("hostel-matched-email", async () => {
          const [owner] = await db
            .select({ email: user.email, name: members.fullName })
            .from(members)
            .innerJoin(user, eq(user.id, members.userId))
            .where(eq(members.id, result.memberId));
          if (!owner) return;
          await mailer.send(
            hostelMatchedEmail({
              to: owner.email,
              name: owner.name,
              reference: result.reference,
              hostelName: update.match.hostelName,
              area: update.match.area,
              contact: update.match.contact,
              url: portalUrl(appUrl, "hostel"),
            }),
          );
        });
      }
      return { request: { ...toMemberView(result), whatsapp: result.contactPhone } };
    });
  };
}
