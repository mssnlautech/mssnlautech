import { buildApp } from "./app";
import { createDb } from "./db";
import { loadEnv, type Env } from "./env";
import { createLogger } from "./logger";

const SHUTDOWN_GRACE_MS = 10_000;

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
  const app = await buildApp({ env, log, db, pool });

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
      // Stops accepting connections, finishes in-flight requests, then the onClose hook ends the pool.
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
