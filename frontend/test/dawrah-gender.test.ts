import { describe, expect, it } from "vitest";
import { certificateGender, nameKey } from "@/lib/dawrah-gender";

// Invented names, not real attendees.
describe("certificateGender", () => {
  it("reads spelling variants as one name", () => {
    expect(nameKey("Sumayyah")).toBe(nameKey("SUMAYA"));
    expect(nameKey("A'aisha")).toBe(nameKey("Aisha"));
    expect(nameKey("Faatimah")).toBe(nameKey("Fatima"));
  });

  it("says her when any part of the name is a woman's name, whatever the order", () => {
    for (const name of ["Abdulganiyu Aishat Folake", "Aishat Folake Abdulganiyu", "BALIKIS ADUNNI", "Idris mariam", "Hamzah Zainab", "Kaosara Bisola Oyewole", "Adewale Eniola"]) {
      expect(certificateGender(name), name).toBe("female");
    }
  });

  it("says him otherwise, including men's names that end like women's", () => {
    for (const name of ["Abdulazeez Lukman Alamu", "Hamzat", "Ibrahim Oyewale", "Abdul-kareem Habibullah Oluwaseun", "Usamah Tijani"]) {
      expect(certificateGender(name), name).toBe("male");
    }
  });
});
