import { describe, expect, it } from "vitest";
import { pino } from "pino";
import { limiterKey, step, type BucketState, type Policy } from "../src/auth/rate-limit";
import { isDisposableEmail, normaliseEmail } from "../src/domain/email";
import { isCommonPassword, newPasswordSchema } from "../src/domain/passwords";
import { loadEnv } from "../src/env";
import { AppError, toPublicError } from "../src/lib/errors";
import { loggerOptions } from "../src/logger";
import { testEnv } from "./helpers";

describe("rate limit state machine", () => {
  const policy: Policy = { limit: 3, windowSec: 60, blockBaseSec: 10, blockMaxSec: 80 };
  const t0 = new Date("2027-01-01T00:00:00Z");
  const at = (sec: number) => new Date(t0.getTime() + sec * 1000);

  function hit(row: BucketState | null, now: Date) {
    const r = step(row, now, policy);
    return { row: r.next, decision: r.decision };
  }

  it("allows up to the limit, then blocks", () => {
    let row: BucketState | null = null;
    for (let i = 0; i < 3; i++) {
      const r = hit(row, at(i));
      expect(r.decision.allowed).toBe(true);
      row = r.row;
    }
    const blocked = hit(row, at(3));
    expect(blocked.decision).toEqual({ allowed: false, retryAfterSec: 10 });
  });

  it("does not extend a block while it is being hammered", () => {
    let row: BucketState | null = null;
    for (let i = 0; i < 4; i++) row = hit(row, at(i)).row; // 4th trips: blocked until t=13
    const again = hit(row, at(8));
    expect(again.decision).toEqual({ allowed: false, retryAfterSec: 5 });
    expect(again.row.blockedUntil?.getTime()).toBe(at(13).getTime());
    expect(again.row.strikes).toBe(1);
  });

  it("starts a fresh window once the block has passed, so an honest user is not stuck", () => {
    let row: BucketState | null = null;
    for (let i = 0; i < 4; i++) row = hit(row, at(i)).row;
    const after = hit(row, at(14));
    expect(after.decision.allowed).toBe(true);
    expect(after.row.count).toBe(1);
  });

  it("doubles the block after each repeat offence and caps it", () => {
    let row: BucketState | null = null;
    let now = 0;
    const waits: number[] = [];
    for (let offence = 0; offence < 6; offence++) {
      for (let i = 0; i < 4; i++) {
        const r = hit(row, at(now));
        row = r.row;
        if (!r.decision.allowed && i === 3) waits.push(r.decision.retryAfterSec);
        now += 0.1;
      }
      now = (row!.blockedUntil!.getTime() - t0.getTime()) / 1000 + 0.5; // wait the block out
    }
    expect(waits).toEqual([10, 20, 40, 80, 80, 80]);
  });

  it("forgives strikes after clean windows", () => {
    let row: BucketState | null = null;
    for (let i = 0; i < 4; i++) row = hit(row, at(i)).row; // one strike
    expect(row!.strikes).toBe(1);
    row = hit(row, at(14)).row; // block over, window restarts (strike kept)
    row = hit(row, at(100)).row; // clean window elapsed -> decays
    expect(row!.strikes).toBe(0);
  });

  it("keys are HMACs that do not contain the subject", () => {
    const k = limiterKey("secret-secret-secret-secret-secret", "signin:ip", "203.0.113.9");
    expect(k).toMatch(/^[0-9a-f]{64}$/);
    expect(k).not.toContain("203");
    expect(limiterKey("secret-secret-secret-secret-secret", "signin:ip", "203.0.113.10")).not.toBe(k);
    expect(limiterKey("secret-secret-secret-secret-secret", "other", "203.0.113.9")).not.toBe(k);
  });
});

describe("environment validation", () => {
  const good = () => ({
    DATABASE_URL: "postgresql://u:p@127.0.0.1:1/db",
    BETTER_AUTH_SECRET: "a".repeat(40),
    AUDIT_HMAC_SECRET: "b".repeat(40),
    APP_URL: "http://localhost:3000",
    TRUSTED_ORIGINS: "http://localhost:3000",
    TURNSTILE_SECRET_KEY: "t",
    BREVO_API_KEY: "k",
    MAIL_FROM_ADDRESS: "a@example.org",
    MAIL_FROM_NAME: "Name",
    BREVO_LIST_ID: "5",
    BREVO_DOI_TEMPLATE_ID: "1",
    NEWSLETTER_CONFIRM_REDIRECT_URL: "http://localhost:3000/newsletter/confirmed",
  });

  it("accepts a complete configuration", () => {
    expect(() => loadEnv(good())).not.toThrow();
  });

  it("fails fast naming the variables, and never echoes a value", () => {
    const secrets = {
      DATABASE_URL: "postgresql://admin:TopSecretPassword@db.neon.tech/x",
      BETTER_AUTH_SECRET: "tooshort-SECRETVALUE",
      AUDIT_HMAC_SECRET: "short-AUDITVALUE",
      TURNSTILE_SECRET_KEY: "",
      TRUSTED_ORIGINS: "https://*.evil.example",
      APP_URL: "https://app.example.org/with/path",
    };
    let message = "";
    try {
      loadEnv({ ...good(), ...secrets });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toContain("BETTER_AUTH_SECRET");
    expect(message).toContain("DATABASE_URL");
    expect(message).toContain("TRUSTED_ORIGINS");
    for (const v of ["TopSecretPassword", "SECRETVALUE", "AUDITVALUE", "evil.example", "with/path"]) expect(message).not.toContain(v);
  });

  it("requires each new variable", () => {
    for (const name of ["BETTER_AUTH_SECRET", "APP_URL", "TRUSTED_ORIGINS", "TURNSTILE_SECRET_KEY", "BREVO_API_KEY", "MAIL_FROM_ADDRESS", "MAIL_FROM_NAME", "AUDIT_HMAC_SECRET", "BREVO_LIST_ID", "BREVO_DOI_TEMPLATE_ID", "NEWSLETTER_CONFIRM_REDIRECT_URL"]) {
      const env: Record<string, string | undefined> = good();
      delete env[name];
      expect(() => loadEnv(env), name).toThrow(name);
    }
  });

  it("requires APP_URL to be trusted, and the two secrets to differ", () => {
    expect(() => loadEnv({ ...good(), TRUSTED_ORIGINS: "http://localhost:4000" })).toThrow(/TRUSTED_ORIGINS/);
    expect(() => loadEnv({ ...good(), AUDIT_HMAC_SECRET: "a".repeat(40) })).toThrow(/AUDIT_HMAC_SECRET/);
  });

  it("insists on https, an explicit TRUST_PROXY and a proxy secret in production", () => {
    const prod = { ...good(), NODE_ENV: "production" };
    expect(() => loadEnv(prod)).toThrow(/https|TRUST_PROXY/);
    const complete = {
      ...prod,
      APP_URL: "https://example.org",
      TRUSTED_ORIGINS: "https://example.org",
      TRUST_PROXY: "1",
      NEWSLETTER_CONFIRM_REDIRECT_URL: "https://example.org/newsletter/confirmed",
      BACKEND_PROXY_SECRET: "p".repeat(40),
    };
    expect(() => loadEnv(complete)).not.toThrow();
    expect(() => loadEnv({ ...complete, BACKEND_PROXY_SECRET: undefined })).toThrow(/BACKEND_PROXY_SECRET/);
    expect(() => loadEnv({ ...complete, BACKEND_PROXY_SECRET: "" })).toThrow(/BACKEND_PROXY_SECRET/);
    for (const key of ["1x0000000000000000000000000000000AA", "2x0000000000000000000000000000000AA", "3x0000000000000000000000000000000AA"]) {
      expect(() => loadEnv({ ...complete, TURNSTILE_SECRET_KEY: key }), key).toThrow(/TURNSTILE_SECRET_KEY/);
      expect(() => loadEnv({ ...good(), TURNSTILE_SECRET_KEY: key }), `${key} in development`).not.toThrow();
    }
    expect(() =>
      loadEnv({ ...prod, APP_URL: "https://example.org", TRUSTED_ORIGINS: "https://example.org,http://localhost:3000", TRUST_PROXY: "1" }),
    ).toThrow(/https/);
  });

  it("refuses the three secrets with leading or trailing whitespace in production, without echoing them", () => {
    const complete = {
      ...good(),
      NODE_ENV: "production",
      APP_URL: "https://example.org",
      TRUSTED_ORIGINS: "https://example.org",
      TRUST_PROXY: "1",
      NEWSLETTER_CONFIRM_REDIRECT_URL: "https://example.org/newsletter/confirmed",
      BACKEND_PROXY_SECRET: "p".repeat(40),
    };
    expect(() => loadEnv(complete)).not.toThrow();
    const values = { BACKEND_PROXY_SECRET: "PROXYVALUE", BETTER_AUTH_SECRET: "AUTHVALUE", AUDIT_HMAC_SECRET: "AUDITVALUE" } as const;
    for (const [name, marker] of Object.entries(values)) {
      const base = `${marker}${"x".repeat(32)}`;
      for (const padded of [` ${base}`, `${base} `, `\n${base}`, `${base}\n`, `${base}\r\n`, `\t${base}`]) {
        let message = "";
        try {
          loadEnv({ ...complete, [name]: padded });
        } catch (e) {
          message = (e as Error).message;
        }
        expect(message, `${name}=${JSON.stringify(padded)}`).toContain(`${name}: must not start or end with whitespace or a newline`);
        expect(message).not.toContain(marker);
      }
      // The same value without the padding is accepted.
      expect(() => loadEnv({ ...complete, [name]: base }), name).not.toThrow();
    }
  });

  it("reads MEMBER_ACCOUNTS_ENABLED: on only for exactly true, off when unset, and refuses anything else without echoing it", () => {
    expect(loadEnv(good()).MEMBER_ACCOUNTS_ENABLED).toBe(false);
    expect(loadEnv({ ...good(), MEMBER_ACCOUNTS_ENABLED: "" }).MEMBER_ACCOUNTS_ENABLED).toBe(false);
    expect(loadEnv({ ...good(), MEMBER_ACCOUNTS_ENABLED: "false" }).MEMBER_ACCOUNTS_ENABLED).toBe(false);
    expect(loadEnv({ ...good(), MEMBER_ACCOUNTS_ENABLED: "true" }).MEMBER_ACCOUNTS_ENABLED).toBe(true);
    for (const value of ["TRUE", "True", "1", "yes", "on", "true ", " true", "falseVALUE"]) {
      let message = "";
      try {
        loadEnv({ ...good(), MEMBER_ACCOUNTS_ENABLED: value });
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message, JSON.stringify(value)).toContain("MEMBER_ACCOUNTS_ENABLED: must be true or false");
      // The marker in "falseVALUE" proves no value is echoed.
      expect(message).not.toContain("VALUE");
    }
  });

  it("checks the newsletter settings without echoing them", () => {
    for (const [name, value] of [
      ["BREVO_LIST_ID", "abc-LISTVALUE"],
      ["BREVO_LIST_ID", "0"],
      ["BREVO_LIST_ID", "5.5"],
      ["BREVO_DOI_TEMPLATE_ID", "1e3"],
      ["BREVO_DOI_TEMPLATE_ID", ""],
      ["NEWSLETTER_CONFIRM_REDIRECT_URL", "not a url REDIRECTVALUE"],
      ["NEWSLETTER_CONFIRM_REDIRECT_URL", "https://elsewhere.example/REDIRECTVALUE"],
      ["NEWSLETTER_CONFIRM_REDIRECT_URL", "javascript:alert(1)"],
      ["MAIL_REPLY_TO_ADDRESS", "not-an-address-REPLYVALUE"],
    ] as const) {
      let message = "";
      try {
        loadEnv({ ...good(), [name]: value });
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message, `${name}=${value}`).toContain(name);
      for (const v of ["LISTVALUE", "REDIRECTVALUE", "REPLYVALUE", "elsewhere.example"]) expect(message).not.toContain(v);
    }
    const env = loadEnv({ ...good(), MAIL_REPLY_TO_ADDRESS: "" });
    expect(env.MAIL_REPLY_TO_ADDRESS).toBeUndefined();
    expect(env.BREVO_LIST_ID).toBe(5);
    expect(loadEnv({ ...good(), MAIL_REPLY_TO_ADDRESS: "help@example.org" }).MAIL_REPLY_TO_ADDRESS).toBe("help@example.org");
  });

  it("checks the proxy secret's length and that it is not another secret, without echoing it", () => {
    expect(loadEnv(good()).BACKEND_PROXY_SECRET).toBeUndefined();
    expect(loadEnv({ ...good(), BACKEND_PROXY_SECRET: "" }).BACKEND_PROXY_SECRET).toBeUndefined();
    for (const value of ["short-PROXYVALUE", "a".repeat(40), "b".repeat(40)]) {
      let message = "";
      try {
        loadEnv({ ...good(), BACKEND_PROXY_SECRET: value });
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message, value).toContain("BACKEND_PROXY_SECRET");
      expect(message).not.toContain(value);
    }
  });

  it("requires the newsletter redirect to be https in production", () => {
    const prod = {
      ...good(),
      NODE_ENV: "production",
      APP_URL: "https://example.org",
      TRUSTED_ORIGINS: "https://example.org",
      TRUST_PROXY: "1",
    };
    expect(() => loadEnv({ ...prod, NEWSLETTER_CONFIRM_REDIRECT_URL: "http://example.org/newsletter/confirmed" })).toThrow(
      /NEWSLETTER_CONFIRM_REDIRECT_URL/,
    );
  });
});

describe("log redaction", () => {
  it("removes credentials, tokens, cookies and email addresses wherever they appear", () => {
    const lines: string[] = [];
    const logger = pino(loggerOptions("info"), { write: (s: string) => void lines.push(s) });
    logger.info({
      req: { headers: { authorization: "Bearer SECRET-AUTH", cookie: "sid=SECRET-COOKIE" } },
      res: { headers: { "set-cookie": "sid=SECRET-SETCOOKIE" } },
      headers: { authorization: "Bearer SECRET-AUTH2", cookie: "SECRET-COOKIE2" },
      body: { password: "SECRET-PASSWORD", currentPassword: "SECRET-CURRENT", email: "person@example.com", token: "SECRET-TOKEN" },
      user: { email: "person@example.com" },
      deep: { a: { email: "deep@example.com", password: "SECRET-DEEP" } },
      token: "SECRET-TOKEN2",
      email: "top@example.com",
    });
    const out = lines.join("");
    for (const secret of ["SECRET-", "person@example.com", "deep@example.com", "top@example.com"]) expect(out).not.toContain(secret);
    expect(out).toContain("[redacted]");
  });

  it("drops query strings from logged requests and database detail from logged errors", () => {
    const lines: string[] = [];
    const logger = pino(loggerOptions("info"), { write: (s: string) => void lines.push(s) });
    logger.info({ req: { id: "1", method: "GET", url: "/api/auth/verify-email?token=SECRET-LINK-TOKEN", ip: "10.0.0.1" } }, "request");
    const err = Object.assign(new Error("duplicate key value violates unique constraint"), { detail: "Key (email)=(victim@example.com) already exists." });
    logger.error({ err }, "failed");
    const out = lines.join("");
    expect(out).not.toContain("SECRET-LINK-TOKEN");
    expect(out).not.toContain("victim@example.com");
    expect(out).toContain("/api/auth/verify-email");
  });
});

describe("passwords", () => {
  it("enforces 8 to 128 characters and refuses common choices", () => {
    expect(newPasswordSchema.safeParse("1234567").success).toBe(false);
    expect(newPasswordSchema.safeParse("a".repeat(129)).success).toBe(false);
    expect(newPasswordSchema.safeParse("a".repeat(128)).success).toBe(true);
    expect(newPasswordSchema.safeParse("Password123").success).toBe(false);
    expect(newPasswordSchema.safeParse("LAUTECH123").success).toBe(false);
    expect(isCommonPassword("QWERTYUIOP")).toBe(true);
    expect(newPasswordSchema.safeParse("a long, unusual passphrase").success).toBe(true);
  });
});

describe("email handling", () => {
  it("normalises by trimming and lower-casing only", () => {
    expect(normaliseEmail("  A.B+tag@Example.COM ")).toBe("a.b+tag@example.com");
  });

  it("flags disposable domains and their subdomains but not ordinary providers", () => {
    expect(isDisposableEmail("x@mailinator.com")).toBe(true);
    expect(isDisposableEmail("x@deep.sub.mailinator.com")).toBe(true);
    expect(isDisposableEmail("X@GUERRILLAMAIL.COM")).toBe(true);
    for (const ok of ["x@gmail.com", "x@yahoo.com", "x@lautech.edu.ng", "x@student.lautech.edu.ng", "x@protonmail.com"]) {
      expect(isDisposableEmail(ok), ok).toBe(false);
    }
  });
});

describe("error mapping", () => {
  it("never exposes the message of an unexpected error", () => {
    const pub = toPublicError(new Error('relation "users" does not exist at /srv/app/secret.ts:12'));
    expect(pub).toMatchObject({ statusCode: 500, code: "internal_error" });
    expect(JSON.stringify(pub)).not.toContain("secret.ts");
  });

  it("uses fixed wording for framework client errors and keeps our own", () => {
    expect(toPublicError({ statusCode: 413, message: "body is too large: 123456 bytes" }).message).toBe("The request is too large.");
    expect(toPublicError(new AppError(409, "conflict", "Nope.")).message).toBe("Nope.");
  });
});

describe("test setup", () => {
  it("never carries a database connection string", () => {
    expect(process.env.DATABASE_URL).toBeUndefined();
    expect(process.env.DATABASE_URL_UNPOOLED).toBeUndefined();
    expect(testEnv().DATABASE_URL).toContain("127.0.0.1:1"); // an address nothing listens on
  });
});
