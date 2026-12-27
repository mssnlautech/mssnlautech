import { describe, expect, it } from "vitest";
import { memberListPath } from "@/lib/members";

describe("memberListPath", () => {
  it("asks for one page of a status, with the search trimmed and left out when empty", () => {
    expect(memberListPath("unverified", "")).toBe("/api/admin/members?status=unverified&limit=50");
    expect(memberListPath("all", "  aisha bello ")).toBe("/api/admin/members?status=all&limit=50&q=aisha+bello");
    expect(memberListPath("verified", "2023", 50)).toBe("/api/admin/members?status=verified&limit=50&q=2023&offset=50");
    expect(memberListPath("unverified", "a&status=all")).toBe("/api/admin/members?status=unverified&limit=50&q=a%26status%3Dall");
  });
});
