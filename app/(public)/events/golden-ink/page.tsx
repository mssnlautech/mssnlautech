import type { Metadata } from "next";
import Link from "next/link";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Alert02Icon,
  Award01Icon,
  Calendar03Icon,
  Certificate01Icon,
  CheckmarkCircle02Icon,
  QuillWrite01Icon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";
import { GoldenInkActions } from "@/components/site/golden-ink-actions";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { PageHero } from "@/components/site/page-hero";
import { goldenInk, goldenInkPath, goldenInkResults, goldenInkStage, goldenInkVerifyPath } from "@/lib/content/golden-ink";

export const metadata: Metadata = {
  title: goldenInk.name,
  description: `${goldenInk.tagline} An essay competition for LAUTECH Muslim students, with prizes up to ${goldenInk.prizes[0].amount}. Deadline: ${goldenInk.deadlineLabel}.`,
  alternates: { canonical: goldenInkPath },
};

// What the Google Form asks for, so entrants have everything ready before they open it.
const formFields = [
  "Full name",
  "Student level",
  "Matric number",
  "Email address (one you check: updates and your certificate go here)",
  "The question you chose",
  "Your final essay (upload)",
  "Your first draft (upload)",
];

export default function GoldenInkPage() {
  const showResults = goldenInkStage === "results" && goldenInkResults.length > 0;

  return (
    <>
      <PageHero
        eyebrow="Essay competition"
        title={goldenInk.name}
        description={`${goldenInk.tagline} Open to all LAUTECH Muslim students. Win up to ${goldenInk.prizes[0].amount}.`}
        back={{ href: "/events", label: "All events" }}
      >
        <p className="mt-6 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-sm font-medium">
          <HugeiconsIcon icon={Calendar03Icon} size={16} className="text-brand-lime" />
          Deadline: {goldenInk.deadlineLabel}
        </p>
        <GoldenInkActions className="mt-6" />
      </PageHero>

      {showResults && (
        <section aria-labelledby="results-heading" className="mx-auto max-w-6xl px-4 pt-14">
          <h2 id="results-heading" className="font-heading text-3xl font-semibold text-primary">
            Final rankings
          </h2>
          <div className="mt-6 overflow-x-auto rounded-xl ring-1 ring-foreground/10">
            <table className="w-full text-left">
              <thead className="bg-brand-tint text-sm text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Rank</th>
                  <th scope="col" className="px-4 py-3 font-medium">Name</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Score</th>
                </tr>
              </thead>
              <tbody>
                {goldenInkResults.map((r) => (
                  <tr key={r.rank} className="border-t">
                    <td className="px-4 py-3 font-heading font-semibold text-primary">{r.rank}</td>
                    <td className="px-4 py-3">{r.name}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{r.score}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="mx-auto grid max-w-6xl gap-12 px-4 py-14 lg:grid-cols-[1fr_340px]">
        <div className="space-y-14">
          <Block icon={QuillWrite01Icon} title="What is this?">
            <p>{goldenInk.summary}</p>
          </Block>

          <Block icon={UserGroupIcon} title="Who can enter?">
            <p>{goldenInk.eligibility}</p>
          </Block>

          <Block title="The questions" note="Pick only one.">
            <ol className="space-y-4">
              {goldenInk.questions.map((q, i) => (
                <li key={q} className="flex gap-4 rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10">
                  <span className="font-heading text-3xl font-semibold leading-none text-brand-green">{i + 1}</span>
                  <span className="text-foreground">{q}</span>
                </li>
              ))}
            </ol>
          </Block>

          <Block title="Rules">
            <ul className="space-y-3">
              {goldenInk.rules.map((r) => (
                <li key={r} className="flex gap-3">
                  <HugeiconsIcon icon={CheckmarkCircle02Icon} size={20} className="mt-1 shrink-0 text-brand-green" />
                  {r}
                </li>
              ))}
            </ul>
            <div className="mt-6 rounded-xl border-l-4 border-brand-green bg-brand-tint p-5">
              <p className="flex items-center gap-2 font-heading text-lg font-semibold text-primary">
                <HugeiconsIcon icon={Alert02Icon} size={20} />
                What counts as a first draft?
              </p>
              <p className="mt-2">{goldenInk.firstDraft}</p>
            </div>
          </Block>

          <Block icon={Award01Icon} title="How are essays judged?">
            <ul className="space-y-3">
              {goldenInk.judging.map((j) => (
                <li key={j} className="flex gap-3">
                  <HugeiconsIcon icon={CheckmarkCircle02Icon} size={20} className="mt-1 shrink-0 text-brand-green" />
                  {j}
                </li>
              ))}
            </ul>
          </Block>
        </div>

        <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-xl bg-card p-6 shadow-xs ring-1 ring-foreground/10">
            <h2 className="font-heading text-lg font-semibold text-primary">Prizes</h2>
            <ol className="mt-4 space-y-3">
              {goldenInk.prizes.map((p) => (
                <li key={p.place} className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">{p.place}</span>
                  <span className="font-heading text-xl font-semibold text-primary">{p.amount}</span>
                </li>
              ))}
            </ol>
            <p className="mt-4 border-t pt-4 text-sm text-muted-foreground">
              Every participant who submits receives a digital certificate by email.
            </p>
          </div>

          <div className="rounded-xl bg-card p-6 shadow-xs ring-1 ring-foreground/10">
            <h2 className="font-heading text-lg font-semibold text-primary">Have these ready</h2>
            <p className="mt-1 text-sm text-muted-foreground">The submission form asks for:</p>
            <ul className="mt-3 space-y-1.5 text-sm">
              {formFields.map((f) => (
                <li key={f} className="flex gap-2">
                  <span aria-hidden className="text-brand-green">•</span>
                  {f}
                </li>
              ))}
            </ul>
          </div>

          <Link
            href={goldenInkVerifyPath}
            className="flex items-center gap-3 rounded-xl bg-card p-6 shadow-xs ring-1 ring-foreground/10 transition hover:ring-primary/40"
          >
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-tint text-primary">
              <HugeiconsIcon icon={Certificate01Icon} size={20} />
            </span>
            <span>
              <span className="block font-medium text-primary">Verify a certificate</span>
              <span className="block text-sm text-muted-foreground">Check a Golden Ink certificate ID</span>
            </span>
          </Link>
        </aside>
      </div>

      <section aria-labelledby="submit-heading" className="mx-auto max-w-6xl px-4 pb-14 sm:pb-20">
        <div className="relative isolate overflow-hidden rounded-2xl bg-brand-deep p-8 text-white sm:p-12">
          <HeroBackdrop size="card" />
          <h2 id="submit-heading" className="font-heading text-3xl font-semibold sm:text-4xl">
            {goldenInk.tagline}
          </h2>
          <p className="mt-3 max-w-2xl text-lg text-white/80">
            Submit before {goldenInk.deadlineLabel}. {goldenInk.updates}
          </p>
          <GoldenInkActions className="mt-8" />
        </div>
      </section>
    </>
  );
}

function Block({ icon, title, note, children }: { icon?: IconSvgElement; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="flex items-center gap-3 font-heading text-2xl font-semibold text-primary sm:text-3xl">
        {icon && <HugeiconsIcon icon={icon} size={26} className="shrink-0 text-brand-green" />}
        {title}
      </h2>
      {note && <p className="mt-1 font-medium text-brand-green">{note}</p>}
      <div className="mt-5 text-lg leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}
