import { describe, expect, it, vi } from "vitest";
import { apiRequest, friendlyMessage, parseResponse, parseRetryAfter, retryText } from "@/lib/api/client";

const json = (body: unknown, status: number, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

describe("parseResponse", () => {
  it("returns the data on success", async () => {
    const r = await parseResponse<{ status: string }>(json({ status: "ok" }, 200));
    expect(r).toEqual({ ok: true, status: 200, data: { status: "ok" } });
  });

  it("maps validation issues to fields, with a generic form message", async () => {
    const r = await parseResponse(
      json(
        {
          error: {
            code: "validation_error",
            message: "Some fields are invalid.",
            issues: [
              { path: "email", message: "Use a permanent email address, not a temporary one." },
              { path: "password", message: "Too common." },
              { path: "password", message: "Too short." },
              { path: "", message: "ignored" },
              { message: "no path, ignored" },
            ],
          },
          requestId: "req-1",
        },
        400,
      ),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatchObject({ status: 400, code: "validation_error", message: "Please fix the highlighted fields.", requestId: "req-1" });
    expect(r.error.fieldErrors).toEqual({
      email: ["Use a permanent email address, not a temporary one."],
      password: ["Too common.", "Too short."],
    });
  });

  it("never shows the server's own message, only the mapped one", async () => {
    const r = await parseResponse(json({ error: { code: "invalid_credentials", message: "SERVER TEXT" } }, 401));
    expect(!r.ok && r.error.message).toBe("Wrong email or password.");
    const unknown = await parseResponse(json({ error: { code: "something_new", message: "SERVER TEXT" } }, 500));
    expect(!unknown.ok && unknown.error.message).toBe("Something went wrong on our side. Please try again later.");
  });

  it("reads Retry-After on 429 and puts the wait in the message", async () => {
    const r = await parseResponse(json({ error: { code: "rate_limited", message: "x" } }, 429, { "retry-after": "180" }));
    expect(!r.ok && r.error.retryAfterSec).toBe(180);
    expect(!r.ok && r.error.message).toBe("Too many attempts. Please try again in about 3 minutes.");
  });

  it("covers 401, 403 and 503 captcha_unavailable", async () => {
    for (const [status, code, text] of [
      [401, "unauthorized", "Please sign in to continue."],
      [403, "email_not_verified", "Please confirm your email address first. We can send you a new link."],
      [403, "forbidden", "You don't have permission to do that."],
      [503, "captcha_unavailable", "We couldn't run the security check just now. Please try again in a moment."],
    ] as const) {
      const r = await parseResponse(json({ error: { code, message: "x" } }, status));
      expect(r.ok ? null : [r.error.status, r.error.code, r.error.message]).toEqual([status, code, text]);
    }
  });

  it("copes with a body that is not the error shape (an HTML 502 from a proxy)", async () => {
    const r = await parseResponse(new Response("<html>Bad gateway</html>", { status: 502, headers: { "x-request-id": "edge-1" } }));
    expect(r.ok ? null : r.error).toMatchObject({ status: 502, code: "unexpected_response", requestId: "edge-1" });
  });

  it("rejects code-shaped junk", async () => {
    const r = await parseResponse(json({ error: { code: "<script>alert(1)</script>" } }, 400));
    expect(!r.ok && r.error.code).toBe("unexpected_response");
  });

  it("keeps flat details and drops anything else", async () => {
    const details = { checkedInAt: "2026-12-27T09:42:00.000Z", fullName: "Aisha Bello", seats: 3, nested: { a: 1 }, list: [1], long: "x".repeat(301) };
    const r = await parseResponse(json({ error: { code: "already_checked_in", message: "x", details } }, 409));
    expect(!r.ok && r.error.details).toEqual({ checkedInAt: "2026-12-27T09:42:00.000Z", fullName: "Aisha Bello", seats: 3 });
    expect(!r.ok && r.error.message).toBe("This ticket has already been checked in.");
    for (const junk of [undefined, "text", [1, 2], { nested: {} }]) {
      const j = await parseResponse(json({ error: { code: "conflict", details: junk } }, 409));
      expect(!j.ok && j.error.details, String(junk)).toBeUndefined();
    }
  });
});

describe("apiRequest", () => {
  it("sends JSON, an empty {} body for POST without input, and the Turnstile token in its header", async () => {
    const fetchImpl = vi.fn(async () => json({ status: "ok" }, 200));
    await apiRequest("/api/auth/sign-out", { method: "POST", fetchImpl });
    await apiRequest("/api/auth/register", { method: "POST", body: { email: "a@b.org" }, turnstileToken: "tok", fetchImpl });
    await apiRequest("/api/me", { fetchImpl });
    const [signOut, register, me] = fetchImpl.mock.calls as unknown as [string, RequestInit][];
    expect(signOut[1].body).toBe("{}");
    expect(signOut[1].headers).toMatchObject({ "content-type": "application/json" });
    expect(register[1].headers).toMatchObject({ "x-turnstile-token": "tok" });
    expect(register[1].body).toBe('{"email":"a@b.org"}');
    expect(me[1].body).toBeUndefined();
    expect(me[1].headers).not.toHaveProperty("content-type");
    expect(me[1].credentials).toBe("same-origin");
  });

  it("turns a network failure into a result instead of throwing", async () => {
    const r = await apiRequest("/api/me", { fetchImpl: async () => Promise.reject(new TypeError("Failed to fetch")) });
    expect(r).toEqual({ ok: false, error: { status: 0, code: "network_error", message: "We couldn't reach the server. Check your connection and try again." } });
  });
});

describe("retry helpers", () => {
  it("formats waits", () => {
    expect(retryText(undefined)).toBe("in a little while");
    expect(retryText(30)).toBe("in 30 seconds");
    expect(retryText(60)).toBe("in about a minute");
    expect(retryText(61)).toBe("in about 2 minutes");
    expect(friendlyMessage("rate_limited")).toBe("Too many attempts. Please try again in a little while.");
  });

  it("parses seconds and HTTP dates", () => {
    expect(parseRetryAfter("120")).toBe(120);
    expect(parseRetryAfter(new Date(1_000_000 + 90_000).toUTCString(), 1_000_000)).toBe(90);
    expect(parseRetryAfter("soon")).toBeUndefined();
    expect(parseRetryAfter(null)).toBeUndefined();
  });
});
