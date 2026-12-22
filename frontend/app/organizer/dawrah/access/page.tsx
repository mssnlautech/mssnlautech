import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrganizerAccess } from "@/components/portal/organizer-access";
import { SessionRefresh } from "@/components/portal/session-refresh";
import { PortalPageHeader } from "@/components/portal/page-header";
import { buttonVariants } from "@/components/ui/button";
import { DAWRAH_ORGANIZER_ACCESS_PATH, DAWRAH_ORGANIZER_PATH, requireMember } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Dawrah access management", robots: { index: false } };

export default async function DawrahOrganizerAccessPage() {
  const member = await requireMember(DAWRAH_ORGANIZER_ACCESS_PATH);
  if (!member.roles.includes("super_admin")) notFound();

  return (
    <main className="mx-auto min-h-dvh max-w-5xl px-4 py-8 sm:px-8">
      <SessionRefresh />
      <PortalPageHeader
        title="Dawrah organizer access"
        description="Find an existing member and give or remove access to the Dawrah attendance dashboard."
      >
        <Link href={DAWRAH_ORGANIZER_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
          Back to attendance
        </Link>
      </PortalPageHeader>

      <section className="mb-6 rounded-xl bg-card p-5 text-sm text-muted-foreground ring-1 ring-foreground/10">
        <p>
          Only super administrators can manage access. The person must already have an account and be able to sign in. If they cannot find
          their account, ask a branch administrator to help set it up; account creation is not available from this screen.
        </p>
      </section>

      <OrganizerAccess role="dawrah_organizer" />
    </main>
  );
}
