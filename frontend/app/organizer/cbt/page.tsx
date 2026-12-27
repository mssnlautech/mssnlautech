import type { Metadata } from "next";
import Link from "next/link";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { CbtAdmin } from "@/components/portal/cbt-admin";
import { PortalPageHeader } from "@/components/portal/page-header";
import { SessionRefresh } from "@/components/portal/session-refresh";
import { buttonVariants } from "@/components/ui/button";
import { organizerHomeFor } from "@/lib/auth/organizer-tools";
import { CBT_ORGANIZER_ACCESS_PATH, CBT_ORGANIZER_PATH, ORGANIZER_HOME_PATH, redirectToLogin, requireMember } from "@/lib/auth/session";
import { backendGet } from "@/lib/backend";
import { manageableKinds, type AdminTest } from "@/lib/cbt/admin";
import { features } from "@/lib/features";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "CBT tests", robots: { index: false, follow: false } };

/**
 * The Academic directorate's CBT tests: create them, write the question bank, publish them to
 * members at /portal/cbt and see the scores. Works while the member portal is off. The backend
 * decides who may use it (CBT_STAFF_ROLES in backend/src/domain/cbt.ts); a super admin gives
 * CBT editors access at /organizer/cbt/access.
 */
export default async function CbtOrganizerPage() {
  const member = await requireMember(CBT_ORGANIZER_PATH);
  const res = await backendGet<{ tests: AdminTest[] }>("/api/admin/cbt/tests");
  if (!res.ok) {
    if (res.status === 401) return redirectToLogin(CBT_ORGANIZER_PATH);
    if (res.status === 403) {
      return (
        <main className="mx-auto min-h-dvh max-w-3xl px-4 py-12 sm:px-8">
          <div className="rounded-2xl bg-card p-8 shadow-sm ring-1 ring-foreground/10">
            <h1 className="font-heading text-2xl font-semibold text-primary">CBT access needed</h1>
            <p className="mt-3 text-muted-foreground">
              This account can&apos;t set CBT tests. Ask a super administrator to give your account CBT Editor access.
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
      <PortalPageHeader title="CBT tests" description="Set practice tests and mock exams, add the questions, publish them to members and see the scores.">
        <div className="flex flex-wrap gap-2">
          {member.roles.includes("super_admin") && (
            <Link href={CBT_ORGANIZER_ACCESS_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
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

      <CbtAdmin initialTests={res.data.tests} kinds={manageableKinds(member.roles)} serverNow={new Date().toISOString()} memberPortal={features.memberPortal} />
    </main>
  );
}
