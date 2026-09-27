import type { Metadata } from "next";
import { ContentCard } from "@/components/site/content-card";
import { PageHero } from "@/components/site/page-hero";
import { directorateIcons } from "@/lib/content/directorate-icons";
import { directorates } from "@/lib/content/directorates";

export const metadata: Metadata = {
  title: "Directorates",
  description: "The directorates that run MSSN LAUTECH's programmes and services.",
};

export default function DirectoratesPage() {
  return (
    <>
      <PageHero
        eyebrow="How we serve"
        title="Our directorates"
        description="Each directorate leads one part of the society's work, from Da'wah and welfare to media and publications."
      />
      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-14 sm:grid-cols-2 lg:grid-cols-3">
        {directorates.map((d) => (
          <ContentCard
            key={d.slug}
            media={d.image ? { kind: "image", ...d.image } : { kind: "placeholder", icon: directorateIcons[d.icon] }}
            title={d.name}
            description={d.summary}
            href={`/directorate/${d.slug}`}
          />
        ))}
      </div>
    </>
  );
}
