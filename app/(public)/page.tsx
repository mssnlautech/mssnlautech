import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { ContentCard } from "@/components/site/content-card";
import { ProgramsGrid } from "@/components/site/programs-grid";
import { PostCard } from "@/components/site/post-card";
import { HeroSlider } from "@/components/site/hero-slider";
import { PrayerTimesCard } from "@/components/site/prayer-times";
import { Section } from "@/components/site/section";
import { buttonVariants } from "@/components/ui/button";
import { directorateIcons } from "@/lib/content/directorate-icons";
import { directorates } from "@/lib/content/directorates";
import { about, heroSlides, heroVerse } from "@/lib/content/home";
import { getPosts } from "@/lib/content/press";
import { cn } from "@/lib/utils";

export default async function HomePage() {
  const latestNews = (await getPosts()).slice(0, 3);

  return (
    <>
      <HeroSlider slides={heroSlides} verse={heroVerse} />

      {/* About strip, with the prayer times card lifted over the hero on large screens */}
      <div className="mx-auto grid max-w-6xl gap-10 px-4 pt-12 lg:grid-cols-[1fr_360px] lg:pt-0">
        <section aria-labelledby="about-heading" className="lg:pt-16">
          <p className="text-sm font-medium uppercase tracking-widest text-brand-green">Who we are</p>
          <h2 id="about-heading" className="mt-1 font-heading text-3xl font-semibold text-primary sm:text-4xl">
            About MSSN LAUTECH
          </h2>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">{about}</p>
          <Link href="/about" className={cn(buttonVariants({ size: "lg" }), "mt-7 h-11 px-6 text-base")}>
            Read more
            <HugeiconsIcon icon={ArrowRight01Icon} data-icon="inline-end" />
          </Link>
        </section>
        <PrayerTimesCard className="relative z-10 lg:-mt-24" />
      </div>

      <Section id="programs" eyebrow="What we do" title="Programmes & activities">
        <ProgramsGrid />
      </Section>

      <div className="bg-brand-tint">
        <Section
          id="directorates"
          eyebrow="How we serve"
          title="Our directorates"
          link={{ href: "/directorate", label: "All directorates" }}
        >
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {directorates.map((d) => (
              <ContentCard
                key={d.slug}
                media={
                  d.image
                    ? { kind: "image", ...d.image }
                    : { kind: "placeholder", icon: directorateIcons[d.icon] }
                }
                title={d.name}
                description={d.summary}
                href={`/directorate/${d.slug}`}
              />
            ))}
          </div>
        </Section>
      </div>

      {/* Giving banner — stub until the payment gateway (PRD §3.4) is live */}
      <section aria-labelledby="giving-heading" className="mx-auto max-w-6xl px-4 pt-14 sm:pt-20">
        <div className="flex flex-col gap-6 rounded-2xl bg-brand-lime p-8 text-brand-deep sm:p-12 md:flex-row md:items-center md:justify-between">
          <div className="max-w-xl">
            <h2 id="giving-heading" className="font-heading text-3xl font-semibold sm:text-4xl">
              Support the society
            </h2>
            <p className="mt-3 text-lg">
              Your Sadaqah, Zakat and dues fund welfare, Da&apos;wah and learning for Muslim students at LAUTECH.
            </p>
          </div>
          <span
            aria-disabled="true"
            className={cn(buttonVariants({ size: "lg" }), "h-11 cursor-not-allowed px-6 text-base opacity-80")}
          >
            Online giving coming soon
          </span>
        </div>
      </section>

      <Section id="news" eyebrow="MSSN Press" title="News & updates" link={{ href: "/press", label: "All news" }}>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {latestNews.map((post) => (
            <PostCard key={post.slug} post={post} />
          ))}
        </div>
      </Section>
    </>
  );
}
