import { randomBytes } from "node:crypto";
import { and, eq, or } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { goldenInkCsv, listGoldenInkEntries } from "../admin/golden-ink-export";
import { goldenInkReceivedEmail } from "../auth/emails";
import { requireRole } from "../auth/guards";
import type { Background, Mailer } from "../auth/mailer";
import { consume, limiterKey, policies } from "../auth/rate-limit";
import type { TurnstileVerifier } from "../auth/turnstile";
import type { Database } from "../db";
import { goldenInkFiles, goldenInkSubmissions, isAdmissionLetter } from "../db/schema";
import {
  GOLDEN_INK_CATEGORY_LABELS,
  GOLDEN_INK_DEADLINE,
  GOLDEN_INK_FILE_TYPES,
  GOLDEN_INK_LETTER_TYPES,
  GOLDEN_INK_MAX_FILE_BYTES,
  entrantLabel,
  essayObjectKey,
  fileExtension,
  goldenInkSubmissionSchema,
  requireFreshersReceipt,
  requireMatricNumber,
  type GoldenInkExtension,
  type GoldenInkLetterExtension,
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

/** Offices that may read and export the entries, and the editor-in-chief (granted at /organizer/golden-ink/access). */
export const GOLDEN_INK_STAFF_ROLES = ["super_admin", "pro", "general_secretary", "golden_ink_editor"] as const;

/** How long the browser has to upload after the form is accepted. */
const UPLOAD_URL_TTL_SEC = 10 * 60;
const DOWNLOAD_URL_TTL_SEC = 5 * 60;

const startBody = goldenInkSubmissionSchema.extend({ turnstileToken: z.string().max(2048).optional() }).superRefine(requireFreshersReceipt).superRefine(requireMatricNumber);
const idParams = z.object({ id: z.uuid() });
const fileQuery = z.object({ kind: z.enum(["essay", "admission_letter"]).default("essay") });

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
      const letter = body.admissionLetter
        ? (() => {
            const ext = fileExtension(body.admissionLetter.name) as GoldenInkLetterExtension;
            return {
              objectKey: essayObjectKey({
                category: body.category,
                matricNumber: body.matricNumber,
                fullName: body.fullName,
                extension: ext,
                random: randomBytes(6).toString("hex"),
                suffix: "acceptance-receipt",
              }),
              originalFilename: body.admissionLetter.name,
              sizeBytes: body.admissionLetter.size,
              contentType: GOLDEN_INK_LETTER_TYPES[ext],
            };
          })()
        : null;

      let id: string;
      try {
        id = await db.transaction(async (tx) => {
          const existing = await tx
            .select({ id: goldenInkSubmissions.id, status: goldenInkSubmissions.status })
            .from(goldenInkSubmissions)
            .where(
              body.matricNumber
                ? or(eq(goldenInkSubmissions.email, body.email), eq(goldenInkSubmissions.matricNumber, body.matricNumber))
                : eq(goldenInkSubmissions.email, body.email),
            )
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
          if (letter) {
            await tx
              .insert(goldenInkFiles)
              .values({ submissionId, kind: "admission_letter", ...letter })
              .onConflictDoUpdate({ target: [goldenInkFiles.submissionId, goldenInkFiles.kind], set: letter });
          } else {
            // A retry without a letter: drop one left from an earlier, unfinished try.
            await tx.delete(goldenInkFiles).where(and(eq(goldenInkFiles.submissionId, submissionId), isAdmissionLetter(goldenInkFiles.kind)));
          }
          return submissionId;
        });
      } catch (err) {
        // Two unfinished entries, one holding this email and the other this matric number, or a race.
        if (uniqueViolation(err) !== null) throw alreadySubmitted();
        throw err;
      }

      const upload = { method: "PUT", url: await store.presignUpload(objectKey, { contentType, expiresInSec: UPLOAD_URL_TTL_SEC }), headers: { "content-type": contentType } };
      const letterUpload = letter
        ? {
            method: "PUT",
            url: await store.presignUpload(letter.objectKey, { contentType: letter.contentType, expiresInSec: UPLOAD_URL_TTL_SEC }),
            headers: { "content-type": letter.contentType },
          }
        : null;
      // `upload` (the essay) stays for the form already on the site; the new form reads `uploads`.
      return { id, upload, uploads: { essay: upload, admissionLetter: letterUpload }, expiresInSec: UPLOAD_URL_TTL_SEC };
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

      const [letter] = await db
        .select({ id: goldenInkFiles.id, objectKey: goldenInkFiles.objectKey })
        .from(goldenInkFiles)
        .where(and(eq(goldenInkFiles.submissionId, id), isAdmissionLetter(goldenInkFiles.kind)));
      const letterObject = letter ? await store.head(letter.objectKey) : null;
      if (letter && (!letterObject || letterObject.sizeBytes === 0)) {
        throw new AppError(409, "upload_missing", "We did not receive your acceptance fee receipt. Please submit the form again.");
      }
      if (letter && letterObject && letterObject.sizeBytes > GOLDEN_INK_MAX_FILE_BYTES) {
        await store.remove(letter.objectKey).catch(() => undefined);
        throw new AppError(413, "file_too_large", `The acceptance fee receipt must be ${GOLDEN_INK_MAX_FILE_BYTES / 1024 / 1024} MB or smaller.`);
      }

      const updated = await db.transaction(async (tx) => {
        const done = await tx
          .update(goldenInkSubmissions)
          .set({ status: "received" })
          .where(and(eq(goldenInkSubmissions.id, id), eq(goldenInkSubmissions.status, "pending_upload")))
          .returning({ id: goldenInkSubmissions.id });
        if (done.length > 0) {
          await tx.update(goldenInkFiles).set({ sizeBytes: object.sizeBytes }).where(eq(goldenInkFiles.id, row.fileId));
          if (letter && letterObject) await tx.update(goldenInkFiles).set({ sizeBytes: letterObject.sizeBytes }).where(eq(goldenInkFiles.id, letter.id));
        }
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

/** The staff half, registered inside the signed-in scope: list, CSV export and file download. */
export function goldenInkAdminRoutes(deps: Pick<GoldenInkRouteDeps, "db" | "store">): FastifyPluginAsync {
  const { db, store } = deps;
  const guard = { preHandler: requireRole(...GOLDEN_INK_STAFF_ROLES) };

  return async (app) => {
    app.get("/api/admin/golden-ink/submissions", guard, async () => {
      const rows = await listGoldenInkEntries(db);
      return {
        submissions: rows.map(({ objectKey: _key, letterObjectKey: _letterKey, letterFilename, letterSizeBytes, ...r }) => ({
          ...r,
          admissionLetter: letterFilename !== null && letterSizeBytes !== null ? { filename: letterFilename, sizeBytes: letterSizeBytes } : null,
        })),
      };
    });

    app.get("/api/admin/golden-ink/submissions.csv", guard, async (_request, reply) => {
      const rows = await listGoldenInkEntries(db);
      void reply.header("content-type", "text/csv; charset=utf-8");
      void reply.header("content-disposition", 'attachment; filename="golden-ink-submissions.csv"');
      void reply.header("cache-control", "no-store");
      return goldenInkCsv(rows);
    });

    /** A short-lived link to one entry's essay, or (?kind=admission_letter) its acceptance fee receipt. */
    app.get("/api/admin/golden-ink/submissions/:id/file", guard, async (request) => {
      if (!store) throw unavailable();
      const { id } = parseInput(idParams, request.params);
      const { kind } = parseInput(fileQuery, request.query);
      const [row] = await db
        .select({
          objectKey: goldenInkFiles.objectKey,
          filename: goldenInkFiles.originalFilename,
          matricNumber: goldenInkSubmissions.matricNumber,
          name: goldenInkSubmissions.name,
          status: goldenInkSubmissions.status,
        })
        .from(goldenInkFiles)
        .innerJoin(goldenInkSubmissions, eq(goldenInkSubmissions.id, goldenInkFiles.submissionId))
        .where(and(eq(goldenInkFiles.submissionId, id), kind === "essay" ? eq(goldenInkFiles.kind, "essay") : isAdmissionLetter(goldenInkFiles.kind)));
      if (!row || row.status === "pending_upload") throw notFound();
      const filename = `${entrantLabel(row)}-${row.filename}`;
      return { url: await store.presignDownload(row.objectKey, { filename, expiresInSec: DOWNLOAD_URL_TTL_SEC }), expiresInSec: DOWNLOAD_URL_TTL_SEC };
    });
  };
}
