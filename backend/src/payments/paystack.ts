import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

// Paystack (https://paystack.com/docs/api/). Amounts are in kobo on both sides.

const API = "https://api.paystack.co";
const TIMEOUT_MS = 10_000;

/** Paystack failed or answered something we can't use. Carries no detail: replies can echo the payer. */
export class PaymentProviderError extends Error {
  constructor(public readonly status: number) {
    super(`payment provider returned ${status}`);
    this.name = "PaymentProviderError";
  }
}

export type TransactionOutcome = {
  /** Paystack's status: success, failed, abandoned, ongoing, pending, reversed, ... */
  status: string;
  amountKobo: number;
  currency: string;
  paidAt: Date | null;
};

export interface PaystackClient {
  /** Starts a checkout and returns the page to send the payer to. */
  initialize(p: { email: string; amountKobo: number; reference: string; callbackUrl: string; metadata: Record<string, string> }): Promise<{ authorizationUrl: string }>;
  /** Asks Paystack how a transaction ended. Used when the payer returns, in case the webhook is slow. */
  verify(reference: string): Promise<TransactionOutcome>;
}

const initializeReply = z.object({ status: z.literal(true), data: z.object({ authorization_url: z.url() }) });

export const transactionData = z.object({
  reference: z.string().min(1).max(100),
  status: z.string().max(40),
  amount: z.number().int().nonnegative(),
  currency: z.string().max(10),
  paid_at: z.string().nullish(),
});
const verifyReply = z.object({ status: z.literal(true), data: transactionData });

export const toOutcome = (d: z.output<typeof transactionData>): TransactionOutcome => ({
  status: d.status,
  amountKobo: d.amount,
  currency: d.currency,
  paidAt: d.paid_at ? new Date(d.paid_at) : null,
});

export function createPaystackClient(opts: { secretKey: string; fetchImpl?: typeof fetch }): PaystackClient {
  const doFetch = opts.fetchImpl ?? fetch;

  async function call<T extends z.ZodType>(path: string, init: RequestInit, schema: T): Promise<z.output<T>> {
    const res = await doFetch(`${API}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${opts.secretKey}`, "content-type": "application/json", accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      throw new PaymentProviderError(res.status);
    }
    const parsed = schema.safeParse(await res.json().catch(() => null));
    if (!parsed.success) throw new PaymentProviderError(res.status);
    return parsed.data;
  }

  return {
    async initialize(p) {
      const reply = await call(
        "/transaction/initialize",
        {
          method: "POST",
          body: JSON.stringify({
            email: p.email,
            amount: p.amountKobo,
            currency: "NGN",
            reference: p.reference,
            callback_url: p.callbackUrl,
            metadata: p.metadata,
          }),
        },
        initializeReply,
      );
      return { authorizationUrl: reply.data.authorization_url };
    },
    async verify(reference) {
      const reply = await call(`/transaction/verify/${encodeURIComponent(reference)}`, { method: "GET" }, verifyReply);
      return toOutcome(reply.data);
    },
  };
}

/** Paystack signs each webhook body with HMAC-SHA512 under the secret key (x-paystack-signature, hex). */
export function paystackSignatureValid(secretKey: string, rawBody: string, header: string | string[] | undefined) {
  if (typeof header !== "string" || !/^[0-9a-f]{128}$/i.test(header)) return false;
  const expected = createHmac("sha512", secretKey).update(rawBody, "utf8").digest();
  return timingSafeEqual(expected, Buffer.from(header, "hex"));
}
