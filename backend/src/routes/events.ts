import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { AuditAction, writeAudit } from "../auth/audit";
import { ticketEmail } from "../auth/emails";
import { requireRole } from "../auth/guards";
import { portalUrl } from "../auth/links";
import type { Background, Mailer } from "../auth/mailer";
import type { Database } from "../db";
import { events, members, tickets } from "../db/schema";
import { AppError, parseInput } from "../lib/errors";
import { formatWhen } from "../lib/format";

/** Who may publish event details and see attendee lists: the PRO, who runs Events on the dashboard. */
export const EVENT_ADMIN_ROLES = ["pro", "super_admin"] as const;

/** Who may check tickets in at the door: the PRO, and door volunteers who can't edit events. Add a role key here to widen it. */
export const CHECKIN_ROLES: readonly string[] = ["pro", "super_admin", "ticket_checker"];

/** Who may list the events: the door picks the event it is checking people into from this list. */
const EVENT_LIST_ROLES = [...new Set([...EVENT_ADMIN_ROLES, ...CHECKIN_ROLES])];

const slugParam = z.object({ slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Invalid event.").max(100) });
// Codes are stored upper-case; scanners and people type them however they like.
const codeParam = z.object({ code: z.string().trim().toUpperCase().regex(/^T-[0-9A-F]{16}$/, "Invalid ticket code.") });

const eventBody = z.object({
  title: z.string().trim().min(2).max(200),
  startsAt: z.iso.datetime({ offset: true }).transform((s) => new Date(s)),
  venue: z.string().trim().min(2).max(200),
  capacity: z.number().int().min(1).max(100_000).nullable().default(null),
});

const registrationBody = z.object({ open: z.boolean() });

/** Optional: the event the door is checking people into. */
const checkInBody = z.object({ eventSlug: slugParam.shape.slug.optional() });

const notFound = () => new AppError(404, "not_found", "Not found.");

/** Tickets that hold a seat. */
const LIVE = ["valid", "checked_in"] as const;

type Deps = { auditSecret: string; db: Database; mailer: Mailer; background: Background; appUrl: string };

export function eventRoutes({ auditSecret, db, mailer, background, appUrl }: Deps): FastifyPluginAsync {
  const ticketView = (t: { code: string; status: string; checkedInAt: Date | null }, e: { slug: string; title: string; startsAt: Date; venue: string }) => ({
    code: t.code,
    status: t.status,
    checkedInAt: t.checkedInAt?.toISOString() ?? null,
    eventSlug: e.slug,
    eventTitle: e.title,
    startsAt: e.startsAt.toISOString(),
    venue: e.venue,
  });

  return async (app) => {
    // Registration status for one event: seats left and the caller's ticket, if any.
    app.get("/api/events/:slug", async (request) => {
      const { slug } = parseInput(slugParam, request.params);
      const [event] = await db.select().from(events).where(eq(events.slug, slug));
      if (!event) throw notFound();
      const [[taken], [mine]] = await Promise.all([
        db
          .select({ n: sql<number>`count(*)::int` })
          .from(tickets)
          .where(and(eq(tickets.eventSlug, slug), inArray(tickets.status, [...LIVE]))),
        db
          .select({ code: tickets.code, status: tickets.status })
          .from(tickets)
          .where(and(eq(tickets.eventSlug, slug), eq(tickets.memberId, request.auth!.memberId))),
      ]);
      const live = mine && mine.status !== "cancelled";
      return {
        event: {
          slug: event.slug,
          title: event.title,
          startsAt: event.startsAt.toISOString(),
          venue: event.venue,
          capacity: event.capacity,
          seatsLeft: event.capacity === null ? null : Math.max(0, event.capacity - (taken?.n ?? 0)),
          registrationOpen: event.registrationOpen && event.startsAt > new Date(),
        },
        ticket: live ? { code: mine.code, status: mine.status } : null,
      };
    });

    // Register: issue (or return) the caller's ticket. The seat count is checked under a lock on
    // the event row, so two last-seat registrations cannot both succeed.
    app.post("/api/events/:slug/registration", async (request, reply) => {
      const me = request.auth!;
      const { slug } = parseInput(slugParam, request.params);

      const { ticket, event, created } = await db.transaction(async (tx) => {
        const [event] = await tx.select().from(events).where(eq(events.slug, slug)).for("update");
        if (!event) throw notFound();

        const [existing] = await tx.select().from(tickets).where(and(eq(tickets.eventSlug, slug), eq(tickets.memberId, me.memberId)));
        if (existing && existing.status !== "cancelled") return { ticket: existing, event, created: false };

        // Closed by the PRO, or because the event has started. A member who already holds a
        // ticket got it back above either way.
        if (!event.registrationOpen || event.startsAt <= new Date()) {
          throw new AppError(409, "registration_closed", "Registration for this event has closed.");
        }
        if (event.capacity !== null) {
          const [taken] = await tx
            .select({ n: sql<number>`count(*)::int` })
            .from(tickets)
            .where(and(eq(tickets.eventSlug, slug), inArray(tickets.status, [...LIVE])));
          if ((taken?.n ?? 0) >= event.capacity) throw new AppError(409, "event_full", "This event is fully booked.");
        }

        // A cancelled ticket is revived with the same code: one ticket per member per event.
        const [ticket] = existing
          ? await tx.update(tickets).set({ status: "valid" }).where(eq(tickets.id, existing.id)).returning()
          : await tx.insert(tickets).values({ memberId: me.memberId, eventSlug: slug }).returning();
        return { ticket: ticket!, event, created: true };
      });

      if (created) {
        background.run("ticket-email", () =>
          mailer.send(
            ticketEmail({
              to: me.email,
              name: me.profile.fullName,
              eventTitle: event.title,
              when: formatWhen(event.startsAt),
              venue: event.venue,
              code: ticket.code,
              url: portalUrl(appUrl, `tickets/${ticket.code}`),
            }),
          ),
        );
      }
      return reply.status(created ? 201 : 200).send({ ticket: ticketView(ticket, event) });
    });

    // Give the seat back. A ticket already used at the door stays as it is.
    app.delete("/api/events/:slug/registration", async (request) => {
      const { slug } = parseInput(slugParam, request.params);
      const [row] = await db
        .update(tickets)
        .set({ status: "cancelled" })
        .where(and(eq(tickets.eventSlug, slug), eq(tickets.memberId, request.auth!.memberId), eq(tickets.status, "valid")))
        .returning({ id: tickets.id });
      if (!row) throw notFound();
      return { status: "ok" };
    });

    // The caller's live tickets, soonest event first.
    app.get("/api/tickets", async (request) => {
      const rows = await db
        .select({ t: tickets, e: events })
        .from(tickets)
        .innerJoin(events, eq(events.slug, tickets.eventSlug))
        .where(and(eq(tickets.memberId, request.auth!.memberId), ne(tickets.status, "cancelled")))
        .orderBy(asc(events.startsAt));
      return { tickets: rows.map(({ t, e }) => ticketView(t, e)) };
    });

    // One of the caller's tickets. Someone else's code answers 404, the same as a code that doesn't exist.
    app.get("/api/tickets/:code", async (request) => {
      const { code } = parseInput(codeParam, request.params);
      const [row] = await db
        .select({ t: tickets, e: events })
        .from(tickets)
        .innerJoin(events, eq(events.slug, tickets.eventSlug))
        .where(and(eq(tickets.code, code), eq(tickets.memberId, request.auth!.memberId), ne(tickets.status, "cancelled")));
      if (!row) throw notFound();
      return { ticket: ticketView(row.t, row.e) };
    });

    // Every event with ticketing, newest first, with seats taken and how many came through the door.
    app.get("/api/admin/events", { preHandler: requireRole(...EVENT_LIST_ROLES) }, async () => {
      const rows = await db
        .select({
          slug: events.slug,
          title: events.title,
          startsAt: events.startsAt,
          venue: events.venue,
          capacity: events.capacity,
          registrationOpen: events.registrationOpen,
          updatedAt: events.updatedAt,
          ticketsIssued: sql<number>`count(${tickets.id}) filter (where ${tickets.status} in ('valid', 'checked_in'))::int`,
          checkedIn: sql<number>`count(${tickets.id}) filter (where ${tickets.status} = 'checked_in')::int`,
        })
        .from(events)
        .leftJoin(tickets, eq(tickets.eventSlug, events.slug))
        .groupBy(events.id)
        .orderBy(desc(events.startsAt));
      return { events: rows.map((e) => ({ ...e, startsAt: e.startsAt.toISOString(), updatedAt: e.updatedAt.toISOString() })) };
    });

    // Create or update an event's ticketing details. Page content stays in the frontend; the slug links the two.
    app.put("/api/admin/events/:slug", { preHandler: requireRole(...EVENT_ADMIN_ROLES) }, async (request) => {
      const { slug } = parseInput(slugParam, request.params);
      const input = parseInput(eventBody, request.body);
      const event = await db.transaction(async (tx) => {
        if (input.capacity !== null) {
          const [taken] = await tx
            .select({ n: sql<number>`count(*)::int` })
            .from(tickets)
            .where(and(eq(tickets.eventSlug, slug), inArray(tickets.status, [...LIVE])));
          if ((taken?.n ?? 0) > input.capacity) {
            throw new AppError(409, "capacity_below_tickets", `${taken!.n} tickets are already issued, so capacity can't be lower than that.`);
          }
        }
        const [row] = await tx
          .insert(events)
          .values({ slug, ...input })
          .onConflictDoUpdate({ target: events.slug, set: { ...input, updatedAt: new Date() } })
          .returning();
        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: request.auth!.memberId,
          action: AuditAction.eventSaved,
          targetType: "event",
          targetId: row!.id,
          detail: { slug },
        });
        return row!;
      });
      return { event: { slug: event.slug, title: event.title, startsAt: event.startsAt.toISOString(), venue: event.venue, capacity: event.capacity } };
    });

    // Open or close registration. Tickets already issued are kept; closing only stops new ones.
    app.patch("/api/admin/events/:slug/registration", { preHandler: requireRole(...EVENT_ADMIN_ROLES) }, async (request) => {
      const { slug } = parseInput(slugParam, request.params);
      const { open } = parseInput(registrationBody, request.body);
      return db.transaction(async (tx) => {
        const [row] = await tx.update(events).set({ registrationOpen: open, updatedAt: new Date() }).where(eq(events.slug, slug)).returning();
        if (!row) throw notFound();
        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: request.auth!.memberId,
          action: AuditAction.eventRegistrationChanged,
          targetType: "event",
          targetId: row.id,
          detail: { slug, open },
        });
        return { event: { slug: row.slug, registrationOpen: row.registrationOpen } };
      });
    });

    // Attendee list for the door and for planning.
    app.get("/api/admin/events/:slug/tickets", { preHandler: requireRole(...EVENT_ADMIN_ROLES) }, async (request) => {
      const { slug } = parseInput(slugParam, request.params);
      const [event] = await db.select({ id: events.id }).from(events).where(eq(events.slug, slug));
      if (!event) throw notFound();
      const rows = await db
        .select({
          code: tickets.code,
          status: tickets.status,
          checkedInAt: tickets.checkedInAt,
          fullName: members.fullName,
          matricNumber: members.matricNumber,
          gender: members.gender,
        })
        .from(tickets)
        .innerJoin(members, eq(members.id, tickets.memberId))
        .where(eq(tickets.eventSlug, slug))
        .orderBy(asc(members.fullName));
      return { tickets: rows.map((r) => ({ ...r, checkedInAt: r.checkedInAt?.toISOString() ?? null })) };
    });

    // Check a ticket in at the door. Answers who it belongs to so the steward can match the person.
    app.post("/api/admin/tickets/:code/check-in", { preHandler: requireRole(...CHECKIN_ROLES) }, async (request) => {
      const actor = request.auth!;
      const { code } = parseInput(codeParam, request.params);
      const { eventSlug } = parseInput(checkInBody, request.body ?? {});

      return db.transaction(async (tx) => {
        const [row] = await tx
          .select({ t: tickets, e: events, holder: { fullName: members.fullName, matricNumber: members.matricNumber, gender: members.gender } })
          .from(tickets)
          .innerJoin(events, eq(events.slug, tickets.eventSlug))
          .innerJoin(members, eq(members.id, tickets.memberId))
          .where(eq(tickets.code, code))
          .for("update", { of: tickets });
        if (!row) throw notFound();
        // The door says which event it is for, so a ticket for another event is turned away.
        if (eventSlug && row.e.slug !== eventSlug) {
          throw new AppError(409, "wrong_event", `This ticket is for ${row.e.title}.`, undefined, { eventSlug: row.e.slug, eventTitle: row.e.title });
        }
        if (row.t.status === "cancelled") throw new AppError(409, "ticket_cancelled", "This ticket was cancelled.");
        // When, and whose, so the steward can ask the person in front of them.
        if (row.t.status === "checked_in") {
          throw new AppError(409, "already_checked_in", `Already checked in at ${formatWhen(row.t.checkedInAt!)}.`, undefined, {
            checkedInAt: row.t.checkedInAt!.toISOString(),
            fullName: row.holder.fullName,
          });
        }
        const [updated] = await tx
          .update(tickets)
          .set({ status: "checked_in", checkedInAt: new Date(), checkedInBy: actor.memberId })
          .where(eq(tickets.id, row.t.id))
          .returning();
        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: actor.memberId,
          action: AuditAction.ticketCheckedIn,
          targetType: "ticket",
          targetId: row.t.id,
          detail: { event: row.e.slug },
        });
        return { ticket: ticketView(updated!, row.e), holder: row.holder };
      });
    });
  };
}
