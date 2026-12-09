import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { CheckmarkCircle02Icon, InformationCircleIcon } from "@hugeicons/core-free-icons";
import { ResendVerification } from "@/components/auth/resend-verification";
import { SignInForm } from "@/components/auth/sign-in-form";
import { DAWRAH_ORGANIZER_PATH, getCurrentMember, safeNextPath, safeOrganizerNextPath } from "@/lib/auth/session";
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
  const next = features.memberPortal ? safeNextPath(params.next) : safeOrganizerNextPath(params.next) ?? DAWRAH_ORGANIZER_PATH;
  if ((await getCurrentMember()).status === "signed-in") redirect(next ?? "/portal");
  const notice = noticeFor(params);

  return (
    <>
      <h1 className="font-heading text-3xl font-semibold text-primary">
        {features.memberPortal ? "Welcome back" : "Dawrah organizer sign in"}
      </h1>
      <p className="mt-2 text-muted-foreground">
        {features.memberPortal ? "Sign in to your member portal." : "Sign in with your organizer account to manage attendance."}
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
      {features.memberPortal && (
        <p className="mt-8 text-center text-sm text-muted-foreground">
          New here?{" "}
          <Link href="/register" className="font-medium text-primary hover:underline">
            Create an account
          </Link>
        </p>
      )}
    </>
  );
}
