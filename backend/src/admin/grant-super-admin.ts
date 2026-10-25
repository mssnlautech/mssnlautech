import { eq } from "drizzle-orm";
import { writeAudit, AuditAction } from "../auth/audit";
import type { Database } from "../db";
import { memberRoles, members, roles, user } from "../db/schema";
import { normaliseEmail } from "../domain/email";

export class AdminCreateError extends Error {}

/**
 * Makes an existing, email-verified member a super admin. Used only by the admin:create script
 * (there is deliberately no HTTP route for this). The person registers and confirms their email
 * the normal way first, so this tool never handles a password.
 *
 * Error messages do not repeat the email address.
 */
export async function grantSuperAdmin(db: Database, auditSecret: string, email: string) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ memberId: members.id, emailVerified: user.emailVerified })
      .from(user)
      .innerJoin(members, eq(members.userId, user.id))
      .where(eq(user.email, normaliseEmail(email)));
    if (!row) throw new AdminCreateError("No registered member has that email. Register through the site first.");
    if (!row.emailVerified) throw new AdminCreateError("That account has not confirmed its email yet.");

    const [role] = await tx.select({ id: roles.id }).from(roles).where(eq(roles.key, "super_admin"));
    if (!role) throw new AdminCreateError("The super_admin role is missing. Run the migrations first.");

    const inserted = await tx
      .insert(memberRoles)
      .values({ memberId: row.memberId, roleId: role.id })
      .onConflictDoNothing()
      .returning({ id: memberRoles.id });

    if (inserted.length > 0) {
      await writeAudit(tx, auditSecret, undefined, {
        actorMemberId: null,
        action: AuditAction.roleGranted,
        targetType: "member",
        targetId: row.memberId,
        detail: { role: "super_admin", via: "cli" },
      });
    }
    return { memberId: row.memberId, changed: inserted.length > 0 };
  });
}
