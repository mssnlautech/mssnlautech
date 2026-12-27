import { describe, expect, it } from "vitest";
import { canPreviewPortal, isPortalPath, portalGate, type PortalVisitor } from "@/lib/auth/portal-gate";

const signedIn = (...roles: string[]): PortalVisitor => ({ status: "signed-in", member: { roles } });
const signedOut: PortalVisitor = { status: "signed-out" };
const unavailable: PortalVisitor = { status: "unavailable" };

describe("portalGate before launch", () => {
  it("opens the portal for testers and super admins", () => {
    expect(portalGate(signedIn("portal_tester"), false)).toBe("open");
    expect(portalGate(signedIn("super_admin"), false)).toBe("open");
    expect(portalGate(signedIn("library_reviewer", "portal_tester"), false)).toBe("open");
  });

  it("answers 404 to everyone else, signed out or unreachable included", () => {
    expect(portalGate(signedIn(), false)).toBe("not-found");
    for (const role of ["pro", "general_secretary", "director_of_studies", "dawrah_organizer", "golden_ink_editor", "library_reviewer", "welfare"])
      expect(portalGate(signedIn(role), false), role).toBe("not-found");
    expect(portalGate(signedOut, false)).toBe("not-found");
    expect(portalGate(unavailable, false)).toBe("not-found");
  });
});

describe("portalGate after launch", () => {
  it("opens for every signed-in member and sends anyone else to sign in", () => {
    expect(portalGate(signedIn(), true)).toBe("open");
    expect(portalGate(signedIn("portal_tester"), true)).toBe("open");
    expect(portalGate(signedOut, true)).toBe("sign-in");
    expect(portalGate(unavailable, true)).toBe("unavailable");
  });
});

describe("canPreviewPortal", () => {
  it("is the tester role or super admin only", () => {
    expect(canPreviewPortal(["portal_tester"])).toBe(true);
    expect(canPreviewPortal(["super_admin"])).toBe(true);
    expect(canPreviewPortal([])).toBe(false);
    expect(canPreviewPortal(["portal_testers", "Portal_tester", "welfare"])).toBe(false);
  });
});

describe("isPortalPath", () => {
  it("matches /portal and its pages only", () => {
    for (const ok of ["/portal", "/portal/dues", "/portal/tickets/T-ABC123", "/portal/library/share"]) expect(isPortalPath(ok), ok).toBe(true);
    for (const bad of ["", "/", "/portalx", "/portal?x=1", "/portal/../login", "/portal\\evil", "//portal", "/organizer"])
      expect(isPortalPath(bad), bad).toBe(false);
  });
});
