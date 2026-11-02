import { eq } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { AuditAction, writeAudit } from "../auth/audit";
import type { Database } from "../db";
import { members } from "../db/schema";
import { profileFields } from "../domain/registration";
import { AppError, parseInput } from "../lib/errors";

/**
 * Fields an admin has vouched for when verifying a member. Once verified, changing them goes
 * through the General Secretary, like the matric number (which members can never change).
 */
export const LOCKED_WHEN_VERIFIED = ["fullName", "gender"] as const;

const profileUpdate = z
  .object(profileFields)
  .partial()
  .refine((p) => Object.values(p).some((v) => v !== undefined), "Change at least one field.");

export function meRoutes(opts: { auditSecret: string; db: Database }): FastifyPluginAsync {
  const { auditSecret, db } = opts;

  return async (app) => {
    /** The signed-in member's profile, email, roles and verification status. Nothing else. */
    app.get("/api/me", async (request) => {
      const me = request.auth!;
      return {
        profile: me.profile,
        email: me.email,
        roles: me.roles,
        verificationStatus: me.verificationStatus,
      };
    });

    /** Update the member's own details. The matric number is never editable here. */
    app.patch("/api/me/profile", async (request) => {
      const me = request.auth!;
      const input = parseInput(profileUpdate, request.body);

      const changed = Object.fromEntries(
        Object.entries(input).filter(([key, value]) => value !== undefined && value !== me.profile[key as keyof typeof me.profile]),
      ) as Partial<typeof input>;

      if (me.verificationStatus === "verified") {
        const locked = LOCKED_WHEN_VERIFIED.filter((f) => f in changed);
        if (locked.length > 0) {
          throw new AppError(403, "field_locked", "Your name and gender are confirmed. Contact the General Secretary to change them.");
        }
      }

      const fields = Object.keys(changed);
      if (fields.length > 0) {
        await db.transaction(async (tx) => {
          await tx.update(members).set(changed).where(eq(members.id, me.memberId));
          await writeAudit(tx, auditSecret, request.clientIp, {
            actorMemberId: me.memberId,
            action: AuditAction.profileUpdated,
            targetType: "member",
            targetId: me.memberId,
            // Which fields, never their values.
            detail: { fields: fields.sort().join(",") },
          });
        });
      }
      return { profile: { ...me.profile, ...changed } };
    });
  };
}
