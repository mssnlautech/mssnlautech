export const dawrahPath = "/events/dawrah";
export const dawrahVerifyPath = "/events/dawrah/verify";

export const dawrah = {
  name: "MSSN LAUTECH Dawrah",
  tagline: "Three days of sacred learning, reflection, and brotherhood.",
  summary:
    "Mark your daily attendance across the three days of Dawrah using your official name, Gmail address, phone number, and the venue check-in code. Attendees who achieve at least 75% attendance unlock their verifiable digital certificate.",
  totalDays: 3,
  thresholdPercent: 75,
  dayOneTransferNote:
    "Attended Day 1 using yesterday's attendance sheet? Check in with the exact same Gmail address on Day 2 and Day 3 so your attendance records combine automatically.",
  rules: [
    "Programme duration: 3 days (Day 1, Day 2, Day 3).",
    "Minimum attendance to unlock certificate: 75%.",
    "Use your official name as it should appear on your certificate.",
    "Use the same Gmail address on every day so all your days count together.",
  ],
};

export function dawrahVerifyUrl(siteUrl: string, code: string) {
  return `${siteUrl}${dawrahVerifyPath}?id=${encodeURIComponent(code)}`;
}
