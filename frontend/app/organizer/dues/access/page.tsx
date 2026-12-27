import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrganizerAccess } from "@/components/portal/organizer-access";
import { PortalPageHeader } from "@/components/portal/page-header";
import { SessionRefresh } from "@/components/portal/session-refresh";
import { buttonVariants } from "@/components/ui/button";
import { DUES_ORGANIZER_ACCESS_PATH, DUES_ORGANIZER_PATH, requireMember } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Dues ledger access", robots: { index: false } };

export default async function DuesLedgerAccessPage() {
  const member = await requireMember(DUES_ORGANIZER_ACCESS_PATH);
  if (!member.roles.includes("super_admin")) notFound();

  return (
    <main className="mx-auto min-h-dvh max-w-5xl px-4 py-8 sm:px-8">
      <SessionRefresh />
      <PortalPageHeader
        title="Dues ledger access"
        description="Find an existing account and give or remove the Financial Secretary's access to the dues and payments ledger."
      >
        <Link href={DUES_ORGANIZER_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
          Back to the ledger
        </Link>
      </PortalPageHeader>

      <section className="mb-6 rounded-xl bg-card p-5 text-sm text-muted-foreground ring-1 ring-foreground/10">
        <p>
          Only super administrators can manage access. The Financial Secretary can see the ledger and export it, but can&apos;t set dues.
          They create an account at the sign-up page and confirm their email; then find them here and choose “Grant access”.
        </p>
      </section>

      <OrganizerAccess role="financial_secretary" />
    </main>
  );
}
