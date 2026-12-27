import type { Metadata } from "next";
import Link from "next/link";
import { LibraryBrowser } from "@/components/portal/library-browser";
import { PortalPageHeader } from "@/components/portal/page-header";
import { buttonVariants } from "@/components/ui/button";
import { redirectToLogin, requirePortalMember } from "@/lib/auth/session";
import { backendGet } from "@/lib/backend";
import { LIBRARY_MINE_PATH, LIBRARY_PATH, LIBRARY_SHARE_PATH, type LibraryAllowance, type LibraryCourse, type LibraryPage } from "@/lib/library";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Library" };

export default async function LibraryPage() {
  const member = await requirePortalMember(LIBRARY_PATH);
  const [list, courses, allowance] = await Promise.all([
    backendGet<LibraryPage>("/api/library/materials"),
    backendGet<{ courses: LibraryCourse[] }>("/api/library/courses"),
    backendGet<LibraryAllowance>("/api/library/allowance"),
  ]);
  if (allowance.status === 401) return redirectToLogin(LIBRARY_PATH);
  if (!list.ok || !courses.ok || !allowance.ok) throw new Error("The library is unavailable right now.");
  const verified = member.verificationStatus === "verified";

  return (
    <>
      <PortalPageHeader
        title="Library"
        description="Lecture notes, slides, past questions and assignments shared by members, checked by the Academic directorate."
      >
        <div className="flex flex-wrap gap-2">
          {verified && (
            <Link href={LIBRARY_SHARE_PATH} className={cn(buttonVariants({ size: "lg" }), "h-10 px-4")}>
              Share a material
            </Link>
          )}
          <Link href={LIBRARY_MINE_PATH} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}>
            My uploads
          </Link>
        </div>
      </PortalPageHeader>
      <LibraryBrowser initial={list.data} courses={courses.data.courses} initialAllowance={allowance.data} canShare={verified} />
    </>
  );
}
