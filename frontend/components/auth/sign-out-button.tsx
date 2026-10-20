"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Logout01Icon } from "@hugeicons/core-free-icons";
import { apiRequest } from "@/lib/api/client";
import { cn } from "@/lib/utils";

/**
 * Ends the session through POST /api/auth/sign-out (the backend clears the cookie), then goes to
 * the sign-in page and refreshes, so no portal page stays in the router cache. `everywhere`
 * uses sign-out-all instead, ending every session of the account.
 */
export function SignOutButton({ everywhere = false, className, children }: { everywhere?: boolean; className?: string; children?: React.ReactNode }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function signOut() {
    if (pending) return;
    setPending(true);
    setError(undefined);
    const result = await apiRequest(everywhere ? "/api/auth/sign-out-all" : "/api/auth/sign-out", { method: "POST" });
    // Already signed out counts as done.
    if (result.ok || result.error.status === 401) {
      router.replace("/login?signed_out=1");
      router.refresh();
      return;
    }
    setError(result.error.message);
    setPending(false);
  }

  return (
    <>
      <button type="button" onClick={signOut} disabled={pending} aria-busy={pending || undefined} className={cn("disabled:opacity-60", className)}>
        {children ?? (
          <>
            <HugeiconsIcon icon={Logout01Icon} size={18} />
            {pending ? "Signing out…" : "Sign out"}
          </>
        )}
      </button>
      <span role="alert" className="block text-xs text-red-300 empty:hidden">
        {error}
      </span>
    </>
  );
}
