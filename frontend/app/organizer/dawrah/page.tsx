import type { Metadata } from "next";
import Link from "next/link";
import { DawrahAdminClient, type DawrahAdminOverview } from "@/components/portal/dawrah-admin";
import { SessionRefresh } from "@/components/portal/session-refresh";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { PortalPageHeader } from "@/components/portal/page-header";
import { buttonVariants } from "@/components/ui/button";
import { organizerHomeFor } from "@/lib/auth/organizer-tools";
import { DAWRAH_ORGANIZER_ACCESS_PATH, DAWRAH_ORGANIZER_EXAM_PATH, DAWRAH_ORGANIZER_PATH, ORGANIZER_HOME_PATH, redirectToLogin, requireMember } from "@/lib/auth/session";
import { backendGet } from "@/lib/backend";
import { dawrahPath } from "@/lib/content/dawrah";
import { features } from "@/lib/features";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Dawrah organizer", robots: { index: false, follow: false } };

export default async function DawrahOrganizerPage() {
  const member = await requireMember(DAWRAH_ORGANIZER_PATH);
  const res = await backendGet<DawrahAdminOverview>("/api/admin/dawrah");
  if (!res.ok) {
    if (res.status === 401) return redirectToLogin(DAWRAH_ORGANIZER_PATH);
    if (res.status === 403) {
      return (
        <main className="mx-auto min-h-dvh max-w-3xl px-4 py-12 sm:px-8">
          <div className="rounded-2xl bg-card p-8 shadow-sm ring-1 ring-foreground/10">
            <h1 className="font-heading text-2xl font-semibold text-primary">Organizer access needed</h1>
            <p className="mt-3 text-muted-foreground">
              This account doesn&apos;t have Dawrah organizer access. Ask a Dawrah administrator to enable access for your account.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <SignOutButton className={cn(buttonVariants({ variant: "outline" }))} />
              <Link href={dawrahPath} className="text-sm font-medium text-primary hover:underline">
                Return to the Dawrah event page
              </Link>
            </div>
          </div>
        </main>
      );
    }
    throw new Error("The member service is unavailable right now.");
  }

  return (
    <main className="mx-auto min-h-dvh max-w-7xl px-4 py-8 sm:px-8">
      <SessionRefresh />
      <PortalPageHeader
        title="Dawrah attendance"
        description="Manage daily check-in, attendance records, and certificates from this page."
      >
        <div className="flex flex-wrap gap-2">
          <Link href={DAWRAH_ORGANIZER_EXAM_PATH} className={cn(buttonVariants({ size: "lg" }), "h-10 px-4")}>
            Exam (CBT)
          </Link>
          {member.roles.includes("super_admin") && (
            <Link href={DAWRAH_ORGANIZER_ACCESS_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
              Manage organizer access
            </Link>
          )}
          <a href="/api/admin/dawrah/export.csv?filter=eligible" download className={cn(buttonVariants({ size: "lg" }), "h-10 px-4")}>
            Export eligible CSV
          </a>
          <a
            href="/api/admin/dawrah/export.csv?filter=all"
            download
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}
          >
            Export all CSV
          </a>
          {organizerHomeFor(member.roles, features.memberPortal).length > 1 && (
            <Link href={ORGANIZER_HOME_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
              All organizer tools
            </Link>
          )}
          <SignOutButton className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "h-10 px-4")} />
        </div>
      </PortalPageHeader>

      <section className="mb-8 rounded-xl bg-brand-tint p-5" aria-labelledby="organizer-guide">
        <h2 id="organizer-guide" className="font-heading text-lg font-semibold text-primary">
          Quick guide
        </h2>
        <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-muted-foreground">
          <li>Enter a short code for the day, then choose “Save &amp; open”.</li>
          <li>
            Share the code with attendees so they can check in on the{" "}
            <Link href={dawrahPath} className="font-medium text-primary underline">
              public Dawrah page
            </Link>
            .
          </li>
          <li>When check-in is over, choose “Close check-in”. You can also import or manually add attendance below.</li>
        </ol>
      </section>

      <DawrahAdminClient initialData={res.data} />
    </main>
  );
}
