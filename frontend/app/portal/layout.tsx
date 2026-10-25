import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon, InformationCircleIcon } from "@hugeicons/core-free-icons";
import { PortalBottomNav, PortalMobileMenu, PortalSidebar } from "@/components/portal/portal-nav";
import { Logo } from "@/components/site/logo";
import { features } from "@/lib/features";
import { SessionRefresh } from "@/components/portal/session-refresh";
import { requireMember } from "@/lib/auth/session";
import { IS_PREVIEW } from "@/lib/portal/data";

export const metadata: Metadata = {
  title: { default: "Member portal", template: "%s · Member portal" },
  robots: { index: false, follow: false },
};

export default async function PortalLayout({ children }: LayoutProps<"/portal">) {
  // Not released yet: every /portal page 404s (see lib/features.ts).
  if (!features.memberPortal) notFound();
  // Signed out: to /login. Every page checks again, since layouts don't re-render on navigation.
  const member = await requireMember();
  const initials = member.fullName
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("");
  const memberMeta = `${member.level} Level · ${member.department}`;

  return (
    <div className="flex min-h-dvh flex-1 bg-muted">
      <PortalSidebar memberName={member.fullName} memberMeta={memberMeta} />

      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-border bg-card/95 px-4 backdrop-blur lg:px-8">
          <div className="flex items-center gap-2 lg:hidden">
            <PortalMobileMenu memberName={member.fullName} memberMeta={memberMeta} />
            <Logo className="h-8" />
          </div>
          <Link
            href="/"
            className="hidden items-center gap-1 text-sm font-medium text-muted-foreground hover:text-primary lg:inline-flex"
          >
            <HugeiconsIcon icon={ArrowLeft01Icon} size={16} />
            Back to site
          </Link>
          <span
            aria-label={member.fullName}
            className="grid size-9 place-items-center rounded-full bg-brand-deep font-heading text-sm font-semibold text-brand-lime"
          >
            {initials}
          </span>
        </header>

        {member.verificationStatus !== "verified" && (
          <div role="note" className="flex items-center gap-2 border-b border-border bg-brand-tint px-4 py-2 text-sm text-primary lg:px-8">
            <HugeiconsIcon icon={InformationCircleIcon} size={18} className="shrink-0" />
            <span>
              <strong className="font-semibold">Membership not confirmed yet.</strong> An executive will confirm your matric number. Until then, dues, tests and hostel requests stay locked.
            </span>
          </div>
        )}
        {IS_PREVIEW && (
          <div role="note" className="flex items-center gap-2 border-b border-brand-lime/60 bg-brand-lime/30 px-4 py-2 text-sm text-brand-deep lg:px-8">
            <HugeiconsIcon icon={InformationCircleIcon} size={18} className="shrink-0" />
            <span>
              <strong className="font-semibold">Preview.</strong> Dues, tests, tickets and GPA show sample data until those features launch.
            </span>
          </div>
        )}
        <SessionRefresh />

        <main className="flex-1 px-4 pt-6 pb-28 lg:px-8 lg:pb-12">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>

      <PortalBottomNav />
    </div>
  );
}
