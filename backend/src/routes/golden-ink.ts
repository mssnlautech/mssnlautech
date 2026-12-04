import { randomBytes } from "node:crypto";
import { and, asc, eq, or } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { goldenInkReceivedEmail } from "../auth/emails";
import { requireRole } from "../auth/guards";
import type { Background, Mailer } from "../auth/mailer";
import { consume, limiterKey, policies } from "../auth/rate-limit";
import type { TurnstileVerifier } from "../auth/turnstile";
import type { Database } from "../db";
import { goldenInkFiles, goldenInkSubmissions } from "../db/schema";
import {
  GOLDEN_INK_CATEGORY_LABELS,
  GOLDEN_INK_DEADLINE,
  GOLDEN_INK_FILE_TYPES,
  GOLDEN_INK_MAX_FILE_BYTES,
  essayObjectKey,
  fileExtension,
  goldenInkSubmissionSchema,
  type GoldenInkExtension,
} from "../domain/golden-ink";
import type { Env } from "../env";
import { uniqueViolation } from "../lib/db-errors";
import { AppError, parseInput } from "../lib/errors";
import type { ObjectStore } from "../storage/r2";

export type GoldenInkRouteDeps = {
  env: Env;
  db: Database;
  /** null when object storage is not configured: the routes then answer 503. */
  store: ObjectStore | null;
  mailer: Mailer;
  background: Background;
  verifyTurnstile: TurnstileVerifier;
  /** Tests move the clock past the deadline. */
  now?: () => Date;
};

/** Offices that may read and export the entries. */
export const GOLDEN_INK_STAFF_ROLES = ["super_admin", "pro", "general_secretary"] as const;

/** How long the browser has to upload after the form is accepted. */
const UPLOAD_URL_TTL_SEC = 10 * 60;
const DOWNLOAD_URL_TTL_SEC = 5 * 60;

const startBody = goldenInkSubmissionSchema.extend({ turnstileToken: z.string().max(2048).optional() });
const idParams = z.object({ id: z.uuid() });

const unavailable = () => new AppError(503, "golden_ink_unavailable", "Submissions are not open on the website yet. Please check back shortly.");
const alreadySubmitted = () =>
  new AppError(409, "already_submitted", "An essay has already been submitted with this email address or matric number. Each person may enter once.");
const notFound = () => new AppError(404, "not_found", "Not found.");

/** The public half: start an entry and get an upload URL, then confirm the upload. */
export function goldenInkRoutes(deps: GoldenInkRouteDeps): FastifyPluginAsync {
  const { env, db, store, mailer, background, verifyTurnstile } = deps;
  const now = deps.now ?? (() => new Date());
  const key = (bucket: string, subject: string) => limiterKey(env.AUDIT_HMAC_SECRET, bucket, subject);

  return async (app) => {
    app.post("/api/golden-ink/submissions", async (request) => {
      if (!store) throw unavailable();
      if (now() > GOLDEN_INK_DEADLINE) throw new AppError(403, "submissions_closed", "Submissions have closed.");

      const body = parseInput(startBody, request.body);

      const limit = await consume(db, [{ key: key("golden-ink:ip", request.clientIp), policy: policies.goldenInkIp }]);
      if (!limit.allowed) {
        throw new AppError(429, "rate_limited", "Too many attempts. Please wait a little before trying again.", limit.retryAfterSec);
      }
      // Fails closed: missing, rejected or unverifiable tokens all stop here.
      await verifyTurnstile(body.turnstileToken, request.clientIp);

      const extension = fileExtension(body.file.name) as GoldenInkExtension;
      const contentType = GOLDEN_INK_FILE_TYPES[extension];
      const objectKey = essayObjectKey({
        category: body.category,
        matricNumber: body.matricNumber,
        fullName: body.fullName,
        extension,
        random: randomBytes(6).toString("hex"),
      });
      const fields = {
        name: body.fullName,
        email: body.email,
        matricNumber: body.matricNumber,
        category: body.category,
        question: body.question,
        originalityConfirmedAt: now(),
      };
      const file = { objectKey, originalFilename: body.file.name, sizeBytes: body.file.size, contentType };

      let id: string;
      try {
        id = await db.transaction(async (tx) => {
          const existing = await tx
            .select({ id: goldenInkSubmissions.id, status: goldenInkSubmissions.status })
            .from(goldenInkSubmissions)
            .where(or(eq(goldenInkSubmissions.email, body.email), eq(goldenInkSubmissions.matricNumber, body.matricNumber)))
            .for("update");
          // One entry per person. An entry whose upload never finished is not an entry yet, so it is reused.
          if (existing.some((s) => s.status !== "pending_upload")) throw alreadySubmitted();

          let submissionId = existing[0]?.id;
          if (submissionId) {
            await tx.update(goldenInkSubmissions).set(fields).where(eq(goldenInkSubmissions.id, submissionId));
          } else {
            const [row] = await tx.insert(goldenInkSubmissions).values(fields).returning({ id: goldenInkSubmissions.id });
            submissionId = row!.id;
          }
          await tx
            .insert(goldenInkFiles)
            .values({ submissionId, kind: "essay", ...file })
            .onConflictDoUpdate({ target: [goldenInkFiles.submissionId, goldenInkFiles.kind], set: file });
          return submissionId;
        });
      } catch (err) {
        // Two unfinished entries, one holding this email and the other this matric number, or a race.
        if (uniqueViolation(err) !== null) throw alreadySubmitted();
        throw err;
      }

      const url = await store.presignUpload(objectKey, { contentType, expiresInSec: UPLOAD_URL_TTL_SEC });
      return { id, upload: { method: "PUT", url, headers: { "content-type": contentType } }, expiresInSec: UPLOAD_URL_TTL_SEC };
    });

    app.post("/api/golden-ink/submissions/:id/complete", async (request) => {
      if (!store) throw unavailable();
      const { id } = parseInput(idParams, request.params);

      const [row] = await db
        .select({
          status: goldenInkSubmissions.status,
          name: goldenInkSubmissions.name,
          email: goldenInkSubmissions.email,
          category: goldenInkSubmissions.category,
          question: goldenInkSubmissions.question,
          fileId: goldenInkFiles.id,
          objectKey: goldenInkFiles.objectKey,
        })
        .from(goldenInkSubmissions)
        .innerJoin(goldenInkFiles, and(eq(goldenInkFiles.submissionId, goldenInkSubmissions.id), eq(goldenInkFiles.kind, "essay")))
        .where(eq(goldenInkSubmissions.id, id));
      if (!row) throw notFound();
      // Asking twice (a retry after a dropped connection) is answered the same way.
      if (row.status !== "pending_upload") return { status: "received" };

      const object = await store.head(row.objectKey);
      if (!object || object.sizeBytes === 0) {
        throw new AppError(409, "upload_missing", "We did not receive your file. Please submit the form again.");
      }
      if (object.sizeBytes > GOLDEN_INK_MAX_FILE_BYTES) {
        await store.remove(row.objectKey).catch(() => undefined);
        throw new AppError(413, "file_too_large", `The file must be ${GOLDEN_INK_MAX_FILE_BYTES / 1024 / 1024} MB or smaller.`);
      }

      const updated = await db.transaction(async (tx) => {
        const done = await tx
          .update(goldenInkSubmissions)
          .set({ status: "received" })
          .where(and(eq(goldenInkSubmissions.id, id), eq(goldenInkSubmissions.status, "pending_upload")))
          .returning({ id: goldenInkSubmissions.id });
        if (done.length > 0) await tx.update(goldenInkFiles).set({ sizeBytes: object.sizeBytes }).where(eq(goldenInkFiles.id, row.fileId));
        return done.length > 0;
      });
      if (updated) {
        background.run("golden-ink received email", () =>
          mailer.send(goldenInkReceivedEmail({ to: row.email, name: row.name, category: GOLDEN_INK_CATEGORY_LABELS[row.category], question: row.question })),
        );
      }
      return { status: "received" };
    });
  };
}

const csvCell = (value: string | number) => {
  let s = String(value);
  // Names and file names are typed by entrants: stop a spreadsheet reading one as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The staff half, registered inside the signed-in scope: list, CSV export and file download. */
export function goldenInkAdminRoutes(deps: Pick<GoldenInkRouteDeps, "db" | "store">): FastifyPluginAsync {
  const { db, store } = deps;
  const guard = { preHandler: requireRole(...GOLDEN_INK_STAFF_ROLES) };

  const entries = () =>
    db
      .select({
        id: goldenInkSubmissions.id,
        name: goldenInkSubmissions.name,
        matricNumber: goldenInkSubmissions.matricNumber,
        email: goldenInkSubmissions.email,
        category: goldenInkSubmissions.category,
        question: goldenInkSubmissions.question,
        status: goldenInkSubmissions.status,
        submittedAt: goldenInkSubmissions.updatedAt,
        filename: goldenInkFiles.originalFilename,
        sizeBytes: goldenInkFiles.sizeBytes,
        objectKey: goldenInkFiles.objectKey,
      })
      .from(goldenInkSubmissions)
      .innerJoin(goldenInkFiles, and(eq(goldenInkFiles.submissionId, goldenInkSubmissions.id), eq(goldenInkFiles.kind, "essay")))
      // Entries whose upload never finished are not entries.
      .where(or(eq(goldenInkSubmissions.status, "received"), eq(goldenInkSubmissions.status, "reviewed"), eq(goldenInkSubmissions.status, "rejected")))
      .orderBy(asc(goldenInkSubmissions.category), asc(goldenInkSubmissions.updatedAt));

  return async (app) => {
    app.get("/api/admin/golden-ink/submissions", guard, async () => {
      const rows = await entries();
      return { submissions: rows.map(({ objectKey: _key, ...r }) => r) };
    });

    app.get("/api/admin/golden-ink/submissions.csv", guard, async (_request, reply) => {
      const rows = await entries();
      const header = ["Full name", "Matric number", "Email", "Category", "Question", "Status", "Submitted (UTC)", "File name", "File size (bytes)", "Storage key"];
      const lines = rows.map((r) =>
        [r.name, r.matricNumber, r.email, GOLDEN_INK_CATEGORY_LABELS[r.category], r.question, r.status, r.submittedAt.toISOString(), r.filename, r.sizeBytes, r.objectKey]
          .map(csvCell)
          .join(","),
      );
      void reply.header("content-type", "text/csv; charset=utf-8");
      void reply.header("content-disposition", 'attachment; filename="golden-ink-submissions.csv"');
      void reply.header("cache-control", "no-store");
      // BOM so Excel reads names as UTF-8.
      return `\uFEFF${[header.join(","), ...lines].join("\r\n")}\r\n`;
    });

    /** A short-lived link to one essay. */
    app.get("/api/admin/golden-ink/submissions/:id/file", guard, async (request) => {
      if (!store) throw unavailable();
      const { id } = parseInput(idParams, request.params);
      const [row] = await db
        .select({ objectKey: goldenInkFiles.objectKey, filename: goldenInkFiles.originalFilename, matricNumber: goldenInkSubmissions.matricNumber, status: goldenInkSubmissions.status })
        .from(goldenInkFiles)
        .innerJoin(goldenInkSubmissions, eq(goldenInkSubmissions.id, goldenInkFiles.submissionId))
        .where(and(eq(goldenInkFiles.submissionId, id), eq(goldenInkFiles.kind, "essay")));
      if (!row || row.status === "pending_upload") throw notFound();
      const filename = `${row.matricNumber.replace(/[^A-Z0-9]/g, "-")}-${row.filename}`;
      return { url: await store.presignDownload(row.objectKey, { filename, expiresInSec: DOWNLOAD_URL_TTL_SEC }), expiresInSec: DOWNLOAD_URL_TTL_SEC };
    });
  };
}
