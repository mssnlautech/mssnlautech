import { mkdir, stat, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { and, asc, eq, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Database } from "../db";
import { goldenInkFiles, goldenInkSubmissions, isAdmissionLetter } from "../db/schema";
import { GOLDEN_INK_CATEGORY_LABELS } from "../domain/golden-ink";
import type { ObjectStore } from "../storage/r2";

// The Golden Ink entries for organisers: the list the staff routes serve, the CSV they and the
// export command produce, and the command's bulk download of the essays.

export type GoldenInkEntry = Awaited<ReturnType<typeof listGoldenInkEntries>>[number];

const letterFiles = alias(goldenInkFiles, "letter_files");

/** Every finished entry with its essay's (and acceptance fee receipt's) metadata, by category then submission time. */
export function listGoldenInkEntries(db: Pick<Database, "select">) {
  return (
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
        // Null for entries sent before the form asked for it.
        letterFilename: letterFiles.originalFilename,
        letterSizeBytes: letterFiles.sizeBytes,
        letterObjectKey: letterFiles.objectKey,
      })
      .from(goldenInkSubmissions)
      .innerJoin(goldenInkFiles, and(eq(goldenInkFiles.submissionId, goldenInkSubmissions.id), eq(goldenInkFiles.kind, "essay")))
      .leftJoin(letterFiles, and(eq(letterFiles.submissionId, goldenInkSubmissions.id), isAdmissionLetter(letterFiles.kind)))
      // Entries whose upload never finished are not entries.
      .where(ne(goldenInkSubmissions.status, "pending_upload"))
      .orderBy(asc(goldenInkSubmissions.category), asc(goldenInkSubmissions.updatedAt))
  );
}

const csvCell = (value: string | number) => {
  let s = String(value);
  // Names and file names are typed by entrants: stop a spreadsheet reading one as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export type GoldenInkLinks = { header: string; byId: Map<string, string>; letterHeader: string; letterById: Map<string, string> };

/**
 * The entries as CSV that opens cleanly in Excel and Google Sheets. `links` adds columns with a
 * download link per essay and per acceptance fee receipt, keyed by entry id.
 */
export function goldenInkCsv(rows: GoldenInkEntry[], links?: GoldenInkLinks) {
  const header = [
    "Full name",
    "Matric number",
    "Email",
    "Category",
    "Question",
    "Status",
    "Submitted (UTC)",
    "File name",
    "File size (bytes)",
    "Storage key",
    "Acceptance fee receipt file",
    "Acceptance fee receipt storage key",
  ];
  if (links) header.push(links.header, links.letterHeader);
  const lines = rows.map((r) => {
    const cells: (string | number)[] = [
      r.name,
      r.matricNumber,
      r.email,
      GOLDEN_INK_CATEGORY_LABELS[r.category],
      r.question,
      r.status,
      r.submittedAt.toISOString(),
      r.filename,
      r.sizeBytes,
      r.objectKey,
      r.letterFilename ?? "",
      r.letterObjectKey ?? "",
    ];
    if (links) cells.push(links.byId.get(r.id) ?? "", links.letterById.get(r.id) ?? "");
    return cells.map(csvCell).join(",");
  });
  // BOM so Excel reads names as UTF-8.
  return `\uFEFF${[header.map(csvCell).join(","), ...lines].join("\r\n")}\r\n`;
}

/** The longest a SigV4 presigned URL may live. */
export const LINK_TTL_SEC = 7 * 24 * 60 * 60;

/** A download link for every essay and acceptance fee receipt, valid for seven days. Signing is local: nothing is fetched. */
export async function essayLinks(store: ObjectStore, rows: GoldenInkEntry[], now: Date): Promise<GoldenInkLinks> {
  const byId = new Map<string, string>();
  const letterById = new Map<string, string>();
  for (const r of rows) {
    const matric = r.matricNumber.replace(/[^A-Z0-9]/g, "-");
    byId.set(r.id, await store.presignDownload(r.objectKey, { filename: `${matric}-${r.filename}`, expiresInSec: LINK_TTL_SEC }));
    if (r.letterObjectKey && r.letterFilename) {
      letterById.set(r.id, await store.presignDownload(r.letterObjectKey, { filename: `${matric}-acceptance-receipt-${r.letterFilename}`, expiresInSec: LINK_TTL_SEC }));
    }
  }
  const expires = new Date(now.getTime() + LINK_TTL_SEC * 1000).toISOString().slice(0, 10);
  return { header: `Essay link (works until ${expires})`, byId, letterHeader: `Acceptance fee receipt link (works until ${expires})`, letterById };
}

/**
 * Saves every essay and acceptance fee receipt under `dir/<category>/`, named like its storage key
 * (matric number, name, a random part; receipts end in "-acceptance-receipt", older entries'
 * admission letters in "-admission-letter"). A file already there
 * with the right size is skipped, so a re-run only fetches new entries. Returns how many files were
 * downloaded, skipped and failed.
 */
export async function downloadEssays(store: ObjectStore, rows: GoldenInkEntry[], dir: string, fetchImpl: typeof fetch = fetch) {
  const result = { downloaded: 0, skipped: 0, failed: [] as string[] };
  const files = rows.flatMap((r) => [
    { category: r.category, objectKey: r.objectKey, sizeBytes: r.sizeBytes },
    ...(r.letterObjectKey && r.letterSizeBytes !== null ? [{ category: r.category, objectKey: r.letterObjectKey, sizeBytes: r.letterSizeBytes }] : []),
  ]);
  for (const r of files) {
    const folder = join(dir, r.category);
    // Keys are built by the API from cleaned parts; basename keeps a stray one inside the folder anyway.
    const target = join(folder, basename(r.objectKey));
    const existing = await stat(target).catch(() => null);
    if (existing?.isFile() && existing.size === r.sizeBytes) {
      result.skipped++;
      continue;
    }
    try {
      const url = await store.presignDownload(r.objectKey, { filename: basename(r.objectKey), expiresInSec: 300 });
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const bytes = Buffer.from(await res.arrayBuffer());
      await mkdir(folder, { recursive: true });
      await writeFile(target, bytes, { mode: 0o600 });
      result.downloaded++;
    } catch {
      result.failed.push(basename(r.objectKey));
    }
  }
  return result;
}
