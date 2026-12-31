import { and, asc, count, desc, eq, inArray, ne, type SQL } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { AuditAction, writeAudit } from "../auth/audit";
import { requireRole, requireVerifiedMember } from "../auth/guards";
import type { Database } from "../db";
import { counselingMessages, counselingThreads, counselors, members } from "../db/schema";
import {
  MAX_OPEN_THREADS,
  counselorCreateSchema,
  counselorUpdateSchema,
  memberKey,
  messageSchema,
  staffReplySchema,
  threadCreateSchema,
  threadUpdateSchema,
} from "../domain/counseling";
import { AppError, parseInput } from "../lib/errors";

// Counseling (admin brief §7.3). Read domain/counseling.ts first: threads carry a keyed hash of
// the member, never their id, and nothing a member does here is audited, so no record links a
// thread to a person. Staff actions are audited by thread id only, never content.

/** Who works the counseling inbox. */
export const COUNSELING_ROLES = ["welfare", "super_admin"] as const;

type Thread = typeof counselingThreads.$inferSelect;
type Message = typeof counselingMessages.$inferSelect & { staffName?: string | null };

const referenceParam = z.object({ reference: z.string().trim().toUpperCase().regex(/^CNS-[0-9A-F]{10}$/, "Invalid reference.") });
const idParam = z.object({ id: z.uuid("Invalid id.") });

const inboxQuery = z.object({
  status: z.enum(["open", "responded", "closed", "all"]).default("open"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

const notFound = () => new AppError(404, "not_found", "Not found.");

const threadSummary = (t: Thread) => ({
  reference: t.reference,
  topic: t.topic,
  counselorPreference: t.counselorPreference,
  status: t.status,
  openedAt: t.createdAt.toISOString(),
  updatedAt: t.updatedAt.toISOString(),
});

/** The member's view: Welfare's replies are from "the Directorate", never a named person. */
const toMemberView = (t: Thread, messages: Message[]) => ({
  ...threadSummary(t),
  messages: messages.map((m) => ({ from: m.author, text: m.body, at: m.createdAt.toISOString() })),
});

/** Welfare's view: no member at all, by design. Replies say which colleague posted them. */
const toStaffView = (t: Thread, messages?: Message[]) => ({
  ...threadSummary(t),
  counselorId: t.counselorId,
  ...(messages
    ? { messages: messages.map((m) => ({ from: m.author, text: m.body, at: m.createdAt.toISOString(), ...(m.author === "welfare" ? { by: m.staffName ?? null } : {}) })) }
    : {}),
});

const toCounselor = (c: typeof counselors.$inferSelect) => ({ id: c.id, name: c.name, focus: c.focus, available: c.available });

type Deps = { auditSecret: string; db: Database };

export function counselingRoutes({ auditSecret, db }: Deps): FastifyPluginAsync {
  const keyFor = (memberId: string) => memberKey(auditSecret, memberId);

  const messagesOf = (threadIds: string[]) =>
    threadIds.length === 0
      ? Promise.resolve([] as Message[])
      : db
          .select({ message: counselingMessages, staffName: members.fullName })
          .from(counselingMessages)
          .leftJoin(members, eq(members.id, counselingMessages.staffMemberId))
          .where(inArray(counselingMessages.threadId, threadIds))
          .orderBy(asc(counselingMessages.createdAt), asc(counselingMessages.id))
          .then((rows) => rows.map((r) => ({ ...r.message, staffName: r.staffName })));

  /** A member's own thread, or 404: someone else's thread is indistinguishable from none. */
  async function ownThread(reference: string, memberId: string) {
    const [t] = await db
      .select()
      .from(counselingThreads)
      .where(and(eq(counselingThreads.reference, reference), eq(counselingThreads.memberKey, keyFor(memberId))));
    if (!t) throw notFound();
    return t;
  }

  async function threadByReference(reference: string) {
    const [t] = await db.select().from(counselingThreads).where(eq(counselingThreads.reference, reference));
    if (!t) throw notFound();
    return t;
  }

  return async (app) => {
    // ---- Member -----------------------------------------------------------------------------

    // The member's threads, most recently active first, with their messages.
    app.get("/api/counseling/threads", async (request) => {
      const threads = await db
        .select()
        .from(counselingThreads)
        .where(eq(counselingThreads.memberKey, keyFor(request.auth!.memberId)))
        .orderBy(desc(counselingThreads.updatedAt))
        .limit(20);
      const messages = await messagesOf(threads.map((t) => t.id));
      return { threads: threads.map((t) => toMemberView(t, messages.filter((m) => m.threadId === t.id))) };
    });

    app.get("/api/counseling/threads/:reference", async (request) => {
      const { reference } = parseInput(referenceParam, request.params);
      const t = await ownThread(reference, request.auth!.memberId);
      return { thread: toMemberView(t, await messagesOf([t.id])) };
    });

    // Start a thread. Verified members only, and a few open at a time.
    app.post("/api/counseling/threads", { preHandler: requireVerifiedMember }, async (request, reply) => {
      const input = parseInput(threadCreateSchema, request.body);
      const key = keyFor(request.auth!.memberId);
      const created = await db.transaction(async (tx) => {
        const [open] = await tx
          .select({ n: count() })
          .from(counselingThreads)
          .where(and(eq(counselingThreads.memberKey, key), ne(counselingThreads.status, "closed")));
        if ((open?.n ?? 0) >= MAX_OPEN_THREADS) {
          throw new AppError(409, "too_many_open_threads", "You already have several conversations open. Carry on in one of those.");
        }
        const [t] = await tx
          .insert(counselingThreads)
          .values({ memberKey: key, topic: input.topic, counselorPreference: input.counselorPreference })
          .returning();
        await tx.insert(counselingMessages).values({ threadId: t!.id, author: "member", body: input.message });
        return t!;
      });
      return reply.status(201).send({ thread: toMemberView(created, await messagesOf([created.id])) });
    });

    // The member writes back. A closed thread opens again.
    app.post("/api/counseling/threads/:reference/messages", { preHandler: requireVerifiedMember }, async (request, reply) => {
      const { reference } = parseInput(referenceParam, request.params);
      const { text } = parseInput(messageSchema, request.body);
      const t = await ownThread(reference, request.auth!.memberId);
      const updated = await db.transaction(async (tx) => {
        await tx.insert(counselingMessages).values({ threadId: t.id, author: "member", body: text });
        const [row] = await tx.update(counselingThreads).set({ status: "open", updatedAt: new Date() }).where(eq(counselingThreads.id, t.id)).returning();
        return row!;
      });
      return reply.status(201).send({ thread: toMemberView(updated, await messagesOf([t.id])) });
    });

    // ---- Welfare ----------------------------------------------------------------------------

    const staff = { preHandler: requireRole(...COUNSELING_ROLES) };

    // The inbox: open threads longest-waiting first, others most recent first. No messages here.
    app.get("/api/admin/counseling/threads", staff, async (request) => {
      const q = parseInput(inboxQuery, request.query);
      const where: SQL | undefined = q.status === "all" ? undefined : eq(counselingThreads.status, q.status);
      const [rows, tally] = await Promise.all([
        db
          .select()
          .from(counselingThreads)
          .where(where)
          .orderBy(q.status === "open" ? asc(counselingThreads.updatedAt) : desc(counselingThreads.updatedAt))
          .limit(q.limit)
          .offset(q.offset),
        db.select({ status: counselingThreads.status, n: count() }).from(counselingThreads).groupBy(counselingThreads.status),
      ]);
      const counts = { open: 0, responded: 0, closed: 0 };
      for (const t of tally) counts[t.status] = t.n;
      return { threads: rows.map((t) => toStaffView(t)), counts };
    });

    app.get("/api/admin/counseling/threads/:reference", staff, async (request) => {
      const { reference } = parseInput(referenceParam, request.params);
      const t = await threadByReference(reference);
      return { thread: toStaffView(t, await messagesOf([t.id])) };
    });

    // Reply as the Directorate. Reopens a closed thread.
    app.post("/api/admin/counseling/threads/:reference/messages", staff, async (request, reply) => {
      const actor = request.auth!;
      const { reference } = parseInput(referenceParam, request.params);
      const { text } = parseInput(staffReplySchema, request.body);
      const t = await threadByReference(reference);
      const updated = await db.transaction(async (tx) => {
        await tx.insert(counselingMessages).values({ threadId: t.id, author: "welfare", body: text, staffMemberId: actor.memberId });
        const [row] = await tx.update(counselingThreads).set({ status: "responded", updatedAt: new Date() }).where(eq(counselingThreads.id, t.id)).returning();
        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: actor.memberId,
          action: AuditAction.counselingThreadReplied,
          targetType: "counseling_thread",
          targetId: t.id,
        });
        return row!;
      });
      return reply.status(201).send({ thread: toStaffView(updated, await messagesOf([t.id])) });
    });

    // Route to a counselor, or close / reopen.
    app.patch("/api/admin/counseling/threads/:reference", staff, async (request) => {
      const actor = request.auth!;
      const { reference } = parseInput(referenceParam, request.params);
      const update = parseInput(threadUpdateSchema, request.body);

      const updated = await db.transaction(async (tx) => {
        const [t] = await tx.select().from(counselingThreads).where(eq(counselingThreads.reference, reference)).for("update");
        if (!t) throw notFound();

        if ("counselorId" in update) {
          const [c] = await tx.select().from(counselors).where(eq(counselors.id, update.counselorId));
          if (!c) throw new AppError(400, "unknown_counselor", "Choose a counselor from the list.");
          if (!c.available && t.counselorId !== c.id) throw new AppError(409, "counselor_unavailable", `${c.name} isn't taking new threads right now.`);
          const [row] = await tx.update(counselingThreads).set({ counselorId: c.id, updatedAt: new Date() }).where(eq(counselingThreads.id, t.id)).returning();
          await writeAudit(tx, auditSecret, request.clientIp, {
            actorMemberId: actor.memberId,
            action: AuditAction.counselingThreadRouted,
            targetType: "counseling_thread",
            targetId: t.id,
            detail: { counselorId: c.id },
          });
          return row!;
        }

        // Reopening goes back to "responded" if Welfare had the last word, otherwise "open".
        let status: Thread["status"] = "closed";
        if (update.status === "open") {
          const [last] = await tx
            .select({ author: counselingMessages.author })
            .from(counselingMessages)
            .where(eq(counselingMessages.threadId, t.id))
            .orderBy(desc(counselingMessages.createdAt), desc(counselingMessages.id))
            .limit(1);
          status = last?.author === "welfare" ? "responded" : "open";
        }
        if (status === t.status) return t;
        const [row] = await tx.update(counselingThreads).set({ status }).where(eq(counselingThreads.id, t.id)).returning();
        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: actor.memberId,
          action: AuditAction.counselingThreadStatusChanged,
          targetType: "counseling_thread",
          targetId: t.id,
          detail: { from: t.status, to: status },
        });
        return row!;
      });
      return { thread: toStaffView(updated, await messagesOf([updated.id])) };
    });

    // Counselors. They don't sign in; Welfare keeps this list and relays their guidance.
    app.get("/api/admin/counselors", staff, async () => {
      const rows = await db.select().from(counselors).orderBy(desc(counselors.available), asc(counselors.name));
      return { counselors: rows.map(toCounselor) };
    });

    app.post("/api/admin/counselors", staff, async (request, reply) => {
      const actor = request.auth!;
      const input = parseInput(counselorCreateSchema, request.body);
      const created = await db.transaction(async (tx) => {
        const [c] = await tx.insert(counselors).values(input).returning();
        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: actor.memberId,
          action: AuditAction.counselorSaved,
          targetType: "counselor",
          targetId: c!.id,
          detail: { available: c!.available },
        });
        return c!;
      });
      return reply.status(201).send({ counselor: toCounselor(created) });
    });

    app.patch("/api/admin/counselors/:id", staff, async (request) => {
      const actor = request.auth!;
      const { id } = parseInput(idParam, request.params);
      const input = parseInput(counselorUpdateSchema, request.body);
      const updated = await db.transaction(async (tx) => {
        const [c] = await tx.update(counselors).set(input).where(eq(counselors.id, id)).returning();
        if (!c) throw notFound();
        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: actor.memberId,
          action: AuditAction.counselorSaved,
          targetType: "counselor",
          targetId: c.id,
          detail: { available: c.available },
        });
        return c;
      });
      return { counselor: toCounselor(updated) };
    });
  };
}
