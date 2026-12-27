import { describe, expect, it, vi } from "vitest";

// session.ts is server-only; the guard here is a plain function, so the Next modules are stubbed.
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

const { safeNextPath, safeOrganizerNextPath } = await import("@/lib/auth/session");
const { organizerToolsFor } = await import("@/lib/auth/organizer-tools");

describe("safeNextPath", () => {
  it("allows portal paths and the organizer pages only", () => {
    for (const ok of [
      "/portal",
      "/portal/dues",
      "/portal/tickets/T-ABC123",
      "/portal/cbt/mth101-mock",
      "/organizer/dawrah",
      "/organizer/dawrah/access",
      "/organizer/dawrah/exam",
      "/organizer",
      "/organizer/golden-ink",
      "/organizer/golden-ink/access",
      "/organizer/library",
      "/organizer/library/access",
      "/organizer/dues",
      "/organizer/dues/access",
    ])
      expect(safeNextPath(ok), ok).toBe(ok);
    for (const bad of [
      undefined,
      "",
      "/",
      "/login",
      "/organizer/",
      "/organizer/setup",
      "/organizer/dawrah/other",
      "/organizer/golden-ink/other",
      "/organizer/golden-ink?x=1",
      "/organizer/dawrah/access/other",
      "/organizer/dawrah/exam/other",
      "/organizer/dues/other",
      "/organizer/dues/access/other",
      "/organizer/dues?session=2026/2027",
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

describe("safeOrganizerNextPath", () => {
  it("keeps organizer pages and drops portal paths", () => {
    expect(safeOrganizerNextPath("/organizer/golden-ink")).toBe("/organizer/golden-ink");
    expect(safeOrganizerNextPath("/organizer")).toBe("/organizer");
    expect(safeOrganizerNextPath("/portal/golden-ink")).toBeUndefined();
    expect(safeOrganizerNextPath(undefined)).toBeUndefined();
  });
});

describe("organizerToolsFor", () => {
  const hrefs = (roles: string[]) => organizerToolsFor(roles).map((tool) => tool.href);

  it("sends each organizer role to its own page only", () => {
    expect(hrefs(["golden_ink_editor"])).toEqual(["/organizer/golden-ink"]);
    expect(hrefs(["dawrah_organizer"])).toEqual(["/organizer/dawrah"]);
    expect(hrefs(["library_reviewer"])).toEqual(["/organizer/library"]);
    expect(hrefs(["financial_secretary"])).toEqual(["/organizer/dues"]);
    expect(hrefs(["director_of_studies", "welfare"])).toEqual(["/organizer/dawrah", "/organizer/library"]);
  });

  it("offers both to the offices that run both, and nothing to anyone else", () => {
    for (const role of ["pro", "general_secretary"]) expect(hrefs([role]), role).toEqual(["/organizer/dawrah", "/organizer/golden-ink"]);
    expect(hrefs(["super_admin"])).toEqual(["/organizer/dawrah", "/organizer/golden-ink", "/organizer/library", "/organizer/dues"]);
    expect(hrefs(["dawrah_organizer", "golden_ink_editor"])).toEqual(["/organizer/dawrah", "/organizer/golden-ink"]);
    expect(hrefs([])).toEqual([]);
    expect(hrefs(["welfare", "madrasah_coordinator"])).toEqual(["/organizer/dawrah"]);
    expect(hrefs(["welfare"])).toEqual([]);
  });

  it("shows the dues ledger to the backend's LEDGER_ROLES only", () => {
    // backend/src/routes/payments.ts: LEDGER_ROLES = ["financial_secretary", "super_admin"].
    for (const role of ["financial_secretary", "super_admin"]) expect(hrefs([role]), role).toContain("/organizer/dues");
    const others = ["pro", "general_secretary", "director_of_studies", "madrasah_coordinator", "welfare", "dawrah_organizer", "golden_ink_editor"];
    for (const role of [...others, "library_reviewer"]) expect(hrefs([role]), role).not.toContain("/organizer/dues");
    expect(hrefs(["financial_secretary", "library_reviewer"])).toEqual(["/organizer/library", "/organizer/dues"]);
  });
});
