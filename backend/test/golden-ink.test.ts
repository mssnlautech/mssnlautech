import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { essayObjectKey, GOLDEN_INK_MAX_FILE_BYTES } from "../src/domain/golden-ink";
import { loadEnv } from "../src/env";
import { createR2Store, type ObjectStore } from "../src/storage/r2";
import { GOOD_CAPTCHA, call, createSignedInUser, giveRole, makeApp, nextId, testEnv, type TestApp } from "./helpers";

const START = "/api/golden-ink/submissions";

/** An in-memory bucket: `objects` maps a key to the size "uploaded" to it. */
function fakeStore() {
  const objects = new Map<string, number>();
  const keyOf = (url: string) => decodeURIComponent(new URL(url).pathname.slice(1));
  const store: ObjectStore = {
    presignUpload: async (key) => `https://bucket.example/${key}?signed=put`,
    presignDownload: async (key, { filename }) => `https://bucket.example/${key}?signed=get&name=${encodeURIComponent(filename)}`,
    head: async (key) => (objects.has(key) ? { sizeBytes: objects.get(key)! } : null),
    remove: async (key) => void objects.delete(key),
    inspect: async () => {
      throw new Error("not used by Golden Ink");
    },
  };
  return { store, objects, upload: (url: string, size: number) => objects.set(keyOf(url), size) };
}

const bucket = fakeStore();
let t: TestApp;

beforeAll(async () => {
  t = await makeApp({ objectStore: bucket.store });
});
afterAll(async () => {
  await t.close();
});

const entry = (overrides: Record<string, unknown> = {}) => {
  const n = nextId();
  return {
    fullName: "Aisha Bello",
    matricNumber: `2024${String(100000 + n).padStart(6, "0")}`,
    email: `writer${n}@example.com`,
    category: "main",
    question: 2,
    confirmOriginal: true,
    file: { name: "My Essay.docx", size: 48_000 },
    turnstileToken: GOOD_CAPTCHA,
    ...overrides,
  };
};
const start = (body: Record<string, unknown>) => call(t, "POST", START, body);
const complete = (id: string) => call(t, "POST", `${START}/${id}/complete`, {});
const json = <T = Record<string, unknown>>(res: { body: string }) => JSON.parse(res.body) as T;
const code = (res: { body: string }) => json<{ error: { code: string } }>(res).error.code;
type Started = { id: string; upload: { method: string; url: string; headers: Record<string, string> } };

/** A whole entry: form accepted, file "uploaded", upload confirmed. */
async function submit(body = entry()) {
  const started = json<Started>(await start(body));
  bucket.upload(started.upload.url, body.file.size);
  expect((await complete(started.id)).statusCode).toBe(200);
  await t.settle();
  return { body, id: started.id };
}

describe("golden ink submission", () => {
  it("accepts an entry, hands out an upload URL and confirms the upload by email", async () => {
    const body = entry();
    const res = await start(body);
    expect(res.statusCode).toBe(200);
    const started = json<Started>(res);
    expect(started.upload.method).toBe("PUT");
    expect(started.upload.url).toContain(`golden-ink/2026/main/${body.matricNumber}-aisha-bello-`);
    expect(started.upload.url).toMatch(/\.docx\?/);
    expect(started.upload.headers["content-type"]).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");

    // Not an entry until the file is really there.
    expect(code(await complete(started.id))).toBe("upload_missing");
    expect(t.sent.some((m) => m.to === body.email)).toBe(false);

    bucket.upload(started.upload.url, 51_234);
    expect(json(await complete(started.id))).toMatchObject({ status: "received" });
    // A repeated confirmation is answered the same and sends nothing more.
    expect(json(await complete(started.id))).toMatchObject({ status: "received" });
    await t.settle();
    const mails = t.sent.filter((m) => m.to === body.email);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.text).toContain("Main (200 Level and above), question 2");
  });

  it("allows one entry per email and per matric number, in any spelling", async () => {
    const { body } = await submit();
    expect(code(await start(entry({ email: body.email.toUpperCase() })))).toBe("already_submitted");
    expect(code(await start(entry({ matricNumber: ` ${body.matricNumber.slice(0, 4)} ${body.matricNumber.slice(4)} ` })))).toBe("already_submitted");
  });

  it("lets an entrant start again when the first upload never finished", async () => {
    const body = entry();
    const first = json<Started>(await start(body));
    const second = json<Started>(await start({ ...body, question: 3, file: { name: "final.pdf", size: 90_000 } }));
    expect(second.id).toBe(first.id);
    expect(second.upload.url).not.toBe(first.upload.url);
    expect(second.upload.headers["content-type"]).toBe("application/pdf");
    // The abandoned upload no longer counts.
    bucket.upload(first.upload.url, 1000);
    expect(code(await complete(first.id))).toBe("upload_missing");
  });

  it("refuses bad input", async () => {
    const bad = async (overrides: Record<string, unknown>) => (await start(entry(overrides))).statusCode;
    expect(await bad({ confirmOriginal: false })).toBe(400);
    expect(await bad({ category: "staff" })).toBe(400);
    expect(await bad({ question: 4 })).toBe(400);
    expect(await bad({ matricNumber: "12" })).toBe(400);
    expect(await bad({ file: { name: "essay.exe", size: 100 } })).toBe(400);
    expect(await bad({ file: { name: "essay.pdf", size: GOLDEN_INK_MAX_FILE_BYTES + 1 } })).toBe(400);
    expect(code(await start(entry({ turnstileToken: "nope" })))).toBe("captcha_failed");
  });

  it("rejects and deletes an upload larger than the form declared it would be", async () => {
    const started = json<Started>(await start(entry()));
    bucket.upload(started.upload.url, GOLDEN_INK_MAX_FILE_BYTES + 1);
    const res = await complete(started.id);
    expect(res.statusCode).toBe(413);
    expect(bucket.objects.has(decodeURIComponent(new URL(started.upload.url).pathname.slice(1)))).toBe(false);
  });

  it("answers 503 when object storage is not configured", async () => {
    const bare = await makeApp();
    try {
      const res = await call(bare, "POST", START, entry());
      expect(res.statusCode).toBe(503);
      expect(code(res)).toBe("golden_ink_unavailable");
    } finally {
      await bare.close();
    }
  });
});

describe("golden ink staff export", () => {
  it("is for the organising offices only, and lists finished entries with a CSV and file links", async () => {
    const { body, id } = await submit(entry({ category: "main" }));
    const pending = json<Started>(await start(entry()));

    expect((await call(t, "GET", "/api/admin/golden-ink/submissions")).statusCode).toBe(401);
    const member = await createSignedInUser(t);
    expect((await call(t, "GET", "/api/admin/golden-ink/submissions", undefined, { cookie: member.cookie })).statusCode).toBe(403);

    await giveRole(t.db, member.body.matricNumber, "pro");
    const list = await call(t, "GET", "/api/admin/golden-ink/submissions", undefined, { cookie: member.cookie });
    expect(list.statusCode).toBe(200);
    const rows = json<{ submissions: Record<string, unknown>[] }>(list).submissions;
    const mine = rows.find((r) => r.id === id);
    expect(mine).toMatchObject({ name: body.fullName, matricNumber: body.matricNumber, email: body.email, category: "main", question: 2, status: "received", filename: "My Essay.docx" });
    expect(mine).not.toHaveProperty("objectKey");
    expect(rows.some((r) => r.id === pending.id)).toBe(false);

    const csv = await call(t, "GET", "/api/admin/golden-ink/submissions.csv", undefined, { cookie: member.cookie });
    expect(csv.statusCode).toBe(200);
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.body).toContain(`${body.fullName},${body.matricNumber},${body.email},Main (200 Level and above),2,received,`);

    const file = await call(t, "GET", `/api/admin/golden-ink/submissions/${id}/file`, undefined, { cookie: member.cookie });
    expect(json<{ url: string }>(file).url).toContain("signed=get");
    expect((await call(t, "GET", `/api/admin/golden-ink/submissions/${pending.id}/file`, undefined, { cookie: member.cookie })).statusCode).toBe(404);
  });

  it("lets the editor-in-chief (golden_ink_editor) read everything, but not a Dawrah organizer", async () => {
    const { body, id } = await submit();
    const get = (path: string, cookie: string) => call(t, "GET", path, undefined, { cookie });

    const organizer = await createSignedInUser(t);
    await giveRole(t.db, organizer.body.matricNumber, "dawrah_organizer");
    for (const path of ["/api/admin/golden-ink/submissions", "/api/admin/golden-ink/submissions.csv", `/api/admin/golden-ink/submissions/${id}/file`])
      expect((await get(path, organizer.cookie)).statusCode, path).toBe(403);

    const editor = await createSignedInUser(t);
    await giveRole(t.db, editor.body.matricNumber, "golden_ink_editor");
    const list = await get("/api/admin/golden-ink/submissions", editor.cookie);
    expect(list.statusCode).toBe(200);
    expect(json<{ submissions: { id: string }[] }>(list).submissions.some((r) => r.id === id)).toBe(true);
    const csv = await get("/api/admin/golden-ink/submissions.csv", editor.cookie);
    expect(csv.statusCode).toBe(200);
    expect(csv.body).toContain(`${body.fullName},${body.matricNumber},${body.email},`);
    const file = await get(`/api/admin/golden-ink/submissions/${id}/file`, editor.cookie);
    expect(file.statusCode).toBe(200);
    expect(json<{ url: string }>(file).url).toContain("signed=get");

    // The editor role opens nothing else.
    expect((await get("/api/admin/dawrah", editor.cookie)).statusCode).toBe(403);
    expect((await get("/api/admin/members?status=all", editor.cookie)).statusCode).toBe(403);
  });
});

describe("golden ink units", () => {
  it("builds a readable, safe object key", () => {
    expect(essayObjectKey({ category: "main", matricNumber: "ODL/21/0045", fullName: "Zaynab O'Bello-Ade", extension: "pdf", random: "abc123" })).toBe(
      "golden-ink/2026/main/ODL-21-0045-zaynab-o-bello-ade-abc123.pdf",
    );
  });

  it("signs R2 upload and download URLs without calling out", async () => {
    const store = createR2Store({ accountId: "a".repeat(32), accessKeyId: "k".repeat(32), secretAccessKey: "s".repeat(64), bucket: "golden-ink" });
    const put = new URL(await store.presignUpload("golden-ink/2026/main/x y.pdf", { contentType: "application/pdf", expiresInSec: 600 }));
    expect(put.origin + put.pathname).toBe(`https://${"a".repeat(32)}.r2.cloudflarestorage.com/golden-ink/golden-ink/2026/main/x%20y.pdf`);
    expect(put.searchParams.get("X-Amz-Expires")).toBe("600");
    expect(put.searchParams.get("X-Amz-SignedHeaders")).toBe("content-type;host");
    expect(put.searchParams.get("X-Amz-Signature")).toMatch(/^[a-f0-9]{64}$/);
    const get = new URL(await store.presignDownload("k.pdf", { filename: 'a"b.pdf', expiresInSec: 300 }));
    expect(get.searchParams.get("response-content-disposition")).toBe('attachment; filename="a_b.pdf"');
  });

  it("wants all four R2 variables or none", () => {
    const base = { ...process.env, ...Object.fromEntries(Object.entries(testEnv()).map(([k, v]) => [k, Array.isArray(v) ? v.join(",") : String(v)])) };
    expect(() => loadEnv({ ...base, R2_BUCKET: "golden-ink" })).toThrow(/R2_ACCOUNT_ID/);
    expect(loadEnv({ ...base, R2_BUCKET: "" }).R2_BUCKET).toBeUndefined();
  });
});

describe("golden ink export command", () => {
  it("writes a CSV with essay links and downloads each essay once", async () => {
    const { mkdtemp, readFile, readdir, rm } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { downloadEssays, essayLinks, goldenInkCsv, listGoldenInkEntries } = await import("../src/admin/golden-ink-export");

    const { body, id } = await submit(entry({ fullName: "Musa Ade", category: "main", file: { name: "=sum(1).pdf", size: 3 } }));
    const rows = (await listGoldenInkEntries(t.db)).filter((r) => r.id === id);
    expect(rows).toHaveLength(1);

    const links = await essayLinks(bucket.store, rows, new Date("2026-12-04T10:00:00Z"));
    expect(links.header).toBe("Essay link (works until 2026-12-11)");
    const csv = goldenInkCsv(rows, links);
    expect(csv.startsWith("﻿Full name,")).toBe(true);
    expect(csv).toContain(`Musa Ade,${body.matricNumber},${body.email},Main (200 Level and above),2,received,`);
    // A file name that looks like a formula is defused.
    expect(csv).toContain(",'=sum(1).pdf,");
    expect(csv).toContain("signed=get");

    const dir = await mkdtemp(join(tmpdir(), "golden-ink-"));
    try {
      const fetched: string[] = [];
      const fetchImpl = (async (url: string) => {
        fetched.push(url);
        return new Response("abc");
      }) as unknown as typeof fetch;
      expect(await downloadEssays(bucket.store, rows, dir, fetchImpl)).toEqual({ downloaded: 1, skipped: 0, failed: [] });
      const [file] = await readdir(join(dir, "main"));
      expect(file).toMatch(new RegExp(`^${body.matricNumber}-musa-ade-[a-f0-9]{12}\\.pdf$`));
      expect(await readFile(join(dir, "main", file!), "utf8")).toBe("abc");
      // A second run finds it already there.
      expect(await downloadEssays(bucket.store, rows, dir, fetchImpl)).toEqual({ downloaded: 0, skipped: 1, failed: [] });
      expect(fetched).toHaveLength(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("golden ink acceptance fee receipt (Freshers)", () => {
  type StartedBoth = Started & { uploads: { essay: Started["upload"]; admissionLetter: Started["upload"] | null } };
  const receipt = { name: "Screenshot 2026-12-20.PNG", size: 120_000 };

  it("needs the receipt from Freshers only; 200 Level and above need just the matric number", async () => {
    const fresher = await start(entry({ category: "freshers" }));
    expect(fresher.statusCode).toBe(400);
    expect(JSON.stringify(json(fresher))).toContain("admissionLetter");
    expect(JSON.stringify(json(fresher))).toContain("acceptance fee receipt");

    const main = json<StartedBoth>(await start(entry({ category: "main" })));
    expect(main.uploads.admissionLetter).toBeNull();
    // The form live until 25 Dec 2026 asked everyone for a document; 200 Level and above may still send one.
    const mainWithOne = json<StartedBoth>(await start(entry({ category: "main", admissionLetter: receipt })));
    expect(mainWithOne.uploads.admissionLetter).not.toBeNull();
  });

  it("lets Freshers leave out the matric number, but not 200 Level and above", async () => {
    const noMatric = (overrides: Record<string, unknown>) => ({ ...entry(overrides), matricNumber: "" });
    const main = await start(noMatric({ category: "main" }));
    expect(main.statusCode).toBe(400);
    expect(JSON.stringify(json(main))).toContain("matricNumber");

    const first = noMatric({ fullName: "Zainab Ola", category: "freshers", admissionLetter: receipt });
    const started = json<StartedBoth>(await start(first));
    expect(started.upload.url).toContain("golden-ink/2026/freshers/zainab-ola-");
    bucket.upload(started.upload.url, first.file.size);
    bucket.upload(started.uploads.admissionLetter!.url, receipt.size);
    expect((await complete(started.id)).statusCode).toBe(200);
    await t.settle();
    // Another Fresher without one (the field left out altogether) is a separate entrant; the email still allows one entry each.
    const { matricNumber: _blank, ...withoutField } = noMatric({ category: "freshers", admissionLetter: receipt });
    expect((await start(withoutField)).statusCode).toBe(200);
    expect(code(await start(first))).toBe("already_submitted");

    // Staff see no matric number, and the downloads are named after the entrant instead.
    const staff = await createSignedInUser(t);
    await giveRole(t.db, staff.body.matricNumber, "golden_ink_editor");
    const get = (path: string) => call(t, "GET", path, undefined, { cookie: staff.cookie });
    const rows = json<{ submissions: Record<string, unknown>[] }>(await get("/api/admin/golden-ink/submissions")).submissions;
    expect(rows.find((r) => r.id === started.id)).toMatchObject({ name: "Zainab Ola", matricNumber: null });
    const link = json<{ url: string }>(await get(`/api/admin/golden-ink/submissions/${started.id}/file`)).url;
    expect(link).toContain("name=zainab-ola-My%20Essay.docx");
    expect((await get("/api/admin/golden-ink/submissions.csv")).body).toContain(`Zainab Ola,,${first.email}`);
  });

  it("takes a screenshot of the receipt next to the essay, checks both arrived, and shows it to staff", async () => {
    const body = entry({ fullName: "Hauwa Musa", category: "freshers", admissionLetter: receipt });
    const started = json<StartedBoth>(await start(body));
    // The form already on the site reads `upload`; it is still the essay.
    expect(started.uploads.essay).toEqual(started.upload);
    const letter = started.uploads.admissionLetter!;
    expect(letter.url).toContain(`golden-ink/2026/freshers/${body.matricNumber}-hauwa-musa-`);
    expect(letter.url).toMatch(/-acceptance-receipt\.png\?/);
    expect(letter.headers["content-type"]).toBe("image/png");

    // The essay alone is not enough.
    bucket.upload(started.upload.url, 48_000);
    const missing = await complete(started.id);
    expect(code(missing)).toBe("upload_missing");
    expect(json<{ error: { message: string } }>(missing).error.message).toContain("acceptance fee receipt");
    bucket.upload(letter.url, 118_500);
    expect(json(await complete(started.id))).toMatchObject({ status: "received" });

    const staff = await createSignedInUser(t);
    await giveRole(t.db, staff.body.matricNumber, "golden_ink_editor");
    const get = (path: string) => call(t, "GET", path, undefined, { cookie: staff.cookie });
    const rows = json<{ submissions: Record<string, unknown>[] }>(await get("/api/admin/golden-ink/submissions")).submissions;
    const mine = rows.find((r) => r.id === started.id)!;
    expect(mine.admissionLetter).toEqual({ filename: "Screenshot 2026-12-20.PNG", sizeBytes: 118_500 });
    expect(mine).not.toHaveProperty("letterObjectKey");
    expect(rows.filter((r) => r.admissionLetter === null).length).toBeGreaterThan(0);

    const link = json<{ url: string }>(await get(`/api/admin/golden-ink/submissions/${started.id}/file?kind=admission_letter`)).url;
    expect(link).toMatch(/-acceptance-receipt\.png\?signed=get/);
    expect(json<{ url: string }>(await get(`/api/admin/golden-ink/submissions/${started.id}/file`)).url).toMatch(/\.docx\?signed=get/);
    expect((await get(`/api/admin/golden-ink/submissions/${started.id}/file?kind=first_draft`)).statusCode).toBe(400);
    const essayOnly = rows.find((r) => r.admissionLetter === null)!;
    expect((await get(`/api/admin/golden-ink/submissions/${essayOnly.id as string}/file?kind=admission_letter`)).statusCode).toBe(404);

    const csv = (await get("/api/admin/golden-ink/submissions.csv")).body;
    expect(csv.split("\r\n")[0]).toContain("Acceptance fee receipt file,Acceptance fee receipt storage key");
    expect(csv).toContain(",Screenshot 2026-12-20.PNG,golden-ink/2026/freshers/");
  });

  it("refuses a receipt that isn't an image or PDF, and forgets one from an unfinished try", async () => {
    const bad = await start(entry({ category: "freshers", admissionLetter: { name: "receipt.exe", size: 10 } }));
    expect(bad.statusCode).toBe(400);
    expect(JSON.stringify(json(bad))).toContain("admissionLetter.name");
    expect((await start(entry({ category: "freshers", admissionLetter: { name: "receipt.jpg", size: GOLDEN_INK_MAX_FILE_BYTES + 1 } }))).statusCode).toBe(400);

    // A 200 Level entrant's first try (the old form) sent a document and never finished; the retry sends none.
    const base = entry({ category: "main" });
    expect((await start({ ...base, admissionLetter: { name: "letter.pdf", size: 9_000 } })).statusCode).toBe(200);
    const retry = json<StartedBoth>(await start(base));
    expect(retry.uploads.admissionLetter).toBeNull();
    bucket.upload(retry.upload.url, 48_000);
    expect(json(await complete(retry.id))).toMatchObject({ status: "received" });
  });

  it("puts receipt links in the export CSV and saves the receipts with the essays", async () => {
    const { mkdtemp, readdir, rm } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { downloadEssays, essayLinks, goldenInkCsv, listGoldenInkEntries } = await import("../src/admin/golden-ink-export");

    const body = entry({ fullName: "Bisi Lawal", category: "freshers", admissionLetter: { name: "receipt.jpeg", size: 4 } });
    const started = json<StartedBoth>(await start(body));
    bucket.upload(started.upload.url, 3);
    bucket.upload(started.uploads.admissionLetter!.url, 4);
    expect((await complete(started.id)).statusCode).toBe(200);

    const rows = (await listGoldenInkEntries(t.db)).filter((r) => r.id === started.id);
    const links = await essayLinks(bucket.store, rows, new Date("2026-12-24T10:00:00Z"));
    expect(links.letterHeader).toBe("Acceptance fee receipt link (works until 2026-12-31)");
    const csv = goldenInkCsv(rows, links);
    expect(csv).toContain(`name=${encodeURIComponent(`${body.matricNumber}-acceptance-receipt-receipt.jpeg`)}`);

    const dir = await mkdtemp(join(tmpdir(), "golden-ink-"));
    try {
      const fetchImpl = (async () => new Response("abc")) as unknown as typeof fetch;
      expect(await downloadEssays(bucket.store, rows, dir, fetchImpl)).toEqual({ downloaded: 2, skipped: 0, failed: [] });
      const files = (await readdir(join(dir, "freshers"))).sort();
      expect(files).toHaveLength(2);
      expect(files.some((f) => f.endsWith("-acceptance-receipt.jpeg"))).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
