// Local demo only: the real API on an in-memory Postgres (PGlite), with demo accounts and sample
// data, so the portal can be tried on localhost without any database. Everything is lost when it
// stops. Never point this at real data, and never deploy it.
//
//   npx tsx scripts/demo.ts        then open http://localhost:3000/login
//
// The frontend needs BACKEND_URL=http://localhost:10000 in frontend/.env.local, and so does the
// admin dashboard (mssnlautech-admin/.env.local) to leave preview mode.

import { createServer } from "node:http";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { buildApp } from "../src/app";
import type { Mail } from "../src/auth/mailer";
import type { Database } from "../src/db";
import * as schema from "../src/db/schema";
import { DAWRAH_EMAIL, DAWRAH_ONE_DAY_EMAIL, DEMO_ACCOUNTS, seedDemoData } from "../src/demo/seed";
import { loadEnv } from "../src/env";
import { createLogger } from "../src/logger";
import { inspectStream, type ObjectStore } from "../src/storage/r2";

const PORT = 10000;
const ORIGIN = "http://localhost:3000";
/** The admin dashboard (the mssnlautech-admin repo, `npm run dev` on port 3001). */
const ADMIN_ORIGIN = "http://localhost:3001";
const PASSWORD = "salaam-portal-demo-26";
/** Stands in for R2: uploads (Golden Ink, the library) go here and stay in memory. */
const FILES_PORT = 10001;

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("The demo server never runs in production.");

  const client = new PGlite();
  const db = drizzle(client, { schema }) as unknown as Database;
  await migrate(drizzle(client, { schema }), { migrationsFolder: "src/db/migrations" });

  const env = loadEnv({
    NODE_ENV: "development",
    PORT: String(PORT),
    LOG_LEVEL: "warn",
    // Never connected to: the in-memory database is handed to the app directly.
    DATABASE_URL: "postgresql://demo:demo@127.0.0.1:1/demo",
    BETTER_AUTH_SECRET: "demo-only-better-auth-secret-0123456789",
    AUDIT_HMAC_SECRET: "demo-only-audit-hmac-secret-9876543210",
    APP_URL: ORIGIN,
    TRUSTED_ORIGINS: `${ORIGIN},${ADMIN_ORIGIN}`,
    TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
    BREVO_API_KEY: "demo",
    MAIL_FROM_ADDRESS: "noreply@example.org",
    MAIL_FROM_NAME: "MSSN LAUTECH",
    BREVO_LIST_ID: "1",
    BREVO_DOI_TEMPLATE_ID: "1",
    NEWSLETTER_CONFIRM_REDIRECT_URL: `${ORIGIN}/newsletter/confirmed`,
    TRUST_PROXY: "false",
  });

  // Files stay in memory too, behind presigned-style URLs on FILES_PORT.
  const files = new Map<string, { body: Buffer; contentType: string }>();
  const fileUrl = (key: string) => `http://localhost:${FILES_PORT}/${encodeURIComponent(key)}`;
  const fileServer = createServer((req, res) => {
    res.setHeader("access-control-allow-origin", ORIGIN);
    res.setHeader("access-control-allow-methods", "GET, PUT");
    res.setHeader("access-control-allow-headers", "content-type");
    const url = new URL(req.url ?? "/", fileUrl(""));
    const key = decodeURIComponent(url.pathname.slice(1));
    if (req.method === "OPTIONS") return void res.writeHead(204).end();
    if (req.method === "PUT") {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        files.set(key, { body: Buffer.concat(chunks), contentType: req.headers["content-type"] ?? "application/octet-stream" });
        res.writeHead(200).end();
      });
      return;
    }
    const file = req.method === "GET" ? files.get(key) : undefined;
    if (!file) return void res.writeHead(404).end();
    const name = (url.searchParams.get("filename") ?? "file").replace(/["\\\r\n]/g, "");
    res.writeHead(200, { "content-type": file.contentType, "content-disposition": `attachment; filename="${name}"` }).end(file.body);
  });
  const objectStore: ObjectStore = {
    presignUpload: async (key) => fileUrl(key),
    presignDownload: async (key, { filename }) => `${fileUrl(key)}?filename=${encodeURIComponent(filename)}`,
    head: async (key) => (files.has(key) ? { sizeBytes: files.get(key)!.body.byteLength } : null),
    remove: async (key) => void files.delete(key),
    inspect: async (key, opts) => {
      const file = files.get(key);
      return file ? inspectStream(new Blob([new Uint8Array(file.body)]).stream(), opts) : null;
    },
  };

  // Emails stay in memory; the console only says that one went out.
  const sent: Mail[] = [];
  const app = await buildApp({
    env,
    log: createLogger("warn"),
    db,
    close: () => client.close(),
    objectStore,
    mailer: {
      async send(mail) {
        sent.push(mail);
        process.stdout.write(`  [email] "${mail.subject}" to ${mail.to}\n`);
      },
    },
    verifyTurnstile: async () => {},
    responseFloorMs: 0,
    brevoFetch: async () => new Response("{}", { status: 201 }),
    // No Paystack locally: online payment shows as unavailable.
    paystackFetch: async () => new Response("{}", { status: 503 }),
  });
  await app.ready();

  await seedDemoData({
    app,
    db,
    origin: ORIGIN,
    password: PASSWORD,
    sent,
    secureCookies: false,
    putFile: (key, body, contentType) => void files.set(key, { body, contentType }),
  });

  await new Promise<void>((resolve) => fileServer.listen(FILES_PORT, "localhost", resolve));
  await app.listen({ port: PORT, host: "localhost" });
  process.stdout.write(`
Demo API running on http://localhost:${PORT} (in-memory data, reset on every start)

Open http://localhost:3000/login and sign in with:
  ${DEMO_ACCOUNTS.verified.email}   / ${PASSWORD}   confirmed member (dues, CBT, tickets, GPA, welfare)
  ${DEMO_ACCOUNTS.pending.email}  / ${PASSWORD}   awaiting confirmation (locked screens)

Admin dashboard: http://localhost:3001/login, same accounts (demo@ is a super admin; pending@
is waiting in Members for verification).

Library: /portal/library (members), /organizer/library (review queue). Uploaded files are kept
in memory on http://localhost:${FILES_PORT}.

Dawrah: /events/dawrah ("Check status & certificate") and /events/dawrah/exam ("Check my
result"), with the Gmail ${DAWRAH_EMAIL}: three days attended, exam taken, certificate unlocked.
${DAWRAH_ONE_DAY_EMAIL} came on one day only, so their certificate shows the days attended.

Online payment is off (no Paystack). Press Ctrl+C to stop.
`);
}

main().catch((err) => {
  process.stderr.write(`Demo failed to start: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
