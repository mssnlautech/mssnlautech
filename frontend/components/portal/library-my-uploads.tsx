"use client";

import { useState } from "react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";
import { formatDate } from "@/lib/format";
import { LIBRARY_SHARE_PATH, fileSize, materialTypeLabel, type MaterialStatus, type MyMaterial } from "@/lib/library";
import { cn } from "@/lib/utils";

const STATUS: Record<MaterialStatus, { label: string; className: string }> = {
  uploading: { label: "Upload not finished", className: "bg-muted text-muted-foreground" },
  pending: { label: "Waiting for review", className: "bg-amber-100 text-amber-900" },
  approved: { label: "In the library", className: "bg-brand-tint text-primary" },
  rejected: { label: "Not added", className: "bg-destructive/10 text-destructive" },
};

/** The member's own uploads: where each one is in review, why one was turned down, and a way to remove it. */
export function LibraryMyUploads({ initial, canShare }: { initial: MyMaterial[]; canShare: boolean }) {
  const [materials, setMaterials] = useState(initial);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();

  async function remove(m: MyMaterial) {
    const what = m.status === "approved" ? "It will no longer be in the library for anyone." : "It won't be reviewed.";
    if (!window.confirm(`Remove “${m.title}”? ${what}`)) return;
    setBusy(m.id);
    setError(undefined);
    const res = await apiRequest(`/api/library/me/materials/${m.id}`, { method: "DELETE" });
    setBusy(undefined);
    if (!res.ok && res.error.status !== 404) return setError(res.error.message);
    setMaterials((list) => list.filter((x) => x.id !== m.id));
  }

  if (materials.length === 0) {
    return (
      <div className="rounded-xl border border-dashed bg-card p-8 text-center">
        <p className="font-medium text-primary">You haven&apos;t shared anything yet.</p>
        {canShare && (
          <Link href={LIBRARY_SHARE_PATH} className={cn(buttonVariants(), "mt-4 h-10 px-4")}>
            Share a material
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
          {error}
        </p>
      )}
      <ul className="space-y-3">
        {materials.map((m) => {
          const status = STATUS[m.status];
          return (
            <li key={m.id} className="rounded-xl bg-card p-5 shadow-xs ring-1 ring-foreground/10">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className={cn("inline-block rounded-full px-2.5 py-1 text-xs font-medium", status.className)}>{status.label}</span>
                  <h2 className="mt-2 font-heading text-lg font-semibold text-primary">{m.title}</h2>
                  <p className="text-sm">
                    {m.courseCode} <span className="text-muted-foreground">· {m.courseTitle}</span>
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {materialTypeLabel(m.type)} · {m.originalFilename} · {fileSize(m.sizeBytes)} · shared {formatDate(m.createdAt)}
                    {m.status === "approved" && ` · ${m.downloads} ${m.downloads === 1 ? "download" : "downloads"}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void remove(m)}
                  disabled={busy === m.id}
                  className="text-sm font-medium text-destructive underline-offset-4 hover:underline disabled:opacity-60"
                >
                  {busy === m.id ? "Removing…" : "Remove"}
                </button>
              </div>
              {m.status === "rejected" && m.rejectionReason && (
                <p className="mt-3 rounded-lg bg-muted p-3 text-sm">
                  <span className="font-medium">Reviewer&apos;s note:</span> {m.rejectionReason}
                </p>
              )}
              {m.status === "uploading" && (
                <p className="mt-3 text-sm text-muted-foreground">The file never finished uploading. Remove this and share it again.</p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
