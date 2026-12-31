import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";
import type { Logger } from "pino";
import { createAuth, type Auth } from "./auth/auth";
import { createOriginGuard } from "./auth/csrf";
import { clientIpGetter, createProxyGuard } from "./auth/proxy";
import { requireAuth } from "./auth/guards";
import { Background, createBrevoMailer, createLogMailer, type Mailer } from "./auth/mailer";
import { createTurnstileVerifier, type TurnstileVerifier } from "./auth/turnstile";
import type { Database } from "./db";
import type { Env } from "./env";
import { toPublicError } from "./lib/errors";
import { QuietHealthLogController } from "./lib/log-controller";
import { createDoiClient } from "./newsletter/brevo";
import { createPaystackClient } from "./payments/paystack";
import { createR2Store, type ObjectStore } from "./storage/r2";
import { adminRoutes } from "./routes/admin";
import { accountRoutes, publicAuthRoutes, type AuthRouteDeps } from "./routes/auth";
import { cbtRoutes } from "./routes/cbt";
import { cbtAdminRoutes } from "./routes/cbt-admin";
import { dawrahAdminRoutes, dawrahRoutes } from "./routes/dawrah";
import { dawrahExamAdminRoutes, dawrahExamRoutes } from "./routes/dawrah-exam";
import { eventRoutes } from "./routes/events";
import { goldenInkAdminRoutes, goldenInkRoutes } from "./routes/golden-ink";
import { gpaRoutes } from "./routes/gpa";
import { healthRoutes } from "./routes/health";
import { counselingRoutes } from "./routes/counseling";
import { emergencyRoutes } from "./routes/emergency";
import { hostelRoutes } from "./routes/hostel";
import { libraryAdminRoutes, libraryMemberRoutes, libraryRoutes } from "./routes/library";
import { meRoutes } from "./routes/me";
import { newsletterRoutes } from "./routes/newsletter";
import { paymentRoutes, paystackWebhookRoutes } from "./routes/payments";

declare module "fastify" {
  interface FastifyInstance {
    config: Env;
    db: Database;
    auth: Auth;
    background: Background;
  }
}

/** Trust the nearest N proxies (same meaning as Express's numeric "trust proxy"). */
const hopCount = (hops: number) => (_address: string, hop: number) => hop < hops;

type Deps = {
  env: Env;
  log: Logger;
  db: Database;
  /** Releases the database connection(s). Called once the server has stopped. */
  close: () => Promise<void>;
  /** Overrides for tests. Production builds the real Brevo mailer and Turnstile verifier from env. */
  mailer?: Mailer;
  verifyTurnstile?: TurnstileVerifier;
  responseFloorMs?: number;
  /** Stands in for fetch in the newsletter's Brevo calls (tests only). */
  brevoFetch?: typeof fetch;
  /** Stands in for fetch in Paystack calls (tests only). */
  paystackFetch?: typeof fetch;
  /** Stands in for the R2 bucket (tests only). */
  objectStore?: ObjectStore;
};

export async function buildApp({ env, log, db, close, mailer, verifyTurnstile, responseFloorMs, brevoFetch, paystackFetch, objectStore }: Deps) {
  const app = Fastify({
    loggerInstance: log,
    logController: new QuietHealthLogController(),
    // Express-style "trust proxy": how many hops to believe in X-Forwarded-For. It only takes
    // effect through request.clientIp, and only for requests that carried the proxy secret
    // (auth/proxy.ts). See docs/production-checklist.md.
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

  const background = new Background(log);
  // Staging (demo data, staging.mssnlautech.org) never emails anyone and never touches the
  // newsletter list: emails go to the log and the newsletter sign-up is answered as if it worked.
  const staging = env.SITE_ENV === "staging";
  if (staging) log.warn("SITE_ENV=staging: emails are written to the log, not sent");
  const newsletterFetch = brevoFetch ?? (staging ? async () => new Response("{}", { status: 201 }) : undefined);
  const theMailer =
    mailer ??
    (staging
      ? createLogMailer(log)
      : createBrevoMailer({
          apiKey: env.BREVO_API_KEY,
          fromAddress: env.MAIL_FROM_ADDRESS,
          fromName: env.MAIL_FROM_NAME,
          replyTo: env.MAIL_REPLY_TO_ADDRESS,
        }));
  const auth = createAuth({ env, db, mailer: theMailer, background, log });

  app.decorate("config", env);
  app.decorate("db", db);
  app.decorate("auth", auth);
  app.decorate("background", background);
  app.decorateRequest("auth", null);
  app.addHook("onClose", async () => {
    await background.idle();
    await close();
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

  // Before the rate limiter: requests without the proxy secret stop here, and the limiter keys on
  // the client address this decides.
  app.decorateRequest("clientIp", { getter: clientIpGetter });
  app.addHook("onRequest", createProxyGuard(env.BACKEND_PROXY_SECRET));

  await app.register(rateLimit, {
    global: true,
    keyGenerator: (request) => request.clientIp,
    max: 100,
    timeWindow: "1 minute",
    // Coarse, in-memory, per instance. The auth routes have their own Postgres-backed limits on top.
    errorResponseBuilder: (_req, context) =>
      Object.assign(new Error(`Too many requests. Try again in ${context.after}.`), { statusCode: context.statusCode }),
  });

  // CSRF: every state-changing request needs an Origin from TRUSTED_ORIGINS. Runs before routing logic.
  app.addHook("onRequest", createOriginGuard(env.TRUSTED_ORIGINS));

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
    if (pub.retryAfterSec) void reply.header("retry-after", String(pub.retryAfterSec));
    void reply.status(pub.statusCode).send({
      error: { code: pub.code, message: pub.message, ...(pub.issues ? { issues: pub.issues } : {}), ...(pub.details ? { details: pub.details } : {}) },
      requestId: request.id,
    });
  });

  const routeDeps: AuthRouteDeps = {
    env,
    db,
    auth,
    mailer: theMailer,
    background,
    verifyTurnstile: verifyTurnstile ?? createTurnstileVerifier(env.TURNSTILE_SECRET_KEY),
    responseFloorMs: responseFloorMs ?? 600,
  };

  // Public: health checks, the sign-up / sign-in / verify / reset flows, the newsletter signup and
  // (below) Golden Ink entries. Nothing else belongs here.
  await app.register(healthRoutes);
  await app.register(publicAuthRoutes(routeDeps));
  await app.register(
    newsletterRoutes({
      env,
      db,
      verifyTurnstile: routeDeps.verifyTurnstile,
      requestDoubleOptIn: createDoiClient({
        apiKey: env.BREVO_API_KEY,
        listId: env.BREVO_LIST_ID,
        templateId: env.BREVO_DOI_TEMPLATE_ID,
        redirectionUrl: env.NEWSLETTER_CONFIRM_REDIRECT_URL,
        fetchImpl: newsletterFetch,
      }),
      // Longer than the auth floor: the real path waits on Turnstile and Brevo, the others on neither.
      responseFloorMs: responseFloorMs ?? 1_500,
    }),
  );

  const store =
    objectStore ??
    (env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_BUCKET
      ? createR2Store({ accountId: env.R2_ACCOUNT_ID, accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, bucket: env.R2_BUCKET })
      : null);
  // Public too: entrants need no account. Protected by Turnstile, a rate limit and one entry per person.
  await app.register(goldenInkRoutes({ env, db, store, mailer: theMailer, background, verifyTurnstile: routeDeps.verifyTurnstile }));
  await app.register(dawrahRoutes({ env, db, verifyTurnstile: routeDeps.verifyTurnstile }));
  // The Dawrah exam: no account either; Gmail from attendance + the exam code from the hall.
  await app.register(dawrahExamRoutes({ env, db, verifyTurnstile: routeDeps.verifyTurnstile }));
  // The materials library's list of approved titles: public, like a catalogue. Files need an account.
  await app.register(libraryRoutes({ db }));

  const portalDeps = { auditSecret: env.AUDIT_HMAC_SECRET, db, mailer: theMailer, background, appUrl: env.APP_URL };
  const paystack = env.PAYSTACK_SECRET_KEY ? createPaystackClient({ secretKey: env.PAYSTACK_SECRET_KEY, fetchImpl: paystackFetch }) : null;

  // Paystack's webhook: public, believed only for its signature. Its own scope, so its raw-body
  // parser applies to nothing else.
  await app.register(paystackWebhookRoutes({ ...portalDeps, paystack, secretKey: env.PAYSTACK_SECRET_KEY }));

  // Everything else is private by default: a new route registered inside this scope needs a
  // verified, signed-in member without anyone having to remember to ask for it.
  await app.register(async (scope) => {
    scope.addHook("preHandler", requireAuth);
    await scope.register(meRoutes({ auditSecret: env.AUDIT_HMAC_SECRET, db }));
    await scope.register(accountRoutes(routeDeps));
    await scope.register(adminRoutes({ auditSecret: env.AUDIT_HMAC_SECRET, db }));
    await scope.register(gpaRoutes({ db }));
    await scope.register(hostelRoutes(portalDeps));
    await scope.register(emergencyRoutes(portalDeps));
    await scope.register(counselingRoutes({ auditSecret: env.AUDIT_HMAC_SECRET, db }));
    await scope.register(eventRoutes(portalDeps));
    await scope.register(cbtRoutes({ db }));
    await scope.register(cbtAdminRoutes({ auditSecret: env.AUDIT_HMAC_SECRET, db }));
    await scope.register(paymentRoutes({ ...portalDeps, paystack }));
    await scope.register(goldenInkAdminRoutes({ db, store }));
    await scope.register(dawrahAdminRoutes({ auditSecret: env.AUDIT_HMAC_SECRET, db }));
    await scope.register(dawrahExamAdminRoutes({ auditSecret: env.AUDIT_HMAC_SECRET, db }));
    await scope.register(libraryMemberRoutes({ env, db, store }));
    await scope.register(libraryAdminRoutes({ env, db, store }));
  });

  return app;
}
