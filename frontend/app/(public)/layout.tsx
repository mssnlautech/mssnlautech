import { BackToTop } from "@/components/site/back-to-top";
import { CountdownBar } from "@/components/site/countdown-bar";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { newsletterConfig } from "@/lib/newsletter/config";

export default function PublicLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <CountdownBar />
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter newsletterEnabled={newsletterConfig() !== null} />
      <BackToTop />
    </>
  );
}
