import type { Metadata } from "next";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { ContentCard } from "@/components/site/content-card";
import { CopyButton } from "@/components/site/copy-button";
import { JsonLd, organization } from "@/components/site/json-ld";
import { ProgramsGrid } from "@/components/site/programs-grid";
import { PostGrid } from "@/components/site/post-grid";
import { HeroSlider } from "@/components/site/hero-slider";
import { EloquenceBook } from "@/components/site/eloquence-book";
import { GoldenInkCta } from "@/components/site/golden-ink-cta";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { HostelCta } from "@/components/site/hostel-cta";
import { PrayerTimesCard } from "@/components/site/prayer-times";
import { RentalsCta } from "@/components/site/rentals-cta";
import { Section } from "@/components/site/section";
import { buttonVariants } from "@/components/ui/button";
import { directorateIcons } from "@/lib/content/directorate-icons";
import { directorates } from "@/lib/content/directorates";
import { goldenInkStage } from "@/lib/content/golden-ink";
import { about, heroSlides } from "@/lib/content/home";
import { getPosts } from "@/lib/content/press";
import { siteName, siteUrl } from "@/lib/site";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: { absolute: "MSSN LAUTECH — Muslim Students' Society of Nigeria, LAUTECH Branch" },
  alternates: { canonical: "/" },
};

const homeJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    organization,
    { "@type": "WebSite", name: siteName, url: siteUrl, publisher: { "@id": organization["@id"] } },
  ],
};

export default async function HomePage() {
  const latestNews = (await getPosts()).slice(0, 3);

  return (
    <>
      <JsonLd data={homeJsonLd} />
      <HeroSlider slides={heroSlides} />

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

      {/* Time-limited, so it sits above the evergreen sections while entries are open */}
      {goldenInkStage === "open" && (
        <div className="mx-auto max-w-6xl px-4 pt-14 sm:pt-20">
          <GoldenInkCta />
        </div>
      )}

      <div className="mx-auto max-w-6xl px-4 pt-14 sm:pt-20">
        <RentalsCta />
      </div>

      <Section id="programs" eyebrow="What we do" title="Programmes & activities">
        <ProgramsGrid />
      </Section>

      <div className="mx-auto max-w-6xl px-4 pb-14 sm:pb-20">
        <HostelCta />
      </div>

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

      <div className="mx-auto max-w-6xl px-4 pt-14 sm:pt-20">
        <EloquenceBook />
      </div>

      {/* TODO(payments): bank transfer only until the payment gateway is live. */}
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
          <div className="rounded-xl bg-white/70 p-6 md:min-w-72">
            <p className="text-sm font-medium uppercase tracking-widest text-brand-green">Account details</p>
            <dl className="mt-3 grid gap-3">
              <div>
                <dt className="text-sm opacity-80">Account number</dt>
                <dd className="flex items-center gap-3">
                  <span className="font-heading text-2xl font-semibold tabular-nums tracking-wide select-all">
                    0049538633
                  </span>
                  <CopyButton value="0049538633" label="Copy account number" />
                </dd>
              </div>
              <div>
                <dt className="text-sm opacity-80">Bank</dt>
                <dd className="font-medium">GT Bank</dd>
              </div>
              <div>
                <dt className="text-sm opacity-80">Account name</dt>
                <dd className="font-medium">MSSN LAUTECH</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* News sits on a deep-green panel so it stands out. A rounded panel, not a full-width
          band, so it doesn't merge into the deep-green footer below. */}
      <div className="px-4 pt-14 pb-14 sm:pt-20 sm:pb-20">
        <div className="relative isolate mx-auto max-w-6xl overflow-hidden rounded-3xl bg-brand-deep">
          <HeroBackdrop size="compact" />
          <Section
            id="news"
            tone="dark"
            eyebrow="MSSN Press"
            title="News & updates"
            link={{ href: "/press", label: "All news" }}
            className="px-5 py-12 sm:px-10 sm:py-14"
          >
            <PostGrid posts={latestNews} />
          </Section>
        </div>
      </div>
    </>
  );
}
