import { and, eq, inArray } from "drizzle-orm";
import { AuditAction, writeAudit } from "../auth/audit";
import type { Database } from "../db";
import { dawrahAttendance, dawrahAttendees, dawrahDays } from "../db/schema";
import { DAWRAH_MIN_DAYS, dawrahCsvAttendeeRowSchema, dawrahPhoneSchema } from "../domain/dawrah";
import { AppError } from "../lib/errors";
import { syncDawrahCertificates, type DawrahAttendeeSummary } from "./service";

// CSV parsing, import from Day 1 (or any day's) external spreadsheets, and CSV export.

/** RFC-4180 CSV parser supporting UTF-8 BOM, quoted values, escaped quotes, and CRLF/LF. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.trim() !== "")) rows.push(row);
  }
  return rows;
}

const normaliseHeader = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const NAME_HEADERS = new Set(["official name", "full name", "fullname", "name", "participant name", "attendee name"]);
const EMAIL_HEADERS = new Set(["gmail", "gmail address", "email", "email address", "e mail", "mail"]);
const PHONE_HEADERS = new Set(["phone", "phone number", "phonenumber", "whatsapp", "whatsapp number", "mobile", "mobile number", "tel", "telephone"]);

function findColumn(headers: string[], exact: Set<string>, fallbackIncludes: string[]) {
  const normed = headers.map(normaliseHeader);
  const exactIdx = normed.findIndex((h) => exact.has(h));
  if (exactIdx !== -1) return exactIdx;
  return normed.findIndex((h) => fallbackIncludes.some((token) => h.includes(token)));
}

export type ParsedDawrahRow = {
  officialName: string;
  email: string;
  phoneNumber: string | null;
};

export type CsvImportSkip = {
  rowNumber: number;
  reason: string;
};

export function parseDawrahCsv(csvText: string) {
  const rows = parseCsv(csvText);
  if (rows.length < 2) {
    throw new AppError(400, "empty_csv", "The CSV must have a header row and at least one attendee row.");
  }

  const headers = rows[0]!;
  const nameIdx = findColumn(headers, NAME_HEADERS, ["official name", "full name"]);
  const emailIdx = findColumn(headers, EMAIL_HEADERS, ["gmail", "email"]);
  const phoneIdx = findColumn(headers, PHONE_HEADERS, ["phone", "whatsapp", "mobile"]);

  const missing: string[] = [];
  if (nameIdx === -1) missing.push("Official Name");
  if (emailIdx === -1) missing.push("Gmail / Email");
  if (missing.length > 0) {
    throw new AppError(
      400,
      "invalid_csv_headers",
      `Could not find column(s): ${missing.join(", ")}. Make sure the header row includes Official Name and Gmail (or Email).`,
    );
  }

  const validByEmail = new Map<string, ParsedDawrahRow>();
  const skipped: CsvImportSkip[] = [];
  const warnings: CsvImportSkip[] = [];
  let duplicatesInFile = 0;

  for (let i = 1; i < rows.length; i++) {
    const raw = rows[i]!;
    const candidate = {
      officialName: raw[nameIdx] ?? "",
      email: raw[emailIdx] ?? "",
      phoneNumber: phoneIdx === -1 ? "" : raw[phoneIdx] ?? "",
    };
    const parsed = dawrahCsvAttendeeRowSchema.safeParse(candidate);
    if (!parsed.success) {
      const reason = parsed.error.issues[0]?.message ?? "Invalid row";
      skipped.push({ rowNumber: i + 1, reason });
      continue;
    }
    if (candidate.phoneNumber && !dawrahPhoneSchema.safeParse(candidate.phoneNumber).success) {
      warnings.push({ rowNumber: i + 1, reason: "Phone number was not recognised; imported without it." });
    }
    if (validByEmail.has(parsed.data.email)) {
      duplicatesInFile++;
    }
    validByEmail.set(parsed.data.email, parsed.data);
  }

  return {
    rows: [...validByEmail.values()],
    skipped,
    warnings,
    duplicatesInFile,
    totalDataRows: rows.length - 1,
  };
}

export type DawrahImportResult = {
  dayNumber: number;
  imported: number;
  alreadyPresent: number;
  newAttendees: number;
  duplicatesInFile: number;
  skipped: CsvImportSkip[];
  warnings: CsvImportSkip[];
};

/** Attendees per batch. Keeps each statement well under Postgres's parameter limit. */
const IMPORT_CHUNK = 500;

export async function importDawrahAttendees(
  db: Database,
  input: {
    dayNumber: number;
    rows: ParsedDawrahRow[];
    duplicatesInFile?: number;
    skipped?: CsvImportSkip[];
    warnings?: CsvImportSkip[];
    markedBy?: string | null;
    auditSecret?: string;
    clientIp?: string;
    now?: Date;
  },
): Promise<DawrahImportResult> {
  const now = input.now ?? new Date();
  let imported = 0;
  let alreadyPresent = 0;
  let newAttendees = 0;

  await db.transaction(async (tx) => {
    const [day] = await tx.select({ dayNumber: dawrahDays.dayNumber }).from(dawrahDays).where(eq(dawrahDays.dayNumber, input.dayNumber));
    if (!day) {
      throw new AppError(404, "not_found", "Dawrah day not found.");
    }

    // Set-based, a chunk at a time: a few queries per chunk instead of several per row, so a
    // whole day's sheet finishes well inside the request time limit.
    const unique = [...new Map(input.rows.map((r) => [r.email, r])).values()];
    for (let start = 0; start < unique.length; start += IMPORT_CHUNK) {
      const chunk = unique.slice(start, start + IMPORT_CHUNK);

      // New attendees only. An existing attendee keeps their profile (they may have corrected
      // their Official Name in person).
      const inserted = await tx
        .insert(dawrahAttendees)
        .values(chunk.map((r) => ({ officialName: r.officialName, email: r.email, phoneNumber: r.phoneNumber })))
        .onConflictDoNothing({ target: dawrahAttendees.email })
        .returning({ id: dawrahAttendees.id });
      newAttendees += inserted.length;

      const attendees = await tx
        .select({ id: dawrahAttendees.id })
        .from(dawrahAttendees)
        .where(inArray(dawrahAttendees.email, chunk.map((r) => r.email)))
        .for("update");
      const ids = attendees.map((a) => a.id);

      const presentAlready = new Set(
        (
          await tx
            .select({ attendeeId: dawrahAttendance.attendeeId })
            .from(dawrahAttendance)
            .where(and(eq(dawrahAttendance.dayNumber, input.dayNumber), eq(dawrahAttendance.present, true), inArray(dawrahAttendance.attendeeId, ids)))
        ).map((r) => r.attendeeId),
      );
      alreadyPresent += presentAlready.size;

      // Rows already marked present are left exactly as they are.
      const toMark = ids.filter((id) => !presentAlready.has(id));
      imported += toMark.length;
      if (toMark.length === 0) continue;

      const mark = { present: true, source: "import" as const, markedBy: input.markedBy ?? null, checkedInAt: now };
      await tx
        .insert(dawrahAttendance)
        .values(toMark.map((attendeeId) => ({ attendeeId, dayNumber: input.dayNumber, ...mark })))
        .onConflictDoUpdate({ target: [dawrahAttendance.attendeeId, dawrahAttendance.dayNumber], set: { ...mark, updatedAt: now } });

      await syncDawrahCertificates(tx, toMark, now);
    }

    if (input.auditSecret) {
      await writeAudit(tx, input.auditSecret, input.clientIp, {
        actorMemberId: input.markedBy ?? null,
        action: AuditAction.dawrahImported,
        targetType: "dawrah_day",
        detail: {
          dayNumber: input.dayNumber,
          imported,
          alreadyPresent,
          newAttendees,
          skipped: input.skipped?.length ?? 0,
          warnings: input.warnings?.length ?? 0,
        },
      });
    }
  });

  return {
    dayNumber: input.dayNumber,
    imported,
    alreadyPresent,
    newAttendees,
    duplicatesInFile: input.duplicatesInFile ?? 0,
    skipped: input.skipped ?? [],
    warnings: input.warnings ?? [],
  };
}

export const csvCell = (value: string | number) => {
  let s = String(value);
  // Prevent spreadsheet formula injection on user-typed names/values.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function dawrahCsvExport(rows: DawrahAttendeeSummary[]) {
  const header = [
    "Official Name",
    "Gmail",
    "Phone Number",
    "Day 1",
    "Day 2",
    "Day 3",
    "Days Attended",
    "Attendance %",
    `Eligible (${DAWRAH_MIN_DAYS}+ days)`,
    "Certificate Code",
    "Issued On",
  ];
  const lines = rows.map((r) => {
    const cells: (string | number)[] = [
      r.officialName,
      r.email,
      r.phoneNumber ?? "",
      r.days[1] ? "Present" : "Absent",
      r.days[2] ? "Present" : "Absent",
      r.days[3] ? "Present" : "Absent",
      `${r.attendedDays}/${r.totalDays}`,
      `${r.percentage}%`,
      r.eligible ? "Yes" : "No",
      r.certificate?.verificationCode ?? "",
      r.certificate?.issuedOn ?? "",
    ];
    return cells.map(csvCell).join(",");
  });
  return `\uFEFF${[header.map(csvCell).join(","), ...lines].join("\r\n")}\r\n`;
}
