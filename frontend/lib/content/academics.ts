// Options for the member sign-up form (PRD §4.1).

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

// Residential hubs named in PRD §3.5, plus on-campus hostels.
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

export const genders: { value: (typeof genderValues)[number]; label: string }[] = [
  { value: "male", label: "Brother" },
  { value: "female", label: "Sister" },
];
