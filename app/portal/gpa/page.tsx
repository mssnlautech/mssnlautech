import type { Metadata } from "next";
import { GpaPlanner } from "@/components/portal/gpa-planner";
import { PortalPageHeader } from "@/components/portal/page-header";
import { getCurrentMember, getGpaSummary } from "@/lib/portal/data";

export const metadata: Metadata = { title: "GPA planner" };

export default async function GpaPage() {
  const member = await getCurrentMember();
  const gpa = await getGpaSummary(member);

  return (
    <>
      <PortalPageHeader
        title="GPA planner"
        description="Add this semester's courses and the grades you expect to see your semester GPA, new CGPA and what it takes to hit your target."
      />
      <GpaPlanner previousCgpa={gpa.cgpa} previousUnits={gpa.unitsCompleted} target={gpa.target} />
    </>
  );
}
