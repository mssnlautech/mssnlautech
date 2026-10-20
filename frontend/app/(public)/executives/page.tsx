import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Fragment } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Call02Icon, HijabIcon, MuslimIcon } from "@hugeicons/core-free-icons";
import { MobileCarousel } from "@/components/site/mobile-carousel";
import { PageHero } from "@/components/site/page-hero";
import { Section } from "@/components/site/section";
import { buttonVariants } from "@/components/ui/button";
import { displayName, executiveGroups, executivesSession, toCards, type ExecutiveCardData } from "@/lib/content/executives";
import { contact } from "@/lib/site";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Executives",
  description: `The ${executivesSession} Central Executive Council, Iseyin Campus Executives, Faculty GCs and Departmental Representatives of MSSN LAUTECH.`,
  alternates: { canonical: "/executives" },
};

/** 09056248487 -> "0905 624 8487" */
const formatPhone = (p: string) => p.replace(/^(\d{4})(\d{3})(\d{4})$/, "$1 $2 $3");

export default function ExecutivesPage() {
  return (
    <>
      <PageHero
        eyebrow={`Leadership · ${executivesSession} session`}
        title="Meet the executives"
        description="The officers serving MSSN LAUTECH this session, from the Central Executive Council and the Iseyin campus to faculty and departmental representatives."
      >
        {contact.phone && (
          <a
            href={`tel:${contact.phone.replaceAll(" ", "")}`}
            className={cn(buttonVariants({ size: "lg" }), "mt-8 h-11 bg-brand-lime px-5 text-base text-brand-deep hover:bg-brand-neon")}
          >
            <HugeiconsIcon icon={Call02Icon} data-icon="inline-start" />
            Hotline: {contact.phone}
          </a>
        )}
      </PageHero>

      {executiveGroups.map((group) => {
        const cards = toCards(group.members);
        return (
          <Section key={group.id} id={group.id} title={group.title} className="pb-0 last:pb-20">
            <p className="-mt-4 mb-8 max-w-2xl text-muted-foreground">{group.description}</p>
            {cards.length === 0 ? (
              <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
                The list for this session will be published soon.
              </p>
            ) : (
              // Swipeable on phones, advancing every few seconds; a grid from tablet up.
              <MobileCarousel label={group.title} gridClassName="sm:grid-cols-2 sm:gap-4 lg:grid-cols-3" autoPlayMs={4000}>
                {cards.map((card) => (
                  <ExecutiveCard key={card.key} member={card} />
                ))}
              </MobileCarousel>
            )}
          </Section>
        );
      })}
    </>
  );
}

function ExecutiveCard({ member: m }: { member: ExecutiveCardData }) {
  return (
    <div className="flex h-full gap-4 rounded-xl bg-card p-4 shadow-xs ring-1 ring-foreground/10">
      {m.photo ? (
        <Image src={m.photo.src} alt={m.photo.alt} width={56} height={56} className="size-14 shrink-0 rounded-full object-cover" />
      ) : (
        <span
          aria-hidden
          className={cn(
            "grid size-14 shrink-0 place-items-center rounded-full",
            m.gender === "sister" ? "bg-brand-lime text-brand-deep" : "bg-brand-deep text-brand-lime",
          )}
        >
          <HugeiconsIcon icon={m.gender === "sister" ? HijabIcon : MuslimIcon} size={30} strokeWidth={1.5} />
        </span>
      )}
      <div className="min-w-0 flex-1">
        {/* A person who holds several offices lists them all, each linking to its own directorate. */}
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {m.offices.map((o, i) => (
            <Fragment key={o.office}>
              {i > 0 && " · "}
              {o.directorate ? (
                <Link href={`/directorate/${o.directorate}`} className="hover:text-primary hover:underline">
                  {o.office}
                </Link>
              ) : (
                o.office
              )}
            </Fragment>
          ))}
        </p>
        <p className="mt-0.5 font-heading text-lg leading-snug font-semibold text-primary">{displayName(m) ?? "To be announced"}</p>
        {m.department && (
          <p className="text-sm text-muted-foreground">
            {m.department}
            {m.level && ` · ${m.level} Level`}
          </p>
        )}
        {m.portfolio && <p className="mt-1 text-sm text-muted-foreground">{m.portfolio}</p>}
        <div className="mt-2 flex flex-col gap-1 text-sm">
          {m.phone && (
            <a href={`tel:${m.phone}`} className="inline-flex w-fit items-center gap-1.5 font-medium text-primary hover:underline">
              <HugeiconsIcon icon={Call02Icon} size={15} className="shrink-0" />
              {formatPhone(m.phone)}
            </a>
          )}
          {m.email && (
            <a href={`mailto:${m.email}`} className="w-fit truncate text-primary hover:underline">
              {m.email}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
