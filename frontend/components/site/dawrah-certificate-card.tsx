"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Amiri, Aref_Ruqaa } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import QRCode from "qrcode";
import { HugeiconsIcon } from "@hugeicons/react";
import { CheckmarkBadge01Icon, PrinterIcon } from "@hugeicons/core-free-icons";
import { DawrahCertificateArt } from "@/components/site/dawrah-certificate-art";
import { Button, buttonVariants } from "@/components/ui/button";
import { dawrah, dawrahCertificateText as text, dawrahSignatories, dawrahVerifyPath, dawrahVerifyUrl } from "@/lib/content/dawrah";
import { certificateGender } from "@/lib/dawrah-gender";
import { formatDate } from "@/lib/format";
import { siteUrl } from "@/lib/site";
import { cn } from "@/lib/utils";
import crests from "@/public/brand/mssn_logo.png";

// Arabic web fonts for the certificate only, so it looks the same on every phone and printer.
// Not preloaded: they download when a certificate is shown, not for every visitor of the page.
const amiri = Amiri({ subsets: ["arabic"], weight: ["400", "700"], variable: "--font-cert-arabic", display: "swap", preload: false });
const ruqaa = Aref_Ruqaa({ subsets: ["arabic"], weight: "700", variable: "--font-cert-title", display: "swap", preload: false });
const arabicFont = "var(--font-cert-arabic), var(--font-arabic)";
const titleFont = "var(--font-cert-title), var(--font-cert-arabic), var(--font-arabic)";

export type DawrahCertificateData = {
  verificationCode: string;
  officialName: string;
  attendedDays: number;
  totalDays: number;
  issuedOn: string;
  /** Dawrah exam score, when the attendee sat it. */
  examScore?: number | null;
  examTotal?: number | null;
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

      <div className="@container">
        <CertificateFrame certificate={certificate} qrSvg={qrSvg} />
      </div>
      <p className="text-center text-xs text-muted-foreground sm:hidden">
        On a phone, turn it sideways or use Print / Save PDF to see the certificate full size.
      </p>

      {/* The copy that prints: globals.css hides every other part of the page when printing. */}
      {mounted &&
        createPortal(
          <div data-print-certificate className="@container hidden [print-color-adjust:exact] print:block">
            <CertificateFrame certificate={certificate} qrSvg={qrSvg} forPrint />
          </div>,
          document.body,
        )}
    </div>
  );
}

const noopSubscribe = () => () => {};

/**
 * The certificate itself: A4 landscape, every size in cqw (1% of its width), so it scales as one
 * piece on screen and fills the page when printed. forPrint is the hidden copy used for printing:
 * its images load eagerly, because lazy images in a hidden element may not have loaded by then.
 */
function CertificateFrame({ certificate, qrSvg, forPrint = false }: { certificate: DawrahCertificateData; qrSvg: string; forPrint?: boolean }) {
  const loading = forPrint ? "eager" : undefined;
  const gender = certificateGender(certificate.officialName);
  // Long names step down so they stay on one line, or two at most, and the signatures still fit.
  // The attendance line takes one more line, so very long names go a step smaller to make room.
  const showsDays = certificate.attendedDays < dawrah.certificateShowsDaysBelow;
  const nameLength = certificate.officialName.trim().length;
  const nameSize =
    nameLength <= 22 ? "text-[3.3cqw]" : nameLength <= 28 ? "text-[2.8cqw]" : showsDays && nameLength > 40 ? "text-[1.9cqw]" : "text-[2.2cqw]";
  return (
    <article
      aria-label="Dawrah Certificate of Participation"
      aria-hidden={forPrint || undefined}
      className={cn(
        amiri.variable,
        ruqaa.variable,
        "relative aspect-[297/210] w-full overflow-hidden rounded-lg text-[#1d2b24] shadow-sm ring-1 ring-black/10",
        "print:h-[209mm] print:rounded-none print:shadow-none print:ring-0",
      )}
    >
      <DawrahCertificateArt arabicFont={arabicFont} />

      {/* Faint crest behind the text */}
      <Image
        src={crests}
        alt=""
        aria-hidden
        loading={loading}
        sizes="40vw"
        className="pointer-events-none absolute top-1/2 left-[62%] w-[34cqw] -translate-x-1/2 -translate-y-1/2 opacity-[0.05]"
      />

      <div className="absolute inset-y-0 right-[5.5cqw] left-[25cqw] flex flex-col items-center pt-[2.6cqw] pb-[2.4cqw] text-center">
        <Image src={crests} alt="MSSN and LAUTECH crests" preload={!forPrint} loading={loading} sizes="12vw" className="-my-[1cqw] h-[8.5cqw] w-[8.5cqw]" />

        <p lang="ar" dir="rtl" className="text-[2.1cqw] leading-[1.5] font-bold text-brand-deep" style={{ fontFamily: arabicFont }}>
          {text.society}
        </p>
        <p className="font-heading text-[2cqw] leading-tight font-bold tracking-[0.02em] text-brand-green uppercase">
          Muslim Students&apos; Society of Nigeria
        </p>
        <p className="mt-[0.2cqw] text-[1.2cqw] font-semibold text-brand-deep">Ladoke Akintola University of Technology Branch</p>

        <p lang="ar" dir="rtl" className="mt-[0.6cqw] text-[4.4cqw] leading-[1.25] text-[#b8892a]" style={{ fontFamily: titleFont }}>
          {text.titleArabic}
        </p>
        <p className="rounded-[0.3cqw] bg-gradient-to-r from-[#b8892a] via-[#e9c867] to-[#b8892a] px-[2.2cqw] py-[0.35cqw] font-heading text-[1.45cqw] font-bold tracking-[0.12em] text-brand-deep uppercase">
          {text.title}
        </p>

        <p lang="ar" dir="rtl" className="mt-[1.3cqw] text-[1.55cqw] leading-[1.5] font-bold" style={{ fontFamily: arabicFont }}>
          {text.opening.ar}
        </p>
        <p className="text-[1cqw] text-[#5b6b62] italic">{text.opening.en}</p>

        <p lang="ar" dir="rtl" className="mt-[1.2cqw] text-[1.45cqw] leading-[1.5]" style={{ fontFamily: arabicFont }}>
          {text.certifies.ar}
        </p>
        <p className="text-[1cqw] tracking-[0.18em] text-[#5b6b62] uppercase">{text.certifies.en}</p>
        <p className={cn("mt-[0.3cqw] max-w-[62cqw] border-b-[0.15cqw] border-[#c99a2e] px-[3cqw] pb-[0.4cqw] font-heading leading-tight font-semibold text-brand-deep uppercase", nameSize)}>
          {certificate.officialName}
        </p>

        <p lang="ar" dir="rtl" className="mt-[1cqw] max-w-[62cqw] text-[1.45cqw] leading-[1.5]" style={{ fontFamily: arabicFont }}>
          {text.participated.ar[gender]}
        </p>
        <p className="max-w-[58cqw] text-[1.2cqw] leading-[1.45] text-[#34433b]">{text.participated.en}</p>

        <p lang="ar" dir="rtl" className="mt-[0.7cqw] text-[1.3cqw] leading-[1.5]" style={{ fontFamily: arabicFont }}>
          {text.held.ar}
        </p>
        <p className="text-[1.1cqw] leading-[1.45] text-[#34433b]">{text.held.en}</p>
        {showsDays && (
          <p className="mt-[0.3cqw] text-[1.1cqw] leading-[1.45] font-semibold text-brand-deep">
            Attendance: {certificate.attendedDays}/{certificate.totalDays} {certificate.totalDays === 1 ? "day" : "days"}
          </p>
        )}

        <p lang="ar" dir="rtl" className="mt-[0.7cqw] text-[1.5cqw] leading-[1.5] font-bold text-[#b8892a]" style={{ fontFamily: arabicFont }}>
          {text.closing.ar[gender]}
        </p>
        <p className="text-[1cqw] text-[#5b6b62] italic">{text.closing.en[gender]}</p>

        <div className="mt-auto grid w-full grid-cols-[1fr_auto_1fr] items-end gap-[3cqw]">
          {dawrahSignatories.map((person, i) => (
            <div key={person.office} className={cn("flex min-w-0 flex-col items-center", i === 1 && "order-3")}>
              {/* Fixed height, so a missing signature leaves the same space to sign by hand. */}
              <div className="flex h-[4.6cqw] w-full items-end justify-center">
                {person.signature && (
                  <Image
                    src={person.signature}
                    alt={`Signature of ${person.name}`}
                    loading={loading}
                    sizes="240px"
                    className="h-full w-full object-contain"
                  />
                )}
              </div>
              <div className="mt-[0.3cqw] w-full border-t-[0.12cqw] border-[#c99a2e] pt-[0.5cqw]">
                <p className="text-[1.15cqw] font-semibold text-brand-deep">{person.name}</p>
                <p className="text-[0.9cqw] tracking-[0.12em] text-[#5b6b62] uppercase">{person.office}</p>
                <p lang="ar" dir="rtl" className="text-[1.2cqw] leading-[1.4] font-bold text-brand-deep" style={{ fontFamily: arabicFont }}>
                  {person.officeArabic}
                </p>
              </div>
            </div>
          ))}

          <div className="order-2 flex flex-col items-center">
            {qrSvg ? (
              <div
                aria-label={`QR code to verify certificate ${certificate.verificationCode}`}
                className="size-[6.4cqw] rounded-[0.4cqw] border-[0.12cqw] border-[#c99a2e] bg-white p-[0.3cqw] [&>svg]:size-full"
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
            ) : (
              <div className="size-[6.4cqw]" />
            )}
            <p className="mt-[0.4cqw] font-mono text-[1cqw] font-semibold tracking-wider whitespace-nowrap text-brand-deep">
              {certificate.verificationCode}
            </p>
            <p className="text-[0.85cqw] whitespace-nowrap text-[#5b6b62]">Issued {formatDate(certificate.issuedOn)}</p>
            <p className="text-[0.75cqw] whitespace-nowrap text-[#5b6b62]">Verify at mssnlautech.org/events/dawrah/verify</p>
          </div>
        </div>
      </div>
    </article>
  );
}
