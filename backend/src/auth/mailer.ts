import type { Logger } from "pino";

export type Mail = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

const BREVO_URL = "https://api.brevo.com/v3/smtp/email";
const TIMEOUT_MS = 8_000;

export type BrevoMailerOptions = {
  apiKey: string;
  fromAddress: string;
  fromName: string;
  /** Optional Reply-To. Without it replies go to the sender address. */
  replyTo?: string;
  fetchImpl?: typeof fetch;
};

/** The Brevo request body for one message. Kept separate so its shape is easy to test. */
export function brevoMessage(opts: Pick<BrevoMailerOptions, "fromAddress" | "fromName" | "replyTo">, mail: Mail) {
  return {
    sender: { name: opts.fromName, email: opts.fromAddress },
    to: [{ email: mail.to }],
    ...(opts.replyTo ? { replyTo: { email: opts.replyTo } } : {}),
    subject: mail.subject,
    htmlContent: mail.html,
    textContent: mail.text,
  };
}

/**
 * Sends one message and reports only the HTTP status and Brevo's message id. Never throws
 * on an error status; the caller decides. The reply body is not kept: it can echo the recipient.
 */
export async function sendViaBrevo(opts: BrevoMailerOptions, mail: Mail): Promise<{ status: number; messageId: string | null }> {
  const doFetch = opts.fetchImpl ?? fetch;
  const res = await doFetch(BREVO_URL, {
    method: "POST",
    headers: { "api-key": opts.apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(brevoMessage(opts, mail)),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    await res.body?.cancel().catch(() => undefined);
    return { status: res.status, messageId: null };
  }
  const body = (await res.json().catch(() => null)) as { messageId?: unknown } | null;
  const messageId = typeof body?.messageId === "string" && body.messageId.length <= 200 ? body.messageId : null;
  return { status: res.status, messageId };
}

/**
 * Brevo transactional email. Errors deliberately carry no detail: Brevo's reply can echo the
 * recipient, and recipients, links and tokens must never reach the logs.
 */
export function createBrevoMailer(opts: BrevoMailerOptions): Mailer {
  return {
    async send(mail) {
      const { status } = await sendViaBrevo(opts, mail);
      if (status < 200 || status >= 300) throw new Error(`mail provider returned ${status}`);
    },
  };
}

/**
 * Staging (SITE_ENV=staging): nothing is sent. Each email goes to the log instead, with its links,
 * so the team can still follow a sign-up or password reset on the test site.
 */
export function createLogMailer(log: Logger): Mailer {
  return {
    async send(mail) {
      const links = mail.text.match(/https?:\/\/\S+/g) ?? [];
      log.info({ to: mail.to, subject: mail.subject, links }, "staging: email written to the log, not sent");
    },
  };
}

/** Runs promises off the request path and lets shutdown and tests wait for them. */
export class Background {
  private pending = new Set<Promise<unknown>>();
  constructor(private readonly log: Logger) {}

  run(label: string, fn: () => Promise<unknown>) {
    const p = Promise.resolve()
      .then(fn)
      .catch((err: unknown) => {
        // Name and message only: never the payload, which may hold addresses or tokens.
        this.log.error({ task: label, errorName: err instanceof Error ? err.name : "unknown" }, "background task failed");
      })
      .finally(() => this.pending.delete(p));
    this.pending.add(p);
  }

  async idle() {
    while (this.pending.size > 0) await Promise.allSettled([...this.pending]);
  }
}
