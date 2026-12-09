import type { Metadata } from "next";
import { DawrahVerifyClient } from "@/components/site/dawrah-verify-client";
import { PageHero } from "@/components/site/page-hero";
import { dawrah, dawrahPath, dawrahVerifyPath } from "@/lib/content/dawrah";

export const metadata: Metadata = {
  title: "Verify a Dawrah certificate",
  description: `Confirm that a ${dawrah.name} certificate is genuine.`,
  alternates: { canonical: dawrahVerifyPath },
  robots: { index: false, follow: true },
};

export default async function VerifyDawrahCertificatePage({ searchParams }: PageProps<"/events/dawrah/verify">) {
  const { id } = await searchParams;
  const query = typeof id === "string" ? id.trim() : "";

  return (
    <>
      <PageHero
        eyebrow={dawrah.name}
        title="Verify a certificate"
        description="Enter the certificate ID printed on the certificate, or scan its QR code, to confirm it is genuine."
        back={{ href: dawrahPath, label: "Dawrah attendance" }}
      />

      <div className="mx-auto max-w-2xl px-4 py-14">
        <DawrahVerifyClient initialCode={query} />
      </div>
    </>
  );
}
