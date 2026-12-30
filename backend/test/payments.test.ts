import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PROXY_SECRET_HEADER } from "../src/auth/proxy";
import { call, createSignedInUser, createVerifiedMember, fakeFetch, giveRole, makeApp, schema, type TestApp } from "./helpers";

const SECRET = "sk_test_0123456789abcdefghijABCDEFGHIJ"; // gitleaks:allow (invented; see .gitleaksignore)
const PROXY_SECRET = "proxy-secret-for-payment-tests-0123456789";

/** What our stub Paystack says about each reference when asked to verify it. */
const outcomes = new Map<string, { status: string; amount: number; currency: string }>();
const initialized: { email: string; amount: number; reference: string; callback_url: string }[] = [];

const paystackFetch = fakeFetch(async (url, init) => {
  if (url.endsWith("/transaction/initialize")) {
    const body = JSON.parse(String(init.body));
    initialized.push(body);
    return Response.json({ status: true, data: { authorization_url: `https://checkout.paystack.com/${body.reference}` } });
  }
  const ref = decodeURIComponent(url.split("/transaction/verify/")[1] ?? "");
  const o = outcomes.get(ref);
  if (!o) return new Response("{}", { status: 404 });
  return Response.json({ status: true, data: { reference: ref, ...o, paid_at: "2026-11-01T10:00:00.000Z" } });
});

let t: TestApp;
let admin: Awaited<ReturnType<typeof createSignedInUser>>;
beforeAll(async () => {
  t = await makeApp({ env: { PAYSTACK_SECRET_KEY: SECRET, BACKEND_PROXY_SECRET: PROXY_SECRET }, paystackFetch });
  admin = await createSignedInUser(t);
  await giveRole(t.db, admin.body.matricNumber as string, "super_admin");
  await call(t, "POST", "/api/admin/dues/sessions", { session: "2026/2027", amountNaira: 2000 }, { cookie: admin.cookie });
});
afterAll(async () => {
  await t.close();
});

/** Paystack calls Render directly: no proxy secret, no Origin, just the signature. */
function webhook(body: unknown, signature?: string) {
  const raw = JSON.stringify(body);
  const sig = signature ?? createHmac("sha512", SECRET).update(raw).digest("hex");
  return t.app.inject({ method: "POST", url: "/api/payments/paystack/webhook", headers: { "content-type": "application/json", "x-paystack-signature": sig }, payload: raw });
}

const chargeSuccess = (reference: string, amount: number, id = Math.floor(Math.random() * 1e9)) => ({
  event: "charge.success",
  data: { id, reference, status: "success", amount, currency: "NGN", paid_at: "2026-11-01T10:00:00.000Z", customer: { email: "payer@example.com" } },
});

describe("dues", () => {
  it("raises this session's dues for verified members only", async () => {
    const unverified = await createSignedInUser(t);
    expect((await call(t, "GET", "/api/dues", undefined, { cookie: unverified.cookie })).statusCode).toBe(403);

    const m = await createVerifiedMember(t);
    const res = (await call(t, "GET", "/api/dues", undefined, { cookie: m.cookie })).json();
    expect(res.current).toEqual({ session: "2026/2027", amountKobo: 200_000, status: "unpaid", paidAt: null });
    expect(res.onlinePayment).toBe(true);
  });

  it("only lets an admin set dues, and follows a corrected amount for unpaid dues", async () => {
    const m = await createVerifiedMember(t);
    expect((await call(t, "POST", "/api/admin/dues/sessions", { session: "2026/2027", amountNaira: 1 }, { cookie: m.cookie })).statusCode).toBe(403);
    expect((await call(t, "POST", "/api/admin/dues/sessions", { session: "2026/2028", amountNaira: 2000 }, { cookie: admin.cookie })).statusCode).toBe(400);

    await call(t, "GET", "/api/dues", undefined, { cookie: m.cookie });
    await call(t, "POST", "/api/admin/dues/sessions", { session: "2026/2027", amountNaira: 2500 }, { cookie: admin.cookie });
    expect((await call(t, "GET", "/api/dues", undefined, { cookie: m.cookie })).json().current.amountKobo).toBe(250_000);
    await call(t, "POST", "/api/admin/dues/sessions", { session: "2026/2027", amountNaira: 2000 }, { cookie: admin.cookie });
  });

  it("lets the Financial Secretary read the ledger but not set dues", async () => {
    const fs = await createSignedInUser(t);
    await giveRole(t.db, fs.body.matricNumber as string, "financial_secretary");
    const plain = await createSignedInUser(t);
    expect((await call(t, "GET", "/api/admin/payments", undefined, { cookie: fs.cookie })).statusCode).toBe(200);
    expect((await call(t, "GET", "/api/admin/payments", undefined, { cookie: plain.cookie })).statusCode).toBe(403);
    expect((await call(t, "POST", "/api/admin/dues/sessions", { session: "2026/2027", amountNaira: 1 }, { cookie: fs.cookie })).statusCode).toBe(403);
  });

  it("lists every verified member's dues for a session, unpaid until they pay", async () => {
    const fs = await createSignedInUser(t);
    await giveRole(t.db, fs.body.matricNumber as string, "financial_secretary");
    const m = await createVerifiedMember(t);
    const unverified = await createSignedInUser(t);

    const res = await call(t, "GET", "/api/admin/dues", undefined, { cookie: fs.cookie });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.session).toBe("2026/2027");
    expect(body.sessions.map((s: { session: string }) => s.session)).toContain("2026/2027");
    // Never opened their dues page, so no dues row yet: still owes the session's amount.
    const row = body.rows.find((r: { matricNumber: string }) => r.matricNumber === m.body.matricNumber);
    expect(row).toMatchObject({ status: "unpaid", amountKobo: 200_000, paidAt: null });
    expect(body.rows.some((r: { matricNumber: string }) => r.matricNumber === unverified.body.matricNumber)).toBe(false);

    expect((await call(t, "GET", "/api/admin/dues?session=1999/2000", undefined, { cookie: fs.cookie })).json()).toMatchObject({ session: null, rows: [] });
    expect((await call(t, "GET", "/api/admin/dues?session=bad", undefined, { cookie: fs.cookie })).statusCode).toBe(400);
    expect((await call(t, "GET", "/api/admin/dues", undefined, { cookie: m.cookie })).statusCode).toBe(403);
  });

  it("filters the payments ledger by day", async () => {
    const all = (await call(t, "GET", "/api/admin/payments", undefined, { cookie: admin.cookie })).json().count;
    const today = new Date(Date.now() + 3_600_000).toISOString().slice(0, 10); // Lagos date
    expect((await call(t, "GET", `/api/admin/payments?from=${today}&to=${today}`, undefined, { cookie: admin.cookie })).json().count).toBe(all);
    expect((await call(t, "GET", "/api/admin/payments?to=2000-01-01", undefined, { cookie: admin.cookie })).json().count).toBe(0);
    expect((await call(t, "GET", "/api/admin/payments?from=yesterday", undefined, { cookie: admin.cookie })).statusCode).toBe(400);
  });

  it("pays dues through checkout and the signed webhook, once, with one receipt", async () => {
    const m = await createVerifiedMember(t);
    const checkout = await call(t, "POST", "/api/dues/checkout", undefined, { cookie: m.cookie });
    expect(checkout.statusCode).toBe(200);
    const { reference, authorizationUrl } = checkout.json();
    expect(authorizationUrl).toBe(`https://checkout.paystack.com/${reference}`);
    const sent = initialized.find((i) => i.reference === reference)!;
    expect(sent).toMatchObject({ email: m.email, amount: 200_000 });
    expect(sent.callback_url).toBe("http://localhost:3000/portal/dues");

    const event = chargeSuccess(reference, 200_000);
    expect((await webhook(event)).statusCode).toBe(200);
    // Paystack retries: the same event changes nothing.
    expect((await webhook(event)).statusCode).toBe(200);

    const dues = (await call(t, "GET", "/api/dues", undefined, { cookie: m.cookie })).json();
    expect(dues.current.status).toBe("paid");
    expect(dues.history).toHaveLength(1);
    expect(dues.history[0].receiptReference).toMatch(/^RCP-2026-[0-9A-F]{8}$/);

    await t.settle();
    expect(t.sent.filter((mail) => mail.to === m.email && mail.subject.startsWith("Receipt"))).toHaveLength(1);

    const paidAgain = await call(t, "POST", "/api/dues/checkout", undefined, { cookie: m.cookie });
    expect(paidAgain.statusCode).toBe(409);
    expect(paidAgain.json().error.code).toBe("already_paid");

    // The stored event keeps no customer details.
    const [stored] = await t.db.select().from(schema.paymentEvents).where(eq(schema.paymentEvents.eventType, "charge.success"));
    expect(JSON.stringify(stored!.payload)).not.toContain("payer@example.com");
  });

  it("refuses unsigned or forged webhooks, and distrusts a success for the wrong amount", async () => {
    const m = await createVerifiedMember(t);
    const { reference } = (await call(t, "POST", "/api/dues/checkout", undefined, { cookie: m.cookie })).json();

    expect((await webhook(chargeSuccess(reference, 200_000), "0".repeat(128))).statusCode).toBe(401);
    const noSig = await t.app.inject({ method: "POST", url: "/api/payments/paystack/webhook", headers: { "content-type": "application/json" }, payload: JSON.stringify(chargeSuccess(reference, 200_000)) });
    expect(noSig.statusCode).toBe(401);

    expect((await webhook(chargeSuccess(reference, 100))).statusCode).toBe(200);
    const [payment] = await t.db.select().from(schema.payments).where(eq(schema.payments.providerReference, reference));
    expect(payment!.status).toBe("failed");
    expect((await call(t, "GET", "/api/dues", undefined, { cookie: m.cookie })).json().current.status).toBe("unpaid");
  });

  it("still needs the proxy secret everywhere except the webhook", async () => {
    const res = await t.app.inject({ method: "GET", url: "/api/dues" });
    expect(res.statusCode).toBe(403);
    const withSecret = await t.app.inject({ method: "GET", url: "/api/dues", headers: { [PROXY_SECRET_HEADER]: PROXY_SECRET } });
    expect(withSecret.statusCode).toBe(401);
  });
});

describe("sadaqah and returning from checkout", () => {
  it("settles on return by asking Paystack, if the webhook hasn't arrived", async () => {
    const m = await createSignedInUser(t);
    const res = await call(t, "POST", "/api/payments/sadaqah/checkout", { amountNaira: 1500 }, { cookie: m.cookie });
    expect(res.statusCode).toBe(200);
    const { reference } = res.json();

    // Still pending while Paystack says it's ongoing.
    outcomes.set(reference, { status: "ongoing", amount: 150_000, currency: "NGN" });
    expect((await call(t, "GET", `/api/payments/${reference}`, undefined, { cookie: m.cookie })).json().payment.status).toBe("pending");

    outcomes.set(reference, { status: "success", amount: 150_000, currency: "NGN" });
    const done = (await call(t, "GET", `/api/payments/${reference}`, undefined, { cookie: m.cookie })).json().payment;
    expect(done).toMatchObject({ status: "succeeded", kind: "sadaqah", amountKobo: 150_000 });

    // The webhook arriving afterwards changes nothing.
    expect((await webhook(chargeSuccess(reference, 150_000))).statusCode).toBe(200);
    await t.settle();
    expect(t.sent.filter((mail) => mail.to === m.email && mail.subject.startsWith("Receipt"))).toHaveLength(1);

    // Another member can't look it up.
    const other = await createSignedInUser(t);
    expect((await call(t, "GET", `/api/payments/${reference}`, undefined, { cookie: other.cookie })).statusCode).toBe(404);
  });

  it("validates the amount", async () => {
    const m = await createSignedInUser(t);
    for (const amountNaira of [50, 1_000_001, 10.5]) {
      expect((await call(t, "POST", "/api/payments/sadaqah/checkout", { amountNaira }, { cookie: m.cookie })).statusCode).toBe(400);
    }
  });

  it("shows admins the ledger", async () => {
    const ledger = (await call(t, "GET", "/api/admin/payments?status=succeeded", undefined, { cookie: admin.cookie })).json();
    expect(ledger.count).toBeGreaterThanOrEqual(2);
    expect(ledger.payments.every((p: { status: string }) => p.status === "succeeded")).toBe(true);
  });
});

describe("without a Paystack key", () => {
  it("answers 503 for checkout and the webhook, and dues still show", async () => {
    const plain = await makeApp();
    try {
      const a = await createSignedInUser(plain);
      await giveRole(plain.db, a.body.matricNumber as string, "super_admin");
      await call(plain, "POST", "/api/admin/dues/sessions", { session: "2026/2027", amountNaira: 2000 }, { cookie: a.cookie });
      const m = await createVerifiedMember(plain);
      const dues = (await call(plain, "GET", "/api/dues", undefined, { cookie: m.cookie })).json();
      expect(dues.onlinePayment).toBe(false);
      expect((await call(plain, "POST", "/api/dues/checkout", undefined, { cookie: m.cookie })).statusCode).toBe(503);
      const hook = await plain.app.inject({ method: "POST", url: "/api/payments/paystack/webhook", headers: { "content-type": "application/json" }, payload: "{}" });
      expect(hook.statusCode).toBe(503);
    } finally {
      await plain.close();
    }
  });
});
