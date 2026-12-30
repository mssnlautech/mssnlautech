import type { StaticImageData } from "next/image";
import ameerSignature from "@/public/brand/signatures/ameer.png";
import dawahCoordinatorSignature from "@/public/brand/signatures/dawah-coordinator-1.png";

export const dawrahPath = "/events/dawrah";
export const dawrahVerifyPath = "/events/dawrah/verify";
export const dawrahExamPath = "/events/dawrah/exam";

export const dawrah = {
  name: "MSSN LAUTECH Dawrah",
  tagline: "Three days of sacred learning, reflection, and community.",
  summary:
    "Mark your daily attendance across the three days of Dawrah using your official name, Gmail address, phone number, and the venue check-in code. Every registered attendee gets a verifiable digital certificate.",
  totalDays: 3,
  /** Days needed for a certificate: one, so every registered attendee gets one. Must match DAWRAH_MIN_DAYS in the backend. */
  minDays: 1,
  /**
   * The rule before every attendee got a certificate (2 of the 3 days). Certificates for fewer days
   * say how many were attended ("Attendance: 1/3 days"); the rest stay as they were.
   */
  certificateShowsDaysBelow: 2,
  dayOneTransferNote:
    "Attended Day 1 using yesterday's attendance sheet? Check in with the exact same Gmail address on Day 2 and Day 3 so your attendance records combine automatically.",
  rules: [
    "Programme duration: 3 days (Day 1, Day 2, Day 3).",
    "Every registered attendee gets a certificate.",
    "The exam is taken on this website (CBT) with the Gmail you used for attendance.",
    "Use your official name as it should appear on your certificate.",
    "Use the same Gmail address on every day so all your days count together.",
  ],
};

/** The Dawrah exam (CBT) page. */
export const dawrahExam = {
  heading: "Dawrah exam",
  intro:
    "Take the Dawrah exam here on your phone. You see your score as soon as you submit.",
  steps: [
    "Use the same Gmail address you used for Dawrah attendance.",
    "Enter the exam code announced in the hall.",
    "Your timer starts when you begin. Your answers save as you go, and the exam submits itself when time runs out.",
    "You see your score as soon as you submit. The correct answers are shown after the exam closes.",
  ],
};

/**
 * Shown beneath the attendance form. Keep it in step with what the backend actually does
 * (backend/src/routes/dawrah.ts): nothing here may promise more than the code delivers.
 */
export const dawrahDataTerms = {
  heading: "How we use your details",
  intro: "By marking your attendance or taking the Dawrah exam, you agree to the terms below.",
  sections: [
    {
      title: "What we collect",
      body: "Your official name, Gmail address and phone number, the days you attend, and, if you take the Dawrah exam, your answers and score. Nothing else is asked for.",
    },
    {
      title: "Why we collect it",
      body: "Only to run this Dawrah: to record your attendance across the three days, mark your exam, and issue your certificate. Your Gmail links your days together and lets you check your status. Your phone number is used only by the Dawah office to reach you about your attendance or certificate.",
    },
    {
      title: "Who can see it",
      body: "Only the Dawah office and the MSSN LAUTECH officials managing the programme. Your certificate shows your official name and the days you attended, and anyone with its certificate ID can confirm it is genuine. Your phone number never appears publicly. Your exam answers and score are seen only by you and the Dawah office. Anyone who enters your Gmail address on this page can see your name, attendance and exam score, so keep it to yourself.",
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

/**
 * The certificate's wording: each Arabic line with its English, as the Da'wah office gave it
 * (Dec 2026). The attendee's name goes between `certifies` and `participated`. Lines that refer
 * to the attendee come in a brother's and a sister's form (lib/dawrah-gender.ts picks one).
 */
export const dawrahCertificateText = {
  society: "جمعية طلبة المسلمين نيجيريا",
  titleArabic: "شهادة المشاركة",
  title: "Certificate of Participation",
  opening: {
    ar: "الحمد لله والصلاة والسلام على رسول الله",
    en: "Praise be to Allah, and peace and blessings be upon His Messenger.",
  },
  certifies: {
    ar: "تشهد إدارة الدعوة بجمعية طلبة المسلمين في نيجيريا، فرع لوتك، بأن:",
    en: "This is to certify that:",
  },
  participated: {
    ar: {
      male: "قد شارك في دورة علمية حول فضل القرآن الكريم، ودوام مراجعته، وآداب حملته.",
      female: "قد شاركت في دورة علمية حول فضل القرآن الكريم، ودوام مراجعته، وآداب حملته.",
    },
    en: "Participated in an Islamic Dawrah on The Virtues of the Noble Qur’an, Regular Revision, and the Etiquettes of Its Bearers.",
  },
  held: {
    ar: "وذلك في الفترة من ٢٨ جمادى الآخرة إلى ١ رجب ١٤٤٨هـ، الموافق ٨–١٠ ديسمبر ٢٠٢٦م.",
    en: "Held from 8th–10th December, 2026 (28th Jumada al-Akhirah – 1st Rajab, 1448 AH).",
  },
  closing: {
    ar: { male: "نسأل الله له التوفيق والسداد.", female: "نسأل الله لها التوفيق والسداد." },
    en: { male: "May Allah grant him success and guidance.", female: "May Allah grant her success and guidance." },
  },
};

/** Printed at the foot of every Dawrah certificate, in this order. */
export const dawrahSignatories: DawrahSignatory[] = [
  { name: "Bro. Isa Usama Ayodeji", office: "Ameer", officeArabic: "الأمير", signature: ameerSignature },
  { name: "Bro. AbdulMojeed Ibrahim", office: "Da'wah Coordinator I", officeArabic: "رئيس الدعوة", signature: dawahCoordinatorSignature },
];

export function dawrahVerifyUrl(siteUrl: string, code: string) {
  return `${siteUrl}${dawrahVerifyPath}?id=${encodeURIComponent(code)}`;
}
