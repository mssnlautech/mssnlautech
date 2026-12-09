"use client";

import { useEffect, useState } from "react";
import { RegisterForm } from "@/components/auth/register-form";
import { apiRequest } from "@/lib/api/client";

type SetupState = "checking" | "open" | "closed" | "unavailable";

export function FirstAdminSetup() {
  const [state, setState] = useState<SetupState>("checking");

  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<{ available: boolean }>("/api/auth/first-admin-setup", { signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      if (!result.ok) {
        setState("unavailable");
        return;
      }
      setState(result.data.available ? "open" : "closed");
    });
    return () => controller.abort();
  }, []);

  if (state === "checking") {
    return <p role="status" className="text-sm text-muted-foreground">Checking whether setup is available…</p>;
  }
  if (state === "unavailable") {
    return (
      <p role="alert" className="rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
        We couldn&apos;t check setup right now. Please refresh the page or contact the site administrator.
      </p>
    );
  }
  if (state === "closed") {
    return (
      <p role="status" className="rounded-lg bg-brand-tint p-4 text-sm text-primary">
        First administrator setup is closed. Sign in at the Dawrah organizer page if you already have access.
      </p>
    );
  }

  return (
    <div className="space-y-5">
      <p className="rounded-lg bg-brand-tint p-4 text-sm text-primary">
        This private setup is only for the first site administrator. Your email must be verified before you can sign in.
      </p>
      <RegisterForm firstAdminSetup />
    </div>
  );
}
