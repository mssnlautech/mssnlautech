import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { CheckmarkCircle02Icon, InformationCircleIcon } from "@hugeicons/core-free-icons";
import { ResendVerification } from "@/components/auth/resend-verification";
import { SignInForm } from "@/components/auth/sign-in-form";
import { isPortalPath, portalGate } from "@/lib/auth/portal-gate";
import { ORGANIZER_HOME_PATH, getCurrentMember, safeNextPath } from "@/lib/auth/session";
import { features } from "@/lib/features";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your MSSN LAUTECH account.",
};

type Notice = { tone: "success" | "error"; text: string; resend?: boolean };

// Where the backend's email confirmation link sends the browser when it fails.
const verifyErrors: Record<string, Notice> = {
  TOKEN_EXPIRED: { tone: "error", text: "That confirmation link has expired. Enter your email below and we'll send a new one.", resend: true },
  INVALID_TOKEN: { tone: "error", text: "That confirmation link isn't valid. Enter your email below and we'll send a new one.", resend: true },
  USER_NOT_FOUND: { tone: "error", text: "We couldn't find an account for that link. Check the email address or ask an administrator for help." },
};

function noticeFor(params: Record<string, string | string[] | undefined>): Notice | undefined {
  if (params.verified === "1") return { tone: "success", text: "Email confirmed. You can sign in now." };
  if (typeof params.error === "string") return verifyErrors[params.error] ?? { tone: "error", text: "That link didn't work. Please try again." };
  if (params.reset === "1") return { tone: "success", text: "Password changed. Sign in with your new password." };
  if (params.signed_out === "1") return { tone: "success", text: "You've signed out." };
  return undefined;
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  // Before launch, ?next= may still be a portal page: the preview group signs in here too.
  const next = safeNextPath(params.next) ?? (features.memberPortal ? undefined : ORGANIZER_HOME_PATH);
  const current = await getCurrentMember();
  if (current.status === "signed-in") {
    // A portal page this account can't open would only 404, so the organizer home instead.
    const hidden = next !== undefined && isPortalPath(next) && portalGate(current, features.memberPortal) === "not-found";
    redirect(hidden ? ORGANIZER_HOME_PATH : (next ?? "/portal"));
  }
  const notice = noticeFor(params);

  return (
    <>
      <h1 className="font-heading text-3xl font-semibold text-primary">
        {features.memberPortal ? "Welcome back" : "Organizer sign in"}
      </h1>
      <p className="mt-2 text-muted-foreground">
        {features.memberPortal ? "Sign in to your member portal." : "Sign in with your organizer account for Dawrah or Golden Ink."}
      </p>

      {notice && (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={cn(
            "mt-6 flex gap-3 rounded-lg p-4 text-sm",
            notice.tone === "error" ? "bg-destructive/10 text-destructive" : "bg-brand-tint text-primary",
          )}
        >
          <HugeiconsIcon icon={notice.tone === "error" ? InformationCircleIcon : CheckmarkCircle02Icon} size={20} className="shrink-0" />
          <p>{notice.text}</p>
        </div>
      )}
      {notice?.resend && (
        <div className="mt-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <ResendVerification />
        </div>
      )}

      <div className="mt-8">
        <SignInForm next={next} />
      </div>
      <p className="mt-8 text-center text-sm text-muted-foreground">
        {features.memberPortal ? "New here?" : "New organizer?"}{" "}
        <Link href="/register" className="font-medium text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </>
  );
}
