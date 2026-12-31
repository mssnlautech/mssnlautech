import { and, asc, count, desc, eq, gte, ilike, inArray, like, lt, max, notInArray, notLike, or, sql, type SQL } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { AuditAction, writeAudit } from "../auth/audit";
import { requireRole } from "../auth/guards";
import type { Database } from "../db";
import { auditLog, memberRoles, members, roles, session, user } from "../db/schema";
import { AppError, parseInput } from "../lib/errors";

/**
 * Every admin role, one per office on the admin dashboard (PRD §5.1). Rows come from the
 * The migrations seed these keys for the admin dashboard and scoped staff tools.
 */
export const ROLE_KEYS = [
  "super_admin",
  "pro",
  "general_secretary",
  "financial_secretary",
  "director_of_studies",
  "madrasah_coordinator",
  "welfare",
  "dawrah_organizer",
  "golden_ink_editor",
  "library_reviewer",
  "portal_tester",
  "cbt_editor",
  "ticket_checker",
] as const;

/**
 * Who may change a member's verification status. Kept to super admins until the exact
 * verifying roles are decided; add a role key here to widen it.
 */
export const VERIFIER_ROLES: readonly string[] = ["super_admin"];

const matricParam = z.string().regex(/^\d{10}$/, "Invalid matric number.");
const roleParams = z.object({ matric: matricParam, role: z.enum(ROLE_KEYS) });
const verificationParams = z.object({ matric: matricParam });
const verificationBody = z.object({ status: z.enum(["unverified", "verified"]) });

/** Midnight at the start of a day in Lagos (WAT, UTC+1 all year). */
const lagosDayStart = (day: string) => new Date(`${day}T00:00:00+01:00`);

const auditQuery = z.object({
  /** Entries by actors who hold this role now (role history isn't kept). */
  role: z.enum(ROLE_KEYS).optional(),
  /** Part of the actor's name, a matric prefix, or part of the action or its detail. */
  q: z.string().trim().max(80).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  /** "staff" leaves out what members do themselves: sign-ins, own profile edits, payments. */
  scope: z.enum(["staff", "all"]).default("staff"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

/**
 * An event the admin dashboard records on an admin's behalf, e.g. an export of personal data.
 * Writes the backend audits itself (roles, hostel, events, CBT, ...) must NOT also be sent here.
 */
const auditEventBody = z.object({
  action: z.string().trim().min(3, "Say what happened.").max(80, "Keep the action under 80 characters."),
  target: z.string().trim().min(1, "Say what it affected.").max(200, "Keep the target under 200 characters."),
});

const memberListQuery = z.object({
  status: z.enum(["unverified", "verified", "all"]).default("unverified"),
  /** Digits: a matric number prefix. Otherwise, a case-insensitive name or email search. */
  q: z.string().trim().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

const notFound = () => new AppError(404, "not_found", "Not found.");

/** LIKE wildcards in what an admin typed are matched literally. */
const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** What an admin sees of a member. */
const memberColumns = {
  id: members.id,
  matricNumber: members.matricNumber,
  fullName: members.fullName,
  email: user.email,
  faculty: members.faculty,
  department: members.department,
  level: members.level,
  gender: members.gender,
  verificationStatus: members.verificationStatus,
  registeredAt: members.createdAt,
};

type MemberRow = Pick<typeof members.$inferSelect, "id" | "matricNumber" | "fullName" | "faculty" | "department" | "level" | "gender" | "verificationStatus"> & {
  email: string;
  registeredAt: Date;
};

/** Each member's role keys, in one query for the whole page. */
async function rolesFor(db: Pick<Database, "select">, memberIds: string[]) {
  const byMember = new Map<string, { key: string; since: Date }[]>();
  if (memberIds.length === 0) return byMember;
  const rows = await db
    .select({ memberId: memberRoles.memberId, key: roles.key, since: memberRoles.createdAt })
    .from(memberRoles)
    .innerJoin(roles, eq(roles.id, memberRoles.roleId))
    .where(inArray(memberRoles.memberId, memberIds))
    .orderBy(asc(memberRoles.createdAt));
  for (const r of rows) byMember.set(r.memberId, [...(byMember.get(r.memberId) ?? []), { key: r.key, since: r.since }]);
  return byMember;
}

const toAdminView = ({ id: _id, registeredAt, ...m }: MemberRow, held: { key: string }[] = []) => ({
  ...m,
  registeredAt: registeredAt.toISOString(),
  roles: held.map((r) => r.key),
});

async function memberByMatric(db: Pick<Database, "select">, matric: string) {
  const [row] = await db
    .select({ id: members.id, verificationStatus: members.verificationStatus })
    .from(members)
    .where(eq(members.matricNumber, matric));
  return row ?? null;
}

export function adminRoutes(opts: { auditSecret: string; db: Database }): FastifyPluginAsync {
  const { auditSecret, db } = opts;

  return async (app) => {
    // Members for the verification queue: unverified oldest first (nobody waits longest by
    // accident), otherwise newest first. Searchable by matric number prefix or name.
    app.get("/api/admin/members", { preHandler: requireRole(...VERIFIER_ROLES) }, async (request) => {
      const q = parseInput(memberListQuery, request.query);
      const filters: SQL[] = [];
      if (q.status !== "all") filters.push(eq(members.verificationStatus, q.status));
      if (q.q) {
        if (/^\d+$/.test(q.q)) {
          filters.push(like(members.matricNumber, `${likeEscape(q.q)}%`));
        } else {
          const term = `%${likeEscape(q.q)}%`;
          const nameOrEmail = or(ilike(members.fullName, term), ilike(user.email, term));
          if (nameOrEmail) filters.push(nameOrEmail);
        }
      }
      const where = filters.length > 0 ? and(...filters) : undefined;
      const [rows, [total]] = await Promise.all([
        db
          .select(memberColumns)
          .from(members)
          .innerJoin(user, eq(user.id, members.userId))
          .where(where)
          .orderBy(q.status === "unverified" ? asc(members.createdAt) : desc(members.createdAt), asc(members.matricNumber))
          .limit(q.limit)
          .offset(q.offset),
        db.select({ count: count() }).from(members).innerJoin(user, eq(user.id, members.userId)).where(where),
      ]);
      const held = await rolesFor(db, rows.map((r) => r.id));
      return { members: rows.map((r) => toAdminView(r, held.get(r.id))), count: total?.count ?? 0 };
    });

    // One member by matric number, with their roles: "Add admin" and the verification screen.
    app.get("/api/admin/members/:matric", { preHandler: requireRole("super_admin", ...VERIFIER_ROLES) }, async (request) => {
      const { matric } = parseInput(verificationParams, request.params);
      const [row] = await db.select(memberColumns).from(members).innerJoin(user, eq(user.id, members.userId)).where(eq(members.matricNumber, matric));
      if (!row) throw notFound();
      const held = await rolesFor(db, [row.id]);
      return { member: toAdminView(row, held.get(row.id)) };
    });

    // Everyone holding at least one role, for Users & roles. Super admin only.
    app.get("/api/admin/admins", { preHandler: requireRole("super_admin") }, async () => {
      const rows = await db
        .select(memberColumns)
        .from(members)
        .innerJoin(user, eq(user.id, members.userId))
        .where(inArray(members.id, db.select({ id: memberRoles.memberId }).from(memberRoles)))
        .orderBy(asc(members.fullName), asc(members.id));
      const ids = rows.map((r) => r.id);
      const [held, signIns] = await Promise.all([
        rolesFor(db, ids),
        ids.length === 0
          ? Promise.resolve([])
          : db
              .select({ memberId: members.id, last: max(session.createdAt) })
              .from(session)
              .innerJoin(members, eq(members.userId, session.userId))
              .where(inArray(members.id, ids))
              .groupBy(members.id),
      ]);
      const lastSignIn = new Map(signIns.map((s) => [s.memberId, s.last]));
      return {
        admins: rows.map((r) => {
          const roleRows = held.get(r.id) ?? [];
          return {
            ...toAdminView(r, roleRows),
            adminSince: roleRows[0]?.since.toISOString() ?? null,
            lastSignInAt: lastSignIn.get(r.id)?.toISOString() ?? null,
          };
        }),
      };
    });

    // Grant a role. Super admin only. The change and its audit row commit together.
    app.put("/api/admin/members/:matric/roles/:role", { preHandler: requireRole("super_admin") }, async (request, reply) => {
      const actor = request.auth!;
      const { matric, role } = parseInput(roleParams, request.params);

      await db.transaction(async (tx) => {
        const target = await memberByMatric(tx, matric);
        if (!target) throw notFound();
        const [roleRow] = await tx.select({ id: roles.id }).from(roles).where(eq(roles.key, role));
        if (!roleRow) throw new Error("role missing: run the migrations that seed roles");

        const inserted = await tx
          .insert(memberRoles)
          .values({ memberId: target.id, roleId: roleRow.id, grantedBy: actor.memberId })
          .onConflictDoNothing()
          .returning({ id: memberRoles.id });

        // Granting a role someone already has changes nothing, so it is not logged as a grant.
        if (inserted.length > 0) {
          await writeAudit(tx, auditSecret, request.clientIp, {
            actorMemberId: actor.memberId,
            action: AuditAction.roleGranted,
            targetType: "member",
            targetId: target.id,
            detail: { role },
          });
        }
      });
      return reply.send({ status: "ok" });
    });

    // Revoke a role. Super admin only. The last super admin cannot be removed.
    app.delete("/api/admin/members/:matric/roles/:role", { preHandler: requireRole("super_admin") }, async (request, reply) => {
      const actor = request.auth!;
      const { matric, role } = parseInput(roleParams, request.params);

      await db.transaction(async (tx) => {
        const target = await memberByMatric(tx, matric);
        if (!target) throw notFound();
        const [roleRow] = await tx.select({ id: roles.id }).from(roles).where(eq(roles.key, role));
        if (!roleRow) throw new Error("role missing: run the migrations that seed roles");

        if (role === "super_admin") {
          // Lock the current holders so two concurrent revokes cannot both pass the check below.
          const held = await tx.select({ memberId: memberRoles.memberId }).from(memberRoles).where(eq(memberRoles.roleId, roleRow.id)).for("update");
          const isHolder = held.some((r) => r.memberId === target.id);
          if (isHolder && held.length <= 1) {
            throw new AppError(409, "last_super_admin", "There must always be at least one super admin.");
          }
        }

        const removed = await tx
          .delete(memberRoles)
          .where(and(eq(memberRoles.memberId, target.id), eq(memberRoles.roleId, roleRow.id)))
          .returning({ id: memberRoles.id });

        if (removed.length > 0) {
          await writeAudit(tx, auditSecret, request.clientIp, {
            actorMemberId: actor.memberId,
            action: AuditAction.roleRevoked,
            targetType: "member",
            targetId: target.id,
            detail: { role },
          });
        }
      });
      return reply.send({ status: "ok" });
    });

    // The audit log, for the ICT/Media Chairman. Newest first. IP hashes stay out of the response.
    app.get("/api/admin/audit", { preHandler: requireRole("super_admin") }, async (request) => {
      const q = parseInput(auditQuery, request.query);
      const filters: SQL[] = [];
      if (q.scope === "staff") {
        filters.push(notLike(auditLog.action, "auth.%"), notInArray(auditLog.action, [AuditAction.profileUpdated, AuditAction.paymentSucceeded]));
      }
      if (q.from) filters.push(gte(auditLog.createdAt, lagosDayStart(q.from)));
      if (q.to) filters.push(lt(auditLog.createdAt, new Date(lagosDayStart(q.to).getTime() + 86_400_000)));
      if (q.role) {
        const holders = db
          .select({ id: memberRoles.memberId })
          .from(memberRoles)
          .innerJoin(roles, eq(roles.id, memberRoles.roleId))
          .where(eq(roles.key, q.role));
        filters.push(inArray(auditLog.actorMemberId, holders));
      }
      if (q.q) {
        const text = `%${likeEscape(q.q)}%`;
        const match = /^\d+$/.test(q.q)
          ? like(members.matricNumber, `${likeEscape(q.q)}%`)
          : or(ilike(members.fullName, text), ilike(auditLog.action, text), sql`${auditLog.detail}::text ilike ${text}`)!;
        filters.push(match);
      }
      const where = filters.length > 0 ? and(...filters) : undefined;
      const base = () => db.select({ id: auditLog.id }).from(auditLog).leftJoin(members, eq(members.id, auditLog.actorMemberId)).where(where);
      const [rows, [total]] = await Promise.all([
        db
          .select({
            entry: {
              action: auditLog.action,
              targetType: auditLog.targetType,
              targetId: auditLog.targetId,
              detail: auditLog.detail,
              createdAt: auditLog.createdAt,
            },
            actor: { id: members.id, fullName: members.fullName, matricNumber: members.matricNumber },
          })
          .from(auditLog)
          .leftJoin(members, eq(members.id, auditLog.actorMemberId))
          .where(where)
          .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
          .limit(q.limit)
          .offset(q.offset),
        db.select({ count: count() }).from(base().as("matching")),
      ]);
      const held = await rolesFor(db, [...new Set(rows.flatMap((r) => (r.actor?.id ? [r.actor.id] : [])))]);
      return {
        entries: rows.map(({ entry, actor }) => ({
          timestamp: entry.createdAt.toISOString(),
          action: entry.action,
          targetType: entry.targetType,
          targetId: entry.targetId,
          detail: entry.detail,
          actor: actor?.id
            ? { name: actor.fullName, matricNumber: actor.matricNumber, roles: (held.get(actor.id) ?? []).map((r) => r.key) }
            : null,
        })),
        count: total?.count ?? 0,
      };
    });

    // The admin dashboard records an event the backend can't see itself, e.g. an export of
    // personal data. Stored as dashboard.event; writes the backend audits itself don't go here.
    app.post("/api/admin/audit", { preHandler: requireRole(...ROLE_KEYS) }, async (request, reply) => {
      const { action, target } = parseInput(auditEventBody, request.body);
      await writeAudit(db, auditSecret, request.clientIp, {
        actorMemberId: request.auth!.memberId,
        action: AuditAction.dashboardEvent,
        detail: { action, target },
      });
      return reply.status(201).send({ status: "ok" });
    });

    // Confirm (or withdraw confirmation of) a member's matric number.
    app.put("/api/admin/members/:matric/verification", { preHandler: requireRole(...VERIFIER_ROLES) }, async (request, reply) => {
      const actor = request.auth!;
      const { matric } = parseInput(verificationParams, request.params);
      const { status } = parseInput(verificationBody, request.body);

      await db.transaction(async (tx) => {
        const target = await memberByMatric(tx, matric);
        if (!target) throw notFound();
        if (target.verificationStatus === status) return;
        await tx.update(members).set({ verificationStatus: status }).where(eq(members.id, target.id));
        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: actor.memberId,
          action: AuditAction.verificationChanged,
          targetType: "member",
          targetId: target.id,
          detail: { from: target.verificationStatus, to: status },
        });
      });
      return reply.send({ status: "ok" });
    });
  };
}
