import type { Metadata } from "next";
import Link from "next/link";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  ArrowRight01Icon,
  BookOpen01Icon,
  EyeIcon,
  FavouriteIcon,
  HandHelpingIcon,
  Mosque01Icon,
  Target02Icon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";
import { ContentCard } from "@/components/site/content-card";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { ProgramsGrid } from "@/components/site/programs-grid";
import { PageHero } from "@/components/site/page-hero";
import { Section } from "@/components/site/section";
import { buttonVariants } from "@/components/ui/button";
import { aboutPage } from "@/lib/content/about";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "About",
  description: "Who we are: the mission, vision and values of MSSN LAUTECH.",
  alternates: { canonical: "/about" },
};

const valueIcons: IconSvgElement[] = [Mosque01Icon, BookOpen01Icon, HandHelpingIcon, UserGroupIcon];

export default function AboutPage() {
  return (
    <>
      <PageHero eyebrow="Who we are" title="About MSSN LAUTECH" />

      <div className="mx-auto grid max-w-6xl gap-12 px-4 py-14 sm:py-20 lg:grid-cols-[1fr_1fr]">
        <div className="space-y-5 text-lg leading-relaxed text-muted-foreground">
          {aboutPage.intro.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
        <div className="grid gap-5">
          <Statement icon={Target02Icon} title="Our mission" text={aboutPage.mission} />
          <Statement icon={EyeIcon} title="Our vision" text={aboutPage.vision} />
        </div>
      </div>

      <div className="bg-brand-tint">
        <Section id="values" eyebrow="What guides us" title="Our values">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {aboutPage.values.map((v, i) => (
              <ContentCard key={v.title} media={{ kind: "icon", icon: valueIcons[i] ?? FavouriteIcon }} title={v.title} description={v.text} />
            ))}
          </div>
        </Section>
      </div>

      <Section id="programs" eyebrow="What we do" title="Programmes & activities">
        <ProgramsGrid />
      </Section>

      <section aria-labelledby="structure-heading" className="mx-auto max-w-6xl px-4 pb-20">
        <div className="relative isolate flex flex-col gap-6 overflow-hidden rounded-2xl bg-brand-deep p-8 text-white sm:p-12 md:flex-row md:items-center md:justify-between">
          <HeroBackdrop size="card" />
          <div className="max-w-xl">
            <h2 id="structure-heading" className="font-heading text-3xl font-semibold">How the society is run</h2>
            <p className="mt-3 text-white/80">
              Meet the executives who lead the society and the directorates that carry out its work.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/executives" className={cn(buttonVariants({ size: "lg" }), "h-11 bg-brand-lime px-5 text-base text-brand-deep hover:bg-brand-neon")}>
              Executives
            </Link>
            <Link
              href="/directorate"
              className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-11 border-white/40 bg-transparent px-5 text-base text-white hover:bg-white/10 hover:text-white")}
            >
              Directorates
              <HugeiconsIcon icon={ArrowRight01Icon} data-icon="inline-end" />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

function Statement({ icon, title, text }: { icon: IconSvgElement; title: string; text: string }) {
  return (
    <div className="rounded-xl border-l-4 border-brand-green bg-card p-6 shadow-xs ring-1 ring-foreground/10">
      <p className="flex items-center gap-2 font-heading text-lg font-semibold text-primary">
        <HugeiconsIcon icon={icon} size={20} />
        {title}
      </p>
      <p className="mt-2 leading-relaxed text-muted-foreground">{text}</p>
    </div>
  );
}
