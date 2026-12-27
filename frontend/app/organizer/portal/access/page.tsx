import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrganizerAccess } from "@/components/portal/organizer-access";
import { PortalPageHeader } from "@/components/portal/page-header";
import { SessionRefresh } from "@/components/portal/session-refresh";
import { buttonVariants } from "@/components/ui/button";
import { ORGANIZER_HOME_PATH, PORTAL_ORGANIZER_ACCESS_PATH, requireMember } from "@/lib/auth/session";
import { features } from "@/lib/features";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Portal tester access", robots: { index: false } };

/**
 * Who may use the member portal before it opens to everyone (lib/auth/portal-gate.ts). Granting
 * and removing roles is super admin only in backend/src/routes/admin.ts.
 */
export default async function PortalTesterAccessPage() {
  const member = await requireMember(PORTAL_ORGANIZER_ACCESS_PATH);
  if (!member.roles.includes("super_admin")) notFound();

  return (
    <main className="mx-auto min-h-dvh max-w-5xl px-4 py-8 sm:px-8">
      <SessionRefresh />
      <PortalPageHeader
        title="Portal tester access"
        description="Find an existing account and give or remove access to the member portal before it opens to everyone."
      >
        <Link href={ORGANIZER_HOME_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
          All organizer tools
        </Link>
      </PortalPageHeader>

      <section className="mb-6 rounded-xl bg-card p-5 text-sm text-muted-foreground ring-1 ring-foreground/10">
        {features.memberPortal ? (
          <p>The member portal is open to every member now, so this access changes nothing.</p>
        ) : (
          <p>
            Only super administrators can manage access, and can already open the portal. Testers create an account at the sign-up page
            and confirm their email; then find them here and choose “Grant access”. When they sign in, the portal opens for them. Everyone
            else still sees “Coming soon”.
          </p>
        )}
      </section>

      <OrganizerAccess role="portal_tester" />
    </main>
  );
}
