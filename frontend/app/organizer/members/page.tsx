import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { MemberVerification } from "@/components/portal/member-verification";
import { PortalPageHeader } from "@/components/portal/page-header";
import { SessionRefresh } from "@/components/portal/session-refresh";
import { buttonVariants } from "@/components/ui/button";
import { MEMBERS_ORGANIZER_PATH, ORGANIZER_HOME_PATH, redirectToLogin, requireMember } from "@/lib/auth/session";
import { backendGet } from "@/lib/backend";
import { memberListPath, type MemberList } from "@/lib/members";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Member verification", robots: { index: false, follow: false } };

/**
 * Where super admins confirm members' matric numbers. Works while the member portal is off. The
 * backend decides who may use it (VERIFIER_ROLES in backend/src/routes/admin.ts) and audits each change.
 */
export default async function MemberVerificationPage() {
  await requireMember(MEMBERS_ORGANIZER_PATH);
  const res = await backendGet<MemberList>(memberListPath("unverified", ""));
  if (!res.ok) {
    if (res.status === 401) return redirectToLogin(MEMBERS_ORGANIZER_PATH);
    if (res.status === 403) notFound();
    throw new Error("The member service is unavailable right now.");
  }

  return (
    <main className="mx-auto min-h-dvh max-w-5xl px-4 py-8 sm:px-8">
      <SessionRefresh />
      <PortalPageHeader title="Member verification" description="Check each new member against the school's records, then confirm their membership.">
        <div className="flex flex-wrap gap-2">
          <Link href={ORGANIZER_HOME_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
            All organizer tools
          </Link>
          <SignOutButton className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "h-10 px-4")} />
        </div>
      </PortalPageHeader>

      <section className="mb-6 rounded-xl bg-card p-5 text-sm text-muted-foreground ring-1 ring-foreground/10">
        <p>
          Verifying a member unlocks dues, tests, hostel requests, library uploads and unlimited library downloads. Check their name,
          matric number, faculty, department and level against the school&apos;s records first. Once verified, they can no longer change
          their own name or gender.
        </p>
      </section>

      <MemberVerification initial={res.data} />
    </main>
  );
}
