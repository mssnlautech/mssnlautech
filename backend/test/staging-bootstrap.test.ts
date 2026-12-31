import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
// pg's own SCRAM client (untyped): what the app uses to sign in to Neon.
// @ts-expect-error no declaration file for this internal module
import * as sasl from "pg/lib/crypto/sasl.js";
import { describe, expect, it } from "vitest";
import * as schema from "../src/db/schema";
import { bootstrapSql, dataStatements, readMigrations, scramVerifier } from "../src/staging/bootstrap";
import { createTestDb } from "./helpers";

const DIR = "src/db/migrations";
const migrations = readMigrations(DIR);
const newest = migrations.at(-1)!.tag;
const ROLES = [
  { name: "mssn_app", password: "a".repeat(20) + "staging-app-password" },
  { name: "mssn_migrator", password: "m".repeat(20) + "staging-migrator-password" },
];

type Session = { clientNonce: string; response: string; message: string };
const saslClient = sasl as unknown as {
  startSession: (mechanisms: string[]) => Session;
  continueSession: (session: Session, password: string, serverData: string) => Promise<void>;
  finalizeSession: (session: Session, serverData: string) => void;
};

/** Plays the Postgres server's side of a SCRAM-SHA-256 login, checking a password against a stored verifier. */
async function serverAccepts(verifier: string, password: string) {
  const [, iterations, salt, storedKey, serverKey] = /^SCRAM-SHA-256\$(\d+):([^$]+)\$([^:]+):(.+)$/.exec(verifier)!;
  const session = saslClient.startSession(["SCRAM-SHA-256"]);
  const nonce = `${session.clientNonce}server-nonce`;
  const serverFirst = `r=${nonce},s=${salt},i=${iterations}`;
  await saslClient.continueSession(session, password, serverFirst);
  const withoutProof = session.response.replace(/,p=.*$/, "");
  const proof = Buffer.from(/,p=(.*)$/.exec(session.response)![1]!, "base64");
  const authMessage = `n=*,r=${session.clientNonce},${serverFirst},${withoutProof}`;
  const clientSignature = createHmac("sha256", Buffer.from(storedKey!, "base64")).update(authMessage).digest();
  const clientKey = Buffer.from(proof.map((b, i) => b ^ clientSignature[i]!));
  const ok = timingSafeEqual(createHash("sha256").update(clientKey).digest(), Buffer.from(storedKey!, "base64"));
  // The client checks the server back: this throws if the server key is wrong.
  saslClient.finalizeSession(session, `v=${createHmac("sha256", Buffer.from(serverKey!, "base64")).update(authMessage).digest("base64")}`);
  return ok;
}

describe("SCRAM verifiers", () => {
  it("let the password in, and only the password", async () => {
    const verifier = scramVerifier("correct-horse-battery-staple-0123456789");
    expect(verifier).toMatch(/^SCRAM-SHA-256\$4096:/);
    expect(verifier).not.toContain("correct-horse");
    expect(await serverAccepts(verifier, "correct-horse-battery-staple-0123456789")).toBe(true);
    await expect(serverAccepts(verifier, "wrong-password")).rejects.toThrow(/server signature/);
  });

  it("are salted, so the same password never gives the same verifier", () => {
    expect(scramVerifier("same-password")).not.toBe(scramVerifier("same-password"));
  });
});

describe("the bootstrap SQL", () => {
  it("finds every INSERT and UPDATE the migrations run", () => {
    for (const m of migrations) {
      const lines = m.sql.split(/\r?\n/).filter((l) => /^(insert|update)\s/i.test(l));
      const found = dataStatements(m.sql).join("\n");
      for (const line of lines) expect(found, m.tag).toContain(line);
    }
  });

  it("turns a schema-only copy into a database the migrator and the app accept", async () => {
    const { client, db } = await createTestDb();
    await client.exec(readFileSync("docs/db-roles.sql", "utf8").replace("REPLACE_WITH_MIGRATOR_PASSWORD", "x".repeat(24)).replace("REPLACE_WITH_APP_PASSWORD", "y".repeat(24)));
    const snapshot = async () => ({
      ledger: (await client.query("select hash, created_at from drizzle.__drizzle_migrations order by created_at")).rows,
      roles: (await client.query("select key, name, description from roles order by key")).rows,
      days: (await client.query("select day_number, title, is_open from dawrah_days order by day_number")).rows,
      settings: (await client.query("select id, certificates_released_at from dawrah_settings")).rows,
    });
    const before = await snapshot();
    expect(before.roles.length).toBeGreaterThan(5);

    // What a Neon schema-only branch looks like: every table there, every row gone.
    const tables = (await client.query<{ t: string }>("select format('%I.%I', schemaname, tablename) as t from pg_tables where schemaname = 'public' and tablename <> 'audit_log'")).rows.map((r) => r.t);
    await client.exec(`truncate ${tables.join(", ")} cascade; truncate drizzle.__drizzle_migrations;`);

    await client.exec(bootstrapSql({ migrations, through: newest, roles: ROLES }));
    const after = await snapshot();
    expect(after).toEqual(before);
    const stored = await client.query<{ rolname: string; rolpassword: string }>("select rolname, rolpassword from pg_authid where rolname in ('mssn_app', 'mssn_migrator') order by rolname");
    for (const row of stored.rows) {
      const role = ROLES.find((r) => r.name === row.rolname)!;
      expect(await serverAccepts(row.rolpassword, role.password)).toBe(true);
    }

    // Nothing left for the migrator to do, and a second run refuses.
    await migrate(drizzle(client, { schema }), { migrationsFolder: DIR });
    expect((await snapshot()).ledger).toHaveLength(migrations.length);
    await expect(client.exec(bootstrapSql({ migrations, through: newest, roles: ROLES }))).rejects.toThrow(/already has a migration history/);
    await client.exec("rollback");

    // And never on a database with members (production): it stops before changing anything.
    await db.insert(schema.user).values({ id: "u1", name: "Invented Person", email: "invented@example.com", emailVerified: true });
    await client.exec("truncate drizzle.__drizzle_migrations");
    await expect(client.exec(bootstrapSql({ migrations, through: newest, roles: ROLES }))).rejects.toThrow(/has members/);
    await client.close();
  });

  it("leaves newer migrations for the next deploy", async () => {
    // The schema up to the migration before the newest, so the newest really is still to come.
    const client = new PGlite();
    for (const m of migrations.slice(0, -1)) await client.exec(m.sql);
    await client.exec("create schema drizzle; create table drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint);");
    await client.exec(readFileSync("docs/db-roles.sql", "utf8").replace("REPLACE_WITH_MIGRATOR_PASSWORD", "x".repeat(24)).replace("REPLACE_WITH_APP_PASSWORD", "y".repeat(24)));
    const tables = (await client.query<{ t: string }>("select format('%I.%I', schemaname, tablename) as t from pg_tables where schemaname = 'public' and tablename <> 'audit_log'")).rows.map((r) => r.t);
    await client.exec(`truncate ${tables.join(", ")} cascade;`);
    const previous = migrations.at(-2)!.tag;
    await client.exec(bootstrapSql({ migrations, through: previous, roles: ROLES }));
    expect((await client.query("select 1 from drizzle.__drizzle_migrations")).rows).toHaveLength(migrations.length - 1);
    await migrate(drizzle(client, { schema }), { migrationsFolder: DIR });
    expect((await client.query("select 1 from drizzle.__drizzle_migrations")).rows).toHaveLength(migrations.length);
    expect(() => bootstrapSql({ migrations, through: "9999_nothing", roles: ROLES })).toThrow(/no migration named/);
    await client.close();
  });
});
