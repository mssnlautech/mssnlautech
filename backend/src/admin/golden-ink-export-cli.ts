import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { createDb } from "../db";
import { goldenInkExportEnvSchema, parseEnv } from "../env";
import { createLogger } from "../logger";
import { createR2Store } from "../storage/r2";
import { downloadEssays, essayLinks, goldenInkCsv, listGoldenInkEntries } from "./golden-ink-export";

// One-off command for the Golden Ink organisers:
//   npm run golden-ink:export                      CSV of every entry, with a 7-day download link per essay
//   npm run golden-ink:export -- --files essays    also saves every essay into ./essays/<category>/
//   npm run golden-ink:export -- --out entries.csv choose the CSV's name
//
// Needs DATABASE_URL and the four R2_ variables (in backend/.env.local, or the shell), nothing
// else. Read-only: it never changes the database or the bucket. Prints counts and paths only;
// names and emails go into the file, never the terminal.

const USAGE = "Usage: npm run golden-ink:export -- [--out <file.csv>] [--files <folder>]\n";

async function main() {
  let values;
  try {
    ({ values } = parseArgs({ options: { out: { type: "string" }, files: { type: "string" } }, strict: true }));
  } catch {
    process.stderr.write(USAGE);
    process.exit(1);
  }

  const env = parseEnv(goldenInkExportEnvSchema, process.env);
  const store =
    env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_BUCKET
      ? createR2Store({ accountId: env.R2_ACCOUNT_ID, accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, bucket: env.R2_BUCKET })
      : null;
  if (values.files && !store) {
    process.stderr.write("--files needs the four R2_ variables (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET).\n");
    process.exit(1);
  }

  const now = new Date();
  const { db, pool } = createDb(env.DATABASE_URL, createLogger("silent"));
  try {
    const rows = await listGoldenInkEntries(db);
    const out = resolve(values.out ?? `golden-ink-submissions-${now.toISOString().slice(0, 10)}.csv`);
    const links = store ? await essayLinks(store, rows, now) : undefined;
    await writeFile(out, goldenInkCsv(rows, links), { mode: 0o600 });

    const freshers = rows.filter((r) => r.category === "freshers").length;
    process.stdout.write(`${rows.length} entries (Freshers: ${freshers}, Main: ${rows.length - freshers}).\nCSV: ${out}\n`);
    if (links) process.stdout.write(`The essay links in it work for 7 days. Run this again for fresh ones.\n`);
    else process.stdout.write("No R2_ variables set, so the CSV has no essay links.\n");

    if (values.files && store) {
      const dir = resolve(values.files);
      process.stdout.write(`Downloading essays to ${dir} ...\n`);
      const r = await downloadEssays(store, rows, dir);
      process.stdout.write(`Downloaded ${r.downloaded}, already there ${r.skipped}, failed ${r.failed.length}.\n`);
      if (r.failed.length > 0) {
        process.stdout.write(`Failed (run again to retry): ${r.failed.join(", ")}\n`);
        process.exitCode = 1;
      }
    }
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  // The env error names variables only. Anything else gets its name, never its message (it could quote a connection string).
  const message =
    err instanceof Error && err.message.startsWith("Invalid environment")
      ? err.message
      : `Failed (${err instanceof Error ? err.name : "unknown"}). Check DATABASE_URL and that the migrations have been applied.`;
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
