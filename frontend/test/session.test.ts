import { describe, expect, it, vi } from "vitest";

// session.ts is server-only; the guard here is a plain function, so the Next modules are stubbed.
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

const { safeNextPath } = await import("@/lib/auth/session");

describe("safeNextPath", () => {
  it("allows portal paths and the Dawrah organizer destination only", () => {
    for (const ok of [
      "/portal",
      "/portal/dues",
      "/portal/tickets/T-ABC123",
      "/portal/cbt/mth101-mock",
      "/organizer/dawrah",
      "/organizer/dawrah/access",
      "/organizer/dawrah/exam",
    ])
      expect(safeNextPath(ok), ok).toBe(ok);
    for (const bad of [
      undefined,
      "",
      "/",
      "/login",
      "/organizer",
      "/organizer/dawrah/other",
      "/organizer/dawrah/access/other",
      "/organizer/dawrah/exam/other",
      "//evil.example",
      "https://evil.example/portal",
      "/portal/../login",
      "/portalx",
      "/portal?x=1",
      "/portal\\evil",
      ["/portal"],
    ])
      expect(safeNextPath(bad as string | string[] | undefined), String(bad)).toBeUndefined();
  });
});
