import type { Metadata } from "next";
import { HugeiconsIcon } from "@hugeicons/react";
import { CheckmarkCircle02Icon, Shield01Icon, WhatsappIcon } from "@hugeicons/core-free-icons";
import { AwaitingConfirmation } from "@/components/portal/awaiting-confirmation";
import { PortalPageHeader } from "@/components/portal/page-header";
import { HostelRequestForm } from "@/components/portal/hostel-form";
import { Badge } from "@/components/ui/badge";
import { requirePortalMember } from "@/lib/auth/session";
import { hostelSteps, moveInOptions } from "@/lib/content/hostels";
import { formatDate } from "@/lib/format";
import { getHostelRequest, type HostelRequest } from "@/lib/portal/data";

export const metadata: Metadata = { title: "Hostel" };

const card = "rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:p-6";

const safetyTips = [
  "Inspect the room in person before paying anything.",
  "Pay the landlord or caretaker directly and collect a written receipt.",
  "MSSN never asks you to pay rent or agent fees to an executive.",
];

export default async function HostelPage() {
  const member = await requirePortalMember("/portal/hostel");
  const request = await getHostelRequest();
  // A closed request is over; the member may ask again.
  const active = request && request.status !== "closed" ? request : null;

  return (
    <>
      <PortalPageHeader
        title="Hostel"
        description="Find safe, affordable accommodation near campus through the Welfare Directorate's verified hostel list."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.6fr)]">
        <section aria-labelledby="hostel-heading" className={card}>
          {active ? (
            <RequestStatus request={active} />
          ) : (
            <>
              <h2 id="hostel-heading" className="font-heading text-lg font-semibold text-primary">
                Request a hostel
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                We&apos;ll match you with {member.gender === "female" ? "sisters’" : "brothers’"} hostels, based on your profile.
              </p>
              {request?.status === "closed" && (
                <p className="mt-4 rounded-lg bg-muted p-3 text-sm text-muted-foreground">
                  Your last request ({request.reference}) is closed. You can send a new one below.
                </p>
              )}
              <div className="mt-6">
                {member.verificationStatus === "verified" ? (
                  <HostelRequestForm />
                ) : (
                  <AwaitingConfirmation>You can request a hostel once an executive confirms your matric number.</AwaitingConfirmation>
                )}
              </div>
            </>
          )}
        </section>

        <div className="min-w-0 space-y-6">
          <section aria-labelledby="how-heading" className="rounded-xl bg-brand-deep p-5 text-white sm:p-6">
            <h2 id="how-heading" className="font-heading text-lg font-semibold">
              How it works
            </h2>
            <ol className="mt-4 space-y-3 text-sm">
              {hostelSteps.map((s, i) => (
                <li key={s.title} className="flex gap-3">
                  <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-white/15 text-xs font-semibold">
                    {i + 1}
                  </span>
                  <span>
                    <span className="font-medium">{s.title}.</span> <span className="text-white/80">{s.body}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="safety-heading" className={card}>
            <h2 id="safety-heading" className="flex items-center gap-2 font-heading text-lg font-semibold text-primary">
              <HugeiconsIcon icon={Shield01Icon} size={20} />
              Stay safe
            </h2>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {safetyTips.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}

const STAGES = ["submitted", "reviewing", "matched"] as const;
const stageLabels = { submitted: "Request received", reviewing: "Welfare is reviewing", matched: "Matched" } as const;

function RequestStatus({ request }: { request: HostelRequest }) {
  const reached = STAGES.indexOf(request.status as (typeof STAGES)[number]);
  const moveIn = moveInOptions.find((o) => o.value === request.moveIn)?.label ?? request.moveIn;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="hostel-heading" className="font-heading text-lg font-semibold text-primary">
          Your request
        </h2>
        <span className="font-mono text-xs text-muted-foreground">{request.reference}</span>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">Sent {formatDate(request.submittedAt)}</p>

      <dl className="mt-5 grid gap-3 sm:grid-cols-2">
        {[
          ["Area", request.preferredArea],
          ["Room type", request.roomType],
          ["Budget", request.budgetLabel],
          ["Needed", moveIn],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg bg-muted p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 font-medium">{value}</dd>
          </div>
        ))}
      </dl>

      <ol className="mt-6 space-y-3" aria-label="Progress">
        {STAGES.map((stage, i) => {
          const done = i <= reached;
          return (
            <li key={stage} className="flex items-center gap-3 text-sm">
              <span
                aria-hidden
                className={`grid size-6 shrink-0 place-items-center rounded-full ${done ? "bg-brand-tint text-primary" : "bg-muted text-muted-foreground"}`}
              >
                {done ? <HugeiconsIcon icon={CheckmarkCircle02Icon} size={16} /> : i + 1}
              </span>
              <span className={done ? "font-medium" : "text-muted-foreground"}>
                {stageLabels[stage]}
                {stage === "reviewing" && request.status === "reviewing" && <span className="text-muted-foreground"> — usually within 3 working days</span>}
              </span>
            </li>
          );
        })}
      </ol>

      {request.status === "matched" && request.match && (
        <div className="mt-6 rounded-xl bg-brand-tint p-4">
          <p className="flex items-center gap-2 font-heading font-semibold text-primary">
            <HugeiconsIcon icon={CheckmarkCircle02Icon} size={18} />
            We found you a hostel
          </p>
          <p className="mt-2 text-sm">
            <strong className="font-semibold">{request.match.hostelName}</strong>, {request.match.area}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-sm">
            <HugeiconsIcon icon={WhatsappIcon} size={16} className="text-primary" />
            {request.match.contact}
          </p>
          <p className="mt-3 text-xs text-muted-foreground">
            Inspect the room in person before paying anything, and pay the landlord directly. MSSN never asks for rent or agent fees.
          </p>
        </div>
      )}

      {request.status !== "matched" && <Badge className="mt-6 bg-brand-tint text-primary">{request.status === "submitted" ? "Received" : "In review"}</Badge>}
    </>
  );
}
