import type { Metadata } from "next";
import localFont from "next/font/local";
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
  title: {
    default: "MSSN LAUTECH",
    template: "%s · MSSN LAUTECH",
  },
  description:
    "The Muslim Students' Society of Nigeria, LAUTECH Branch — news, events, welfare and learning for Muslim students at LAUTECH, Ogbomoso.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${clashDisplay.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
