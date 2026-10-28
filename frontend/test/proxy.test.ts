import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isMemberAccountApiPath } from "@/lib/backend-headers";

const BACKEND = "https://backend.example";

/** proxy.ts with the member portal flag set as given. features.ts reads the flag when it loads. */
async function loadProxy(memberPortal: "true" | "false") {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_FEATURE_MEMBER_PORTAL", memberPortal);
  vi.stubEnv("BACKEND_URL", BACKEND);
  vi.stubEnv("BACKEND_PROXY_SECRET", "test-proxy-secret-0123456789abcdef0123");
  return (await import("@/proxy")).proxy;
}

const request = (path: string, method = "POST") =>
  new NextRequest(`https://site.example${path}`, { method, headers: { "x-forwarded-for": "203.0.113.9" } });

const ACCOUNT_ROUTES: [string, string][] = [
  ["POST", "/api/auth/register"],
  ["POST", "/api/auth/sign-in/email"],
  ["GET", "/api/auth/verify-email?token=abc"],
  ["POST", "/api/auth/send-verification-email"],
  ["POST", "/api/auth/request-password-reset"],
  ["POST", "/api/auth/reset-password"],
  ["POST", "/api/auth/change-password"],
  ["GET", "/api/auth/sessions"],
  ["POST", "/api/auth/sign-out-all"],
  ["POST", "/api/auth/some-new-route"],
];
const OPEN_ROUTES: [string, string][] = [
  ["GET", "/api/me"],
  ["POST", "/api/auth/sign-out"],
  ["POST", "/api/newsletter/subscribe"],
];

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("proxy.ts with the member portal off", () => {
  it("answers 404 for the account routes and never rewrites them to the backend", async () => {
    const proxy = await loadProxy("false");
    for (const [method, path] of ACCOUNT_ROUTES) {
      const res = proxy(request(path, method));
      expect(res.status, path).toBe(404);
      expect(res.headers.get("x-middleware-rewrite"), path).toBeNull();
      expect(await res.json(), path).toEqual({ error: { code: "not_found", message: "Not found." }, requestId: null });
    }
  });

  it("still rewrites /api/me, sign-out and the newsletter", async () => {
    const proxy = await loadProxy("false");
    for (const [method, path] of OPEN_ROUTES) {
      const res = proxy(request(path, method));
      expect(res.headers.get("x-middleware-rewrite"), path).toBe(`${BACKEND}${path}`);
    }
  });
});

describe("proxy.ts with the member portal on", () => {
  it("rewrites every /api route as before", async () => {
    const proxy = await loadProxy("true");
    for (const [method, path] of [...ACCOUNT_ROUTES, ...OPEN_ROUTES]) {
      const res = proxy(request(path, method));
      expect(res.headers.get("x-middleware-rewrite"), path).toBe(`${BACKEND}${path}`);
    }
  });
});

describe("isMemberAccountApiPath", () => {
  it("covers /api/auth and everything under it except sign-out", () => {
    for (const p of ["/api/auth", "/api/auth/register", "/api/auth/sessions/abc", "/api/auth/some-new-route", "/api/auth/sign-out/"])
      expect(isMemberAccountApiPath(p), p).toBe(true);
    for (const p of ["/api/auth/sign-out", "/api/me", "/api/newsletter/subscribe", "/api/authx", "/api/au"]) expect(isMemberAccountApiPath(p), p).toBe(false);
  });
});
