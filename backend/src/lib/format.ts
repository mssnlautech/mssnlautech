// Formatting for emails. The site's audience is in Nigeria, so times are shown in WAT.

const watDateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Lagos" });
const watDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "Africa/Lagos" });
const naira = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 });

export const formatWhen = (d: Date) => `${watDateTime.format(d)} (WAT)`;
export const formatDay = (d: Date) => watDate.format(d);
export const formatKobo = (kobo: number) => naira.format(kobo / 100);
