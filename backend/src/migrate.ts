// Applies the database migrations, the same way `npm run db:migrate` (drizzle-kit) does and in the
// same table, but from a built release: staging deploys run it on the server (mssn-deploy
// --staging), where the SQL files travel in backend/migrations next to dist/.
//
// Production migrations are still applied by hand, with approval each time. So this refuses to
// run unless SITE_ENV=staging, or it is given --production on purpose.
//
//   node dist/migrate.js              (staging)
//   node dist/migrate.js --production (only when a production migration has been approved)

import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { migrationEnvSchema, parseEnv } from "./env";

if (process.env.SITE_ENV !== "staging" && !process.argv.includes("--production")) {
  process.stderr.write("migrate: runs on staging only (SITE_ENV=staging); production migrations need --production and approval\n");
  process.exit(2);
}

const folder = process.env.MIGRATIONS_DIR ?? fileURLToPath(new URL("../migrations", import.meta.url));
const { DATABASE_URL_UNPOOLED } = parseEnv(migrationEnvSchema, process.env);
// One connection, and room for Neon to wake a suspended database.
const pool = new Pool({ connectionString: DATABASE_URL_UNPOOLED, max: 1, connectionTimeoutMillis: 30_000 });
try {
  // A Neon schema-only branch has the tables but an empty migrations ledger: migrating would start
  // again from 0000 and fail half way. It needs the one-time bootstrap first.
  const { rows } = await pool.query<{ tables: boolean; ledger: boolean }>(
    "select to_regclass('public.members') is not null as tables, to_regclass('drizzle.__drizzle_migrations') is not null as ledger",
  );
  const history = rows[0]!.ledger ? (await pool.query("select 1 from drizzle.__drizzle_migrations limit 1")).rowCount : 0;
  if (rows[0]!.tables && !history) {
    process.stderr.write(
      "migrate: this database has the tables but no migration history (a schema-only branch). " +
        "Bootstrap it once first: sudo mssn-deploy --staging --bootstrap-sql <newest migration on production> " +
        "(deploy/server/README.md, Staging)\n",
    );
    process.exit(3);
  }
  await migrate(drizzle({ client: pool }), { migrationsFolder: folder });
  process.stdout.write("migrate: the database is up to date\n");
} catch (err) {
  process.stderr.write(`migrate: failed: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
