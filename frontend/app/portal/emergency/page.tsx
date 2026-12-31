import type { Metadata } from "next";
import { HugeiconsIcon } from "@hugeicons/react";
import { Call02Icon, CheckmarkCircle02Icon, InformationCircleIcon } from "@hugeicons/core-free-icons";
import { AwaitingConfirmation } from "@/components/portal/awaiting-confirmation";
import { EmergencyRequestForm } from "@/components/portal/emergency-form";
import { PortalPageHeader } from "@/components/portal/page-header";
import { Badge } from "@/components/ui/badge";
import { requirePortalMember } from "@/lib/auth/session";
import { emergencyNotes, emergencyTypeLabel } from "@/lib/content/welfare";
import { formatDate } from "@/lib/format";
import { getEmergencyRequests, type EmergencyRequest } from "@/lib/portal/data";

export const metadata: Metadata = { title: "Emergency help" };

const card = "rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:p-6";
const naira = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 });

export default async function EmergencyPage() {
  const member = await requirePortalMember("/portal/emergency");
  const requests = await getEmergencyRequests();
  const pending = requests.find((r) => r.status === "pending") ?? null;
  const past = requests.filter((r) => r.status !== "pending");

  return (
    <>
      <PortalPageHeader
        title="Emergency help"
        description="If something has gone badly wrong — money, health, housing — the Welfare Directorate's emergency fund can step in."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.6fr)]">
        <div className="min-w-0 space-y-6">
          <section aria-labelledby="emergency-heading" className={card}>
            {pending ? (
              <PendingRequest request={pending} />
            ) : (
              <>
                <h2 id="emergency-heading" className="font-heading text-lg font-semibold text-primary">
                  Ask for help
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Only the Welfare Directorate sees what you write. You can have one request waiting at a time.
                </p>
                <div className="mt-6">
                  {member.verificationStatus === "verified" ? (
                    <EmergencyRequestForm />
                  ) : (
                    <AwaitingConfirmation>
                      You can send a request once an executive confirms your matric number. If it can&apos;t wait, speak to a Welfare officer directly.
                    </AwaitingConfirmation>
                  )}
                </div>
              </>
            )}
          </section>

          {past.length > 0 && (
            <section aria-labelledby="past-heading" className={card}>
              <h2 id="past-heading" className="font-heading text-lg font-semibold text-primary">
                Past requests
              </h2>
              <ul className="mt-4 divide-y divide-border">
                {past.map((r) => (
                  <DecidedRequest key={r.reference} request={r} />
                ))}
              </ul>
            </section>
          )}
        </div>

        <section aria-labelledby="notes-heading" className="h-fit rounded-xl bg-brand-deep p-5 text-white sm:p-6">
          <h2 id="notes-heading" className="flex items-center gap-2 font-heading text-lg font-semibold">
            <HugeiconsIcon icon={InformationCircleIcon} size={20} />
            Before you ask
          </h2>
          <ul className="mt-4 space-y-3 text-sm text-white/85">
            {emergencyNotes.map((n) => (
              <li key={n} className="flex gap-2">
                <HugeiconsIcon icon={CheckmarkCircle02Icon} size={16} className="mt-0.5 shrink-0" />
                {n}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

function PendingRequest({ request }: { request: EmergencyRequest }) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="emergency-heading" className="font-heading text-lg font-semibold text-primary">
          Your request
        </h2>
        <span className="font-mono text-xs text-muted-foreground">{request.reference}</span>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Sent {formatDate(request.submittedAt)} · {emergencyTypeLabel(request.type)}
        {request.amountRequestedNaira !== null && <> · asked for {naira.format(request.amountRequestedNaira)}</>}
      </p>
      <p className="mt-4 rounded-lg bg-muted p-4 text-sm wrap-anywhere whitespace-pre-line">{request.details}</p>
      <p className="mt-4 flex items-start gap-2 rounded-lg bg-brand-tint p-4 text-sm text-primary">
        <HugeiconsIcon icon={Call02Icon} size={18} className="mt-0.5 shrink-0" />
        The Welfare Directorate is reviewing it. An officer will call you, usually within 2 working days.
      </p>
    </>
  );
}

function DecidedRequest({ request }: { request: EmergencyRequest }) {
  const approved = request.status === "approved";
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{emergencyTypeLabel(request.type)}</span>
        <Badge className={approved ? "bg-brand-tint text-primary" : "bg-muted text-muted-foreground"}>{approved ? "Approved" : "Declined"}</Badge>
        <span className="ml-auto text-xs text-muted-foreground">
          {formatDate(request.submittedAt)} · {request.reference}
        </span>
      </div>
      {request.decision && (
        <div className="mt-2 text-sm">
          {approved && request.decision.amountApprovedNaira !== null && (
            <p>
              Approved: <strong className="font-semibold">{naira.format(request.decision.amountApprovedNaira)}</strong>
            </p>
          )}
          <p className="mt-1 rounded-lg bg-muted p-3 wrap-anywhere whitespace-pre-line text-muted-foreground">{request.decision.note}</p>
        </div>
      )}
    </li>
  );
}
