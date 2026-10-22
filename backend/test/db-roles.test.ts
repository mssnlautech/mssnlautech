import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "./helpers";

// Runs docs/db-roles.sql against the migrated in-process database and checks what each role
// can and cannot do. This proves the SQL is valid and the privileges behave as documented.
// It cannot prove how Neon itself provisions roles; see docs/db-roles.md.

let ctx: Awaited<ReturnType<typeof createTestDb>>;

beforeAll(async () => {
  ctx = await createTestDb();
  const script = readFileSync("docs/db-roles.sql", "utf8")
    .replace("REPLACE_WITH_MIGRATOR_PASSWORD", "migrator-test-password")
    .replace("REPLACE_WITH_APP_PASSWORD", "app-test-password");
  await ctx.client.exec(script);
});
afterAll(async () => {
  await ctx.client.close();
});

const can = async (role: string, privilege: string, table: string) => {
  const r = await ctx.client.query<{ ok: boolean }>(`select has_table_privilege($1, $2, $3) as ok`, [role, `public.${table}`, privilege]);
  return r.rows[0]!.ok;
};

describe("database roles", () => {
  it("hands ownership of the schema objects to the migrator", async () => {
    const r = await ctx.client.query<{ tableowner: string }>(`select distinct tableowner from pg_tables where schemaname = 'public'`);
    expect(r.rows.map((x) => x.tableowner)).toEqual(["mssn_migrator"]);
    const fn = await ctx.client.query<{ owner: string }>(
      `select pg_get_userbyid(proowner) as owner from pg_proc where proname = 'audit_log_reject_changes'`,
    );
    expect(fn.rows[0]!.owner).toBe("mssn_migrator");
  });

  it("gives the app row access to ordinary tables", async () => {
    for (const table of ["members", "user", "session", "rate_limits", "payments"]) {
      for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
        expect(await can("mssn_app", privilege, table), `${privilege} ${table}`).toBe(true);
      }
    }
  });

  it("lets the app only read and append to audit_log", async () => {
    expect(await can("mssn_app", "SELECT", "audit_log")).toBe(true);
    expect(await can("mssn_app", "INSERT", "audit_log")).toBe(true);
    expect(await can("mssn_app", "UPDATE", "audit_log")).toBe(false);
    expect(await can("mssn_app", "DELETE", "audit_log")).toBe(false);
    expect(await can("mssn_app", "TRUNCATE", "audit_log")).toBe(false);
  });

  it("denies the app any DDL", async () => {
    const r = await ctx.client.query<{ ok: boolean }>(`select has_schema_privilege('mssn_app', 'public', 'CREATE') as ok`);
    expect(r.rows[0]!.ok).toBe(false);
    await ctx.client.exec("set role mssn_app");
    try {
      await expect(ctx.client.exec("create table sneaky (id int)")).rejects.toThrow(/permission denied/i);
      await expect(ctx.client.exec("alter table members add column x int")).rejects.toThrow(/must be owner|permission denied/i);
      await expect(ctx.client.exec("drop table members")).rejects.toThrow(/must be owner|permission denied/i);
    } finally {
      await ctx.client.exec("reset role");
    }
  });

  it("actually enforces the audit_log restriction when acting as the app role", async () => {
    await ctx.client.exec("insert into audit_log (action) values ('roles.test')");
    await ctx.client.exec("set role mssn_app");
    try {
      await ctx.client.exec("insert into audit_log (action) values ('roles.test.app')");
      await expect(ctx.client.exec("update audit_log set action = 'tampered'")).rejects.toThrow(/permission denied/i);
      await expect(ctx.client.exec("delete from audit_log")).rejects.toThrow(/permission denied/i);
    } finally {
      await ctx.client.exec("reset role");
    }
  });

  it("lets the migrator change the schema, and future tables are readable and writable by the app", async () => {
    await ctx.client.exec("set role mssn_migrator");
    try {
      await ctx.client.exec("create table future_thing (id int primary key)");
    } finally {
      await ctx.client.exec("reset role");
    }
    expect(await can("mssn_app", "SELECT", "future_thing")).toBe(true);
    expect(await can("mssn_app", "INSERT", "future_thing")).toBe(true);
    expect(await can("mssn_app", "DELETE", "future_thing")).toBe(true);
  });

  it("neither role is a superuser or can create roles or databases", async () => {
    const r = await ctx.client.query<{ rolname: string; rolsuper: boolean; rolcreaterole: boolean; rolcreatedb: boolean; rolbypassrls: boolean }>(
      `select rolname, rolsuper, rolcreaterole, rolcreatedb, rolbypassrls from pg_roles where rolname in ('mssn_app','mssn_migrator')`,
    );
    expect(r.rows).toHaveLength(2);
    for (const row of r.rows) {
      expect(row.rolsuper).toBe(false);
      expect(row.rolcreaterole).toBe(false);
      expect(row.rolcreatedb).toBe(false);
      expect(row.rolbypassrls).toBe(false);
    }
  });
});
