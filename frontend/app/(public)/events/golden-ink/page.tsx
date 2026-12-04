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
  WhatsappIcon,
} from "@hugeicons/core-free-icons";
import { GoldenInkActions } from "@/components/site/golden-ink-actions";
import { GoldenInkSubmit } from "@/components/site/golden-ink-form";
import { PageHero } from "@/components/site/page-hero";
import { goldenInk, goldenInkPath, goldenInkResults, goldenInkStage, goldenInkVerifyPath } from "@/lib/content/golden-ink";

export const metadata: Metadata = {
  title: goldenInk.name,
  description: `${goldenInk.tagline} An essay competition for LAUTECH Muslim students, with prizes for the top three in each category. Deadline: ${goldenInk.deadlineLabel}.`,
  alternates: { canonical: goldenInkPath },
};

const formFields = [
  "Full name",
  "Matric number",
  "Email address (one you check: your certificate goes here)",
  "Your category: Freshers or Main",
  "The question you chose",
  "Your essay (PDF or Word)",
];

export default function GoldenInkPage() {
  const showResults = goldenInkStage === "results" && goldenInkResults.length > 0;

  return (
    <>
      <PageHero
        eyebrow="Essay competition"
        title={goldenInk.name}
        description={`${goldenInk.tagline} Open to all LAUTECH Muslim students, with prizes for the top three in each category.`}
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
          <div className="mt-6 grid gap-8 lg:grid-cols-2">
            {goldenInk.categories.map((c) => {
              const rows = goldenInkResults.filter((r) => r.category === c.id).sort((a, b) => a.rank - b.rank);
              if (rows.length === 0) return null;
              return (
                <div key={c.id} className="overflow-x-auto rounded-xl ring-1 ring-foreground/10">
                  <table className="w-full text-left">
                    <caption className="bg-brand-tint px-4 pt-4 text-left font-heading text-lg font-semibold text-primary">
                      {c.name}
                    </caption>
                    <thead className="bg-brand-tint text-sm text-muted-foreground">
                      <tr>
                        <th scope="col" className="px-4 py-3 font-medium">Rank</th>
                        <th scope="col" className="px-4 py-3 font-medium">Name</th>
                        <th scope="col" className="px-4 py-3 text-right font-medium">Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.rank} className="border-t">
                          <td className="px-4 py-3 font-heading font-semibold text-primary">{r.rank}</td>
                          <td className="px-4 py-3">{r.name}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{r.score}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })}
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
            <ul className="mt-4 space-y-3">
              {goldenInk.categories.map((c) => (
                <li key={c.id} className="flex gap-3">
                  <HugeiconsIcon icon={CheckmarkCircle02Icon} size={20} className="mt-1 shrink-0 text-brand-green" />
                  {c.entry}
                </li>
              ))}
            </ul>
          </Block>

          <Block title="The questions" note="Pick only one, from your own category.">
            <div className="space-y-8">
              {goldenInk.categories.map((c) => (
                <section key={c.id} aria-labelledby={`questions-${c.id}`}>
                  <h3 id={`questions-${c.id}`} className="flex flex-wrap items-baseline gap-x-3 font-heading text-xl font-semibold text-primary">
                    {c.name}
                    <span className="font-sans text-sm font-medium text-muted-foreground">{c.who}</span>
                  </h3>
                  <ol className="mt-4 space-y-4">
                    {c.questions.map((q, i) => (
                      <li key={q} className="flex gap-4 rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10">
                        <span className="font-heading text-3xl font-semibold leading-none text-brand-green">{i + 1}</span>
                        <span className="text-foreground">{q}</span>
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
            </div>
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
                AI policy
              </p>
              <ul className="mt-2 space-y-1.5">
                {goldenInk.aiPolicy.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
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
            <p className="mt-3 flex gap-3">
              <HugeiconsIcon icon={Award01Icon} size={20} className="mt-0.5 shrink-0 text-brand-green" />
              {goldenInk.prizes}
            </p>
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

          <a
            href={goldenInk.whatsAppGroupUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 rounded-xl bg-card p-6 shadow-xs ring-1 ring-foreground/10 transition hover:ring-primary/40"
          >
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-tint text-primary">
              <HugeiconsIcon icon={WhatsappIcon} size={20} />
            </span>
            <span>
              <span className="block font-medium text-primary">Stay updated</span>
              <span className="block text-sm text-muted-foreground">Join the Golden Ink WhatsApp group</span>
            </span>
          </a>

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

      <section id="submit" aria-labelledby="submit-heading" className="scroll-mt-24 bg-brand-tint/60">
        <div className="mx-auto max-w-3xl px-4 py-14 sm:py-20">
          <h2 id="submit-heading" className="font-heading text-3xl font-semibold text-primary sm:text-4xl">
            Submit your essay
          </h2>
          <p className="mt-3 mb-8 text-lg text-muted-foreground">
            Submit before {goldenInk.deadlineLabel}. Read the rules and the AI policy above first: you can only submit once.
          </p>
          <GoldenInkSubmit />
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
