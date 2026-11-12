import { and, asc, desc, eq, gte, lt, sql, type SQL } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { AuditAction, writeAudit } from "../auth/audit";
import { paymentReceiptEmail } from "../auth/emails";
import { requireRole, requireVerifiedMember } from "../auth/guards";
import { portalUrl } from "../auth/links";
import { PAYSTACK_WEBHOOK_PATH } from "../auth/proxy";
import type { Background, Mailer } from "../auth/mailer";
import type { Database } from "../db";
import { dues, duesSessions, members, paymentEvents, payments, user } from "../db/schema";
import { AppError, parseInput } from "../lib/errors";
import { formatDay, formatKobo } from "../lib/format";
import { PaymentProviderError, paystackSignatureValid, toOutcome, transactionData, type PaystackClient } from "../payments/paystack";
import { applyOutcome, newPaymentReference } from "../payments/settle";

/** Who sets the dues amount for a session (System config on the dashboard). */
export const PAYMENT_ADMIN_ROLES = ["super_admin"] as const;

/** Who may read the payments ledger. The Financial Secretary's access is read-only. */
export const LEDGER_ROLES = ["financial_secretary", "super_admin"] as const;

export const SADAQAH_MIN_NAIRA = 100;
export const SADAQAH_MAX_NAIRA = 1_000_000;

type Payment = typeof payments.$inferSelect;

const sessionString = z.string().regex(/^(\d{4})\/(\d{4})$/, "Use the form 2026/2027.").refine((s) => {
  const [a, b] = s.split("/").map(Number);
  return b === a! + 1;
}, "The second year must follow the first.");

const duesSessionBody = z.object({ session: sessionString, amountNaira: z.number().int().min(1).max(1_000_000) });
const sadaqahBody = z.object({ amountNaira: z.number().int().min(SADAQAH_MIN_NAIRA).max(SADAQAH_MAX_NAIRA) });
const referenceParam = z.object({ reference: z.string().regex(/^MSSN-[0-9A-F]{20}$/, "Invalid reference.") });
/** Midnight at the start of a day in Lagos (WAT, UTC+1 all year). */
const lagosDayStart = (day: string) => new Date(`${day}T00:00:00+01:00`);

const duesLedgerQuery = z.object({ session: sessionString.optional() });

const ledgerQuery = z.object({
  status: z.enum(["pending", "succeeded", "failed", "abandoned", "refunded"]).optional(),
  kind: z.enum(["dues", "sadaqah", "donation"]).optional(),
  /** Days in Lagos time (YYYY-MM-DD), inclusive, on when the payment was started. */
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

/** What the webhook keeps: enough to trace a payment, without the payer's card or customer details. */
const webhookEvent = z.object({ event: z.string().max(60), data: transactionData.extend({ id: z.union([z.number(), z.string()]) }) });

const unavailable = () => new AppError(503, "payments_unavailable", "Online payment isn't available yet. Please try again later.");

/** The member-facing view of a payment. Matches Payment in frontend/lib/portal/data.ts, with kobo and status added. */
const toPaymentView = (p: Payment) => ({
  reference: p.providerReference,
  receiptReference: p.receiptReference,
  kind: p.kind,
  description: p.description,
  amountKobo: p.amountKobo,
  status: p.status,
  paidAt: p.paidAt?.toISOString() ?? null,
  createdAt: p.createdAt.toISOString(),
});

type Deps = {
  auditSecret: string;
  db: Database;
  mailer: Mailer;
  background: Background;
  appUrl: string;
  /** null when PAYSTACK_SECRET_KEY is not set: payment routes then answer 503 and nothing else changes. */
  paystack: PaystackClient | null;
};

/** Emails the payer their receipt, once, after the payment is recorded. */
function sendReceipt({ db, mailer, background, appUrl }: Pick<Deps, "db" | "mailer" | "background" | "appUrl">, payment: Payment) {
  if (!payment.memberId || !payment.receiptReference || !payment.paidAt) return;
  const { memberId, receiptReference, paidAt } = payment;
  background.run("payment-receipt-email", async () => {
    const [payer] = await db
      .select({ email: user.email, name: members.fullName })
      .from(members)
      .innerJoin(user, eq(user.id, members.userId))
      .where(eq(members.id, memberId));
    if (!payer) return;
    await mailer.send(
      paymentReceiptEmail({
        to: payer.email,
        name: payer.name,
        description: payment.description,
        amount: formatKobo(payment.amountKobo),
        receipt: receiptReference,
        paidOn: formatDay(paidAt),
        url: portalUrl(appUrl, "dues"),
      }),
    );
  });
}

/**
 * Paystack's webhook. Public (Paystack can't carry our proxy secret or a browser Origin), so the
 * signature is the only thing that makes a request believable. It reads the raw body, because the
 * signature covers the exact bytes Paystack sent.
 */
export function paystackWebhookRoutes(deps: Deps & { secretKey: string | undefined }): FastifyPluginAsync {
  const { db, auditSecret, secretKey } = deps;

  return async (app) => {
    app.addContentTypeParser("application/json", { parseAs: "string" }, (_request, body, done) => done(null, body));

    app.post(PAYSTACK_WEBHOOK_PATH, { config: { skipOriginCheck: true } }, async (request, reply) => {
      if (!secretKey) throw unavailable();
      const raw = typeof request.body === "string" ? request.body : "";
      if (!paystackSignatureValid(secretKey, raw, request.headers["x-paystack-signature"])) {
        throw new AppError(401, "invalid_signature", "Invalid signature.");
      }

      let parsed: z.output<typeof webhookEvent> | null = null;
      try {
        const result = webhookEvent.safeParse(JSON.parse(raw));
        if (result.success) parsed = result.data;
      } catch {
        // fall through
      }
      // A signed event we don't understand (another event type, a shape change) is acknowledged
      // so Paystack stops retrying it, and logged so someone can look.
      if (!parsed) {
        request.log.warn("paystack webhook with an unexpected shape acknowledged");
        return reply.send({ status: "ok" });
      }

      const { event, data } = parsed;
      const [payment] = await db
        .select({ id: payments.id })
        .from(payments)
        .where(and(eq(payments.provider, "paystack"), eq(payments.providerReference, data.reference)));

      // Paystack retries until it gets a 2xx; the unique (provider, event_id) makes a replay a no-op.
      const [stored] = await db
        .insert(paymentEvents)
        .values({
          provider: "paystack",
          eventId: `${event}:${data.id}`,
          eventType: event,
          paymentId: payment?.id ?? null,
          payload: { event, data: { id: data.id, reference: data.reference, status: data.status, amount: data.amount, currency: data.currency, paid_at: data.paid_at ?? null } },
        })
        .onConflictDoNothing()
        .returning({ id: paymentEvents.id });
      if (!stored) return reply.send({ status: "ok" });

      if (event === "charge.success" && payment) {
        const result = await applyOutcome(db, auditSecret, data.reference, toOutcome(data));
        if (result.newlyPaid && result.payment) sendReceipt(deps, result.payment);
      }
      await db.update(paymentEvents).set({ processedAt: new Date() }).where(eq(paymentEvents.id, stored.id));
      return reply.send({ status: "ok" });
    });
  };
}

export function paymentRoutes(deps: Deps): FastifyPluginAsync {
  const { auditSecret, db, appUrl, paystack } = deps;

  /** The current session's dues for this member, created from the session's amount on first sight. */
  async function currentDues(memberId: string) {
    const [session] = await db.select().from(duesSessions).orderBy(desc(duesSessions.session)).limit(1);
    if (!session) return null;
    await db.insert(dues).values({ memberId, session: session.session, amountKobo: session.amountKobo }).onConflictDoNothing();
    const [row] = await db.select().from(dues).where(and(eq(dues.memberId, memberId), eq(dues.session, session.session)));
    return row ?? null;
  }

  /** Records a pending payment, then opens a Paystack checkout for it. */
  async function checkout(me: { memberId: string; email: string }, p: { kind: Payment["kind"]; description: string; amountKobo: number; duesId?: string }) {
    if (!paystack) throw unavailable();
    const reference = newPaymentReference();
    await db.insert(payments).values({
      memberId: me.memberId,
      duesId: p.duesId ?? null,
      kind: p.kind,
      description: p.description,
      amountKobo: p.amountKobo,
      provider: "paystack",
      providerReference: reference,
    });
    try {
      const { authorizationUrl } = await paystack.initialize({
        email: me.email,
        amountKobo: p.amountKobo,
        reference,
        // Paystack appends ?reference=... ; the page then asks GET /api/payments/:reference.
        callbackUrl: portalUrl(appUrl, "dues"),
        metadata: { kind: p.kind },
      });
      return { reference, authorizationUrl };
    } catch (err) {
      await db.update(payments).set({ status: "failed" }).where(eq(payments.providerReference, reference));
      if (err instanceof PaymentProviderError) {
        throw new AppError(502, "payment_provider_error", "We couldn't reach the payment provider. Please try again.");
      }
      throw err;
    }
  }

  return async (app) => {
    // This session's dues and the member's successful payments.
    app.get("/api/dues", { preHandler: requireVerifiedMember }, async (request) => {
      const me = request.auth!;
      const current = await currentDues(me.memberId);
      const history = await db
        .select()
        .from(payments)
        .where(and(eq(payments.memberId, me.memberId), eq(payments.status, "succeeded")))
        .orderBy(desc(payments.paidAt))
        .limit(50);
      return {
        current: current
          ? { session: current.session, amountKobo: current.amountKobo, status: current.status, paidAt: current.paidAt?.toISOString() ?? null }
          : null,
        history: history.map(toPaymentView),
        onlinePayment: paystack !== null,
      };
    });

    app.post("/api/dues/checkout", { preHandler: requireVerifiedMember }, async (request) => {
      const me = request.auth!;
      const current = await currentDues(me.memberId);
      if (!current) throw new AppError(409, "no_dues", "Dues for this session haven't been set yet.");
      if (current.status !== "unpaid") throw new AppError(409, "already_paid", "Your dues for this session are already settled.");
      return checkout(me, { kind: "dues", description: `Annual dues ${current.session}`, amountKobo: current.amountKobo, duesId: current.id });
    });

    // Sadaqah: any signed-in member, any amount within the limits.
    app.post("/api/payments/sadaqah/checkout", async (request) => {
      const { amountNaira } = parseInput(sadaqahBody, request.body);
      return checkout(request.auth!, { kind: "sadaqah", description: "Sadaqah", amountKobo: amountNaira * 100 });
    });

    // The member's payments of every status, newest first.
    app.get("/api/payments", async (request) => {
      const rows = await db
        .select()
        .from(payments)
        .where(eq(payments.memberId, request.auth!.memberId))
        .orderBy(desc(payments.createdAt))
        .limit(100);
      return { payments: rows.map(toPaymentView) };
    });

    // Where the payer lands after Paystack. Asks Paystack directly if the webhook hasn't arrived yet.
    app.get("/api/payments/:reference", async (request) => {
      const { reference } = parseInput(referenceParam, request.params);
      const [own] = await db
        .select()
        .from(payments)
        .where(and(eq(payments.providerReference, reference), eq(payments.memberId, request.auth!.memberId)));
      if (!own) throw new AppError(404, "not_found", "Not found.");
      if (own.status !== "pending" || !paystack) return { payment: toPaymentView(own) };

      try {
        const result = await applyOutcome(db, auditSecret, reference, await paystack.verify(reference));
        if (result.newlyPaid && result.payment) sendReceipt(deps, result.payment);
        return { payment: toPaymentView(result.payment ?? own) };
      } catch (err) {
        // Paystack is slow or down: report what we know; the webhook will settle it later.
        if (err instanceof PaymentProviderError) return { payment: toPaymentView(own) };
        throw err;
      }
    });

    // Set (or correct) a session's dues. Unpaid dues already raised for it follow the new amount.
    app.post("/api/admin/dues/sessions", { preHandler: requireRole(...PAYMENT_ADMIN_ROLES) }, async (request) => {
      const { session, amountNaira } = parseInput(duesSessionBody, request.body);
      const amountKobo = amountNaira * 100;
      return db.transaction(async (tx) => {
        const [row] = await tx
          .insert(duesSessions)
          .values({ session, amountKobo })
          .onConflictDoUpdate({ target: duesSessions.session, set: { amountKobo, updatedAt: new Date() } })
          .returning();
        await tx.update(dues).set({ amountKobo }).where(and(eq(dues.session, session), eq(dues.status, "unpaid")));
        await writeAudit(tx, auditSecret, request.clientIp, {
          actorMemberId: request.auth!.memberId,
          action: AuditAction.duesSessionSaved,
          targetType: "dues_session",
          targetId: row!.id,
          detail: { session, amountKobo },
        });
        return { session: { session: row!.session, amountKobo: row!.amountKobo } };
      });
    });

    // Dues for every verified member in one session (the latest unless asked): paid, or still
    // owed. A member who never opened their dues page has no dues row yet; they owe the
    // session's amount, so they show as unpaid. Waived dues are left out: nothing is owed.
    app.get("/api/admin/dues", { preHandler: requireRole(...LEDGER_ROLES) }, async (request) => {
      const q = parseInput(duesLedgerQuery, request.query);
      const sessions = await db.select({ session: duesSessions.session, amountKobo: duesSessions.amountKobo }).from(duesSessions).orderBy(desc(duesSessions.session));
      const chosen = q.session ? sessions.find((x) => x.session === q.session) : sessions[0];
      if (!chosen) return { sessions, session: null, rows: [] };
      const rows = await db
        .select({
          matricNumber: members.matricNumber,
          fullName: members.fullName,
          level: members.level,
          faculty: members.faculty,
          department: members.department,
          status: dues.status,
          amountKobo: dues.amountKobo,
          paidAt: dues.paidAt,
        })
        .from(members)
        .leftJoin(dues, and(eq(dues.memberId, members.id), eq(dues.session, chosen.session)))
        .where(and(eq(members.verificationStatus, "verified"), sql`${dues.status} is distinct from 'waived'`))
        .orderBy(asc(members.faculty), asc(members.fullName));
      return {
        sessions,
        session: chosen.session,
        rows: rows.map((r) => ({
          matricNumber: r.matricNumber,
          fullName: r.fullName,
          level: r.level,
          faculty: r.faculty,
          department: r.department,
          status: r.status === "paid" ? "paid" : "unpaid",
          amountKobo: r.amountKobo ?? chosen.amountKobo,
          paidAt: r.paidAt?.toISOString() ?? null,
        })),
      };
    });

    // The ledger, newest first, with who paid.
    app.get("/api/admin/payments", { preHandler: requireRole(...LEDGER_ROLES) }, async (request) => {
      const q = parseInput(ledgerQuery, request.query);
      const filters: SQL[] = [];
      if (q.status) filters.push(eq(payments.status, q.status));
      if (q.kind) filters.push(eq(payments.kind, q.kind));
      if (q.from) filters.push(gte(payments.createdAt, lagosDayStart(q.from)));
      if (q.to) filters.push(lt(payments.createdAt, new Date(lagosDayStart(q.to).getTime() + 86_400_000)));
      const where = filters.length ? and(...filters) : undefined;
      const [rows, [totals]] = await Promise.all([
        db
          .select({ payment: payments, member: { fullName: members.fullName, matricNumber: members.matricNumber } })
          .from(payments)
          .leftJoin(members, eq(members.id, payments.memberId))
          .where(where)
          .orderBy(desc(payments.createdAt))
          .limit(q.limit)
          .offset(q.offset),
        db.select({ count: sql<number>`count(*)::int`, sumKobo: sql<number>`coalesce(sum(${payments.amountKobo}), 0)::bigint` }).from(payments).where(where),
      ]);
      return {
        payments: rows.map(({ payment, member }) => ({ ...toPaymentView(payment), member })),
        count: totals?.count ?? 0,
        totalKobo: Number(totals?.sumKobo ?? 0),
      };
    });
  };
}
