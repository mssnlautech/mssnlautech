import { HugeiconsIcon } from "@hugeicons/react";
import { LockIcon } from "@hugeicons/core-free-icons";

/** Shown in place of a form only verified members may send, so nobody writes one that is then refused. */
export function AwaitingConfirmation({ children }: { children: React.ReactNode }) {
  return (
    <p role="note" className="flex items-start gap-3 rounded-lg bg-muted p-4 text-sm">
      <HugeiconsIcon icon={LockIcon} size={20} className="mt-0.5 shrink-0 text-primary" />
      <span>Your membership is awaiting confirmation. {children}</span>
    </p>
  );
}
