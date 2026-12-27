// Dawrah attendance records have no gender, so the certificate's "him" or "her" comes from the
// name: a certificate says "her" when any part of the official name is a woman's name. The list
// covers the names Yoruba Muslim families commonly give daughters, in their usual spellings;
// spelling variants (doubled letters, a final "h") match through `nameKey`. Surnames are usually
// the father's name, so men's names elsewhere in the name don't count against it.

/** "Sumayyah", "Sumaiya" and "SUMAYYA" -> one key: lower case, letters only, no doubled letters, no final "h" after "a". */
export function nameKey(word: string) {
  return word
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z]/g, "")
    .replace(/(.)\1+/g, "$1")
    .replace(/ah$/, "a");
}

const WOMEN = new Set(
  [
    "Aisha", "Aishah", "Aishat", "Ashiat", "Asiat", "Aminat", "Aminah", "Aliyah", "Aliyat", "Amirah", "Asmau", "Asma",
    "Azeezat", "Balikis", "Balqees", "Bilqis", "Bilkis", "Bareerah", "Basirat", "Eniola", "Faizah", "Fathia", "Fatimah", "Fatimat",
    "Faatimatuz", "Fawazat", "Firdaus", "Fridaus", "Habeebah", "Habibah", "Hadizat", "Hafsat", "Hafsah", "Hafsoh",
    "Halimat", "Haleemat", "Halimah", "Hamidah", "Hauwa", "Hawwah", "Hikmat", "Islamiyah", "Islamiyat", "Jamilat",
    "Kafayat", "Kaosara", "Kaosarat", "Kauthar", "Kawthar", "Khadijah", "Khairat", "Kifayat", "Lateefat", "Latifat",
    "Maryam", "Mariam", "Mistura", "Modinat", "Muhizat", "Muhsinah", "Muhsinat", "Muibat", "Mujeebah", "Mujeebat",
    "Mulikat", "Munirat", "Muthmainah", "Mutmoinat", "Nafeesah", "Nafeisah", "Nafisat", "Nafisah", "Naimot", "Nasibah",
    "Nasirat", "Nasroh", "Nimotallah", "Nimotallahi", "Nurat", "Nusaybah", "Qudrat", "Rahmat", "Ramat", "Raliat",
    "Rashidat", "Rasheedat", "Rayhanah", "Rodia", "Rodiat", "Rodiatu", "Rodiyah", "Rofiat", "Roheemat", "Rokeebat",
    "Rukayat", "Rukoyah", "Rukoyat", "Ruqayyah", "Saidat", "Saudat", "Sekinat", "Sakinah", "Sefiat", "Shakirat",
    "Sherifat", "Shukroh", "Shukurat", "Sofiyat", "Sofiyyah", "Safiyyah", "Soliah", "Suliyat", "Sumayyah", "Sumaiyyah",
    "Taibat", "Toyibat", "Toyeebat", "Ummu", "Waliyah", "Waliyat", "Wasilat", "Yasmeen", "Yasmin", "Zahra", "Zainab",
    "Zeenat", "Zulaikha", "Zulaykha", "Zulayqoh",
  ].map(nameKey),
);

export type CertificateGender = "female" | "male";

/** "her" for any name with a woman's name in it, otherwise "him". */
export function certificateGender(officialName: string): CertificateGender {
  return officialName.split(/[\s-]+/).some((word) => WOMEN.has(nameKey(word))) ? "female" : "male";
}
