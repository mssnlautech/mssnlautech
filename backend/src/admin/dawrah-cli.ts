import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { eq } from "drizzle-orm";
import { dawrahCsvExport, importDawrahAttendees, parseCsv, parseDawrahCsv } from "../dawrah/csv";
import { addMissingExamAttempts, applyExamImport, parseGoogleFormsResponses, planExamImport } from "../dawrah/exam-import";
import { getCertificatesReleasedAt, listDawrahAdminOverview, setCertificatesReleased } from "../dawrah/service";
import { createDb } from "../db";
import { dawrahAttendees, dawrahDays } from "../db/schema";
import { dawrahCheckInCodeSchema, dawrahDayNumberSchema } from "../domain/dawrah";
import { parseExamQuestionRows } from "../domain/dawrah-exam";
import { databaseOnlyEnvSchema, parseEnv } from "../env";
import { createLogger } from "../logger";

// Admin CLI for Dawrah attendance:
//   npm run dawrah:import -- --day 1 --file day1.csv [--dry-run]
//   npm run dawrah:day    -- --day 2 --open --code DAWRAH2
//   npm run dawrah:day    -- --day 2 --close
//   npm run dawrah:day    -- --status
//   npm run dawrah:export -- [--eligible] [--out dawrah.csv]
//   npm run dawrah:certificates -- --status | --release | --hide
//   npm run dawrah:exam-import -- --questions questions.csv --responses responses.csv [--alias form@x=site@x]... [--apply]
//
// Needs DATABASE_URL in backend/.env(.local) or the shell. Prints counts and paths only;
// names, emails and phone numbers never go to the terminal.

const USAGE = [
  "Usage:",
  "  npm run dawrah:import -- --day <1|2|3> --file <path.csv> [--dry-run]",
  "  npm run dawrah:day -- --status | (--day <1|2|3> [--open | --close] [--code <CODE>])",
  "  npm run dawrah:export -- [--eligible] [--out <file.csv>]",
  "  npm run dawrah:certificates -- --status | --release | --hide",
  "  npm run dawrah:exam-import -- --questions <questions.csv> --responses <responses.csv> [--alias <form-email>=<attendee-gmail>]...",
  "      [--pass-percent <0-100>] [--release-answers] [--title <title>] [--utc-offset +01:00] [--day-first] [--report <file.csv>]",
  "      [--not-required] [--duration <minutes>] [--add-missing] [--apply]",
  "",
].join("\n");

function parseCommandArgs() {
  const [subcommand, ...rest] = process.argv.slice(2);
  if (!subcommand || !["import", "day", "export", "certificates", "exam-import"].includes(subcommand)) {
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
      questions: { type: "string" },
      responses: { type: "string" },
      alias: { type: "string", multiple: true },
      "pass-percent": { type: "string" },
      "release-answers": { type: "boolean", default: false },
      title: { type: "string" },
      "utc-offset": { type: "string", default: "+01:00" },
      "day-first": { type: "boolean", default: false },
      report: { type: "string" },
      apply: { type: "boolean", default: false },
      "add-missing": { type: "boolean", default: false },
      "not-required": { type: "boolean", default: false },
      duration: { type: "string" },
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

/** CSV-escapes one cell, and keeps spreadsheet apps from running it as a formula. */
const csvCell = (v: string | number) => {
  const s = String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/**
 * Brings an exam taken on Google Forms into the site (see dawrah/exam-import.ts). A dry run
 * unless --apply. Counts go to the terminal; names and emails only to the --report file.
 */
async function runExamImport(
  db: ReturnType<typeof createDb>["db"],
  values: ReturnType<typeof parseCommandArgs>["values"],
) {
  if (!values.questions || !values.responses) {
    process.stderr.write("Missing --questions or --responses.\n" + USAGE);
    process.exit(1);
  }
  const passPercent = values["pass-percent"] === undefined ? 50 : Number(values["pass-percent"]);
  if (!Number.isInteger(passPercent) || passPercent < 0 || passPercent > 100) {
    process.stderr.write("--pass-percent must be a whole number from 0 to 100.\n");
    process.exit(1);
  }
  const durationMinutes = values.duration === undefined ? undefined : Number(values.duration);
  if (durationMinutes !== undefined && (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 300)) {
    process.stderr.write("--duration must be a whole number of minutes from 1 to 300.\n");
    process.exit(1);
  }
  const aliases = new Map<string, string>();
  for (const pair of values.alias ?? []) {
    const [from, to, extra] = pair.split("=").map((s) => s.trim().toLowerCase());
    if (!from || !to || extra !== undefined) {
      process.stderr.write(`--alias must be <form-email>=<attendee-gmail>, not "${pair}".\n`);
      process.exit(1);
    }
    aliases.set(from, to);
  }

  const { questions, skipped } = parseExamQuestionRows(parseCsv(await readFile(resolve(values.questions), "utf8")));
  if (skipped.length > 0) {
    for (const s of skipped) process.stderr.write(`Questions file row ${s.rowNumber}: ${s.reason}\n`);
    process.exit(1);
  }
  const responses = parseGoogleFormsResponses(parseCsv(await readFile(resolve(values.responses), "utf8")), questions, {
    utcOffset: values["utc-offset"],
    dateOrder: values["day-first"] ? "dmy" : "mdy",
  });
  const attendees = await db.select({ id: dawrahAttendees.id, email: dawrahAttendees.email }).from(dawrahAttendees);
  const plan = planExamImport(responses, questions, attendees, aliases);

  const passed = plan.attempts.filter((a) => a.score * 100 >= passPercent * a.total).length;
  process.stdout.write(
    `${questions.length} question(s); ${responses.length} response(s) from ${plan.attempts.length + plan.unmatched.length} people.\n` +
      `  Matched to attendees: ${plan.attempts.length} (${plan.attempts.filter((a) => a.viaAlias).length} through --alias)\n` +
      `  Not on the attendance list: ${plan.unmatched.length}\n` +
      `  Repeat submissions ignored (first one counts): ${plan.repeats.length}\n` +
      `  Pass mark ${passPercent}%: ${passed} pass, ${plan.attempts.length - passed} below\n` +
      `  Scores that differ from Google's: ${plan.scoreMismatches.length}\n`,
  );

  if (values.report) {
    const lines = [["status", "row", "name", "email", "score", "submitted_at"].join(",")];
    const add = (status: string, r: (typeof responses)[number], score: number | string) =>
      lines.push([status, r.rowNumber, r.name, r.email, score, r.submittedAt.toISOString()].map(csvCell).join(","));
    for (const a of plan.attempts) add(a.viaAlias ? "matched_by_alias" : "matched", a.response, `${a.score}/${a.total}`);
    for (const r of plan.unmatched) add("not_on_attendance_list", r, r.formsScore ?? "");
    for (const r of plan.repeats) add("repeat_ignored", r, r.formsScore ?? "");
    const out = resolve(values.report);
    await writeFile(out, lines.join("\n") + "\n", { mode: 0o600 });
    process.stdout.write(`Report: ${out}\n`);
  }

  if (plan.scoreMismatches.length > 0) {
    for (const m of plan.scoreMismatches.slice(0, 10)) process.stderr.write(`  Row ${m.rowNumber}: Google ${m.formsScore}, site ${m.score}\n`);
    process.stderr.write("Stopped: the answer key doesn't reproduce Google's scores. Check the questions file.\n");
    process.exit(1);
  }
  if (!values.apply) {
    process.stdout.write("Dry run only; no database changes were made. Add --apply to import.\n");
    return;
  }

  if (values["add-missing"]) {
    const added = await db.transaction((tx) => addMissingExamAttempts(tx, { questions, plan, now: new Date() }));
    process.stdout.write(`Added ${added.added} attempt(s); ${added.alreadyHad} attendee(s) already had one and were left as they are.\n`);
    return;
  }

  const result = await db.transaction((tx) =>
    applyExamImport(tx, {
      questions,
      plan,
      settings: {
        title: values.title,
        passPercent,
        answersReleased: values["release-answers"],
        requiredForCertificate: !values["not-required"],
        durationMinutes,
      },
      now: new Date(),
    }),
  );
  const overview = await listDawrahAdminOverview(db);
  process.stdout.write(
    `Imported ${result.questions} question(s) and ${result.attempts} submitted attempt(s). The exam is closed, ` +
      `${values["not-required"] ? "not required for the certificate" : "required for the certificate"}` +
      `${values["release-answers"] ? " and attendees can see the correct answers" : ""}.\n` +
      `Certificates now: ${overview.stats.eligibleCount} of ${overview.stats.totalAttendees} attendees qualify.\n`,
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
    else if (subcommand === "exam-import") await runExamImport(db, values);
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
