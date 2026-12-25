import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import {
  LIBRARY_MAX_FILE_BYTES,
  LIBRARY_UNVERIFIED_DOWNLOADS,
  levelOfCourse,
  libraryUploadSchema,
  likePattern,
  normaliseCourseCode,
  sniffMatches,
  uploaderDisplayName,
} from "../src/domain/library";
import { inspectStream, type ObjectStore } from "../src/storage/r2";
import { call, createSignedInUser, createVerifiedMember, giveRole, makeApp, nextId, type TestApp } from "./helpers";

/** An in-memory bucket holding real bytes, so the server's type check and hash run for real. */
function fakeStore() {
  const objects = new Map<string, Uint8Array>();
  const keyOf = (url: string) => decodeURIComponent(new URL(url).pathname.slice(1));
  const store: ObjectStore = {
    presignUpload: async (key) => `https://bucket.example/${key}?signed=put`,
    presignDownload: async (key, { filename }) => `https://bucket.example/${key}?signed=get&name=${encodeURIComponent(filename)}`,
    head: async (key) => (objects.has(key) ? { sizeBytes: objects.get(key)!.byteLength } : null),
    remove: async (key) => void objects.delete(key),
    inspect: async (key, opts) => {
      const bytes = objects.get(key);
      return bytes ? inspectStream(new Blob([bytes]).stream(), opts) : null;
    },
  };
  return { store, objects, upload: (url: string, bytes: Uint8Array) => objects.set(keyOf(url), bytes) };
}

const pdf = (text = "notes") => new TextEncoder().encode(`%PDF-1.7\n${text}\n%%EOF`);
const bucket = fakeStore();
let t: TestApp;

beforeAll(async () => {
  t = await makeApp({ objectStore: bucket.store });
});

afterAll(async () => {
  await t.close();
});

const json = <T = Record<string, unknown>>(res: { body: string }) => JSON.parse(res.body) as T;
const code = (res: { body: string }) => json<{ error: { code: string } }>(res).error.code;
type Started = { id: string; upload: { method: string; url: string; headers: Record<string, string> } };
type Listed = { materials: Record<string, unknown>[]; hasMore: boolean };

const material = (overrides: Record<string, unknown> = {}) => ({
  title: "Recursion and trees",
  courseCode: "csc301",
  courseTitle: "Data Structures",
  type: "notes",
  session: "2024/2025",
  semester: "first",
  file: { name: "Week 3 notes.pdf", size: 2_000 },
  ...overrides,
});

/** Starts an upload as `cookie`, puts `bytes` in the bucket and confirms it. */
async function share(cookie: string, bytes: Uint8Array = pdf(`unique ${nextId()}`), overrides: Record<string, unknown> = {}) {
  const started = await call(t, "POST", "/api/library/materials", material(overrides), { cookie });
  expect(started.statusCode, started.body).toBe(200);
  const { id, upload } = json<Started>(started);
  bucket.upload(upload.url, bytes);
  const done = await call(t, "POST", `/api/library/materials/${id}/complete`, {}, { cookie });
  return { id, upload, done };
}

async function reviewer() {
  const r = await createSignedInUser(t, { fullName: "Yusuf Adeyemi" });
  await giveRole(t.db, r.body.matricNumber as string, "library_reviewer");
  return r;
}

describe("library rules", () => {
  it("normalises course codes and reads the level from them", () => {
    expect(normaliseCourseCode("csc301")).toBe("CSC 301");
    expect(normaliseCourseCode(" mth-101 ")).toBe("MTH 101");
    expect(normaliseCourseCode("GNS 103a")).toBe("GNS 103A");
    expect(normaliseCourseCode("Computer Science")).toBeNull();
    expect(levelOfCourse("CSC 301")).toBe("300");
    expect(levelOfCourse("CSC 701")).toBeNull();
  });

  it("credits uploaders by first name and initial only", () => {
    expect(uploaderDisplayName("Aisha Bello Musa")).toBe("Aisha M.");
    expect(uploaderDisplayName("Aisha")).toBe("Aisha");
  });

  it("checks a file's first bytes against its extension", () => {
    expect(sniffMatches("pdf", pdf())).toBe(true);
    expect(sniffMatches("pdf", new TextEncoder().encode("<html><script>"))).toBe(false);
    expect(sniffMatches("png", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
    expect(sniffMatches("docx", new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBe(true);
    expect(sniffMatches("doc", new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBe(false);
  });

  it("validates an upload's details", () => {
    expect(libraryUploadSchema.safeParse(material()).success).toBe(true);
    expect(libraryUploadSchema.safeParse(material({ session: "2024/2026" })).success).toBe(false);
    expect(libraryUploadSchema.safeParse(material({ file: { name: "virus.exe", size: 10 } })).success).toBe(false);
    expect(libraryUploadSchema.safeParse(material({ file: { name: "big.pdf", size: LIBRARY_MAX_FILE_BYTES + 1 } })).success).toBe(false);
    expect(libraryUploadSchema.safeParse(material({ title: "<script>" })).success).toBe(false);
    expect(likePattern("100%_x")).toBe("%100\\%\\_x%");
  });
});

describe("materials library", () => {
  it("lets verified members share a file, which waits for review before anyone else sees it", async () => {
    const unverified = await createSignedInUser(t);
    const refused = await call(t, "POST", "/api/library/materials", material(), { cookie: unverified.cookie });
    expect(refused.statusCode).toBe(403);
    expect(code(refused)).toBe("member_not_verified");

    const member = await createVerifiedMember(t, { fullName: "Hauwa Ibrahim Musa" });
    const started = json<Started>(await call(t, "POST", "/api/library/materials", material(), { cookie: member.cookie }));
    expect(started.upload.url).toContain("library/csc-301/");
    expect(started.upload.headers["content-type"]).toBe("application/pdf");

    // Not there yet.
    const early = await call(t, "POST", `/api/library/materials/${started.id}/complete`, {}, { cookie: member.cookie });
    expect(code(early)).toBe("upload_missing");

    bucket.upload(started.upload.url, pdf("hauwa's notes"));
    const done = await call(t, "POST", `/api/library/materials/${started.id}/complete`, {}, { cookie: member.cookie });
    expect(json(done)).toEqual({ status: "pending", duplicateOf: null });

    const [row] = await t.db.select().from(schema.libraryMaterials).where(eq(schema.libraryMaterials.id, started.id));
    expect(row).toMatchObject({ courseCode: "CSC 301", level: "300", uploaderName: "Hauwa M.", status: "pending" });
    expect(row!.sha256).toMatch(/^[0-9a-f]{64}$/);

    const publicList = json<Listed>(await call(t, "GET", "/api/library/materials"));
    expect(publicList.materials.some((m) => m.id === started.id)).toBe(false);
    const mine = json<{ materials: { id: string; status: string }[] }>(await call(t, "GET", "/api/library/me/materials", undefined, { cookie: member.cookie }));
    expect(mine.materials.find((m) => m.id === started.id)?.status).toBe("pending");
  });

  it("refuses a file whose content isn't what its name says, and deletes it", async () => {
    const member = await createVerifiedMember(t);
    const started = json<Started>(await call(t, "POST", "/api/library/materials", material(), { cookie: member.cookie }));
    bucket.upload(started.upload.url, new TextEncoder().encode("<html><script>alert(1)</script></html>"));
    const res = await call(t, "POST", `/api/library/materials/${started.id}/complete`, {}, { cookie: member.cookie });
    expect(res.statusCode).toBe(415);
    expect(code(res)).toBe("file_type_mismatch");
    expect(bucket.objects.has(new URL(started.upload.url).pathname.slice(1))).toBe(false);
    expect(await t.db.select().from(schema.libraryMaterials).where(eq(schema.libraryMaterials.id, started.id))).toHaveLength(0);
  });

  it("refuses a file larger than the limit once it arrives", async () => {
    const member = await createVerifiedMember(t);
    const started = json<Started>(await call(t, "POST", "/api/library/materials", material(), { cookie: member.cookie }));
    const big = new Uint8Array(LIBRARY_MAX_FILE_BYTES + 1);
    big.set(pdf());
    bucket.upload(started.upload.url, big);
    const res = await call(t, "POST", `/api/library/materials/${started.id}/complete`, {}, { cookie: member.cookie });
    expect(res.statusCode).toBe(413);
  });

  it("puts uploads in a review queue for reviewers only; approved ones are listed publicly without private details", async () => {
    const member = await createVerifiedMember(t, { fullName: "Zainab Olaide Bakare" });
    const { id } = await share(member.cookie, pdf("past questions 2023"), { type: "past_question", title: "2023 exam paper", courseCode: "MTH 202", courseTitle: "Linear Algebra" });

    // A member without the role can't see the queue or review.
    expect((await call(t, "GET", "/api/admin/library/materials", undefined, { cookie: member.cookie })).statusCode).toBe(403);
    expect((await call(t, "POST", `/api/admin/library/materials/${id}/review`, { decision: "approve" }, { cookie: member.cookie })).statusCode).toBe(403);

    const staff = await reviewer();
    const queue = json<{ materials: Record<string, unknown>[]; counts: Record<string, number> }>(
      await call(t, "GET", "/api/admin/library/materials", undefined, { cookie: staff.cookie }),
    );
    const entry = queue.materials.find((m) => m.id === id)!;
    expect(entry).toMatchObject({ uploaderName: "Zainab Olaide Bakare", uploaderMatric: member.body.matricNumber, fileType: "pdf", status: "pending" });
    expect(queue.counts.pending).toBeGreaterThan(0);
    const file = json<{ url: string }>(await call(t, "GET", `/api/admin/library/materials/${id}/file`, undefined, { cookie: staff.cookie }));
    expect(file.url).toContain("name=MTH%20202%202023%20exam%20paper.pdf");

    // A rejection needs a reason.
    expect((await call(t, "POST", `/api/admin/library/materials/${id}/review`, { decision: "reject" }, { cookie: staff.cookie })).statusCode).toBe(400);
    const approved = await call(t, "POST", `/api/admin/library/materials/${id}/review`, { decision: "approve" }, { cookie: staff.cookie });
    expect(json(approved)).toEqual({ status: "approved" });
    expect(code(await call(t, "POST", `/api/admin/library/materials/${id}/review`, { decision: "approve" }, { cookie: staff.cookie }))).toBe("not_pending");

    const listed = json<Listed>(await call(t, "GET", "/api/library/materials?course=mth202&type=past_question"));
    const item = listed.materials.find((m) => m.id === id)!;
    expect(item).toMatchObject({ title: "2023 exam paper", courseCode: "MTH 202", level: "200", uploaderName: "Zainab B.", fileType: "pdf" });
    for (const hidden of ["objectKey", "originalFilename", "sha256", "uploaderId", "status"]) expect(item).not.toHaveProperty(hidden);
    expect(json<Listed>(await call(t, "GET", "/api/library/materials?q=linear")).materials.some((m) => m.id === id)).toBe(true);
    expect(json<Listed>(await call(t, "GET", "/api/library/materials?q=chemistry")).materials.some((m) => m.id === id)).toBe(false);

    const courses = json<{ courses: { code: string; title: string; materials: number }[] }>(await call(t, "GET", "/api/library/courses"));
    expect(courses.courses.find((c) => c.code === "MTH 202")).toEqual({ code: "MTH 202", title: "Linear Algebra", materials: 1 });

    const audit = await t.db.select().from(schema.auditLog).where(eq(schema.auditLog.targetId, id));
    expect(audit.map((a) => a.action)).toContain("library.material_reviewed");
  });

  it("tells the uploader and the reviewer when the same file is already shared for the course", async () => {
    const bytes = pdf("the same lecture slides");
    const first = await createVerifiedMember(t);
    await share(first.cookie, bytes, { courseCode: "PHY 101", courseTitle: "General Physics" });
    const second = await createVerifiedMember(t);
    const { id, done } = await share(second.cookie, bytes, { courseCode: "PHY 101", courseTitle: "General Physics", title: "Physics slides" });
    expect(json<{ duplicateOf: { title: string } | null }>(done).duplicateOf?.title).toBe("Recursion and trees");

    const staff = await reviewer();
    const queue = json<{ materials: { id: string; duplicateOf: string | null }[] }>(await call(t, "GET", "/api/admin/library/materials", undefined, { cookie: staff.cookie }));
    expect(queue.materials.find((m) => m.id === id)?.duplicateOf).toBe("Recursion and trees");
  });

  it("gives members who aren't verified a limited number of downloads; re-downloads and verified members are free", async () => {
    const uploader = await createVerifiedMember(t);
    const staff = await reviewer();
    const ids: string[] = [];
    for (let i = 0; i <= LIBRARY_UNVERIFIED_DOWNLOADS; i++) {
      const { id } = await share(uploader.cookie, pdf(`file ${i} ${nextId()}`), { courseCode: "CHM 111", courseTitle: "Chemistry" });
      await call(t, "POST", `/api/admin/library/materials/${id}/review`, { decision: "approve" }, { cookie: staff.cookie });
      ids.push(id);
    }

    expect((await call(t, "POST", `/api/library/materials/${ids[0]}/download`, {})).statusCode).toBe(401);

    const newcomer = await createSignedInUser(t);
    const first = json<{ url: string; allowance: { used: number; remaining: number } }>(
      await call(t, "POST", `/api/library/materials/${ids[0]}/download`, {}, { cookie: newcomer.cookie }),
    );
    expect(first.url).toContain("signed=get");
    expect(first.allowance).toMatchObject({ used: 1, remaining: LIBRARY_UNVERIFIED_DOWNLOADS - 1 });
    const again = json<{ allowance: { used: number } }>(await call(t, "POST", `/api/library/materials/${ids[0]}/download`, {}, { cookie: newcomer.cookie }));
    expect(again.allowance.used).toBe(1);

    for (const id of ids.slice(1, LIBRARY_UNVERIFIED_DOWNLOADS)) {
      expect((await call(t, "POST", `/api/library/materials/${id}/download`, {}, { cookie: newcomer.cookie })).statusCode).toBe(200);
    }
    const over = await call(t, "POST", `/api/library/materials/${ids[LIBRARY_UNVERIFIED_DOWNLOADS]}/download`, {}, { cookie: newcomer.cookie });
    expect(over.statusCode).toBe(403);
    expect(code(over)).toBe("download_limit_reached");

    const verified = await createVerifiedMember(t);
    for (const id of ids) expect((await call(t, "POST", `/api/library/materials/${id}/download`, {}, { cookie: verified.cookie })).statusCode).toBe(200);
    expect(json(await call(t, "GET", "/api/library/allowance", undefined, { cookie: verified.cookie }))).toMatchObject({ verified: true, limit: null });

    const [row] = await t.db.select({ n: schema.libraryMaterials.downloadsCount }).from(schema.libraryMaterials).where(eq(schema.libraryMaterials.id, ids[0]!));
    expect(row!.n).toBe(2);
  });

  it("hides others' unapproved files, lets uploaders delete their own, and lets reviewers take files down", async () => {
    const owner = await createVerifiedMember(t);
    const { id, upload } = await share(owner.cookie, pdf(`mine ${nextId()}`));
    const other = await createVerifiedMember(t);
    expect((await call(t, "POST", `/api/library/materials/${id}/download`, {}, { cookie: other.cookie })).statusCode).toBe(404);
    expect((await call(t, "POST", `/api/library/materials/${id}/download`, {}, { cookie: owner.cookie })).statusCode).toBe(200);
    expect((await call(t, "DELETE", `/api/library/me/materials/${id}`, undefined, { cookie: other.cookie })).statusCode).toBe(404);
    expect((await call(t, "DELETE", `/api/library/me/materials/${id}`, undefined, { cookie: owner.cookie })).statusCode).toBe(204);
    expect(bucket.objects.has(new URL(upload.url).pathname.slice(1))).toBe(false);

    const staff = await reviewer();
    const second = await share(owner.cookie, pdf(`another ${nextId()}`));
    await call(t, "POST", `/api/admin/library/materials/${second.id}/review`, { decision: "approve" }, { cookie: staff.cookie });
    expect((await call(t, "DELETE", `/api/admin/library/materials/${second.id}`, undefined, { cookie: owner.cookie })).statusCode).toBe(403);
    expect((await call(t, "DELETE", `/api/admin/library/materials/${second.id}`, undefined, { cookie: staff.cookie })).statusCode).toBe(204);
    expect(json<Listed>(await call(t, "GET", "/api/library/materials")).materials.some((m) => m.id === second.id)).toBe(false);
    const audit = await t.db.select().from(schema.auditLog).where(eq(schema.auditLog.targetId, second.id));
    expect(audit.map((a) => a.action)).toContain("library.material_removed");
  });

  it("shows a rejected upload's reason to its uploader", async () => {
    const owner = await createVerifiedMember(t);
    const { id } = await share(owner.cookie, pdf(`blurry ${nextId()}`));
    const staff = await reviewer();
    await call(t, "POST", `/api/admin/library/materials/${id}/review`, { decision: "reject", reason: "The photos are too blurry to read." }, { cookie: staff.cookie });
    const mine = json<{ materials: { id: string; status: string; rejectionReason: string | null }[] }>(
      await call(t, "GET", "/api/library/me/materials", undefined, { cookie: owner.cookie }),
    );
    expect(mine.materials.find((m) => m.id === id)).toMatchObject({ status: "rejected", rejectionReason: "The photos are too blurry to read." });
  });
});
