import type { Metadata } from "next";
import Link from "next/link";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { DuesOrganizer } from "@/components/portal/dues-organizer";
import { PortalPageHeader } from "@/components/portal/page-header";
import { SessionRefresh } from "@/components/portal/session-refresh";
import { buttonVariants } from "@/components/ui/button";
import { organizerHomeFor } from "@/lib/auth/organizer-tools";
import { DUES_ORGANIZER_ACCESS_PATH, DUES_ORGANIZER_PATH, ORGANIZER_HOME_PATH, redirectToLogin, requireMember } from "@/lib/auth/session";
import { backendGet } from "@/lib/backend";
import { defaultPaymentFilters, paymentsPath, type DuesLedger, type PaymentsPage } from "@/lib/dues";
import { features } from "@/lib/features";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Dues and payments", robots: { index: false, follow: false } };

/**
 * The treasury's page: who has paid each session's dues, and the payments ledger. Works while the
 * member portal is off. The backend decides who may use it (LEDGER_ROLES in
 * backend/src/routes/payments.ts, read-only for the Financial Secretary); only a super admin can
 * set a session's dues, and gives the Financial Secretary access at /organizer/dues/access.
 */
export default async function DuesOrganizerPage() {
  const member = await requireMember(DUES_ORGANIZER_PATH);
  const [dues, payments] = await Promise.all([
    backendGet<DuesLedger>("/api/admin/dues"),
    backendGet<PaymentsPage>(paymentsPath(defaultPaymentFilters, 0, 50)),
  ]);
  if (!dues.ok || !payments.ok) {
    const status = !dues.ok ? dues.status : !payments.ok ? payments.status : 0;
    if (status === 401) return redirectToLogin(DUES_ORGANIZER_PATH);
    if (status === 403) {
      return (
        <main className="mx-auto min-h-dvh max-w-3xl px-4 py-12 sm:px-8">
          <div className="rounded-2xl bg-card p-8 shadow-sm ring-1 ring-foreground/10">
            <h1 className="font-heading text-2xl font-semibold text-primary">Ledger access needed</h1>
            <p className="mt-3 text-muted-foreground">
              This account can&apos;t see the dues and payments ledger. Ask a super administrator to give your account Financial Secretary
              access.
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
  const superAdmin = member.roles.includes("super_admin");
  const otherTools = organizerHomeFor(member.roles, features.memberPortal).length > 1;

  return (
    <main className="mx-auto min-h-dvh w-full max-w-7xl px-4 py-8 sm:px-8">
      <SessionRefresh />
      <PortalPageHeader
        title="Dues and payments"
        description={
          superAdmin
            ? "Set each session's dues, see who has paid, and every payment made on the website."
            : "See who has paid each session's dues, and every payment made on the website. This page is read-only."
        }
      >
        <div className="flex flex-wrap gap-2">
          {superAdmin && (
            <Link href={DUES_ORGANIZER_ACCESS_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
              Manage ledger access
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

      <DuesOrganizer initialDues={dues.data} initialPayments={payments.data} canSetDues={superAdmin} />
    </main>
  );
}
