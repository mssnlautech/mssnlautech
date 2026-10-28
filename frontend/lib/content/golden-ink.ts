// Golden Ink Essay Competition (2026). Copy follows the competition brief; the links,
// certificates and results below are filled in by the ICT team as they become available.

export const goldenInkPath = "/events/golden-ink";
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
export const goldenInkAnnounced: boolean = false;

export const goldenInk = {
  name: "Golden Ink Essay Competition",
  tagline: "Prove you can think.",
  summary:
    "A writing competition for LAUTECH Muslim students. Pick a question, write a sharp, well-argued essay, and submit before the deadline. The best three win cash prizes. Every participant who submits receives a digital certificate via email.",
  eligibility: "Any current LAUTECH Muslim student, both regular and ODL, from 100 Level to final year.",
  /** 11:59 pm WAT on 31 December 2026. */
  deadline: "2026-12-31T23:59:00+01:00",
  deadlineLabel: "31st December, 2026",

  // PLACEHOLDER: null shows the submit button as "Link coming soon". Paste the Google Form link in here.
  formUrl: null as string | null,
  /** There is no WhatsApp group: updates go to the email address each entrant gives on the form. */
  updates: "Updates, reminders and your certificate are sent to the email address you use on the submission form.",

  prizes: [
    { place: "1st Place", amount: "₦100,000" },
    { place: "2nd Place", amount: "₦75,000" },
    { place: "3rd Place", amount: "₦50,000" },
  ],

  questions: [
    "What is the difference between a people's culture and their religion — and when the two conflict, which one should give way?",
    "When a monotheistic religion enters a society built around many gods and ancestral spirits, some things get abandoned. Is what gets abandoned always just cultural practice, or is it something deeper that the culture itself is built on?",
    "A belief held by everyone in a society is the hardest one to question — and usually the most important one to. Pick one widely accepted idea in Nigerian public life and make the honest case that it deserves serious scrutiny.",
  ],

  rules: [
    "Maximum 1,000 words. Anything above is automatically disqualified, no exceptions.",
    "You must submit your first draft alongside your final essay.",
    "One submission per person.",
    "Deadline: 31st December, 2026.",
    "Submissions via the Google Form only, linked on this page.",
  ],

  firstDraft:
    "A first draft is your raw, unpolished version of the essay, written before any editing or refining. We do not expect it to be perfect. It just needs to show your thinking process, the things you considered, and from where your argument developed.",

  judging: [
    "Every submission gets a percentage score and detailed written feedback.",
    "Rankings are published publicly after judging is complete.",
    "Top 3 win cash prizes.",
    "Every participant who submits receives a digital certificate via email.",
  ],
};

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

/** Public rankings, shown on the page once `goldenInkStage` is "results". */
export const goldenInkResults: { rank: number; name: string; score: number }[] = [];
