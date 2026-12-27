import type { Metadata } from "next";
import Link from "next/link";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { GoldenInkSubmissions, goldenInkEntryCount, type GoldenInkSubmission } from "@/components/portal/golden-ink-submissions";
import { PortalPageHeader } from "@/components/portal/page-header";
import { SessionRefresh } from "@/components/portal/session-refresh";
import { buttonVariants } from "@/components/ui/button";
import { organizerHomeFor } from "@/lib/auth/organizer-tools";
import { GOLDEN_INK_ORGANIZER_ACCESS_PATH, GOLDEN_INK_ORGANIZER_PATH, ORGANIZER_HOME_PATH, redirectToLogin, requireMember } from "@/lib/auth/session";
import { backendGet } from "@/lib/backend";
import { goldenInkPath } from "@/lib/content/golden-ink";
import { features } from "@/lib/features";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Golden Ink submissions", robots: { index: false, follow: false } };

/**
 * The Golden Ink editor-in-chief's page: every entry, a CSV export and each essay. Works while
 * the member portal is off. The backend decides who may see it (GOLDEN_INK_STAFF_ROLES in
 * backend/src/routes/golden-ink.ts); a super admin gives the editor access at
 * /organizer/golden-ink/access.
 */
export default async function GoldenInkOrganizerPage() {
  const member = await requireMember(GOLDEN_INK_ORGANIZER_PATH);
  const res = await backendGet<{ submissions: GoldenInkSubmission[] }>("/api/admin/golden-ink/submissions");
  if (!res.ok) {
    if (res.status === 401) return redirectToLogin(GOLDEN_INK_ORGANIZER_PATH);
    if (res.status === 403) {
      return (
        <main className="mx-auto min-h-dvh max-w-3xl px-4 py-12 sm:px-8">
          <div className="rounded-2xl bg-card p-8 shadow-sm ring-1 ring-foreground/10">
            <h1 className="font-heading text-2xl font-semibold text-primary">Golden Ink access needed</h1>
            <p className="mt-3 text-muted-foreground">
              This account can&apos;t see the Golden Ink submissions. Ask a super administrator to give your account Golden Ink editor
              access.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <SignOutButton className={cn(buttonVariants({ variant: "outline" }))} />
              <Link href={goldenInkPath} className="text-sm font-medium text-primary hover:underline">
                Return to the Golden Ink page
              </Link>
            </div>
          </div>
        </main>
      );
    }
    throw new Error("The member service is unavailable right now.");
  }
  const { submissions } = res.data;
  const otherTools = organizerHomeFor(member.roles, features.memberPortal).length > 1;

  return (
    <main className="mx-auto min-h-dvh max-w-7xl px-4 py-8 sm:px-8">
      <SessionRefresh />
      <PortalPageHeader title="Golden Ink submissions" description={goldenInkEntryCount(submissions.length)}>
        <div className="flex flex-wrap gap-2">
          {/* A plain link, so the browser downloads the file with the member's session cookie. */}
          <a href="/api/admin/golden-ink/submissions.csv" download className={cn(buttonVariants({ size: "lg" }), "h-10 px-4")}>
            Export CSV
          </a>
          {member.roles.includes("super_admin") && (
            <Link href={GOLDEN_INK_ORGANIZER_ACCESS_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
              Manage editor access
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

      <GoldenInkSubmissions submissions={submissions} />
    </main>
  );
}
