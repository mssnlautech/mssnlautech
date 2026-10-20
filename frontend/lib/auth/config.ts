// Member account rules (PRD §4.1).

/**
 * Members sign up with their LAUTECH school email.
 * TODO: confirm the exact student domain (e.g. "student.lautech.edu.ng"). Until then any
 * address at lautech.edu.ng or one of its subdomains is accepted.
 */
export const SCHOOL_EMAIL_DOMAIN = "lautech.edu.ng";

/** Matric numbers are 10 digits starting with the year of entry, e.g. 2024000000. */
export const MIN_MATRIC_YEAR = 2000;

export const PASSWORD_MIN_LENGTH = 8;

const escapedDomain = SCHOOL_EMAIL_DOMAIN.replaceAll(".", "\\.");

/** Matches name@lautech.edu.ng and name@<sub>.lautech.edu.ng (case-insensitive use). */
export const schoolEmailRegex = new RegExp(`^[^\\s@]+@([a-z0-9-]+\\.)*${escapedDomain}$`, "i");

/** Same rule for the HTML `pattern` attribute (implicitly anchored, no flags). */
export const schoolEmailPattern = `[^\\s@]+@([A-Za-z0-9\\-]+\\.)*${escapedDomain}`;

export function isValidMatric(value: string, now = new Date()) {
  if (!/^\d{10}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  return year >= MIN_MATRIC_YEAR && year <= now.getFullYear();
}
