import { describe, expect, it } from "vitest";
import { fileExtension, fileKind, fileSize, materialTypeLabel, normaliseCourseCode } from "@/lib/library";

describe("library helpers", () => {
  it("writes course codes the way the backend stores them", () => {
    expect(normaliseCourseCode("csc301")).toBe("CSC 301");
    expect(normaliseCourseCode(" mee-211 ")).toBe("MEE 211");
    expect(normaliseCourseCode("GNS 101a")).toBe("GNS 101A");
    expect(normaliseCourseCode("CS 31")).toBeNull();
    expect(normaliseCourseCode("Operating Systems")).toBeNull();
  });

  it("describes files for the cards", () => {
    expect(fileExtension("Notes.Final.PDF")).toBe(".pdf");
    expect(fileExtension("no-extension")).toBe("");
    expect(fileKind("pptx")).toBe("PowerPoint");
    expect(fileKind("jpeg")).toBe("Image");
    expect(fileSize(640 * 1024)).toBe("640 KB");
    expect(fileSize(2.5 * 1024 * 1024)).toBe("2.5 MB");
    expect(fileSize(10)).toBe("1 KB");
    expect(materialTypeLabel("past_question")).toBe("Past questions");
  });
});
