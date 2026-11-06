import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { Calendar03Icon, Location01Icon, Tag01Icon, Ticket01Icon } from "@hugeicons/core-free-icons";
import { PageHero } from "@/components/site/page-hero";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { JsonLd, organization } from "@/components/site/json-ld";
import { eventCategories, eventPages, getEvent } from "@/lib/content/events";
import { formatEventWhen } from "@/lib/format";
import { siteUrl } from "@/lib/site";
import { EventRegistration } from "@/components/events/event-registration";
import { features } from "@/lib/features";

/** Shown while online registration isn't available for an event. */
const offlineRegistration = (
  <p className="mt-2 text-sm text-white/80">Register through your directorate or Faculty GC.</p>
);

export function generateStaticParams() {
  return eventPages.map((e) => ({ slug: e.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: PageProps<"/events/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const event = getEvent(slug);
  return event ? { title: event.title, description: event.summary, alternates: { canonical: `/events/${slug}` } } : {};
}

export default async function EventPage({ params }: PageProps<"/events/[slug]">) {
  const { slug } = await params;
  const event = getEvent(slug);
  if (!event) notFound();

  const eventJsonLd = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    description: event.summary,
    startDate: event.startsAt,
    endDate: event.endsAt,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: { "@type": "Place", name: event.venue, address: organization.address },
    organizer: organization,
    image: `${siteUrl}/events/${event.slug}/opengraph-image`,
    url: `${siteUrl}/events/${event.slug}`,
  };

  return (
    <>
      <JsonLd data={eventJsonLd} />
      <PageHero
        eyebrow={eventCategories[event.category]}
        title={event.title}
        description={event.summary}
        back={{ href: "/events", label: "All events" }}
      />

      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4 text-lg leading-relaxed text-muted-foreground">
          {(event.details ?? [event.summary]).map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>

        <aside className="space-y-5">
          <dl className="space-y-4 rounded-xl bg-card p-6 shadow-xs ring-1 ring-foreground/10">
            <Detail icon={Calendar03Icon} label="When" value={formatEventWhen(event.startsAt, event.endsAt)} />
            <Detail icon={Location01Icon} label="Where" value={event.venue} />
            <Detail icon={Tag01Icon} label="Category" value={eventCategories[event.category]} />
          </dl>

          {event.requiresRegistration && (
            <div className="relative isolate overflow-hidden rounded-xl bg-brand-deep p-6 text-white">
              <HeroBackdrop size="card" />
              <p className="flex items-center gap-2 font-heading text-lg font-semibold">
                <HugeiconsIcon icon={Ticket01Icon} size={20} className="text-brand-lime" />
                Registration required
              </p>
              {features.memberPortal ? (
                <EventRegistration slug={event.slug} fallback={offlineRegistration} />
              ) : (
                offlineRegistration
              )}
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

function Detail({ icon, label, value }: { icon: IconSvgElement; label: string; value: string }) {
  return (
    <div className="flex gap-3">
      <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-tint text-primary">
        <HugeiconsIcon icon={icon} size={18} />
      </span>
      <div>
        <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</dt>
        <dd className="mt-0.5 font-medium">{value}</dd>
      </div>
    </div>
  );
}
