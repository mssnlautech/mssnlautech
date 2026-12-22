import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrganizerAccess } from "@/components/portal/organizer-access";
import { PortalPageHeader } from "@/components/portal/page-header";
import { SessionRefresh } from "@/components/portal/session-refresh";
import { buttonVariants } from "@/components/ui/button";
import { GOLDEN_INK_ORGANIZER_ACCESS_PATH, GOLDEN_INK_ORGANIZER_PATH, requireMember } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Golden Ink access management", robots: { index: false } };

export default async function GoldenInkEditorAccessPage() {
  const member = await requireMember(GOLDEN_INK_ORGANIZER_ACCESS_PATH);
  if (!member.roles.includes("super_admin")) notFound();

  return (
    <main className="mx-auto min-h-dvh max-w-5xl px-4 py-8 sm:px-8">
      <SessionRefresh />
      <PortalPageHeader
        title="Golden Ink editor access"
        description="Find an existing account and give or remove access to the Golden Ink submissions: every entry, the CSV export and each essay."
      >
        <Link href={GOLDEN_INK_ORGANIZER_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
          Back to submissions
        </Link>
      </PortalPageHeader>

      <section className="mb-6 rounded-xl bg-card p-5 text-sm text-muted-foreground ring-1 ring-foreground/10">
        <p>
          Only super administrators can manage access. The editor-in-chief first creates an account at the sign-up page and confirms
          their email; then find them here and choose “Grant access”. Next time they sign in, they land on the submissions.
        </p>
      </section>

      <OrganizerAccess role="golden_ink_editor" />
    </main>
  );
}
