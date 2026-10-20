import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { Mail01Icon } from "@hugeicons/core-free-icons";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { LaunchCountdown } from "@/components/site/launch-countdown";
import { Logo } from "@/components/site/logo";
import { socialIcons } from "@/components/site/site-footer";
import { launch } from "@/lib/content/launch";
import { heroVerse } from "@/lib/content/home";
import { features } from "@/lib/features";
import { TIME_ZONE, formatTime } from "@/lib/format";
import { contact, socials } from "@/lib/site";

const launchDate = new Intl.DateTimeFormat("en-NG", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: TIME_ZONE,
}).format(new Date(launch.at));

export const metadata: Metadata = {
  title: { absolute: "MSSN LAUTECH — Coming soon" },
  description: `The Muslim Students' Society of Nigeria, LAUTECH Branch is opening its new website on ${launchDate}.`,
  // While the swap is on, this page is what visitors get at "/", so that is the address to index.
  alternates: { canonical: "/" },
};

/**
 * Shown at "/" instead of the home page until launch (the rewrite is in next.config.ts).
 * Standalone on purpose: no site header, footer or countdown bar. Turn it off by setting
 * NEXT_PUBLIC_COMING_SOON=false and redeploying; the home page is untouched underneath.
 */
export default function ComingSoonPage() {
  if (!features.comingSoon) notFound();

  const linkedSocials = socials.filter((s) => s.url);

  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-brand-deep text-white">
      <HeroBackdrop />

      <header className="mx-auto w-full max-w-6xl px-4 pt-6 sm:pt-8">
        <Logo tone="light" preload className="h-12 sm:h-14" />
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-4 py-12 text-center">
        <figure className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-700">
          <blockquote lang="ar" dir="rtl" className="mx-auto w-fit font-arabic text-3xl leading-loose text-brand-neon sm:text-4xl">
            {heroVerse.arabic}
          </blockquote>
          <figcaption className="mt-1 text-sm text-white/75">
            {heroVerse.translation} <span className="text-white/50">— {heroVerse.reference}</span>
          </figcaption>
        </figure>

        <p className="mt-10 text-sm font-medium uppercase tracking-widest text-brand-lime">Coming soon</p>
        <h1 className="mt-3 font-heading text-4xl font-semibold leading-[1.1] sm:text-6xl">Our new home on the web is almost ready</h1>
        <p className="mt-5 max-w-xl text-lg text-white/80">
          The Muslim Students&apos; Society of Nigeria, LAUTECH Branch is opening its new website: news, events, welfare and
          learning for Muslim students, all in one place.
        </p>

        <div className="mt-10 w-full max-w-xl">
          <LaunchCountdown target={launch.at} title="the website opens" />
        </div>
        <p className="mt-5 text-white/80">
          Opening <time dateTime={launch.at} className="font-semibold text-white">{launchDate}</time> at{" "}
          {formatTime(new Date(launch.at))} (WAT)
        </p>

        <div className="mt-12 flex flex-col items-center gap-5">
          {linkedSocials.length > 0 && (
            <>
              <p className="text-sm font-medium uppercase tracking-widest text-brand-lime">Follow us for updates</p>
              <ul className="flex flex-wrap justify-center gap-3">
                {linkedSocials.map((s) => {
                  const { icon, label } = socialIcons[s.network];
                  return (
                    <li key={s.network}>
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`MSSN LAUTECH on ${label}`}
                        className="inline-flex h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-medium text-white transition hover:bg-brand-lime hover:text-brand-deep"
                      >
                        <HugeiconsIcon icon={icon} size={20} />
                        {label}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {contact.email && (
            <a href={`mailto:${contact.email}`} className="inline-flex items-center gap-2 text-sm text-white/80 hover:text-white">
              <HugeiconsIcon icon={Mail01Icon} size={18} />
              {contact.email}
            </a>
          )}
        </div>
      </main>

      <footer className="border-t border-white/10 py-5 text-center text-xs text-white/60">
        © {new Date().getFullYear()} MSSN LAUTECH · ICT &amp; Media Directorate
      </footer>
    </div>
  );
}
