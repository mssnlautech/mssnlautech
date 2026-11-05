import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { CheckmarkCircle02Icon, UserIcon } from "@hugeicons/core-free-icons";
import { EloquenceCta } from "@/components/site/eloquence-cta";
import { HostelCta } from "@/components/site/hostel-cta";
import { PageHero } from "@/components/site/page-hero";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { directorateIcons } from "@/lib/content/directorate-icons";
import { directorates, getDirectorate } from "@/lib/content/directorates";
import { directorateLeads, displayName } from "@/lib/content/executives";

export function generateStaticParams() {
  return directorates.map((d) => ({ slug: d.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: PageProps<"/directorate/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const d = getDirectorate(slug);
  return d ? { title: `${d.name} Directorate`, description: d.summary, alternates: { canonical: `/directorate/${slug}` } } : {};
}

export default async function DirectoratePage({ params }: PageProps<"/directorate/[slug]">) {
  const { slug } = await params;
  const directorate = getDirectorate(slug);
  if (!directorate) notFound();

  const leadGroups = directorateLeads(directorate.slug);
  const others = directorates.filter((d) => d.slug !== directorate.slug);

  return (
    <>
      <PageHero
        eyebrow="Directorate"
        title={directorate.name}
        description={directorate.summary}
        back={{ href: "/directorate", label: "All directorates" }}
      />

      <div className="mx-auto grid max-w-6xl gap-12 px-4 py-14 lg:grid-cols-[1fr_320px]">
        <div>
          <div className="space-y-4 text-lg leading-relaxed text-muted-foreground">
            {directorate.description.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>

          <h2 className="mt-12 font-heading text-2xl font-semibold text-primary">What we do</h2>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2">
            {directorate.activities.map((a) => (
              <li key={a} className="flex items-center gap-3 rounded-xl bg-brand-tint p-4 font-medium text-primary">
                <HugeiconsIcon icon={CheckmarkCircle02Icon} size={20} className="shrink-0 text-brand-green" />
                {a}
              </li>
            ))}
          </ul>

          {directorate.slug === "welfare" && <HostelCta variant="page" className="mt-12" />}
          {directorate.slug === "editorial" && <EloquenceCta className="mt-12" />}
        </div>

        <aside className="space-y-6">
          <div aria-hidden className="hidden aspect-square place-items-center rounded-xl bg-brand-deep text-brand-lime lg:grid">
            <HugeiconsIcon icon={directorateIcons[directorate.icon]} size={72} strokeWidth={1.25} />
          </div>

          {leadGroups.length > 0 && (
            <Card className="gap-3 py-5">
              <CardHeader className="px-5">
                <CardTitle className="font-semibold text-primary">Leadership</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 px-5">
                {leadGroups.map((group) => (
                  <div key={group.campus ?? "all"} className="space-y-3">
                    {leadGroups.length > 1 && group.campus && (
                      <p className="pt-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        {group.campus === "Iseyin" ? "Iseyin campus" : group.campus}
                      </p>
                    )}
                    {group.members.map((m) => (
                      <div key={m.office} className="flex items-center gap-3">
                        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-tint text-primary">
                          <HugeiconsIcon icon={UserIcon} size={18} />
                        </span>
                        <div>
                          <p className="font-medium">{displayName(m) ?? "To be announced"}</p>
                          <p className="text-sm text-muted-foreground">{m.office}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
                <Link href="/executives" className="inline-block text-sm font-medium text-primary hover:underline">
                  View all executives
                </Link>
              </CardContent>
            </Card>
          )}

          <nav aria-label="Other directorates">
            <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Other directorates</p>
            <ul className="mt-3 space-y-1">
              {others.map((d) => (
                <li key={d.slug}>
                  <Link href={`/directorate/${d.slug}`} className="block rounded-md px-2 py-1.5 font-medium text-primary hover:bg-brand-tint">
                    {d.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </aside>
      </div>
    </>
  );
}
