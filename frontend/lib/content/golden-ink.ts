// Golden Ink Essay Competition (2026). Copy follows the competition brief; the links,
// certificates and results below are filled in by the ICT team as they become available.

export const goldenInkPath = "/events/golden-ink";
/** The submission form on the details page (components/site/golden-ink-form.tsx). */
export const goldenInkSubmitPath = `${goldenInkPath}#submit`;
export const goldenInkVerifyPath = `${goldenInkPath}/verify`;

/**
 * Where the competition is up to. Change by hand and redeploy:
 * "open" until the deadline, "judging" once submissions close, "results" when rankings are published.
 * The submit buttons also switch off by themselves once the deadline passes.
 */
export const goldenInkStage: "open" | "judging" | "results" = "open";

/**
 * False until the competition is announced to the public. While false, the homepage and Events
 * banners and the countdown bar only say it is coming, with no prizes, deadline or link.
 * Set to true (and redeploy) on announcement day.
 */
export const goldenInkAnnounced: boolean = true;

export const goldenInk = {
  name: "Golden Ink Essay Competition",
  tagline: "Prove you can think.",
  summary:
    "A writing competition for LAUTECH Muslim students. Pick a question, write a sharp, well-argued essay, and submit before the deadline. The best three in each category win prizes. Every participant who submits receives a digital certificate via email.",
  eligibility: "Any current LAUTECH Muslim student, both regular and ODL.",
  /** 11:59 pm WAT on 31 December 2026. */
  deadline: "2026-12-31T23:59:00+01:00",
  deadlineLabel: "31st December, 2026",
  maxWords: 2000,

  /** Invite link to the competition's WhatsApp group, where updates and reminders are posted. */
  whatsAppGroupUrl: "https://chat.whatsapp.com/FLzKRYhLsTXBEeO5r4RZiv",

  prizes: "Top 3 in each category win interesting prizes, awarded at Orientation Week.",

  /** An entrant's level decides the category; each category has its own three questions. */
  categories: [
    {
      id: "freshers" as const,
      name: "Freshers Category",
      who: "100 Level",
      entry: "Freshers (100 Level) enter the Freshers category.",
      questions: [
        "What is the difference between a people's culture and their religion, and when the two conflict, which one should give way?",
        "What is the single biggest reason Nigeria has never truly functioned as one united country?",
        "Is it possible to modernize a tradition without destroying it, and what would that actually look like in practice?",
      ],
    },
    {
      id: "main" as const,
      name: "Main Category",
      who: "200 Level and above",
      entry: "Everyone else enters the Main category.",
      questions: [
        "When a monotheistic religion enters a society built around many gods and ancestral spirits, some things get abandoned. Is what gets abandoned always just cultural practice, or is it something deeper that the culture itself is built on?",
        "Ethnic identity in Nigeria functions more like a political weapon than a cultural inheritance. If that's true, is the solution political or cultural, and who is actually responsible for fixing it?",
        "A belief held by everyone in a society is the hardest one to question, and usually the most important one to. Pick one widely accepted idea in Nigerian public life and make the honest case that it deserves serious scrutiny.",
      ],
    },
  ],

  rules: [
    "Maximum 2,000 words. Anything above is automatically disqualified.",
    "There is no minimum, but empty or underdeveloped essays will be heavily penalized.",
    "One submission per person.",
    "Deadline: 31st December, 2026.",
    "Submit through the form on this page only.",
    "Freshers (100 Level): attach a screenshot or photo of your LAUTECH acceptance fee receipt with your essay; the matric number is optional if you don't have one yet. 200 Level and above: your matric number is enough.",
  ],

  aiPolicy: [
    "Any essay written with AI gets an automatic zero, with no mercy.",
    "You may use AI to brainstorm and to proofread your writing.",
    "The moment AI writes for you, it becomes a zero.",
  ],

  judging: [
    "Every submission is read by a person.",
    "Each gets a percentage score and detailed written feedback.",
    "Rankings are published publicly after judging.",
  ],
};

export type GoldenInkCategoryId = (typeof goldenInk.categories)[number]["id"];

export type GoldenInkCertificate = {
  /** Printed on the certificate and encoded in its QR code, e.g. "GI26-7F3K9Q". */
  id: string;
  name: string;
  /** "Participant", or the placing for the top three, e.g. "1st Place". */
  status: string;
  /** Date printed on the certificate, ISO (YYYY-MM-DD). */
  issued: string;
};

// Filled in after judging from the ICT team's list. Only these four fields are ever
// shown publicly: never add matric numbers, emails or scores here.
export const goldenInkCertificates: GoldenInkCertificate[] = [];

export function getCertificate(id: string) {
  const key = normalizeCertificateId(id);
  return goldenInkCertificates.find((c) => normalizeCertificateId(c.id) === key);
}

/** Case and stray spaces don't matter when someone types an ID in. */
export function normalizeCertificateId(id: string) {
  return id.trim().toUpperCase().replace(/\s+/g, "");
}

/** QR codes on the certificates point here. */
export function certificateUrl(siteUrl: string, id: string) {
  return `${siteUrl}${goldenInkVerifyPath}?id=${encodeURIComponent(id)}`;
}

/** Public rankings, one table per category, shown on the page once `goldenInkStage` is "results". */
export const goldenInkResults: { category: GoldenInkCategoryId; rank: number; name: string; score: number }[] = [];
