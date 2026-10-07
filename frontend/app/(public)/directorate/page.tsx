import type { Metadata } from "next";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { ContentCard } from "@/components/site/content-card";
import { PageHero } from "@/components/site/page-hero";
import { buttonVariants } from "@/components/ui/button";
import { directorateIcons } from "@/lib/content/directorate-icons";
import { directorates } from "@/lib/content/directorates";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Directorates",
  description: "The directorates that run MSSN LAUTECH's programmes and services.",
  alternates: { canonical: "/directorate" },
};

export default function DirectoratesPage() {
  return (
    <>
      <PageHero
        eyebrow="How we serve"
        title="Our directorates"
        description="Each directorate leads one part of the society's work, from Da'wah and welfare to media and publications."
      />
      <div className="mx-auto max-w-6xl px-4 py-14">
        <div className="flex justify-end">
          <Link href="/executives" className={cn(buttonVariants({ size: "lg" }), "h-11 px-6 text-base")}>
            List all executives
            <HugeiconsIcon icon={ArrowRight01Icon} data-icon="inline-end" />
          </Link>
        </div>
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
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
      </div>
    </>
  );
}
