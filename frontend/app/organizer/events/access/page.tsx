import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrganizerAccess } from "@/components/portal/organizer-access";
import { PortalPageHeader } from "@/components/portal/page-header";
import { SessionRefresh } from "@/components/portal/session-refresh";
import { buttonVariants } from "@/components/ui/button";
import { EVENTS_ORGANIZER_ACCESS_PATH, EVENTS_ORGANIZER_PATH, requireMember } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Ticket check-in access", robots: { index: false } };

export default async function TicketCheckerAccessPage() {
  const member = await requireMember(EVENTS_ORGANIZER_ACCESS_PATH);
  if (!member.roles.includes("super_admin")) notFound();

  return (
    <main className="mx-auto min-h-dvh max-w-5xl px-4 py-8 sm:px-8">
      <SessionRefresh />
      <PortalPageHeader
        title="Ticket check-in access"
        description="Find an existing account and give or remove access to check tickets in at an event's door."
      >
        <Link href={EVENTS_ORGANIZER_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
          Back to events
        </Link>
      </PortalPageHeader>

      <section className="mb-6 rounded-xl bg-card p-5 text-sm text-muted-foreground ring-1 ring-foreground/10">
        <p>
          Only super administrators can manage access. The PRO can already check tickets in. Door volunteers with this access can scan
          tickets, but can&apos;t edit events or see the list of who registered. They create an account at the sign-up page and confirm
          their email; then find them here and choose “Grant access”.
        </p>
      </section>

      <OrganizerAccess role="ticket_checker" />
    </main>
  );
}
