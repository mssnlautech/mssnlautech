import { timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { AuditAction, writeAudit } from "../auth/audit";
import { requireRole } from "../auth/guards";
import { consume, limiterKey, policies } from "../auth/rate-limit";
import type { TurnstileVerifier } from "../auth/turnstile";
import { dawrahCsvExport, importDawrahAttendees, parseDawrahCsv } from "../dawrah/csv";
import {
  getActiveCertificateByCode,
  getAttendeeProgressByEmail,
  getCertificatesReleasedAt,
  getPublicDays,
  listDawrahAdminOverview,
  setCertificatesReleased,
  upsertAttendeeAndMarkDay,
} from "../dawrah/service";
import type { Database } from "../db";
import { dawrahDays } from "../db/schema";
import {
  DAWRAH_MIN_DAYS,
  DAWRAH_THRESHOLD_PERCENT,
  DAWRAH_TOTAL_DAYS,
  dawrahAttendeeRowSchema,
  dawrahAdminMarkSchema,
  dawrahCertificateCodeSchema,
  dawrahCheckInCodeSchema,
  dawrahCheckInSchema,
  dawrahDayNumberSchema,
  dawrahLookupSchema,
} from "../domain/dawrah";
import type { Env } from "../env";
import { AppError, parseInput } from "../lib/errors";

export const DAWRAH_ADMIN_ROLES = [
  "super_admin",
  "pro",
  "general_secretary",
  "director_of_studies",
  "madrasah_coordinator",
  "dawrah_organizer",
] as const;

type PublicDeps = {
  env: Env;
  db: Database;
  verifyTurnstile: TurnstileVerifier;
  now?: () => Date;
};

type AdminDeps = {
  auditSecret: string;
  db: Database;
  now?: () => Date;
};

export function codesMatch(expected: string, actual: string) {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(actual, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

const checkInBody = dawrahCheckInSchema.extend({ turnstileToken: z.string().max(2048).optional() });
const lookupBody = dawrahLookupSchema.extend({ turnstileToken: z.string().max(2048).optional() });
const verifyParams = z.object({ code: dawrahCertificateCodeSchema });

const dayParams = z.object({ dayNumber: dawrahDayNumberSchema });
const dayPatchBody = z.object({
  isOpen: z.boolean().optional(),
  checkInCode: dawrahCheckInCodeSchema.nullable().optional(),
  title: z.string().trim().min(2).max(80).optional(),
});
const releaseBody = z.object({ released: z.boolean() });
const adminMarkBody = dawrahAdminMarkSchema.extend({
  dayNumber: dawrahDayNumberSchema,
  present: z.boolean().default(true),
});
const importBody = z
  .object({
    dayNumber: dawrahDayNumberSchema,
    csvText: z.string().trim().min(1).max(200_000).optional(),
    rows: z.array(dawrahAttendeeRowSchema).min(1).max(1000).optional(),
  })
  .refine((b) => Boolean(b.csvText) !== Boolean(b.rows), "Provide either csvText or rows.");
const exportQuery = z.object({
  filter: z.enum(["all", "eligible"]).default("all"),
});

const notFound = () => new AppError(404, "not_found", "Not found.");

/** Public Dawrah routes: programme status, daily self check-in, certificate lookup and verification. */
export function dawrahRoutes(deps: PublicDeps): FastifyPluginAsync {
  const { env, db, verifyTurnstile } = deps;
  const now = deps.now ?? (() => new Date());
  const key = (bucket: string, subject: string) => limiterKey(env.AUDIT_HMAC_SECRET, bucket, subject);

  return async (app) => {
    app.get("/api/dawrah/status", async () => {
      const [days, releasedAt] = await Promise.all([getPublicDays(db), getCertificatesReleasedAt(db)]);
      return {
        totalDays: DAWRAH_TOTAL_DAYS,
        thresholdPercent: DAWRAH_THRESHOLD_PERCENT,
        minDays: DAWRAH_MIN_DAYS,
        certificatesReleased: releasedAt !== null,
        days,
      };
    });

    app.post("/api/dawrah/check-in", async (request) => {
      const body = parseInput(checkInBody, request.body);

      const limit = await consume(
        db,
        [
          { key: key("dawrah:checkin:ip", request.clientIp), policy: policies.dawrahCheckInIp },
          { key: key("dawrah:checkin:email", `${request.clientIp}:${body.email}`), policy: policies.dawrahCheckInEmail },
        ],
        now(),
      );
      if (!limit.allowed) {
        throw new AppError(429, "rate_limited", "Too many attempts. Please wait a little before trying again.", limit.retryAfterSec);
      }

      await verifyTurnstile(body.turnstileToken, request.clientIp);

      const [day] = await db.select().from(dawrahDays).where(eq(dawrahDays.dayNumber, body.dayNumber));
      if (!day || !day.isOpen || !day.checkInCode) {
        throw new AppError(409, "dawrah_day_closed", "Attendance check-in for this day is not open right now.");
      }

      if (!codesMatch(day.checkInCode, body.checkInCode)) {
        throw new AppError(403, "invalid_checkin_code", "That check-in code is incorrect. Please confirm today's code at the venue.");
      }

      const timestamp = now();
      const result = await db.transaction((tx) =>
        upsertAttendeeAndMarkDay(tx, {
          officialName: body.officialName,
          email: body.email,
          phoneNumber: body.phoneNumber,
          dayNumber: body.dayNumber,
          present: true,
          source: "self",
          updateExistingProfile: true,
          now: timestamp,
        }),
      );

      const progress = await getAttendeeProgressByEmail(db, body.email);
      return {
        status: result.wasPresent ? "already_checked_in" : "checked_in",
        progress,
      };
    });

    app.post("/api/dawrah/lookup", async (request) => {
      const body = parseInput(lookupBody, request.body);

      const limit = await consume(db, [{ key: key("dawrah:lookup:ip", request.clientIp), policy: policies.dawrahLookupIp }], now());
      if (!limit.allowed) {
        throw new AppError(429, "rate_limited", "Too many attempts. Please wait a little before trying again.", limit.retryAfterSec);
      }

      await verifyTurnstile(body.turnstileToken, request.clientIp);

      const progress = await getAttendeeProgressByEmail(db, body.email);
      if (!progress) {
        throw new AppError(404, "dawrah_attendee_not_found", "We couldn't find any Dawrah attendance record for that Gmail address.");
      }
      return { progress };
    });

    app.get("/api/dawrah/certificates/:code", async (request) => {
      const { code } = parseInput(verifyParams, request.params);

      const limit = await consume(db, [{ key: key("dawrah:verify:ip", request.clientIp), policy: policies.dawrahVerifyIp }], now());
      if (!limit.allowed) {
        throw new AppError(429, "rate_limited", "Too many attempts. Please wait a little before trying again.", limit.retryAfterSec);
      }

      // Before release nobody should hold a code, so there is nothing to verify yet.
      const [certificate, releasedAt] = await Promise.all([getActiveCertificateByCode(db, code), getCertificatesReleasedAt(db)]);
      if (!certificate || !releasedAt) throw notFound();
      return { certificate };
    });
  };
}

/** Staff Dawrah routes: configure daily codes, view attendees, import Day 1 CSV, mark attendance, export CSV. */
export function dawrahAdminRoutes(deps: AdminDeps): FastifyPluginAsync {
  const { auditSecret, db } = deps;
  const now = deps.now ?? (() => new Date());
  const guard = { preHandler: requireRole(...DAWRAH_ADMIN_ROLES) };

  return async (app) => {
    app.get("/api/admin/dawrah", guard, async () => {
      return listDawrahAdminOverview(db);
    });

    app.patch("/api/admin/dawrah/days/:dayNumber", guard, async (request) => {
      const { dayNumber } = parseInput(dayParams, request.params);
      const body = parseInput(dayPatchBody, request.body);
      const timestamp = now();

      const updated = await db.transaction(async (tx) => {
        const [existing] = await tx.select().from(dawrahDays).where(eq(dawrahDays.dayNumber, dayNumber)).for("update");
        if (!existing) throw notFound();

        const nextCode = body.checkInCode === undefined ? existing.checkInCode : body.checkInCode;
        const nextOpen = body.isOpen === undefined ? existing.isOpen : body.isOpen;

        if (nextOpen && !nextCode) {
          throw new AppError(400, "checkin_code_required", "Set a check-in code before opening attendance for this day.");
        }

        const [row] = await tx
          .update(dawrahDays)
          .set({
            isOpen: nextOpen,
            checkInCode: nextCode,
            title: body.title ?? existing.title,
            updatedAt: timestamp,
          })
          .where(eq(dawrahDays.dayNumber, dayNumber))
          .returning();

        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: request.auth!.memberId,
          action: AuditAction.dawrahDayUpdated,
          targetType: "dawrah_day",
          targetId: row!.id,
          detail: { dayNumber, isOpen: row!.isOpen, hasCode: Boolean(row!.checkInCode) },
        });
        return row!;
      });

      return {
        day: {
          dayNumber: updated.dayNumber,
          title: updated.title,
          isOpen: updated.isOpen,
          checkInCode: updated.checkInCode,
        },
      };
    });

    // Certificates stay hidden from attendees until organisers release them after the final day.
    app.put("/api/admin/dawrah/certificates/release", guard, async (request) => {
      const body = parseInput(releaseBody, request.body);
      const timestamp = now();
      const releasedAt = await db.transaction(async (tx) => {
        const at = await setCertificatesReleased(tx, body.released, timestamp);
        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: request.auth!.memberId,
          action: AuditAction.dawrahCertificatesReleased,
          targetType: "dawrah_settings",
          detail: { released: body.released },
        });
        return at;
      });
      return { certificatesReleased: releasedAt !== null, certificatesReleasedAt: releasedAt?.toISOString() ?? null };
    });

    app.post("/api/admin/dawrah/attendance", guard, async (request) => {
      const body = parseInput(adminMarkBody, request.body);
      const timestamp = now();

      const res = await db.transaction(async (tx) => {
        const [day] = await tx.select({ dayNumber: dawrahDays.dayNumber }).from(dawrahDays).where(eq(dawrahDays.dayNumber, body.dayNumber));
        if (!day) throw notFound();

        const marked = await upsertAttendeeAndMarkDay(tx, {
          officialName: body.officialName,
          email: body.email,
          phoneNumber: body.phoneNumber ?? null,
          dayNumber: body.dayNumber,
          present: body.present,
          source: "admin",
          markedBy: request.auth!.memberId,
          updateExistingProfile: true,
          now: timestamp,
        });

        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: request.auth!.memberId,
          action: AuditAction.dawrahAttendanceMarked,
          targetType: "dawrah_attendee",
          targetId: marked.attendee.id,
          detail: { dayNumber: body.dayNumber, present: body.present },
        });

        return marked;
      });

      return {
        status: "ok",
        attendedDays: res.attendedDays,
        certificate: res.certificate,
      };
    });

    // The CSV may be up to 200,000 characters (importBody), more than the app-wide 100 KB body limit.
    app.post("/api/admin/dawrah/import", { ...guard, bodyLimit: 256 * 1024 }, async (request) => {
      const body = parseInput(importBody, request.body);
      const parsed = body.csvText
        ? parseDawrahCsv(body.csvText)
        : { rows: body.rows!, skipped: [], warnings: [], duplicatesInFile: 0 };

      return importDawrahAttendees(db, {
        dayNumber: body.dayNumber,
        rows: parsed.rows,
        duplicatesInFile: parsed.duplicatesInFile,
        skipped: parsed.skipped,
        warnings: parsed.warnings,
        markedBy: request.auth!.memberId,
        auditSecret,
        clientIp: request.clientIp,
        now: now(),
      });
    });

    app.get("/api/admin/dawrah/export.csv", guard, async (request, reply) => {
      const { filter } = parseInput(exportQuery, request.query);
      const overview = await listDawrahAdminOverview(db);
      const rows = filter === "eligible" ? overview.attendees.filter((a) => a.eligible) : overview.attendees;
      const filename = filter === "eligible" ? "dawrah-eligible-certificates.csv" : "dawrah-attendance.csv";

      void reply.header("content-type", "text/csv; charset=utf-8");
      void reply.header("content-disposition", `attachment; filename="${filename}"`);
      void reply.header("cache-control", "no-store");
      return dawrahCsvExport(rows);
    });
  };
}
