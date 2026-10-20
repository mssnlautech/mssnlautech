import type { Metadata } from "next";
import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon, CheckmarkBadge01Icon, QrCodeIcon } from "@hugeicons/core-free-icons";
import { PageHero } from "@/components/site/page-hero";
import { buttonVariants } from "@/components/ui/button";
import { getCertificate, goldenInk, goldenInkCertificates, goldenInkPath } from "@/lib/content/golden-ink";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Verify a Golden Ink certificate",
  description: `Confirm that a ${goldenInk.name} certificate is genuine.`,
  alternates: { canonical: `${goldenInkPath}/verify` },
  // Lookups are personal to whoever holds the ID; nothing here is worth ranking.
  robots: { index: false, follow: true },
};

export default async function VerifyCertificatePage({ searchParams }: PageProps<"/events/golden-ink/verify">) {
  const { id } = await searchParams;
  const query = typeof id === "string" ? id.trim() : "";
  const certificate = query ? getCertificate(query) : undefined;

  return (
    <>
      <PageHero
        eyebrow={goldenInk.name}
        title="Verify a certificate"
        description="Enter the certificate ID printed on the certificate, or scan its QR code, to confirm it is genuine."
        back={{ href: goldenInkPath, label: "Competition details" }}
      />

      <div className="mx-auto max-w-2xl px-4 py-14">
        <form method="get" className="flex flex-col gap-3 sm:flex-row">
          <label htmlFor="certificate-id" className="sr-only">
            Certificate ID
          </label>
          <input
            id="certificate-id"
            name="id"
            defaultValue={query}
            required
            autoComplete="off"
            spellCheck={false}
            placeholder="e.g. GI26-7F3K9Q"
            className="h-11 flex-1 rounded-lg border bg-background px-4 font-mono text-base uppercase tracking-wider outline-none placeholder:normal-case placeholder:tracking-normal focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <button type="submit" className={cn(buttonVariants({ size: "lg" }), "h-11 px-6 text-base")}>
            Verify
          </button>
        </form>

        <div className="mt-8" aria-live="polite">
          {certificate ? (
            <div className="rounded-xl bg-card p-6 shadow-xs ring-2 ring-brand-green sm:p-8">
              <p className="flex items-center gap-2 font-heading text-lg font-semibold text-brand-green">
                <HugeiconsIcon icon={CheckmarkBadge01Icon} size={24} />
                Verified certificate
              </p>
              <dl className="mt-6 grid gap-5 sm:grid-cols-2">
                <Field label="Awarded to" value={certificate.name} wide />
                <Field label="Competition" value={goldenInk.name} wide />
                <Field label="Status" value={certificate.status} />
                <Field label="Date" value={formatDate(certificate.issued)} />
                <Field label="Certificate ID" value={certificate.id} mono />
              </dl>
            </div>
          ) : query ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6">
              <p className="flex items-center gap-2 font-heading text-lg font-semibold text-destructive">
                <HugeiconsIcon icon={Cancel01Icon} size={22} />
                No certificate found
              </p>
              <p className="mt-2 text-muted-foreground">
                We couldn&apos;t find a certificate with the ID <span className="font-mono font-medium text-foreground">{query}</span>.
                Check that it was typed exactly as printed. If it still doesn&apos;t match, the certificate may not be genuine.
              </p>
            </div>
          ) : (
            <p className="flex gap-3 rounded-xl border border-dashed p-6 text-muted-foreground">
              <HugeiconsIcon icon={QrCodeIcon} size={22} className="mt-0.5 shrink-0 text-primary" />
              {goldenInkCertificates.length === 0
                ? "Certificates are issued by email after judging is complete. Once yours arrives, you can check it here."
                : "Scanning the QR code on a certificate opens this page with its ID already filled in."}
            </p>
          )}
        </div>
      </div>
    </>
  );
}

function Field({ label, value, wide, mono }: { label: string; value: string; wide?: boolean; mono?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className={cn("mt-1 font-medium", wide && "font-heading text-xl text-primary", mono && "font-mono tracking-wider")}>{value}</dd>
    </div>
  );
}
