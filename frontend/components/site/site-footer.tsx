import Link from "next/link";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Call02Icon,
  Facebook01Icon,
  InstagramIcon,
  Location01Icon,
  Mail01Icon,
  NewTwitterIcon,
  TiktokIcon,
  WhatsappIcon,
  YoutubeIcon,
} from "@hugeicons/core-free-icons";
import { Logo } from "@/components/site/logo";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { NewsletterSignup } from "@/components/site/newsletter-signup";
import { contact, mainNav, socials, supportNav } from "@/lib/site";

export const socialIcons: Record<(typeof socials)[number]["network"], { icon: IconSvgElement; label: string }> = {
  instagram: { icon: InstagramIcon, label: "Instagram" },
  facebook: { icon: Facebook01Icon, label: "Facebook" },
  x: { icon: NewTwitterIcon, label: "X (Twitter)" },
  youtube: { icon: YoutubeIcon, label: "YouTube" },
  whatsapp: { icon: WhatsappIcon, label: "WhatsApp" },
  tiktok: { icon: TiktokIcon, label: "TikTok" },
};

/**
 * `newsletterEnabled` comes from newsletterConfig(), which is server-only, so server callers
 * pass it in. Left out (e.g. by the client-side error page), the newsletter strip isn't shown.
 */
export function SiteFooter({ newsletterEnabled }: { newsletterEnabled?: boolean }) {
  return (
    <footer className="relative isolate overflow-hidden bg-brand-deep text-white/80">
      <HeroBackdrop size="compact" />
      {newsletterEnabled !== undefined && (
        <div className="mx-auto max-w-6xl px-4 pt-12">
          <div className="border-b border-white/10 pb-10">
            <NewsletterSignup enabled={newsletterEnabled} />
          </div>
        </div>
      )}
      <div className="mx-auto grid max-w-6xl gap-10 px-4 pb-14 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Logo tone="light" className="h-14" />
          <p className="mt-5 text-sm leading-relaxed">
            Muslim Students&apos; Society of Nigeria, Ladoke Akintola University of Technology Branch, Ogbomoso.
          </p>
          {socials.length > 0 && (
            <ul className="mt-5 flex gap-2">
              {socials.map((s) => {
                const { icon, label } = socialIcons[s.network];
                return (
                  <li key={s.network}>
                    {s.url ? (
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`MSSN LAUTECH on ${label}`}
                        className="grid size-9 place-items-center rounded-full bg-white/10 text-white transition hover:bg-brand-lime hover:text-brand-deep"
                      >
                        <HugeiconsIcon icon={icon} size={18} />
                      </a>
                    ) : (
                      // No link yet: show the icon, but don't pretend it goes anywhere.
                      <span
                        role="img"
                        aria-label={`${label} (coming soon)`}
                        title={`${label}: coming soon`}
                        className="grid size-9 place-items-center rounded-full bg-white/10 text-white/60"
                      >
                        <HugeiconsIcon icon={icon} size={18} />
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <FooterLinks title="Explore" links={mainNav} />
        <FooterLinks title="Support" links={supportNav} />

        <div>
          <p className="text-sm font-semibold text-brand-lime">Contact</p>
          <ul className="mt-4 space-y-3 text-sm">
            {contact.address && (
              <li className="flex gap-2">
                <HugeiconsIcon icon={Location01Icon} size={18} className="mt-0.5 shrink-0" />
                {contact.address}
              </li>
            )}
            {contact.email && (
              <li className="flex gap-2">
                <HugeiconsIcon icon={Mail01Icon} size={18} className="shrink-0" />
                <a href={`mailto:${contact.email}`} className="hover:text-white">{contact.email}</a>
              </li>
            )}
            {contact.phone && (
              <li className="flex gap-2">
                <HugeiconsIcon icon={Call02Icon} size={18} className="shrink-0" />
                <a href={`tel:${contact.phone.replaceAll(" ", "")}`} className="hover:text-white">{contact.phone}</a>
              </li>
            )}
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-5 text-center text-xs text-white/60">
        © {new Date().getFullYear()} MSSN LAUTECH · ICT &amp; Media Directorate
      </div>
    </footer>
  );
}

function FooterLinks({ title, links }: { title: string; links: readonly { href: string; label: string }[] }) {
  return (
    <div>
      <p className="text-sm font-semibold text-brand-lime">{title}</p>
      <ul className="mt-4 space-y-2 text-sm">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="hover:text-white">{l.label}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
