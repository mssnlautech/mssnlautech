import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowUpRight01Icon, Location01Icon, RepeatIcon, Ticket01Icon } from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { eventCategories, type MssnEvent, type WeeklyProgramme } from "@/lib/content/events";
import { dateTile, formatEventWhen } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Event row with a date tile. Same card surface as ContentCard, laid out for dates. */
export function EventCard({ event, past = false }: { event: MssnEvent; past?: boolean }) {
  const tile = dateTile(event.startsAt);

  return (
    <Card className={cn("relative flex-row items-start gap-4 p-5 shadow-xs transition hover:shadow-md hover:ring-primary/30", past && "opacity-75")}>
      <div
        className={cn(
          "grid size-16 shrink-0 place-content-center rounded-lg text-center",
          past ? "bg-muted text-muted-foreground" : "bg-brand-deep text-white",
        )}
      >
        <span className="font-heading text-2xl font-semibold leading-none">{tile.day}</span>
        <span className={cn("text-xs font-medium uppercase", !past && "text-brand-lime")}>{tile.month}</span>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{eventCategories[event.category]}</Badge>
          {event.requiresRegistration && !past && (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <HugeiconsIcon icon={Ticket01Icon} size={14} />
              {event.externalUrl ? "Tickets on the event site" : "Registration required"}
            </span>
          )}
        </div>
        <h3 className="mt-2 font-heading text-lg font-semibold leading-snug text-primary">
          {event.externalUrl ? (
            <a
              href={event.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 after:absolute after:inset-0 hover:underline"
            >
              {event.title}
              <HugeiconsIcon icon={ArrowUpRight01Icon} size={16} className="shrink-0" />
              <span className="sr-only">(opens the event&apos;s website in a new tab)</span>
            </a>
          ) : (
            <Link href={`/events/${event.slug}`} className="after:absolute after:inset-0 hover:underline">
              {event.title}
            </Link>
          )}
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">{formatEventWhen(event.startsAt, event.endsAt)}</p>
        <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
          <HugeiconsIcon icon={Location01Icon} size={14} className="shrink-0" />
          {event.venue}
        </p>
      </div>
    </Card>
  );
}

/** Card for a recurring programme: a "weekly" tile in place of a date. */
export function WeeklyProgrammeCard({ programme }: { programme: WeeklyProgramme }) {
  return (
    <Card className="flex-row items-start gap-4 p-5 shadow-xs">
      <div className="grid size-16 shrink-0 place-content-center justify-items-center rounded-lg bg-brand-deep text-center text-white">
        <HugeiconsIcon icon={RepeatIcon} size={22} className="text-brand-lime" />
        <span className="mt-1 text-xs font-medium uppercase">{programme.day ? programme.day.slice(0, 3) : "Weekly"}</span>
      </div>

      <div className="min-w-0 flex-1">
        <Badge variant="secondary">{programme.category ? eventCategories[programme.category] : "Weekly"}</Badge>
        <h3 className="mt-2 font-heading text-lg font-semibold leading-snug text-primary">{programme.title}</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {programme.day ? `Every ${programme.day}` : "Weekly"} · {programme.time}
        </p>
        {programme.venue && (
          <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
            <HugeiconsIcon icon={Location01Icon} size={14} className="shrink-0" />
            {programme.venue}
          </p>
        )}
      </div>
    </Card>
  );
}
