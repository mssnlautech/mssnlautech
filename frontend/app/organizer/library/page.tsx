import type { Metadata } from "next";
import Link from "next/link";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { LibraryReview } from "@/components/portal/library-review";
import { PortalPageHeader } from "@/components/portal/page-header";
import { SessionRefresh } from "@/components/portal/session-refresh";
import { buttonVariants } from "@/components/ui/button";
import { organizerHomeFor } from "@/lib/auth/organizer-tools";
import { LIBRARY_ORGANIZER_ACCESS_PATH, LIBRARY_ORGANIZER_PATH, ORGANIZER_HOME_PATH, redirectToLogin, requireMember } from "@/lib/auth/session";
import { backendGet } from "@/lib/backend";
import { features } from "@/lib/features";
import type { ReviewPage } from "@/lib/library";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Materials library review", robots: { index: false, follow: false } };

/**
 * The Academic directorate's review queue for the materials library. Works while the member
 * portal is off. The backend decides who may use it (LIBRARY_REVIEW_ROLES in
 * backend/src/routes/library.ts); a super admin gives reviewers access at /organizer/library/access.
 */
export default async function LibraryOrganizerPage() {
  const member = await requireMember(LIBRARY_ORGANIZER_PATH);
  const res = await backendGet<ReviewPage>("/api/admin/library/materials");
  if (!res.ok) {
    if (res.status === 401) return redirectToLogin(LIBRARY_ORGANIZER_PATH);
    if (res.status === 403) {
      return (
        <main className="mx-auto min-h-dvh max-w-3xl px-4 py-12 sm:px-8">
          <div className="rounded-2xl bg-card p-8 shadow-sm ring-1 ring-foreground/10">
            <h1 className="font-heading text-2xl font-semibold text-primary">Library access needed</h1>
            <p className="mt-3 text-muted-foreground">
              This account can&apos;t review library materials. Ask a super administrator to give your account Library Reviewer access.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <SignOutButton className={cn(buttonVariants({ variant: "outline" }))} />
              <Link href="/" className="text-sm font-medium text-primary hover:underline">
                Return to the home page
              </Link>
            </div>
          </div>
        </main>
      );
    }
    throw new Error("The member service is unavailable right now.");
  }
  const otherTools = organizerHomeFor(member.roles, features.memberPortal).length > 1;

  return (
    <main className="mx-auto min-h-dvh max-w-6xl px-4 py-8 sm:px-8">
      <SessionRefresh />
      <PortalPageHeader
        title="Materials library"
        description="Open each file, then approve it into the library or reject it with a reason the member will see."
      >
        <div className="flex flex-wrap gap-2">
          {member.roles.includes("super_admin") && (
            <Link href={LIBRARY_ORGANIZER_ACCESS_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
              Manage reviewer access
            </Link>
          )}
          {otherTools && (
            <Link href={ORGANIZER_HOME_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
              All organizer tools
            </Link>
          )}
          <SignOutButton className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "h-10 px-4")} />
        </div>
      </PortalPageHeader>

      <section className="mb-6 rounded-xl bg-card p-5 text-sm text-muted-foreground ring-1 ring-foreground/10">
        <p>
          <strong className="font-medium text-foreground">Approve</strong> notes, past questions and class handouts that are readable and
          match the course. <strong className="font-medium text-foreground">Reject</strong> whole textbooks, anything sold, blurry or
          incomplete scans, files for the wrong course and anything with someone&apos;s personal details.
        </p>
      </section>

      <LibraryReview initial={res.data} />
    </main>
  );
}
