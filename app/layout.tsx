import type { Metadata } from "next";
import localFont from "next/font/local";
import { siteDescription, siteName, siteUrl } from "@/lib/site";
import "./globals.css";

// Self-hosted under the ITF Free Font License (app/fonts/ClashDisplay-LICENSE.txt).
// The license forbids redistributing the font file, e.g. via a public repository.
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
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${clashDisplay.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
