"use client";

import { useState } from "react";
import { apiRequest } from "@/lib/api/client";

/** Asks the backend for a short-lived link to one essay (or acceptance fee receipt), then lets the browser download it. */
export function GoldenInkDownload({ id, kind = "essay" }: { id: string; kind?: "essay" | "admission_letter" }) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  async function download() {
    setState("busy");
    const res = await apiRequest<{ url: string }>(`/api/admin/golden-ink/submissions/${id}/file${kind === "essay" ? "" : `?kind=${kind}`}`);
    if (!res.ok) return setState("failed");
    setState("idle");
    window.location.assign(res.data.url);
  }

  return (
    <button type="button" onClick={download} disabled={state === "busy"} className="font-medium text-primary underline-offset-4 hover:underline disabled:opacity-60">
      {state === "busy" ? "Preparing…" : state === "failed" ? "Failed, try again" : "Download"}
    </button>
  );
}
