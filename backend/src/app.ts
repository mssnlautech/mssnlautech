import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";
import type { Pool } from "pg";
import type { Logger } from "pino";
import type { Database } from "./db";
import type { Env } from "./env";
import { toPublicError } from "./lib/errors";
import { healthRoutes } from "./routes/health";

declare module "fastify" {
  interface FastifyInstance {
    config: Env;
    db: Database;
    pool: Pool;
  }
}

/** Trust the nearest N proxies (same meaning as Express's numeric "trust proxy"). */
const hopCount = (hops: number) => (_address: string, hop: number) => hop < hops;

type Deps = { env: Env; log: Logger; db: Database; pool: Pool };

export async function buildApp({ env, log, db, pool }: Deps) {
  const app = Fastify({
    loggerInstance: log,
    // Express-style "trust proxy": how many hops to believe in X-Forwarded-For. See backend/README.md.
    trustProxy: typeof env.TRUST_PROXY === "number" ? hopCount(env.TRUST_PROXY) : env.TRUST_PROXY,
    // Our own id per request. An incoming x-request-id is untrusted and ignored.
    requestIdHeader: false,
    genReqId: () => randomUUID(),
    bodyLimit: 100 * 1024,
    requestTimeout: 15_000,
    // Longer than a load balancer's idle timeout, so a reused connection is never closed under it.
    keepAliveTimeout: 65_000,
    routerOptions: { maxParamLength: 100 },
    forceCloseConnections: "idle",
  });
  // Node requires headersTimeout above keepAliveTimeout.
  (app.server as Server).headersTimeout = 66_000;

  app.decorate("config", env);
  app.decorate("db", db);
  app.decorate("pool", pool);
  app.addHook("onClose", async () => {
    await pool.end();
  });

  await app.register(helmet, {
    // A JSON API: no pages, so the strictest CSP is fine. same-site lets a sibling subdomain read responses.
    crossOriginResourcePolicy: { policy: "same-site" },
  });

  await app.register(cors, {
    // Exact origins only. Empty list = no cross-origin browser access (same-origin and server calls still work).
    origin: env.CORS_ALLOWED_ORIGINS,
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"],
    maxAge: 600,
  });

  await app.register(cookie, env.COOKIE_SECRET ? { secret: env.COOKIE_SECRET } : {});

  await app.register(rateLimit, {
    global: true,
    max: 100,
    timeWindow: "1 minute",
    // In-memory counters: correct for one instance. Use a shared store before scaling out.
    errorResponseBuilder: (_req, context) =>
      Object.assign(new Error(`Too many requests. Try again in ${context.after}.`), { statusCode: context.statusCode }),
  });

  app.addHook("onSend", async (request, reply) => {
    void reply.header("x-request-id", request.id);
  });

  app.setNotFoundHandler((request, reply) => {
    void reply.status(404).send({ error: { code: "not_found", message: "Not found." }, requestId: request.id });
  });

  // The only place errors become responses. Nothing but the mapped public shape leaves the process.
  app.setErrorHandler((error, request, reply) => {
    const pub = toPublicError(error);
    if (pub.statusCode >= 500) {
      request.log.error({ err: error }, "request failed");
    } else {
      request.log.warn({ status: pub.statusCode, code: pub.code }, "request rejected");
    }
    void reply.status(pub.statusCode).send({
      error: { code: pub.code, message: pub.message, ...(pub.issues ? { issues: pub.issues } : {}) },
      requestId: request.id,
    });
  });

  await app.register(healthRoutes);

  return app;
}
