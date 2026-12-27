import type { Metadata } from "next";
import Link from "next/link";
import { AccessNeeded } from "@/components/portal/access-needed";
import { EventTickets } from "@/components/portal/event-tickets";
import { PortalPageHeader } from "@/components/portal/page-header";
import { SessionRefresh } from "@/components/portal/session-refresh";
import { buttonVariants } from "@/components/ui/button";
import { organizerToolsFor } from "@/lib/auth/organizer-tools";
import { EVENTS_ORGANIZER_CHECK_IN_PATH, EVENTS_ORGANIZER_PATH, EVENTS_ORGANIZER_TICKETS_PATH, redirectToLogin, requireMember } from "@/lib/auth/session";
import { backendGet } from "@/lib/backend";
import { likelyDoorEvent, type AdminEvent, type AdminTicket } from "@/lib/ticketing";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Event tickets", robots: { index: false, follow: false } };

const noAccess = (
  <AccessNeeded title="Events access needed">
    This account can&apos;t see who has tickets. The PRO and super administrators can.
  </AccessNeeded>
);

/** Everyone registered for one event (?event=slug, or the one under way or coming up next). */
export default async function EventTicketsPage({ searchParams }: PageProps<"/organizer/events/tickets">) {
  const member = await requireMember(EVENTS_ORGANIZER_TICKETS_PATH);
  const list = await backendGet<{ events: AdminEvent[] }>("/api/admin/events");
  if (!list.ok) {
    if (list.status === 401) return redirectToLogin(EVENTS_ORGANIZER_TICKETS_PATH);
    if (list.status === 403) return noAccess;
    throw new Error("The member service is unavailable right now.");
  }
  // Ticket checkers can read the event list, but not the attendees.
  if (!organizerToolsFor(member.roles).some((tool) => tool.href === EVENTS_ORGANIZER_PATH)) return noAccess;

  const { events } = list.data;
  const { event: asked } = await searchParams;
  const slug = events.find((e) => e.slug === asked)?.slug ?? likelyDoorEvent(events);
  const res = slug ? await backendGet<{ tickets: AdminTicket[] }>(`/api/admin/events/${slug}/tickets`) : null;
  if (res && !res.ok) {
    if (res.status === 401) return redirectToLogin(EVENTS_ORGANIZER_TICKETS_PATH);
    if (res.status === 403) return noAccess;
    throw new Error("The member service is unavailable right now.");
  }

  return (
    <main className="mx-auto min-h-dvh max-w-5xl px-4 py-8 sm:px-8">
      <SessionRefresh />
      <PortalPageHeader title="Tickets" description="Everyone registered for an event. Search by name, matric number or ticket code.">
        <div className="flex flex-wrap gap-2">
          {slug && (
            <Link href={`${EVENTS_ORGANIZER_CHECK_IN_PATH}?event=${slug}`} className={cn(buttonVariants({ size: "lg" }), "h-10 px-4")}>
              Check tickets in
            </Link>
          )}
          <Link href={EVENTS_ORGANIZER_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
            Back to events
          </Link>
        </div>
      </PortalPageHeader>

      {slug && res ? (
        <EventTickets events={events} slug={slug} tickets={res.data.tickets} />
      ) : (
        <p className="rounded-xl border border-dashed bg-card p-8 text-center text-muted-foreground">No events are set up for registration yet.</p>
      )}
    </main>
  );
}
