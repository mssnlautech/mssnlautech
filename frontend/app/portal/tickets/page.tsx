import type { Metadata } from "next";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon, Calendar03Icon, Location01Icon, QrCodeIcon } from "@hugeicons/core-free-icons";
import { PortalPageHeader } from "@/components/portal/page-header";
import { buttonVariants } from "@/components/ui/button";
import { formatEventWhen } from "@/lib/format";
import { getTickets } from "@/lib/portal/data";
import { requirePortalMember } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Events & tickets" };

export default async function TicketsPage() {
  await requirePortalMember("/portal/tickets");
  const tickets = await getTickets();

  return (
    <>
      <PortalPageHeader title="Events & tickets" description="Your QR tickets for events you've registered for. Show them at the entrance for quick check-in.">
        <Link href="/events" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
          Browse events
        </Link>
      </PortalPageHeader>

      {tickets.length ? (
        <ul className="grid gap-4 md:grid-cols-2">
          {tickets.map((t) => (
            <li key={t.code}>
              <Link
                href={`/portal/tickets/${t.code}`}
                className="group flex gap-4 rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 transition hover:shadow-md hover:ring-primary/30"
              >
                <span aria-hidden className="grid size-16 shrink-0 place-items-center rounded-lg bg-brand-lime text-brand-deep">
                  <HugeiconsIcon icon={QrCodeIcon} size={32} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-heading text-lg font-semibold text-primary group-hover:underline">{t.eventTitle}</span>
                  <span className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                    <HugeiconsIcon icon={Calendar03Icon} size={15} className="shrink-0" />
                    {formatEventWhen(t.startsAt)}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
                    <HugeiconsIcon icon={Location01Icon} size={15} className="shrink-0" />
                    {t.venue}
                  </span>
                  <span className="mt-2 flex items-center justify-between">
                    <span className="font-mono text-xs text-muted-foreground">
                      {t.code}
                      {t.status === "checked_in" && <span className="ml-2 font-sans font-medium text-brand-green">Checked in</span>}
                    </span>
                    <span className="inline-flex items-center gap-1 text-sm font-medium text-primary">
                      Show ticket
                      <HugeiconsIcon icon={ArrowRight01Icon} size={16} />
                    </span>
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed bg-card p-8 text-center text-muted-foreground">
          You haven&apos;t registered for any events yet.
        </p>
      )}

      <p className="mt-8 rounded-xl bg-card p-5 text-sm text-muted-foreground ring-1 ring-foreground/10">
        <strong className="font-semibold text-foreground">How registration works:</strong> open an event that needs
        registration and tap Register. Your QR ticket appears here straight away and is also emailed to you.
      </p>
    </>
  );
}
