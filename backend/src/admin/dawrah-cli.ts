import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { eq } from "drizzle-orm";
import { dawrahCsvExport, importDawrahAttendees, parseDawrahCsv } from "../dawrah/csv";
import { getCertificatesReleasedAt, listDawrahAdminOverview, setCertificatesReleased } from "../dawrah/service";
import { createDb } from "../db";
import { dawrahDays } from "../db/schema";
import { dawrahCheckInCodeSchema, dawrahDayNumberSchema } from "../domain/dawrah";
import { databaseOnlyEnvSchema, parseEnv } from "../env";
import { createLogger } from "../logger";

// Admin CLI for Dawrah attendance:
//   npm run dawrah:import -- --day 1 --file day1.csv [--dry-run]
//   npm run dawrah:day    -- --day 2 --open --code DAWRAH2
//   npm run dawrah:day    -- --day 2 --close
//   npm run dawrah:day    -- --status
//   npm run dawrah:export -- [--eligible] [--out dawrah.csv]
//   npm run dawrah:certificates -- --status | --release | --hide
//
// Needs DATABASE_URL in backend/.env(.local) or the shell. Prints counts and paths only;
// names, emails and phone numbers never go to the terminal.

const USAGE = [
  "Usage:",
  "  npm run dawrah:import -- --day <1|2|3> --file <path.csv> [--dry-run]",
  "  npm run dawrah:day -- --status | (--day <1|2|3> [--open | --close] [--code <CODE>])",
  "  npm run dawrah:export -- [--eligible] [--out <file.csv>]",
  "  npm run dawrah:certificates -- --status | --release | --hide",
  "",
].join("\n");

function parseCommandArgs() {
  const [subcommand, ...rest] = process.argv.slice(2);
  if (!subcommand || !["import", "day", "export", "certificates"].includes(subcommand)) {
    process.stderr.write(USAGE);
    process.exit(1);
  }
  const { values } = parseArgs({
    args: rest,
    options: {
      day: { type: "string" },
      file: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      open: { type: "boolean", default: false },
      close: { type: "boolean", default: false },
      code: { type: "string" },
      status: { type: "boolean", default: false },
      eligible: { type: "boolean", default: false },
      out: { type: "string" },
      release: { type: "boolean", default: false },
      hide: { type: "boolean", default: false },
    },
    strict: true,
  });
  return { subcommand, values };
}

async function runImport(
  db: ReturnType<typeof createDb>["db"],
  values: ReturnType<typeof parseCommandArgs>["values"],
) {
  if (!values.day || !values.file) {
    process.stderr.write("Missing --day or --file.\n" + USAGE);
    process.exit(1);
  }
  const dayNumber = dawrahDayNumberSchema.parse(values.day);
  const csvPath = resolve(values.file);
  const csvText = await readFile(csvPath, "utf8");
  const parsed = parseDawrahCsv(csvText);

  process.stdout.write(
    `Parsed ${parsed.totalDataRows} data row(s): ${parsed.rows.length} valid unique attendee(s), ` +
      `${parsed.duplicatesInFile} duplicate email(s) in file, ${parsed.skipped.length} skipped.\n`,
  );
  for (const s of parsed.skipped.slice(0, 20)) {
    process.stdout.write(`  Row ${s.rowNumber} skipped: ${s.reason}\n`);
  }
  if (parsed.skipped.length > 20) {
    process.stdout.write(`  ...and ${parsed.skipped.length - 20} more skipped row(s).\n`);
  }

  if (values["dry-run"]) {
    process.stdout.write("Dry run only; no database changes were made.\n");
    return;
  }

  const result = await importDawrahAttendees(db, {
    dayNumber,
    rows: parsed.rows,
    duplicatesInFile: parsed.duplicatesInFile,
    skipped: parsed.skipped,
  });

  process.stdout.write(
    `Day ${result.dayNumber} import complete: ${result.imported} marked present (${result.newAttendees} new attendee(s)), ` +
      `${result.alreadyPresent} already present.\n`,
  );
}

async function runDay(
  db: ReturnType<typeof createDb>["db"],
  values: ReturnType<typeof parseCommandArgs>["values"],
) {
  if (values.status || !values.day) {
    const overview = await listDawrahAdminOverview(db);
    for (const d of overview.days) {
      process.stdout.write(
        `Day ${d.dayNumber} (${d.title}): ${d.isOpen ? "OPEN" : "CLOSED"}, code=${d.checkInCode ?? "(unset)"}, present=${d.presentCount}\n`,
      );
    }
    process.stdout.write(
      `Total attendees: ${overview.stats.totalAttendees}, eligible (${overview.stats.minDays}+ days): ${overview.stats.eligibleCount}\n`,
    );
    return;
  }

  if (values.open && values.close) {
    process.stderr.write("Choose either --open or --close, not both.\n");
    process.exit(1);
  }

  const dayNumber = dawrahDayNumberSchema.parse(values.day);
  const [existing] = await db.select().from(dawrahDays).where(eq(dawrahDays.dayNumber, dayNumber));
  if (!existing) {
    process.stderr.write(`Day ${dayNumber} not found. Run migrations first.\n`);
    process.exit(1);
  }

  const nextCode = values.code !== undefined ? dawrahCheckInCodeSchema.parse(values.code) : existing.checkInCode;
  const nextOpen = values.open ? true : values.close ? false : existing.isOpen;
  if (nextOpen && !nextCode) {
    process.stderr.write("Set --code <CODE> before opening check-in for this day.\n");
    process.exit(1);
  }

  const [updated] = await db
    .update(dawrahDays)
    .set({ isOpen: nextOpen, checkInCode: nextCode, updatedAt: new Date() })
    .where(eq(dawrahDays.dayNumber, dayNumber))
    .returning();

  process.stdout.write(
    `Day ${updated!.dayNumber} updated: ${updated!.isOpen ? "OPEN" : "CLOSED"}, code=${updated!.checkInCode ?? "(unset)"}.\n`,
  );
}

async function runExport(
  db: ReturnType<typeof createDb>["db"],
  values: ReturnType<typeof parseCommandArgs>["values"],
) {
  const overview = await listDawrahAdminOverview(db);
  const rows = values.eligible ? overview.attendees.filter((a) => a.eligible) : overview.attendees;
  const dateStamp = new Date().toISOString().slice(0, 10);
  const defaultName = values.eligible ? `dawrah-eligible-${dateStamp}.csv` : `dawrah-attendance-${dateStamp}.csv`;
  const out = resolve(values.out ?? defaultName);

  await writeFile(out, dawrahCsvExport(rows), { mode: 0o600 });
  process.stdout.write(
    `Exported ${rows.length} attendee(s) (eligible ${overview.stats.minDays}+ days: ${overview.stats.eligibleCount}/${overview.stats.totalAttendees}).\nCSV: ${out}\n`,
  );
}

/** Shows or hides certificates from attendees (they stay hidden until released after the final day). */
async function runCertificates(
  db: ReturnType<typeof createDb>["db"],
  values: ReturnType<typeof parseCommandArgs>["values"],
) {
  if (values.release && values.hide) {
    process.stderr.write("Choose either --release or --hide, not both.\n");
    process.exit(1);
  }
  const releasedAt =
    values.release || values.hide
      ? await db.transaction((tx) => setCertificatesReleased(tx, values.release, new Date()))
      : await getCertificatesReleasedAt(db);
  process.stdout.write(
    releasedAt ? `Certificates are RELEASED to attendees (since ${releasedAt.toISOString()}).\n` : "Certificates are HIDDEN from attendees.\n",
  );
}

async function main() {
  const { subcommand, values } = parseCommandArgs();
  const env = parseEnv(databaseOnlyEnvSchema, process.env);
  const { db, pool } = createDb(env.DATABASE_URL, createLogger("silent"));

  try {
    if (subcommand === "import") await runImport(db, values);
    else if (subcommand === "day") await runDay(db, values);
    else if (subcommand === "certificates") await runCertificates(db, values);
    else await runExport(db, values);
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  const message =
    err instanceof Error && err.message.startsWith("Invalid environment")
      ? err.message
      : err instanceof Error
        ? err.message
        : "Failed. Check DATABASE_URL and that migrations have been applied.";
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
