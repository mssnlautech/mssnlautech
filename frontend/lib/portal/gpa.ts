// Nigerian 5-point CGPA scale classifications.
const classes = [
  { min: 4.5, label: "First Class" },
  { min: 3.5, label: "Second Class Upper" },
  { min: 2.4, label: "Second Class Lower" },
  { min: 1.5, label: "Third Class" },
  { min: 1.0, label: "Pass" },
];

export function classification(cgpa: number) {
  return classes.find((c) => cgpa >= c.min)?.label ?? "Below pass";
}

export function formatGpa(value: number) {
  return value.toFixed(2);
}

// TODO: confirm LAUTECH's current grading bands.
export const grades = [
  { grade: "A", points: 5, range: "70–100" },
  { grade: "B", points: 4, range: "60–69" },
  { grade: "C", points: 3, range: "50–59" },
  { grade: "D", points: 2, range: "45–49" },
  { grade: "E", points: 1, range: "40–44" },
  { grade: "F", points: 0, range: "0–39" },
] as const;

export type Grade = (typeof grades)[number]["grade"];

export const gradePoints = (g: Grade) => grades.find((x) => x.grade === g)?.points ?? 0;

export type PlannedCourse = { id: string; code: string; units: number; grade: Grade | "" };

export function planSemester({
  previousCgpa,
  previousUnits,
  target,
  courses,
}: {
  previousCgpa: number;
  previousUnits: number;
  target: number;
  courses: PlannedCourse[];
}) {
  const graded = courses.filter((c): c is PlannedCourse & { grade: Grade } => c.grade !== "" && c.units > 0);
  const semUnits = graded.reduce((s, c) => s + c.units, 0);
  const semPoints = graded.reduce((s, c) => s + c.units * gradePoints(c.grade), 0);
  const plannedUnits = courses.reduce((s, c) => s + (c.units > 0 ? c.units : 0), 0);
  const prevPoints = previousCgpa * previousUnits;

  const semesterGpa = semUnits ? semPoints / semUnits : null;
  const newCgpa = previousUnits + semUnits ? (prevPoints + semPoints) / (previousUnits + semUnits) : null;
  // Semester GPA needed across all planned units to finish the semester on the target CGPA.
  const requiredGpa = plannedUnits ? (target * (previousUnits + plannedUnits) - prevPoints) / plannedUnits : null;

  return { semUnits, plannedUnits, semesterGpa, newCgpa, requiredGpa };
}
