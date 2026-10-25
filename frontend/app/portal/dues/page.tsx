import type { Metadata } from "next";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon, CheckmarkCircle02Icon, FavouriteIcon, Wallet01Icon } from "@hugeicons/core-free-icons";
import { PortalPageHeader } from "@/components/portal/page-header";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import { getDues } from "@/lib/portal/data";
import { requireMember } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Dues & payments" };

const naira = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 });

// SAMPLE suggested amounts for Sadaqah.
const sadaqahAmounts = [500, 1000, 2000, 5000];

export default async function DuesPage() {
  const member = await requireMember("/portal/dues");
  const { current, history } = await getDues(member);
  const paid = current.status === "paid";

  return (
    <>
      <PortalPageHeader title="Dues & payments" description="Pay your annual dues, give Sadaqah and download receipts." />

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="dues-heading" className="rounded-xl bg-card p-6 shadow-xs ring-1 ring-foreground/10">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <HugeiconsIcon icon={Wallet01Icon} size={18} className="text-brand-green" />
            <span id="dues-heading">Annual dues {current.session}</span>
          </p>
          <p className="mt-3 font-heading text-4xl font-semibold text-primary">{naira.format(current.amount)}</p>
          <p
            className={
              paid
                ? "mt-3 inline-flex items-center gap-1.5 rounded-full bg-brand-tint px-3 py-1 text-sm font-semibold text-primary"
                : "mt-3 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900"
            }
          >
            <HugeiconsIcon icon={paid ? CheckmarkCircle02Icon : Alert02Icon} size={16} />
            {paid ? "Paid" : "Unpaid"}
          </p>
          {!paid && (
            <>
              {/* TODO(payments): start a Paystack/Flutterwave checkout, then issue a PDF receipt. */}
              <Button size="lg" disabled className="mt-6 h-11 w-full text-base">
                Pay {naira.format(current.amount)}
              </Button>
              <p className="mt-2 text-center text-xs text-muted-foreground">Online payment opens when the payment gateway is connected.</p>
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
          <p className="mt-2 text-sm text-white/75">
            “Charity does not decrease wealth.” (Sahih Muslim)
          </p>
          <ul className="mt-5 grid grid-cols-4 gap-2">
            {sadaqahAmounts.map((a) => (
              <li key={a}>
                <span className="block rounded-lg bg-white/10 py-2.5 text-center text-sm font-semibold text-white/80">{naira.format(a)}</span>
              </li>
            ))}
          </ul>
          <Button size="lg" disabled className="mt-5 h-11 w-full bg-brand-lime text-base text-brand-deep">
            Give Sadaqah
          </Button>
          <p className="mt-2 text-center text-xs text-white/60">Opens with online payment.</p>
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
                    <td className="py-3 pr-4 whitespace-nowrap">{formatDate(p.paidAt)}</td>
                    <td className="py-3 pr-4">{p.description}</td>
                    <td className="py-3 pr-4 font-mono text-xs text-muted-foreground">{p.reference}</td>
                    <td className="py-3 text-right font-medium tabular-nums">{naira.format(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">No payments yet.</p>
        )}
        <p className="mt-4 text-xs text-muted-foreground">PDF receipts will be available to download here once online payment is live.</p>
      </section>
    </>
  );
}
