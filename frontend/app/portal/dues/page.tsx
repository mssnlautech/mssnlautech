import type { Metadata } from "next";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon, CheckmarkCircle02Icon, FavouriteIcon, LockIcon, Wallet01Icon } from "@hugeicons/core-free-icons";
import { PortalPageHeader } from "@/components/portal/page-header";
import { PayDuesButton, PaymentReturn, SadaqahForm } from "@/components/portal/payments";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { formatDate } from "@/lib/format";
import { LOCKED, getDues, getPayments } from "@/lib/portal/data";
import { requirePortalMember } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Dues & payments" };

const naira = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 });

/** The payment references the backend issues (backend/src/payments/settle.ts). */
const REFERENCE = /^MSSN-[0-9A-F]{20}$/;

export default async function DuesPage({ searchParams }: PageProps<"/portal/dues">) {
  const member = await requirePortalMember("/portal/dues");
  const { reference } = await searchParams;
  const returning = typeof reference === "string" && REFERENCE.test(reference) ? reference : null;

  const [dues, payments] = await Promise.all([getDues(), getPayments()]);
  const history = payments.filter((p) => p.status === "succeeded");
  // Unverified members can't read /api/dues, so they don't learn whether a gateway is set up;
  // Sadaqah stays offered and the backend answers payments_unavailable if it isn't.
  const onlinePayment = dues === LOCKED ? true : dues.onlinePayment;

  return (
    <>
      <PortalPageHeader title="Dues & payments" description="Pay your annual dues, give Sadaqah and see your receipts." />

      {returning && <PaymentReturn key={returning} reference={returning} />}

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="dues-heading" className="rounded-xl bg-card p-6 shadow-xs ring-1 ring-foreground/10">
          {dues === LOCKED ? (
            <>
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <HugeiconsIcon icon={Wallet01Icon} size={18} className="text-brand-green" />
                <span id="dues-heading">Annual dues</span>
              </p>
              <p className="mt-4 flex items-start gap-2 rounded-lg bg-muted p-4 text-sm">
                <HugeiconsIcon icon={LockIcon} size={18} className="mt-0.5 shrink-0" />
                Your membership is awaiting confirmation. Once an executive confirms your matric number ({member.matricNumber}), you can pay
                your dues here.
              </p>
            </>
          ) : !dues.current ? (
            <>
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <HugeiconsIcon icon={Wallet01Icon} size={18} className="text-brand-green" />
                <span id="dues-heading">Annual dues</span>
              </p>
              <p className="mt-4 text-sm text-muted-foreground">This session&apos;s dues haven&apos;t been set yet. Check back soon.</p>
            </>
          ) : (
            <>
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <HugeiconsIcon icon={Wallet01Icon} size={18} className="text-brand-green" />
                <span id="dues-heading">Annual dues {dues.current.session}</span>
              </p>
              <p className="mt-3 font-heading text-4xl font-semibold text-primary">{naira.format(dues.current.amount)}</p>
              <DuesBadge status={dues.current.status} paidAt={dues.current.paidAt} />
              {dues.current.status === "unpaid" && (
                <>
                  <PayDuesButton amount={dues.current.amount} disabled={!dues.onlinePayment} />
                  <p className="mt-2 text-center text-xs text-muted-foreground">
                    {dues.onlinePayment
                      ? "Secure payment by card, bank transfer or USSD through Paystack."
                      : "Online payment isn't available right now. Please try again later."}
                  </p>
                </>
              )}
            </>
          )}
        </section>

        <section aria-labelledby="sadaqah-heading" className="relative isolate overflow-hidden rounded-xl bg-brand-deep p-6 text-white">
          <HeroBackdrop size="card" />
          <p className="flex items-center gap-2 text-sm text-white/75">
            <HugeiconsIcon icon={FavouriteIcon} size={18} className="text-brand-lime" />
            <span id="sadaqah-heading">Sadaqah</span>
          </p>
          <p className="mt-3 font-heading text-2xl font-semibold">Support welfare, Da&apos;wah and learning</p>
          <p className="mt-2 text-sm text-white/75">“Charity does not decrease wealth.” (Sahih Muslim)</p>
          <SadaqahForm disabled={!onlinePayment} />
          {!onlinePayment && <p className="mt-2 text-center text-xs text-white/60">Online payment isn&apos;t available right now.</p>}
        </section>
      </div>

      <section aria-labelledby="history-heading" className="mt-6 rounded-xl bg-card p-6 shadow-xs ring-1 ring-foreground/10">
        <h2 id="history-heading" className="font-heading text-lg font-semibold text-primary">
          Payment history
        </h2>
        {history.length ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-130 text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr className="border-b border-border">
                  <th scope="col" className="py-2 pr-4 font-medium">Date</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Description</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Receipt</th>
                  <th scope="col" className="py-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {history.map((p) => (
                  <tr key={p.reference}>
                    <td className="py-3 pr-4 whitespace-nowrap">{formatDate(p.paidAt ?? p.createdAt)}</td>
                    <td className="py-3 pr-4">{p.description}</td>
                    <td className="py-3 pr-4 font-mono text-xs text-muted-foreground">{p.receiptReference ?? p.reference}</td>
                    <td className="py-3 text-right font-medium tabular-nums">{naira.format(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">No payments yet.</p>
        )}
        <p className="mt-4 text-xs text-muted-foreground">A receipt is emailed to you for every payment. Quote the receipt number if you need help with one.</p>
      </section>
    </>
  );
}

function DuesBadge({ status, paidAt }: { status: "paid" | "unpaid" | "waived"; paidAt: string | null }) {
  if (status === "unpaid") {
    return (
      <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900">
        <HugeiconsIcon icon={Alert02Icon} size={16} />
        Unpaid
      </p>
    );
  }
  return (
    <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-brand-tint px-3 py-1 text-sm font-semibold text-primary">
      <HugeiconsIcon icon={CheckmarkCircle02Icon} size={16} />
      {status === "waived" ? "Waived" : `Paid${paidAt ? ` ${formatDate(paidAt)}` : ""}`}
    </p>
  );
}
