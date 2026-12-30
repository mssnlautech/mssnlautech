// The one-time SQL that turns a Neon schema-only branch of production into staging's database.
//
// A schema-only branch has production's tables, functions, grants and owners, and no rows at all:
// not even the migrations ledger or the reference rows migrations insert (the roles, the Dawrah
// days). This SQL adds those back, and gives the two app roles staging's own passwords, so the
// ones copied from production stop working there. Paste it into the Neon SQL Editor, on the
// staging branch, as the owner role. It refuses to run on a database that has members.
//
// Only SCRAM verifiers (salted hashes) are in it, never a password.

import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** What drizzle's migrator records: the SQL file's SHA-256, and the journal's time for it. */
export type Migration = { tag: string; when: number; hash: string; sql: string };

export function readMigrations(dir: string): Migration[] {
  const journal = JSON.parse(readFileSync(join(dir, "meta", "_journal.json"), "utf8")) as { entries: { tag: string; when: number }[] };
  return journal.entries.map(({ tag, when }) => {
    const sql = readFileSync(join(dir, `${tag}.sql`), "utf8");
    return { tag, when, sql, hash: createHash("sha256").update(sql).digest("hex") };
  });
}

/** Postgres's stored form of a SCRAM-SHA-256 password (RFC 5802/7677), as ALTER ROLE ... PASSWORD takes it. */
export function scramVerifier(password: string, salt: Buffer = randomBytes(16), iterations = 4096) {
  const salted = pbkdf2Sync(password, salt, iterations, 32, "sha256");
  const clientKey = createHmac("sha256", salted).update("Client Key").digest();
  const storedKey = createHash("sha256").update(clientKey).digest();
  const serverKey = createHmac("sha256", salted).update("Server Key").digest();
  return `SCRAM-SHA-256$${iterations}:${salt.toString("base64")}$${storedKey.toString("base64")}:${serverKey.toString("base64")}`;
}

/** The statements of a migration that write rows (INSERT, UPDATE), comments taken off, in order. */
export function dataStatements(sql: string) {
  return sql
    .split("--> statement-breakpoint")
    .map((statement) =>
      statement
        .split("\n")
        .filter((line) => !line.trimStart().startsWith("--"))
        .join("\n")
        .trim(),
    )
    .filter((statement) => /^(insert|update)\s/i.test(statement));
}

const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;

export function bootstrapSql(o: {
  migrations: Migration[];
  /** The newest migration production has applied: the branch's schema is up to there. */
  through: string;
  /** Staging's passwords for these roles, from staging's own settings. */
  roles: { name: string; password: string }[];
}) {
  const end = o.migrations.findIndex((m) => m.tag === o.through);
  if (end < 0) throw new Error(`no migration named ${o.through}`);
  const applied = o.migrations.slice(0, end + 1);
  for (const role of o.roles) {
    if (!/^[a-z_][a-z0-9_]*$/.test(role.name)) throw new Error(`not a role name: ${role.name}`);
  }

  return [
    `-- Staging database bootstrap, generated ${new Date().toISOString()}.`,
    "-- Run once in the Neon SQL Editor, on the staging branch (schema only), as the owner role.",
    "-- It stops without changing anything if the database has members (production, or staging",
    "-- already in use) or a migration history.",
    "BEGIN;",
    "DO $$",
    "BEGIN",
    "  IF EXISTS (SELECT 1 FROM public.members) OR EXISTS (SELECT 1 FROM public.\"user\") THEN",
    "    RAISE EXCEPTION 'This database has members, so it is not an empty staging branch. Nothing was changed.';",
    "  END IF;",
    "  IF to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AND EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations) THEN",
    "    RAISE EXCEPTION 'This database already has a migration history. Nothing was changed.';",
    "  END IF;",
    "END",
    "$$;",
    "",
    "-- Staging's own passwords. The ones copied from production no longer work here.",
    ...o.roles.map((role) => `ALTER ROLE ${role.name} PASSWORD ${quote(scramVerifier(role.password))};`),
    "",
    `-- The migrations ledger, as drizzle writes it, through ${o.through}. Newer migrations are`,
    "-- applied by the next staging deploy.",
    "CREATE SCHEMA IF NOT EXISTS drizzle;",
    "CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint);",
    "GRANT USAGE ON SCHEMA drizzle TO mssn_migrator;",
    "GRANT SELECT, INSERT ON drizzle.__drizzle_migrations TO mssn_migrator;",
    "GRANT USAGE ON SEQUENCE drizzle.__drizzle_migrations_id_seq TO mssn_migrator;",
    "INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES",
    applied.map((m) => `  (${quote(m.hash)}, ${m.when})`).join(",\n") + ";",
    "",
    "-- The rows those migrations wrote (roles, Dawrah days and settings), replayed in order.",
    ...applied.flatMap((m) => {
      const statements = dataStatements(m.sql);
      return statements.length ? [`-- ${m.tag}`, ...statements.map((s) => (s.endsWith(";") ? s : `${s};`))] : [];
    }),
    "COMMIT;",
    "",
  ].join("\n");
}
