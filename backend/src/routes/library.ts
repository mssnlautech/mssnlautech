import { randomBytes } from "node:crypto";
import { and, count, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { AuditAction, writeAudit } from "../auth/audit";
import { requireRole, requireVerifiedMember } from "../auth/guards";
import { consume, limiterKey, policies } from "../auth/rate-limit";
import type { Database } from "../db";
import { libraryDownloads, libraryMaterials, members } from "../db/schema";
import {
  LIBRARY_FILE_TYPES,
  LIBRARY_MAX_FILE_BYTES,
  LIBRARY_PAGE_SIZE,
  LIBRARY_STATUSES,
  LIBRARY_UNVERIFIED_DOWNLOADS,
  SNIFF_BYTES,
  levelOfCourse,
  libraryExtension,
  libraryListQuery,
  libraryObjectKey,
  libraryReviewSchema,
  libraryUploadSchema,
  likePattern,
  sniffMatches,
  uploaderDisplayName,
  type LibraryExtension,
} from "../domain/library";
import type { Env } from "../env";
import { AppError, parseInput } from "../lib/errors";
import type { ObjectStore } from "../storage/r2";

export type LibraryRouteDeps = {
  env: Env;
  db: Database;
  /** null when object storage is not configured: file routes then answer 503. */
  store: ObjectStore | null;
};

/** Who reviews uploads: the Director of Studies, Academic directorate reviewers (granted at /organizer/library/access) and super admins. */
export const LIBRARY_REVIEW_ROLES = ["super_admin", "director_of_studies", "library_reviewer"] as const;

/** How long the browser has to upload after the details are accepted. */
const UPLOAD_URL_TTL_SEC = 15 * 60;
const DOWNLOAD_URL_TTL_SEC = 5 * 60;

const m = libraryMaterials;
const idParams = z.object({ id: z.uuid() });
const reviewQuery = z.object({
  status: z.enum(["pending", "approved", "rejected"]).default("pending"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});

const unavailable = () => new AppError(503, "library_unavailable", "The library isn't available right now. Please try again later.");
const notFound = () => new AppError(404, "not_found", "Not found.");

/** What anyone may see of an approved material. Never the storage key, the hash or who uploaded it beyond "Aisha M.". */
const publicColumns = {
  id: m.id,
  title: m.title,
  courseCode: m.courseCode,
  courseTitle: m.courseTitle,
  level: m.level,
  type: m.type,
  session: m.session,
  semester: m.semester,
  description: m.description,
  uploaderName: m.uploaderName,
  downloads: m.downloadsCount,
  sizeBytes: m.sizeBytes,
  originalFilename: m.originalFilename,
  approvedAt: m.reviewedAt,
};

type PublicRow = { originalFilename: string; approvedAt: Date | null } & Record<string, unknown>;
/** The original file name can carry a person's name, so only its type goes out. */
const toPublic = ({ originalFilename, approvedAt, ...r }: PublicRow) => ({
  ...r,
  fileType: libraryExtension(originalFilename),
  approvedAt: approvedAt?.toISOString() ?? null,
});

/** "CSC 301 Past questions 2023.pdf": a readable download name that says nothing about the uploader. */
const downloadName = (r: { courseCode: string; title: string; originalFilename: string }) => `${r.courseCode} ${r.title}.${libraryExtension(r.originalFilename)}`;

async function allowance(db: Database, memberId: string, verified: boolean) {
  if (verified) return { verified: true, limit: null, used: null, remaining: null };
  const [row] = await db.select({ n: count() }).from(libraryDownloads).where(eq(libraryDownloads.memberId, memberId));
  const used = row?.n ?? 0;
  return { verified: false, limit: LIBRARY_UNVERIFIED_DOWNLOADS, used, remaining: Math.max(0, LIBRARY_UNVERIFIED_DOWNLOADS - used) };
}

/** Public: approved titles and course list. No file, no account needed. */
export function libraryRoutes({ db }: Pick<LibraryRouteDeps, "db">): FastifyPluginAsync {
  return async (app) => {
    app.get("/api/library/materials", async (request) => {
      const query = parseInput(libraryListQuery, request.query);
      const where: SQL[] = [eq(m.status, "approved")];
      if (query.course) where.push(eq(m.courseCode, query.course));
      if (query.type) where.push(eq(m.type, query.type));
      if (query.level) where.push(eq(m.level, query.level));
      if (query.q) {
        const pattern = likePattern(query.q);
        where.push(or(ilike(m.title, pattern), ilike(m.courseCode, pattern), ilike(m.courseTitle, pattern))!);
      }
      const order = query.sort === "downloads" ? [desc(m.downloadsCount), desc(m.reviewedAt), desc(m.id)] : [desc(m.reviewedAt), desc(m.id)];
      // One extra row says whether there is another page, without counting everything.
      const rows = await db
        .select(publicColumns)
        .from(m)
        .where(and(...where))
        .orderBy(...order)
        .limit(LIBRARY_PAGE_SIZE + 1)
        .offset((query.page - 1) * LIBRARY_PAGE_SIZE);
      return {
        materials: rows.slice(0, LIBRARY_PAGE_SIZE).map(toPublic),
        page: query.page,
        pageSize: LIBRARY_PAGE_SIZE,
        hasMore: rows.length > LIBRARY_PAGE_SIZE,
      };
    });

    /** Courses that have approved materials, for the filter: code, the latest title given for it, and how many. */
    app.get("/api/library/courses", async () => {
      const rows = await db
        .select({
          code: m.courseCode,
          title: sql<string>`(array_agg(${m.courseTitle} order by ${m.reviewedAt} desc))[1]`,
          materials: count(),
        })
        .from(m)
        .where(eq(m.status, "approved"))
        .groupBy(m.courseCode)
        .orderBy(m.courseCode);
      return { courses: rows };
    });
  };
}

/** Signed-in members: download (verified freely, others up to the limit), upload (verified), their own uploads. */
export function libraryMemberRoutes({ env, db, store }: LibraryRouteDeps): FastifyPluginAsync {
  const key = (bucket: string, subject: string) => limiterKey(env.AUDIT_HMAC_SECRET, bucket, subject);

  return async (app) => {
    app.get("/api/library/allowance", async (request) => {
      const auth = request.auth!;
      return allowance(db, auth.memberId, auth.verificationStatus === "verified");
    });

    app.post("/api/library/materials/:id/download", async (request) => {
      if (!store) throw unavailable();
      const auth = request.auth!;
      const { id } = parseInput(idParams, request.params);
      const verified = auth.verificationStatus === "verified";

      const limit = await consume(db, [{ key: key("library:download", auth.memberId), policy: policies.libraryDownloadMember }]);
      if (!limit.allowed) throw new AppError(429, "rate_limited", "Too many downloads. Please wait a little before trying again.", limit.retryAfterSec);

      const material = await db.transaction(async (tx) => {
        // One member's downloads at a time, so two quick clicks can't both slip under the limit.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`library-download:${auth.memberId}`}, 0))`);
        const [row] = await tx
          .select({ id: m.id, status: m.status, uploaderId: m.uploaderId, objectKey: m.objectKey, courseCode: m.courseCode, title: m.title, originalFilename: m.originalFilename })
          .from(m)
          .where(eq(m.id, id));
        const own = row?.uploaderId === auth.memberId;
        // Others' materials only once approved; your own once the file is there. Anything else doesn't exist for you.
        if (!row || (row.status !== "approved" && !own) || row.status === "uploading") throw notFound();
        if (own) return row;

        const [already] = await tx
          .select({ id: libraryDownloads.id })
          .from(libraryDownloads)
          .where(and(eq(libraryDownloads.memberId, auth.memberId), eq(libraryDownloads.materialId, id)));
        if (already) return row; // downloading the same file again is free
        if (!verified) {
          const [used] = await tx.select({ n: count() }).from(libraryDownloads).where(eq(libraryDownloads.memberId, auth.memberId));
          if ((used?.n ?? 0) >= LIBRARY_UNVERIFIED_DOWNLOADS) {
            throw new AppError(
              403,
              "download_limit_reached",
              `You've used your ${LIBRARY_UNVERIFIED_DOWNLOADS} downloads. Once an admin verifies your membership, downloads are unlimited.`,
            );
          }
        }
        await tx.insert(libraryDownloads).values({ materialId: id, memberId: auth.memberId });
        await tx.update(m).set({ downloadsCount: sql`${m.downloadsCount} + 1` }).where(eq(m.id, id));
        return row;
      });

      const url = await store.presignDownload(material.objectKey, { filename: downloadName(material), expiresInSec: DOWNLOAD_URL_TTL_SEC });
      return { url, allowance: await allowance(db, auth.memberId, verified) };
    });

    app.post("/api/library/materials", { preHandler: requireVerifiedMember }, async (request) => {
      if (!store) throw unavailable();
      const auth = request.auth!;
      const body = parseInput(libraryUploadSchema, request.body);

      const limit = await consume(db, [{ key: key("library:upload", auth.memberId), policy: policies.libraryUploadMember }]);
      if (!limit.allowed) throw new AppError(429, "rate_limited", "You've shared a lot today. Please try again tomorrow.", limit.retryAfterSec);

      const extension = libraryExtension(body.file.name) as LibraryExtension;
      const contentType = LIBRARY_FILE_TYPES[extension];
      const objectKey = libraryObjectKey({ courseCode: body.courseCode, random: randomBytes(12).toString("hex"), extension });
      const [row] = await db
        .insert(m)
        .values({
          uploaderId: auth.memberId,
          uploaderName: uploaderDisplayName(auth.profile.fullName),
          title: body.title,
          courseCode: body.courseCode,
          courseTitle: body.courseTitle,
          level: levelOfCourse(body.courseCode),
          type: body.type,
          session: body.session ?? null,
          semester: body.semester ?? null,
          description: body.description || null,
          objectKey,
          originalFilename: body.file.name,
          contentType,
          sizeBytes: body.file.size,
        })
        .returning({ id: m.id });

      const url = await store.presignUpload(objectKey, { contentType, expiresInSec: UPLOAD_URL_TTL_SEC });
      return { id: row!.id, upload: { method: "PUT", url, headers: { "content-type": contentType } }, expiresInSec: UPLOAD_URL_TTL_SEC };
    });

    /** After the browser's upload: check the file is really there and really the type it claims, then queue it for review. */
    app.post("/api/library/materials/:id/complete", async (request) => {
      if (!store) throw unavailable();
      const auth = request.auth!;
      const { id } = parseInput(idParams, request.params);
      const [row] = await db
        .select({ status: m.status, objectKey: m.objectKey, courseCode: m.courseCode, originalFilename: m.originalFilename })
        .from(m)
        .where(and(eq(m.id, id), eq(m.uploaderId, auth.memberId)));
      if (!row) throw notFound();
      // Asking twice (a retry after a dropped connection) gets the same answer.
      if (row.status !== "uploading") return { status: row.status, duplicateOf: null };

      let file;
      try {
        file = await store.inspect(row.objectKey, { headBytes: SNIFF_BYTES, maxBytes: LIBRARY_MAX_FILE_BYTES });
      } catch (err) {
        if (err instanceof Error && err.message === "object is larger than allowed") {
          await store.remove(row.objectKey).catch(() => undefined);
          throw new AppError(413, "file_too_large", `The file must be ${LIBRARY_MAX_FILE_BYTES / 1024 / 1024} MB or smaller.`);
        }
        throw unavailable();
      }
      if (!file || file.sizeBytes === 0) throw new AppError(409, "upload_missing", "We didn't receive your file. Please try the upload again.");

      if (!sniffMatches(libraryExtension(row.originalFilename) as LibraryExtension, file.head)) {
        // Not what its name says (a renamed page or program): nobody should ever download it.
        await store.remove(row.objectKey).catch(() => undefined);
        await db.delete(m).where(eq(m.id, id));
        throw new AppError(415, "file_type_mismatch", "That file isn't a real PDF, Word, PowerPoint or image file. Please upload the original.");
      }

      await db
        .update(m)
        .set({ status: "pending", sizeBytes: file.sizeBytes, sha256: file.sha256 })
        .where(and(eq(m.id, id), eq(m.status, "uploading")));

      // The same file already shared for this course: the upload still goes to review, and the uploader is told.
      const [duplicate] = await db
        .select({ id: m.id, title: m.title, status: m.status })
        .from(m)
        .where(and(eq(m.courseCode, row.courseCode), eq(m.sha256, file.sha256), inArray(m.status, ["pending", "approved"]), sql`${m.id} <> ${id}`))
        .orderBy(m.createdAt)
        .limit(1);
      return { status: "pending", duplicateOf: duplicate ?? null };
    });

    app.get("/api/library/me/materials", async (request) => {
      const auth = request.auth!;
      const rows = await db
        .select({
          id: m.id,
          title: m.title,
          courseCode: m.courseCode,
          courseTitle: m.courseTitle,
          type: m.type,
          status: m.status,
          rejectionReason: m.rejectionReason,
          downloads: m.downloadsCount,
          sizeBytes: m.sizeBytes,
          originalFilename: m.originalFilename,
          createdAt: m.createdAt,
        })
        .from(m)
        .where(eq(m.uploaderId, auth.memberId))
        .orderBy(desc(m.createdAt));
      return { materials: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })) };
    });

    app.delete("/api/library/me/materials/:id", async (request, reply) => {
      if (!store) throw unavailable();
      const auth = request.auth!;
      const { id } = parseInput(idParams, request.params);
      const [row] = await db.select({ objectKey: m.objectKey }).from(m).where(and(eq(m.id, id), eq(m.uploaderId, auth.memberId)));
      if (!row) throw notFound();
      // The file first: if storage fails, the row stays and the member can try again.
      await store.remove(row.objectKey);
      await db.delete(m).where(eq(m.id, id));
      return reply.status(204).send();
    });
  };
}

/** Reviewers: the queue, each file, approve or reject, and taking a file down. */
export function libraryAdminRoutes({ env, db, store }: LibraryRouteDeps): FastifyPluginAsync {
  const guard = { preHandler: requireRole(...LIBRARY_REVIEW_ROLES) };

  return async (app) => {
    app.get("/api/admin/library/materials", guard, async (request) => {
      const query = parseInput(reviewQuery, request.query);
      const duplicateOf = sql<string | null>`(
        select d.title from ${m} d
        where d.course_code = ${m.courseCode} and d.sha256 = ${m.sha256} and d.id <> ${m.id}
          and d.status in ('pending', 'approved')
        order by d.created_at limit 1
      )`;
      const rows = await db
        .select({
          id: m.id,
          title: m.title,
          courseCode: m.courseCode,
          courseTitle: m.courseTitle,
          level: m.level,
          type: m.type,
          session: m.session,
          semester: m.semester,
          description: m.description,
          status: m.status,
          rejectionReason: m.rejectionReason,
          sizeBytes: m.sizeBytes,
          originalFilename: m.originalFilename,
          downloads: m.downloadsCount,
          createdAt: m.createdAt,
          reviewedAt: m.reviewedAt,
          uploaderName: members.fullName,
          uploaderMatric: members.matricNumber,
          duplicateOf,
        })
        .from(m)
        .leftJoin(members, eq(members.id, m.uploaderId))
        .where(eq(m.status, query.status))
        // Oldest first in the queue (first come, first reviewed); newest first otherwise.
        .orderBy(query.status === "pending" ? m.createdAt : desc(m.reviewedAt), m.id)
        .limit(LIBRARY_PAGE_SIZE + 1)
        .offset((query.page - 1) * LIBRARY_PAGE_SIZE);

      const counts = Object.fromEntries(LIBRARY_STATUSES.filter((s) => s !== "uploading").map((s) => [s, 0])) as Record<string, number>;
      const totals = await db.select({ status: m.status, n: count() }).from(m).groupBy(m.status);
      for (const t of totals) if (t.status in counts) counts[t.status] = t.n;

      return {
        materials: rows.slice(0, LIBRARY_PAGE_SIZE).map((r) => ({
          ...r,
          fileType: libraryExtension(r.originalFilename),
          createdAt: r.createdAt.toISOString(),
          reviewedAt: r.reviewedAt?.toISOString() ?? null,
        })),
        counts,
        page: query.page,
        hasMore: rows.length > LIBRARY_PAGE_SIZE,
      };
    });

    app.get("/api/admin/library/materials/:id/file", guard, async (request) => {
      if (!store) throw unavailable();
      const { id } = parseInput(idParams, request.params);
      const [row] = await db.select({ objectKey: m.objectKey, status: m.status, courseCode: m.courseCode, title: m.title, originalFilename: m.originalFilename }).from(m).where(eq(m.id, id));
      if (!row || row.status === "uploading") throw notFound();
      return { url: await store.presignDownload(row.objectKey, { filename: downloadName(row), expiresInSec: DOWNLOAD_URL_TTL_SEC }) };
    });

    app.post("/api/admin/library/materials/:id/review", guard, async (request) => {
      const actor = request.auth!;
      const { id } = parseInput(idParams, request.params);
      const body = parseInput(libraryReviewSchema, request.body);

      const done = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(m)
          .set({
            status: body.decision === "approve" ? "approved" : "rejected",
            rejectionReason: body.decision === "reject" ? body.reason : null,
            reviewedBy: actor.memberId,
            reviewedAt: new Date(),
          })
          .where(and(eq(m.id, id), eq(m.status, "pending")))
          .returning({ id: m.id, title: m.title, courseCode: m.courseCode });
        if (!row) return false;
        await writeAudit(tx, env.AUDIT_HMAC_SECRET, request.clientIp, {
          actorMemberId: actor.memberId,
          action: AuditAction.libraryMaterialReviewed,
          targetType: "library_material",
          targetId: row.id,
          detail: { decision: body.decision, courseCode: row.courseCode, title: row.title },
        });
        return true;
      });
      if (!done) throw new AppError(409, "not_pending", "That material has already been reviewed, or it no longer exists.");
      return { status: body.decision === "approve" ? "approved" : "rejected" };
    });

    /** Takes a material down for good (a wrong or copyrighted file found after approval). */
    app.delete("/api/admin/library/materials/:id", guard, async (request, reply) => {
      if (!store) throw unavailable();
      const actor = request.auth!;
      const { id } = parseInput(idParams, request.params);
      const [row] = await db.select({ objectKey: m.objectKey, title: m.title, courseCode: m.courseCode }).from(m).where(eq(m.id, id));
      if (!row) throw notFound();
      await store.remove(row.objectKey);
      await db.transaction(async (tx) => {
        await tx.delete(m).where(eq(m.id, id));
        await writeAudit(tx, env.AUDIT_HMAC_SECRET, request.clientIp, {
          actorMemberId: actor.memberId,
          action: AuditAction.libraryMaterialRemoved,
          targetType: "library_material",
          targetId: id,
          detail: { courseCode: row.courseCode, title: row.title },
        });
      });
      return reply.status(204).send();
    });
  };
}
