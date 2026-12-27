import type { Metadata } from "next";
import Link from "next/link";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { AccessNeeded } from "@/components/portal/access-needed";
import { PortalPageHeader } from "@/components/portal/page-header";
import { SessionRefresh } from "@/components/portal/session-refresh";
import { TicketCheckIn } from "@/components/portal/ticket-check-in";
import { buttonVariants } from "@/components/ui/button";
import { organizerHomeFor, organizerToolsFor } from "@/lib/auth/organizer-tools";
import { EVENTS_ORGANIZER_CHECK_IN_PATH, EVENTS_ORGANIZER_PATH, ORGANIZER_HOME_PATH, redirectToLogin, requireMember } from "@/lib/auth/session";
import { backendGet } from "@/lib/backend";
import { features } from "@/lib/features";
import { likelyDoorEvent, type AdminEvent } from "@/lib/ticketing";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Ticket check-in", robots: { index: false, follow: false } };

/**
 * The door, on a phone: scan or type each ticket. Works while the member portal is off. The
 * backend decides who may use it (CHECKIN_ROLES in backend/src/routes/events.ts); a super admin
 * gives door volunteers access at /organizer/events/access.
 */
export default async function TicketCheckInPage({ searchParams }: PageProps<"/organizer/events/check-in">) {
  const member = await requireMember(EVENTS_ORGANIZER_CHECK_IN_PATH);
  const res = await backendGet<{ events: AdminEvent[] }>("/api/admin/events");
  if (!res.ok) {
    if (res.status === 401) return redirectToLogin(EVENTS_ORGANIZER_CHECK_IN_PATH);
    if (res.status === 403) {
      return (
        <AccessNeeded title="Check-in access needed">
          This account can&apos;t check tickets in. Ask a super administrator to give your account Ticket Checker access.
        </AccessNeeded>
      );
    }
    throw new Error("The member service is unavailable right now.");
  }
  const { events } = res.data;
  const { event: asked } = await searchParams;
  const slug = events.find((e) => e.slug === asked)?.slug ?? likelyDoorEvent(events);
  const runsEvents = organizerToolsFor(member.roles).some((tool) => tool.href === EVENTS_ORGANIZER_PATH);
  const otherTools = organizerHomeFor(member.roles, features.memberPortal).length > 1;

  return (
    <main className="mx-auto min-h-dvh max-w-2xl px-4 py-6 sm:px-8 sm:py-8">
      <SessionRefresh />
      <PortalPageHeader title="Ticket check-in" description="Scan each ticket's QR code, or type the code under it.">
        <div className="flex flex-wrap gap-2">
          {runsEvents ? (
            <Link href={EVENTS_ORGANIZER_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
              Events
            </Link>
          ) : (
            otherTools && (
              <Link href={ORGANIZER_HOME_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
                All organizer tools
              </Link>
            )
          )}
          <SignOutButton className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "h-10 px-4")} />
        </div>
      </PortalPageHeader>

      {slug ? (
        <TicketCheckIn events={events} initialSlug={slug} />
      ) : (
        <p className="rounded-xl border border-dashed bg-card p-8 text-center text-muted-foreground">No events are set up for registration yet.</p>
      )}
    </main>
  );
}
