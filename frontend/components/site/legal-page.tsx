import Link from "next/link";
import { PageHero } from "@/components/site/page-hero";
import type { LegalDoc } from "@/lib/content/legal";
import { formatDate } from "@/lib/format";
import { contact } from "@/lib/site";

/** Long-form policy page (Privacy, Terms) with an "On this page" index. */
export function LegalPage({ doc }: { doc: LegalDoc }) {
  return (
    <>
      <PageHero eyebrow="Legal" title={doc.title} description={doc.summary} />

      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:py-20 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="On this page" className="lg:sticky lg:top-24 lg:self-start">
          <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">On this page</p>
          <ol className="mt-3 flex flex-wrap gap-2 lg:flex-col lg:gap-1">
            {doc.sections.map((s) => (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  className="block rounded-md bg-brand-tint px-3 py-1.5 text-sm font-medium text-primary hover:underline lg:bg-transparent lg:px-2"
                >
                  {s.heading}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <article className="max-w-3xl">
          <p className="text-sm text-muted-foreground">Last updated {formatDate(doc.updated)}</p>
          {doc.sections.map((s) => (
            <section key={s.id} id={s.id} aria-labelledby={`${s.id}-heading`} className="mt-10 scroll-mt-24 first-of-type:mt-6">
              <h2 id={`${s.id}-heading`} className="font-heading text-2xl font-semibold text-primary">
                {s.heading}
              </h2>
              <div className="mt-3 space-y-3 text-lg leading-relaxed text-muted-foreground">
                {s.paragraphs?.map((p) => (
                  <p key={p}>{p}</p>
                ))}
                {s.bullets && (
                  <ul className="list-disc space-y-2 pl-6 marker:text-brand-green">
                    {s.bullets.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          ))}

          <section aria-labelledby="contact-heading" className="mt-12 rounded-xl bg-brand-tint p-6">
            <h2 id="contact-heading" className="font-heading text-xl font-semibold text-primary">
              Questions?
            </h2>
            <p className="mt-2 text-muted-foreground">
              Contact the General Secretary
              {contact.email ? (
                <>
                  {" "}
                  at{" "}
                  <a href={`mailto:${contact.email}`} className="font-medium text-primary hover:underline">
                    {contact.email}
                  </a>
                </>
              ) : (
                <>
                  {" "}
                  through the{" "}
                  <Link href="/executives" className="font-medium text-primary hover:underline">
                    Executives page
                  </Link>
                </>
              )}
              .
            </p>
          </section>
        </article>
      </div>
    </>
  );
}
