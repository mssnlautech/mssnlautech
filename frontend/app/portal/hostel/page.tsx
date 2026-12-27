import type { Metadata } from "next";
import { HugeiconsIcon } from "@hugeicons/react";
import { InformationCircleIcon } from "@hugeicons/core-free-icons";
import { PortalPageHeader } from "@/components/portal/page-header";
import { budgetBands, hostelSteps, moveInOptions, preferredAreas, roomTypes } from "@/lib/content/hostels";
import { requirePortalMember } from "@/lib/auth/session";
import type { HostelRequest } from "@/lib/portal/data";

export const metadata: Metadata = { title: "Hostel" };

// PLACEHOLDER: a written brief of everything this page should do, with dummy data.
// The UI is to be built from it. Delete this brief once the real page is in place.

const card = "rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:p-6";

const labels = (opts: readonly (string | { label: string })[]) => opts.map((o) => (typeof o === "string" ? o : o.label)).join(" · ");

const formFields = [
  { field: "Preferred area", input: "Select", options: labels(preferredAreas), rule: "Required" },
  { field: "Room type", input: "Select", options: labels(roomTypes), rule: "Required" },
  { field: "Budget per session", input: "Select", options: labels(budgetBands), rule: "Required" },
  { field: "When do you need it?", input: "Select", options: labels(moveInOptions), rule: "Required" },
  {
    field: "WhatsApp number",
    input: "Phone",
    options: "Placeholder: 0803 123 4567. Hint: “Welfare will send your options here.”",
    rule: "Required. Nigerian mobile (0803… or +234803…); ignore spaces and dashes",
  },
  {
    field: "Anything else?",
    input: "Textarea",
    options: "Placeholder: “e.g. close to the Engineering faculty, need a quiet place to study”",
    rule: "Optional, max 500 characters",
  },
];

const safetyTips = [
  "Inspect the room in person before paying anything.",
  "Pay the landlord or caretaker directly and collect a written receipt.",
  "MSSN never asks you to pay rent or agent fees to an executive.",
];

const statusStages = [
  { status: "submitted", meaning: "Request received. Show as done." },
  { status: "reviewing", meaning: "A Welfare officer is checking hostels. Show as in progress." },
  { status: "matched", meaning: "Show the matched hostel's name, area and landlord contact." },
  { status: "closed", meaning: "Hide the progress steps and show a “Closed” badge." },
];

// Dummy data: what a member with an active request would see.
const sampleRequests: HostelRequest[] = [
  {
    reference: "HST-2026-0042",
    submittedAt: "2026-09-21",
    preferredArea: "Under G",
    roomType: "Self-contain",
    budgetLabel: "₦100,000 – ₦200,000",
    moveIn: "asap",
    notes: "Near Engineering",
    status: "reviewing",
  },
  {
    reference: "HST-2026-0017",
    submittedAt: "2026-09-02",
    preferredArea: "Adenike",
    roomType: "Single room",
    budgetLabel: "Under ₦100,000",
    moveIn: "asap",
    notes: null,
    status: "matched",
    match: { hostelName: "Al-Barakah Lodge", area: "Adenike", contact: "Mr Adewale, 0803 000 0000" },
  },
];

export default async function HostelPage() {
  await requirePortalMember("/portal/hostel");
  return (
    <>
      <PortalPageHeader
        title="Hostel"
        description="Find safe, affordable accommodation near campus through the Welfare Directorate's verified hostel list."
      />

      <div role="note" className="mb-6 flex gap-3 rounded-xl bg-brand-tint p-4 text-sm text-primary">
        <HugeiconsIcon icon={InformationCircleIcon} size={20} className="shrink-0" />
        <p>
          <strong className="font-semibold">Page brief (placeholder).</strong> This page lists the features the Hostel page
          needs, with dummy data. Build the UI from it, then remove this brief.
        </p>
      </div>

      <div className="space-y-6">
        <Brief n={1} title="Request form" intro="Shown when the member has no active request.">
          <p className="text-sm text-muted-foreground">
            Heading “Request a hostel”. Under it: “We&apos;ll match you with sisters&apos; hostels, based on your profile”
            (“brothers&apos;” for male members; gender comes from the profile and links to /portal/profile). Submit button:
            “Send request” (“Sending…” while pending).
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-160 text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr className="border-b border-border">
                  <th scope="col" className="py-2 pr-4 font-medium">Field</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Input</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Options / copy</th>
                  <th scope="col" className="py-2 font-medium">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border align-top">
                {formFields.map((f) => (
                  <tr key={f.field}>
                    <td className="py-3 pr-4 font-medium whitespace-nowrap">{f.field}</td>
                    <td className="py-3 pr-4">{f.input}</td>
                    <td className="py-3 pr-4 text-muted-foreground">{f.options}</td>
                    <td className="py-3 text-muted-foreground">{f.rule}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-sm text-muted-foreground">
            Validate on the server and show errors under each field. Until accounts are live, a valid submit shows: “Your
            request is valid, but member accounts are not live yet, so it hasn&apos;t been sent to Welfare.”
          </p>
        </Brief>

        <Brief n={2} title="How it works" intro="Side card (deep green), three numbered steps.">
          <ol className="space-y-2 text-sm">
            {hostelSteps.map((s, i) => (
              <li key={s.title}>
                <span className="font-medium">
                  {i + 1}. {s.title}:
                </span>{" "}
                <span className="text-muted-foreground">{s.body}</span>
              </li>
            ))}
          </ol>
        </Brief>

        <Brief n={3} title="Stay safe" intro="Side card with three tips.">
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {safetyTips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </Brief>

        <Brief n={4} title="Request status" intro="Replaces the form once the member has a request.">
          <p className="text-sm text-muted-foreground">
            Heading “Your request”, the date sent and reference, then the area, room type and budget, then the progress
            steps “Request received → Welfare is reviewing → Matched”.
          </p>
          <ul className="mt-3 space-y-1 text-sm">
            {statusStages.map((s) => (
              <li key={s.status}>
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{s.status}</code>{" "}
                <span className="text-muted-foreground">{s.meaning}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm font-medium">Dummy requests</p>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-muted p-4 font-mono text-xs leading-relaxed">
            {JSON.stringify(sampleRequests, null, 2)}
          </pre>
        </Brief>

        <Brief n={5} title="Data & wiring" intro="What already exists for the page to use.">
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>
              <code className="font-mono text-xs">getHostelRequest(member)</code> and the{" "}
              <code className="font-mono text-xs">HostelRequest</code> type in lib/portal/data.ts. It returns null (no
              request) until the backend lands.
            </li>
            <li>All option lists and copy live in lib/content/hostels.ts. Import them, don&apos;t retype them.</li>
            <li>
              Form fields: reuse SelectField, TextField, TextAreaField and FormNotice from components/auth/form-fields.tsx,
              with a server action and useActionState (see the Profile page for the pattern).
            </li>
            <li>Already linked from: the portal sidebar, the dashboard Hostel panel, and the “Get a hostel” CTA on the homepage and Welfare page.</li>
          </ul>
        </Brief>

        <Brief n={6} title="Design rules" intro="From docs/DESIGN_REFERENCE.md §7.">
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Build on shadcn/ui components; match the card style used on Profile and Dues.</li>
            <li>Hugeicons only (the page icon is BedBunkIcon).</li>
            <li>Deep green for headings, links and buttons on white. Lime only on deep green, or as a fill with dark text.</li>
            <li>Mobile first: two-column layout from the lg breakpoint, single column below.</li>
          </ul>
        </Brief>
      </div>
    </>
  );
}

function Brief({ n, title, intro, children }: { n: number; title: string; intro: string; children: React.ReactNode }) {
  const id = `brief-${n}`;
  return (
    <section aria-labelledby={id} className={card}>
      <h2 id={id} className="font-heading text-lg font-semibold text-primary">
        {n}. {title}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{intro}</p>
      <div className="mt-4">{children}</div>
    </section>
  );
}
