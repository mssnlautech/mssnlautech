import { describe, expect, it } from "vitest";
import { socials, validateSocialUrl } from "@/lib/site";

describe("social links", () => {
  it("has the X profile, on https and x.com", () => {
    expect(socials.find((s) => s.network === "x")?.url).toBe("https://x.com/Mssn_LAUTECH");
  });

  it("accepts https links on x.com or twitter.com, and an empty link", () => {
    for (const ok of ["https://x.com/Mssn_LAUTECH", "https://twitter.com/Mssn_LAUTECH", "https://www.x.com/a", ""]) expect(validateSocialUrl("x", ok)).toBe(ok);
  });

  it("refuses other schemes, hosts and look-alikes for X", () => {
    for (const bad of ["http://x.com/Mssn_LAUTECH", "javascript:alert(1)", "https://evil.example/x", "https://x.com.evil.example/a", "https://notx.com/a", "not a url"])
      expect(() => validateSocialUrl("x", bad), bad).toThrow();
  });
});
