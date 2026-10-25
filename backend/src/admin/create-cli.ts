import { parseArgs } from "node:util";
import { loadEnv } from "../env";
import { createLogger } from "../logger";
import { createDb } from "../db";
import { AdminCreateError, grantSuperAdmin } from "./grant-super-admin";

// One-off command: npm run admin:create -- --email someone@example.com
// Makes an existing, email-verified member the first super admin. Not reachable over HTTP.
// In production it refuses unless you also pass --confirm-production.

async function main() {
  const { values } = parseArgs({
    options: {
      email: { type: "string" },
      "confirm-production": { type: "boolean", default: false },
    },
    strict: true,
  });

  if (!values.email) {
    process.stderr.write("Usage: npm run admin:create -- --email <address> [--confirm-production]\n");
    process.exit(1);
  }
  if (process.env.NODE_ENV === "production" && !values["confirm-production"]) {
    process.stderr.write("Refusing to run with NODE_ENV=production. Pass --confirm-production if you really mean it.\n");
    process.exit(1);
  }

  const env = loadEnv();
  const log = createLogger("silent");
  const { db, pool } = createDb(env.DATABASE_URL, log);
  try {
    const result = await grantSuperAdmin(db, env.AUDIT_HMAC_SECRET, values.email);
    process.stdout.write(result.changed ? "Super admin role granted.\n" : "That member already is a super admin.\n");
  } catch (err) {
    if (err instanceof AdminCreateError) {
      process.stderr.write(`${err.message}\n`);
      process.exitCode = 1;
    } else {
      process.stderr.write("Failed. Check the database connection and that migrations have been applied.\n");
      process.exitCode = 1;
    }
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  process.stderr.write("Failed to run.\n");
  process.exit(1);
});
