import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon, Calendar03Icon, Location01Icon } from "@hugeicons/core-free-icons";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { formatEventWhen } from "@/lib/format";
import { getTicket } from "@/lib/portal/data";
import { requirePortalMember } from "@/lib/auth/session";
import { ticketQrSvg } from "@/lib/portal/qr";

export const metadata: Metadata = { title: "Ticket" };

export default async function TicketPage({ params }: PageProps<"/portal/tickets/[code]">) {
  const { code } = await params;
  const member = await requirePortalMember("/portal/tickets");
  const ticket = await getTicket(code);
  if (!ticket) notFound();
  const qr = await ticketQrSvg(ticket.code);

  return (
    <div className="mx-auto max-w-sm">
      <Link href="/portal/tickets" className="mb-5 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
        <HugeiconsIcon icon={ArrowLeft01Icon} size={16} />
        All tickets
      </Link>

      <article className="overflow-hidden rounded-2xl bg-card shadow-md ring-1 ring-foreground/10">
        <header className="relative isolate overflow-hidden bg-brand-deep p-6 text-white">
          <HeroBackdrop size="card" />
          <p className="text-xs font-medium uppercase tracking-widest text-brand-lime">MSSN LAUTECH · Event ticket</p>
          <h1 className="mt-2 font-heading text-2xl font-semibold leading-tight">{ticket.eventTitle}</h1>
          <p className="mt-3 flex items-center gap-1.5 text-sm text-white/80">
            <HugeiconsIcon icon={Calendar03Icon} size={16} className="shrink-0" />
            {formatEventWhen(ticket.startsAt)}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-white/80">
            <HugeiconsIcon icon={Location01Icon} size={16} className="shrink-0" />
            {ticket.venue}
          </p>
        </header>

        {/* Perforation between the stub and the code */}
        <div aria-hidden className="relative h-0 border-t-2 border-dashed border-border">
          <span className="absolute -top-3 -left-3 size-6 rounded-full bg-muted" />
          <span className="absolute -top-3 -right-3 size-6 rounded-full bg-muted" />
        </div>

        <div className="p-6 text-center">
          {/* SVG generated on the server by the qrcode library from the ticket code. */}
          <div
            role="img"
            aria-label={`QR code for ticket ${ticket.code}`}
            className="mx-auto w-full max-w-60 [&_svg]:h-auto [&_svg]:w-full"
            dangerouslySetInnerHTML={{ __html: qr }}
          />
          <p className="mt-4 font-mono text-lg font-semibold tracking-wider text-primary">{ticket.code}</p>
          <p className="mt-1 text-sm text-muted-foreground">{member.fullName}</p>
          <p className="mt-5 rounded-lg bg-brand-tint p-3 text-sm text-primary">
            Show this code at the entrance. Turn up your screen brightness to scan faster.
          </p>
        </div>
      </article>
    </div>
  );
}
