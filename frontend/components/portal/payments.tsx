"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon, CheckmarkCircle02Icon, Loading03Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api/client";
import { cn } from "@/lib/utils";

// Paystack checkout and the return from it. The backend creates the payment and hands back
// Paystack's page; the browser goes there and Paystack sends it back to /portal/dues?reference=...

const naira = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 });

type Checkout = { reference: string; authorizationUrl: string };

/** Only ever send the browser to Paystack's own checkout page. */
function isPaystackUrl(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname === "paystack.com" || u.hostname.endsWith(".paystack.com") || u.hostname.endsWith(".paystack.co"));
  } catch {
    return false;
  }
}

function useCheckout(path: "/api/dues/checkout" | "/api/payments/sadaqah/checkout") {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function start(body?: unknown) {
    if (pending) return;
    setPending(true);
    setError(null);
    const res = await apiRequest<Checkout>(path, { method: "POST", body });
    if (res.ok && isPaystackUrl(res.data.authorizationUrl)) {
      window.location.assign(res.data.authorizationUrl);
      return; // Stay "pending" while the browser leaves.
    }
    setError(res.ok ? "We couldn't open the payment page. Please try again." : res.error.message);
    setPending(false);
  }
  return { pending, error, start };
}

export function PayDuesButton({ amount, disabled }: { amount: number; disabled?: boolean }) {
  const { pending, error, start } = useCheckout("/api/dues/checkout");
  return (
    <>
      <Button size="lg" onClick={() => void start()} disabled={disabled || pending} className="mt-6 h-11 w-full text-base">
        {pending ? "Opening Paystack…" : `Pay ${naira.format(amount)}`}
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-center text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );
}

const SUGGESTED = [500, 1000, 2000, 5000];
const MIN = 100;
const MAX = 1_000_000;

export function SadaqahForm({ disabled }: { disabled?: boolean }) {
  const [amount, setAmount] = useState("1000");
  const { pending, error, start } = useCheckout("/api/payments/sadaqah/checkout");
  const value = Number(amount);
  const valid = Number.isInteger(value) && value >= MIN && value <= MAX;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) void start({ amountNaira: value });
      }}
      className="mt-5"
    >
      <fieldset disabled={disabled || pending}>
        <legend className="sr-only">Amount</legend>
        <div className="grid grid-cols-4 gap-2">
          {SUGGESTED.map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => setAmount(String(a))}
              aria-pressed={value === a}
              className={cn(
                "rounded-lg py-2.5 text-center text-sm font-semibold transition",
                value === a ? "bg-brand-lime text-brand-deep" : "bg-white/10 text-white/85 hover:bg-white/20",
              )}
            >
              {naira.format(a)}
            </button>
          ))}
        </div>
        <label htmlFor="sadaqah-amount" className="mt-4 block text-sm text-white/75">
          Or enter an amount (₦)
        </label>
        <Input
          id="sadaqah-amount"
          inputMode="numeric"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, "").slice(0, 7))}
          aria-invalid={!valid || undefined}
          className="mt-1.5 h-11 border-white/20 bg-white/10 px-3 text-base text-white md:text-base"
        />
        {!valid && amount !== "" && (
          <p className="mt-1.5 text-xs text-white/75">
            Between {naira.format(MIN)} and {naira.format(MAX)}.
          </p>
        )}
        <Button type="submit" size="lg" disabled={!valid} className="mt-4 h-11 w-full bg-brand-lime text-base text-brand-deep hover:bg-brand-lime/90">
          {pending ? "Opening Paystack…" : valid ? `Give ${naira.format(value)}` : "Give Sadaqah"}
        </Button>
      </fieldset>
      {error && (
        <p role="alert" className="mt-2 text-center text-sm text-white">
          {error}
        </p>
      )}
    </form>
  );
}

type PaymentView = { status: string; description: string; amountKobo: number; receiptReference: string | null };

/** Paystack sends the payer back with ?reference=. Confirm it, polling while it's still pending. */
export function PaymentReturn({ reference }: { reference: string }) {
  const router = useRouter();
  const [state, setState] = useState<
    { kind: "checking" } | { kind: "done"; payment: PaymentView } | { kind: "pending" } | { kind: "error"; message: string }
  >({ kind: "checking" });
  const refreshed = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const delays = [0, 2000, 3000, 5000, 8000];

    async function check(attempt: number) {
      const res = await apiRequest<{ payment: PaymentView }>(`/api/payments/${encodeURIComponent(reference)}`);
      if (cancelled) return;
      if (!res.ok) {
        setState({ kind: "error", message: res.error.code === "not_found" ? "We couldn't find that payment." : res.error.message });
        return;
      }
      const payment = res.data.payment;
      if (payment.status === "pending") {
        if (attempt + 1 < delays.length) timer = setTimeout(() => void check(attempt + 1), delays[attempt + 1]);
        else setState({ kind: "pending" });
        return;
      }
      setState({ kind: "done", payment });
      // Show the new status and history on the page underneath.
      if (payment.status === "succeeded" && !refreshed.current) {
        refreshed.current = true;
        router.refresh();
      }
    }
    void check(0);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [reference, router]);

  const base = "mb-6 flex items-start gap-3 rounded-xl p-4 text-sm";
  if (state.kind === "checking") {
    return (
      <p role="status" className={cn(base, "bg-card ring-1 ring-foreground/10")}>
        <HugeiconsIcon icon={Loading03Icon} size={20} className="shrink-0 animate-spin text-primary" />
        Confirming your payment…
      </p>
    );
  }
  if (state.kind === "pending") {
    return (
      <p role="status" className={cn(base, "bg-amber-100 text-amber-900")}>
        <HugeiconsIcon icon={Loading03Icon} size={20} className="shrink-0" />
        Your payment is still being confirmed. This page will show it once Paystack tells us, and we&apos;ll email your receipt.
      </p>
    );
  }
  if (state.kind === "error") {
    return (
      <p role="alert" className={cn(base, "bg-destructive/10 text-destructive")}>
        <HugeiconsIcon icon={Alert02Icon} size={20} className="shrink-0" />
        {state.message}
      </p>
    );
  }
  const { payment } = state;
  if (payment.status === "succeeded") {
    return (
      <p role="status" className={cn(base, "bg-brand-tint text-primary")}>
        <HugeiconsIcon icon={CheckmarkCircle02Icon} size={20} className="shrink-0" />
        <span>
          <strong className="font-semibold">Payment received, jazakallahu khayran.</strong> {payment.description},{" "}
          {naira.format(payment.amountKobo / 100)}. Your receipt
          {payment.receiptReference ? <> ({payment.receiptReference})</> : null} has been emailed to you.
        </span>
      </p>
    );
  }
  return (
    <p role="alert" className={cn(base, "bg-destructive/10 text-destructive")}>
      <HugeiconsIcon icon={Alert02Icon} size={20} className="shrink-0" />
      That payment didn&apos;t go through, and you haven&apos;t been charged for it. You can try again below.
    </p>
  );
}
