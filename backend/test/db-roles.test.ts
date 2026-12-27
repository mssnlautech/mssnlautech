import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { grantSuperAdmin } from "../src/admin/grant-super-admin";
import { purgeStaleBuckets } from "../src/auth/rate-limit";
import type { Database } from "../src/db";
import { seedDatabase } from "../src/db/seed-data";
import { call, createSignedInUser, createTestDb, makeApp, schema } from "./helpers";

// Runs docs/db-roles.sql against the migrated in-process database, then checks what each role
// can do: by asking Postgres (docs/db-roles-verify.sql), by trying, and by running the real app
// as mssn_app. It proves the SQL and the privileges; it cannot prove how Neon provisions roles.

const MIGRATOR_PASSWORD = "migrator-test-password-0123";
const APP_PASSWORD = "app-test-password-456789abc";
const rolesScript = () =>
  readFileSync("docs/db-roles.sql", "utf8")
    .replace("REPLACE_WITH_MIGRATOR_PASSWORD", MIGRATOR_PASSWORD)
    .replace("REPLACE_WITH_APP_PASSWORD", APP_PASSWORD);

type Ctx = Awaited<ReturnType<typeof createTestDb>>;
let ctx: Ctx;

beforeAll(async () => {
  ctx = await createTestDb();
  await ctx.client.exec(rolesScript());
});
afterAll(async () => {
  await ctx.client.close();
});

const can = async (client: PGlite, role: string, privilege: string, table: string) => {
  const r = await client.query<{ ok: boolean }>(`select has_table_privilege($1, $2, $3) as ok`, [role, table.includes(".") ? table : `public.${table}`, privilege]);
  return r.rows[0]!.ok;
};

/** Run `fn` with the session switched to `role`, always switching back. */
async function as<T>(client: PGlite, role: string, fn: () => Promise<T>) {
  await client.exec(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await client.exec("reset role");
  }
}

type Check = { check_name: string; expected: string; actual: string; ok: boolean };
async function verify(client: PGlite) {
  const results = await client.exec(readFileSync("docs/db-roles-verify.sql", "utf8"));
  const checks = results.find((r) => r.fields.some((f) => f.name === "check_name"));
  return checks!.rows as Check[];
}

describe("db-roles.sql", () => {
  it("passes every check in db-roles-verify.sql", async () => {
    const checks = await verify(ctx.client);
    expect(checks.length).toBeGreaterThan(40);
    expect(checks.filter((c) => !c.ok)).toEqual([]);
  });

  it("can be run again without changing the result", async () => {
    await ctx.client.exec(rolesScript());
    expect((await verify(ctx.client)).filter((c) => !c.ok)).toEqual([]);
  });

  it("hands every schema object to the migrator, including drizzle's bookkeeping", async () => {
    const owners = await ctx.client.query<{ owner: string }>(
      `select distinct pg_get_userbyid(c.relowner) as owner from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname in ('public', 'drizzle') and c.relkind in ('r', 'S')`,
    );
    expect(owners.rows.map((r) => r.owner)).toEqual(["mssn_migrator"]);
    const other = await ctx.client.query<{ owner: string }>(
      `select pg_get_userbyid(nspowner) as owner from pg_namespace where nspname = 'drizzle'
       union all select pg_get_userbyid(proowner) from pg_proc where proname = 'audit_log_reject_changes'
       union all select distinct pg_get_userbyid(typowner) from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typtype = 'e'`,
    );
    expect(new Set(other.rows.map((r) => r.owner))).toEqual(new Set(["mssn_migrator"]));
  });

  it("gives the app exactly the per-table privileges the code needs", async () => {
    const all = ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"];
    const expected: Record<string, string[]> = {
      session: ["SELECT", "INSERT", "UPDATE", "DELETE"],
      verification: ["SELECT", "INSERT", "UPDATE", "DELETE"],
      rate_limits: ["SELECT", "INSERT", "UPDATE", "DELETE"],
      member_roles: ["SELECT", "INSERT", "UPDATE", "DELETE"],
      cbt_questions: ["SELECT", "INSERT", "UPDATE", "DELETE"],
      dues_sessions: ["SELECT", "INSERT", "UPDATE"],
      roles: ["SELECT"],
      audit_log: ["SELECT", "INSERT"],
      user: ["SELECT", "INSERT", "UPDATE"],
      account: ["SELECT", "INSERT", "UPDATE"],
      members: ["SELECT", "INSERT", "UPDATE"],
      payments: ["SELECT", "INSERT", "UPDATE"],
      cbt_answer_keys: ["SELECT", "INSERT", "UPDATE"],
      dawrah_settings: ["SELECT", "INSERT", "UPDATE"],
      dawrah_exam: ["SELECT", "INSERT", "UPDATE"],
      dawrah_exam_questions: ["SELECT", "INSERT", "UPDATE", "DELETE"],
      dawrah_exam_attempts: ["SELECT", "INSERT", "UPDATE", "DELETE"],
      golden_ink_files: ["SELECT", "INSERT", "UPDATE", "DELETE"],
      library_materials: ["SELECT", "INSERT", "UPDATE", "DELETE"],
      library_downloads: ["SELECT", "INSERT", "UPDATE"],
    };
    for (const [table, want] of Object.entries(expected)) {
      const held = [];
      for (const p of all) if (await can(ctx.client, "mssn_app", p, table)) held.push(p);
      expect(held, table).toEqual(want);
    }
  });

  it("enforces the audit_log, DDL and temp-table restrictions when acting as the app", async () => {
    await ctx.client.exec("insert into audit_log (action) values ('roles.test')");
    await as(ctx.client, "mssn_app", async () => {
      await ctx.client.exec("insert into audit_log (action) values ('roles.test.app')");
      await expect(ctx.client.exec("update audit_log set action = 'tampered'")).rejects.toThrow(/permission denied/i);
      await expect(ctx.client.exec("delete from audit_log")).rejects.toThrow(/permission denied/i);
      await expect(ctx.client.exec("truncate audit_log")).rejects.toThrow(/permission denied/i);
      await expect(ctx.client.exec("delete from members")).rejects.toThrow(/permission denied/i);
      await expect(ctx.client.exec("insert into roles (key, name, description) values ('x', 'x', 'x')")).rejects.toThrow(/permission denied/i);
      await expect(ctx.client.exec("create table sneaky (id int)")).rejects.toThrow(/permission denied/i);
      await expect(ctx.client.exec("create temporary table sneaky (id int)")).rejects.toThrow(/permission denied/i);
      await expect(ctx.client.exec("alter table members add column x int")).rejects.toThrow(/must be owner|permission denied/i);
      await expect(ctx.client.exec("drop table members")).rejects.toThrow(/must be owner|permission denied/i);
      await expect(ctx.client.exec("select * from drizzle.__drizzle_migrations")).rejects.toThrow(/permission denied/i);
    });
  });

  it("lets the migrator run drizzle's migrator and create tables that get the default grants", async () => {
    const db = drizzle(ctx.client, { schema });
    await as(ctx.client, "mssn_migrator", async () => {
      await migrate(db, { migrationsFolder: "src/db/migrations" });
      await ctx.client.exec("create table future_thing (id serial primary key, note text)");
    });
    for (const p of ["SELECT", "INSERT", "UPDATE"]) expect(await can(ctx.client, "mssn_app", p, "future_thing"), p).toBe(true);
    // DELETE is a decision a migration makes on purpose, never a default.
    expect(await can(ctx.client, "mssn_app", "DELETE", "future_thing")).toBe(false);
    await as(ctx.client, "mssn_app", () => ctx.client.exec("insert into future_thing (note) values ('serial works')"));
  });

  it("refuses to run with the password placeholders or before the auth migration", async () => {
    const fresh = await createTestDb();
    try {
      await expect(fresh.client.exec(readFileSync("docs/db-roles.sql", "utf8"))).rejects.toThrow(/placeholders/);
      await fresh.client.exec("rollback");
      const roles = await fresh.client.query(`select 1 from pg_roles where rolname in ('mssn_app', 'mssn_migrator')`);
      expect(roles.rows).toHaveLength(0);
    } finally {
      await fresh.client.close();
    }
    const empty = new PGlite();
    try {
      await expect(empty.exec(rolesScript())).rejects.toThrow(/migrations 0000-0003/);
      await empty.exec("rollback");
    } finally {
      await empty.close();
    }
  });
});

describe("db-roles.sql: the real app as mssn_app", () => {
  it("registers, signs in, manages sessions and roles, signs up for the newsletter and cleans up", async () => {
    const t = await makeApp({ db: ctx.db as Database });
    try {
      await ctx.client.exec("set role mssn_app");
      // Sign-up, email confirmation and sign-in (user, account, members, verification, session, audit_log, rate_limits).
      const admin = await createSignedInUser(t);
      const other = await createSignedInUser(t);
      // admin:create path: role lookup, member_roles insert, audit row.
      await grantSuperAdmin(ctx.db as Database, t.env.AUDIT_HMAC_SECRET, admin.email);
      const roleUrl = `/api/admin/members/${other.body.matricNumber as string}/roles/welfare`;
      expect((await call(t, "PUT", roleUrl, {}, { cookie: admin.cookie })).statusCode).toBe(200);
      // Revoke takes a FOR UPDATE lock on member_roles, which needs UPDATE.
      expect((await call(t, "DELETE", roleUrl, undefined, { cookie: admin.cookie })).statusCode).toBe(200);
      expect((await call(t, "PUT", `/api/admin/members/${other.body.matricNumber as string}/verification`, { status: "verified" }, { cookie: admin.cookie })).statusCode).toBe(200);
      // Sessions: list, revoke everywhere, sign out.
      expect((await call(t, "GET", "/api/auth/sessions", undefined, { cookie: other.cookie })).statusCode).toBe(200);
      expect((await call(t, "POST", "/api/auth/sign-out-all", {}, { cookie: other.cookie })).statusCode).toBe(200);
      expect((await call(t, "POST", "/api/auth/sign-out", {}, { cookie: admin.cookie })).statusCode).toBe(200);
      // Newsletter (rate_limits upsert).
      const sub = await call(t, "POST", "/api/newsletter/subscribe", { email: "roles-reader@example.com", website: "", turnstileToken: "good-captcha-token" });
      expect(sub.statusCode).toBe(200);
      await t.settle();
      // Housekeeping delete, and the dev seed (inserts into the not-yet-routed tables).
      await purgeStaleBuckets(ctx.db as Database, new Date(Date.now() + 3 * 24 * 60 * 60 * 1000));
      await seedDatabase(ctx.db as Database);
      const who = await ctx.client.query<{ u: string }>("select current_user as u");
      expect(who.rows[0]!.u).toBe("mssn_app");
    } finally {
      await ctx.client.exec("reset role");
      await t.close();
    }
  });
});

describe("db-roles.sql: around the edges", () => {
  it("drizzle's migrator needs CREATE on the database, which is why the script grants it", async () => {
    const fresh = await createTestDb();
    try {
      await fresh.client.exec(rolesScript());
      await fresh.client.exec(`revoke create on database ${(await fresh.client.query<{ d: string }>("select current_database() as d")).rows[0]!.d} from mssn_migrator`);
      const db = drizzle(fresh.client, { schema });
      const err = await as(fresh.client, "mssn_migrator", () => migrate(db, { migrationsFolder: "src/db/migrations" })).then(
        () => null,
        (e: unknown) => e as Error & { cause?: unknown },
      );
      expect(err?.message).toMatch(/CREATE SCHEMA IF NOT EXISTS/);
      expect(String(err?.cause)).toMatch(/permission denied for database/i);
    } finally {
      await fresh.client.close();
    }
  });

  it("db-roles-rollback.sql hands everything back and removes both roles", async () => {
    const fresh = await createTestDb();
    try {
      await fresh.client.exec(rolesScript());
      await fresh.client.exec(readFileSync("docs/db-roles-rollback.sql", "utf8"));
      const roles = await fresh.client.query(`select 1 from pg_roles where rolname in ('mssn_app', 'mssn_migrator')`);
      expect(roles.rows).toHaveLength(0);
      const owners = await fresh.client.query<{ owner: string }>(
        `select distinct pg_get_userbyid(relowner) as owner from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public', 'drizzle') and relkind = 'r'`,
      );
      expect(owners.rows.map((r) => r.owner)).toEqual([(await fresh.client.query<{ u: string }>("select current_user as u")).rows[0]!.u]);
      // The original owner can migrate again.
      await migrate(drizzle(fresh.client, { schema }), { migrationsFolder: "src/db/migrations" });
    } finally {
      await fresh.client.close();
    }
  });
});

// Neon's owner role (neondb_owner) is not a superuser: it has CREATEROLE and owns the database
// and every object. PGlite runs as a superuser, which hid two failures of the first Neon run, so
// these tests rebuild that situation with a non-superuser owner and run the scripts as it.
const NEON_OWNER = "neon_owner_sim";

async function neonLikeDb() {
  const fresh = await createTestDb();
  const c = fresh.client;
  await c.exec(`create role ${NEON_OWNER} login createrole`);
  await c.exec(`alter database ${(await c.query<{ d: string }>("select current_database() as d")).rows[0]!.d} owner to ${NEON_OWNER}`);
  await c.exec(`
    do $$
    declare r record;
    begin
      alter schema drizzle owner to ${NEON_OWNER};
      for r in select c.oid::regclass as obj from pg_class c join pg_namespace n on n.oid = c.relnamespace
               where n.nspname in ('public', 'drizzle') and c.relkind in ('r', 'p') loop
        execute format('alter table %s owner to ${NEON_OWNER}', r.obj);
      end loop;
      for r in select t.oid::regtype as obj from pg_type t join pg_namespace n on n.oid = t.typnamespace
               where n.nspname = 'public' and t.typtype = 'e' loop
        execute format('alter type %s owner to ${NEON_OWNER}', r.obj);
      end loop;
      alter function public.audit_log_reject_changes() owner to ${NEON_OWNER};
    end $$;
  `);
  return fresh;
}

describe("db-roles.sql as a non-superuser owner, as on Neon", () => {
  it("never names SUPERUSER, REPLICATION or BYPASSRLS in an ALTER ROLE", () => {
    const statements = readFileSync("docs/db-roles.sql", "utf8")
      .split("\n")
      .filter((l) => !l.trimStart().startsWith("--") && /ALTER ROLE/i.test(l));
    expect(statements.length).toBeGreaterThan(0);
    for (const s of statements) expect(s, s).not.toMatch(/SUPERUSER|REPLICATION|BYPASSRLS/i);
  });

  it("reproduces both failures of the first run with the old statements", async () => {
    const fresh = await neonLikeDb();
    try {
      await as(fresh.client, NEON_OWNER, async () => {
        await fresh.client.exec("create role old_style login");
        await expect(fresh.client.exec("alter role old_style with login nosuperuser nocreatedb nocreaterole noreplication nobypassrls inherit")).rejects.toThrow(
          /permission denied to alter role/i,
        );
        await fresh.client.exec("create role old_migrator login; grant old_migrator to current_user");
        await expect(fresh.client.exec("alter table drizzle.__drizzle_migrations owner to old_migrator")).rejects.toThrow(/permission denied for schema drizzle/i);
      });
    } finally {
      await fresh.client.close();
    }
  });

  it("runs, passes every check, and rolls back", async () => {
    const fresh = await neonLikeDb();
    try {
      await as(fresh.client, NEON_OWNER, () => fresh.client.exec(rolesScript()));
      expect((await verify(fresh.client)).filter((c) => !c.ok)).toEqual([]);
      const drizzleOwner = await fresh.client.query<{ o: string }>("select pg_get_userbyid(nspowner) as o from pg_namespace where nspname = 'drizzle'");
      expect(drizzleOwner.rows[0]!.o).toBe("mssn_migrator");

      // Again, as an operator re-running it would.
      await as(fresh.client, NEON_OWNER, () => fresh.client.exec(rolesScript()));
      expect((await verify(fresh.client)).filter((c) => !c.ok)).toEqual([]);

      await as(fresh.client, NEON_OWNER, () => fresh.client.exec(readFileSync("docs/db-roles-rollback.sql", "utf8")));
      const owners = await fresh.client.query<{ owner: string }>(
        `select distinct pg_get_userbyid(relowner) as owner from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname in ('public', 'drizzle') and relkind = 'r'
         union select pg_get_userbyid(nspowner) from pg_namespace where nspname = 'drizzle'`,
      );
      expect(owners.rows.map((r) => r.owner)).toEqual([NEON_OWNER]);
      expect((await fresh.client.query(`select 1 from pg_roles where rolname in ('mssn_app', 'mssn_migrator')`)).rows).toHaveLength(0);
    } finally {
      await fresh.client.close();
    }
  });

  it("stops if an existing role has a power it must not have, and changes nothing", async () => {
    // As a superuser: the only kind of owner whose ALTER ROLE on someone else's role gets as far
    // as the check (Neon's owner would already be refused by the ALTER ROLE).
    const fresh = await createTestDb();
    try {
      await fresh.client.exec("create role mssn_app login createdb");
      await expect(fresh.client.exec(rolesScript())).rejects.toThrow(/Role mssn_app has an attribute/);
      await fresh.client.exec("rollback");
      expect((await fresh.client.query(`select 1 from pg_roles where rolname = 'mssn_migrator'`)).rows).toHaveLength(0);
    } finally {
      await fresh.client.close();
    }
  });
});
