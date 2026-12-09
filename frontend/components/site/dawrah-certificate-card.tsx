"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { HugeiconsIcon } from "@hugeicons/react";
import { Certificate01Icon, CheckmarkBadge01Icon, PrinterIcon } from "@hugeicons/core-free-icons";
import { Button, buttonVariants } from "@/components/ui/button";
import { dawrah, dawrahVerifyPath, dawrahVerifyUrl } from "@/lib/content/dawrah";
import { formatDate } from "@/lib/format";
import { siteUrl } from "@/lib/site";
import { cn } from "@/lib/utils";

export type DawrahCertificateData = {
  verificationCode: string;
  officialName: string;
  attendedDays: number;
  totalDays: number;
  issuedOn: string;
};

export function DawrahCertificateCard({ certificate }: { certificate: DawrahCertificateData }) {
  const [qrSvg, setQrSvg] = useState<string>("");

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

      {/* Printable certificate frame */}
      <article
        aria-label="Dawrah Certificate of Participation"
        className="relative overflow-hidden rounded-2xl border-2 border-brand-deep bg-card p-6 text-foreground shadow-sm sm:p-10 print:border-4 print:shadow-none"
      >
        <div className="border border-brand-deep/20 p-6 sm:p-10">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-brand-green">
                Muslim Students&apos; Society of Nigeria · LAUTECH Branch
              </p>
              <h3 className="mt-2 font-heading text-3xl font-semibold text-brand-deep sm:text-4xl">
                Certificate of Participation
              </h3>
            </div>
            <span className="grid size-12 place-items-center rounded-xl bg-brand-tint text-brand-deep">
              <HugeiconsIcon icon={Certificate01Icon} size={28} />
            </span>
          </div>

          <p className="mt-8 text-sm uppercase tracking-wider text-muted-foreground">This is to certify that</p>
          <p className="mt-2 border-b border-brand-deep/25 pb-3 font-heading text-3xl font-semibold text-primary sm:text-4xl">
            {certificate.officialName}
          </p>

          <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground">
            successfully participated in the <strong className="font-semibold text-foreground">{dawrah.name}</strong>,
            attending <strong className="font-semibold text-foreground">{certificate.attendedDays} of {certificate.totalDays} days</strong>{" "}
            and fulfilling the minimum {dawrah.thresholdPercent}% attendance requirement.
          </p>

          <div className="mt-10 flex flex-wrap items-end justify-between gap-6 border-t pt-6">
            <dl className="grid gap-4 sm:grid-cols-2 sm:gap-8">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Date issued</dt>
                <dd className="mt-1 font-medium">{formatDate(certificate.issuedOn)}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Certificate ID</dt>
                <dd className="mt-1 font-mono font-semibold tracking-wider text-primary">{certificate.verificationCode}</dd>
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
              <p className="max-w-36 text-xs text-muted-foreground">
                Scan or visit <span className="font-medium text-foreground">mssnlautech.org/events/dawrah/verify</span> to verify.
              </p>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}
