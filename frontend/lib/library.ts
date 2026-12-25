// The materials library: notes, slides, past questions and assignments members share for each
// course. The rules live in the backend (backend/src/domain/library.ts); these copies are for the
// forms' quick checks and the labels. Keep them in step.

export const LIBRARY_PATH = "/portal/library";
export const LIBRARY_SHARE_PATH = "/portal/library/share";
export const LIBRARY_MINE_PATH = "/portal/library/mine";

export const materialTypes = [
  { value: "notes", label: "Lecture notes" },
  { value: "slides", label: "Slides" },
  { value: "past_question", label: "Past questions" },
  { value: "assignment", label: "Assignment" },
] as const;
export type MaterialType = (typeof materialTypes)[number]["value"];

export const semesters = [
  { value: "first", label: "First semester" },
  { value: "second", label: "Second semester" },
] as const;

export const libraryLevels = ["100", "200", "300", "400", "500", "600"] as const;

export const LIBRARY_MAX_FILE_BYTES = 25 * 1024 * 1024;
export const LIBRARY_UNVERIFIED_DOWNLOADS = 10;
export const LIBRARY_EXTENSIONS = [".pdf", ".doc", ".docx", ".ppt", ".pptx", ".jpg", ".jpeg", ".png", ".webp"] as const;

export const materialTypeLabel = (type: string) => materialTypes.find((t) => t.value === type)?.label ?? type;
export const semesterLabel = (semester: string | null) => semesters.find((s) => s.value === semester)?.label ?? null;

const FILE_KIND: Record<string, string> = {
  pdf: "PDF",
  doc: "Word",
  docx: "Word",
  ppt: "PowerPoint",
  pptx: "PowerPoint",
  jpg: "Image",
  jpeg: "Image",
  png: "Image",
  webp: "Image",
};
export const fileKind = (fileType: string) => FILE_KIND[fileType] ?? fileType.toUpperCase();

export const fileExtension = (name: string) => /\.[A-Za-z0-9]+$/.exec(name.trim())?.[0]?.toLowerCase() ?? "";

/** "2.4 MB", "640 KB". */
export function fileSize(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** "csc301", "CSC 301", "csc-301" -> "CSC 301", as the backend stores it. null if it isn't one. */
export function normaliseCourseCode(input: string): string | null {
  const m = /^([A-Za-z]{3,4})[\s-]*(\d{3}[A-Za-z]?)$/.exec(input.trim());
  return m ? `${m[1]!.toUpperCase()} ${m[2]!.toUpperCase()}` : null;
}

/** An approved material, as GET /api/library/materials lists it. */
export type LibraryMaterial = {
  id: string;
  title: string;
  courseCode: string;
  courseTitle: string;
  level: string | null;
  type: MaterialType;
  session: string | null;
  semester: string | null;
  description: string | null;
  uploaderName: string;
  downloads: number;
  sizeBytes: number;
  fileType: string;
  approvedAt: string | null;
};

export type LibraryCourse = { code: string; title: string; materials: number };

export type LibraryPage = { materials: LibraryMaterial[]; page: number; pageSize: number; hasMore: boolean };

/** A member's remaining downloads; the numbers are null for verified members, who have no limit. */
export type LibraryAllowance = { verified: boolean; limit: number | null; used: number | null; remaining: number | null };

export type MaterialStatus = "uploading" | "pending" | "approved" | "rejected";

/** One of the member's own uploads (GET /api/library/me/materials). */
export type MyMaterial = {
  id: string;
  title: string;
  courseCode: string;
  courseTitle: string;
  type: MaterialType;
  status: MaterialStatus;
  rejectionReason: string | null;
  downloads: number;
  sizeBytes: number;
  originalFilename: string;
  createdAt: string;
};

/** A material in the reviewers' queue (GET /api/admin/library/materials). */
export type ReviewMaterial = Omit<LibraryMaterial, "uploaderName" | "approvedAt"> & {
  status: Exclude<MaterialStatus, "uploading">;
  rejectionReason: string | null;
  originalFilename: string;
  createdAt: string;
  reviewedAt: string | null;
  uploaderName: string | null;
  uploaderMatric: string | null;
  duplicateOf: string | null;
};

export type ReviewPage = { materials: ReviewMaterial[]; counts: Record<"pending" | "approved" | "rejected", number>; page: number; hasMore: boolean };
