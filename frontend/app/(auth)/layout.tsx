import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon, CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { Logo } from "@/components/site/logo";
import { heroVerse } from "@/lib/content/home";
import { features } from "@/lib/features";
import { PATHNAME_HEADER } from "@/lib/backend-headers";

const portalBenefits = [
  "Practise with timed CBT tutorials and Madrasah tests",
  "Register for events and keep your QR tickets",
  "Pay dues and download your receipts",
  "Plan your GPA and track your progress",
];

const organizerBenefits = [
  "Open or close attendance for each Dawrah day",
  "See attendee and certificate eligibility totals",
  "Read and download every Golden Ink essay entry",
  "Export records as a spreadsheet",
];

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const pathname = (await headers()).get(PATHNAME_HEADER);
  // With the portal off, these stay up for organizers: sign-up gives an account with no access until a
  // super admin grants it at /organizer/dawrah/access or /organizer/golden-ink/access.
  if (!features.memberPortal && !["/login", "/register", "/forgot-password", "/reset-password"].includes(pathname ?? "")) notFound();

  const benefits = features.memberPortal ? portalBenefits : organizerBenefits;

  return (
    <div className="grid min-h-dvh flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <aside className="relative isolate hidden flex-col justify-between overflow-hidden bg-brand-deep p-12 text-white lg:flex">
        <HeroBackdrop size="compact" />
        <Logo tone="light" className="h-12" />

        <div>
          <p lang="ar" dir="rtl" className="w-fit font-arabic text-3xl leading-loose text-brand-neon">
            {heroVerse.arabic}
          </p>
          <p className="mt-1 text-sm text-white/70">
            {heroVerse.translation} <span className="text-white/50">({heroVerse.reference})</span>
          </p>

          <h2 className="mt-10 max-w-md font-heading text-4xl font-semibold leading-tight">
            {features.memberPortal ? "Your MSSN LAUTECH member portal" : "Organizer dashboard"}
          </h2>
          <ul className="mt-8 space-y-4">
            {benefits.map((b) => (
              <li key={b} className="flex gap-3 text-white/85">
                <HugeiconsIcon icon={CheckmarkCircle02Icon} size={22} className="shrink-0 text-brand-lime" />
                {b}
              </li>
            ))}
          </ul>
        </div>

        <p className="text-sm text-white/60">Muslim Students&apos; Society of Nigeria, LAUTECH Branch</p>
      </aside>

      <div className="flex flex-col">
        <header className="flex h-16 items-center justify-between px-4 sm:px-8">
          <Logo className="h-9 lg:invisible" />
          <Link href="/" className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-primary">
            <HugeiconsIcon icon={ArrowLeft01Icon} size={16} />
            Back to site
          </Link>
        </header>
        <main className="flex flex-1 items-start justify-center px-4 pt-6 pb-16 sm:items-center sm:px-8 sm:pt-0">
          <div className="w-full max-w-md">{children}</div>
        </main>
      </div>
    </div>
  );
}
