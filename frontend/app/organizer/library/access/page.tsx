import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrganizerAccess } from "@/components/portal/organizer-access";
import { PortalPageHeader } from "@/components/portal/page-header";
import { SessionRefresh } from "@/components/portal/session-refresh";
import { buttonVariants } from "@/components/ui/button";
import { LIBRARY_ORGANIZER_ACCESS_PATH, LIBRARY_ORGANIZER_PATH, requireMember } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Library reviewer access", robots: { index: false } };

export default async function LibraryReviewerAccessPage() {
  const member = await requireMember(LIBRARY_ORGANIZER_ACCESS_PATH);
  if (!member.roles.includes("super_admin")) notFound();

  return (
    <main className="mx-auto min-h-dvh max-w-5xl px-4 py-8 sm:px-8">
      <SessionRefresh />
      <PortalPageHeader
        title="Library reviewer access"
        description="Find an existing account and give or remove access to review the materials members share to the library."
      >
        <Link href={LIBRARY_ORGANIZER_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
          Back to the review queue
        </Link>
      </PortalPageHeader>

      <section className="mb-6 rounded-xl bg-card p-5 text-sm text-muted-foreground ring-1 ring-foreground/10">
        <p>
          Only super administrators can manage access. The Director of Studies can already review. For anyone else in the Academic
          directorate: they create an account at the sign-up page and confirm their email; then find them here and choose “Grant
          access”.
        </p>
      </section>

      <OrganizerAccess role="library_reviewer" />
    </main>
  );
}
