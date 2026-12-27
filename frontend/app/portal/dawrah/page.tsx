import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DawrahAdminClient, type DawrahAdminOverview } from "@/components/portal/dawrah-admin";
import { PortalPageHeader } from "@/components/portal/page-header";
import { buttonVariants } from "@/components/ui/button";
import { DAWRAH_ORGANIZER_EXAM_PATH, redirectToLogin, requirePortalMember } from "@/lib/auth/session";
import { backendGet } from "@/lib/backend";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Dawrah attendance", robots: { index: false } };

/**
 * Organisers' view of Dawrah attendance: open/close daily check-in codes, import Day 1 CSVs,
 * manually toggle attendance, and export all or certificate-eligible (2+ of 3 days) attendees.
 * The backend enforces DAWRAH_ADMIN_ROLES; everyone else gets a 404.
 */
export default async function PortalDawrahPage() {
  await requirePortalMember("/portal/dawrah");
  const res = await backendGet<DawrahAdminOverview>("/api/admin/dawrah");
  if (!res.ok) {
    if (res.status === 401) return redirectToLogin("/portal/dawrah");
    if (res.status === 403) notFound();
    throw new Error("The member service is unavailable right now.");
  }

  return (
    <>
      <PortalPageHeader
        title="Dawrah attendance"
        description={`${res.data.stats.totalAttendees} attendee(s) · ${res.data.stats.eligibleCount} eligible for certificates (${res.data.stats.minDays ?? 2}+ days).`}
      >
        <div className="flex flex-wrap gap-2">
          <a href={DAWRAH_ORGANIZER_EXAM_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
            Exam (CBT)
          </a>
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
        </div>
      </PortalPageHeader>

      <DawrahAdminClient initialData={res.data} />
    </>
  );
}
