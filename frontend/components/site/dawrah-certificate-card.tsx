"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import QRCode from "qrcode";
import { HugeiconsIcon } from "@hugeicons/react";
import { CheckmarkBadge01Icon, PrinterIcon } from "@hugeicons/core-free-icons";
import { Button, buttonVariants } from "@/components/ui/button";
import { dawrah, dawrahCertificateArabic, dawrahSignatories, dawrahVerifyPath, dawrahVerifyUrl } from "@/lib/content/dawrah";
import { formatDate } from "@/lib/format";
import { siteUrl } from "@/lib/site";
import { cn } from "@/lib/utils";
import logo from "@/public/brand/mssn-logo.png";

export type DawrahCertificateData = {
  verificationCode: string;
  officialName: string;
  attendedDays: number;
  totalDays: number;
  issuedOn: string;
};

export function DawrahCertificateCard({ certificate }: { certificate: DawrahCertificateData }) {
  const [qrSvg, setQrSvg] = useState<string>("");
  // The print copy goes straight under <body>, which exists only in the browser.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);

  useEffect(() => {
    let active = true;
    const origin = typeof window !== "undefined" ? window.location.origin : siteUrl;
    const target = dawrahVerifyUrl(origin, certificate.verificationCode);
    void QRCode.toString(target, {
      type: "svg",
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#0d5239", light: "#ffffff" },
    })
      .then((svg) => {
        if (active) setQrSvg(svg);
      })
      .catch(() => {
        if (active) setQrSvg("");
      });
    return () => {
      active = false;
    };
  }, [certificate.verificationCode]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="flex items-center gap-2 font-heading text-lg font-semibold text-brand-green">
          <HugeiconsIcon icon={CheckmarkBadge01Icon} size={22} />
          Certificate unlocked
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="lg" onClick={() => window.print()} className="h-10 px-4">
            <HugeiconsIcon icon={PrinterIcon} data-icon="inline-start" />
            Print / Save PDF
          </Button>
          <Link
            href={`${dawrahVerifyPath}?id=${encodeURIComponent(certificate.verificationCode)}`}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}
          >
            Verify link
          </Link>
        </div>
      </div>

      <CertificateFrame certificate={certificate} qrSvg={qrSvg} />

      {/* The copy that prints: globals.css hides every other part of the page when printing. */}
      {mounted &&
        createPortal(
          <div data-print-certificate className="hidden [print-color-adjust:exact] print:block">
            <CertificateFrame certificate={certificate} qrSvg={qrSvg} forPrint />
          </div>,
          document.body,
        )}
    </div>
  );
}

const noopSubscribe = () => () => {};

/**
 * The certificate itself. forPrint is the hidden copy used for printing: its images load eagerly,
 * because lazy images in a hidden element may not have loaded by the time the print starts.
 */
function CertificateFrame({ certificate, qrSvg, forPrint = false }: { certificate: DawrahCertificateData; qrSvg: string; forPrint?: boolean }) {
  return (
    <article
      aria-label="Dawrah Certificate of Participation"
      aria-hidden={forPrint || undefined}
      className="relative overflow-hidden rounded-2xl border-2 border-brand-deep bg-card p-6 text-foreground shadow-sm sm:p-10 print:break-inside-avoid print:border-4 print:p-4 print:shadow-none"
    >
      <div className="border border-brand-deep/20 p-6 sm:p-10 print:p-8">
        <div className="flex flex-col items-center text-center">
          <Image src={logo} alt="MSSN LAUTECH Branch" preload={!forPrint} loading={forPrint ? "eager" : undefined} className="h-12 w-auto sm:h-16" sizes="(min-width: 640px) 214px, 160px" />
          <p lang="ar" dir="rtl" className="mt-4 font-arabic text-lg font-semibold leading-relaxed text-brand-deep sm:text-xl">
            {dawrahCertificateArabic.society}
          </p>
          <p className="mt-1 text-xs font-semibold uppercase tracking-[0.22em] text-brand-green">
            Muslim Students&apos; Society of Nigeria · LAUTECH Branch
          </p>
          <p lang="ar" dir="rtl" className="mt-5 font-arabic text-3xl font-bold leading-relaxed text-brand-deep sm:text-4xl">
            {dawrahCertificateArabic.title}
          </p>
          <h3 className="font-heading text-2xl font-semibold text-brand-deep sm:text-3xl">Certificate of Participation</h3>
        </div>

        <div className="mt-6 text-center">
          <p lang="ar" dir="rtl" className="font-arabic text-lg leading-relaxed text-foreground">
            {dawrahCertificateArabic.opening}
          </p>
          <p className="mt-1 text-xs italic text-muted-foreground">{dawrahCertificateArabic.openingEnglish}</p>
        </div>

        <p className="mt-6 text-center text-sm uppercase tracking-wider text-muted-foreground">This is to certify that</p>
        <p className="mx-auto mt-2 max-w-2xl border-b border-brand-deep/25 pb-3 text-center font-heading text-3xl font-semibold text-primary sm:text-4xl">
          {certificate.officialName}
        </p>

        <p className="mx-auto mt-5 max-w-2xl text-center text-base leading-relaxed text-muted-foreground">
          successfully participated in the <strong className="font-semibold text-foreground">{dawrah.name}</strong>,
          attending <strong className="font-semibold text-foreground">{certificate.attendedDays} of {certificate.totalDays} days</strong>{" "}
          and fulfilling the minimum attendance requirement.
        </p>

        <div className="mx-auto mt-10 grid max-w-2xl grid-cols-2 gap-5 sm:gap-16 print:mt-8">
          {dawrahSignatories.map((person) => (
            <div key={person.office} className="flex min-w-0 flex-col items-center text-center">
              {/* Fixed height, so a missing signature leaves the same space to sign by hand. */}
              <div className="flex h-14 w-full items-end justify-center sm:h-16">
                {person.signature && (
                  <Image
                    src={person.signature}
                    alt={`Signature of ${person.name}`}
                    loading={forPrint ? "eager" : undefined}
                    className="h-full w-full object-contain"
                    sizes="240px"
                  />
                )}
              </div>
              <div className="mt-1 w-full border-t border-brand-deep/40 pt-2">
                <p className="text-sm font-semibold text-foreground">{person.name}</p>
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground sm:text-xs sm:tracking-wider">{person.office}</p>
                <p lang="ar" dir="rtl" className="font-arabic text-sm leading-relaxed text-muted-foreground">
                  {person.officeArabic}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-10 flex flex-wrap items-end justify-between gap-6 border-t pt-6 print:mt-8 print:flex-nowrap">
          <dl className="grid gap-4 sm:grid-cols-2 sm:gap-8 print:gap-6">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Date issued</dt>
              <dd className="mt-1 font-medium">{formatDate(certificate.issuedOn)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Certificate ID</dt>
              <dd className="mt-1 font-mono font-semibold tracking-wider whitespace-nowrap text-primary">{certificate.verificationCode}</dd>
            </div>
          </dl>

          <div className="flex items-center gap-3">
            {qrSvg ? (
              <div
                aria-label={`QR code to verify certificate ${certificate.verificationCode}`}
                className="size-20 shrink-0 rounded-lg border bg-white p-1.5 [&>svg]:size-full"
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
            ) : null}
            <p className="max-w-40 text-xs text-muted-foreground [overflow-wrap:anywhere]">
              Scan or visit <span className="font-medium text-foreground">mssnlautech.org/events/dawrah/verify</span> to verify.
            </p>
          </div>
        </div>
      </div>
    </article>
  );
}
