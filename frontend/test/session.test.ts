import { describe, expect, it, vi } from "vitest";

// session.ts is server-only; the guard here is a plain function, so the Next modules are stubbed.
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: vi.fn(), redirect: vi.fn() }));

const { safeNextPath } = await import("@/lib/auth/session");
const { organizerHomeFor, organizerToolsFor } = await import("@/lib/auth/organizer-tools");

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
      "/organizer/members",
      "/organizer/portal/access",
      "/organizer/cbt",
      "/organizer/cbt/access",
      "/organizer/events",
      "/organizer/events/tickets",
      "/organizer/events/check-in",
      "/organizer/events/access",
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
      "/organizer/portal",
      "/organizer/members/2023000202",
      "/organizer/members?status=all",
      "/organizer/cbt/mth101-mock",
      "/organizer/cbt?test=mth101-mock",
      "/organizer/events/",
      "/organizer/events/other",
      "/organizer/events/tickets?event=friday-lecture",
      "/organizer/events/check-in/other",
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

describe("organizerToolsFor", () => {
  const hrefs = (roles: string[]) => organizerToolsFor(roles).map((tool) => tool.href);

  it("sends each organizer role to its own page only", () => {
    expect(hrefs(["golden_ink_editor"])).toEqual(["/organizer/golden-ink"]);
    expect(hrefs(["dawrah_organizer"])).toEqual(["/organizer/dawrah"]);
    expect(hrefs(["library_reviewer"])).toEqual(["/organizer/library"]);
    expect(hrefs(["financial_secretary"])).toEqual(["/organizer/dues"]);
    expect(hrefs(["cbt_editor"])).toEqual(["/organizer/cbt"]);
    expect(hrefs(["director_of_studies", "welfare"])).toEqual(["/organizer/dawrah", "/organizer/library", "/organizer/cbt"]);
    expect(hrefs(["madrasah_coordinator"])).toEqual(["/organizer/dawrah", "/organizer/cbt"]);
  });

  it("gives door volunteers the check-in page only, and the PRO events as well", () => {
    expect(hrefs(["ticket_checker"])).toEqual(["/organizer/events/check-in"]);
    expect(hrefs(["pro"])).toEqual(["/organizer/dawrah", "/organizer/golden-ink", "/organizer/events", "/organizer/events/check-in"]);
    expect(hrefs(["ticket_checker", "library_reviewer"])).toEqual(["/organizer/library", "/organizer/events/check-in"]);
  });

  it("offers both to the offices that run both, and nothing to anyone else", () => {
    expect(hrefs(["general_secretary"])).toEqual(["/organizer/dawrah", "/organizer/golden-ink"]);
    expect(hrefs(["dawrah_organizer", "golden_ink_editor"])).toEqual(["/organizer/dawrah", "/organizer/golden-ink"]);
    expect(hrefs([])).toEqual([]);
    expect(hrefs(["welfare", "madrasah_coordinator"])).toEqual(["/organizer/dawrah", "/organizer/cbt"]);
    expect(hrefs(["welfare"])).toEqual([]);
  });

  it("shows the dues ledger to the backend's LEDGER_ROLES only", () => {
    // backend/src/routes/payments.ts: LEDGER_ROLES = ["financial_secretary", "super_admin"].
    for (const role of ["financial_secretary", "super_admin"]) expect(hrefs([role]), role).toContain("/organizer/dues");
    const others = ["pro", "general_secretary", "director_of_studies", "madrasah_coordinator", "welfare", "dawrah_organizer", "golden_ink_editor"];
    for (const role of [...others, "library_reviewer"]) expect(hrefs([role]), role).not.toContain("/organizer/dues");
    expect(hrefs(["financial_secretary", "library_reviewer"])).toEqual(["/organizer/library", "/organizer/dues"]);
  });

  it("gives super admins every page, member verification and portal testers included", () => {
    expect(hrefs(["super_admin"])).toEqual([
      "/organizer/dawrah",
      "/organizer/golden-ink",
      "/organizer/library",
      "/organizer/dues",
      "/organizer/cbt",
      "/organizer/events",
      "/organizer/events/check-in",
      "/organizer/members",
      "/organizer/portal/access",
    ]);
    expect(hrefs(["portal_tester"])).toEqual([]);
  });
});

describe("organizerHomeFor", () => {
  const hrefs = (roles: string[], live: boolean) => organizerHomeFor(roles, live).map((tool) => tool.href);

  it("puts the portal preview first for testers and super admins before launch", () => {
    expect(hrefs(["portal_tester"], false)).toEqual(["/portal"]);
    expect(hrefs(["portal_tester", "library_reviewer"], false)).toEqual(["/portal", "/organizer/library"]);
    expect(hrefs(["super_admin"], false)).toEqual([
      "/portal",
      "/organizer/dawrah",
      "/organizer/golden-ink",
      "/organizer/library",
      "/organizer/dues",
      "/organizer/cbt",
      "/organizer/events",
      "/organizer/events/check-in",
      "/organizer/members",
      "/organizer/portal/access",
    ]);
    expect(organizerHomeFor(["portal_tester"], false)[0]?.title).toBe("Member portal (preview)");
  });

  it("leaves the preview out for everyone else, and for everyone once the portal is live", () => {
    expect(hrefs(["library_reviewer"], false)).toEqual(["/organizer/library"]);
    expect(hrefs([], false)).toEqual([]);
    expect(hrefs(["portal_tester"], true)).toEqual([]);
    expect(hrefs(["super_admin"], true)).toEqual(organizerToolsFor(["super_admin"]).map((tool) => tool.href));
  });
});
