// Prints the one-time SQL that turns a Neon schema-only branch into staging's database (see
// src/staging/bootstrap.ts). Run on the server, through mssn-deploy, with staging's settings:
//
//   sudo mssn-deploy --staging --bootstrap-sql <newest migration on production, e.g. 0023_...>
//
// The role passwords are taken from staging's DATABASE_URL (mssn_app) and DATABASE_URL_UNPOOLED
// (mssn_migrator); the SQL holds only their SCRAM verifiers.

import { fileURLToPath } from "node:url";
import { bootstrapSql, readMigrations } from "./staging/bootstrap";

function fail(message: string): never {
  process.stderr.write(`staging-bootstrap: ${message}\n`);
  process.exit(2);
}

if (process.env.SITE_ENV !== "staging") fail("runs on staging only (SITE_ENV=staging)");
const through = process.argv[2];
if (!through) fail("usage: staging-bootstrap.js <newest migration production has applied, e.g. 0023_dawrah_certificate_every_attendee>");

function role(variable: string, expected: string) {
  const value = process.env[variable];
  if (!value) fail(`${variable} is not set`);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    fail(`${variable} is not a URL`);
  }
  const name = decodeURIComponent(url.username);
  const password = decodeURIComponent(url.password);
  if (name !== expected) fail(`${variable} must sign in as ${expected}, not ${name || "nobody"}`);
  if (password.length < 32) fail(`${variable} needs a generated password (at least 32 characters)`);
  return { name, password };
}

const roles = [role("DATABASE_URL", "mssn_app"), role("DATABASE_URL_UNPOOLED", "mssn_migrator")];
const dir = process.env.MIGRATIONS_DIR ?? fileURLToPath(new URL("../migrations", import.meta.url));
try {
  process.stdout.write(bootstrapSql({ migrations: readMigrations(dir), through, roles }));
} catch (err) {
  fail(err instanceof Error ? err.message : String(err));
}
