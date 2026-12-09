import type { Metadata } from "next";
import { EventCard, WeeklyProgrammeCard } from "@/components/site/event-card";
import { FilterChips } from "@/components/site/filter-chips";
import { DawrahCta } from "@/components/site/dawrah-cta";
import { GoldenInkCta } from "@/components/site/golden-ink-cta";
import { PageHero } from "@/components/site/page-hero";
import { eventCategories, eventTimeline, weeklyProgrammesIn, type EventCategory, type MssnEvent } from "@/lib/content/events";
import { dateTile } from "@/lib/format";

export const metadata: Metadata = {
  title: "Events",
  description: "Usrah, academic tutorials, lectures, sports, Jihad Week and Orientation Week at MSSN LAUTECH.",
  alternates: { canonical: "/events" },
};

function isCategory(value: unknown): value is EventCategory {
  return typeof value === "string" && value in eventCategories;
}

function groupByMonth(list: MssnEvent[]) {
  const groups = new Map<string, MssnEvent[]>();
  for (const e of list) {
    const key = dateTile(e.startsAt).monthYear;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  return [...groups];
}

export default async function EventsPage({ searchParams }: PageProps<"/events">) {
  const { category } = await searchParams;
  const active = isCategory(category) ? category : undefined;

  const { upcoming, past } = eventTimeline(active);
  const weekly = weeklyProgrammesIn(active);

  const options = [
    { href: "/events", label: "All" },
    ...(Object.keys(eventCategories) as EventCategory[]).map((key) => ({
      href: `/events?category=${key}`,
      label: eventCategories[key],
    })),
  ];

  return (
    <>
      <PageHero
        eyebrow="Events"
        title="Events calendar"
        description="Usrah, academic tutorials, lectures, sports, Jihad Week and Orientation Week, all in one place."
      />

      <div className="mx-auto max-w-6xl px-4 py-12">
        <DawrahCta className="mb-8" />
        <GoldenInkCta className="mb-10" />

        <FilterChips label="Event categories" options={options} activeHref={active ? `/events?category=${active}` : "/events"} />

        {weekly.length > 0 && (
          <section aria-labelledby="weekly-heading" className="mt-10">
            <h2 id="weekly-heading" className="font-heading text-2xl font-semibold text-primary">
              Weekly programmes
            </h2>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              {weekly.map((p) => (
                <WeeklyProgrammeCard key={p.slug} programme={p} />
              ))}
            </div>
          </section>
        )}

        {upcoming.length > 0 ? (
          groupByMonth(upcoming).map(([month, list]) => (
            <section key={month} aria-label={month} className="mt-10">
              <h2 className="font-heading text-2xl font-semibold text-primary">{month}</h2>
              <div className="mt-5 grid gap-4 md:grid-cols-2">
                {list.map((e) => (
                  <EventCard key={e.slug} event={e} />
                ))}
              </div>
            </section>
          ))
        ) : (
          <p className="mt-10 rounded-xl border border-dashed p-8 text-center text-muted-foreground">
            No upcoming events{active ? " in this category" : ""}. Check back soon.
          </p>
        )}

        {past.length > 0 && (
          <section aria-labelledby="past-heading" className="mt-16">
            <h2 id="past-heading" className="font-heading text-2xl font-semibold text-muted-foreground">
              Past events
            </h2>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              {past.map((e) => (
                <EventCard key={e.slug} event={e} past />
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
