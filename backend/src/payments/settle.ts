import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { AuditAction, writeAudit } from "../auth/audit";
import type { Database } from "../db";
import { dues, payments } from "../db/schema";
import type { TransactionOutcome } from "./paystack";

type Payment = typeof payments.$inferSelect;

/** Upper-case, random, and readable over the phone: RCP-2026-1A2B3C4D. */
export const newReceiptReference = (at: Date) => `RCP-${at.getUTCFullYear()}-${randomBytes(4).toString("hex").toUpperCase()}`;

/** Our reference for a checkout. Random so it can't be guessed to look up someone else's payment. */
export const newPaymentReference = () => `MSSN-${randomBytes(10).toString("hex").toUpperCase()}`;

/**
 * Records how a Paystack transaction ended. Safe to call any number of times, from the webhook and
 * from the payer's return alike: a payment that already succeeded is left alone. A "success" for a
 * different amount or currency than we asked for is not trusted and marks the payment failed.
 *
 * Returns the payment and whether this call is the one that marked it paid (to send one receipt).
 */
export async function applyOutcome(db: Database, auditSecret: string, reference: string, outcome: TransactionOutcome) {
  return db.transaction(async (tx) => {
    const [payment] = await tx
      .select()
      .from(payments)
      .where(and(eq(payments.provider, "paystack"), eq(payments.providerReference, reference)))
      .for("update");
    if (!payment) return { payment: null, newlyPaid: false };
    if (payment.status === "succeeded" || payment.status === "refunded") return { payment, newlyPaid: false };

    let next: Partial<Payment> | null = null;
    if (outcome.status === "success") {
      const matches = outcome.amountKobo === payment.amountKobo && outcome.currency === "NGN";
      if (matches) {
        const paidAt = outcome.paidAt ?? new Date();
        next = { status: "succeeded", paidAt, receiptReference: newReceiptReference(paidAt) };
      } else {
        next = { status: "failed" };
      }
    } else if (outcome.status === "failed" || outcome.status === "abandoned") {
      next = { status: outcome.status };
    }
    // Anything else (ongoing, pending, ...) is not an ending: leave the payment pending.
    if (!next || next.status === payment.status) return { payment, newlyPaid: false };

    const [updated] = await tx.update(payments).set(next).where(eq(payments.id, payment.id)).returning();
    if (next.status === "succeeded") {
      if (payment.duesId) {
        await tx
          .update(dues)
          .set({ status: "paid", paidAt: next.paidAt! })
          .where(and(eq(dues.id, payment.duesId), eq(dues.status, "unpaid")));
      }
      await writeAudit(tx, auditSecret, undefined, {
        actorMemberId: payment.memberId,
        action: AuditAction.paymentSucceeded,
        targetType: "payment",
        targetId: payment.id,
        detail: { kind: payment.kind, amountKobo: payment.amountKobo },
      });
    }
    return { payment: updated!, newlyPaid: next.status === "succeeded" };
  });
}
