import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GoldenInkDownload } from "@/components/portal/golden-ink-download";
import { PortalPageHeader } from "@/components/portal/page-header";
import { buttonVariants } from "@/components/ui/button";
import { redirectToLogin, requireMember } from "@/lib/auth/session";
import { backendGet } from "@/lib/backend";
import { goldenInk } from "@/lib/content/golden-ink";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Golden Ink submissions", robots: { index: false } };

type Submission = {
  id: string;
  name: string;
  matricNumber: string;
  email: string;
  category: string;
  question: number;
  status: string;
  submittedAt: string;
  filename: string;
  sizeBytes: number;
};

/**
 * Organisers' view of the Golden Ink entries: every submission, a CSV export and each essay.
 * The backend decides who may see it (GOLDEN_INK_STAFF_ROLES in backend/src/routes/golden-ink.ts);
 * everyone else gets a 404. Not linked from the portal menu.
 */
export default async function GoldenInkSubmissionsPage() {
  await requireMember("/portal/golden-ink");
  const res = await backendGet<{ submissions: Submission[] }>("/api/admin/golden-ink/submissions");
  if (!res.ok) {
    if (res.status === 401) return redirectToLogin("/portal/golden-ink");
    if (res.status === 403) notFound();
    throw new Error("The member service is unavailable right now.");
  }
  const { submissions } = res.data;

  return (
    <>
      <PortalPageHeader title="Golden Ink submissions" description={`${submissions.length} ${submissions.length === 1 ? "entry" : "entries"} received so far.`}>
        {/* A plain link, so the browser downloads the file with the member's session cookie. */}
        <a href="/api/admin/golden-ink/submissions.csv" download className={cn(buttonVariants({ size: "lg" }), "h-10 px-4")}>
          Export CSV
        </a>
      </PortalPageHeader>

      {goldenInk.categories.map((c) => {
        const rows = submissions.filter((s) => s.category === c.id);
        return (
          <section key={c.id} aria-labelledby={`entries-${c.id}`} className="mb-10">
            <h2 id={`entries-${c.id}`} className="font-heading text-xl font-semibold text-primary">
              {c.name} <span className="font-sans text-sm font-medium text-muted-foreground">{rows.length}</span>
            </h2>
            {rows.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed p-6 text-muted-foreground">No entries yet.</p>
            ) : (
              <div className="mt-3 overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
                <table className="w-full text-left text-sm">
                  <thead className="bg-brand-tint text-muted-foreground">
                    <tr>
                      {["Name", "Matric number", "Email", "Question", "Submitted", "Essay"].map((h) => (
                        <th key={h} scope="col" className="px-4 py-3 font-medium whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((s) => (
                      <tr key={s.id} className="border-t">
                        <td className="px-4 py-3 font-medium">{s.name}</td>
                        <td className="px-4 py-3 font-mono">{s.matricNumber}</td>
                        <td className="px-4 py-3">{s.email}</td>
                        <td className="px-4 py-3">{s.question}</td>
                        <td className="px-4 py-3 whitespace-nowrap">{formatDate(s.submittedAt)}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <GoldenInkDownload id={s.id} />
                          <span className="ml-2 text-muted-foreground">{Math.max(1, Math.round(s.sizeBytes / 1024))} KB</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}
