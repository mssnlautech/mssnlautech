import type { Metadata } from "next";
import localFont from "next/font/local";
import { isStaging, siteDescription, siteName, siteUrl } from "@/lib/site";
import "./globals.css";

// Self-hosted under the ITF Free Font License (app/fonts/ClashDisplay-LICENSE.txt), which forbids
// sharing the font file, so it is not in git: `npm run dev` and `npm run build` download the
// official copy from Fontshare first (scripts/fetch-fonts.mjs).
const clashDisplay = localFont({
  src: "./fonts/ClashDisplay-Variable.woff2",
  weight: "200 700",
  variable: "--font-clash-display",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: siteName,
    template: `%s · ${siteName}`,
  },
  description: siteDescription,
  applicationName: siteName,
  // No title or description here: Next fills them from each page's own title and description.
  // The image comes from app/opengraph-image.tsx.
  openGraph: { type: "website", siteName, locale: "en_NG" },
  twitter: { card: "summary_large_image" },
  // Pages that set their own robots replace this, so the staging server also sends X-Robots-Tag.
  ...(isStaging && { robots: { index: false, follow: false } }),
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${clashDisplay.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        {isStaging && (
          <p role="note" className="bg-amber-300 px-4 py-1.5 text-center text-sm font-semibold text-amber-950">
            Test site: demo data only, changes here are not real. The live site is{" "}
            <a href="https://mssnlautech.org" className="underline underline-offset-2">
              mssnlautech.org
            </a>
            .
          </p>
        )}
        {children}
      </body>
    </html>
  );
}
