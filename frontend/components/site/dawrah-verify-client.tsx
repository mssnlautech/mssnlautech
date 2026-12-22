"use client";

import { useEffect, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon, CheckmarkBadge01Icon, QrCodeIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";
import { dawrah } from "@/lib/content/dawrah";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

type VerifiedCertificate = {
  verificationCode: string;
  officialName: string;
  attendedDays: number;
  totalDays: number;
  issuedOn: string;
  examScore?: number | null;
  examTotal?: number | null;
};

const normaliseCode = (code: string) => code.trim().toUpperCase().replace(/\s+/g, "");

export function DawrahVerifyClient({ initialCode }: { initialCode: string }) {
  const initialClean = normaliseCode(initialCode);
  const [input, setInput] = useState(initialCode);
  const [queried, setQueried] = useState(initialClean);
  const [loading, setLoading] = useState(Boolean(initialClean));
  const [certificate, setCertificate] = useState<VerifiedCertificate | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!initialClean) return;
    let active = true;
    void apiRequest<{ certificate: VerifiedCertificate }>(`/api/dawrah/certificates/${encodeURIComponent(initialClean)}`).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) {
        setCertificate(res.data.certificate);
        setNotFound(false);
        setErrorMessage(null);
      } else if (res.error.status === 404 || res.error.status === 400) {
        setCertificate(null);
        setNotFound(true);
        setErrorMessage(null);
      } else {
        setCertificate(null);
        setNotFound(false);
        setErrorMessage(res.error.message);
      }
    });
    return () => {
      active = false;
    };
  }, [initialClean]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = normaliseCode(input);
    setQueried(clean);
    if (!clean) {
      setCertificate(null);
      setNotFound(false);
      setErrorMessage(null);
      return;
    }

    setLoading(true);
    setNotFound(false);
    setErrorMessage(null);
    const res = await apiRequest<{ certificate: VerifiedCertificate }>(`/api/dawrah/certificates/${encodeURIComponent(clean)}`);
    setLoading(false);

    if (res.ok) {
      setCertificate(res.data.certificate);
      return;
    }
    setCertificate(null);
    if (res.error.status === 404 || res.error.status === 400) {
      setNotFound(true);
    } else {
      setErrorMessage(res.error.message);
    }
  }

  return (
    <div>
      <form onSubmit={onSubmit} className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor="dawrah-certificate-id" className="sr-only">
          Certificate ID
        </label>
        <input
          id="dawrah-certificate-id"
          name="id"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          required
          autoComplete="off"
          spellCheck={false}
          placeholder="e.g. DW-7F3K9Q12AB34"
          className="h-11 flex-1 rounded-lg border bg-background px-4 font-mono text-base uppercase tracking-wider outline-none placeholder:normal-case placeholder:tracking-normal focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <Button type="submit" size="lg" disabled={loading} className="h-11 px-6 text-base">
          {loading ? "Checking…" : "Verify"}
        </Button>
      </form>

      <div className="mt-8" aria-live="polite">
        {certificate ? (
          <div className="rounded-xl bg-card p-6 shadow-xs ring-2 ring-brand-green sm:p-8">
            <p className="flex items-center gap-2 font-heading text-lg font-semibold text-brand-green">
              <HugeiconsIcon icon={CheckmarkBadge01Icon} size={24} />
              Verified certificate
            </p>
            <dl className="mt-6 grid gap-5 sm:grid-cols-2">
              <Field label="Awarded to" value={certificate.officialName} wide />
              <Field label="Programme" value={dawrah.name} wide />
              <Field
                label="Attendance"
                value={`${certificate.attendedDays} of ${certificate.totalDays} days (${Math.round((certificate.attendedDays / certificate.totalDays) * 100)}%)`}
              />
              {certificate.examScore != null && certificate.examTotal ? (
                <Field label="Exam score" value={`${certificate.examScore}/${certificate.examTotal}`} />
              ) : null}
              <Field label="Date issued" value={formatDate(certificate.issuedOn)} />
              <Field label="Certificate ID" value={certificate.verificationCode} mono wide />
            </dl>
          </div>
        ) : errorMessage ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-destructive">
            {errorMessage}
          </div>
        ) : notFound ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6">
            <p className="flex items-center gap-2 font-heading text-lg font-semibold text-destructive">
              <HugeiconsIcon icon={Cancel01Icon} size={22} />
              No certificate found
            </p>
            <p className="mt-2 text-muted-foreground">
              We couldn&apos;t find a valid Dawrah certificate with the ID{" "}
              <span className="font-mono font-medium text-foreground">{queried}</span>. Check that it was entered exactly as printed.
            </p>
          </div>
        ) : (
          <p className="flex gap-3 rounded-xl border border-dashed p-6 text-muted-foreground">
            <HugeiconsIcon icon={QrCodeIcon} size={22} className="mt-0.5 shrink-0 text-primary" />
            Scanning the QR code on a Dawrah certificate opens this page with its certificate ID filled in automatically.
          </p>
        )}
      </div>
    </div>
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
