import { BackToTop } from "@/components/site/back-to-top";
import { CountdownBar } from "@/components/site/countdown-bar";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";

export default function PublicLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <CountdownBar />
      <SiteHeader />
      <main className="flex-1">{children}</main>
      {/* Signups need Turnstile; without a site key the form shows "Coming soon". */}
      <SiteFooter newsletterEnabled={Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY)} />
      <BackToTop />
    </>
  );
}
