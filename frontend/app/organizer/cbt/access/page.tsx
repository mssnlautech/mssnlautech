import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrganizerAccess } from "@/components/portal/organizer-access";
import { PortalPageHeader } from "@/components/portal/page-header";
import { SessionRefresh } from "@/components/portal/session-refresh";
import { buttonVariants } from "@/components/ui/button";
import { CBT_ORGANIZER_ACCESS_PATH, CBT_ORGANIZER_PATH, requireMember } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "CBT editor access", robots: { index: false } };

export default async function CbtEditorAccessPage() {
  const member = await requireMember(CBT_ORGANIZER_ACCESS_PATH);
  if (!member.roles.includes("super_admin")) notFound();

  return (
    <main className="mx-auto min-h-dvh max-w-5xl px-4 py-8 sm:px-8">
      <SessionRefresh />
      <PortalPageHeader
        title="CBT editor access"
        description="Find an existing account and give or remove access to set tutorial tests, write their questions and see the scores."
      >
        <Link href={CBT_ORGANIZER_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
          Back to the tests
        </Link>
      </PortalPageHeader>

      <section className="mb-6 rounded-xl bg-card p-5 text-sm text-muted-foreground ring-1 ring-foreground/10">
        <p>
          Only super administrators can manage access. The Director of Studies can already set tutorial tests, and the Madrasah
          Coordinator Madrasah tests. For anyone else in the Academic directorate: they create an account at the sign-up page and
          confirm their email; then find them here and choose “Grant access”. CBT editors work on tutorial tests only.
        </p>
      </section>

      <OrganizerAccess role="cbt_editor" />
    </main>
  );
}
