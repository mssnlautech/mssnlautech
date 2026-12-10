import type { StaticImageData } from "next/image";
import ameerSignature from "@/public/brand/signatures/ameer.png";
import dawahCoordinatorSignature from "@/public/brand/signatures/dawah-coordinator-1.png";

export const dawrahPath = "/events/dawrah";
export const dawrahVerifyPath = "/events/dawrah/verify";

export const dawrah = {
  name: "MSSN LAUTECH Dawrah",
  tagline: "Three days of sacred learning, reflection, and community.",
  summary:
    "Mark your daily attendance across the three days of Dawrah using your official name, Gmail address, phone number, and the venue check-in code. Attendees who attend at least 2 of the 3 days unlock their verifiable digital certificate.",
  totalDays: 3,
  /** Days needed for a certificate. Must match DAWRAH_MIN_DAYS in the backend. */
  minDays: 2,
  dayOneTransferNote:
    "Attended Day 1 using yesterday's attendance sheet? Check in with the exact same Gmail address on Day 2 and Day 3 so your attendance records combine automatically.",
  rules: [
    "Programme duration: 3 days (Day 1, Day 2, Day 3).",
    "Minimum attendance to unlock certificate: 2 of the 3 days.",
    "Use your official name as it should appear on your certificate.",
    "Use the same Gmail address on every day so all your days count together.",
  ],
};

/**
 * Shown beneath the attendance form. Keep it in step with what the backend actually does
 * (backend/src/routes/dawrah.ts): nothing here may promise more than the code delivers.
 */
export const dawrahDataTerms = {
  heading: "How we use your details",
  intro: "By marking your attendance, you agree to the terms below.",
  sections: [
    {
      title: "What we collect",
      body: "Your official name, Gmail address and phone number, and the days you attend. Nothing else is asked for.",
    },
    {
      title: "Why we collect it",
      body: "Only to run this Dawrah: to record your attendance across the three days, check whether you attended at least 2 of the 3 days, and issue your certificate. Your Gmail links your days together and lets you check your status. Your phone number is used only by the Dawah office to reach you about your attendance or certificate.",
    },
    {
      title: "Who can see it",
      body: "Only the Dawah office and the MSSN LAUTECH officials managing the programme. Your certificate shows your official name and the days you attended, and anyone with its certificate ID can confirm it is genuine. Your phone number never appears publicly. Anyone who enters your Gmail address on this page can see your name and attendance, so keep it to yourself.",
    },
    {
      title: "No third parties, no adverts",
      body: "We do not sell, rent or share your information with any third party, sponsor or advertising service, and we will not add you to any marketing list. The only outside services that handle it are the ones that run this website for us, such as hosting and the database, and they may not use it for anything else.",
    },
    {
      title: "Day 1 records",
      body: "If you signed Day 1's attendance on the earlier sheet, the Dawah office has moved those details here so all your days count together. They are covered by these same terms.",
    },
    {
      title: "Your choices",
      body: "You can ask the Dawah office to correct your details or remove your record at any time. Removing it before certificates are issued means no certificate can be issued to you.",
    },
  ],
};

export type DawrahSignatory = {
  name: string;
  office: string;
  /** The office in Arabic, printed under the English one. */
  officeArabic: string;
  /** Transparent PNG of the signature (public/brand/signatures). null prints a blank signing line. */
  signature: StaticImageData | null;
};

/** Arabic lines on the certificate, from the society's printed certificates. */
export const dawrahCertificateArabic = {
  society: "جمعية طلبة المسلمين نيجيريا",
  title: "شهادة المشاركة",
  opening: "الحمد لله والصلاة والسلام على رسول الله",
  openingEnglish: "Praise be to Allah, and peace and blessings be upon the Messenger of Allah",
  /** "And Allah is the Granter of success." */
  closing: "والله ولي التوفيق",
};

/** Printed at the foot of every Dawrah certificate, in this order. */
export const dawrahSignatories: DawrahSignatory[] = [
  { name: "Bro. Isa Usama Ayodeji", office: "Ameer", officeArabic: "الأمير", signature: ameerSignature },
  { name: "Bro. AbdulMojeed Ibrahim", office: "Da'wah Coordinator I", officeArabic: "رئيس الدعوة", signature: dawahCoordinatorSignature },
];

export function dawrahVerifyUrl(siteUrl: string, code: string) {
  return `${siteUrl}${dawrahVerifyPath}?id=${encodeURIComponent(code)}`;
}
