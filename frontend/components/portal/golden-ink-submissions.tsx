import { GoldenInkDownload } from "@/components/portal/golden-ink-download";
import { goldenInk } from "@/lib/content/golden-ink";
import { formatDate } from "@/lib/format";

/** One finished entry, as GET /api/admin/golden-ink/submissions returns it. */
export type GoldenInkSubmission = {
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
  /** null for entries sent before the form asked for it. */
  admissionLetter?: { filename: string; sizeBytes: number } | null;
};

const kb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`;

export const goldenInkEntryCount = (n: number) => `${n} ${n === 1 ? "entry" : "entries"} received so far.`;

/**
 * The Golden Ink entries, one table per category, each essay with a download link. Shared by
 * /organizer/golden-ink (the editor-in-chief's page) and /portal/golden-ink.
 */
export function GoldenInkSubmissions({ submissions }: { submissions: GoldenInkSubmission[] }) {
  return (
    <>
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
                      {["Name", "Matric number", "Email", "Question", "Submitted", "Essay", "Admission letter"].map((h) => (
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
                          <span className="ml-2 text-muted-foreground">{kb(s.sizeBytes)}</span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {s.admissionLetter ? (
                            <>
                              <GoldenInkDownload id={s.id} kind="admission_letter" />
                              <span className="ml-2 text-muted-foreground">{kb(s.admissionLetter.sizeBytes)}</span>
                            </>
                          ) : (
                            <span className="text-muted-foreground">Not asked for yet</span>
                          )}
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
