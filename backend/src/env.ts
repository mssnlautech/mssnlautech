import { z } from "zod";

// Validated once at boot. Failure messages name the variable and the rule, never the value.

function isPostgresUrl(value: string) {
  try {
    const url = new URL(value);
    return (url.protocol === "postgres:" || url.protocol === "postgresql:") && url.hostname !== "";
  } catch {
    return false;
  }
}

const hostOf = (value: string) => {
  try {
    return new URL(value).hostname;
  } catch {
    return "";
  }
};
const isNeon = (value: string) => hostOf(value).endsWith(".neon.tech");
const isPooler = (value: string) => hostOf(value).includes("-pooler");

const postgresUrl = z.string().refine(isPostgresUrl, "must be a postgres:// or postgresql:// connection string");

/** A positive whole number written as plain digits ("5", not "5.0", "0x5" or "5e0"). */
const positiveId = z
  .string("is required")
  .regex(/^[1-9]\d{0,9}$/, "must be a positive whole number")
  .transform(Number);

/** Empty means unset, so `KEY=` in an env file behaves like leaving the line out. */
const optionalEmail = z.preprocess((v) => (v === "" ? undefined : v), z.email("must be an email address").optional());

/** Empty means unset, and stray whitespace from a pasted value is dropped. */
const optionalText = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : typeof v === "string" ? v.trim() : v), schema.optional());

/** Cloudflare R2, where Golden Ink essays are stored. All four or none. */
const r2Fields = {
  R2_ACCOUNT_ID: optionalText(z.string().regex(/^[a-f0-9]{32}$/, "must be the 32-character Cloudflare account id")),
  R2_ACCESS_KEY_ID: optionalText(z.string().min(16, "must be an R2 API token's access key id")),
  R2_SECRET_ACCESS_KEY: optionalText(z.string().min(32, "must be an R2 API token's secret access key")),
  R2_BUCKET: optionalText(z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/, "must be a bucket name")),
};
const R2_NAMES = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"] as const;

function checkR2(env: Partial<Record<(typeof R2_NAMES)[number], string>>, ctx: z.RefinementCtx) {
  const set = R2_NAMES.filter((name) => env[name] !== undefined);
  if (set.length === 0 || set.length === R2_NAMES.length) return;
  for (const name of R2_NAMES.filter((n) => env[n] === undefined)) {
    ctx.addIssue({ code: "custom", path: [name], message: "is required when any R2_ variable is set" });
  }
}

function parseUrl(value: string) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/** A browser origin: scheme + host (+ port), no path, no wildcard. */
function isOrigin(value: string) {
  if (value.includes("*")) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && url.origin === value;
  } catch {
    return false;
  }
}

/** TRUST_PROXY: "false", a hop count ("3"), or a comma-separated list of proxy IPs/CIDRs. Never plain "true". */
function parseTrustProxy(value: string): boolean | number | string[] {
  const v = value.trim().toLowerCase();
  if (v === "false" || v === "0" || v === "") return false;
  if (/^\d+$/.test(v)) return Number(v);
  return value.split(",").map((s) => s.trim()).filter(Boolean);
}

const runtimeEnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    /**
     * Which copy of the site this is. "staging" (staging.mssnlautech.org, demo data) runs as
     * production otherwise, but writes emails to the log instead of sending them, fakes the
     * newsletter sign-up, and accepts Cloudflare's test Turnstile keys. Set by the server's
     * service file, never in backend.env.
     */
    SITE_ENV: z.enum(["production", "staging"]).default("production"),
    HOST: z.string().min(1).default("0.0.0.0"),
    PORT: z.coerce.number().int().min(1).max(65535).default(10000),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
    /** Pooled connection string (Neon host contains "-pooler"). */
    DATABASE_URL: postgresUrl,
    /** Exact browser origins allowed to call the API cross-origin, comma separated. Empty = same-origin only. */
    CORS_ALLOWED_ORIGINS: z
      .string()
      .default("")
      .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean)),
    /** How many proxy hops to trust for the client IP. Must be set explicitly in production. */
    TRUST_PROXY: z.string().optional(),
    /** Signs cookies when signed cookies are used. At least 32 characters. */
    COOKIE_SECRET: z.string().min(32, "must be at least 32 characters").optional(),
    /**
     * Shared with the frontend's /api proxy, which sends it in X-Mssn-Proxy-Secret. Only requests
     * carrying it are served on /api/* and have their X-Forwarded-For believed. Required in production.
     */
    BACKEND_PROXY_SECRET: z.preprocess((v) => (v === "" ? undefined : v), z.string().min(32, "must be at least 32 characters").optional()),

    /** Signs and encrypts auth tokens and cookies. Random, at least 32 characters. */
    BETTER_AUTH_SECRET: z.string().min(32, "must be at least 32 characters"),
    /** Public origin of the site as the browser sees it (the Next app). Used for auth base URL and email links. */
    APP_URL: z.string().refine(isOrigin, "must be an exact origin like https://example.org (no path)"),
    /** Origins allowed to make state-changing requests (CSRF check). Must include APP_URL. */
    TRUSTED_ORIGINS: z.string().transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean)),
    /** Cloudflare Turnstile secret key, verified server-side on sign-up and password reset. */
    TURNSTILE_SECRET_KEY: z.string().min(1, "is required"),
    /** Brevo transactional email API key. */
    BREVO_API_KEY: z.string().min(1, "is required"),
    MAIL_FROM_ADDRESS: z.email("must be an email address"),
    MAIL_FROM_NAME: z.string().trim().min(1, "is required").max(100),
    /** Optional Reply-To on transactional mail (verification, reset), e.g. a monitored inbox. */
    MAIL_REPLY_TO_ADDRESS: optionalEmail,
    /** Brevo contact list newsletter subscribers are added to (Contacts → Lists). */
    BREVO_LIST_ID: positiveId,
    /** Brevo double opt-in template that carries the confirmation link. */
    BREVO_DOI_TEMPLATE_ID: positiveId,
    /** Page on our site the confirmation link lands on. Same origin as APP_URL. */
    NEWSLETTER_CONFIRM_REDIRECT_URL: z.string("is required").min(1, "is required"),
    /** HMAC key for hashing client IPs in the audit log and rate-limit keys. At least 32 characters. */
    AUDIT_HMAC_SECRET: z.string().min(32, "must be at least 32 characters"),
    /** Temporary secret for the isolated first-super-admin signup flow. Backend only; remove after use. */
    INITIAL_ADMIN_SETUP_TOKEN: optionalText(z.string().min(32, "must be at least 32 characters").max(512, "must be at most 512 characters")),
    /**
     * Paystack secret key (sk_live_... or sk_test_...). Also verifies webhook signatures. Optional:
     * without it the payment routes answer 503 and the rest of the API is unaffected.
     */
    PAYSTACK_SECRET_KEY: z.preprocess(
      (v) => (v === "" ? undefined : v),
      z.string().regex(/^sk_(live|test)_[A-Za-z0-9]{20,}$/, "must be a Paystack secret key (sk_live_... or sk_test_...)").optional(),
    ),
    /**
     * Cloudflare R2, where Golden Ink essays are stored. Optional, all four or none: without them
     * the Golden Ink routes answer 503 and the rest of the API is unaffected.
     */
    ...r2Fields,
  })
  .superRefine((env, ctx) => {
    checkR2(env, ctx);
    if (isNeon(env.DATABASE_URL) && !isPooler(env.DATABASE_URL)) {
      ctx.addIssue({ code: "custom", path: ["DATABASE_URL"], message: "must be the pooled Neon URL (host contains -pooler)" });
    }
    for (const origin of env.CORS_ALLOWED_ORIGINS) {
      if (!isOrigin(origin)) {
        ctx.addIssue({ code: "custom", path: ["CORS_ALLOWED_ORIGINS"], message: "every entry must be an exact origin like https://example.org (no wildcard, no path)" });
        break;
      }
      if (env.NODE_ENV === "production" && !origin.startsWith("https://")) {
        ctx.addIssue({ code: "custom", path: ["CORS_ALLOWED_ORIGINS"], message: "must be https in production" });
        break;
      }
    }
    if (env.TRUSTED_ORIGINS.length === 0) {
      ctx.addIssue({ code: "custom", path: ["TRUSTED_ORIGINS"], message: "must list at least one origin" });
    }
    for (const origin of env.TRUSTED_ORIGINS) {
      if (!isOrigin(origin)) {
        ctx.addIssue({ code: "custom", path: ["TRUSTED_ORIGINS"], message: "every entry must be an exact origin like https://example.org (no wildcard, no path)" });
        break;
      }
      if (env.NODE_ENV === "production" && !origin.startsWith("https://")) {
        ctx.addIssue({ code: "custom", path: ["TRUSTED_ORIGINS"], message: "must be https in production" });
        break;
      }
    }
    if (isOrigin(env.APP_URL)) {
      if (!env.TRUSTED_ORIGINS.includes(env.APP_URL)) {
        ctx.addIssue({ code: "custom", path: ["TRUSTED_ORIGINS"], message: "must include APP_URL" });
      }
      if (env.NODE_ENV === "production" && !env.APP_URL.startsWith("https://")) {
        ctx.addIssue({ code: "custom", path: ["APP_URL"], message: "must be https in production" });
      }
    }
    if (env.BETTER_AUTH_SECRET === env.AUDIT_HMAC_SECRET) {
      ctx.addIssue({ code: "custom", path: ["AUDIT_HMAC_SECRET"], message: "must differ from BETTER_AUTH_SECRET" });
    }
    const redirect = parseUrl(env.NEWSLETTER_CONFIRM_REDIRECT_URL);
    if (!redirect || (redirect.protocol !== "https:" && redirect.protocol !== "http:") || redirect.username || redirect.password) {
      ctx.addIssue({ code: "custom", path: ["NEWSLETTER_CONFIRM_REDIRECT_URL"], message: "must be an absolute http(s) URL" });
    } else {
      if (env.NODE_ENV === "production" && redirect.protocol !== "https:") {
        ctx.addIssue({ code: "custom", path: ["NEWSLETTER_CONFIRM_REDIRECT_URL"], message: "must be https in production" });
      }
      if (isOrigin(env.APP_URL) && redirect.origin !== env.APP_URL) {
        ctx.addIssue({ code: "custom", path: ["NEWSLETTER_CONFIRM_REDIRECT_URL"], message: "must be a page on APP_URL" });
      }
    }
    // Cloudflare's published test secrets (1x always passes, 2x always fails, 3x "already spent").
    // Staging holds only demo data and uses them on purpose.
    if (env.NODE_ENV === "production" && env.SITE_ENV !== "staging" && /^[123]x0{31}AA$/.test(env.TURNSTILE_SECRET_KEY)) {
      ctx.addIssue({ code: "custom", path: ["TURNSTILE_SECRET_KEY"], message: "is a Cloudflare test key; production needs the real secret" });
    }
    if (env.NODE_ENV === "production" && env.BACKEND_PROXY_SECRET === undefined) {
      ctx.addIssue({ code: "custom", path: ["BACKEND_PROXY_SECRET"], message: "is required in production (see docs/production-checklist.md)" });
    }
    if (env.BACKEND_PROXY_SECRET !== undefined && [env.BETTER_AUTH_SECRET, env.AUDIT_HMAC_SECRET].includes(env.BACKEND_PROXY_SECRET)) {
      // It is also held by the frontend host, so it must not double as a key only the backend should have.
      ctx.addIssue({ code: "custom", path: ["BACKEND_PROXY_SECRET"], message: "must differ from BETTER_AUTH_SECRET and AUDIT_HMAC_SECRET" });
    }
    // A pasted value with a stray space or newline would differ from the other side's copy and
    // fail every check silently. Only the variable name is reported.
    if (env.NODE_ENV === "production") {
      for (const name of ["BACKEND_PROXY_SECRET", "BETTER_AUTH_SECRET", "AUDIT_HMAC_SECRET"] as const) {
        const value = env[name];
        if (value !== undefined && value !== value.trim()) {
          ctx.addIssue({ code: "custom", path: [name], message: "must not start or end with whitespace or a newline" });
        }
      }
    }
    if (env.NODE_ENV === "production" && env.TRUST_PROXY === undefined) {
      ctx.addIssue({ code: "custom", path: ["TRUST_PROXY"], message: "must be set explicitly in production (see backend/README.md)" });
    }
  })
  .transform((env) => ({ ...env, TRUST_PROXY: parseTrustProxy(env.TRUST_PROXY ?? "false") }));

/** What drizzle-kit needs. The direct connection, used for migrations only, never by the running app. */
export const migrationEnvSchema = z.object({
  DATABASE_URL_UNPOOLED: postgresUrl.refine(
    (value) => !isNeon(value) || !isPooler(value),
    "must be the direct (unpooled) Neon URL, without -pooler in the host",
  ),
});

/** What `npm run golden-ink:export` needs: the database, and R2 for essay links and downloads. */
export const goldenInkExportEnvSchema = z
  .object({ DATABASE_URL: postgresUrl, ...r2Fields })
  .superRefine((env, ctx) => checkR2(env, ctx));

/** What database-only admin CLIs (like Dawrah import/export/day management) need. */
export const databaseOnlyEnvSchema = z.object({ DATABASE_URL: postgresUrl });

export function parseEnv<T extends z.ZodType>(schema: T, source: Record<string, string | undefined>): z.output<T> {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  const lines = result.error.issues.map((i) => ` - ${i.path.join(".") || "(root)"}: ${i.message}`);
  throw new Error(
    `Invalid environment configuration:\n${lines.join("\n")}\nSet these in backend/.env.local (see .env.example). Values are never printed.`,
  );
}

export type Env = z.output<typeof runtimeEnvSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  return parseEnv(runtimeEnvSchema, source);
}
