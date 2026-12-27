import type { Metadata } from "next";
import Link from "next/link";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { AccessNeeded } from "@/components/portal/access-needed";
import { EventsAdmin } from "@/components/portal/events-admin";
import { PortalPageHeader } from "@/components/portal/page-header";
import { SessionRefresh } from "@/components/portal/session-refresh";
import { buttonVariants } from "@/components/ui/button";
import { organizerHomeFor, organizerToolsFor } from "@/lib/auth/organizer-tools";
import {
  EVENTS_ORGANIZER_ACCESS_PATH,
  EVENTS_ORGANIZER_CHECK_IN_PATH,
  EVENTS_ORGANIZER_PATH,
  ORGANIZER_HOME_PATH,
  redirectToLogin,
  requireMember,
} from "@/lib/auth/session";
import { backendGet } from "@/lib/backend";
import { events as siteContent } from "@/lib/content/events";
import { features } from "@/lib/features";
import type { AdminEvent, SiteEvent } from "@/lib/ticketing";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Events and tickets", robots: { index: false, follow: false } };

/**
 * The PRO's events: registration and tickets. Works while the member portal is off. The backend
 * decides who may use it (EVENT_ADMIN_ROLES in backend/src/routes/events.ts). Event pages stay in
 * lib/content/events.ts; an event's slug links its page to its registration here.
 */
export default async function EventsOrganizerPage() {
  const member = await requireMember(EVENTS_ORGANIZER_PATH);
  const res = await backendGet<{ events: AdminEvent[] }>("/api/admin/events");
  if (!res.ok) {
    if (res.status === 401) return redirectToLogin(EVENTS_ORGANIZER_PATH);
    if (res.status === 403) {
      return (
        <AccessNeeded title="Events access needed">
          This account can&apos;t manage events. The PRO and super administrators run event registration.
        </AccessNeeded>
      );
    }
    throw new Error("The member service is unavailable right now.");
  }
  // A ticket checker can read the list too, but this page is for the people who edit it.
  if (!organizerToolsFor(member.roles).some((tool) => tool.href === EVENTS_ORGANIZER_PATH)) {
    return (
      <AccessNeeded title="Events access needed">
        This account can check tickets in but not manage events. Go to{" "}
        <Link href={EVENTS_ORGANIZER_CHECK_IN_PATH} className="font-medium text-primary underline">
          ticket check-in
        </Link>
        .
      </AccessNeeded>
    );
  }
  const siteEvents: SiteEvent[] = siteContent.map((e) => ({
    slug: e.slug,
    title: e.title,
    startsAt: e.startsAt,
    venue: e.venue,
    requiresRegistration: e.requiresRegistration ?? false,
    externalUrl: e.externalUrl ?? null,
  }));
  const otherTools = organizerHomeFor(member.roles, features.memberPortal).length > 1;

  return (
    <main className="mx-auto min-h-dvh max-w-5xl px-4 py-8 sm:px-8">
      <SessionRefresh />
      <PortalPageHeader title="Events and tickets" description="Set up registration for an event, open or close it, and see who has a ticket.">
        <div className="flex flex-wrap gap-2">
          <Link href={EVENTS_ORGANIZER_CHECK_IN_PATH} className={cn(buttonVariants({ size: "lg" }), "h-10 px-4")}>
            Check tickets in
          </Link>
          {member.roles.includes("super_admin") && (
            <Link href={EVENTS_ORGANIZER_ACCESS_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
              Manage check-in access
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

      <section className="mb-6 space-y-2 rounded-xl bg-card p-5 text-sm text-muted-foreground ring-1 ring-foreground/10">
        <p>
          Each event&apos;s page on the site comes from the website&apos;s content. Use the same slug here, and its page shows a Register
          button while registration is open. Members get a QR ticket in their portal and by email.
        </p>
        {!features.memberPortal && (
          <p>
            <strong className="font-medium text-foreground">The member portal is off,</strong> so event pages don&apos;t show the Register
            button yet. You can still set events up and check tickets in.
          </p>
        )}
      </section>

      <EventsAdmin initial={res.data.events} siteEvents={siteEvents} />
    </main>
  );
}
