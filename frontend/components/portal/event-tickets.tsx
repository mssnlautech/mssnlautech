"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon, Search01Icon } from "@hugeicons/core-free-icons";
import { Input } from "@/components/ui/input";
import { EVENTS_ORGANIZER_TICKETS_PATH } from "@/lib/auth/organizer-tools";
import { formatEventWhen } from "@/lib/format";
import { genderLabel, ticketMatches, type AdminEvent, type AdminTicket } from "@/lib/ticketing";
import { cn } from "@/lib/utils";

const STATUS = {
  valid: { label: "Not checked in", className: "bg-muted text-muted-foreground" },
  checked_in: { label: "Checked in", className: "bg-brand-green/15 text-brand-green" },
  cancelled: { label: "Cancelled", className: "bg-destructive/10 text-destructive" },
} as const;

/** Everyone holding a ticket for one event, with a search. Another event is a page change away. */
export function EventTickets({ events, slug, tickets }: { events: AdminEvent[]; slug: string; tickets: AdminTicket[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const shown = tickets.filter((t) => ticketMatches(t, query));
  const count = (status: AdminTicket["status"]) => tickets.filter((t) => t.status === status).length;

  return (
    <div className="space-y-5">
      <section aria-label="Choose and search" className="grid gap-3 rounded-xl bg-card p-4 shadow-xs ring-1 ring-foreground/10 sm:grid-cols-2 sm:p-5">
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Event
          <span className="relative">
            <select
              value={slug}
              onChange={(e) => router.push(`${EVENTS_ORGANIZER_TICKETS_PATH}?event=${encodeURIComponent(e.target.value)}`)}
              className="h-11 w-full appearance-none rounded-lg border border-input bg-card pr-9 pl-3 text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
            >
              {events.map((e) => (
                <option key={e.slug} value={e.slug}>
                  {e.title} ({formatEventWhen(e.startsAt)})
                </option>
              ))}
            </select>
            <HugeiconsIcon icon={ArrowDown01Icon} size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2" />
          </span>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Search
          <span className="relative">
            <HugeiconsIcon icon={Search01Icon} size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Name, matric number or ticket code"
              autoComplete="off"
              className="h-11 rounded-lg bg-card pl-10 text-base md:text-sm"
            />
          </span>
        </label>
      </section>

      <p className="text-sm text-muted-foreground">
        {tickets.length} {tickets.length === 1 ? "ticket" : "tickets"} · {count("checked_in")} checked in · {count("valid")} not yet · {count("cancelled")}{" "}
        cancelled
        {query.trim() && ` · ${shown.length} ${shown.length === 1 ? "match" : "matches"}`}
      </p>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed bg-card p-8 text-center text-muted-foreground">
          {tickets.length === 0 ? "Nobody has registered for this event yet." : "No ticket matches that search."}
        </p>
      ) : (
        <ul className="divide-y divide-foreground/10 rounded-xl bg-card ring-1 ring-foreground/10">
          {shown.map((t) => (
            <li key={t.code} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="truncate font-medium text-primary">{t.fullName}</p>
                <p className="text-sm text-muted-foreground">
                  {[t.matricNumber, genderLabel(t.gender)].filter(Boolean).join(" · ")} · <span className="font-mono text-xs">{t.code}</span>
                </p>
              </div>
              <p className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                {t.checkedInAt && <span>{formatEventWhen(t.checkedInAt)}</span>}
                <span className={cn("rounded-full px-3 py-1 font-semibold", STATUS[t.status].className)}>{STATUS[t.status].label}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
