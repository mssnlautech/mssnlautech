"use client";

import { useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest } from "@/lib/api/client";
import { formatDate } from "@/lib/format";
import { fileKind, fileSize, materialTypeLabel, semesterLabel, type ReviewMaterial, type ReviewPage } from "@/lib/library";
import { cn } from "@/lib/utils";

type Tab = "pending" | "approved" | "rejected";
const TABS: { key: Tab; label: string }[] = [
  { key: "pending", label: "Waiting for review" },
  { key: "approved", label: "In the library" },
  { key: "rejected", label: "Rejected" },
];

/**
 * The Academic directorate's queue: open each file, then approve it into the library or reject it
 * with a reason the uploader sees. Anything can be taken down later. The backend checks the role
 * on every call (LIBRARY_REVIEW_ROLES in backend/src/routes/library.ts).
 */
export function LibraryReview({ initial }: { initial: ReviewPage }) {
  const [tab, setTab] = useState<Tab>("pending");
  const [materials, setMaterials] = useState(initial.materials);
  const [counts, setCounts] = useState(initial.counts);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const latest = useRef(0);

  async function load(next: Tab, nextPage: number) {
    const ticket = ++latest.current;
    setLoading(true);
    setError(undefined);
    const res = await apiRequest<ReviewPage>(`/api/admin/library/materials?status=${next}${nextPage > 1 ? `&page=${nextPage}` : ""}`);
    if (ticket !== latest.current) return;
    setLoading(false);
    if (!res.ok) return setError(res.error.message);
    setMaterials((current) => (nextPage === 1 ? res.data.materials : [...current, ...res.data.materials]));
    setCounts(res.data.counts);
    setPage(nextPage);
    setHasMore(res.data.hasMore);
  }

  /** A material has left this tab (reviewed or taken down). */
  function settled(id: string, from: Tab, to: Tab | null) {
    setMaterials((list) => list.filter((m) => m.id !== id));
    setCounts((c) => ({ ...c, [from]: Math.max(0, c[from] - 1), ...(to ? { [to]: c[to] + 1 } : {}) }));
  }

  return (
    <div>
      <div role="tablist" aria-label="Materials by status" className="mb-5 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => {
              setTab(t.key);
              void load(t.key, 1);
            }}
            className={cn(
              "h-10 rounded-full px-4 text-sm font-medium ring-1 ring-foreground/10 transition-colors",
              tab === t.key ? "bg-primary text-primary-foreground" : "bg-card text-foreground hover:bg-brand-tint",
            )}
          >
            {t.label} <span className="ml-1 opacity-75">{counts[t.key]}</span>
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mb-4 rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
          {error}
        </p>
      )}

      <div role="tabpanel" aria-busy={loading}>
        {materials.length === 0 && !loading ? (
          <p className="rounded-xl border border-dashed bg-card p-8 text-center text-muted-foreground">
            {tab === "pending" ? "Nothing is waiting for review." : "Nothing here yet."}
          </p>
        ) : (
          <ul className={cn("space-y-4", loading && "opacity-60")}>
            {materials.map((m) => (
              <ReviewCard key={m.id} material={m} onSettled={settled} />
            ))}
          </ul>
        )}
      </div>

      {hasMore && (
        <div className="mt-6 flex justify-center">
          <Button variant="outline" className="h-10 px-5" disabled={loading} onClick={() => void load(tab, page + 1)}>
            {loading ? "Loading…" : "Load more"}
          </Button>
        </div>
      )}
    </div>
  );
}

function ReviewCard({ material: m, onSettled }: { material: ReviewMaterial; onSettled: (id: string, from: Tab, to: Tab | null) => void }) {
  const [busy, setBusy] = useState<"file" | "approve" | "reject" | "remove" | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const when = [m.session, semesterLabel(m.semester)].filter(Boolean).join(" · ");

  async function openFile() {
    setBusy("file");
    setError(undefined);
    const res = await apiRequest<{ url: string }>(`/api/admin/library/materials/${m.id}/file`);
    setBusy(null);
    if (!res.ok) return setError(res.error.message);
    window.location.assign(res.data.url);
  }

  async function review(decision: "approve" | "reject") {
    if (decision === "reject" && reason.trim().length < 3) return setError("Say why, so the uploader can fix it.");
    setBusy(decision);
    setError(undefined);
    const res = await apiRequest(`/api/admin/library/materials/${m.id}/review`, {
      method: "POST",
      body: decision === "approve" ? { decision } : { decision, reason: reason.trim() },
    });
    setBusy(null);
    if (!res.ok) {
      if (res.error.code === "not_pending") return setError("Someone else has already reviewed this. Refresh the page to see where it is now.");
      return setError(res.error.fieldErrors?.reason?.[0] ?? res.error.message);
    }
    onSettled(m.id, "pending", decision === "approve" ? "approved" : "rejected");
  }

  async function takeDown() {
    if (!window.confirm(`Delete “${m.title}” and its file for good? Nobody will be able to download it again.`)) return;
    setBusy("remove");
    setError(undefined);
    const res = await apiRequest(`/api/admin/library/materials/${m.id}`, { method: "DELETE" });
    setBusy(null);
    if (!res.ok && res.error.status !== 404) return setError(res.error.message);
    onSettled(m.id, m.status, null);
  }

  return (
    <li className="rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted-foreground">
            <span className="rounded-full bg-brand-tint px-2.5 py-1 text-primary">{materialTypeLabel(m.type)}</span>
            <span className="ml-2">
              {fileKind(m.fileType)} · {fileSize(m.sizeBytes)}
            </span>
          </p>
          <h2 className="mt-3 font-heading text-lg font-semibold text-primary">{m.title}</h2>
          <p className="text-sm font-medium">
            {m.courseCode} <span className="font-normal text-muted-foreground">· {m.courseTitle}</span>
            {m.level && <span className="font-normal text-muted-foreground"> · {m.level} Level</span>}
          </p>
          {when && <p className="text-sm text-muted-foreground">{when}</p>}
          {m.description && <p className="mt-2 text-sm text-muted-foreground">{m.description}</p>}
          <dl className="mt-3 grid gap-x-6 gap-y-1 text-xs text-muted-foreground sm:grid-cols-2">
            <div>
              <dt className="inline font-medium text-foreground">Shared by </dt>
              <dd className="inline">{m.uploaderName ? `${m.uploaderName} (${m.uploaderMatric})` : "A member who has since left"}</dd>
            </div>
            <div>
              <dt className="inline font-medium text-foreground">File </dt>
              <dd className="inline break-all">{m.originalFilename}</dd>
            </div>
            <div>
              <dt className="inline font-medium text-foreground">Shared on </dt>
              <dd className="inline">{formatDate(m.createdAt)}</dd>
            </div>
            {m.reviewedAt && (
              <div>
                <dt className="inline font-medium text-foreground">Reviewed on </dt>
                <dd className="inline">{formatDate(m.reviewedAt)}</dd>
              </div>
            )}
            {m.status === "approved" && (
              <div>
                <dt className="inline font-medium text-foreground">Downloads </dt>
                <dd className="inline">{m.downloads}</dd>
              </div>
            )}
          </dl>
          {m.duplicateOf && (
            <p className="mt-3 flex gap-2 rounded-lg bg-amber-100 p-3 text-sm text-amber-900">
              <HugeiconsIcon icon={Alert02Icon} size={18} className="shrink-0" />
              <span>The same file is already shared for this course as “{m.duplicateOf}”.</span>
            </p>
          )}
          {m.status === "rejected" && m.rejectionReason && (
            <p className="mt-3 rounded-lg bg-muted p-3 text-sm">
              <span className="font-medium">Reason given:</span> {m.rejectionReason}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="h-10 px-4" disabled={busy !== null} onClick={() => void openFile()}>
            {busy === "file" ? "Preparing…" : "Open file"}
          </Button>
          {m.status === "pending" && !rejecting && (
            <>
              <Button className="h-10 px-4" disabled={busy !== null} onClick={() => void review("approve")}>
                {busy === "approve" ? "Approving…" : "Approve"}
              </Button>
              <Button variant="outline" className="h-10 px-4 text-destructive" disabled={busy !== null} onClick={() => setRejecting(true)}>
                Reject
              </Button>
            </>
          )}
          {m.status !== "pending" && (
            <Button variant="ghost" className="h-10 px-4 text-destructive" disabled={busy !== null} onClick={() => void takeDown()}>
              {busy === "remove" ? "Deleting…" : "Take down"}
            </Button>
          )}
        </div>
      </div>

      {rejecting && (
        <div className="mt-4 rounded-lg bg-muted p-4">
          <label htmlFor={`reason-${m.id}`} className="text-sm font-medium">
            Why isn&apos;t it going in? The uploader sees this.
          </label>
          <Textarea
            id={`reason-${m.id}`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={300}
            placeholder="e.g. The pages are too blurry to read. Please scan them again in good light."
            className="mt-2 min-h-20 bg-card"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="destructive" className="h-10 px-4" disabled={busy !== null} onClick={() => void review("reject")}>
              {busy === "reject" ? "Rejecting…" : "Reject with this reason"}
            </Button>
            <Button variant="ghost" className="h-10 px-4" disabled={busy !== null} onClick={() => setRejecting(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
    </li>
  );
}
