import type { Metadata } from "next";
import { GpaPlanner } from "@/components/portal/gpa-planner";
import { GpaEyeToggle } from "@/components/portal/gpa-privacy";
import { PortalPageHeader } from "@/components/portal/page-header";
import { getGpa } from "@/lib/portal/data";
import { requirePortalMember } from "@/lib/auth/session";

export const metadata: Metadata = { title: "GPA planner" };

export default async function GpaPage() {
  await requirePortalMember("/portal/gpa");
  const gpa = await getGpa();

  return (
    <>
      <PortalPageHeader
        title="GPA planner"
        description="Add this semester's courses and the grades you expect to see your semester GPA, new CGPA and what it takes to hit your target."
      >
        <GpaEyeToggle className="size-10 ring-1 ring-foreground/10" />
      </PortalPageHeader>
      <GpaPlanner
        previousCgpa={gpa.cgpa}
        previousUnits={gpa.unitsCompleted}
        target={gpa.target}
        courses={gpa.planner?.courses ?? null}
        savedAt={gpa.updatedAt}
      />
    </>
  );
}
