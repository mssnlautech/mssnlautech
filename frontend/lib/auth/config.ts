// Member account rules, as the backend enforces them (backend/docs/auth-api.md, "register").
// The frontend checks these for quick feedback only; the backend checks everything again.

/** Matric numbers are 10 digits starting with the year of entry, e.g. 2024000000. */
export const MIN_MATRIC_YEAR = 2000;

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export const FULL_NAME_MAX_LENGTH = 120;

export function isValidMatric(value: string, now = new Date()) {
  if (!/^\d{10}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  return year >= MIN_MATRIC_YEAR && year <= now.getFullYear();
}
