import type { Metadata } from "next";
import { LegalPage } from "@/components/site/legal-page";
import { termsOfUse } from "@/lib/content/legal";

export const metadata: Metadata = {
  title: termsOfUse.title,
  description: termsOfUse.summary,
};

export default function TermsPage() {
  return <LegalPage doc={termsOfUse} />;
}
