"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api/client";
import { EVENTS_ORGANIZER_CHECK_IN_PATH, EVENTS_ORGANIZER_TICKETS_PATH } from "@/lib/auth/organizer-tools";
import { formatEventWhen } from "@/lib/format";
import { EVENT_SLUG, fromWatInput, registrationPage, registrationState, toWatInput, type AdminEvent, type SiteEvent } from "@/lib/ticketing";
import { cn } from "@/lib/utils";

type Saved = Pick<AdminEvent, "slug" | "title" | "startsAt" | "venue" | "capacity">;

const newestFirst = (list: AdminEvent[]) => [...list].sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));

/**
 * The PRO's events: registration for each event, opened and closed here, with seats taken and
 * people through the door. The backend checks the role on every call (EVENT_ADMIN_ROLES in
 * backend/src/routes/events.ts).
 */
export function EventsAdmin({ initial, siteEvents }: { initial: AdminEvent[]; siteEvents: SiteEvent[] }) {
  const [events, setEvents] = useState(initial);
  /** The event being edited, "" for a new one, or null when no form is open. */
  const [editing, setEditing] = useState<string | null>(null);
  const [notice, setNotice] = useState<string>();

  function saved(event: Saved) {
    setEvents((list) => {
      const existing = list.find((e) => e.slug === event.slug);
      const next = existing
        ? list.map((e) => (e.slug === event.slug ? { ...e, ...event } : e))
        : [...list, { ...event, registrationOpen: true, updatedAt: new Date().toISOString(), ticketsIssued: 0, checkedIn: 0 }];
      return newestFirst(next);
    });
    setEditing(null);
    setNotice(`${event.title} saved.`);
  }

  return (
    <div className="space-y-5">
      {notice && (
        <p role="status" className="rounded-lg bg-brand-tint p-4 text-sm text-primary">
          {notice}
        </p>
      )}

      {editing === "" ? (
        <EventForm siteEvents={siteEvents} taken={events.map((e) => e.slug)} onSaved={saved} onCancel={() => setEditing(null)} />
      ) : (
        <Button
          className="h-10 px-4"
          onClick={() => {
            setEditing("");
            setNotice(undefined);
          }}
        >
          New event
        </Button>
      )}

      {events.length === 0 ? (
        <p className="rounded-xl border border-dashed bg-card p-8 text-center text-muted-foreground">
          No events are set up for registration yet. Choose “New event” to add one.
        </p>
      ) : (
        <ul className="space-y-4">
          {events.map((event) =>
            editing === event.slug ? (
              <li key={event.slug}>
                <EventForm event={event} siteEvents={siteEvents} taken={[]} onSaved={saved} onCancel={() => setEditing(null)} />
              </li>
            ) : (
              <EventCard
                key={event.slug}
                event={event}
                siteEvents={siteEvents}
                onEdit={() => {
                  setEditing(event.slug);
                  setNotice(undefined);
                }}
                onChanged={(registrationOpen) => setEvents((list) => list.map((e) => (e.slug === event.slug ? { ...e, registrationOpen } : e)))}
              />
            ),
          )}
        </ul>
      )}
    </div>
  );
}

const STATE_LABEL = { open: "Registration open", closed: "Registration closed", started: "Event started" } as const;

function EventCard({
  event,
  siteEvents,
  onEdit,
  onChanged,
}: {
  event: AdminEvent;
  siteEvents: SiteEvent[];
  onEdit: () => void;
  onChanged: (open: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const state = registrationState(event);
  const page = registrationPage(event.slug, siteEvents);

  async function setRegistration(open: boolean) {
    setBusy(true);
    setError(undefined);
    const res = await apiRequest<{ event: { registrationOpen: boolean } }>(`/api/admin/events/${event.slug}/registration`, { method: "PATCH", body: { open } });
    setBusy(false);
    if (!res.ok) return setError(res.error.message);
    onChanged(res.data.event.registrationOpen);
  }

  return (
    <li className="rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:p-6">
      <p className="text-xs font-medium">
        <span
          className={cn(
            "rounded-full px-2.5 py-1",
            state === "open" ? "bg-brand-green/15 text-brand-green" : "bg-muted text-muted-foreground",
          )}
        >
          {STATE_LABEL[state]}
        </span>
      </p>
      <h2 className="mt-3 font-heading text-lg font-semibold text-primary">{event.title}</h2>
      <p className="text-sm text-muted-foreground">
        {formatEventWhen(event.startsAt)} · {event.venue}
      </p>
      <p className="mt-2 text-sm">
        <span className="font-medium">
          {event.ticketsIssued}
          {event.capacity === null ? "" : ` of ${event.capacity}`} {event.ticketsIssued === 1 && event.capacity === null ? "ticket" : "tickets"}
        </span>
        {event.capacity === null && <span className="text-muted-foreground"> (no limit)</span>}
        <span className="text-muted-foreground"> · {event.checkedIn} checked in</span>
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        <span className="font-mono">{event.slug}</span> ·{" "}
        {"href" in page ? (
          <Link href={page.href} className="font-medium text-primary hover:underline">
            Event page
          </Link>
        ) : (
          page.note
        )}
      </p>

      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {state !== "started" && (
          <Button variant={event.registrationOpen ? "outline" : "default"} className="h-9 px-3" disabled={busy} onClick={() => void setRegistration(!event.registrationOpen)}>
            {busy ? "Saving…" : event.registrationOpen ? "Close registration" : "Open registration"}
          </Button>
        )}
        <Button variant="outline" className="h-9 px-3" onClick={onEdit}>
          Edit
        </Button>
        <Link href={`${EVENTS_ORGANIZER_TICKETS_PATH}?event=${event.slug}`} className={cn(buttonVariants({ variant: "outline" }), "h-9 px-3")}>
          Tickets
        </Link>
        <Link href={`${EVENTS_ORGANIZER_CHECK_IN_PATH}?event=${event.slug}`} className={cn(buttonVariants({ variant: "outline" }), "h-9 px-3")}>
          Check in
        </Link>
      </div>
    </li>
  );
}

type Draft = { slug: string; title: string; startsAt: string; venue: string; capacity: string };
type DraftErrors = Partial<Record<keyof Draft, string>>;

function EventForm({
  event,
  siteEvents,
  taken,
  onSaved,
  onCancel,
}: {
  /** Missing for a new event. */
  event?: AdminEvent;
  siteEvents: SiteEvent[];
  /** Slugs already set up, which a new event can't reuse. */
  taken: string[];
  onSaved: (event: Saved) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<Draft>(
    event
      ? { slug: event.slug, title: event.title, startsAt: toWatInput(event.startsAt), venue: event.venue, capacity: event.capacity === null ? "" : String(event.capacity) }
      : { slug: "", title: "", startsAt: "", venue: "", capacity: "" },
  );
  const [errors, setErrors] = useState<DraftErrors>({});
  const [formError, setFormError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const unused = siteEvents.filter((e) => e.requiresRegistration && !taken.includes(e.slug));
  const page = EVENT_SLUG.test(draft.slug) ? registrationPage(draft.slug, siteEvents) : null;

  function change(field: keyof Draft, value: string) {
    setDraft((d) => {
      const next = { ...d, [field]: value };
      // Picking a page's slug fills in what the page already says, where nothing is typed yet.
      const site = field === "slug" ? siteEvents.find((e) => e.slug === value) : undefined;
      if (site) {
        next.title ||= site.title;
        next.startsAt ||= toWatInput(site.startsAt);
        next.venue ||= site.venue;
      }
      return next;
    });
    setErrors((e) => ({ ...e, [field]: undefined }));
  }

  function check(): DraftErrors {
    const capacity = Number(draft.capacity);
    return {
      slug: !EVENT_SLUG.test(draft.slug) || draft.slug.length > 100
        ? "Use lower-case letters, numbers and hyphens, like friday-lecture."
        : !event && taken.includes(draft.slug)
          ? "This event is already set up. Edit it instead."
          : undefined,
      title: draft.title.trim().length < 2 ? "Enter the event's title." : undefined,
      startsAt: fromWatInput(draft.startsAt) ? undefined : "Choose the date and time.",
      venue: draft.venue.trim().length < 2 ? "Enter the venue." : undefined,
      capacity:
        draft.capacity.trim() !== "" && (!Number.isInteger(capacity) || capacity < 1 || capacity > 100_000)
          ? "Enter a whole number from 1 to 100,000, or leave it blank for no limit."
          : undefined,
    };
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const found = check();
    setErrors(found);
    setFormError(undefined);
    if (Object.values(found).some(Boolean)) return;

    setBusy(true);
    const body = {
      title: draft.title.trim(),
      startsAt: fromWatInput(draft.startsAt),
      venue: draft.venue.trim(),
      capacity: draft.capacity.trim() === "" ? null : Number(draft.capacity),
    };
    const res = await apiRequest<{ event: Saved }>(`/api/admin/events/${draft.slug}`, { method: "PUT", body });
    setBusy(false);
    if (!res.ok) {
      const fields = res.error.fieldErrors;
      if (fields) setErrors({ title: fields.title?.[0], startsAt: fields.startsAt?.[0], venue: fields.venue?.[0], capacity: fields.capacity?.[0] });
      if (res.error.code === "capacity_below_tickets") setErrors({ capacity: res.error.message });
      else setFormError(res.error.message);
      return;
    }
    onSaved(res.data.event);
  }

  const field = (name: keyof Draft) => ({
    id: `${id}-${name}`,
    value: draft[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => change(name, e.target.value),
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${id}-${name}-error` : undefined,
    className: "h-10 bg-card",
  });
  const error = (name: keyof Draft) =>
    errors[name] && (
      <p id={`${id}-${name}-error`} className="text-sm text-destructive">
        {errors[name]}
      </p>
    );

  return (
    <form onSubmit={submit} noValidate className="space-y-4 rounded-xl bg-card p-5 shadow-xs ring-1 ring-primary/30 sm:p-6">
      <h2 className="font-heading text-lg font-semibold text-primary">{event ? `Edit ${event.title}` : "New event"}</h2>

      {event ? (
        <p className="text-sm text-muted-foreground">
          Slug <span className="font-mono text-foreground">{event.slug}</span>. It links this event to its page on the site, so it can&apos;t
          change.
        </p>
      ) : (
        <div className="space-y-1.5">
          <label htmlFor={`${id}-slug`} className="text-sm font-medium">
            Slug
          </label>
          <Input {...field("slug")} list={`${id}-pages`} autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="friday-lecture" className="h-10 bg-card font-mono" />
          <datalist id={`${id}-pages`}>
            {unused.map((e) => (
              <option key={e.slug} value={e.slug}>
                {e.title}
              </option>
            ))}
          </datalist>
          {error("slug")}
          <p className="text-sm text-muted-foreground">
            The last part of the event&apos;s page address, /events/<em>slug</em>. Members register on that page.
            {page && " "}
            {page && ("href" in page ? "That page is ready." : page.note)}
          </p>
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor={`${id}-title`} className="text-sm font-medium">
          Title
        </label>
        <Input {...field("title")} maxLength={200} />
        {error("title")}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor={`${id}-startsAt`} className="text-sm font-medium">
            Starts (Nigerian time)
          </label>
          <Input {...field("startsAt")} type="datetime-local" />
          {error("startsAt")}
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${id}-capacity`} className="text-sm font-medium">
            Seats
          </label>
          <Input {...field("capacity")} type="number" inputMode="numeric" min={1} max={100_000} step={1} placeholder="No limit" />
          {error("capacity")}
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor={`${id}-venue`} className="text-sm font-medium">
          Venue
        </label>
        <Input {...field("venue")} maxLength={200} />
        {error("venue")}
      </div>

      <p className="text-sm text-muted-foreground">Registration closes by itself when the event starts.</p>

      {formError && (
        <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          {formError}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="h-10 px-4" disabled={busy}>
          {busy ? "Saving…" : event ? "Save changes" : "Save and open registration"}
        </Button>
        <Button type="button" variant="outline" className="h-10 px-4" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
