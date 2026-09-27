import type { Metadata } from "next";
import { UserIcon } from "@hugeicons/core-free-icons";
import { ContentCard } from "@/components/site/content-card";
import { PageHero } from "@/components/site/page-hero";
import { Section } from "@/components/site/section";
import { MobileCarousel } from "@/components/site/mobile-carousel";
import { executiveGroups, type Executive } from "@/lib/content/executives";

export const metadata: Metadata = {
  title: "Executives",
  description: "The Central Executive Council, Faculty Amirs and Departmental Representatives of MSSN LAUTECH.",
};

export default function ExecutivesPage() {
  return (
    <>
      <PageHero
        eyebrow="Leadership"
        title="Executive directory"
        description="The officers serving MSSN LAUTECH this session, from the Central Executive Council to faculty and departmental representatives."
      />

      {executiveGroups.map((group) => (
        <Section key={group.id} id={group.id} title={group.title} className="pb-0 last:pb-20">
          <p className="-mt-4 mb-8 max-w-2xl text-muted-foreground">{group.description}</p>
          {group.members.length === 0 ? (
            <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
              The list for this session will be published soon.
            </p>
          ) : group.id === "central" ? (
            // A swipeable carousel on phones, so the council doesn't become one very long list.
            <MobileCarousel label={group.title} gridClassName="sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
              {group.members.map((m) => (
                <ExecutiveCard key={m.office} member={m} />
              ))}
            </MobileCarousel>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {group.members.map((m) => (
                <ExecutiveCard key={m.office} member={m} />
              ))}
            </div>
          )}
        </Section>
      ))}
    </>
  );
}

function ExecutiveCard({ member: m }: { member: Executive }) {
  return (
    <ContentCard
      mediaAspect="square"
      media={m.photo ? { kind: "image", ...m.photo } : { kind: "placeholder", icon: UserIcon }}
      eyebrow={m.office}
      title={m.name ?? "To be announced"}
      description={m.portfolio}
      href={m.directorate ? `/directorate/${m.directorate}` : undefined}
      meta={
        m.email && (
          <a href={`mailto:${m.email}`} className="relative z-10 text-primary hover:underline">
            {m.email}
          </a>
        )
      }
    />
  );
}
