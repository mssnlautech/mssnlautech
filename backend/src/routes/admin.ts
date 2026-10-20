import { and, eq } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { AuditAction, writeAudit } from "../auth/audit";
import { requireRole } from "../auth/guards";
import type { Database } from "../db";
import { memberRoles, members, roles } from "../db/schema";
import { AppError, parseInput } from "../lib/errors";

export const ROLE_KEYS = ["director_of_studies", "madrasah_coordinator", "welfare", "super_admin"] as const;

/**
 * Who may change a member's verification status. Kept to super admins until the exact
 * verifying roles are decided; add a role key here to widen it.
 */
export const VERIFIER_ROLES: readonly string[] = ["super_admin"];

const matricParam = z.string().regex(/^\d{10}$/, "Invalid matric number.");
const roleParams = z.object({ matric: matricParam, role: z.enum(ROLE_KEYS) });
const verificationParams = z.object({ matric: matricParam });
const verificationBody = z.object({ status: z.enum(["unverified", "verified"]) });

const notFound = () => new AppError(404, "not_found", "Not found.");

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
