import { loadEnv } from "../env";
import { createLogger } from "../logger";
import { createDb } from "./index";
import { seedDatabase } from "./seed-data";

// Local development data only. Everything seeded is fake. Run with: ALLOW_SEED=true npm run db:seed

async function main() {
  // Two independent guards, both must pass.
  if (process.env.NODE_ENV === "production") {
    process.stderr.write("Refusing to seed: NODE_ENV is production.\n");
    process.exit(1);
  }
  if (process.env.ALLOW_SEED !== "true") {
    process.stderr.write("Refusing to seed: set ALLOW_SEED=true to confirm this is a development database.\n");
    process.exit(1);
  }

  const env = loadEnv();
  const log = createLogger(env.LOG_LEVEL);
  const { db, pool } = createDb(env.DATABASE_URL, log);

  try {
    await seedDatabase(db);
    log.info("seed complete");
  } catch (err) {
    log.error({ err }, "seed failed");
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  process.stderr.write(`Seed failed: ${err instanceof Error ? err.message : "unknown error"}\n`);
  process.exit(1);
});
