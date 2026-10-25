// Values the backend enforces. Kept in step by hand with frontend/lib/content/academics.ts;
// the backend is the authority, the frontend copy only drives form options.

// TODO: confirm against LAUTECH's current list of faculties before launch.
export const faculties = [
  "Agricultural Sciences",
  "Basic Clinical Sciences",
  "Basic Medical Sciences",
  "Clinical Sciences",
  "Computing and Informatics",
  "Engineering and Technology",
  "Environmental Sciences",
  "Management Sciences",
  "Nursing Sciences",
  "Pure and Applied Sciences",
] as const;

export const levels = ["100", "200", "300", "400", "500", "600"] as const;

export const residentialAreas = [
  "On-campus hostel",
  "Under G",
  "Stadium",
  "Adenike",
  "Aroje",
  "California",
  "Other",
] as const;

export const genderValues = ["male", "female"] as const;

/** Matric numbers are 10 digits starting with the year of entry, e.g. 2024000000. */
export const MIN_MATRIC_YEAR = 2000;

export function isValidMatric(value: string, now = new Date()) {
  if (!/^\d{10}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  return year >= MIN_MATRIC_YEAR && year <= now.getFullYear();
}
