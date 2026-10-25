import { sql } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";

const READY_TIMEOUT_MS = 3_000;

export const healthRoutes: FastifyPluginAsync = async (app) => {
  // Liveness. Never touches the database, so a database blip cannot get the process restarted.
  // Exempt from rate limiting so the platform's health checks are never throttled.
  app.get("/health", { config: { rateLimit: false } }, async () => ({ status: "ok" }));

  // Readiness. Proves the app can reach Postgres. Rate limited like any other route.
  app.get("/ready", async (request, reply) => {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        app.db.execute(sql`select 1`),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("database check timed out")), READY_TIMEOUT_MS);
        }),
      ]);
      return { status: "ready" };
    } catch (err) {
      request.log.error({ err }, "readiness check failed");
      return reply.status(503).send({ status: "unavailable" });
    } finally {
      clearTimeout(timer);
    }
  });
};
