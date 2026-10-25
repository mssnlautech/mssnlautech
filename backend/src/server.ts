import { buildApp } from "./app";
import { purgeStaleBuckets } from "./auth/rate-limit";
import { createDb } from "./db";
import { loadEnv, type Env } from "./env";
import { createLogger } from "./logger";

const SHUTDOWN_GRACE_MS = 10_000;
const PURGE_EVERY_MS = 60 * 60 * 1000;

async function main() {
  let env: Env;
  try {
    env = loadEnv();
  } catch (err) {
    // Fail fast. The message names variables and rules only, never values.
    process.stderr.write(`${(err as Error).message}\n`);
    process.exit(1);
  }

  const log = createLogger(env.LOG_LEVEL);
  const { db, pool } = createDb(env.DATABASE_URL, log);
  const app = await buildApp({ env, log, db, close: () => pool.end() });

  // Housekeeping for the Postgres-backed rate limiter.
  const purge = setInterval(() => {
    purgeStaleBuckets(db).catch((err: unknown) => log.error({ errorName: err instanceof Error ? err.name : "unknown" }, "rate limit purge failed"));
  }, PURGE_EVERY_MS);
  purge.unref();

  let closing = false;
  const shutdown = async (reason: string, exitCode: number) => {
    if (closing) return;
    closing = true;
    log.info({ reason }, "shutting down");
    const force = setTimeout(() => {
      log.error("shutdown took too long, forcing exit");
      process.exit(1);
    }, SHUTDOWN_GRACE_MS);
    force.unref();
    try {
      // Stops accepting connections, finishes in-flight requests and queued emails, then closes the pool.
      await app.close();
    } catch (err) {
      log.error({ err }, "error during shutdown");
      exitCode = 1;
    }
    process.exit(exitCode);
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM", 0));
  process.on("SIGINT", () => void shutdown("SIGINT", 0));
  process.on("unhandledRejection", (err) => {
    log.fatal({ err }, "unhandled rejection");
    void shutdown("unhandledRejection", 1);
  });
  process.on("uncaughtException", (err) => {
    log.fatal({ err }, "uncaught exception");
    void shutdown("uncaughtException", 1);
  });

  await app.listen({ host: env.HOST, port: env.PORT });
}

main().catch((err) => {
  process.stderr.write(`Failed to start: ${err instanceof Error ? err.message : "unknown error"}\n`);
  process.exit(1);
});
