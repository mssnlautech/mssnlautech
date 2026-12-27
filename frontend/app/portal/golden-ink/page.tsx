import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GoldenInkSubmissions, goldenInkEntryCount, type GoldenInkSubmission } from "@/components/portal/golden-ink-submissions";
import { PortalPageHeader } from "@/components/portal/page-header";
import { buttonVariants } from "@/components/ui/button";
import { redirectToLogin, requirePortalMember } from "@/lib/auth/session";
import { backendGet } from "@/lib/backend";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Golden Ink submissions", robots: { index: false } };

/**
 * Organisers' view of the Golden Ink entries inside the member portal: every submission, a CSV
 * export and each essay. The same list is at /organizer/golden-ink, which also works while the
 * portal is off. The backend decides who may see it (GOLDEN_INK_STAFF_ROLES in
 * backend/src/routes/golden-ink.ts); everyone else gets a 404. Not linked from the portal menu.
 */
export default async function GoldenInkSubmissionsPage() {
  await requirePortalMember("/portal/golden-ink");
  const res = await backendGet<{ submissions: GoldenInkSubmission[] }>("/api/admin/golden-ink/submissions");
  if (!res.ok) {
    if (res.status === 401) return redirectToLogin("/portal/golden-ink");
    if (res.status === 403) notFound();
    throw new Error("The member service is unavailable right now.");
  }
  const { submissions } = res.data;

  return (
    <>
      <PortalPageHeader title="Golden Ink submissions" description={goldenInkEntryCount(submissions.length)}>
        {/* A plain link, so the browser downloads the file with the member's session cookie. */}
        <a href="/api/admin/golden-ink/submissions.csv" download className={cn(buttonVariants({ size: "lg" }), "h-10 px-4")}>
          Export CSV
        </a>
      </PortalPageHeader>

      <GoldenInkSubmissions submissions={submissions} />
    </>
  );
}
