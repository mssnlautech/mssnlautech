import { pino } from "pino";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { passwordResetEmail, verificationEmail } from "../src/auth/emails";
import { passwordResetUrl, verificationUrl } from "../src/auth/links";
import { brevoMessage, createBrevoMailer } from "../src/auth/mailer";
import { loggerOptions } from "../src/logger";
import { createDoiClient, doiPayload } from "../src/newsletter/brevo";
import { SUBSCRIBE_OK } from "../src/routes/newsletter";
import { GOOD_CAPTCHA, ORIGIN, call, fakeFetch, makeApp, nextId, schema, type TestApp } from "./helpers";

const URL_PATH = "/api/newsletter/subscribe";
const DOI_URL = "https://api.brevo.com/v3/contacts/doubleOptinConfirmation";
const API_KEY = "test-brevo-key";

// One app for the suite. Brevo is a mocked fetch whose answer each test chooses; logs are captured.
const lines: string[] = [];
const brevo = fakeFetch(async () => new Response("{}", { status: 201 }));
let t: TestApp;

beforeAll(async () => {
  const log = pino(loggerOptions("info"), { write: (s: string) => void lines.push(s) });
  t = await makeApp({ log, brevoFetch: brevo });
});
afterAll(async () => {
  await t.close();
});
beforeEach(() => {
  brevo.mockReset();
  brevo.mockImplementation(async () => new Response("{}", { status: 201 }));
  lines.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
});

const freshEmail = () => `reader${nextId()}@example.com`;
const freshIp = () => `10.9.${nextId() % 250}.${nextId() % 250}`;

type Opts = { ip?: string; origin?: string | null };
const subscribe = (body: Record<string, unknown>, opts: Opts = {}) =>
  call(t, "POST", URL_PATH, { website: "", turnstileToken: GOOD_CAPTCHA, ...body }, { ip: opts.ip ?? freshIp(), origin: opts.origin });

/** Status and body with the per-request id removed, so two responses can be compared. */
const shape = (res: { statusCode: number; body: string }) => {
  const body = JSON.parse(res.body) as Record<string, unknown>;
  delete body.requestId;
  return { status: res.statusCode, body };
};
const OK_SHAPE = { status: 200, body: SUBSCRIBE_OK };
const errorCode = (res: { body: string }) => (JSON.parse(res.body) as { error: { code: string } }).error.code;

describe("newsletter: honeypot", () => {
  it("answers with the normal success and calls Brevo for nothing", async () => {
    const res = await subscribe({ email: freshEmail(), website: "https://spam.example" });
    expect(shape(res)).toEqual(OK_SHAPE);
    // Even with a junk email and no captcha: the bot learns nothing.
    const junk = await call(t, "POST", URL_PATH, { email: "not-an-email", website: "x" }, { ip: freshIp() });
    expect(shape(junk)).toEqual(OK_SHAPE);
    expect(brevo).not.toHaveBeenCalled();
  });
});

describe("newsletter: Turnstile", () => {
  it("rejects a missing or failed token and calls Brevo for nothing", async () => {
    const missing = await call(t, "POST", URL_PATH, { email: freshEmail(), website: "" }, { ip: freshIp() });
    expect(missing.statusCode).toBe(400);
    expect(errorCode(missing)).toBe("captcha_failed");
    const bad = await subscribe({ email: freshEmail(), turnstileToken: "forged-token" });
    expect(bad.statusCode).toBe(400);
    expect(errorCode(bad)).toBe("captcha_failed");
    expect(brevo).not.toHaveBeenCalled();
  });
});

describe("newsletter: input", () => {
  it("rejects disposable domains, including subdomains, and calls Brevo for nothing", async () => {
    for (const email of ["someone@mailinator.com", "someone@x.mailinator.com"]) {
      const res = await subscribe({ email });
      expect(res.statusCode, email).toBe(400);
      expect(res.body).toContain("permanent email address");
    }
    expect(brevo).not.toHaveBeenCalled();
  });

  it("rejects invalid addresses without echoing them", async () => {
    const res = await subscribe({ email: "nobody-at-INPUTVALUE" });
    expect(res.statusCode).toBe(400);
    expect(errorCode(res)).toBe("validation_error");
    expect(res.body).not.toContain("INPUTVALUE");
  });

  it("normalises the address before sending it", async () => {
    const res = await subscribe({ email: "  Mixed.Case@Example.COM " });
    expect(res.statusCode).toBe(200);
    const sent = JSON.parse(brevo.mock.calls[0]![1].body as string) as { email: string };
    expect(sent.email).toBe("mixed.case@example.com");
  });
});

describe("newsletter: Brevo double opt-in request", () => {
  it("sends exactly the documented payload, with the key only in the api-key header", async () => {
    const email = freshEmail();
    await subscribe({ email });
    expect(brevo).toHaveBeenCalledTimes(1);
    const [url, init] = brevo.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe(DOI_URL);
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "api-key": API_KEY, "content-type": "application/json", accept: "application/json" });
    expect(JSON.parse(init.body as string)).toStrictEqual({
      email,
      includeListIds: [5],
      templateId: 1,
      redirectionUrl: `${ORIGIN}/newsletter/confirmed`,
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(url).not.toContain(API_KEY);
    expect(init.body as string).not.toContain(API_KEY);
  });

  it("builds the payload with numbers, not strings", () => {
    expect(doiPayload({ listId: 5, templateId: 1, redirectionUrl: "https://x.example/c" }, "a@b.org")).toStrictEqual({
      email: "a@b.org",
      includeListIds: [5],
      templateId: 1,
      redirectionUrl: "https://x.example/c",
    });
  });
});

describe("newsletter: same response whatever Brevo knows about the address", () => {
  it("is identical for a new contact, an existing one and one Brevo refuses for its own reasons", async () => {
    const outcomes: (() => Response)[] = [
      () => new Response("{}", { status: 201 }), // new contact
      () => new Response(null, { status: 204 }), // existing contact
      () => Response.json({ code: "duplicate_parameter", message: "Contact already exist" }, { status: 400 }),
      () => Response.json({ code: "invalid_parameter", message: "Contact is blocklisted" }, { status: 400 }),
    ];
    const shapes = [];
    for (const outcome of outcomes) {
      brevo.mockImplementationOnce(async () => outcome());
      shapes.push(shape(await subscribe({ email: freshEmail() })));
    }
    // Honeypot and rate-limited paths too.
    shapes.push(shape(await subscribe({ email: freshEmail(), website: "bot" })));
    const repeat = freshEmail();
    await subscribe({ email: repeat });
    shapes.push(shape(await subscribe({ email: repeat })));
    for (const s of shapes) expect(s).toEqual(OK_SHAPE);
  });

  it("holds every success path to a minimum response time", async () => {
    const slow = await makeApp({ floorMs: 250, brevoFetch: brevo });
    try {
      const startedAt = Date.now();
      const res = await call(slow, "POST", URL_PATH, { email: freshEmail(), website: "bot" }, { ip: freshIp() });
      expect(res.statusCode).toBe(200);
      expect(Date.now() - startedAt).toBeGreaterThanOrEqual(240);
    } finally {
      await slow.close();
    }
  });
});

describe("newsletter: rate limits", () => {
  it("sends at most one email per address per hour, and says nothing different when it holds one back", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-19T09:00:00Z"));
    const email = freshEmail();
    const first = await subscribe({ email });
    // Different IPs, so only the per-email limit is in play.
    const second = await subscribe({ email });
    const third = await subscribe({ email: email.toUpperCase() });
    for (const res of [first, second, third]) expect(shape(res)).toEqual(OK_SHAPE);
    expect(brevo).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date("2026-10-19T10:31:00Z"));
    expect(shape(await subscribe({ email }))).toEqual(OK_SHAPE);
    expect(brevo).toHaveBeenCalledTimes(2);
  });

  it("caps an address at three emails a day even when each hour is waited out", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const email = freshEmail();
    for (let hour = 0; hour < 5; hour++) {
      vi.setSystemTime(new Date(Date.UTC(2026, 9, 20, 8 + hour, 0, 0)));
      expect(shape(await subscribe({ email }))).toEqual(OK_SHAPE);
    }
    expect(brevo).toHaveBeenCalledTimes(3);
  });

  it("limits bursts from one IP, with a Retry-After", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-21T09:00:00Z"));
    const ip = freshIp();
    for (let i = 0; i < 3; i++) expect((await subscribe({ email: freshEmail() }, { ip })).statusCode).toBe(200);
    const blocked = await subscribe({ email: freshEmail() }, { ip });
    expect(blocked.statusCode).toBe(429);
    expect(errorCode(blocked)).toBe("rate_limited");
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
    expect(brevo).toHaveBeenCalledTimes(3);
  });

  it("limits one IP to twenty signups an hour", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const ip = freshIp();
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) {
      // Two minutes apart, so the burst limit never trips.
      vi.setSystemTime(new Date(Date.UTC(2026, 9, 22, 9, i * 2, 0)));
      statuses.push((await subscribe({ email: freshEmail() }, { ip })).statusCode);
    }
    expect(statuses).toEqual([...Array<number>(20).fill(200), 429]);
    expect(brevo).toHaveBeenCalledTimes(20);
  });

  it("stores neither the IP nor the address", async () => {
    const email = freshEmail();
    await subscribe({ email }, { ip: "10.250.250.250" });
    const rows = await t.db.select({ key: schema.rateLimits.key }).from(schema.rateLimits);
    const all = rows.map((r) => r.key).join(" ");
    expect(all).not.toContain(email);
    expect(all).not.toContain("10.250.250.250");
  });
});

describe("newsletter: silent drops", () => {
  const parsed = () => lines.map((l) => JSON.parse(l) as Record<string, unknown>);
  const drops = () => parsed().filter((l) => String(l.msg).startsWith("newsletter dropped:"));

  it("log one info line with the reason only, and answer like a success", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const ip = "10.251.1.1";
    const email = freshEmail();
    const cases: [() => Promise<{ statusCode: number; body: string }>, string][] = [
      [() => subscribe({ email, website: "bot" }, { ip }), "newsletter dropped: honeypot"],
      [() => subscribe({ email }), "newsletter dropped: email rate limit"],
    ];
    vi.setSystemTime(new Date("2026-10-23T09:00:00Z"));
    await subscribe({ email });
    for (const [send, msg] of cases) {
      lines.length = 0;
      expect(shape(await send())).toEqual(OK_SHAPE);
      expect(drops()).toHaveLength(1);
      expect(drops()[0]).toMatchObject({ level: 30, msg });
    }

    // Wait out each hour until the daily cap is what holds the email back.
    for (let hour = 1; hour < 3; hour++) {
      vi.setSystemTime(new Date(Date.UTC(2026, 9, 23, 9 + hour, 30, 0)));
      await subscribe({ email });
    }
    vi.setSystemTime(new Date("2026-10-23T12:45:00Z"));
    lines.length = 0;
    expect(shape(await subscribe({ email }))).toEqual(OK_SHAPE);
    expect(drops().map((l) => l.msg)).toEqual(["newsletter dropped: daily email cap"]);
    expect(brevo).toHaveBeenCalledTimes(3);
    // Request lines are logged as usual; the drop lines themselves carry only the reason.
    const dropped = JSON.stringify(drops());
    expect(dropped).not.toContain(email);
    expect(dropped).not.toContain(ip);
  });

  it("log nothing of the kind for a normal signup", async () => {
    await subscribe({ email: freshEmail() });
    expect(drops()).toHaveLength(0);
  });
});

describe("newsletter: Brevo failures", () => {
  const leakyBody = { code: "internal_error", message: "failed for victim-LEAK@example.com SECRET-BODY-TEXT" };

  it("answer a generic 503 and log only the status, code and request id", async () => {
    const email = `victim${nextId()}@example.com`;
    brevo.mockImplementation(async () => Response.json(leakyBody, { status: 500 }));
    const res = await subscribe({ email });
    expect(res.statusCode).toBe(503);
    const body = JSON.parse(res.body) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("newsletter_unavailable");
    expect(body.error.message).toMatch(/try again/i);
    expect(res.body).not.toContain("SECRET-BODY-TEXT");

    const out = lines.join("");
    const upstream = lines.map((l) => JSON.parse(l) as Record<string, unknown>).find((l) => l.msg === "newsletter signup failed upstream");
    expect(upstream).toMatchObject({ provider: "brevo", status: 500, code: "internal_error", reqId: res.headers["x-request-id"] });
    for (const secret of [email, "victim-LEAK", "SECRET-BODY-TEXT", API_KEY]) expect(out).not.toContain(secret);
  });

  it("log Brevo's message for a 4xx refusal, with any address masked", async () => {
    const email = freshEmail();
    brevo.mockImplementationOnce(async () =>
      Response.json({ code: "invalid_parameter", message: "An active DOI template does not exist" }, { status: 400 }),
    );
    expect(shape(await subscribe({ email }))).toEqual(OK_SHAPE);
    const refused = lines.map((l) => JSON.parse(l) as Record<string, unknown>).find((l) => l.msg === "newsletter signup refused upstream");
    expect(refused).toMatchObject({ provider: "brevo", status: 400, code: "invalid_parameter", message: "An active DOI template does not exist" });

    lines.length = 0;
    const echoed = `victim${nextId()}@example.com`;
    brevo.mockImplementationOnce(async () => Response.json({ code: "unauthorized", message: `Key refused for ${echoed}` }, { status: 401 }));
    expect((await subscribe({ email: echoed })).statusCode).toBe(503);
    const failed = lines.map((l) => JSON.parse(l) as Record<string, unknown>).find((l) => l.msg === "newsletter signup failed upstream");
    expect(failed).toMatchObject({ status: 401, code: "unauthorized", message: "Key refused for [email]" });
    expect(lines.join("")).not.toContain(echoed);
    expect(lines.join("")).not.toContain(email);
  });

  it("treat outages, timeouts and a refused key as unavailable", async () => {
    const failures: (() => Promise<Response>)[] = [
      async () => new Response("<html>bad gateway</html>", { status: 502 }),
      async () => Response.json({ code: "too_many_requests" }, { status: 429 }),
      async () => Response.json({ code: "unauthorized", message: "Key not found" }, { status: 401 }),
      async () => Response.json({ code: "document_not_found", message: "Template not found" }, { status: 400 }),
      async () => {
        throw new TypeError("fetch failed");
      },
    ];
    for (const failure of failures) {
      brevo.mockImplementationOnce(failure);
      const res = await subscribe({ email: freshEmail() });
      expect(res.statusCode).toBe(503);
      expect(errorCode(res)).toBe("newsletter_unavailable");
    }
    expect(lines.join("")).not.toContain(API_KEY);
  });

  it("give the hourly allowance back, so the person can retry once Brevo is back", async () => {
    const email = freshEmail();
    brevo.mockImplementationOnce(async () => new Response(null, { status: 503 }));
    expect((await subscribe({ email })).statusCode).toBe(503);
    expect(shape(await subscribe({ email }))).toEqual(OK_SHAPE);
    expect(brevo).toHaveBeenCalledTimes(2);
  });

  it("time out after the configured limit and report unavailable", async () => {
    const hanging = fakeFetch(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    );
    const logged: string[] = [];
    const log = pino(loggerOptions("info"), { write: (s: string) => void logged.push(s) });
    const client = createDoiClient({ apiKey: API_KEY, listId: 5, templateId: 1, redirectionUrl: "https://x.example/c", fetchImpl: hanging, timeoutMs: 20 });
    await expect(client("someone@example.com", log)).resolves.toBe("unavailable");
    expect(logged.join("")).toContain('"reason":"timeout"');
    expect(logged.join("")).not.toContain("someone@example.com");
  });
});

describe("newsletter: CSRF Origin check", () => {
  it("rejects a missing or untrusted Origin before anything else runs", async () => {
    for (const origin of [null, "https://evil.example", "http://localhost:3000.evil.example", "null"]) {
      const res = await subscribe({ email: freshEmail() }, { origin });
      expect(res.statusCode, String(origin)).toBe(403);
      expect(errorCode(res)).toBe("invalid_origin");
    }
    expect(brevo).not.toHaveBeenCalled();
  });
});

describe("transactional emails", () => {
  const appUrl = "https://mssnlautech.example";
  const mails = [
    verificationEmail({ to: "a@example.com", name: "Aisha <b>Bello</b>", url: verificationUrl(appUrl, "tok") }),
    passwordResetEmail({ to: "a@example.com", name: "Aisha", url: passwordResetUrl(appUrl, "tok") }),
  ];

  it("have HTML and plain text parts, no images or external resources, and link only to the app", () => {
    for (const mail of mails) {
      expect(mail.text.length).toBeGreaterThan(50);
      expect(mail.html).toMatch(/^<!doctype html>/);
      expect(mail.html).toContain('<meta charset="utf-8">');
      expect(mail.html).not.toMatch(/<img|<link|<script|src=|url\(/i);
      const urls = [...mail.html.matchAll(/https?:\/\/[^\s"'<&]+/g), ...mail.text.matchAll(/https?:\/\/\S+/g)].map((m) => m[0]);
      expect(urls.length).toBeGreaterThan(0);
      for (const u of urls) expect(new URL(u).origin, u).toBe(appUrl);
    }
    expect(mails[0]!.html).not.toContain("<b>Bello");
  });

  it("carry Reply-To only when it is configured", async () => {
    const base = { fromAddress: "no-reply@example.org", fromName: "MSSN LAUTECH" };
    expect(brevoMessage(base, mails[0]!)).not.toHaveProperty("replyTo");
    expect(brevoMessage({ ...base, replyTo: "help@example.org" }, mails[0]!).replyTo).toEqual({ email: "help@example.org" });

    const fetchImpl = fakeFetch(async () => Response.json({ messageId: "<id@relay>" }, { status: 201 }));
    await createBrevoMailer({ ...base, apiKey: API_KEY, replyTo: "help@example.org", fetchImpl }).send(mails[1]!);
    const sent = JSON.parse(fetchImpl.mock.calls[0]![1].body as string) as Record<string, unknown>;
    expect(sent).toMatchObject({ replyTo: { email: "help@example.org" }, sender: { email: "no-reply@example.org" } });
    expect(sent.htmlContent).toBe(mails[1]!.html);
    expect(sent.textContent).toBe(mails[1]!.text);
  });

  it("the mailer still fails on a provider error, without detail", async () => {
    const fetchImpl = fakeFetch(async () => Response.json({ message: "bad a@example.com" }, { status: 400 }));
    await expect(createBrevoMailer({ apiKey: API_KEY, fromAddress: "n@example.org", fromName: "N", fetchImpl }).send(mails[0]!)).rejects.toThrow(
      "mail provider returned 400",
    );
  });
});
