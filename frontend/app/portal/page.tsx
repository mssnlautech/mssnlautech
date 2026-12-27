import type { Metadata } from "next";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  ArrowRight01Icon,
  BedBunkIcon,
  Calculator01Icon,
  CheckmarkCircle02Icon,
  QrCodeIcon,
  TaskDone01Icon,
  Ticket01Icon,
  Wallet01Icon,
} from "@hugeicons/core-free-icons";
import { GpaMeter } from "@/components/portal/gpa-meter";
import { GpaEyeToggle, GpaValue } from "@/components/portal/gpa-privacy";
import { StatTile } from "@/components/portal/stat-tile";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { Badge } from "@/components/ui/badge";
import { getPosts, pressCategories } from "@/lib/content/press";
import { dateTile, formatDate, formatEventWhen } from "@/lib/format";
import { LOCKED, getDashboard, type Dues, type Locked, type Ticket, type UpcomingTest } from "@/lib/portal/data";
import { requirePortalMember } from "@/lib/auth/session";
import { formatGpa } from "@/lib/portal/gpa";
import { comingSoonNav } from "@/lib/portal/nav";

export const metadata: Metadata = { title: "Dashboard" };

const naira = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 });
const shortDay = new Intl.DateTimeFormat("en-NG", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" });

export default async function DashboardPage() {
  const member = await requirePortalMember("/portal");
  const { dues, tests, tickets, gpa, hostel } = await getDashboard();
  const news = (await getPosts()).slice(0, 2);
  const nextTest = tests[0];
  const nextTicket = tickets[0];

  return (
    <>
      <div>
        <h1 className="font-heading text-2xl font-semibold text-primary sm:text-3xl">Assalamu alaikum, {member.firstName}</h1>
        <p className="mt-1 text-muted-foreground">
          {member.level} Level · {member.department} · {member.matricNumber}
        </p>
      </div>

      <section aria-label="Overview" className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <DuesTile dues={dues} />
        <StatTile
          label="Upcoming tests"
          icon={TaskDone01Icon}
          value={String(tests.length)}
          detail={nextTest ? `Next: ${nextTest.courseCode ?? nextTest.title}, ${shortDay.format(new Date(nextTest.startsAt))}` : "None scheduled"}
        />
        <StatTile
          label="Event tickets"
          icon={Ticket01Icon}
          value={String(tickets.length)}
          detail={nextTicket ? `Next: ${shortDay.format(new Date(nextTicket.startsAt))}` : "No upcoming events"}
        />
        <StatTile
          label="CGPA"
          icon={Calculator01Icon}
          value={<GpaValue value={gpa.cgpa} />}
          labelAction={<GpaEyeToggle className="-my-1.5 -mr-1.5" />}
          detail={`Target ${formatGpa(gpa.target)}`}
        />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Panel title="Upcoming tests" link={{ href: "/portal/cbt", label: "All tests" }}>
            {tests.length ? (
              <ul className="divide-y divide-border">
                {tests.map((t) => (
                  <TestRow key={t.id} test={t} />
                ))}
              </ul>
            ) : (
              <Empty>No tests scheduled. Check back after tutorials are announced.</Empty>
            )}
          </Panel>

          <Panel title="My event tickets" link={{ href: "/portal/tickets", label: "All tickets" }}>
            {tickets.length ? (
              <ul className="divide-y divide-border">
                {tickets.map((t) => (
                  <TicketRow key={t.code} ticket={t} />
                ))}
              </ul>
            ) : (
              <Empty>
                You haven&apos;t registered for any events.{" "}
                <Link href="/events" className="font-medium text-primary hover:underline">
                  Browse events
                </Link>
              </Empty>
            )}
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="GPA progress" action={<GpaEyeToggle />} link={{ href: "/portal/gpa", label: "Planner" }}>
            <GpaMeter gpa={gpa} />
          </Panel>

          <Panel title="Hostel" link={{ href: "/portal/hostel", label: hostel ? "View request" : "Request" }}>
            {hostel ? (
              <p className="text-sm text-muted-foreground">
                <span className="font-medium text-foreground">{hostel.preferredArea}</span> · {hostel.roomType}
                <span className="mt-1 block">
                  {hostel.status === "matched" ? "You've been matched. See the details." : hostel.status === "closed" ? "Request closed." : "Welfare is working on your request."}
                </span>
              </p>
            ) : (
              <Link href="/portal/hostel" className="group flex items-center gap-4">
                <div aria-hidden className="grid size-12 shrink-0 place-items-center rounded-lg bg-brand-tint text-primary">
                  <HugeiconsIcon icon={BedBunkIcon} size={24} />
                </div>
                <p className="text-sm text-muted-foreground">
                  <span className="block font-medium text-foreground group-hover:text-primary group-hover:underline">Need a place to stay?</span>
                  Welfare can match you with a verified hostel near campus.
                </p>
              </Link>
            )}
          </Panel>

          <Panel title="From MSSN Press" link={{ href: "/press", label: "All news" }}>
            <ul className="space-y-4">
              {news.map((post) => (
                <li key={post.slug}>
                  <p className="text-xs font-medium uppercase tracking-wider text-brand-green">{pressCategories[post.category].label}</p>
                  <Link href={`/press/${post.slug}`} className="mt-1 block font-medium leading-snug text-primary hover:underline">
                    {post.title}
                  </Link>
                  <p className="mt-1 text-xs text-muted-foreground">{formatDate(post.date)}</p>
                </li>
              ))}
            </ul>
          </Panel>

          <section aria-labelledby="coming-next" className="relative isolate overflow-hidden rounded-xl bg-brand-deep p-5 text-white">
            <HeroBackdrop size="card" />
            <h2 id="coming-next" className="font-heading text-lg font-semibold">
              Coming next
            </h2>
            <p className="mt-1 text-sm text-white/75">New learning tools arrive in the next phase, in sha Allah.</p>
            <ul className="mt-4 grid grid-cols-2 gap-2">
              {comingSoonNav.map((item) => (
                <li key={item.label} className="flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm">
                  <HugeiconsIcon icon={item.icon} size={18} className="shrink-0 text-brand-lime" />
                  {item.label}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}

function DuesTile({ dues }: { dues: Dues | Locked }) {
  if (dues === LOCKED) return <StatTile label="Dues" icon={Wallet01Icon} value="–" detail="Opens once your membership is confirmed" />;
  const current = dues.current;
  if (!current) return <StatTile label="Dues" icon={Wallet01Icon} value="–" detail="Not set for this session yet" />;
  if (current.status === "unpaid") {
    return (
      <StatTile
        label={`Dues ${current.session}`}
        icon={Wallet01Icon}
        status={{ tone: "warning", icon: Alert02Icon, label: "Unpaid" }}
        detail={`${naira.format(current.amount)} due`}
        action={{ href: "/portal/dues", label: "Pay dues" }}
      />
    );
  }
  return (
    <StatTile
      label={`Dues ${current.session}`}
      icon={Wallet01Icon}
      status={{ tone: "good", icon: CheckmarkCircle02Icon, label: current.status === "waived" ? "Waived" : "Paid" }}
      detail={current.status === "waived" ? "No payment needed" : `Paid ${current.paidAt ? formatDate(current.paidAt) : ""}`}
    />
  );
}

function Panel({
  title,
  action,
  link,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  link?: { href: string; label: string };
  children: React.ReactNode;
}) {
  const id = `panel-${title.toLowerCase().replaceAll(/[^a-z]+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id={id} className="font-heading text-lg font-semibold text-primary">
          {title}
        </h2>
        <div className="flex items-center gap-2">
          {action}
          {link && (
            <Link href={link.href} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              {link.label}
              <HugeiconsIcon icon={ArrowRight01Icon} size={16} />
            </Link>
          )}
        </div>
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{children}</p>;
}

function TestRow({ test }: { test: UpcomingTest }) {
  const tile = dateTile(test.startsAt);
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <Link href={`/portal/cbt/${test.id}`} className="group flex items-center gap-4">
        <div className="grid size-14 shrink-0 place-content-center rounded-lg bg-brand-deep text-center text-white">
          <span className="font-heading text-xl font-semibold leading-none">{tile.day}</span>
          <span className="text-xs font-medium uppercase text-brand-lime">{tile.month}</span>
        </div>
        <div className="min-w-0 flex-1">
          <Badge variant="secondary">{test.kind === "madrasah" ? "Madrasah" : "Tutorial"}</Badge>
          <p className="mt-1 truncate font-medium group-hover:text-primary group-hover:underline">
            {test.courseCode ? `${test.courseCode} ${test.title}` : test.title}
          </p>
          <p className="text-sm text-muted-foreground">
            {formatEventWhen(test.startsAt)} · {test.durationMinutes} min · {test.questionCount} questions
          </p>
        </div>
      </Link>
    </li>
  );
}

function TicketRow({ ticket }: { ticket: Ticket }) {
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <Link href={`/portal/tickets/${ticket.code}`} className="group flex items-center gap-4">
        <div aria-hidden className="grid size-14 shrink-0 place-items-center rounded-lg bg-brand-lime text-brand-deep">
          <HugeiconsIcon icon={QrCodeIcon} size={28} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium group-hover:text-primary group-hover:underline">{ticket.eventTitle}</p>
          <p className="text-sm text-muted-foreground">
            {formatEventWhen(ticket.startsAt)} · {ticket.venue}
          </p>
          <p className="mt-0.5 font-mono text-xs text-muted-foreground">{ticket.code}</p>
        </div>
      </Link>
    </li>
  );
}
